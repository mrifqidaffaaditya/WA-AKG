import crypto from "crypto";
import { logger } from "./logger";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12; // Standard 96-bit IV for GCM
const PREFIX = "enc:v1:";

/**
 * Derives a 32-byte encryption key from a secret.
 */
function deriveKey(secret: string): Buffer {
    return crypto.createHash("sha256").update(secret).digest();
}

/**
 * Returns every key that may have been used to encrypt stored data.
 *
 * Primary key: ENCRYPTION_KEY (recommended), falling back to AUTH_SECRET for
 * backwards compatibility.
 *
 * Legacy keys: ENCRYPTION_KEY_OLD / ENCRYPTION_KEY_PREVIOUS (comma-separated
 * allowed). These make key rotation safe: new writes use the primary key while
 * existing rows encrypted with an older key can still be read. This is what
 * previously broke WhatsApp sessions (and forced users to re-login) whenever
 * AUTH_SECRET changed.
 */
function getDecryptionSecrets(): string[] {
    const raw = [
        process.env.ENCRYPTION_KEY,
        process.env.ENCRYPTION_KEY_OLD,
        process.env.ENCRYPTION_KEY_PREVIOUS,
        process.env.AUTH_SECRET,
    ];

    const secrets: string[] = [];
    for (const value of raw) {
        if (!value) continue;
        for (const candidate of value.split(",")) {
            const trimmed = candidate.trim();
            if (trimmed && !secrets.includes(trimmed)) secrets.push(trimmed);
        }
    }
    return secrets;
}

/**
 * Primary key used for encrypting new values.
 */
function getDerivedKey(): Buffer {
    const secrets = getDecryptionSecrets();
    if (secrets.length === 0) {
        throw new Error("ENCRYPTION_KEY or AUTH_SECRET must be defined in environment variables");
    }
    return deriveKey(secrets[0]);
}

/**
 * Encrypts a plaintext string using AES-256-GCM.
 * Output format: enc:v1:<iv_hex>:<tag_hex>:<ciphertext_hex>
 */
export function encryptData(plaintext: string): string {
    if (!plaintext) return plaintext;

    const key = getDerivedKey();
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

    let encrypted = cipher.update(plaintext, "utf8", "hex");
    encrypted += cipher.final("hex");
    const tag = cipher.getAuthTag().toString("hex");

    return `${PREFIX}${iv.toString("hex")}:${tag}:${encrypted}`;
}

/**
 * Decrypts a ciphertext string produced by encryptData.
 * If the data does not start with the prefix, it is returned as-is (backward compatibility for unencrypted data).
 */
export function decryptData(data: string): string {
    if (!data || typeof data !== "string") return data;

    // Backward compatibility: If not encrypted, return as-is
    if (!data.startsWith(PREFIX)) {
        return data;
    }

    const raw = data.substring(PREFIX.length);
    const parts = raw.split(":");
    if (parts.length !== 3) {
        logger.error("Crypto", "Decryption failed: Invalid encrypted payload structure");
        throw new Error("Failed to decrypt data payload");
    }

    const [ivHex, tagHex, encryptedHex] = parts;
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");

    // Try the primary key first, then any configured legacy keys.
    let lastError: any = null;
    for (const secret of getDecryptionSecrets()) {
        try {
            const decipher = crypto.createDecipheriv(ALGORITHM, deriveKey(secret), iv);
            decipher.setAuthTag(tag);

            let decrypted = decipher.update(encryptedHex, "hex", "utf8");
            decrypted += decipher.final("utf8");

            return decrypted;
        } catch (err) {
            lastError = err;
        }
    }

    logger.error("Crypto", "Decryption failed:", lastError?.message || "no matching key");
    throw new Error("Failed to decrypt data payload");
}
