import { NextResponse, NextRequest } from "next/server";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, isSessionOwner } from "@/lib/api-auth";

export const SPAM_LIMITS = {
    defaultCount: 10,
    maxCount: 20,
    defaultDelayMs: 500,
    minDelayMs: 300,
    maxMessageLength: 65536
};

// Accept standard WhatsApp chat JIDs: user@server, group @g.us, @lid, @newsletter, @broadcast.
export function isValidChatJid(jid: string): boolean {
    if (!jid || typeof jid !== "string") return false;
    const j = jid.trim();
    if (!j || /\s/.test(j)) return false;
    return /^[^\s@]+@[^\s@]+$/.test(j) &&
        /@(g\.us|s\.whatsapp\.net|lid|newsletter|broadcast|[a-z0-9.-]+\.[a-z]{2,})$/i.test(j);
}

export type SpamParseResult =
    | { ok: true; message: string; count: number; delay: number }
    | { ok: false; error: string };

// Validate and clamp spam/bombing options so the endpoint cannot be used for unbounded rapid sends.
export function parseSpamBody(body: any): SpamParseResult {
    const message = typeof body?.message === "string" ? body.message : "";
    if (!message.trim()) {
        return { ok: false, error: "message is required" };
    }
    if (message.length > SPAM_LIMITS.maxMessageLength) {
        return { ok: false, error: `message too long (max ${SPAM_LIMITS.maxMessageLength} characters)` };
    }

    let count = body?.count === undefined || body?.count === null
        ? SPAM_LIMITS.defaultCount
        : Number(body.count);
    if (!Number.isInteger(count) || count < 1) {
        return { ok: false, error: "count must be a positive integer" };
    }
    if (count > SPAM_LIMITS.maxCount) count = SPAM_LIMITS.maxCount;

    let delay = body?.delay === undefined || body?.delay === null
        ? SPAM_LIMITS.defaultDelayMs
        : Number(body.delay);
    if (!Number.isFinite(delay) || delay < 0) {
        return { ok: false, error: "delay must be a non-negative number of milliseconds" };
    }
    if (delay < SPAM_LIMITS.minDelayMs) delay = SPAM_LIMITS.minDelayMs;

    return { ok: true, message, count, delay };
}

// POST: Send spam messages (rate/count limited, owner/admin only)
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, jid } = await params;

        // Bulk/abuse-prone send is restricted to the session owner or SUPERADMIN (not shared collaborators).
        const isOwner = await isSessionOwner(user.id, user.role, sessionId);
        if (!isOwner) {
            return NextResponse.json({ status: false, message: "Forbidden - Only session owner or admin can use bulk send", error: "Forbidden" }, { status: 403 });
        }

        const decodedJid = decodeURIComponent(jid);
        if (!isValidChatJid(decodedJid)) {
            return NextResponse.json({ status: false, message: "Invalid jid format", error: "Invalid jid" }, { status: 400 });
        }

        const body = await request.json().catch(() => ({}));
        const parsed = parseSpamBody(body);
        if (!parsed.ok) {
            return NextResponse.json({ status: false, message: parsed.error, error: parsed.error }, { status: 400 });
        }
        const { message, count, delay } = parsed;

        const instance = waManager.getInstance(sessionId);
        if (!instance?.socket) {
            return NextResponse.json({ status: false, message: "Session not ready", error: "Session not ready" }, { status: 503 });
        }

        // Run in background
        (async () => {
             for (let i = 0; i < count; i++) {
                 try {
                     await instance.socket!.sendMessage(decodedJid, { text: message });
                     await new Promise(r => setTimeout(r, delay));
                 } catch (e) {
                     console.error(`Spam failed ${i}`, e);
                 }
             }
        })();

        return NextResponse.json({ status: true, message: `Bombing ${count} messages started` });

    } catch (e) {
        console.error("Spam error", e);
        return NextResponse.json({ status: false, message: "Failed to start spam", error: "Failed to start spam" }, { status: 500 });
    }
}
