/**
 * Runtime sound-sticker codec for Baileys 7.0.0-rc14 (without editing node_modules).
 *
 * rc14's WAProto stops at Message field 114 (no `audioStickerMessage` = 134) and
 * StickerMessage has no fields 24/25/26 (premium, emojis, audioMessage). We hook
 * `proto.Message.encode` / `proto.Message.decode` in memory to read & write:
 *
 *   Message.audioStickerMessage (134) -> FutureProofMessage.message (1)
 *     -> Message.stickerMessage (26) -> StickerMessage { ...fields 1..22,
 *          premium (24) = 0, emojis (25) = "🔊", audioMessage (26) = AudioMessage }
 *
 * Adapted from the MIT-licensed `wa-sound-sticker` reference implementation
 * (https://github.com/alkhrzmy/wa-sound-sticker).
 */
import { proto } from "@whiskeysockets/baileys";

const INSTALLED_SYMBOL = Symbol.for("wa_akg_sound_sticker.wire_installed");
const ATTACHMENT_SYMBOL = Symbol.for("wa_akg_sound_sticker.attachment");

const MAX_PENDING_ENTRIES = 256;
const PENDING_TTL_MS = 10 * 60 * 1000;

const pendingWeak = new WeakMap<object, PendingAttachment>();
const pendingByEncHash = new Map<string, PendingAttachment>();

export interface PendingAttachment {
    audioBytes: Buffer;
    premium: number;
    emojis: string;
    createdAt: number;
}

interface WireField {
    fieldNum: number;
    wireType: number;
    varintVal?: number;
    val: Buffer;
}

function encodeVarint(value: number): Buffer {
    const parts: number[] = [];
    let n = value >>> 0;
    while (n > 0x7f) {
        parts.push((n & 0x7f) | 0x80);
        n >>>= 7;
    }
    parts.push(n);
    return Buffer.from(parts);
}

function decodeVarint(buf: Buffer, offset: number): { value: number; bytes: number; ok: boolean } {
    let value = 0;
    let shift = 0;
    let bytes = 0;
    while (offset + bytes < buf.length) {
        const b = buf[offset + bytes];
        value |= (b & 0x7f) << shift;
        bytes += 1;
        if ((b & 0x80) === 0) return { value: value >>> 0, bytes, ok: true };
        shift += 7;
        if (shift > 35) return { value: 0, bytes: 0, ok: false };
    }
    return { value: 0, bytes: 0, ok: false };
}

export function scanWireFields(input: Uint8Array): WireField[] {
    const data = Buffer.isBuffer(input) ? input : Buffer.from(input);
    const fields: WireField[] = [];
    let i = 0;
    while (i < data.length) {
        const start = i;
        const tag = decodeVarint(data, i);
        if (!tag.ok) break;
        i += tag.bytes;
        const fieldNum = tag.value >>> 3;
        const wireType = tag.value & 0x07;
        if (wireType === 0) {
            const v = decodeVarint(data, i);
            if (!v.ok) break;
            i += v.bytes;
            fields.push({ fieldNum, wireType, varintVal: v.value, val: data.subarray(start + tag.bytes, i) });
        } else if (wireType === 1) {
            if (i + 8 > data.length) break;
            fields.push({ fieldNum, wireType, val: data.subarray(i, i + 8) });
            i += 8;
        } else if (wireType === 2) {
            const len = decodeVarint(data, i);
            if (!len.ok) break;
            const valStart = i + len.bytes;
            const valEnd = valStart + len.value;
            if (valEnd > data.length) break;
            fields.push({ fieldNum, wireType, val: data.subarray(valStart, valEnd) });
            i = valEnd;
        } else if (wireType === 5) {
            if (i + 4 > data.length) break;
            fields.push({ fieldNum, wireType, val: data.subarray(i, i + 4) });
            i += 4;
        } else {
            break;
        }
    }
    return fields;
}

function prunePendingCache() {
    const now = Date.now();
    for (const [k, entry] of pendingByEncHash) {
        if (now - entry.createdAt > PENDING_TTL_MS) pendingByEncHash.delete(k);
    }
    while (pendingByEncHash.size > MAX_PENDING_ENTRIES) {
        const oldest = pendingByEncHash.keys().next().value;
        if (oldest === undefined) break;
        pendingByEncHash.delete(oldest);
    }
}

