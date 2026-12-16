import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";

export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; logId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, logId } = await params;

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden" }, { status: 403 });
        }

        const log = await prisma.broadcastLog.findFirst({
            where: { id: logId, sessionId }
        });

        if (!log) {
            return NextResponse.json({ status: false, message: "Broadcast not found" }, { status: 404 });
        }

        const { searchParams } = new URL(request.url);
        const q = searchParams.get("q")?.trim();
        const status = searchParams.get("status")?.trim();
        const limitParam = searchParams.get("limit");
        const limit = limitParam ? Math.min(parseInt(limitParam) || 50, 200) : undefined;
        const offset = Math.max(parseInt(searchParams.get("offset") || "0") || 0, 0);

        const recipientWhere: Prisma.BroadcastRecipientWhereInput = { broadcastLogId: logId };
        if (status && ["pending", "sent", "failed"].includes(status)) recipientWhere.status = status;
        if (q) {
            recipientWhere.OR = [
                { jid: { contains: q } },
                { error: { contains: q } }
            ];
        }

        const [recipients, recipientsTotal] = await Promise.all([
            prisma.broadcastRecipient.findMany({
                where: recipientWhere,
                orderBy: { id: "asc" },
                ...(limit ? { take: limit, skip: offset } : {})
            }),
            prisma.broadcastRecipient.count({ where: recipientWhere })
        ]);

        return NextResponse.json({
            status: true,
            data: {
                ...log,
                recipients,
                recipientsTotal,
                recipientsLimit: limit ?? null,
                recipientsOffset: offset
            }
        });
    } catch (e) {
        console.error("Broadcast detail error:", e);
        return NextResponse.json({ status: false, message: "Failed to fetch detail" }, { status: 500 });
    }
}
