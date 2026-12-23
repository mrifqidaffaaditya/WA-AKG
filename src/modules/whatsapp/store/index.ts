import { prisma } from "@/lib/prisma";
import type { WASocket, WAMessage, Contact } from "@whiskeysockets/baileys";
import { normalizeMessageContent } from "@whiskeysockets/baileys";
import { onMessageReceived, onMessageSent, dispatchWebhook, downloadAndSaveMedia, downloadSoundStickerAudio } from "@/lib/webhook";
import { unwrapSoundStickerOnly, extractSoundStickerInfo } from "../sound-sticker";
import { handleBotCommand, setSessionStartTime } from "../bot/command-handler";
import { resolveToPhoneJid, isLidJid, normalizeJid } from "@/lib/jid-utils";

import { Server } from "socket.io";
import { logger } from "@/lib/logger";

export const bindSessionStore = (sock: WASocket, sessionId: string, io: Server | null) => {
    // Set start time for uptime command
    setSessionStartTime(sessionId);

    // First, get the database Session ID (cuid)
    let dbSessionId: string | null = null;

    // Initialize by fetching the session ID
    (async () => {
        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });
        if (session) {
            dbSessionId = session.id;
            logger.info("Store", `Message store initialized for session ${sessionId} (db: ${dbSessionId})`);
        } else {
            logger.error("Store", `Session ${sessionId} not found for message store`);
        }
    })();

    // Handle Messages
    sock.ev.on('messages.upsert', async ({ messages, type }) => {
        logger.info("Store", `[${sessionId}] messages.upsert type=${type} count=${messages.length}`);
        // Process all message types: notify, append, and history sync
        if (type !== 'notify' && type !== 'append') {
            // For history sync, we still want to save messages
            logger.debug("Store", `Received ${messages.length} messages of type: ${type}`);
        }

        // Emit to socket room for real-time frontend updates
        if (type === 'notify' || type === 'append') {
            io?.to(sessionId).emit('message.upsert', { messages, type });
        }

        // Ensure we have the database session ID
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }

        const processedMessages = [];

        // Fetch Bot Config for auto-read & welcome message
        const config = await prisma.botConfig.findUnique({
            where: { sessionId: dbSessionId },
            // Only autoRead + welcomeMessage are read in this hot messages.upsert path; avoid loading the full row (API keys, spam/JID config).
            select: { autoRead: true, welcomeMessage: true }
        });

        for (const msg of messages) {
            try {
                // Auto Read Logic
                if (type === 'notify' && (config as any)?.autoRead && !msg.key.fromMe) {
                    await sock.readMessages([msg.key]);
                }

                const savedMessage = await processAndSaveMessage(msg, dbSessionId, sessionId, type === 'notify', sock, config, io);
                if (savedMessage) {
                    processedMessages.push(savedMessage);
                    const serializedOne = {
                        ...savedMessage,
                        timestamp: savedMessage.timestamp instanceof Date ? savedMessage.timestamp.toISOString() : savedMessage.timestamp
                    };
                    io?.to(sessionId).emit('message.update', [serializedOne]);
                }

                // Execute Bot Commands (Only for Notify / New Messages)
                if (type === 'notify' && savedMessage) {
                    // Run in background, don't await strictly to not block saving
                    handleBotCommand(sock, sessionId, msg).catch(e => logger.error("Bot", "Bot Handler Error", e));
                }
            } catch (error) {
                logger.error("Store", "Error saving message", error);
            }
        }

        // Realtime emit already happened per message above; log summary for debugging.
        if (processedMessages.length > 0) {
            logger.debug("Socket", `Emitted message.update for ${processedMessages.length} messages in session ${sessionId}`);
        }
    });

    // Handle Message History Sync (when connecting for the first time or syncing)
    sock.ev.on('messaging-history.set', async ({ messages, chats, contacts, isLatest }) => {
        logger.info("Store", `History sync: ${messages?.length || 0} messages, ${chats?.length || 0} chats, ${contacts?.length || 0} contacts, latest: ${isLatest}`);

        // Ensure we have the database session ID
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }

        // Save all historical messages in bulk. The previous implementation did
        // a findUnique + create + contact upsert (+ media download) per message,
        // which turned a large history sync into hundreds of thousands of
        // queries and made MariaDB spike for minutes.
        if (messages && messages.length > 0) {
            logger.info("Store", `Syncing ${messages.length} historical messages...`);

            // Resolve LID -> phone JID using the contacts/chats included in the
            // same history payload, so we don't hit the DB per message.
            const lidMap = new Map<string, string>();
            for (const c of (contacts || []) as any[]) {
                if (c?.id && c?.lid) lidMap.set(c.lid, c.id);
            }
            for (const c of (chats || []) as any[]) {
                if (c?.id && c?.lid) lidMap.set(c.lid, c.id);
            }

            const rows: any[] = [];
            for (const msg of messages) {
                try {
                    const row = buildHistoryMessageRow(msg, dbSessionId, lidMap);
                    if (row) rows.push(row);
                } catch (error) {
                    logger.error("Store", "Error preparing historical message", error);
                }
            }

            let inserted = 0;
            for (const batch of chunkArray(rows, 500)) {
                try {
                    const result = await prisma.message.createMany({
                        data: batch,
                        skipDuplicates: true
                    });
                    inserted += result.count;
                } catch (error) {
                    logger.error("Store", "Error bulk-saving historical messages", error);
                }
            }
            logger.success("Store", `Finished syncing ${inserted}/${rows.length} historical messages (${messages.length} received)`);
            if (inserted > 0) {
                io?.to(sessionId).emit('history.synced', { inserted, total: rows.length });
            }
        }


        // Note: Contacts and Chats are synced by src/modules/whatsapp/store/contacts.ts
        // We only handle messages here to avoid P2002 Unique Constraint Race Conditions.
        logger.debug("Store", `Finished syncing messages`);
    });

    // Handle Contacts Upsert
    sock.ev.on('contacts.upsert', async (contacts) => {
        // Ensure we have the database session ID
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }

        for (const c of contacts) {
            try {
                if (!c.id) continue;
                await prisma.contact.upsert({
                    where: { sessionId_jid: { sessionId: dbSessionId, jid: c.id } },
                    create: {
                        sessionId: dbSessionId,
                        jid: c.id,
                        // @ts-ignore
                        lid: c.lid || undefined,
                        name: c.name || c.notify || c.verifiedName,
                        notify: c.notify,
                        // @ts-ignore
                        verifiedName: c.verifiedName,
                        profilePic: c.imgUrl || undefined,
                        data: c as any
                    },
                    update: {
                        // @ts-ignore
                        lid: c.lid || undefined,
                        name: c.name || undefined,
                        notify: c.notify || undefined,
                        // @ts-ignore
                        verifiedName: c.verifiedName || undefined,
                        profilePic: c.imgUrl || undefined,
                        data: c as any
                    }
                });

                // Dispatch webhook for contact update
                dispatchWebhook(sessionId, "contact.update", { jid: c.id, name: c.name, notify: c.notify });
            } catch (e) {
                logger.error("Store", "Error saving contact", e);
            }
        }
    });

    // Handle Message Status Updates
    sock.ev.on('messages.update', async (updates) => {
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }

        for (const update of updates) {
            try {
                const keyId = update.key?.id;
                if (!keyId) continue;

                const statusMap: Record<number, string> = {
                    0: 'PENDING',
                    1: 'SENT',
                    2: 'DELIVERED',
                    3: 'READ',
                    4: 'READ', // Played
                };

                const status = statusMap[update.update?.status || 0] || 'PENDING';

                await prisma.message.updateMany({
                    where: { sessionId: dbSessionId, keyId },
                    data: { status: status as any }
                });

                io?.to(sessionId).emit("message.status", {
                    keyId,
                    remoteJid: update.key?.remoteJid,
                    status
                });

                // Dispatch webhook for message status update
                dispatchWebhook(sessionId, "message.status", {
                    keyId,
                    remoteJid: update.key?.remoteJid,
                    status
                });
            } catch (e) {
                logger.error("Store", "Error updating message status", e);
            }
        }
    });

    // Handle Group Updates
    sock.ev.on('groups.update', async (updates) => {
        if (!dbSessionId) return;

        for (const update of updates) {
            try {
                if (!update.id) continue;
                
                // Keep DB in sync
                const updateData: any = {};
                if (update.subject !== undefined) updateData.subject = update.subject;
                if (update.desc !== undefined) updateData.description = update.desc;
                if (update.restrict !== undefined) updateData.restrict = update.restrict;
                if (update.announce !== undefined) updateData.announce = update.announce;
                if (update.owner !== undefined) updateData.ownerJid = update.owner;
                if (update.linkedParent !== undefined) updateData.linkedParentJid = update.linkedParent;
                if (update.isCommunity !== undefined) updateData.isCommunity = update.isCommunity;

                if (Object.keys(updateData).length > 0) {
                    await prisma.group.updateMany({
                        where: { sessionId: dbSessionId, jid: update.id },
                        data: updateData
                    });
                }
                
                // Trigger webhook
                dispatchWebhook(sessionId, "group.update", {
                    jid: update.id,
                    ...update
                });
            } catch (e) {
                logger.error("Store", "Error in groups.update handling", e);
            }
        }
    });

    // Handle Group Participants Update
    sock.ev.on('group-participants.update', async (update) => {
        if (!dbSessionId || !update.id) return;

        try {
            // update.id is the group JID
            // update.participants is array of JIDs
            // update.action is 'add', 'remove', 'promote', 'demote'
            dispatchWebhook(sessionId, "group.participant", {
                jid: update.id,
                action: update.action,
                participants: update.participants
            });
            
            // To properly resync the group participants in DB, it's safer to re-fetch the entire group metadata
            // But we don't await strictly to not block the socket
            sock.groupMetadata(update.id).then(async (g) => {
                await prisma.group.updateMany({
                    where: { sessionId: dbSessionId as string, jid: update.id as string },
                    data: { participants: g.participants as any }
                });
            }).catch(e => {
                 logger.debug("Store", "Failed to refresh group participants metadata", e);
            });
        } catch (e) {
            logger.error("Store", "Error in group-participants.update handling", e);
        }
    });
};

