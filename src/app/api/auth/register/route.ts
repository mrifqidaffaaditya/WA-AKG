import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { z } from "zod";
import { fixedWindowLimit, sweepExpiredBuckets } from "@/lib/rate-limit";

const registerSchema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    password: z.string().min(8),
    bootstrapSecret: z.string().optional(),
});

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const BOOTSTRAP_LOCK_NAME = "waakg_bootstrap";

// Periodically evict expired rate-limit buckets so the in-process Map stays bounded.
const rateLimitCleanup = setInterval(() => sweepExpiredBuckets(), RATE_LIMIT_WINDOW_MS);
rateLimitCleanup.unref?.();

function getClientIp(req: Request): string {
    const forwardedFor = req.headers.get("x-forwarded-for");
    if (forwardedFor) return forwardedFor.split(",")[0].trim();
    return req.headers.get("x-real-ip")?.trim() || "unknown";
}

// Constant-time validation of the one-time first-admin bootstrap secret.
function isBootstrapSecretValid(provided: string | undefined): boolean {
    const expected = process.env.BOOTSTRAP_SECRET;
    if (!expected || !provided) return false;
    // Hash both sides so unequal lengths do not make timingSafeEqual throw and
    // the comparison does not leak the expected secret's length.
    const providedHash = crypto.createHash("sha256").update(provided).digest();
    const expectedHash = crypto.createHash("sha256").update(expected).digest();
    return crypto.timingSafeEqual(providedHash, expectedHash);
}

export async function POST(req: Request) {
    try {
        // Middleware excludes /api, so enforce a tiny in-process limit here:
        // 10 registration attempts per IP per minute.
        const rateLimit = fixedWindowLimit(
            `register:${getClientIp(req)}`,
            RATE_LIMIT_MAX,
            RATE_LIMIT_WINDOW_MS
        );
        if (!rateLimit.allowed) {
            return NextResponse.json(
                { error: "Too many registration attempts. Please try again later." },
                {
                    status: 429,
                    headers: {
                        "Retry-After": String(
                            Math.max(1, Math.ceil((rateLimit.resetAt - Date.now()) / 1000))
                        ),
                    },
                }
            );
        }

        const body = await req.json();
        const { email, password, name, bootstrapSecret } = registerSchema.parse(body);
        const providedSecret =
            bootstrapSecret ?? req.headers.get("x-bootstrap-secret") ?? undefined;

        // Count, authorization checks and create run on one pooled connection inside
        // an interactive transaction. The MySQL advisory lock on that same connection
        // serializes concurrent first-admin bootstraps and closes the count->create TOCTOU race.
        const outcome = await prisma.$transaction(async (tx) => {
            let lockAcquired = false;
            try {
                try {
                    const lockRows = await tx.$queryRawUnsafe<{ acquired: number }[]>(
                        `SELECT GET_LOCK('${BOOTSTRAP_LOCK_NAME}', 10) AS acquired`
                    );
                    lockAcquired = Number(lockRows?.[0]?.acquired) === 1;
                    if (!lockAcquired) {
                        console.warn(
                            "Bootstrap advisory lock not acquired (timeout); continuing with transaction only."
                        );
                    }
                } catch (lockError) {
                    // Advisory locks unavailable (non-MySQL/MariaDB or restricted privileges).
                    // shortcut: residual TOCTOU window if GET_LOCK is unavailable; the BOOTSTRAP_SECRET
                    // gate and the unique email constraint still apply. Upgrade to a Redis/unique-marker
                    // lock for multi-instance or non-MySQL deployments.
                    console.warn(
                        "Bootstrap advisory lock unavailable; continuing with transaction only:",
                        lockError
                    );
                }

                // Check user count to allow first user as SUPERADMIN
                const userCount = await tx.user.count();

                if (userCount === 0) {
                    // Empty table: public first-admin bootstrap is closed unless a one-time
                    // BOOTSTRAP_SECRET is configured and the request proves possession of it.
                    if (!process.env.BOOTSTRAP_SECRET) {
                        return {
                            kind: "error" as const,
                            status: 503,
                            error:
                                "First-admin web registration is disabled because BOOTSTRAP_SECRET is not configured. Use scripts/setup-admin.js or the Docker ADMIN_EMAIL/ADMIN_PASSWORD bootstrap instead.",
                        };
                    }

                    if (!isBootstrapSecretValid(providedSecret)) {
                        return {
                            kind: "error" as const,
                            status: 403,
                            error: "Invalid or missing bootstrap secret.",
                        };
                    }
                } else {
                    // Check if registration is enabled
                    const systemConfig = await tx.systemConfig.findUnique({
                        where: { id: "default" },
                    });
                    if (!systemConfig || systemConfig.enableRegistration !== true) {
                        return {
                            kind: "error" as const,
                            status: 403,
                            error: "Registration is currently disabled by the administrator",
                        };
                    }
                }

                // Check if user already exists
                const existingUser = await tx.user.findUnique({
                    where: { email },
                });

                if (existingUser) {
                    return {
                        kind: "error" as const,
                        status: 400,
                        error: "User with this email already exists",
                    };
                }

                // Hash the password
                const hashedPassword = await bcrypt.hash(password, 10);

                // First user becomes SUPERADMIN, subsequent users are USER (least privilege)
                const assignedRole = userCount === 0 ? "SUPERADMIN" : "USER";

                // Create the user
                const newUser = await tx.user.create({
                    data: {
                        name,
                        email,
                        password: hashedPassword,
                        role: assignedRole as any,
                    },
                });

                return { kind: "ok" as const, user: newUser };
            } finally {
                if (lockAcquired) {
                    try {
                        await tx.$queryRawUnsafe(
                            `SELECT RELEASE_LOCK('${BOOTSTRAP_LOCK_NAME}')`
                        );
                    } catch {
                        // The named lock auto-releases when the session/connection ends.
                    }
                }
            }
        }, {
            // GET_LOCK waits up to 10s; keep the interactive transaction alive beyond that.
            maxWait: 12_000,
            timeout: 20_000,
        });

        if (outcome.kind === "error") {
            return NextResponse.json({ error: outcome.error }, { status: outcome.status });
        }

        const newUser = outcome.user;

        return NextResponse.json({
            success: true,
            message: "User registered successfully",
            user: { id: newUser.id, name: newUser.name, email: newUser.email },
        });
    } catch (error: any) {
        if (error instanceof z.ZodError) {
            return NextResponse.json(
                { error: "Invalid registration data provided" },
                { status: 400 }
            );
        }

        console.error("Registration error:", error);
        return NextResponse.json(
            { error: "Internal server error during registration" },
            { status: 500 }
        );
    }
}
