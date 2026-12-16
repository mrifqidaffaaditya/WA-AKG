import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@prisma/client";
import { getAuthenticatedUser, canAccessSession, isAdmin } from "@/lib/api-auth";

// GET: List Auto Replies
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
        const q = (url.searchParams.get("q") || "").trim();
        const matchType = url.searchParams.get("matchType") || "ALL";
        const triggerType = url.searchParams.get("triggerType") || "ALL";
        const sort = url.searchParams.get("sort") || "newest";
        const page = Math.max(parseInt(url.searchParams.get("page") || "1", 10) || 1, 1);
        const pageSize = Math.min(Math.max(parseInt(url.searchParams.get("limit") || "25", 10) || 25, 1), 100);

        const where: Prisma.AutoReplyWhereInput = { sessionId: session.id };
        if (q) {
            where.OR = [
                { keyword: { contains: q } },
                { response: { contains: q } }
            ];
        }
        if (matchType !== "ALL") where.matchType = matchType;
        if (triggerType !== "ALL") where.triggerType = triggerType;

        const orderBy: Prisma.AutoReplyOrderByWithRelationInput =
            sort === "oldest" ? { createdAt: "asc" }
                : sort === "keyword" ? { keyword: "asc" }
                    : { createdAt: "desc" };

        const [rules, total] = await prisma.$transaction([
            prisma.autoReply.findMany({
                where,
                include: { session: true },
                orderBy: [orderBy, { id: "asc" }],
                take: pageSize,
                skip: (page - 1) * pageSize
            }),
            prisma.autoReply.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Auto-replies retrieved successfully",
            data: rules,
            total,
            page,
            pageSize,
            hasMore: page * pageSize < total
        });

    } catch (error) {
        console.error("Fetch auto replies error:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error", error: "Internal Server Error" }, { status: 500 });
    }
}

// POST: Create Auto Reply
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
        const { keyword, response, matchType, isMedia, mediaUrl, mediaType, triggerType } = body;

        if (!keyword || (!response && !mediaUrl)) {
            return NextResponse.json({ status: false, message: "Keyword and either response or media are required", error: "Missing required fields" }, { status: 400 });
        }

        if (isMedia && mediaUrl) {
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

        const createData: Prisma.AutoReplyUncheckedCreateInput = {
            sessionId: session.id,
            keyword,
            response,
            matchType: matchType || "EXACT",
            isMedia: isMedia || false,
            mediaUrl: mediaUrl || null,
            mediaType: mediaType || null,
            // @ts-ignore: triggerType exists in generated schema but may be stale in editor types
            triggerType: (triggerType as string) || "ALL"
        };

        const newRule = await prisma.autoReply.create({
            data: createData
        });

        return NextResponse.json({ status: true, message: "Auto-reply created successfully", data: newRule });

    } catch (error) {
        console.error("Create auto reply error:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error", error: "Internal Server Error" }, { status: 500 });
    }

}

