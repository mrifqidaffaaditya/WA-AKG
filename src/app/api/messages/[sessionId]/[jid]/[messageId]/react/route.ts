import { NextResponse, NextRequest } from "next/server";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

// POST: Send reaction to message
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string; messageId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, jid, messageId } = await params;
        const body = await request.json();
        const { emoji } = body;

        // Emoji empty string is valid (removes reaction)
        if (emoji === undefined) {
            return NextResponse.json({ status: false, message: "emoji is required", error: "emoji is required" }, { status: 400 });
        }

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const instance = waManager.getInstance(sessionId);
        if (!instance?.socket) {
            return NextResponse.json({ status: false, message: "Session not ready", error: "Session not ready" }, { status: 503 });
        }

        const decodedJid = decodeURIComponent(jid);

        // Derive the real message ownership from the stored row; never trust client-supplied fromMe/participant.
        let fromMe = false;
        let participant: string | undefined;
        let targetJid = decodedJid;
        const dbSession = await prisma.session.findFirst({
            where: { OR: [{ id: sessionId }, { sessionId: sessionId }] },
            select: { id: true }
        });
        const stored = dbSession ? await prisma.message.findFirst({
            where: { sessionId: dbSession.id, OR: [{ keyId: messageId }, { id: messageId }] },
            select: { remoteJid: true, senderJid: true, fromMe: true }
        }) : null;

        if (stored) {
            fromMe = stored.fromMe;
            targetJid = stored.remoteJid || decodedJid;
            if (targetJid.endsWith("@g.us")) {
                const raw = stored.fromMe ? instance.socket.user?.id : (stored.senderJid || stored.remoteJid);
                if (raw) {
                    const [userPart, domain] = raw.split("@");
                    const cleanUser = (userPart || "").split(":")[0];
                    participant = domain ? `${cleanUser}@${domain}` : cleanUser;
                }
            }
        } else {
            // shortcut: uncatalogued message keys default to fromMe:false; reactions to own missing messages may mis-key until message persistence covers them.
        }

        // Send reaction (empty string removes reaction)
        const reactKey: any = { remoteJid: targetJid, fromMe, id: messageId };
        if (participant) reactKey.participant = participant;
        await instance.socket.sendMessage(targetJid, {
            react: {
                text: emoji,
                key: reactKey
            }
        });

        return NextResponse.json({ 
            success: true,
            message: emoji ? "Reaction sent" : "Reaction removed"
        });

    } catch (error) {
        console.error("Send reaction error:", error);
        return NextResponse.json({ status: false, message: "Failed to send reaction", error: "Failed to send reaction" }, { status: 500 });
    }
}
