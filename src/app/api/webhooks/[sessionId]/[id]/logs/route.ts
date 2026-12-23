import { NextResponse, NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getAuthenticatedUser, canAccessSession, isAdmin } from "@/lib/api-auth";

/**
 * MySQL returns JSON columns as strings for raw queries; the dialog expects objects.
 */
function parseJsonColumn(value: unknown) {
    if (typeof value !== "string") return value;
    const trimmed = value.trim();
    if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
    try {
        return JSON.parse(trimmed);
    } catch {
        return value;
    }
}

/**
 * GET /api/webhooks/[sessionId]/[id]/logs
 * Query: limit, offset, status (SUCCESS|FAILED), q (search payload, url, event, error).
 */
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; id: string }> }
) {
    const user = await getAuthenticatedUser(request);
    if (!user) {
        return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
    }

    const { sessionId, id } = await params;
    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50"), 200);
    const offset = Math.max(parseInt(searchParams.get("offset") || "0"), 0);
    const statusParam = searchParams.get("status");
    const status = statusParam === "SUCCESS" || statusParam === "FAILED" ? statusParam : undefined;
    const q = (searchParams.get("q") || "").trim();

    const hasAccess = await canAccessSession(user.id, user.role, sessionId);
    if (!hasAccess) {
        return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
    }

    // Resolve session by either CUID or WhatsApp sessionId
    const session = await prisma.session.findFirst({
        where: {
            OR: [
                { id: sessionId },
                { sessionId: sessionId }
            ]
        },
        select: { id: true }
    });

    if (!session) {
        return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
    }

    // Verify webhook access. H-01: non-admins only match their own webhooks.
    const webhook = await prisma.webhook.findFirst({
        where: {
            id,
            OR: [
                isAdmin(user.role)
                    ? { sessionId: session.id }
                    : { sessionId: session.id, userId: user.id },
                { sessionId: null, userId: user.id }
            ]
        }
    });

    if (!webhook) {
        return NextResponse.json({ status: false, message: "Webhook not found", error: "Webhook not found" }, { status: 404 });
    }

    try {
        // Without a search term, Prisma filters are enough.
        if (!q) {
            const where = { webhookId: id, ...(status ? { status } : {}) };
            const [logs, total] = await Promise.all([
                prisma.webhookLog.findMany({
                    where,
                    orderBy: { createdAt: "desc" },
                    take: limit,
                    skip: offset
                }),
                prisma.webhookLog.count({ where })
            ]);

            return NextResponse.json({
                status: true,
                data: logs,
                total,
                limit,
                offset
            });
        }

        // Payload search: requestBody is a JSON column, so compare its text form.
        // INSTR with a bound parameter keeps the query free of LIKE wildcards.
        const needle = q.toLowerCase();
        const statusClause = status ? Prisma.sql`AND \`status\` = ${status}` : Prisma.empty;

        const [logs, countRows] = await Promise.all([
            prisma.$queryRaw<any[]>`
                SELECT * FROM \`WebhookLog\`
                WHERE \`webhookId\` = ${id}
                ${statusClause}
                AND (
                    INSTR(LOWER(CAST(\`requestBody\` AS CHAR)), ${needle}) > 0
                    OR INSTR(LOWER(\`requestUrl\`), ${needle}) > 0
                    OR INSTR(LOWER(\`event\`), ${needle}) > 0
                    OR INSTR(LOWER(COALESCE(\`errorMessage\`, '')), ${needle}) > 0
                )
                ORDER BY \`createdAt\` DESC
                LIMIT ${Prisma.raw(String(limit))} OFFSET ${Prisma.raw(String(offset))}
            `,
            prisma.$queryRaw<{ count: bigint }[]>`
                SELECT COUNT(*) AS count FROM \`WebhookLog\`
                WHERE \`webhookId\` = ${id}
                ${statusClause}
                AND (
                    INSTR(LOWER(CAST(\`requestBody\` AS CHAR)), ${needle}) > 0
                    OR INSTR(LOWER(\`requestUrl\`), ${needle}) > 0
                    OR INSTR(LOWER(\`event\`), ${needle}) > 0
                    OR INSTR(LOWER(COALESCE(\`errorMessage\`, '')), ${needle}) > 0
                )
            `
        ]);

        const countValue = countRows[0]?.count;
        return NextResponse.json({
            status: true,
            data: logs.map((log) => ({
                ...log,
                requestBody: parseJsonColumn(log.requestBody),
                requestHeaders: parseJsonColumn(log.requestHeaders),
            })),
            total: typeof countValue === "bigint" ? Number(countValue) : Number(countValue || 0),
            limit,
            offset
        });
    } catch (error) {
        console.error("Fetch webhook logs error:", error);
        return NextResponse.json({ status: false, message: "Failed to fetch webhook logs", error: "Failed to fetch webhook logs" }, { status: 500 });
    }
}
