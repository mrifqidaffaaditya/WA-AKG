import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { waManager } from "@/modules/whatsapp/manager";

import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Store counts are displayed as live "health" numbers and the session detail
 * page polls this endpoint every 3s. Running COUNT(*) against a 1M+ row Message
 * table every 3 seconds is pure DB CPU churn, so cache per session for a short
 * window. A 30s staleness is irrelevant for these counters.
 */
const COUNTS_TTL_MS = 30_000;

type StoreCounts = { contacts: number; groups: number; messages: number; at: number };

const globalForCounts = global as unknown as { __waAkgStoreCounts?: Map<string, StoreCounts> };
const countsCache = globalForCounts.__waAkgStoreCounts || new Map<string, StoreCounts>();
globalForCounts.__waAkgStoreCounts = countsCache;

async function getStoreCounts(dbSessionId: string): Promise<Omit<StoreCounts, "at">> {
    const cached = countsCache.get(dbSessionId);
    if (cached && Date.now() - cached.at < COUNTS_TTL_MS) {
        return { contacts: cached.contacts, groups: cached.groups, messages: cached.messages };
    }

    const [contacts, groups, messages] = await Promise.all([
        prisma.contact.count({ where: { sessionId: dbSessionId } }),
        prisma.group.count({ where: { sessionId: dbSessionId } }),
        prisma.message.count({ where: { sessionId: dbSessionId } })
    ]);

    countsCache.set(dbSessionId, { contacts, groups, messages, at: Date.now() });
    if (countsCache.size > 500) {
        // Prevent unbounded growth if many sessions are created/deleted.
        const oldest = [...countsCache.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (oldest) countsCache.delete(oldest[0]);
    }

    return { contacts, groups, messages };
}

export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const resolvedParams = await params;
        const sessionId = resolvedParams.sessionId;

        const auth = await getAuthenticatedUser(req);
        if (!auth) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const hasAccess = await canAccessSession(auth.id, auth.role, sessionId);
        if (!hasAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const instance = waManager.getInstance(sessionId);

        // Always resolve the database session ID to fetch real counts
        const dbSession = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });

        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found" }, { status: 404 });
        }

        const dbSessionId = dbSession.id;

        // Fetch real counts from database (cached for a short window), even when disconnected
        const { contacts: contactsCount, groups: groupsCount, messages: messagesCount } =
            await getStoreCounts(dbSessionId);

        if (!instance || instance.status !== "CONNECTED") {
            return NextResponse.json({
                status: true,
                message: "Session is not connected",
                data: { 
                    status: instance?.status || "DISCONNECTED", 
                    uptime: 0, 
                    ping: "Offline", 
                    store: { 
                        contacts: contactsCount, 
                        chats: groupsCount + contactsCount, 
                        messages: messagesCount 
                    } 
                }
            });
        }

        const uptime = instance.startTime ? Date.now() - instance.startTime.getTime() : 0;

        let pingStatus = "Unknown";
        try {
            if (instance.socket && instance.socket.ws) {
                const ws = instance.socket.ws as any;
                if (ws.readyState === 1) { // OPEN
                    pingStatus = "Online";
                }
            }
        } catch (e) { }




        return NextResponse.json({
            status: true,
            message: "Session metrics fetched",
            data: {
                status: instance.status,
                uptimeMs: uptime,
                ping: pingStatus,
                store: { 
                    contacts: contactsCount, 
                    chats: groupsCount + contactsCount, // Approximation of total chats
                    messages: messagesCount 
                } 
            }
        });

    } catch (error: any) {
        console.error("Session Monitor API Error:", error);
        return NextResponse.json({ status: false, message: error.message }, { status: 500 });
    }
}