export function registerPendingSoundSticker(stickerMessage: Record<string, unknown>, attachment: { audioBytes: Buffer; premium?: number; emojis?: string }) {
    if (!stickerMessage || typeof stickerMessage !== "object") throw new Error("stickerMessage object is required");
    if (!attachment?.audioBytes?.length) throw new Error("attachment.audioBytes is required");
    const entry: PendingAttachment = {
        audioBytes: Buffer.isBuffer(attachment.audioBytes) ? attachment.audioBytes : Buffer.from(attachment.audioBytes),
        premium: attachment.premium ?? 0,
        emojis: attachment.emojis ? String(attachment.emojis) : "",
        createdAt: Date.now(),
    };
    pendingWeak.set(stickerMessage, entry);
    try {
        Object.defineProperty(stickerMessage, ATTACHMENT_SYMBOL, { value: entry, enumerable: false, configurable: true });
    } catch { /* ignore frozen objects */ }
    if (stickerMessage.fileEncSha256) {
        prunePendingCache();
        const hex = Buffer.from(stickerMessage.fileEncSha256 as Uint8Array).toString("hex");
        pendingByEncHash.set(hex, entry);
    }
    return entry;
}

function lookupPendingAttachment(stickerMessage: any): PendingAttachment | null {
    if (!stickerMessage || typeof stickerMessage !== "object") return null;
    if (stickerMessage[ATTACHMENT_SYMBOL]) return stickerMessage[ATTACHMENT_SYMBOL];
    if (pendingWeak.has(stickerMessage)) return pendingWeak.get(stickerMessage) || null;
    if (stickerMessage.fileEncSha256) {
        const hex = Buffer.from(stickerMessage.fileEncSha256).toString("hex");
        const entry = pendingByEncHash.get(hex);
        if (entry) {
            if (Date.now() - entry.createdAt <= PENDING_TTL_MS) return entry;
            pendingByEncHash.delete(hex);
        }
    }
    return null;
}

function cloneMessageOmitting(m: Record<string, unknown>, omittedKeys: Set<string>) {
    const rest: Record<string, unknown> = Object.create(Object.getPrototypeOf(m) || Object.prototype);
    for (const key of Object.keys(m)) {
        if (!omittedKeys.has(key)) rest[key] = m[key];
    }
    return rest;
}

/**
 * Installs the encode/decode hooks once per process. Safe to call repeatedly.
 */
export function installSoundStickerCodec(protoRoot: any = proto): any {
    const Message = protoRoot?.Message;
    if (!Message) return protoRoot;
    if (Message[INSTALLED_SYMBOL]) return protoRoot;

    const origEncode = Message.encode;
    const origDecode = Message.decode;
    const hasNativeField134 = Object.prototype.hasOwnProperty.call(Message.prototype || {}, "audioStickerMessage");
    const hasNativeStickerAudio = Object.prototype.hasOwnProperty.call(Message.StickerMessage?.prototype || {}, "audioMessage");

    function writeStickerNodeWithAudio(w: any, stk: Record<string, unknown>, attachment: PendingAttachment | null) {
        w.uint32((26 << 3) | 2).fork();
        if (hasNativeStickerAudio) {
            const cleanStk = cloneMessageOmitting(stk, new Set(["premium", "emojis", "audioMessage"]));
            Message.StickerMessage.encode(cleanStk, w);
        } else {
            Message.StickerMessage.encode(stk, w);
        }
        const premium = attachment?.premium ?? (stk.premium as number) ?? 0;
        const emojis = attachment?.emojis ?? (stk.emojis as string) ?? "";
        const audioBytes = attachment?.audioBytes
            || (stk.audioMessage ? Message.AudioMessage.encode(stk.audioMessage).finish() : null);

        w.uint32((24 << 3) | 0).uint32(premium >>> 0);
        if (emojis) w.uint32((25 << 3) | 2).string(String(emojis));
        if (audioBytes && audioBytes.length > 0) w.uint32((26 << 3) | 2).bytes(audioBytes);
        w.ldelim();
    }

    Message.encode = function encodeWithSoundStickers(m: any, w: any) {
        if (m && typeof m === "object") {
            const attachment = m.stickerMessage ? lookupPendingAttachment(m.stickerMessage) : null;
            if (attachment) {
                const rest = cloneMessageOmitting(m, new Set(["stickerMessage", "audioStickerMessage"]));
                const writer = origEncode.call(this, rest, w);
                writer.uint32((134 << 3) | 2).fork();
                writer.uint32((1 << 3) | 2).fork();
                writeStickerNodeWithAudio(writer, m.stickerMessage, attachment);
                writer.ldelim();
                writer.ldelim();
                return writer;
            }
            if (!hasNativeField134 && m.audioStickerMessage?.message?.stickerMessage) {
                const innerMsg = m.audioStickerMessage.message;
                const rest = cloneMessageOmitting(m, new Set(["audioStickerMessage"]));
                const writer = origEncode.call(this, rest, w);
                writer.uint32((134 << 3) | 2).fork();
                writer.uint32((1 << 3) | 2).fork();
                const innerRest = cloneMessageOmitting(innerMsg, new Set(["stickerMessage"]));
                origEncode.call(this, innerRest, writer);
                writeStickerNodeWithAudio(writer, innerMsg.stickerMessage, null);
                writer.ldelim();
                writer.ldelim();
                return writer;
            }
        }
        return origEncode.call(this, m, w);
    };

    Message.decode = function decodeWithSoundStickers(r: any, l?: number, e?: any) {
        let rawBuf: Uint8Array | null = null;
        let startPos = 0;
        let endPos = 0;
        if (r instanceof Uint8Array) {
            rawBuf = r;
            startPos = 0;
            endPos = l === undefined ? r.length : l;
        } else if (r && r.buf instanceof Uint8Array) {
            rawBuf = r.buf;
            startPos = r.pos;
            endPos = l === undefined ? r.len : r.pos + l;
        }

        const msg = origDecode.call(this, r, l, e);

        if (rawBuf && endPos <= rawBuf.length && endPos > startPos) {
            const topFields = scanWireFields(rawBuf.subarray(startPos, endPos));
            const f134 = topFields.find(f => f.fieldNum === 134 && f.wireType === 2);
            if (f134) {
                const fpFields = scanWireFields(f134.val);
                const f1 = fpFields.find(f => f.fieldNum === 1 && f.wireType === 2);
                if (f1) {
                    const innerMsg = Message.decode(f1.val);
                    const innerFields = scanWireFields(f1.val);
                    const f26 = innerFields.find(f => f.fieldNum === 26 && f.wireType === 2);
                    if (f26 && innerMsg?.stickerMessage) {
                        for (const sf of scanWireFields(f26.val)) {
                            if (sf.fieldNum === 24 && sf.wireType === 0) {
                                (innerMsg.stickerMessage as any).premium = sf.varintVal;
                            } else if (sf.fieldNum === 25 && sf.wireType === 2) {
                                (innerMsg.stickerMessage as any).emojis = Buffer.from(sf.val).toString("utf8");
                            } else if (sf.fieldNum === 26 && sf.wireType === 2 && Message.AudioMessage) {
                                (innerMsg.stickerMessage as any).audioMessage = Message.AudioMessage.decode(sf.val);
                            }
                        }
                    }
                    msg.audioStickerMessage = Message.FutureProofMessage
                        ? Message.FutureProofMessage.create({ message: innerMsg })
                        : { message: innerMsg };
                }
            }
        }
        return msg;
    };

    Object.defineProperty(Message, INSTALLED_SYMBOL, { value: true, enumerable: false });
    return protoRoot;
}

