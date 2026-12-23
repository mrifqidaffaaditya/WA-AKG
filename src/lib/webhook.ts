import { prisma } from "./prisma";
import crypto from "crypto";
import { normalizeMessageContent, downloadMediaMessage, WAMessage } from "@whiskeysockets/baileys";
import { writeFile, mkdir } from "fs/promises";
import path from "path";
import pino from "pino";
import { resolveToPhoneJidBySessionId as resolveToPhoneJid, isLidJid } from "./jid-utils";
import { logger } from "./logger";
import { waManager } from "@/modules/whatsapp/manager";
import { unwrapSoundStickerOnly, extractSoundStickerInfo } from "@/modules/whatsapp/sound-sticker";

// Event types that can trigger webhooks
export type WebhookEventType =
    | "message.received"
    | "message.sent"
    | "message.status"
    | "connection.update"
    | "group.update"
    | "contact.update"
    | "status.update"
    | "group.participant"
    | "message.deleted"
    | "message.edited"
    | "test";

interface WebhookPayload {
    event: WebhookEventType;
    sessionId: string;
    timestamp: string;
    data: any;
}

/**
 * User ids whose GLOBAL (sessionId = null) webhooks may receive this session's
 * events. H-07: superadmin cross-tenant fan-out is opt-in via
 * SUPERADMIN_GLOBAL_WEBHOOKS (default false). When off, globals only fire for
 * sessions owned by or explicitly shared with their owner (session owner +
 * current collaborators); superadmin ids are not added to the fan-out.
 */
export function globalWebhookFanoutIds(
    ownerId: string,
    collaboratorIds: string[],
    superadminIds: string[],
    allowSuperadminCrossTenant: boolean
): string[] {
    const ids = new Set<string>([ownerId, ...collaboratorIds]);
    if (allowSuperadminCrossTenant) {
        for (const id of superadminIds) ids.add(id);
    }
    return [...ids];
}

/**
 * H-12 defense in depth: a session-specific webhook may deliver only when its
 * owner is the session owner, a current SessionAccess collaborator, or a
 * superadmin. Revoked/ex-collaborator owners are denied.
 */
export function isSessionWebhookAuthorized(
    webhookUserId: string,
    ownerId: string,
    collaboratorIds: string[],
    superadminIds: string[]
): boolean {
    return (
        webhookUserId === ownerId ||
        collaboratorIds.includes(webhookUserId) ||
        superadminIds.includes(webhookUserId)
    );
}

/**
 * Dispatch webhook to all matching endpoints
 */
export async function dispatchWebhook(
    sessionId: string,
    event: WebhookEventType,
    data: any
) {
    try {
        // Get the session to find the userId
        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true, userId: true }
        });

        if (!session) {
            logger.warn("Webhook", `Dispatch: Session ${sessionId} not found`);
            return;
        }

        // Current collaborators with access to this session.
        const accesses = await prisma.sessionAccess.findMany({
            where: { sessionId: session.id },
            select: { userId: true }
        });
        const collaboratorIds = accesses.map(a => a.userId);

        const superadmins = await prisma.user.findMany({
            where: { role: 'SUPERADMIN' },
            select: { id: true }
        });
        const superadminIds = superadmins.map(s => s.id);

        // H-07: superadmin-owned GLOBAL webhooks no longer fan out to every
        // tenant by default. Opt in with SUPERADMIN_GLOBAL_WEBHOOKS=true;
        // otherwise globals only fire for sessions owned by or shared with
        // their owner (session owner + current collaborators).
        const allowSuperadminCrossTenant = process.env.SUPERADMIN_GLOBAL_WEBHOOKS === "true";
        const fanoutUserIds = globalWebhookFanoutIds(
            session.userId,
            collaboratorIds,
            superadminIds,
            allowSuperadminCrossTenant
        );

        const webhooks = await prisma.webhook.findMany({
            where: {
                isActive: true,
                OR: [
                    { sessionId: null, userId: { in: fanoutUserIds } }, // Global webhooks
                    { sessionId: session.id } // Session-specific webhooks
                ]
            }
        });

        if (webhooks.length === 0) return;

        const payload: WebhookPayload = {
            event,
            sessionId,
            timestamp: new Date().toISOString(),
            data: normalizePayloadData(event, data) // Normalize data before sending
        };

        // Dispatch to all matching webhooks
        for (const webhook of webhooks) {
            // H-12 defense in depth: a session-specific webhook whose owner is
            // no longer the owner, a current collaborator, or a superadmin
            // (e.g. revoked access) is skipped and deactivated. Global
            // webhooks are already scoped by fanoutUserIds above.
            if (
                webhook.sessionId === session.id &&
                !isSessionWebhookAuthorized(webhook.userId, session.userId, collaboratorIds, superadminIds)
            ) {
                logger.warn(
                    "Webhook",
                    `Skipping webhook ${webhook.id}: owner ${webhook.userId} is no longer authorized for session ${sessionId}`
                );
                prisma.webhook
                    .update({ where: { id: webhook.id }, data: { isActive: false } })
                    .catch(err => logger.error("Webhook", `Failed to deactivate unauthorized webhook ${webhook.id}:`, err));
                continue;
            }

            // Check if this webhook subscribes to this event
            const events = (webhook.events as string[]) || [];
            if (!events.includes(event) && !events.includes("*")) {
                continue;
            }

            // Send webhook in background
            sendWebhookRequest(webhook.url, payload, webhook.secret, webhook.id).catch(err => {
                logger.error("Webhook", `Webhook ${webhook.id} failed:`, err);
            });
        }
    } catch (error) {
        logger.error("Webhook", "Dispatch error:", error);
    }
}

