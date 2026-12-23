import { NextResponse, NextRequest } from "next/server";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, isSessionOwner } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

// Resolve the route sessionId (user-facing slug or internal CUID) to the internal Session row.
async function resolveSession(sessionId: string) {
    return prisma.session.findFirst({
        where: { OR: [{ id: sessionId }, { sessionId: sessionId }] },
        select: { id: true, sessionId: true }
    });
}

// Load a stored message by WhatsApp key id (or internal cuid); caller verifies session ownership.
async function loadStoredMessage(messageId: string) {
    return prisma.message.findFirst({
        where: { OR: [{ keyId: messageId }, { id: messageId }] },
        select: { keyId: true, remoteJid: true, senderJid: true, fromMe: true, sessionId: true }
    });
}

// Baileys group message keys need the sender participant; mirror chat.service.ts.
function resolveGroupParticipant(isGroup: boolean, fromMe: boolean, senderJid: string | null, remoteJid: string, ownJid?: string | null): string | undefined {
    if (!isGroup) return undefined;
    const raw = fromMe ? ownJid : (senderJid || remoteJid);
    if (!raw) return undefined;
    const [userPart, domain] = raw.split("@");
    const cleanUser = (userPart || "").split(":")[0];
    return domain ? `${cleanUser}@${domain}` : cleanUser;
}

// DELETE: Delete message for everyone
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string; messageId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, jid, messageId } = await params;

        // Destructive delete is restricted to the session owner (the connected account that sent
        // the message) or SUPERADMIN; shared collaborators are not the original sender.
        const isOwner = await isSessionOwner(user.id, user.role, sessionId);
        if (!isOwner) {
            return NextResponse.json({ status: false, message: "Forbidden - Only the original sender or session owner/admin can delete messages", error: "Forbidden" }, { status: 403 });
        }

        const dbSession = await resolveSession(sessionId);
        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        // Fail closed: the message must exist and belong to this internal session.
        const stored = await loadStoredMessage(messageId);
        if (!stored || stored.sessionId !== dbSession.id) {
            return NextResponse.json({ status: false, message: "Message not found in this session", error: "Message not found" }, { status: 404 });
        }

        const instance = waManager.getInstance(dbSession.sessionId);
        if (!instance?.socket) {
            return NextResponse.json({ status: false, message: "Session not ready", error: "Session not ready" }, { status: 503 });
        }

        const decodedJid = decodeURIComponent(jid);
        const targetJid = stored.remoteJid || decodedJid;
        const isGroup = targetJid.endsWith("@g.us");
        const participant = resolveGroupParticipant(isGroup, stored.fromMe, stored.senderJid, targetJid, instance.socket.user?.id);

        // Delete message for everyone; ownership/participant come from the stored row, never the client.
        await instance.socket.sendMessage(targetJid, { delete: {
            remoteJid: targetJid,
            fromMe: stored.fromMe,
            id: stored.keyId,
            participant
        }});

        return NextResponse.json({ status: true, message: "Message deleted for everyone" });

    } catch (error: any) {
        console.error("Delete message error:", error);
        
        if (error.message?.includes("too old") || error.message?.includes("time limit")) {
            return NextResponse.json({ status: false, message: "Cannot delete message older than 7 minutes", error: "Cannot delete message older than 7 minutes" }, { status: 400 });
        }
        
        return NextResponse.json({ status: false, message: "Failed to delete message", error: "Failed to delete message" }, { status: 500 });
    }
}

// PATCH: Edit a sent message
export async function PATCH(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string; messageId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, jid, messageId } = await params;
        const body = await request.json().catch(() => ({}));
        const { text } = body;

        if (!text) {
            return NextResponse.json({ status: false, message: "Text is required to edit message", error: "Bad Request" }, { status: 400 });
        }

        // Editing is restricted to the session owner (the original sender account) or SUPERADMIN.
        const isOwner = await isSessionOwner(user.id, user.role, sessionId);
        if (!isOwner) {
            return NextResponse.json({ status: false, message: "Forbidden - Only the original sender or session owner/admin can edit messages", error: "Forbidden" }, { status: 403 });
        }

        const dbSession = await resolveSession(sessionId);
        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        // Fail closed: the message must exist and belong to this internal session.
        const stored = await loadStoredMessage(messageId);
        if (!stored || stored.sessionId !== dbSession.id) {
            return NextResponse.json({ status: false, message: "Message not found in this session", error: "Message not found" }, { status: 404 });
        }

        // WhatsApp only supports editing messages originally sent by this connected account.
        if (!stored.fromMe) {
            return NextResponse.json({ status: false, message: "Only messages sent by this account can be edited", error: "Forbidden" }, { status: 403 });
        }

        const instance = waManager.getInstance(dbSession.sessionId);
        if (!instance?.socket) {
            return NextResponse.json({ status: false, message: "Session not ready", error: "Session not ready" }, { status: 503 });
        }

        const decodedJid = decodeURIComponent(jid);
        const targetJid = stored.remoteJid || decodedJid;

        await instance.socket.sendMessage(targetJid, {
            text: text,
            edit: {
                remoteJid: targetJid,
                id: stored.keyId,
                fromMe: stored.fromMe
            }
        });

        return NextResponse.json({ status: true, message: "Message edited successfully" });
    } catch (error: any) {
        console.error("Edit message error:", error);
        return NextResponse.json({ status: false, message: "Failed to edit message", error: error.message || "Failed to edit message" }, { status: 500 });
    }
}
