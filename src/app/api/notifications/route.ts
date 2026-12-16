
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(req: Request) {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });

    try {
        const { searchParams } = new URL(req.url);
        const scope = searchParams.get("scope");
        const isAdminScope = scope === "admin" || scope === "all";

        if (isAdminScope) {
            const currentUser = await prisma.user.findUnique({
                where: { id: session.user.id },
                select: { role: true }
            });
            if (currentUser?.role !== "SUPERADMIN") {
                return NextResponse.json({ status: false, message: "Forbidden: Only Superadmin can view all notifications", error: "Forbidden" }, { status: 403 });
            }
        }

        const search = (searchParams.get("q") ?? searchParams.get("search") ?? "").trim();
        const typeParam = searchParams.get("type") || "";
        const readParam = searchParams.get("read") || "";
        const pageRaw = parseInt(searchParams.get("page") || "1", 10);
        const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
        const limitRaw = parseInt(searchParams.get("limit") || "50", 10);
        const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 50;
        const sortParam = searchParams.get("sort") || "createdAt";
        const order = searchParams.get("order") === "asc" ? "asc" : "desc";

        const allowedTypes = ["INFO", "WARNING", "SUCCESS", "SYSTEM"];

        const where: any = isAdminScope ? {} : { userId: session.user.id };
        if (search) {
            where.OR = [
                { title: { contains: search } },
                { message: { contains: search } }
            ];
        }
        if (typeParam && allowedTypes.includes(typeParam)) {
            where.type = typeParam;
        }
        if (readParam) {
            if (readParam === "unread" || readParam === "false" || readParam === "0") {
                where.read = false;
            } else if (readParam === "read" || readParam === "true" || readParam === "1") {
                where.read = true;
            }
        }

        const orderBy: any = sortParam === "title"
            ? [{ title: order }, { createdAt: "desc" }]
            : [{ createdAt: order }, { id: "asc" }];

        const [notifications, total, unread] = await Promise.all([
            prisma.notification.findMany({
                where,
                orderBy,
                skip: (page - 1) * limit,
                take: limit,
                ...(isAdminScope
                    ? {
                        include: {
                            user: {
                                select: { id: true, name: true, email: true }
                            }
                        }
                    }
                    : {})
            }),
            prisma.notification.count({ where }),
            isAdminScope
                ? Promise.resolve(null)
                : prisma.notification.count({ where: { userId: session.user.id, read: false } })
        ]);

        return NextResponse.json({
            status: true,
            message: isAdminScope ? "All notifications fetched successfully" : "Notifications fetched successfully",
            data: notifications,
            meta: {
                total,
                page,
                limit,
                totalPages: Math.max(1, Math.ceil(total / limit)),
                hasMore: page * limit < total,
                ...(isAdminScope ? {} : { unread })
            }
        });
    } catch (e) {
        return NextResponse.json({ status: false, message: "Error fetching notifications", error: "Error fetching notifications" }, { status: 500 });
    }
}

export async function POST(req: Request) {
    const session = await auth();
    if (!session?.user?.id) return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });

    // Only SUPERADMIN can send global notifications
    // But system might trigger it too. For now check role.
    const user = await prisma.user.findUnique({ where: { id: session.user.id } });
    if (user?.role !== "SUPERADMIN") {
        return NextResponse.json({ status: false, message: "Forbidden: Only Superadmin can send notifications", error: "Forbidden" }, { status: 403 });
    }

    try {
        const { title, message, type, href, targetUserId, broadcast } = await req.json();

        if (broadcast) {
            // Send to ALL users
            const allUsers = await prisma.user.findMany({ select: { id: true } });
            const notifications = allUsers.map((u: { id: string }) => ({
                userId: u.id,
                title,
                message,
                type: type || "INFO",
                href,
                read: false
            }));

            await prisma.notification.createMany({ data: notifications });

            // Emit Socket.IO event for each user
            const io = (global as any).io;
            if (io) {
                allUsers.forEach((u: { id: string }) => {
                    io.to(`user:${u.id}`).emit('notification:new', {
                        userId: u.id,
                        title,
                        message,
                        type: type || "INFO",
                        href,
                        createdAt: new Date().toISOString(),
                        read: false
                    });
                });
            }

            return NextResponse.json({ status: true, message: "Notifications broadcasted successfully", data: { count: allUsers.length } });
        } else if (targetUserId) {
            // Send to specific user
            const notification = await prisma.notification.create({
                data: {
                    userId: targetUserId,
                    title,
                    message,
                    type: type || "INFO",
                    href,
                }
            });

            // Emit Socket.IO event
            const io = (global as any).io;
            if (io) {
                io.to(`user:${targetUserId}`).emit('notification:new', {
                    id: notification.id,
                    userId: targetUserId,
                    title,
                    message,
                    type: type || "INFO",
                    href,
                    createdAt: notification.createdAt
                });
            }

            return NextResponse.json({ status: true, message: "Notification sent successfully" });
        }

        return NextResponse.json({ status: false, message: "Invalid Request", error: "Provide targetUserId or broadcast=true" }, { status: 400 });

    } catch (e) {
        console.error(e);
        return NextResponse.json({ status: false, message: "Error creating notification", error: "Error creating notification" }, { status: 500 });
    }
}
