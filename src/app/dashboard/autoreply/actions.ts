"use server";

import { prisma } from "@/lib/prisma";
import { canAccessSession } from "@/lib/api-auth";
import { getAuthenticatedUserForAction } from "@/lib/server-action-auth";
import { Prisma } from "@prisma/client";

export type AutoReplyListQuery = {
    q?: string;
    matchType?: string;
    triggerType?: string;
    sort?: "newest" | "oldest" | "keyword";
    page?: number;
    pageSize?: number;
};

// Fetch rules directly from DB without API call. Filtering and paging happen in
// SQL so the page never loads the whole table for a session.
export async function getAutoReplies(sessionId: string, query: AutoReplyListQuery = {}) {
    const nextAuthSession = await getAuthenticatedUserForAction();
    if (!nextAuthSession) {
        throw new Error("Unauthorized");
    }

    const canAccess = await canAccessSession(nextAuthSession.id, nextAuthSession.role, sessionId);
    if (!canAccess) {
        throw new Error("Forbidden");
    }

    const session = await prisma.session.findUnique({
        where: { sessionId: sessionId },
        select: { id: true }
    });

    if (!session) {
        throw new Error("Session not found");
    }

    const where: Prisma.AutoReplyWhereInput = { sessionId: session.id };

    const q = (query.q || "").trim();
    if (q) {
        where.OR = [
            { keyword: { contains: q } },
            { response: { contains: q } }
        ];
    }
    if (query.matchType && query.matchType !== "ALL") {
        where.matchType = query.matchType;
    }
    if (query.triggerType && query.triggerType !== "ALL") {
        where.triggerType = query.triggerType;
    }

    const orderBy: Prisma.AutoReplyOrderByWithRelationInput =
        query.sort === "oldest" ? { createdAt: "asc" }
            : query.sort === "keyword" ? { keyword: "asc" }
                : { createdAt: "desc" };

    const pageSize = Math.min(Math.max(query.pageSize ?? 25, 1), 100);
    const page = Math.max(query.page ?? 1, 1);

    const [rules, total] = await prisma.$transaction([
        prisma.autoReply.findMany({
            where,
            orderBy: [orderBy, { id: "asc" }],
            take: pageSize,
            skip: (page - 1) * pageSize
        }),
        prisma.autoReply.count({ where })
    ]);

    return {
        data: rules,
        total,
        page,
        pageSize,
        hasMore: page * pageSize < total
    };
}

// Create a new auto reply directly to DB
export async function createAutoReply(sessionId: string, data: { keyword: string; response?: string; matchType: string; isMedia: boolean; mediaUrl?: string | null; mediaType?: string | null; triggerType: string }) {
    const nextAuthSession = await getAuthenticatedUserForAction();
    if (!nextAuthSession) {
        throw new Error("Unauthorized");
    }

    if (!data.keyword || (!data.response && !data.mediaUrl)) {
        throw new Error("Keyword and either response or media are required");
    }

    const canAccess = await canAccessSession(nextAuthSession.id, nextAuthSession.role, sessionId);
    if (!canAccess) {
        throw new Error("Forbidden");
    }

    const session = await prisma.session.findUnique({
        where: { sessionId: sessionId },
        select: { id: true }
    });

    if (!session) {
        throw new Error("Session not found");
    }

    const createData: Prisma.AutoReplyUncheckedCreateInput = {
        sessionId: session.id,
        keyword: data.keyword,
        response: data.response || null,
        matchType: data.matchType || "EXACT",
        isMedia: !!data.mediaUrl,
        mediaUrl: data.mediaUrl || null,
        mediaType: data.mediaType || null,
        // @ts-ignore
        triggerType: data.triggerType || "ALL"
    };

    const newRule = await prisma.autoReply.create({
        data: createData
    });

    return newRule;
}

export async function deleteAutoReply(sessionId: string, ruleId: string) {
    const nextAuthSession = await getAuthenticatedUserForAction();
    if (!nextAuthSession) {
        throw new Error("Unauthorized");
    }

    const rule = await prisma.autoReply.findUnique({
        where: { id: ruleId },
        include: { session: true }
    });

    if (!rule) {
        throw new Error("Rule not found");
    }

    const canAccess = await canAccessSession(nextAuthSession.id, nextAuthSession.role, rule.session.sessionId);
    if (!canAccess || rule.session.sessionId !== sessionId) {
        throw new Error("Forbidden");
    }

    await prisma.autoReply.delete({ where: { id: ruleId } });
    return { success: true };
}

export async function updateAutoReply(sessionId: string, ruleId: string, data: { keyword: string; response?: string; matchType: string; isMedia: boolean; mediaUrl?: string | null; mediaType?: string | null; triggerType: string }) {
    const nextAuthSession = await getAuthenticatedUserForAction();
    if (!nextAuthSession) {
        throw new Error("Unauthorized");
    }

    if (!data.keyword || (!data.response && !data.mediaUrl)) {
        throw new Error("Keyword and either response or media are required");
    }

    const rule = await prisma.autoReply.findUnique({
        where: { id: ruleId },
        include: { session: true }
    });

    if (!rule) {
        throw new Error("Rule not found");
    }

    const canAccess = await canAccessSession(nextAuthSession.id, nextAuthSession.role, rule.session.sessionId);
    if (!canAccess || rule.session.sessionId !== sessionId) {
        throw new Error("Forbidden");
    }

    const updateData: Prisma.AutoReplyUncheckedUpdateInput = {
        keyword: data.keyword,
        response: data.response || null,
        matchType: data.matchType || "EXACT",
        isMedia: !!data.mediaUrl,
        mediaUrl: data.mediaUrl || null,
        mediaType: data.mediaType || null,
        // @ts-ignore
        triggerType: data.triggerType || "ALL"
    };

    const updatedRule = await prisma.autoReply.update({
        where: { id: ruleId },
        data: updateData
    });

    return updatedRule;
}