/**
 * Normalize payload data to match API format and avoid Circular/BigInt errors
 */
function normalizePayloadData(event: WebhookEventType, data: any): any {
    if (event === "message.received" || event === "message.sent") {
        // If data is already simplified, return it
        if (data.type && data.content) return data;

        // If data is raw Baileys message (which we shouldn't be passing raw anymore, but just in case)
        // Ideally the caller (onMessageReceived) should have already simplified it.
        // But let's handle the specific fields passed by onMessageReceived below.
        return data;
    }
    return data;
}

/**
 * JSON Replacer to handle BigInt
 */
function jsonReplacer(key: string, value: any) {
    if (typeof value === 'bigint') {
        return value.toString();
    }
    return value;
}

/**
 * Send HTTP POST request to webhook endpoint
 * Records delivery log to database
 */
async function sendWebhookRequest(url: string, payload: WebhookPayload, secret?: string | null, webhookId?: string) {
    const startedAt = Date.now();
    const body = JSON.stringify(payload, jsonReplacer);

    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "User-Agent": "WA-AKG-Webhook/1.0"
    };

    // Add HMAC signature if secret is provided
    if (secret) {
        const signature = crypto
            .createHmac("sha256", secret)
            .update(body)
            .digest("hex");
        headers["X-Webhook-Signature"] = `sha256=${signature}`;
    }

    let response: Response;
    let responseBody: string | undefined;
    let errorMessage: string | undefined;

    try {
        const { validateSafeUrl } = await import("./security");
        const safeCheck = await validateSafeUrl(url, { allowHttp: false });
        if (!safeCheck.valid) {
            throw new Error(`SSRF Blocked: ${safeCheck.error}`);
        }

        response = await fetch(url, {
            method: "POST",
            headers,
            body,
            redirect: "manual",
            signal: AbortSignal.timeout(10000) // 10 second timeout
        });

        responseBody = await response.text().catch(() => undefined);
        if (responseBody && responseBody.length > 1024) {
            responseBody = responseBody.substring(0, 1024);
        }

        if (!response.ok) {
            errorMessage = `Webhook returned ${response.status}: ${response.statusText}`;
        }
    } catch (err: any) {
        errorMessage = err.message || "Webhook request failed";
        response = null as unknown as Response;
    }

    // Calculate response time
    const responseTimeMs = Date.now() - startedAt;

    // Record delivery log
    if (webhookId) {
        recordWebhookLog({
            webhookId,
            event: payload.event,
            status: errorMessage ? "FAILED" : "SUCCESS",
            requestUrl: url,
            requestHeaders: headers,
            requestBody: payload,
            responseStatusCode: response?.status ?? null,
            responseBody: responseBody ?? null,
            responseTimeMs,
            errorMessage: errorMessage ?? null
        }).catch(err => logger.error("Webhook", "Failed to save webhook log:", err));
    }

    if (errorMessage) {
        throw new Error(errorMessage);
    }

    return response;
}

/**
 * Record a webhook delivery log entry
 */
