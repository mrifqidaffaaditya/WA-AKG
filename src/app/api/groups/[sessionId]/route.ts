import { prisma } from "@/lib/prisma";
import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

// GET: List groups for a session with search, sort and pagination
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

        // Verify access
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        // Get internal ID
        const session = await prisma.session.findUnique({
            where: { sessionId: sessionId },
            select: { id: true }
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        const { searchParams } = new URL(request.url);
        const search = (searchParams.get("q") ?? searchParams.get("search") ?? "").trim();
        const pageRaw = parseInt(searchParams.get("page") || "1", 10);
        const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
        const limitParam = searchParams.get("limit") || "25";
        const isAll = limitParam === "all";
        const limitRaw = parseInt(limitParam, 10);
        const limit = isAll ? 0 : Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 25;
        const sortParam = searchParams.get("sort") || "subject";
        const order = searchParams.get("order") === "desc" ? "desc" : "asc";

        const where: any = { sessionId: session.id };
        if (search) {
            where.OR = [
                { subject: { contains: search } },
                { jid: { contains: search } },
                { description: { contains: search } }
            ];
        }

        const orderBy: any = (() => {
            switch (sortParam) {
                case "createdAt":
                    return { createdAt: order };
                case "creation":
                    return { creation: order };
                case "jid":
                    return { jid: order };
                case "subject":
                default:
                    return { subject: order };
            }
        })();

        const [groups, total] = await Promise.all([
            prisma.group.findMany({
                where,
                orderBy,
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit })
            }),
            prisma.group.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Groups retrieved successfully",
            data: groups,
            meta: {
                total,
                page: isAll ? 1 : page,
                limit: isAll ? total : limit,
                totalPages: isAll ? 1 : Math.ceil(total / limit),
                hasMore: isAll ? false : page * limit < total
            }
        });
    } catch (error) {
        console.error("Get groups error:", error);
        return NextResponse.json({ status: false, message: "Failed to fetch groups", error: "Failed to fetch groups" }, { status: 500 });
    }
}
