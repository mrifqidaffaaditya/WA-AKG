import { NextResponse, NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isSessionOwner } from "@/lib/api-auth";
import { z } from "zod";

const grantAccessSchema = z.object({
    email: z.string().email("Valid email is required"),
});

const revokeAccessSchema = z.object({
    userId: z.string().min(1, "User ID is required"),
});

// GET: List all users who have access to this session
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

        // Only session owner or SUPERADMIN can view access list
        const isOwner = await isSessionOwner(user.id, user.role, sessionId);
        if (!isOwner) {
            return NextResponse.json({ status: false, message: "Forbidden - Only session owner can manage access" }, { status: 403 });
        }

        // Resolve sessionId slug to DB id (non-admins only match their own rows)
        const ownerFilter = user.role === "SUPERADMIN" ? {} : { userId: user.id };
        const dbSession = await prisma.session.findFirst({
            where: {
                OR: [{ id: sessionId, ...ownerFilter }, { sessionId: sessionId, ...ownerFilter }]
            },
            select: { id: true, sessionId: true, name: true, userId: true }
        });

        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found" }, { status: 404 });
        }

        const url = new URL(request.url);
        const q = (url.searchParams.get("q") || "").trim();
        const pageParam = url.searchParams.get("page");
        const limitParam = url.searchParams.get("limit");
        const paginate = pageParam !== null || limitParam !== null;
        const page = Math.max(parseInt(pageParam || "1", 10) || 1, 1);
        const pageSize = Math.min(Math.max(parseInt(limitParam || "25", 10) || 25, 1), 100);

        const where: Prisma.SessionAccessWhereInput = { sessionId: dbSession.id };
        if (q) {
            where.user = {
                is: {
                    OR: [
                        { name: { contains: q } },
                        { email: { contains: q } }
                    ]
                }
            };
        }

        // Default path: keep the historical full-list response for existing clients.
        if (!q && !paginate) {
            const accessList = await prisma.sessionAccess.findMany({
                where,
                include: {
                    user: {
                        select: { id: true, name: true, email: true, role: true }
                    }
                },
                orderBy: { createdAt: "desc" }
            });

            return NextResponse.json({
                status: true,
                message: "Access list retrieved successfully",
                data: accessList
            });
        }

        const findManyArgs: Prisma.SessionAccessFindManyArgs = {
            where,
            include: {
                user: {
                    select: { id: true, name: true, email: true, role: true }
                }
            },
            orderBy: [{ createdAt: "desc" }, { id: "asc" }]
        };
        if (paginate) {
            findManyArgs.take = pageSize;
            findManyArgs.skip = (page - 1) * pageSize;
        }

        const [accessList, total] = await prisma.$transaction([
            prisma.sessionAccess.findMany(findManyArgs),
            prisma.sessionAccess.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Access list retrieved successfully",
            data: accessList,
            total,
            page: paginate ? page : 1,
            pageSize: paginate ? pageSize : total,
            hasMore: paginate ? page * pageSize < total : false
        });
    } catch (error) {
        console.error("Get session access error:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error" }, { status: 500 });
    }
}

// POST: Grant access to another user by email
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;

        // Only session owner or SUPERADMIN can grant access
        const isOwner = await isSessionOwner(user.id, user.role, sessionId);
        if (!isOwner) {
            return NextResponse.json({ status: false, message: "Forbidden - Only session owner can manage access" }, { status: 403 });
        }

        const body = await request.json();
        const parseResult = grantAccessSchema.safeParse(body);
        if (!parseResult.success) {
            return NextResponse.json({ status: false, message: "Validation error", error: parseResult.error.flatten() }, { status: 400 });
        }

        const { email } = parseResult.data;

        // Resolve session (non-admins only match their own rows)
        const ownerFilter = user.role === "SUPERADMIN" ? {} : { userId: user.id };
        const dbSession = await prisma.session.findFirst({
            where: {
                OR: [{ id: sessionId, ...ownerFilter }, { sessionId: sessionId, ...ownerFilter }]
            },
            select: { id: true, userId: true, name: true }
        });

        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found" }, { status: 404 });
        }

        // Find target user
        const targetUser = await prisma.user.findUnique({
            where: { email },
            select: { id: true, name: true, email: true, role: true }
        });

        if (!targetUser) {
            return NextResponse.json({ status: false, message: "User not found with that email" }, { status: 404 });
        }

        // Prevent granting access to session owner (they already have full access)
        if (targetUser.id === dbSession.userId) {
            return NextResponse.json({ status: false, message: "Cannot grant access to the session owner" }, { status: 400 });
        }

        // Prevent granting access to SUPERADMIN (they already have full access)
        if (targetUser.role === "SUPERADMIN") {
            return NextResponse.json({ status: false, message: "SUPERADMIN already has access to all sessions" }, { status: 400 });
        }

        // Check if access already exists
        const existing = await prisma.sessionAccess.findUnique({
            where: {
                sessionId_userId: {
                    sessionId: dbSession.id,
                    userId: targetUser.id
                }
            }
        });

        if (existing) {
            return NextResponse.json({ status: false, message: "User already has access to this session" }, { status: 409 });
        }

        // Create access
        const access = await prisma.sessionAccess.create({
            data: {
                sessionId: dbSession.id,
                userId: targetUser.id
            },
            include: {
                user: {
                    select: { id: true, name: true, email: true, role: true }
                }
            }
        });

        return NextResponse.json({
            status: true,
            message: `Access granted to ${targetUser.email}`,
            data: access
        }, { status: 201 });

    } catch (error) {
        console.error("Grant session access error:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error" }, { status: 500 });
    }
}

// DELETE: Revoke access from a user
export async function DELETE(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string }> }
) {
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized" }, { status: 401 });
        }

        const { sessionId } = await params;

        // Only session owner or SUPERADMIN can revoke access
        const isOwner = await isSessionOwner(user.id, user.role, sessionId);
        if (!isOwner) {
            return NextResponse.json({ status: false, message: "Forbidden - Only session owner can manage access" }, { status: 403 });
        }

        const body = await request.json();
        const parseResult = revokeAccessSchema.safeParse(body);
        if (!parseResult.success) {
            return NextResponse.json({ status: false, message: "Validation error", error: parseResult.error.flatten() }, { status: 400 });
        }

        const { userId: targetUserId } = parseResult.data;

        // Resolve session
        const dbSession = await prisma.session.findFirst({
            where: {
                OR: [{ id: sessionId }, { sessionId: sessionId }]
            },
            select: { id: true }
        });

        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found" }, { status: 404 });
        }

        // Check if access record exists
        const existing = await prisma.sessionAccess.findUnique({
            where: {
                sessionId_userId: {
                    sessionId: dbSession.id,
                    userId: targetUserId
                }
            }
        });

        if (!existing) {
            return NextResponse.json({ status: false, message: "Access record not found" }, { status: 404 });
        }

        await prisma.sessionAccess.delete({
            where: { id: existing.id }
        });

        // H-12: deactivate (UPDATE, never DELETE) the revoked collaborator's
        // webhooks for this session so they stop firing. dispatchWebhook also
        // revalidates current owner/collaborator access as defense in depth.
        await prisma.webhook.updateMany({
            where: { sessionId: dbSession.id, userId: targetUserId },
            data: { isActive: false }
        });

        return NextResponse.json({
            status: true,
            message: "Access revoked successfully",
            data: null
        });

    } catch (error) {
        console.error("Revoke session access error:", error);
        return NextResponse.json({ status: false, message: "Internal Server Error" }, { status: 500 });
    }
}