async function recordWebhookLog(data: {
    webhookId: string;
    event: string;
    status: string;
    requestUrl: string;
    requestHeaders?: any;
    requestBody?: any;
    responseStatusCode?: number | null;
    responseBody?: string | null;
    responseTimeMs?: number | null;
    errorMessage?: string | null;
}) {
    await prisma.webhookLog.create({
        data: {
            webhookId: data.webhookId,
            event: data.event,
            status: data.status,
            requestUrl: data.requestUrl,
            requestHeaders: data.requestHeaders || undefined,
            requestBody: data.requestBody || undefined,
            responseStatusCode: data.responseStatusCode ?? null,
            responseBody: data.responseBody || null,
            responseTimeMs: data.responseTimeMs ?? null,
            errorMessage: data.errorMessage || null,
        }
    });

    cleanupOldLogs(data.webhookId).catch(err =>
        logger.error("Webhook", "Failed to cleanup old logs:", err)
    );
}

async function cleanupOldLogs(webhookId: string) {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    await prisma.webhookLog.deleteMany({
        where: {
            webhookId,
            createdAt: { lt: thirtyDaysAgo }
        }
    });

    const logs = await prisma.webhookLog.findMany({
        where: { webhookId },
        orderBy: { createdAt: 'desc' },
        select: { id: true }
    });

    if (logs.length > 500) {
        const idsToDelete = logs.slice(500).map(l => l.id);
        await prisma.webhookLog.deleteMany({
            where: { id: { in: idsToDelete } }
        });
    }
}

/**
 * Send a test webhook to verify endpoint works
 * Returns result without throwing
 */
export async function testWebhook(webhookId: string, url: string, secret?: string | null): Promise<{
    success: boolean;
    statusCode?: number;
    responseBody?: string;
    responseTimeMs: number;
    error?: string;
}> {
    const startedAt = Date.now();

    const testPayload: WebhookPayload = {
        event: "test",
        sessionId: "test",
        timestamp: new Date().toISOString(),
        data: {
            message: "This is a test webhook from WA-AKG",
            timestamp: new Date().toISOString()
        }
    };

    const body = JSON.stringify(testPayload, jsonReplacer);
    const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "User-Agent": "WA-AKG-Webhook/1.0"
    };

    if (secret) {
        const signature = crypto
            .createHmac("sha256", secret)
            .update(body)
            .digest("hex");
        headers["X-Webhook-Signature"] = `sha256=${signature}`;
    }

    try {
        const { validateSafeUrl } = await import("./security");
        const safeCheck = await validateSafeUrl(url, { allowHttp: false });
        if (!safeCheck.valid) {
            throw new Error(`SSRF Blocked: ${safeCheck.error}`);
        }

        const response = await fetch(url, {
            method: "POST",
            headers,
            body,
            redirect: "manual",
            signal: AbortSignal.timeout(15000)
        });

        const responseTimeMs = Date.now() - startedAt;
        const responseSize = Number(response.headers.get("content-length")) || 0;
        const safeSummary = `HTTP ${response.status} ${response.statusText}${responseSize ? ` (${responseSize} bytes)` : ""}`;

        // Record test log — safely store status without persisting sensitive response bodies
        await recordWebhookLog({
            webhookId,
            event: "test",
            status: response.ok ? "SUCCESS" : "FAILED",
            requestUrl: url,
            requestHeaders: headers,
            requestBody: testPayload,
            responseStatusCode: response.status,
            responseBody: safeSummary,
            responseTimeMs,
            errorMessage: response.ok ? null : `Webhook returned ${response.status}: ${response.statusText}`
        });

        if (!response.ok) {
            return {
                success: false,
                statusCode: response.status,
                responseTimeMs,
                error: `Returned ${response.status}: ${response.statusText}`
            };
        }

        return {
            success: true,
            statusCode: response.status,
            responseTimeMs
        };
    } catch (err: any) {
        const responseTimeMs = Date.now() - startedAt;
        const errorMsg = err.message || "Request failed";

        // Record failed test log
        await recordWebhookLog({
            webhookId,
            event: "test",
            status: "FAILED",
            requestUrl: url,
            requestHeaders: headers,
            requestBody: testPayload,
            responseStatusCode: null,
            responseBody: null,
            responseTimeMs,
            errorMessage: errorMsg
        });

        return {
            success: false,
            error: errorMsg,
            responseTimeMs
        };
    }
}

