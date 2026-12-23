import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { isValidCustomSessionId } from "@/lib/session-id";
import { WhatsAppInstance } from "./instance";
import { Server } from "socket.io";
import { initScheduler } from "@/lib/cron";
import { logger } from "@/lib/logger";
import { antispam } from "./antispam";

export class WhatsAppManager {
    private static instance: WhatsAppManager;
    private sessions: Map<string, WhatsAppInstance> = new Map();
    public io: Server | null = null;

    private constructor() {
        initScheduler();
    }

    public static getInstance(): WhatsAppManager {
        if (!WhatsAppManager.instance) {
            WhatsAppManager.instance = new WhatsAppManager();
        }
        return WhatsAppManager.instance;
    }

    setup(io: Server) {
        this.io = io;
    }

    async loadSessions() {
        if (!this.io) throw new Error("Socket.IO not initialized in WhatsAppManager");
        // Only resume sessions that are expected to be online. Sessions that the
        // user explicitly stopped (STOPPED), logged out, or that previously
        // failed authentication must not auto-start — otherwise every restart
        // spawns reconnect loops against WhatsApp and floods the database.
        const sessions = await prisma.session.findMany({
            where: {
                status: { in: ["CONNECTED", "DISCONNECTED", "SCAN_QR"] }
            },
            select: { sessionId: true, userId: true, status: true }
        });

        let started = 0;
        for (const session of sessions) {
            // Only auto-init sessions that have stored credentials
            const authCount = await prisma.authState.count({
                where: { sessionId: session.sessionId }
            });
            if (authCount === 0) {
                // No credentials — session was created but never connected
                // Set to STOPPED so it doesn't spam reconnect
                await prisma.session.update({
                    where: { sessionId: session.sessionId },
                    data: { status: "STOPPED" }
                }).catch(() => {});
                continue;
            }

            const instance = new WhatsAppInstance(session.sessionId, session.userId, this.io);
            instance.onRemovedFromManager = () => this.removeInstance(session.sessionId);
            this.sessions.set(session.sessionId, instance);
            await instance.init();
            started++;
        }
        logger.success("Manager", `Loaded ${started} sessions (${sessions.length - started} idle skipped).`);
    }

    async createSession(userId: string, name: string, customSessionId?: string) {
        if (!this.io && (global as any).io) {
            this.io = (global as any).io;
        }

        if (!this.io) {
            logger.error("Manager", "Socket.IO not initialized in WhatsAppManager");
            throw new Error("Socket.IO not initialized");
        }

        const sessionId = customSessionId || crypto.randomUUID();

        if (customSessionId) {
            if (!isValidCustomSessionId(customSessionId)) {
                throw new Error("Session ID must be 3-64 characters (letters, numbers, - or _)");
            }
            // Session.id and Session.sessionId are both accepted as path params; keep the namespaces disjoint
            // so a user-chosen sessionId can never alias another user's session id (GHSA-c7xh-4972-89pv).
            const collision = await prisma.session.findFirst({
                where: { OR: [{ id: customSessionId }, { sessionId: customSessionId }] },
                select: { id: true }
            });
            if (collision) {
                throw new Error("Session ID already in use");
            }
        }

        const session = await prisma.session.create({
            data: {
                userId,
                name,
                sessionId,
                status: "STOPPED", // Default: stopped, user must click Start
                botConfig: {
                    create: {
                        enabled: true,
                        botMode: "OWNER",
                        autoReplyMode: "ALL"
                    }
                }
            }
        });

        // Don't init socket — user clicks Start manually
        logger.info("Manager", `Session ${sessionId} created (STOPPED). User must click Start to connect.`);
        return session;
    }

    public getInstance(sessionId: string) {
        return this.sessions.get(sessionId);
    }

    /** Remove instance from memory manager (cleanup after stop/logout) */
    public removeInstance(sessionId: string) {
        const inst = this.sessions.get(sessionId);
        if (inst) {
            logger.info("Manager", `Removing session ${sessionId} from memory.`);
            this.sessions.delete(sessionId);
        }
        // Release rate-limit history/queues/config cache for stopped/logged-out/deleted sessions.
        antispam.clearSession(sessionId);
    }

    async deleteSession(sessionId: string) {
        const instance = this.sessions.get(sessionId);
        if (instance) {
            await instance.shutdown();
        }
        this.removeInstance(sessionId);
        await prisma.session.delete({ where: { sessionId } });
    }

    async stopSession(sessionId: string) {
        const instance = this.sessions.get(sessionId);
        if (instance) {
            await instance.shutdown();
            instance.status = "STOPPED";
            this.io?.to(sessionId).emit("connection.update", { status: "STOPPED", qr: null });
            await prisma.session.update({
                where: { sessionId },
                data: { status: "STOPPED" }
            }).catch(() => {});
            // Remove from memory immediately (removeInstance also clears antispam queues/history)
            this.removeInstance(sessionId);
        }
    }

    async startSession(sessionId: string) {
        // If already running (connected and alive, or waiting for QR), do nothing
        const existingInstance = this.sessions.get(sessionId);
        if (
            existingInstance &&
            (existingInstance.status === "SCAN_QR" ||
                (existingInstance.status === "CONNECTED" && existingInstance.isSocketAlive()))
        ) {
            return;
        }

        const session = await prisma.session.findUnique({ where: { sessionId }, select: { userId: true } });
        if (!session) throw new Error("Session not found");

        // Create fresh instance
        let instance = this.sessions.get(sessionId);
        if (!instance) {
            instance = new WhatsAppInstance(sessionId, session.userId, this.io!);
            instance.onRemovedFromManager = () => this.removeInstance(sessionId);
            this.sessions.set(sessionId, instance);
        } else {
            // Reset stopped/reconnect flags for retry
            instance.resetReconnectState();
        }

        await instance.init();

        // If stored credentials cannot be decrypted, the only way forward is a
        // fresh pairing. Whether the key can be restored is up to the operator:
        // init() already tried the configured keys, so at this point the stored
        // state is unusable. Clear it and show a new QR instead of looping.
        if (instance.status === "AUTH_ERROR") {
            logger.warn("Manager", `Clearing undecryptable auth state for ${sessionId}; a new pairing is required.`);
            await prisma.authState.deleteMany({ where: { sessionId } });
            instance.resetReconnectState();
            await instance.init();
        }
    }

    async restartSession(sessionId: string) {
        await this.stopSession(sessionId);
        await new Promise(resolve => setTimeout(resolve, 1000));
        await this.startSession(sessionId);
    }

    async requestPairingCode(sessionId: string, phoneNumber: string) {
        const instance = this.sessions.get(sessionId);
        if (!instance) throw new Error("Instance not found or not running");
        return await instance.requestPairingCode(phoneNumber);
    }
}

const globalForWhatsapp = global as unknown as { waManager: WhatsAppManager };

export const waManager = globalForWhatsapp.waManager || WhatsAppManager.getInstance();

globalForWhatsapp.waManager = waManager;