/** Walks known wrappers (deviceSentMessage, ephemeral, viewOnce, audioStickerMessage). */
export function unwrapSoundStickerMessage(message: any) {
    let cur = message;
    for (let i = 0; i < 8 && cur && typeof cur === "object"; i += 1) {
        const next =
            cur.deviceSentMessage?.message
            ?? cur.ephemeralMessage?.message
            ?? cur.viewOnceMessage?.message
            ?? cur.viewOnceMessageV2?.message
            ?? cur.audioStickerMessage?.message;
        if (!next) break;
        cur = next;
    }
    return cur;
}

/**
 * Returns the inner sticker message only when the payload actually is a sound
 * sticker (audioStickerMessage wrapper or stickerMessage.audioMessage). Returns
 * null for every other message so callers can keep their normal code path.
 */
export function unwrapSoundStickerOnly(message: any): any | null {
    let cur = message;
    let sawSoundWrapper = false;
    for (let i = 0; i < 8 && cur && typeof cur === "object"; i += 1) {
        if (cur.audioStickerMessage?.message) {
            sawSoundWrapper = true;
            cur = cur.audioStickerMessage.message;
            continue;
        }
        if (cur.deviceSentMessage?.message) { cur = cur.deviceSentMessage.message; continue; }
        if (cur.ephemeralMessage?.message) { cur = cur.ephemeralMessage.message; continue; }
        if (cur.viewOnceMessage?.message) { cur = cur.viewOnceMessage.message; continue; }
        if (cur.viewOnceMessageV2?.message) { cur = cur.viewOnceMessageV2.message; continue; }
        break;
    }
    if (!sawSoundWrapper) return null;
    return cur?.stickerMessage ? cur : null;
}

export function extractSoundStickerInfo(msgOrMessage: any) {
    const root = msgOrMessage?.message || msgOrMessage;
    const unwrapped = unwrapSoundStickerMessage(root);
    const stk = unwrapped?.stickerMessage;
    if (!stk) return null;
    const audio = stk.audioMessage || null;
    return {
        stickerMessage: stk,
        audioMessage: audio,
        hasAudio: Boolean(audio && (audio.url || audio.directPath)),
        isAnimated: Boolean(stk.isAnimated),
        emojis: stk.emojis || null,
        premium: stk.premium ?? null,
        audioSeconds: audio?.seconds ?? null,
        audioMimetype: audio?.mimetype || null,
    };
}

export { encodeVarint };