/**
 * Helper to download and save media
 */
export async function downloadAndSaveMedia(message: WAMessage, sessionId: string): Promise<string | null> {
    try {
        // Sound stickers arrive wrapped in Message.audioStickerMessage (field 134); Baileys rc14
        // does not unwrap it, so use the inner sticker message for detection + download.
        const soundInner = unwrapSoundStickerOnly(message.message);
        const effectiveMessage: WAMessage = soundInner ? ({ ...message, message: soundInner } as WAMessage) : message;
        const messageContent = normalizeMessageContent(effectiveMessage.message);
        if (!messageContent) {
            logger.debug("Media", "No content normalized");
            return null;
        }

        const messageType = Object.keys(messageContent)[0];

        if (!['imageMessage', 'videoMessage', 'audioMessage', 'documentMessage', 'stickerMessage'].includes(messageType)) {
            logger.debug("Media", `Message type ${messageType} is not a downloadable media.`);
            return null;
        }

        logger.info("Media", `Attempting to download ${messageType}...`);

        let buffer: Buffer | null = null;
        const mediaObj = (messageContent as any)[messageType];
        const MAX_INBOUND_MEDIA_BYTES = 50 * 1024 * 1024;

        // Skip oversized inbound media before downloading it (unauthenticated senders control this)
        const declaredLength = Number(mediaObj?.fileLength || 0);
        if (declaredLength > MAX_INBOUND_MEDIA_BYTES) {
            logger.warn("Media", `Skipping inbound ${messageType}: declared size ${declaredLength} exceeds ${MAX_INBOUND_MEDIA_BYTES} bytes`);
            return null;
        }

        // Newsletter media is NOT encrypted — strictly restricted to real @newsletter JIDs
        const isNewsletterJid = message.key.remoteJid?.endsWith("@newsletter");
        const isNewsletterMedia = Boolean(isNewsletterJid && !mediaObj.mediaKey && (mediaObj.directPath || mediaObj.thumbnailDirectPath));

        if (isNewsletterMedia) {
            logger.info("Media", "Downloading unencrypted media (newsletter) via direct fetch...");

            const dp = mediaObj.directPath || mediaObj.thumbnailDirectPath;
            const downloadUrl = dp.startsWith('http') ? dp : `https://mmg.whatsapp.net${dp}`;

            try {
                const { safeFetchBuffer } = await import("./security");
                const { buffer: fetchedBuf } = await safeFetchBuffer(downloadUrl, {
                    allowedHostnames: ["whatsapp.net", "fbcdn.net"],
                    maxBytes: 50 * 1024 * 1024, // 50MB max
                    timeoutMs: 15000
                });

                buffer = fetchedBuf;
                logger.success("Media", `Newsletter media downloaded: ${buffer.length} bytes`);
            } catch (e: any) {
                logger.error("Media", `Failed to download newsletter media: ${e.message}`);
                return null;
            }
        } else {
            // Regular encrypted media — use Baileys downloadMediaMessage
            try {
                buffer = await downloadMediaMessage(
                    effectiveMessage,
                    "buffer",
                    {}
                ) as Buffer;
            } catch (e) {
                logger.error("Media", "Failed to download encrypted media:", e);
                return null;
            }
        }

        if (!buffer) {
            logger.warn("Media", "Buffer is empty/null");
            return null;
        }

        if (buffer.length > MAX_INBOUND_MEDIA_BYTES) {
            logger.warn("Media", `Skipping inbound ${messageType}: downloaded ${buffer.length} bytes exceeds ${MAX_INBOUND_MEDIA_BYTES} bytes`);
            return null;
        }

        logger.success("Media", `Downloaded ${buffer.length} bytes.`);

        // Generate filename
        const extMap: Record<string, string> = {
            imageMessage: 'jpg',
            videoMessage: 'mp4',
            audioMessage: 'mp3',
            documentMessage: 'bin',
            stickerMessage: 'webp'
        };

        let ext = extMap[messageType] || 'bin';

        // Try to get extension from mimetype if available (with strict sanitization)
        const mime = (messageContent as any)[messageType]?.mimetype;
        if (typeof mime === "string") {
            const rawExt = mime.split('/')[1]?.split(';')[0]?.trim();
            if (rawExt) {
                // Strict sanitization: allow only alphanumeric characters, max 10 chars
                const sanitizedExt = rawExt.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
                if (sanitizedExt && sanitizedExt.length <= 10) {
                    ext = sanitizedExt;
                }
            }
        }

        const safeSessionId = sessionId.replace(/[^a-zA-Z0-9_-]/g, '');
        const safeMessageId = (message.key.id || 'msg').replace(/[^a-zA-Z0-9_-]/g, '');
        const filename = `${safeSessionId}-${safeMessageId}.${ext}`;

        const mediaDir = path.resolve(process.cwd(), "data", "media");
        const filePath = path.resolve(mediaDir, filename);

        // Security check: Ensure resolved path strictly stays within data/media
        if (!filePath.startsWith(mediaDir + path.sep)) {
            logger.error("Media", `Path traversal prevented for file: ${filename}`);
            return null;
        }

        // Ensure directory exists
        await mkdir(mediaDir, { recursive: true });

        await writeFile(filePath, buffer);

        // Return URL path using API route for reliable serving
        const fileUrl = `/api/media/${filename}`;
        logger.success("Media", `Success. URL: ${fileUrl}`);
        return fileUrl;

    } catch (e) {
        logger.error("Media", "Failed to download media:", e);
        return null;
    }
}

