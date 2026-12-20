import makeWASocket, {
    DisconnectReason,
    fetchLatestBaileysVersion,
    fetchLatestWaWebVersion,
    makeCacheableSignalKeyStore,
    WASocket,
    ConnectionState
} from "@whiskeysockets/baileys";
import { prisma } from "@/lib/prisma";
import { usePrismaAuthState, AuthStateDecryptionError } from "./auth/usePrismaAuthState";
import { Server } from "socket.io";
import pino from "pino";
import { bindSessionStore } from "./store";
import { syncGroups } from "./store/groups";
import { bindContactSync } from "./store/contacts";
import { bindAutoReply } from "./store/autoreply";
import { bindPpGuard } from "./store/ppguard";
import { antispam } from "./antispam";
import { logger } from "@/lib/logger";
import { isInteractiveContent, handleInteractiveMessageDispatch } from "./interactive";
import { installSoundStickerCodec } from "./sound-sticker";

// Teach Baileys 7.0.0-rc14's protobuf about sound stickers (field 134 + StickerMessage.audioMessage).
installSoundStickerCodec();

const MAX_RECONNECT_ATTEMPTS = 5;
/** How many unexpected disconnects within the window before we stop a flapping session. */
const MAX_DISCONNECTS_PER_WINDOW = 8;
const DISCONNECT_WINDOW_MS = 10 * 60 * 1000;
/** How many full QR timeout cycles (~160s each) before stopping an unscanned session. */
const MAX_QR_CYCLES = 2;

/**
 * Resolve the WhatsApp Web client version dynamically.
 * `fetchLatestBaileysVersion` only tracks the Baileys repo and can trail the
 * live client version, which makes WhatsApp close the handshake with
 * 405/428 "Connection Failure" before any QR is emitted. Prefer the version
 * WhatsApp Web itself serves, and only fall back when that fetch fails.
 * Neither helper throws: they return `{ version, isLatest, error }`.
 */
async function resolveWaWebVersion(): Promise<[number, number, number] | undefined> {
    let lastGood: [number, number, number] | undefined;
    for (const fetchVersion of [fetchLatestWaWebVersion, fetchLatestBaileysVersion]) {
        try {
            const { version, isLatest, error } = await fetchVersion();
            if (version) lastGood = version as [number, number, number];
            if (error) logger.warn("Instance", `WA version fetch failed: ${String(error)}`);
            if (isLatest) return version as [number, number, number];
        } catch (e) {
            logger.warn("Instance", "WA version fetch threw", e);
        }
    }
    return lastGood;
}

export class WhatsAppInstance {
    socket: WASocket | null = null;
    qr: string | null = null;
    rq: string | null = null;
    status: string = "DISCONNECTED";
    sessionId: string;
    userId: string;
    io: Server;
    config: any = {};
    startTime: Date | null = null;
    pairingCode: string | null = null;

    isStopped: boolean = false;
    private isInitializing: boolean = false;
    private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    private healthCheckTimer: ReturnType<typeof setInterval> | null = null;
    private reconnectCount: number = 0;
    private qrRetryCount: number = 0;
    private dbSessionId: string | null = null;
    /** Timestamps of recent unexpected disconnects (used to stop flapping sessions). */
    private recentDisconnects: number[] = [];
    /** Called when instance auto-stops or logs out — lets manager remove it from Map */
    onRemovedFromManager: (() => void) | null = null;

    constructor(sessionId: string, userId: string, io: Server) {
        this.sessionId = sessionId;
        this.userId = userId;
        this.io = io;
    }

