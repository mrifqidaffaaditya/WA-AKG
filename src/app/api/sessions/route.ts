import { NextResponse, NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { waManager } from "@/modules/whatsapp/manager";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, getAccessibleSessions, isAdmin } from "@/lib/api-auth";

export const dynamic = 'force-dynamic';

/**
 * Same shape as the session list used by the dashboard helpers. Kept local so the
 * query path can page in the database without loading every session up front.
 */
const SESSION_LIST_INCLUDE = {
    user: {
        select: {
            name: true,
            email: true
        }
    },
    botConfig: true,
    webhooks: true
} satisfies Prisma.SessionInclude;

function buildOrderBy(
    sort: string,
    order: Prisma.SortOrder
): Prisma.SessionOrderByWithRelationInput[] {
    switch (sort) {
        case "name":
            return [{ name: order }, { id: "asc" }];
        case "status":
            return [{ status: order }, { createdAt: "desc" }];
        case "sessionId":
            return [{ sessionId: order }, { id: "asc" }];
        case "updatedAt":
            return [{ updatedAt: order }, { id: "asc" }];
        default:
            return [{ createdAt: order }, { id: "asc" }];
    }
}

function sanitizeSharedWebhooks(sessions: any[], userId: string, role: string) {
    if (isAdmin(role)) return sessions;

    return sessions.map(session => {
        if (session.userId === userId) return session;

        return {
            ...session,
            webhooks: (session.webhooks || []).map((wh: any) => {
                const { secret, ...safeWh } = wh;
                return safeWh;
            })
        };
    });
}

// GET: Fetch sessions (filtered by user role)
// Query: q, status=CONNECTED|DISCONNECTED, owned=1, sort=createdAt|name|status|sessionId|updatedAt,
//        order=asc|desc, page, limit. Without query params the response is unchanged.
export async function GET(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const url = new URL(request.url);
        const hasQuery = ["q", "status", "owned", "page", "limit", "sort", "order"]
            .some(key => url.searchParams.has(key));

        // Default path: keep the historical full-list response for existing clients.
        if (!hasQuery) {
            const sessions = await getAccessibleSessions(user.id, user.role);
            return NextResponse.json({ status: true, message: "Sessions retrieved successfully", data: sessions });
        }

        const q = (url.searchParams.get("q") || "").trim();
        const statusParam = (url.searchParams.get("status") || "").toUpperCase();
        const ownedOnly = ["1", "true"].includes((url.searchParams.get("owned") || "").toLowerCase());
        const sort = url.searchParams.get("sort") || "createdAt";
        const order: Prisma.SortOrder = (url.searchParams.get("order") || "desc").toLowerCase() === "asc" ? "asc" : "desc";

        const pageParam = url.searchParams.get("page");
        const limitParam = url.searchParams.get("limit");
        const paginate = pageParam !== null || limitParam !== null;
        const page = Math.max(parseInt(pageParam || "1", 10) || 1, 1);
        const pageSize = Math.min(Math.max(parseInt(limitParam || "25", 10) || 25, 1), 100);

        const filters: Prisma.SessionWhereInput[] = [];

        if (ownedOnly) {
            if (!isAdmin(user.role)) {
                filters.push({ userId: user.id });
            }
        } else if (!isAdmin(user.role)) {
            filters.push({
                OR: [
                    { userId: user.id },
                    { sessionAccesses: { some: { userId: user.id } } }
                ]
            });
        }

        if (q) {
            filters.push({
                OR: [
                    { name: { contains: q } },
                    { sessionId: { contains: q } },
                    {
                        user: {
                            is: {
                                OR: [
                                    { name: { contains: q } },
                                    { email: { contains: q } }
                                ]
                            }
                        }
                    }
                ]
            });
        }

        if (statusParam === "CONNECTED") {
            filters.push({ status: "CONNECTED" });
        } else if (statusParam === "DISCONNECTED") {
            filters.push({ status: { not: "CONNECTED" } });
        }

        const where: Prisma.SessionWhereInput = filters.length > 0 ? { AND: filters } : {};

        const findManyArgs: Prisma.SessionFindManyArgs = {
            where,
            include: SESSION_LIST_INCLUDE,
            orderBy: buildOrderBy(sort, order)
        };
        if (paginate) {
            findManyArgs.take = pageSize;
            findManyArgs.skip = (page - 1) * pageSize;
        }

        const [sessions, total] = await prisma.$transaction([
            prisma.session.findMany(findManyArgs),
            prisma.session.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Sessions retrieved successfully",
            data: sanitizeSharedWebhooks(sessions, user.id, user.role),
            total,
            page: paginate ? page : 1,
            pageSize: paginate ? pageSize : total,
            hasMore: paginate ? page * pageSize < total : false
        });
    } catch (error) {
        console.error("Get sessions error:", error);
        return NextResponse.json({ status: false, message: "Failed to fetch sessions", error: "Failed to fetch sessions" }, { status: 500 });
    }
}

// POST: Create new session (always for the authenticated user)
export async function POST(request: NextRequest) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json();
        const { name, sessionId } = body;

        if (!name) {
            return NextResponse.json({ status: false, message: "Session name is required", error: "Session name is required" }, { status: 400 });
        }

        // Create session for the authenticated user
        const session = await waManager.createSession(user.id, name, sessionId);
        return NextResponse.json({ status: true, message: "Session created successfully", data: session });
    } catch (error: any) {
        if (typeof error?.message === "string" && (error.message.startsWith("Session ID"))) {
            return NextResponse.json({ status: false, message: error.message, error: error.message }, { status: 400 });
        }
        console.error("Create session error:", error);
        return NextResponse.json({ status: false, message: "Failed to create session", error: "Failed to create session" }, { status: 500 });
    }
}