import { prisma } from "@/lib/prisma";
import type { WASocket, GroupMetadata } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";

export async function syncGroups(sock: WASocket, sessionId: string) {
    try {
        // Verify session exists and get the actual database ID
        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });

        if (!session) {
            logger.error("Store", `Session ${sessionId} does not exist, cannot sync groups`);
            return;
        }

        // Use session.id (cuid) for foreign key, not sessionId string
        const dbSessionId = session.id;

        const groups = await sock.groupFetchAllParticipating();
        const groupList = Object.values(groups);

        logger.info("Store", `Found ${groupList.length} groups for session ${sessionId}`);

        for (const g of groupList) {
            const payload = {
                subject: g.subject,
                description: g.desc,
                ownerJid: g.owner,
                restrict: g.restrict,
                announce: g.announce,
                participants: g.participants as any,
                metadata: g as any,
                isCommunity: g.isCommunity || false,
                linkedParentJid: g.linkedParent || null
            };

            // Two connection attempts for the same session can overlap (e.g. a
            // reconnect while the previous socket is still closing), which makes
            // concurrent upserts on the same row fail with MySQL/MariaDB 1020
            // ("Record has changed since last read"). Retry a couple of times
            // instead of losing the group metadata update.
            let saved = false;
            for (let attempt = 1; attempt <= 3 && !saved; attempt++) {
                try {
                    await prisma.group.upsert({
                        where: { sessionId_jid: { sessionId: dbSessionId, jid: g.id } },
                        create: {
                            sessionId: dbSessionId,
                            jid: g.id,
                            creation: g.creation ? new Date(g.creation * 1000) : undefined,
                            ...payload
                        },
                        update: payload
                    });
                    saved = true;
                } catch (e: any) {
                    const message = String(e?.message || e);
                    const transient = message.includes("1020") || message.includes("Record has changed");
                    if (!transient || attempt === 3) {
                        logger.error("Store", `Failed to sync group ${g.id}`, e);
                        break;
                    }
                    await new Promise(resolve => setTimeout(resolve, 100 * attempt));
                }
            }
        }
        logger.success("Store", `Synced ${groupList.length} groups for session ${sessionId}`);
    } catch (e) {
        logger.error("Store", "Failed to sync groups", e);
    }
}
