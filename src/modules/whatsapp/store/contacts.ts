import { prisma } from "@/lib/prisma";
import type { WASocket } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";

/**
 * Sync contacts from WhatsApp to database.
 * Uses proper Baileys events for syncing and correct Session.id foreign key.
 */
export function bindContactSync(sock: WASocket, sessionId: string) {
    // First, get the database Session ID (cuid)
    let dbSessionId: string | null = null;
    
    // Initialize by fetching the session ID
    (async () => {
        const session = await prisma.session.findUnique({
            where: { sessionId },
            select: { id: true }
        });
        if (session) {
            dbSessionId = session.id;
            logger.info("Store", `Contact sync initialized for session ${sessionId} (db: ${dbSessionId})`);
        } else {
            logger.error("Store", `Session ${sessionId} not found for contact sync`);
        }
    })();

    // Handle contacts.update event (fires when contacts are updated)
    sock.ev.on('contacts.update', async (updates) => {
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }
        
        logger.debug("Store", `Received ${updates.length} contact updates for session ${sessionId}`);
        for (const update of updates) {
            try {
                if (!update.id) continue;
                
                await prisma.contact.upsert({
                    where: { sessionId_jid: { sessionId: dbSessionId, jid: update.id } },
                    create: {
                        sessionId: dbSessionId,
                        jid: update.id,
                        name: update.name || update.notify,
                        notify: update.notify,
                        profilePic: update.imgUrl
                    },
                    update: {
                        name: update.name || undefined,
                        notify: update.notify || undefined,
                        profilePic: update.imgUrl || undefined
                    }
                });
            } catch (e) {
                logger.error("Store", `Failed to sync contact ${update.id}`, e);
            }
        }
    });

    // Also listen for messaging events to auto-create contacts
    sock.ev.on('messaging-history.set', async ({ chats, contacts, messages, isLatest }) => {
        if (!dbSessionId) {
            const session = await prisma.session.findUnique({ where: { sessionId }, select: { id: true } });
            if (!session) return;
            dbSessionId = session.id;
        }
        
        logger.info("Store", `Received messaging history: ${chats.length} chats, ${contacts?.length || 0} contacts, ${messages.length} messages`);
        
        // Merge chats + contacts into a single JID -> profile map, then insert
        // in bulk. Doing one upsert per contact made large history syncs slow.
        const profileMap = new Map<string, {
            jid: string;
            lid?: string;
            name?: string;
            notify?: string;
            verifiedName?: string;
        }>();

        for (const chat of chats as any[]) {
            if (!chat?.id || chat.id.includes('@g.us') || chat.id.includes('@broadcast')) continue;
            profileMap.set(chat.id, {
                jid: chat.id,
                lid: chat.lid || undefined,
                name: chat.name || undefined,
                notify: chat.notify || undefined,
            });
        }

        for (const contact of (contacts || []) as any[]) {
            if (!contact?.id) continue;
            const existing = profileMap.get(contact.id);
            profileMap.set(contact.id, {
                jid: contact.id,
                lid: contact.lid || existing?.lid,
                name: contact.name || contact.notify || existing?.name,
                notify: contact.notify || existing?.notify,
                verifiedName: contact.verifiedName || existing?.verifiedName,
            });
        }

        const rows = [...profileMap.values()].map(p => ({
            sessionId: dbSessionId as string,
            jid: p.jid,
            lid: p.lid,
            name: p.name,
            notify: p.notify,
            verifiedName: p.verifiedName,
        }));

        let inserted = 0;
        for (let i = 0; i < rows.length; i += 500) {
            try {
                const result = await prisma.contact.createMany({
                    data: rows.slice(i, i + 500),
                    skipDuplicates: true
                });
                inserted += result.count;
            } catch (e) {
                logger.error("Store", `Failed to bulk-sync contacts (batch ${i})`, e);
            }
        }

        logger.success("Store", `Synced ${inserted}/${rows.length} new contacts from messaging history for session ${sessionId}`);
    });
}
