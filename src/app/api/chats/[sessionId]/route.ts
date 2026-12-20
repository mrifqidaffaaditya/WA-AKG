import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";

/**
 * GET /api/chats/{sessionId}
 * Chat list for a session, one row per remoteJid with the latest message.
 *
 * Query:
 *   q       search by contact name / notify / group subject / JID (server-side)
 *   filter  all | private | groups
 *   limit   page size (default 50, max 100)
 *   page    1-based page number
 *
 * Response data: [{ jid, name, notify, profilePic, lastMessage }]
 * pagination: { page, limit, hasMore }
 */

type ChatFilter = "all" | "private" | "groups";

const MAX_LIMIT = 100;
const MAX_SEARCH_IDS = 500;

function jidFilterWhere(filter: ChatFilter) {
    if (filter === "groups") return { remoteJid: { endsWith: "@g.us" } };
    if (filter === "private") {
        return {
            NOT: [
                { remoteJid: { endsWith: "@g.us" } },
                { remoteJid: { endsWith: "@broadcast" } },
                { remoteJid: { endsWith: "@newsletter" } },
            ],
        };
    }
    return { NOT: { remoteJid: { endsWith: "@broadcast" } } };
}

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;
        const { searchParams } = new URL(request.url);

        const q = (searchParams.get("q") || "").trim();
        const filterParam = searchParams.get("filter") || "all";
        const filter: ChatFilter = filterParam === "private" || filterParam === "groups" ? filterParam : "all";
        const limit = Math.min(Math.max(parseInt(searchParams.get("limit") || "50", 10) || 50, 1), MAX_LIMIT);
        const page = Math.max(parseInt(searchParams.get("page") || "1", 10) || 1, 1);
        const skip = (page - 1) * limit;

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true },
        });
        if (!session) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        const baseWhere: any = {
            sessionId: session.id,
            AND: [jidFilterWhere(filter)],
        };

        // Search is resolved server-side to a set of matching JIDs, then applied
        // to the message query so pagination stays correct (no limit-then-filter).
        if (q) {
            const [contacts, groups, messageMatches] = await Promise.all([
                prisma.contact.findMany({
                    where: {
                        sessionId: session.id,
                        OR: [
                            { jid: { contains: q } },
                            { name: { contains: q } },
                            { notify: { contains: q } },
                        ],
                    },
                    select: { jid: true },
                    take: MAX_SEARCH_IDS,
                }),
                prisma.group.findMany({
                    where: {
                        sessionId: session.id,
                        OR: [
                            { jid: { contains: q } },
                            { subject: { contains: q } },
                        ],
                    },
                    select: { jid: true },
                    take: MAX_SEARCH_IDS,
                }),
                prisma.message.findMany({
                    where: { sessionId: session.id, remoteJid: { contains: q } },
                    distinct: ["remoteJid"],
                    select: { remoteJid: true },
                    take: MAX_SEARCH_IDS,
                }),
            ]);

            const matchedJids = new Set<string>();
            contacts.forEach(c => matchedJids.add(c.jid));
            groups.forEach(g => matchedJids.add(g.jid));
            messageMatches.forEach(m => matchedJids.add(m.remoteJid));

            if (matchedJids.size === 0) {
                return NextResponse.json({ status: true, data: [], pagination: { page, limit, hasMore: false } });
            }
            baseWhere.AND.push({ remoteJid: { in: Array.from(matchedJids) } });
        }

        // Latest message timestamp per chat, newest chats first.
        const grouped = await prisma.message.groupBy({
            by: ["remoteJid"],
            where: baseWhere,
            _max: { timestamp: true },
            orderBy: { _max: { timestamp: "desc" } },
            skip,
            take: limit + 1,
        });

        const hasMore = grouped.length > limit;
        const pageRows = hasMore ? grouped.slice(0, limit) : grouped;
        const jids = pageRows.map(g => g.remoteJid);

        if (jids.length === 0) {
            return NextResponse.json({ status: true, data: [], pagination: { page, limit, hasMore: false } });
        }

        const latestPairs = pageRows
            .filter(g => g._max.timestamp)
            .map(g => ({ remoteJid: g.remoteJid, timestamp: g._max.timestamp as Date }));

        const [messages, contacts, groups] = await Promise.all([
            prisma.message.findMany({
                where: {
                    sessionId: session.id,
                    OR: latestPairs,
                },
                select: { remoteJid: true, content: true, timestamp: true, type: true },
            }),
            prisma.contact.findMany({
                where: { sessionId: session.id, jid: { in: jids } },
                select: { jid: true, name: true, notify: true, profilePic: true },
            }),
            prisma.group.findMany({
                where: { sessionId: session.id, jid: { in: jids } },
                select: { jid: true, subject: true },
            }),
        ]);

        const infoMap = new Map<string, { name: string | null; notify: string | null; profilePic: string | null }>();
        contacts.forEach(c => infoMap.set(c.jid, { name: c.name, notify: c.notify, profilePic: c.profilePic }));
        groups.forEach(g => infoMap.set(g.jid, { name: g.subject, notify: g.subject, profilePic: null }));

        const messageMap = new Map<string, { content: string | null; timestamp: Date; type: string }>();
        messages.forEach(m => {
            const existing = messageMap.get(m.remoteJid);
            if (!existing || m.timestamp > existing.timestamp) {
                messageMap.set(m.remoteJid, { content: m.content, timestamp: m.timestamp, type: m.type });
            }
        });

        const data = pageRows.map(g => {
            const info = infoMap.get(g.remoteJid);
            const msg = messageMap.get(g.remoteJid);
            return {
                jid: g.remoteJid,
                name: info?.name || null,
                notify: info?.notify || null,
                profilePic: info?.profilePic || null,
                lastMessage: msg
                    ? {
                        content: msg.content,
                        timestamp: msg.timestamp instanceof Date ? msg.timestamp.toISOString() : String(msg.timestamp),
                        type: msg.type,
                    }
                    : undefined,
            };
        });

        return NextResponse.json({ status: true, data, pagination: { page, limit, hasMore } });
    } catch (error) {
        console.error("Chat list error:", error);
        return NextResponse.json({ status: false, message: "Failed to load chats", error: "Failed to load chats" }, { status: 500 });
    }
}
