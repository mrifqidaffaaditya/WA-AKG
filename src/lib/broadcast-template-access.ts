import type { Prisma } from "@prisma/client";

// Session templates: anyone with access to that session. User templates: only their creator.
// Global templates (userId & sessionId null): readable by all, writable only by SUPERADMIN.
// Scope guards against cross-tenant template access (GHSA-hq2w-84rj-6x23).
export function templateAccessWhere(
    userId: string,
    userRole: string,
    sessionId: string,
    write = false
): Prisma.BroadcastTemplateWhereInput {
    const scope: Prisma.BroadcastTemplateWhereInput[] = [{ sessionId }, { sessionId: null, userId }];
    if (!write || userRole === "SUPERADMIN") scope.push({ sessionId: null, userId: null });
    return { OR: scope };
}