/**
 * Extract a human-readable body + message type from a Baileys message.
 * Shared by the live path and the bulk history path.
 */
function extractMessageContent(msg: WAMessage): { text: string; messageType: string } {
    const messageContent = unwrapSoundStickerOnly(msg.message) || normalizeMessageContent(msg.message);
    let text = "";
    let messageType = "TEXT";

    // Check for interactive message (native flow / viewOnce wrapper)
    const rawMsg = msg.message as any;
    const interactiveMsg = messageContent?.interactiveMessage ||
        rawMsg?.viewOnceMessage?.message?.interactiveMessage ||
        rawMsg?.viewOnceMessageV2?.message?.interactiveMessage;

    // Extract content based on message type
    if (interactiveMsg) {
        messageType = "TEXT";
        const title = interactiveMsg.header?.title ? `*${interactiveMsg.header.title}*\n` : "";
        const body = interactiveMsg.body?.text || "";
        const footer = interactiveMsg.footer?.text ? `\n_${interactiveMsg.footer.text}_` : "";

        let buttonList = "";
        const rawBtns = interactiveMsg.nativeFlowMessage?.buttons || [];
        if (Array.isArray(rawBtns) && rawBtns.length > 0) {
            const btnTitles = rawBtns.map((b: any) => {
                try {
                    const parsed = typeof b.buttonParamsJson === "string" ? JSON.parse(b.buttonParamsJson) : b.buttonParamsJson;
                    return `[🔘 ${parsed?.display_text || parsed?.title || b.name}]`;
                } catch {
                    return `[🔘 ${b.name}]`;
                }
            });
            buttonList = `\n\n${btnTitles.join("  ")}`;
        }

        text = `${title}${body}${footer}${buttonList}`.trim() || "[Interactive Message]";
    } else if (messageContent?.interactiveResponseMessage) {
        messageType = "TEXT";
        const rm = messageContent.interactiveResponseMessage;
        const nativeParams = rm.nativeFlowResponseMessage?.paramsJson;
        let selectedId = "";
        try {
            if (nativeParams) {
                const parsed = JSON.parse(nativeParams);
                selectedId = parsed.id || parsed.item_id || "";
            }
        } catch { }
        const bodyText = rm.body?.text || "";
        const choice = bodyText || selectedId;
        text = choice ? `🔘 [Interactive Response] ${choice}` : "🔘 [Interactive Response]";
    } else if (messageContent?.buttonsResponseMessage) {
        messageType = "TEXT";
        const bm = messageContent.buttonsResponseMessage;
        const choice = bm.selectedDisplayText || bm.selectedButtonId || "";
        text = choice ? `🔘 [Button Response] ${choice}` : "🔘 [Button Response]";
    } else if (messageContent?.listResponseMessage) {
        messageType = "TEXT";
        const lm = messageContent.listResponseMessage;
        const choice = lm.title || lm.singleSelectReply?.selectedRowId || "";
        text = choice ? `📋 [List Response] ${choice}` : "📋 [List Response]";
    } else if (messageContent?.templateButtonReplyMessage) {
        messageType = "TEXT";
        const tm = messageContent.templateButtonReplyMessage;
        const choice = tm.selectedDisplayText || tm.selectedId || "";
        text = choice ? `🔘 [Button Reply] ${choice}` : "🔘 [Button Reply]";
    } else if (messageContent?.conversation) {
        text = messageContent.conversation;
    } else if (messageContent?.extendedTextMessage?.text) {
        text = messageContent.extendedTextMessage.text;
    } else if (messageContent?.imageMessage) {
        messageType = "IMAGE";
        text = messageContent.imageMessage.caption || "";
    } else if (messageContent?.videoMessage) {
        messageType = "VIDEO";
        text = messageContent.videoMessage.caption || "";
    } else if (messageContent?.audioMessage) {
        messageType = "AUDIO";
    } else if (messageContent?.documentMessage) {
        messageType = "DOCUMENT";
        text = messageContent.documentMessage.fileName || "";
    } else if (messageContent?.stickerMessage) {
        messageType = "STICKER";
    } else if (messageContent?.locationMessage) {
        messageType = "LOCATION";
        text = `${messageContent.locationMessage.degreesLatitude},${messageContent.locationMessage.degreesLongitude}`;
    } else if (messageContent?.contactMessage) {
        messageType = "CONTACT";
        text = messageContent.contactMessage.displayName || "";
    }

    return { text, messageType };
}