/**
 * Downloads the Ogg/Opus clip attached to an inbound WhatsApp sound sticker
 * (`audioStickerMessage` -> stickerMessage.audioMessage) and stores it next to
 * the sticker WebP. Returns the public /api/media/... URL of the audio file.
 */
export async function downloadSoundStickerAudio(message: WAMessage, sessionId: string): Promise<string | null> {
    try {
        const info = extractSoundStickerInfo(message);
        if (!info?.hasAudio || !info.audioMessage) return null;

        const fake = { key: message.key, message: { audioMessage: info.audioMessage } } as WAMessage;
        const buffer = await downloadMediaMessage(fake, "buffer", {}) as Buffer;
        if (!buffer || buffer.length === 0) return null;

        const safeSessionId = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
        const safeMessageId = (message.key.id || "msg").replace(/[^a-zA-Z0-9_-]/g, "");
        const filename = `${safeSessionId}-${safeMessageId}-audio.ogg`;
        const mediaDir = path.resolve(process.cwd(), "data", "media");
        const filePath = path.resolve(mediaDir, filename);
        if (!filePath.startsWith(mediaDir + path.sep)) return null;

        await mkdir(mediaDir, { recursive: true });
        await writeFile(filePath, buffer);
        return `/api/media/${filename}`;
    } catch (e) {
        logger.error("Media", "Failed to download sound sticker audio:", e);
        return null;
    }
}

/**
 * Get WA-AKG's own clean phone JID for a session
 * Strips device suffix (e.g. :47@s.whatsapp.net → @s.whatsapp.net)
 */
function getOwnJid(sessionId: string): string | null {
    try {
        const instance = waManager.getInstance(sessionId);
        const jid = instance?.socket?.user?.id || null;
        if (!jid) return null;
        // Strip device suffix (e.g. :47) — Baileys includes device ID in user.id
        return jid.replace(/:\d+(?=@)/g, '');
    } catch {
        return null;
    }
}

