import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, isAdmin } from "@/lib/api-auth";
import bcrypt from "bcryptjs";
import { z } from "zod";

const createUserSchema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(6),
    role: z.enum(["SUPERADMIN", "STAFF", "USER"]).default("USER"),
});

export async function GET(request: NextRequest) {
    const user = await getAuthenticatedUser(request);

    // Only SUPERADMIN can list users
    if (!user || !isAdmin(user.role)) {
        return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 403 });
    }

    try {
        const { searchParams } = new URL(request.url);
        const search = (searchParams.get("q") ?? searchParams.get("search") ?? "").trim();
        const roleParam = searchParams.get("role") || "";
        const pageRaw = parseInt(searchParams.get("page") || "1", 10);
        const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
        const limitParam = searchParams.get("limit") || "25";
        const isAll = limitParam === "all";
        const limitRaw = parseInt(limitParam, 10);
        const limit = isAll ? 0 : Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 100) : 25;
        const sortParam = searchParams.get("sort") || "createdAt";
        const order = searchParams.get("order") === "desc" ? "desc" : "asc";

        const where: any = {};
        if (search) {
            where.OR = [
                { name: { contains: search } },
                { email: { contains: search } }
            ];
        }
        if (roleParam && ["SUPERADMIN", "STAFF", "USER"].includes(roleParam)) {
            where.role = roleParam;
        }

        const orderBy: any = (() => {
            switch (sortParam) {
                case "name":
                    return { name: order };
                case "email":
                    return { email: order };
                case "role":
                    return { role: order };
                case "createdAt":
                default:
                    return { createdAt: order };
            }
        })();

        const [users, total] = await Promise.all([
            prisma.user.findMany({
                where,
                orderBy,
                ...(isAll ? {} : { skip: (page - 1) * limit, take: limit }),
                select: {
                    id: true,
                    name: true,
                    email: true,
                    role: true,
                    createdAt: true,
                    _count: {
                        select: { sessions: true }
                    }
                }
            }),
            prisma.user.count({ where })
        ]);

        return NextResponse.json({
            status: true,
            message: "Users fetched successfully",
            data: users,
            meta: {
                total,
                page: isAll ? 1 : page,
                limit: isAll ? total : limit,
                totalPages: isAll ? 1 : Math.ceil(total / limit),
                hasMore: isAll ? false : page * limit < total
            }
        });
    } catch (error) {
        return NextResponse.json({ status: false, message: "Failed to fetch users", error: "Failed to fetch users" }, { status: 500 });
    }
}

export async function POST(request: NextRequest) {
    const user = await getAuthenticatedUser(request);

    // Only SUPERADMIN can create users
    if (!user || !isAdmin(user.role)) {
        return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 403 });
    }

    try {
        const body = await request.json();
        const parseResult = createUserSchema.safeParse(body);

        if (!parseResult.success) {
            return NextResponse.json({ status: false, message: "Validation error", error: parseResult.error.flatten() }, { status: 400 });
        }

        const { name, email, password, role } = parseResult.data;

        // Check if email exists
        const existing = await prisma.user.findUnique({ where: { email } });
        if (existing) {
            return NextResponse.json({ status: false, message: "Email already exists", error: "Email already exists" }, { status: 400 });
        }

        const hashedPassword = await bcrypt.hash(password, 10);

        const newUser = await prisma.user.create({
            data: {
                name,
                email,
                password: hashedPassword,
                role: role as any
            },
            select: {
                id: true,
                name: true,
                email: true,
                role: true,
                createdAt: true
            }
        });

        return NextResponse.json({ status: true, message: "User created successfully", data: newUser }, { status: 201 });

    } catch (error) {
        console.error("Create user error:", error);
        return NextResponse.json({ status: false, message: "Failed to create user", error: "Failed to create user" }, { status: 500 });
    }
}