const HISTORY_IGNORED_TYPES = new Set([
    'protocolMessage',
    'senderKeyDistributionMessage',
    'reactionMessage',
    'keepInChatMessage'
]);

function chunkArray<T>(items: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
    return chunks;
}

/**
 * Convert a history-sync message into a DB row (no media download, no contact
 * upsert, no LID DB lookups — those made initial history sync crawl).
 */
type HistoryMessageRow = {
    sessionId: string;
    remoteJid: string;
    senderJid: string | null;
    fromMe: boolean;
    keyId: string;
    pushName: string | null;
    type: string;
    content: string;
    mediaUrl: null;
    status: "SENT" | "PENDING";
    timestamp: Date;
    quoteId: string | null;
};

function buildHistoryMessageRow(
    msg: WAMessage,
    dbSessionId: string,
    lidMap: Map<string, string>
): HistoryMessageRow | null {
    const keyId = msg.key?.id;
    const remoteJid = msg.key?.remoteJid;
    if (!msg.message || !keyId || !remoteJid) return null;

    const messageKeys = Object.keys(msg.message);
    if (messageKeys.length === 0 || messageKeys.every(k => HISTORY_IGNORED_TYPES.has(k))) return null;
    // Edits/revokes are applied later by the live handler; don't import them as new messages.
    if (messageKeys.includes('protocolMessage')) return null;

    const fromMe = !!msg.key.fromMe;
    const isGroup = remoteJid.endsWith("@g.us");
    const remoteJidAlt = msg.key.remoteJidAlt;

    const resolve = (jid?: string | null) => (jid && lidMap.get(jid)) || jid || null;

    const normalizedRemoteJid = resolve(remoteJid) || remoteJid;
    let senderJid: string | null = fromMe
        ? null
        : (isGroup
            ? (msg.key.participant || msg.participant || null)
            : (remoteJidAlt || remoteJid));
    if (senderJid) senderJid = resolve(senderJid);

    const { text, messageType } = extractMessageContent(msg);
    const timestamp = msg.messageTimestamp
        ? new Date((typeof msg.messageTimestamp === 'number' ? msg.messageTimestamp : Number(msg.messageTimestamp)) * 1000)
        : new Date();

    // Extract quoted message id (stanzaId) when present
    let quoteId: string | null = null;
    const msgObj = msg.message as any;
    for (const key of Object.keys(msgObj)) {
        const inner = msgObj[key];
        if (inner && typeof inner === 'object' && 'contextInfo' in inner) {
            const contextInfo = (inner as any).contextInfo;
            if (contextInfo?.stanzaId) { quoteId = contextInfo.stanzaId; break; }
        }
    }

    return {
        sessionId: dbSessionId,
        remoteJid: normalizeJid(normalizedRemoteJid),
        senderJid: senderJid ? normalizeJid(senderJid) : null,
        fromMe,
        keyId,
        pushName: msg.pushName || null,
        type: messageType,
        content: text,
        mediaUrl: null,
        status: fromMe ? "SENT" : "PENDING",
        timestamp,
        quoteId
    };
}