export async function onMessageReceived(sessionId: string, message: any, existingFileUrl?: string | null) {
    // Re-calculate fields to match store logic EXACTLY
    const remoteJid = message.key?.remoteJid || "";
    const fromMe = message.key?.fromMe || false;
    const isGroup = remoteJid.endsWith("@g.us");
    const participant = isGroup ? (message.key?.participant || message.participant) : undefined;

    // Extract Alt JID (e.g. Phone Number JID when remoteJid is LID)
    const remoteJidAlt = message.key?.remoteJidAlt || null;

    // --- Consistent JID Normalization ---
    // Always prefer @s.whatsapp.net format over @lid
    const normalizedFrom = await resolveToPhoneJid(remoteJid, sessionId, remoteJidAlt);

    // "sender" is who sent it. In DM: remoteJid. In Group: participant.
    let senderJid: string = isGroup ? (participant || "") : remoteJid;
    const normalizedSender = await resolveToPhoneJid(senderJid, sessionId);
    let sender: any = normalizedSender;

    // Enrich Participant Data if Group
    let participantDetail: any = await resolveToPhoneJid(participant || "", sessionId);

    if (isGroup && typeof sender === 'string') {
        try {
            const session = await prisma.session.findUnique({
                where: { sessionId },
                select: { id: true }
            });

            if (session) {
                const group = await prisma.group.findUnique({
                    where: {
                        sessionId_jid: {
                            sessionId: session.id,
                            jid: remoteJid
                        }
                    },
                    select: { participants: true }
                });

                if (group && group.participants) {
                    const parts = group.participants as any[];
                    const found = parts.find(p => p.id === senderJid || p.id === participant || p.id === normalizedSender);
                    if (found) {
                        sender = found;
                        participantDetail = found;
                    }
                }
            }
        } catch (e) {
            logger.error("Store", "Failed to enrich participant", e);
        }
    }

    // Download media if available (or use existing)
    let fileUrl: string | null = existingFileUrl || null;
    if (!fileUrl) {
        try {
            fileUrl = await downloadAndSaveMedia(message, sessionId);
        } catch (e) {
            logger.error("Media", "Error handling media download", e);
        }
    }

    const normalized = extractMessageContent(message);
    const quoted = await extractQuotedMessageAsync(message, sessionId);

    dispatchWebhook(sessionId, "message.received", {
        key: {
            id: message.key?.id,
            remoteJid: normalizedFrom,
            fromMe: fromMe,
            participant: participantDetail
        },
        pushName: message.pushName,
        messageTimestamp: message.messageTimestamp,

        // Simplified Fields — always @s.whatsapp.net format
        from: normalizedFrom,       // Sender — who sent it (#O in DM), consistent: "from" = who sent it
        receiver: getOwnJid(sessionId), // WA-AKG's own number (#M)
        sender: sender,             // Who Sent It (normalized JID or enriched Object)
        isGroup: isGroup,           // Boolean
        chatType: getChatType(remoteJid), // PERSONAL | GROUP | STATUS | NEWSLETTER

        // Message Content
        type: normalized.type,
        content: normalized.content,
        fileUrl: fileUrl,
        caption: normalized.caption,
        quoted: quoted,

    });
}

/**
 * Helper to dispatch message sent event
 */
export async function onMessageSent(sessionId: string, message: any, existingFileUrl?: string | null) {
    const normalized = extractMessageContent(message);
    const quoted = await extractQuotedMessageAsync(message, sessionId);
    const remoteJid = message.key?.remoteJid || "";
    const isGroup = remoteJid.endsWith("@g.us");
    const remoteJidAlt = message.key?.remoteJidAlt || null;

    // Download media for sent messages too
    let fileUrl: string | null = existingFileUrl || null;
    if (!fileUrl) {
        try {
            fileUrl = await downloadAndSaveMedia(message, sessionId);
        } catch (e) { /* ignore */ }
    }

    // --- Consistent JID Normalization (same as onMessageReceived) ---
    const normalizedFrom = await resolveToPhoneJid(remoteJid, sessionId, remoteJidAlt);

    // For sent messages, sender is "ME" (self)
    // But we still normalize the participant JID if in a group
    const rawSender = message.key?.participant || (message.key?.fromMe ? "ME" : remoteJid);
    const sender = rawSender === "ME" ? "ME" : await resolveToPhoneJid(rawSender, sessionId);

    dispatchWebhook(sessionId, "message.sent", {
        key: {
            id: message.key?.id,
            remoteJid: normalizedFrom,
            fromMe: message.key?.fromMe || true,
            participant: isGroup ? sender : undefined
        },

        // Simplified Fields — always @s.whatsapp.net format
        from: getOwnJid(sessionId), // Sender — WA-AKG's own number (#M), consistent: "from" = who sent it
        receiver: normalizedFrom,   // Who the message was sent TO — other party (#O) in DM, group JID in group chat
        sender: sender,             // "ME" or normalized JID
        isGroup: isGroup,           // Boolean
        chatType: getChatType(remoteJid), // PERSONAL | GROUP | STATUS | NEWSLETTER

        type: normalized.type,
        content: normalized.content,
        fileUrl: fileUrl,
        caption: normalized.caption,
        quoted: quoted,

        timestamp: Date.now()
    });
}

/**
 * Helper to fire message.sent webhook after any sendMessage call
 * Constructs minimal WAMessage-like object from send result + payload info
 */
