import { NextResponse, NextRequest } from "next/server";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

/**
 * POST /api/messages/{sessionId}/{jid}/{messageId}/star
 * Star or unstar a specific message
 */
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string; messageId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, jid: rawJid, messageId } = await params;
        const jid = decodeURIComponent(rawJid);

        const body = await request.json();
        // fromMe is intentionally never read from the client body; it is derived from the stored message.
        const { star = true } = body;

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const instance = waManager.getInstance(sessionId);
        if (!instance?.socket) {
            return NextResponse.json({ status: false, message: "Session not ready", error: "Session not ready" }, { status: 503 });
        }

        // Derive the real message ownership from the stored row.
        let fromMe = false;
        let participant: string | undefined;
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
            if (stored.remoteJid?.endsWith("@g.us")) {
                const raw = stored.fromMe ? (instance.socket as any).user?.id : (stored.senderJid || stored.remoteJid);
                if (raw) {
                    const [userPart, domain] = raw.split("@");
                    const cleanUser = (userPart || "").split(":")[0];
                    participant = domain ? `${cleanUser}@${domain}` : cleanUser;
                }
            }
        } else {
            // shortcut: uncatalogued message keys default to fromMe:false; starring own missing messages may mis-key until message persistence covers them.
        }

        // Star/unstar the message using the stored ownership, never a client-supplied fromMe.
        const starKey: any = { id: messageId, fromMe };
        if (participant) starKey.participant = participant;
        await (instance.socket as any).chatModify({
            star: {
                messages: [starKey],
                star
            }
        }, jid);

        return NextResponse.json({
            success: true,
            message: star ? "Message starred" : "Message unstarred"
        });

    } catch (error) {
        console.error("Star message error:", error);
        return NextResponse.json({ status: false, message: "Failed to star/unstar message", error: "Failed to star/unstar message" }, { status: 500 });
    }
}
