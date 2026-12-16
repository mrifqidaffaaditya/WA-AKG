import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import moment from "moment-timezone";

// GET: List Scheduled Messages
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;

        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId: sessionId },
            select: { id: true }
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        const url = new URL(request.url);
        const tab = url.searchParams.get("tab") || "pending";

        const q = (url.searchParams.get("q") || "").trim();
        const type = url.searchParams.get("type") || "ALL";
        const statusParam = url.searchParams.get("status") || "ALL";
        const sort = url.searchParams.get("sort") || (tab === "history" ? "desc" : "asc");
        const page = Math.max(parseInt(url.searchParams.get("page") || "1", 10) || 1, 1);
        const pageSize = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "25", 10) || 25, 1), 100);

        const whereClause: Prisma.ScheduledMessageWhereInput = { sessionId: session.id };
        const orderByClause: Prisma.ScheduledMessageOrderByWithRelationInput = { sendAt: sort === "asc" ? "asc" : "desc" };

        if (tab === "history") {
            whereClause.status = ["SENT", "FAILED"].includes(statusParam)
                ? statusParam
                : { in: ["SENT", "FAILED"] };
        } else {
            whereClause.status = "PENDING";
        }

        if (q) {
            whereClause.OR = [
                { content: { contains: q } },
                { jid: { contains: q } }
            ];
        }

        if (type === "group") whereClause.jid = { endsWith: "@g.us" };
        else if (type === "newsletter") whereClause.jid = { endsWith: "@newsletter" };
        else if (type === "personal") whereClause.jid = { endsWith: "@s.whatsapp.net" };
        else if (type === "recurring") whereClause.cronExpression = { not: null };

        const [messages, total] = await prisma.$transaction([
            prisma.scheduledMessage.findMany({
                where: whereClause,
                include: { session: true },
                orderBy: [orderByClause, { id: "asc" }],
                take: pageSize,
                skip: (page - 1) * pageSize
            }),
            prisma.scheduledMessage.count({ where: whereClause })
        ]);

        return NextResponse.json({
            status: true,
            message: "Scheduled messages retrieved successfully",
            data: messages,
            total,
            page,
            pageSize,
            hasMore: page * pageSize < total
        });

    } catch (error) {
        return NextResponse.json({ status: false, message: "Internal Server Error", error: "Internal Server Error" }, { status: 500 });
    }
}

// POST: Create Scheduled Message
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const { sessionId } = await params;

        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const body = await request.json();
        const { jid, content, sendAt, mediaUrl, mediaType, cronExpression, recurrenceRule } = body;

        if (!jid || (!content && !mediaUrl) || !sendAt) {
            return NextResponse.json({ status: false, message: "Missing required fields (JID, Content/Media, SendAt)", error: "Missing required fields" }, { status: 400 });
        }

        if (mediaUrl) {
            const { validateSafeUrl } = await import("@/lib/security");
            const urlValidation = await validateSafeUrl(mediaUrl);
            if (!urlValidation.valid) {
                return NextResponse.json(
                    { status: false, message: `Invalid media URL: ${urlValidation.error}`, error: urlValidation.error },
                    { status: 400 }
                );
            }
        }

        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const session = await prisma.session.findUnique({
            where: { sessionId: sessionId },
            select: { id: true }
        });

        if (!session) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        // Fetch system timezone
        // @ts-ignore
        const systemConfig = await prisma.systemConfig.findUnique({ where: { id: "default" } });
        const timezone = systemConfig?.timezone || "Asia/Jakarta";

        console.log(`[Scheduler:POST] Received sendAt: ${sendAt}, using timezone: ${timezone}`);
        const utcDate = moment.tz(sendAt, timezone).toDate();
        console.log(`[Scheduler:POST] Resolved UTC Date: ${utcDate.toISOString()}`);

        const scheduled = await prisma.scheduledMessage.create({
            data: {
                sessionId: session.id,
                jid,
                content,
                mediaUrl,
                mediaType,
                cronExpression,
                recurrenceRule,
                sendAt: utcDate,
                status: "PENDING"
            }
        });

        return NextResponse.json({ status: true, message: "Message scheduled successfully", data: scheduled });

    } catch (error) {
        console.error("Schedule error:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error", error: "Internal Server Error" }, { status: 500 });
    }

}