    private clearReconnectTimer() {
        if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
        }
    }

    private clearHealthCheckTimer() {
        if (this.healthCheckTimer) {
            clearInterval(this.healthCheckTimer);
            this.healthCheckTimer = null;
        }
    }

    /** Check if the underlying Baileys WebSocket is actually open. */
    isSocketAlive(): boolean {
        if (!this.socket) return false;
        const ws = (this.socket as any).ws;
        if (!ws) return true;
        if (ws.isClosed === true) return false;
        if (typeof ws.isOpen === "boolean") return ws.isOpen;
        return true;
    }

    private startHealthCheck() {
        this.clearHealthCheckTimer();
        this.healthCheckTimer = setInterval(() => {
            if (this.isStopped || this.isInitializing || this.status !== "CONNECTED") return;
            if (!this.isSocketAlive()) {
                logger.warn("Instance", `Zombie socket detected for ${this.sessionId} (status=CONNECTED but WS closed). Reconnecting...`);
                this.clearHealthCheckTimer();
                this.status = "DISCONNECTED";
                this.io?.to(this.sessionId).emit("connection.update", { status: "DISCONNECTED", qr: null });
                this.scheduleReconnect(1000);
            }
        }, 60_000);
    }

    private scheduleReconnect(delayMs: number) {
        this.clearReconnectTimer();
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            if (!this.isStopped) {
                this.init().catch(err => logger.error("Instance", `Reconnect init failed for ${this.sessionId}:`, err));
            }
        }, delayMs);
    }

    async init() {
        this.clearReconnectTimer();
        this.clearHealthCheckTimer();
        if (this.isStopped || this.isInitializing) {
            return;
        }
        this.isInitializing = true;

        try {
            const sessionData = await prisma.session.findUnique({
                where: { sessionId: this.sessionId },
                include: { botConfig: true }
            });
            if (!sessionData) {
                logger.warn("Instance", `Session ${this.sessionId} not found in DB, aborting init`);
                return;
            }
            this.dbSessionId = sessionData.id;
            this.config = sessionData?.config || {};
            const botConfig = (sessionData as any)?.botConfig;

            let authState;
            try {
                authState = await usePrismaAuthState(this.sessionId);
            } catch (error) {
                if (error instanceof AuthStateDecryptionError) {
                    // Credentials exist but belong to a different encryption key.
                    // Stop here instead of generating new creds (which causes a
                    // reconnect loop and destroys the still-recoverable old data).
                    this.status = "AUTH_ERROR";
                    this.isStopped = true;
                    this.socket = null;
                    logger.error("Instance", error.message);
                    this.io?.to(this.sessionId).emit("connection.update", { status: "AUTH_ERROR", qr: null });
                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "AUTH_ERROR", qr: null }
                    }).catch(() => {});
                    this.onRemovedFromManager?.();
                    return;
                }
                throw error;
            }

            if (this.isStopped) return;

            // Ensure any previous socket is closed before creating a new one so
            // overlapping connections cannot desync Signal keys or trigger 440/1020.
            if (this.socket) {
                try {
                    this.socket.ev.removeAllListeners("connection.update");
                    this.socket.end(undefined);
                } catch { /* ignore */ }
                this.socket = null;
            }

            const { state, saveCreds } = authState;
            const version = await resolveWaWebVersion();
            if (this.isStopped) return;

            // Only request full history on the very first link (when no `me.id`
            // is present yet). Note: `creds.registered` can remain `false` on
            // some migrated/older sessions even when `creds.me.id` is populated.
            // Set WA_SYNC_FULL_HISTORY=true to force the old behaviour.
            const syncFullHistory = !state.creds.me?.id || process.env.WA_SYNC_FULL_HISTORY === "true";

            const sock = makeWASocket({
                ...(version ? { version } : {}),
                logger: pino({ level: process.env.BAILEYS_LOG_LEVEL || "error" }) as any,
                printQRInTerminal: false,
                auth: {
                    creds: state.creds,
                    keys: makeCacheableSignalKeyStore(state.keys, pino({ level: process.env.BAILEYS_LOG_LEVEL || "error" }) as any),
                },
                browser: ["Ubuntu", "Chrome", "20.0.04"],
                markOnlineOnConnect: botConfig?.alwaysOnline ?? true,
                syncFullHistory,
                getMessage: async (key) => {
                    if (!this.dbSessionId || !key?.id) return undefined;
                    try {
                        const msg = await prisma.message.findUnique({
                            where: { sessionId_keyId: { sessionId: this.dbSessionId, keyId: key.id } },
                            select: { content: true }
                        });
                        return msg ? { conversation: msg.content || "" } : undefined;
                    } catch {
                        return undefined;
                    }
                },
            });
            this.socket = sock;

            // Attach Lekzo Baileys compatible helper methods
            const currentSocket = sock as any;
            currentSocket.newsletterId = async (url: string) => {
                const cleanUrl = url.trim();
                const inviteCode = cleanUrl.includes("/") ? cleanUrl.split("/").filter(Boolean).pop()! : cleanUrl;
                const meta = await currentSocket.newsletterMetadata("invite", inviteCode);
                return meta?.id || null;
            };
            currentSocket.checkWhatsApp = async (target: string) => {
                return await currentSocket.onWhatsApp(target);
            };

            // Apply Anti-Spam & Interactive Message Wrapper to sendMessage
            const originalSendMessage = sock.sendMessage.bind(sock);
            const sessionId = this.sessionId;
            sock.sendMessage = async function (jid: string, content: any, options?: any) {
                await antispam.enqueue(sessionId, jid, content);
                if (isInteractiveContent(content)) {
                    const interactiveMsg = await handleInteractiveMessageDispatch(sock, jid, content, options);
                    if (interactiveMsg) {
                        return interactiveMsg;
                    }
                }
                return originalSendMessage(jid, content, options);
            } as any;

            // Bind Store for DB Sync
            bindSessionStore(sock, this.sessionId, this.io);

            // Bind Contact Sync
            bindContactSync(sock, this.sessionId);

            sock.ev.on("creds.update", saveCreds);

            sock.ev.on("connection.update", async (update) => {
                await this.handleConnectionUpdate(update, sock);
            });
        } finally {
            this.isInitializing = false;
        }
    }

    async handleConnectionUpdate(update: Partial<ConnectionState>, sourceSocket?: WASocket) {
        if (sourceSocket && sourceSocket !== this.socket) {
            return;
        }
        const { connection, lastDisconnect, qr } = update;

        try {
            if (qr) {
                if (this.isStopped) return;
                // Reset reconnect count on new QR (user is re-scanning)
                this.reconnectCount = 0;
                this.qr = qr;
                this.status = "SCAN_QR";

                this.io?.to(this.sessionId).emit("connection.update", { status: this.status, qr });

                await prisma.session.update({
                    where: { sessionId: this.sessionId },
                    data: { qr, status: "SCAN_QR" }
                });
            }

            if (connection === "close") {
                this.clearHealthCheckTimer();
                const code = (lastDisconnect?.error as any)?.output?.statusCode;
                const reason = (lastDisconnect?.error as Error)?.message || "unknown";
                const isLoggedOut = code === DisconnectReason.loggedOut;

                if (isLoggedOut) {
                    // Logged out: stop permanently, remove from memory
                    this.clearReconnectTimer();
                    this.status = "LOGGED_OUT";
                    this.socket = null;
                    this.config = {};
                    this.io?.to(this.sessionId).emit("connection.update", { status: "LOGGED_OUT", qr: null });

                    logger.info("Instance", `Session ${this.sessionId} logged out. Deleting credentials...`);
                    try {
                        await prisma.$transaction([
                            prisma.session.update({
                                where: { sessionId: this.sessionId },
                                data: { status: "LOGGED_OUT", qr: null }
                            }),
                            prisma.authState.deleteMany({
                                where: { sessionId: this.sessionId }
                            })
                        ]);
                    } catch (e) { /* ignore */ }
                    logger.success("Instance", `Session ${this.sessionId} credentials deleted.`);

                    // Remove from memory manager
                    this.onRemovedFromManager?.();
                    return;
                }

                if (this.isStopped) {
                    // Explicitly stopped: preserve creds for restart
                    this.clearReconnectTimer();
                    this.status = "STOPPED";
                    this.socket = null;
                    this.reconnectCount = 0;
                    this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });

                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "STOPPED", qr: null }
                    }).catch(() => {});
                    logger.warn("Instance", `Session ${this.sessionId} stopped. Credentials preserved.`);

                    // Remove from memory manager
                    this.onRemovedFromManager?.();
                    return;
                }

                // Stop if another device/session replaced this connection, to avoid
                // an infinite kick/reconnect tug-of-war.
                if (code === DisconnectReason.connectionReplaced) {
                    this.clearReconnectTimer();
                    this.status = "STOPPED";
                    this.socket = null;
                    this.reconnectCount = 0;
                    this.isStopped = true;
                    this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });

                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "STOPPED", qr: null }
                    }).catch(() => {});
                    logger.warn("Instance", `Session ${this.sessionId} connection replaced (440). Auto-stopped.`);
                    this.onRemovedFromManager?.();
                    return;
                }

                // If we were waiting for a QR scan and it timed out (408), only
                // allow a couple of cycles instead of looping every 165s forever.
                if (this.status === "SCAN_QR" && code === DisconnectReason.timedOut) {
                    this.qrRetryCount++;
                    if (this.qrRetryCount >= MAX_QR_CYCLES) {
                        this.clearReconnectTimer();
                        this.status = "STOPPED";
                        this.socket = null;
                        this.reconnectCount = 0;
                        this.qrRetryCount = 0;
                        this.isStopped = true;
                        this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });

                        await prisma.session.update({
                            where: { sessionId: this.sessionId },
                            data: { status: "STOPPED", qr: null }
                        }).catch(() => {});
                        logger.warn("Instance",
                            `Session ${this.sessionId} QR scan timed out after ${MAX_QR_CYCLES} cycles. Auto-stopped.`
                        );
                        this.onRemovedFromManager?.();
                        return;
                    }
                }

                // 515 restartRequired is a normal WhatsApp handshake step (especially
                // right after QR pairing) — reconnect quickly without counting as flapping.
                if (code === DisconnectReason.restartRequired) {
                    this.status = "DISCONNECTED";
                    this.io?.to(this.sessionId).emit("connection.update", { status: "DISCONNECTED", qr: null });
                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "DISCONNECTED", qr: null }
                    }).catch(() => {});
                    logger.info("Instance", `Session ${this.sessionId} restart required (515). Reconnecting in 1s...`);
                    this.scheduleReconnect(1000);
                    return;
                }

                // Unexpected disconnect: track frequency in a time window to stop flapping.
                const now = Date.now();
                this.recentDisconnects = this.recentDisconnects.filter(t => now - t < DISCONNECT_WINDOW_MS);
                this.recentDisconnects.push(now);
                this.reconnectCount++;
                const flapping = this.recentDisconnects.length > MAX_DISCONNECTS_PER_WINDOW;

                if (!flapping) {
                    const delayMs = Math.min(30_000, 3000 * Math.pow(2, Math.min(this.reconnectCount - 1, 4)));
                    this.status = "DISCONNECTED";
                    this.io?.to(this.sessionId).emit("connection.update", { status: "DISCONNECTED", qr: null });
                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "DISCONNECTED", qr: null }
                    }).catch(() => {});

                    logger.warn("Instance",
                        `Session ${this.sessionId} disconnected (code: ${code ?? "unknown"}, reason: ${reason}). ` +
                        `Reconnecting in ${Math.round(delayMs / 1000)}s (attempt ${this.reconnectCount})...`
                    );
                    this.scheduleReconnect(delayMs);
                } else {
                    // Max retries exceeded — auto-stop
                    this.clearReconnectTimer();
                    this.status = "STOPPED";
                    this.socket = null;
                    this.reconnectCount = 0;
                    this.isStopped = true; // prevent further retries
                    this.io?.to(this.sessionId).emit("connection.update", { status: "STOPPED", qr: null });

                    await prisma.session.update({
                        where: { sessionId: this.sessionId },
                        data: { status: "STOPPED", qr: null }
                    }).catch(() => {});
                    logger.error("Instance",
                        `Session ${this.sessionId} is flapping (${this.recentDisconnects.length} disconnects in ` +
                        `${Math.round(DISCONNECT_WINDOW_MS / 60000)} min, last code: ${code ?? "unknown"}). Auto-stopped to protect the database.`
                    );

                    // Remove from memory manager
                    this.onRemovedFromManager?.();
                }
            }

            if (connection === "open") {
                // Connected — reset reconnect & QR counters
                this.clearReconnectTimer();
                this.reconnectCount = 0;
                this.qrRetryCount = 0;
                this.isStopped = false;
                this.status = "CONNECTED";
                this.qr = null;
                this.startTime = new Date();

                this.io?.to(this.sessionId).emit("connection.update", { status: "CONNECTED", qr: null });

                this.startHealthCheck();
                bindAutoReply(this.socket as WASocket, this.sessionId);
                bindPpGuard(this.socket as WASocket, this.sessionId);

                await prisma.session.update({
                    where: { sessionId: this.sessionId },
                    data: { status: "CONNECTED", qr: null }
                });

                // Run group sync in the background so large group lists don't
                // delay CONNECTED status or auto-reply binding.
                syncGroups(this.socket as WASocket, this.sessionId).catch((e) => {
                    logger.error("Instance", "Group sync failed:", e);
                });

                logger.success("Instance", `Session ${this.sessionId} connected and synced successfully`);
            }
        } catch (error: any) {
            if (error.code === 'P2025') {
                logger.warn("Instance", `Session ${this.sessionId} record not found during update. Stopping.`);
                this.socket?.end(undefined);
                this.socket = null;
            } else {
                logger.error("Instance", "Error in handleConnectionUpdate:", error);
            }
        }
    }

    async requestPairingCode(phoneNumber: string) {
        if (!this.socket) {
            throw new Error("Socket not initialized");
        }

        try {
            const cleanNumber = phoneNumber.replace(/[^0-9]/g, '');
            if (!cleanNumber) throw new Error("Invalid phone number");

            const code = await this.socket.requestPairingCode(cleanNumber);
            this.pairingCode = code;
            this.status = "SCAN_QR";

            this.io?.to(this.sessionId).emit("connection.update", {
                status: this.status,
                qr: this.qr,
                pairingCode: code
            });

            return code;
        } catch (error) {
            logger.error("Instance", "Pairing code error:", error);
            throw error;
        }
    }

    /** Reset reconnect/flapping counters (e.g. when the user clicks Start). */
    resetReconnectState() {
        this.clearReconnectTimer();
        this.reconnectCount = 0;
        this.qrRetryCount = 0;
        this.recentDisconnects = [];
        this.isStopped = false;
    }

    /** Clean shutdown without triggering reconnect */
    async shutdown() {
        this.isStopped = true;
        this.clearReconnectTimer();
        this.clearHealthCheckTimer();
        this.socket?.end(undefined);
        this.socket = null;
        this.reconnectCount = 0;
        this.qrRetryCount = 0;
    }
}
