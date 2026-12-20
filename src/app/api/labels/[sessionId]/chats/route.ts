import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

// GET: Get chats assigned to a specific label OR get labels for a specific chat
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;
        const { searchParams } = new URL(request.url);
        const labelId = searchParams.get("labelId");
        const jid = searchParams.get("jid");

        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden" }, { status: 403 });
        }

        // Mode: Get labels assigned to a specific chat JID
        if (jid) {
            const chatLabels = await prisma.chatLabel.findMany({
                where: {
                    chatJid: decodeURIComponent(jid),
                    label: { sessionId }
                },
                include: {
                    label: { select: { id: true, name: true, colorHex: true } }
                }
            });
            return NextResponse.json({
                status: true,
                data: chatLabels.map(cl => ({
                    id: cl.id,
                    chatJid: cl.chatJid,
                    labelId: cl.labelId,
                    labelName: cl.label.name,
                    colorHex: cl.label.colorHex
                }))
            });
        }

        // Mode: Get all chat-label assignments (batch for label dots)
        if (!labelId && !jid) {
            const chatLabels = await prisma.chatLabel.findMany({
                where: { label: { sessionId } },
                include: {
                    label: { select: { colorHex: true, name: true } }
                }
            });
            return NextResponse.json({
                status: true,
                data: chatLabels.map(cl => ({
                    chatJid: cl.chatJid,
                    labelId: cl.labelId,
                    colorHex: cl.label.colorHex,
                    labelName: cl.label.name
                }))
            });
        }

        if (!labelId) {
            return NextResponse.json({ status: false, message: "labelId query param is required" }, { status: 400 });
        }

        // Verify label belongs to session
        const label = await prisma.label.findUnique({
            where: { id: labelId }
        });

        if (!label || label.sessionId !== sessionId) {
            return NextResponse.json({ status: false, message: "Label not found" }, { status: 404 });
        }

        // Resolve sessionId to dbSession id for contact lookup
        const dbSession = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });

        // Get chatLabels for this label with contact info
        const pageRaw = parseInt(searchParams.get("page") || "1", 10);
        const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
        const limitParam = searchParams.get("limit");
        const isAll = !limitParam || limitParam === "all";
        const limitRaw = parseInt(limitParam || "", 10);
        const limit = isAll ? 0 : Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 25;

        const [chatLabels, total] = await Promise.all([
            prisma.chatLabel.findMany({
                where: { labelId },
                orderBy: { createdAt: "desc" },
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit })
            }),
            prisma.chatLabel.count({ where: { labelId } })
        ]);

        // Enrich with contact names in a single query instead of one per chat.
        const contacts = dbSession && chatLabels.length > 0
            ? await prisma.contact.findMany({
                where: {
                    sessionId: dbSession.id,
                    jid: { in: chatLabels.map((cl) => cl.chatJid) }
                },
                select: { jid: true, name: true, notify: true }
            })
            : [];
        const contactByJid = new Map(contacts.map((contact) => [contact.jid, contact.name || contact.notify || undefined]));

        const enriched = chatLabels.map((cl) => ({
            id: cl.id,
            chatJid: cl.chatJid,
            labelId: cl.labelId,
            contactName: contactByJid.get(cl.chatJid)
        }));

        return NextResponse.json({
            status: true,
            data: enriched,
            meta: {
                total,
                page: isAll ? 1 : page,
                limit: isAll ? total : limit,
                totalPages: isAll ? 1 : Math.ceil(total / limit),
                hasMore: isAll ? false : page * limit < total
            }
        });

    } catch (error) {
        console.error("Get label chats error:", error);
        return NextResponse.json({ status: false, message: "Failed to get label chats" }, { status: 500 });
    }
}
