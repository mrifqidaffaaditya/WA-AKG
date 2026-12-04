import crypto from "crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { AuthenticationCreds, AuthenticationState, BufferJSON, initAuthCreds, proto, SignalDataTypeMap } from "@whiskeysockets/baileys";
import { logger } from "@/lib/logger";
import { encryptData, decryptData } from "@/lib/crypto";

/**
 * Thrown when the stored WhatsApp credentials exist but cannot be decrypted
 * (usually because the encryption secret was rotated). We must NOT silently
 * replace them with fresh creds: doing so produced endless reconnect loops and
 * forced users to re-link their device.
 */
export class AuthStateDecryptionError extends Error {
    readonly code = "AUTH_STATE_DECRYPTION_FAILED";
    constructor(readonly sessionId: string, readonly key: string) {
        super(`Stored auth state for session ${sessionId} (${key}) cannot be decrypted. ` +
            `Restore the previous ENCRYPTION_KEY/AUTH_SECRET or re-link this session.`);
        this.name = "AuthStateDecryptionError";
    }
}

const UPSERT_CHUNK_SIZE = 200;
const DELETE_CHUNK_SIZE = 500;

function chunk<T>(items: T[], size: number): T[][] {
    const result: T[][] = [];
    for (let i = 0; i < items.length; i += size) {
        result.push(items.slice(i, i + size));
    }
    return result;
}

export const usePrismaAuthState = async (sessionId: string): Promise<{ state: AuthenticationState, saveCreds: () => Promise<void> }> => {

    /**
     * Decode a raw DB value. Throws if the payload cannot be decrypted.
     */
    const decodeValue = (value: unknown) => {
        const rawStr = typeof value === "string" ? value : JSON.stringify(value);
        return JSON.parse(decryptData(rawStr), BufferJSON.reviver);
    };

    // Read a single JSON value with Buffer handling & transparent decryption
    const readData = async (type: string, id: string) => {
        try {
            const key = `${type}-${id}`;
            const data = await prisma.authState.findUnique({
                where: { sessionId_key: { sessionId, key } }
            });
            if (!data || data.value === null || data.value === undefined) {
                return null;
            }

            try {
                return decodeValue(data.value);
            } catch (error) {
                // Credentials are critical: fail loudly so the instance can be
                // stopped and marked for re-authentication instead of flapping.
                if (type === "creds") {
                    throw new AuthStateDecryptionError(sessionId, key);
                }
                logger.warn("Auth", `Skipping undecryptable auth key ${key}. It will be regenerated if needed.`);
                return null;
            }
        } catch (error) {
            if (error instanceof AuthStateDecryptionError) throw error;
            logger.error("Auth", 'Error reading auth state:', error);
            return null;
        }
    };

    /**
     * Batch read: one SQL query for all requested ids instead of one query per
     * key. Baileys requests dozens/hundreds of keys at a time, which previously
     * hammered MariaDB during sync.
     */
    const getKeys = async (type: string, ids: string[]) => {
        const data: { [key: string]: any } = {};
        if (!ids || ids.length === 0) return data;

        const keys = ids.map(id => `${type}-${id}`);

        // Chunk the IN() list so a very large batch cannot exceed packet/
        // placeholder limits on MariaDB.
        const rowMap = new Map<string, unknown>();
        for (const keyBatch of chunk(keys, 1000)) {
            const rows = await prisma.authState.findMany({
                where: { sessionId, key: { in: keyBatch } },
                select: { key: true, value: true }
            });
            for (const row of rows) rowMap.set(row.key, row.value);
        }

        for (const id of ids) {
            const raw = rowMap.get(`${type}-${id}`);
            if (raw === null || raw === undefined) continue;

            try {
                let value = decodeValue(raw);
                if (type === 'app-state-sync-key' && value) {
                    value = proto.Message.AppStateSyncKeyData.fromObject(value);
                }
                data[id] = value;
            } catch (e) {
                // Non-critical key (pre-key/session/app-state). Skip it instead
                // of aborting the whole sync.
                logger.warn("Auth", `Skipping undecryptable auth key ${type}-${id}.`);
            }
        }
        return data;
    };

    /**
     * Batch write: chunked multi-row upsert + one deleteMany per chunk. Avoids
     * firing thousands of concurrent upserts, which was a major source of
     * MariaDB CPU spikes while syncing.
     */
    const setKeys = async (data: Record<string, Record<string, any> | undefined>) => {
        const upserts: Array<{ key: string, value: string }> = [];
        const deletes: string[] = [];

        for (const category in data) {
            const categoryData = data[category];
            if (!categoryData) continue;

            for (const id in categoryData) {
                const value = categoryData[id];
                const key = `${category}-${id}`;
                if (value) {
                    try {
                        const jsonStr = JSON.stringify(value, BufferJSON.replacer);
                        upserts.push({ key, value: encryptData(jsonStr) });
                    } catch (error) {
                        logger.error("Auth", `Failed to serialize auth key ${key}`, error);
                    }
                } else {
                    deletes.push(key);
                }
            }
        }

        for (const batch of chunk(upserts, UPSERT_CHUNK_SIZE)) {
            try {
                // The column is JSON, so the encrypted string must be JSON-encoded
                // (quoted) — exactly what Prisma writes for a Json field.
                const rows = batch.map(item =>
                    Prisma.sql`(${crypto.randomUUID()}, ${sessionId}, ${item.key}, ${JSON.stringify(item.value)})`
                );
                await prisma.$executeRaw`
                    INSERT INTO \`AuthState\` (\`id\`, \`sessionId\`, \`key\`, \`value\`)
                    VALUES ${Prisma.join(rows)}
                    ON DUPLICATE KEY UPDATE \`value\` = VALUES(\`value\`)
                `;
            } catch (error) {
                logger.error("Auth", "Error writing auth state batch:", error);
            }
        }

        for (const batch of chunk(deletes, DELETE_CHUNK_SIZE)) {
            try {
                await prisma.authState.deleteMany({
                    where: { sessionId, key: { in: batch } }
                });
            } catch (error) {
                // ignore
            }
        }
    };

    const creds: AuthenticationCreds = (await readData('creds', 'me')) || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: getKeys as AuthenticationState["keys"]["get"],
                set: setKeys as AuthenticationState["keys"]["set"],
            }
        },
        saveCreds: async () => {
            await setKeys({ creds: { me: creds } });
        }
    }
}