async function processAndSaveMessage(
    msg: WAMessage,
    dbSessionId: string,
    sessionId: string,
    triggerWebhook: boolean,
    sock?: WASocket,
    config?: any,
    io?: Server | null
) {
    const keyId = msg.key.id;
    const remoteJid = msg.key.remoteJid;
    const fromMe = msg.key.fromMe;
    const pushName = msg.pushName;
    const timestamp = msg.messageTimestamp
        ? new Date((typeof msg.messageTimestamp === 'number' ? msg.messageTimestamp : Number(msg.messageTimestamp)) * 1000)
        : new Date();

    // Filter out Protocol & Empty Messages
    if (!msg.message) return false;
    if (!keyId || !remoteJid) return false;

    // Ignore specific technical message types
    const messageKeys = Object.keys(msg.message);

    // Check for message edit/revoke protocol messages FIRST
    if (messageKeys.includes('protocolMessage')) {
        const pMessage = msg.message.protocolMessage;
        const targetKeyId = pMessage?.key?.id;

        // Message Edit (Type 14)
        if (pMessage?.type === 14 && targetKeyId) {
            const editContent = pMessage?.editedMessage;
            if (editContent) {
                // Determine new text
                const normalizedEdit = normalizeMessageContent(editContent);
                let newText = "";
                if (normalizedEdit?.conversation) newText = normalizedEdit.conversation;
                else if (normalizedEdit?.extendedTextMessage?.text) newText = normalizedEdit.extendedTextMessage.text;

                // Update DB safely
                await prisma.message.updateMany({
                    where: { sessionId: dbSessionId, keyId: targetKeyId },
                    data: { content: newText } // Note: we don't update timestamp of original
                });

                // Re-fetch & re-emit so frontend updates
                const updated = await prisma.message.findFirst({
                    where: { sessionId: dbSessionId, keyId: targetKeyId }
                });
                if (updated) {
                    io?.to(sessionId).emit("message.update", [{
                        ...updated,
                        timestamp: updated.timestamp instanceof Date ? updated.timestamp.toISOString() : updated.timestamp
                    }]);
                }

                // Trigger Webhook
                if (triggerWebhook) {
                    dispatchWebhook(sessionId, "message.edited", {
                        keyId: targetKeyId,
                        newContent: newText,
                        remoteJid,
                        fromMe
                    });
                }
            }
            return null; // Stop processing as new message
        }

        // Message Revoke/Deleted (Type 0)
        if (pMessage?.type === 0 && targetKeyId) {
            // Check anti-delete config
            let antiDeleteEnabled = false;
            try {
                const s = await prisma.session.findUnique({
                    where: { sessionId },
                    select: { config: true }
                });
                antiDeleteEnabled = !!(s?.config as any)?.antiDelete;
            } catch {}

            if (antiDeleteEnabled) {
                // Anti-delete: read original, keep content, append marker
                const orig = await prisma.message.findFirst({
                    where: { sessionId: dbSessionId, keyId: targetKeyId },
                    select: { content: true }
                });
                const preserved = (orig?.content || "") + "\n\n🛡️ [Deleted by sender — preserved]";
                await prisma.message.updateMany({
                    where: { sessionId: dbSessionId, keyId: targetKeyId },
                    data: { content: preserved }
                });
                // Re-fetch & re-emit so frontend updates
                const updated = await prisma.message.findFirst({
                    where: { sessionId: dbSessionId, keyId: targetKeyId }
                });
                if (updated) {
                    io?.to(sessionId).emit("message.update", [{
                        ...updated,
                        timestamp: updated.timestamp instanceof Date ? updated.timestamp.toISOString() : updated.timestamp
                    }]);
                }
            } else {
                // Normal: mark as deleted
                await prisma.message.updateMany({
                    where: { sessionId: dbSessionId, keyId: targetKeyId },
                    data: { content: "[This message was deleted]", status: "FAILED" }
                });
                const updated = await prisma.message.findFirst({
                    where: { sessionId: dbSessionId, keyId: targetKeyId }
                });
                if (updated) {
                    io?.to(sessionId).emit("message.update", [{
                        ...updated,
                        timestamp: updated.timestamp instanceof Date ? updated.timestamp.toISOString() : updated.timestamp
                    }]);
                }
            }

            // Trigger Webhook
            if (triggerWebhook) {
                dispatchWebhook(sessionId, "message.deleted", {
                    keyId: targetKeyId,
                    remoteJid,
                    fromMe
                });
            }
            return null;
        }
    }

    const ignoredTypes = [
        'protocolMessage',
        'senderKeyDistributionMessage',
        'reactionMessage', // Optional: User might want reactions, but usually "kosong" means junk
        'keepInChatMessage'
    ];

    // If message only contains ignored types, skip (since edit and revoke handled above)
    if (messageKeys.every(k => ignoredTypes.includes(k))) {
        logger.debug("Store", `Skipping technical message: ${keyId} (${messageKeys.join(', ')})`);
        return null;
    }

    // Check if message already exists to avoid duplicates
    // Baileys 'notify' event can sometimes trigger multiple times or for history
    // Baileys 'notify' event can sometimes trigger multiple times or for history
    const existingMessage = await prisma.message.findUnique({
        where: { sessionId_keyId: { sessionId: dbSessionId, keyId: keyId! } },
        select: { id: true, status: true }
    });

    if (existingMessage) {
        // Message exists! Update status if changed, but DO NOT re-trigger webhooks/bot
        if (fromMe && existingMessage.status !== 'SENT') {
            await prisma.message.update({
                where: { id: existingMessage.id },
                data: { status: 'SENT' }
            });
        }
        // Return null to indicate "Not New"
        return null;
    }

    // Debug fromMe issue (Keep this for a while)
    if (fromMe === undefined || fromMe === null) {
        logger.warn("Store", `[DEBUG] Message ${keyId} has fromMe=${fromMe}. Key:`, msg.key);
    }

    const { text, messageType } = extractMessageContent(msg);

    // Determine effective participant for groups
    // Determine effective participant for groups with standard logic
    const isGroup = remoteJid.endsWith("@g.us");
    const remoteJidAlt = msg.key.remoteJidAlt; // LID/Phone JID handling
    let senderJid = fromMe ? undefined : (isGroup ? (msg.key.participant || msg.participant) : remoteJid);

    // Prefer remoteJidAlt for DMs if available (matches webhook logic)
    if (!fromMe && !isGroup && remoteJidAlt) {
        senderJid = remoteJidAlt;
    }

    // --- Normalize LID JIDs to @s.whatsapp.net ---
    let normalizedRemoteJid = remoteJid;
    if (isLidJid(remoteJid)) {
        normalizedRemoteJid = await resolveToPhoneJid(remoteJid, dbSessionId, remoteJidAlt);
    }
    if (senderJid && isLidJid(senderJid)) {
        senderJid = await resolveToPhoneJid(senderJid, dbSessionId, remoteJidAlt);
    }


    // Extract contextInfo (quoted message ID)
    let quoteId: string | null = null;
    if (msg.message) {
        const msgObj = msg.message as any;
        for (const key of Object.keys(msgObj)) {
            const inner = msgObj[key];
            if (inner && typeof inner === 'object' && inner !== null && 'contextInfo' in inner) {
                const contextInfo = (inner as any).contextInfo;
                if (contextInfo?.stanzaId) {
                    quoteId = contextInfo.stanzaId;
                    break;
                }
            }
        }
    }

    try {
        const newMessage = await prisma.message.create({
            data: {
                sessionId: dbSessionId,
                remoteJid: normalizeJid(normalizedRemoteJid),
                senderJid,
                fromMe: fromMe || false,
                keyId,
                pushName,
                type: messageType as any,
                content: text,
                mediaUrl: null, // Populated asynchronously below so realtime emit isn't blocked
                status: fromMe ? "SENT" : "PENDING",
                timestamp,
                quoteId
            }
        });

        // Download media & dispatch webhook in the background so slow media
        // downloads never delay realtime Socket.IO delivery to the UI.
        (async () => {
            let fileUrl: string | null = null;
            try {
                fileUrl = await downloadAndSaveMedia(msg, sessionId);

                // Sound sticker: also grab the attached Ogg/Opus clip and store its URL
                // inside content as JSON so the chat UI can play it next to the sticker.
                let soundAudioUrl: string | null = null;
                const soundInfo = extractSoundStickerInfo(msg);
                if (soundInfo?.hasAudio) {
                    soundAudioUrl = await downloadSoundStickerAudio(msg, sessionId);
                }

                if (fileUrl) {
                    const updated = await prisma.message.update({
                        where: { id: newMessage.id },
                        data: {
                            mediaUrl: fileUrl,
                            ...(soundAudioUrl ? {
                                content: JSON.stringify({
                                    soundSticker: true,
                                    audioUrl: soundAudioUrl,
                                    seconds: soundInfo?.audioSeconds ?? null,
                                })
                            } : {})
                        }
                    });
                    io?.to(sessionId).emit("message.update", [{
                        ...updated,
                        timestamp: updated.timestamp instanceof Date ? updated.timestamp.toISOString() : updated.timestamp
                    }]);
                }
            } catch (e) {
                logger.error("Store", "Error downloading media in store", e);
            }

            if (triggerWebhook) {
                if (fromMe) {
                    onMessageSent(sessionId, msg, fileUrl).catch(e => logger.error("Webhook", "Error in onMessageSent", e));
                } else {
                    onMessageReceived(sessionId, msg, fileUrl).catch(e => logger.error("Webhook", "Error in onMessageReceived", e));
                }
            }
        })();
        
        // Ensure contact exists (Upsert Contact)
        const finalRemoteJid = normalizeJid(normalizedRemoteJid);
        if (remoteJid && !remoteJid.includes('@g.us') && !remoteJid.includes('status@broadcast')) {
            const contactJid = finalRemoteJid; // Use fully normalized JID
            const contactData: any = {
                sessionId: dbSessionId,
                jid: contactJid
            };

            // Only update name/notify if message is FROM the contact (not from me)
            if (!fromMe) {
                if (pushName) contactData.notify = pushName;
                if (pushName) contactData.name = pushName;
            }

            const contact = await prisma.contact.upsert({
                where: { sessionId_jid: { sessionId: dbSessionId, jid: contactJid } },
                create: {
                    sessionId: dbSessionId,
                    jid: contactJid,
                    notify: !fromMe ? pushName : undefined,
                    name: !fromMe ? pushName : undefined,
                    // @ts-ignore
                    remoteJidAlt: remoteJidAlt || undefined
                },
                update: !fromMe ? {
                    notify: pushName,
                    // @ts-ignore
                    remoteJidAlt: remoteJidAlt || undefined
                } : {}
            });

            // Welcome Message Logic
            if (!fromMe && triggerWebhook && config?.welcomeMessage && sock) {
                // Let's check if message count for this contact is exactly 1 (the one we just saved)
                const msgCount = await prisma.message.count({
                    where: { sessionId: dbSessionId, remoteJid: finalRemoteJid }
                });

                if (msgCount === 1) {
                    logger.info("Store", `Sending welcome message to ${finalRemoteJid}`);
                    await sock.sendMessage(finalRemoteJid, { text: config.welcomeMessage });
                }
            }
        }

        return newMessage;
    } catch (e: any) {
        logger.error("Store", "Error saving message query", e);
        throw e;
    }
}
// Placeholder - verified that I need to find the logic first
