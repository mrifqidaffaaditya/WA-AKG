import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden" }, { status: 403 });
        }

        const { searchParams } = new URL(request.url);
        const limit = Math.min(parseInt(searchParams.get("limit") || "20") || 20, 50);
        const offset = Math.max(parseInt(searchParams.get("offset") || "0") || 0, 0);
        const q = searchParams.get("q")?.trim();
        const status = searchParams.get("status")?.trim();
        const type = searchParams.get("type")?.trim();

        const where: Prisma.BroadcastLogWhereInput = { sessionId };
        if (q) where.message = { contains: q };
        if (type) where.type = type;
        if (status === "failed") {
            where.failed = { gt: 0 };
        } else if (status && ["running", "completed", "cancelled"].includes(status)) {
            where.status = status;
        }

        const [logs, total] = await Promise.all([
            prisma.broadcastLog.findMany({
                where,
                orderBy: { startedAt: "desc" },
                take: limit,
                skip: offset,
                include: {
                    _count: { select: { recipients: true } }
                }
            }),
            prisma.broadcastLog.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            data: logs,
            total,
            limit,
            offset,
            hasMore: offset + logs.length < total
        });
    } catch (e) {
        console.error("Broadcast history error:", e);
        return NextResponse.json({ status: false, message: "Failed to fetch history" }, { status: 500 });
    }
}