export async function fireSentWebhook(
    sessionId: string,
    jid: string,
    payload: { type?: string; text?: string; caption?: string; fileName?: string; mimetype?: string; ptt?: boolean },
    sendResult: any
) {
    try {
        // Handle WAMessage vs MessageKey — Baileys can return either
        const key = sendResult?.key || sendResult || {};
        const webhookMsg: any = {
            key: {
                id: key.id || sendResult?.id,
                remoteJid: key.remoteJid || sendResult?.remoteJid || jid,
                fromMe: true
            },
            message: { conversation: payload.text || payload.caption || "" },
            messageTimestamp: Math.floor(Date.now() / 1000)
        };

        if (payload.type === 'image') {
            webhookMsg.message = { imageMessage: { caption: payload.caption || "", mimetype: payload.mimetype || "image/jpeg" } };
        } else if (payload.type === 'video') {
            webhookMsg.message = { videoMessage: { caption: payload.caption || "", mimetype: payload.mimetype || "video/mp4" } };
        } else if (payload.type === 'audio' || payload.type === 'voice') {
            webhookMsg.message = { audioMessage: { mimetype: payload.mimetype || 'audio/mp4', ptt: payload.type === 'voice' } };
        } else if (payload.type === 'document') {
            webhookMsg.message = { documentMessage: { caption: payload.caption || "", fileName: payload.fileName || "document", mimetype: payload.mimetype || "application/octet-stream" } };
        } else if (payload.type === 'sticker') {
            webhookMsg.message = { stickerMessage: {} };
        }

        await onMessageSent(sessionId, webhookMsg);
    } catch (e) {
        // Non-blocking
    }
}

/**
 * Determine chat type from JID
 */
function getChatType(jid: string): "PERSONAL" | "GROUP" | "STATUS" | "NEWSLETTER" | "UNKNOWN" {
    if (!jid) return "UNKNOWN";
    if (jid.endsWith("@g.us")) return "GROUP";
    if (jid.endsWith("@s.whatsapp.net")) return "PERSONAL";
    if (jid.endsWith("@lid")) return "PERSONAL"; // LID is also a personal chat
    if (jid === "status@broadcast") return "STATUS";
    if (jid.endsWith("@newsletter")) return "NEWSLETTER";
    return "UNKNOWN";
}


/**
 * Helper to dispatch connection update event
 */
export function onConnectionUpdate(sessionId: string, status: string, qr?: string) {
    dispatchWebhook(sessionId, "connection.update", {
        status,
        qr: qr || null
    });
}

/**
 * Extract content and type from Baileys message
 */
function extractMessageContent(msg: any): { type: string, content: string, caption?: string } {
    const messageContent = unwrapSoundStickerOnly(msg.message) || normalizeMessageContent(msg.message);
    let text = "";
    let caption = undefined;
    let messageType = "TEXT";

    if (!messageContent) return { type: "UNKNOWN", content: "" };

    if (messageContent.conversation) {
        text = messageContent.conversation;
    } else if (messageContent.extendedTextMessage?.text) {
        text = messageContent.extendedTextMessage.text;
    } else if (messageContent.imageMessage) {
        messageType = "IMAGE";
        caption = messageContent.imageMessage.caption || "";
        text = caption; // Content often used as text display
    } else if (messageContent.videoMessage) {
        messageType = "VIDEO";
        caption = messageContent.videoMessage.caption || "";
        text = caption;
    } else if (messageContent.audioMessage) {
        messageType = "AUDIO";
    } else if (messageContent.documentMessage) {
        messageType = "DOCUMENT";
        text = messageContent.documentMessage.fileName || "";
        caption = messageContent.documentMessage.caption || "";
    } else if (messageContent.stickerMessage) {
        messageType = "STICKER";
    } else if (messageContent.locationMessage) {
        messageType = "LOCATION";
        text = `${messageContent.locationMessage.degreesLatitude},${messageContent.locationMessage.degreesLongitude}`;
    } else if (messageContent.contactMessage) {
        messageType = "CONTACT";
        text = messageContent.contactMessage.displayName || "";
    } else if (messageContent.interactiveResponseMessage) {
        messageType = "INTERACTIVE_RESPONSE";
        const nativeFlow = messageContent.interactiveResponseMessage.nativeFlowResponseMessage;
        if (nativeFlow) {
            try {
                const params = JSON.parse(nativeFlow.paramsJson || "{}");
                text = params.id || params.selected_id || params.display_text || nativeFlow.paramsJson || "";
            } catch {
                text = nativeFlow.paramsJson || "";
            }
        } else {
            text = messageContent.interactiveResponseMessage.body?.text || "";
        }
    } else if (messageContent.buttonsResponseMessage) {
        messageType = "BUTTON_RESPONSE";
        text = messageContent.buttonsResponseMessage.selectedButtonId || messageContent.buttonsResponseMessage.selectedDisplayText || "";
    } else if (messageContent.templateButtonReplyMessage) {
        messageType = "BUTTON_RESPONSE";
        text = messageContent.templateButtonReplyMessage.selectedId || messageContent.templateButtonReplyMessage.selectedDisplayText || "";
    } else if (messageContent.listResponseMessage) {
        messageType = "LIST_RESPONSE";
        text = messageContent.listResponseMessage.singleSelectReply?.selectedRowId || messageContent.listResponseMessage.title || "";
    }

    return { type: messageType, content: text, caption };
}



/**
 * Extract Quoted Message recursively (Async to Lookup DB)
 */
async function extractQuotedMessageAsync(msg: any, sessionId: string): Promise<any> {
    const messageContent = unwrapSoundStickerOnly(msg.message) || normalizeMessageContent(msg.message);
    if (!messageContent) return null;

    // Check for contextInfo in common message types
    let contextInfo: any = null;

    if (messageContent.extendedTextMessage) {
        contextInfo = messageContent.extendedTextMessage.contextInfo;
    } else if (messageContent.imageMessage) {
        contextInfo = messageContent.imageMessage.contextInfo;
    } else if (messageContent.videoMessage) {
        contextInfo = messageContent.videoMessage.contextInfo;
    } else if (messageContent.audioMessage) {
        contextInfo = messageContent.audioMessage.contextInfo;
    } else if (messageContent.stickerMessage) {
        contextInfo = messageContent.stickerMessage.contextInfo;
    } else if (messageContent.documentMessage) {
        contextInfo = messageContent.documentMessage.contextInfo;
    } else if (messageContent.contactMessage) {
        contextInfo = messageContent.contactMessage.contextInfo;
    } else if (messageContent.locationMessage) {
        contextInfo = messageContent.locationMessage.contextInfo;
    } else if (messageContent.interactiveResponseMessage) {
        contextInfo = messageContent.interactiveResponseMessage.contextInfo;
    } else if (messageContent.buttonsResponseMessage) {
        contextInfo = messageContent.buttonsResponseMessage.contextInfo;
    } else if (messageContent.templateButtonReplyMessage) {
        contextInfo = messageContent.templateButtonReplyMessage.contextInfo;
    } else if (messageContent.listResponseMessage) {
        contextInfo = messageContent.listResponseMessage.contextInfo;
    }

    if (contextInfo && contextInfo.quotedMessage) {
        const quotedMsg = contextInfo.quotedMessage;
        const normalized = extractMessageContent({ message: quotedMsg });

        let fileUrl = null;

        // Lookup Media URL in DB if possible
        if (contextInfo.stanzaId) {
            try {
                // We need the dbSessionId... this is tricky without fetching session again.
                // But we can try to look up by sessionId (baileys ID) and keyId
                // Message table has @@unique([sessionId, keyId]). BUT sessionId there is the CUID, not the string.

                // Fetch CUID First
                const session = await prisma.session.findUnique({
                    where: { sessionId },
                    select: { id: true }
                });

                if (session) {
                    const savedMsg = await prisma.message.findUnique({
                        where: {
                            sessionId_keyId: {
                                sessionId: session.id,
                                keyId: contextInfo.stanzaId
                            }
                        },
                        select: { mediaUrl: true }
                    });

                    if (savedMsg?.mediaUrl) {
                        fileUrl = savedMsg.mediaUrl;
                    }
                }
            } catch (e) {
                logger.error("Media", "Failed to lookup quoted media url", e);
            }
        }

        return {
            key: {
                remoteJid: contextInfo.remoteJid || null, // Group JID
                participant: contextInfo.participant || null, // Sender JID
                fromMe: contextInfo.participant === undefined, // Not reliable, better check participant
                id: contextInfo.stanzaId || null
            },
            type: normalized.type,
            content: normalized.content, // Text or Caption
            caption: normalized.caption,
            fileUrl: fileUrl, // <--- Added!
            // We don't download quoted media automatically unless it was already saved
            // raw: quotedMsg 
        };
    }

    return null;
}
