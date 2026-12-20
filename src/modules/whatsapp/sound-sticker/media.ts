/**
 * Media pipeline for WhatsApp Sound Stickers: 512x512 animated WebP with the
 * "WA" EXIF metadata + 48 kHz mono Ogg/Opus audio clip (both <= 950 KB).
 *
 * Adapted from the MIT-licensed `wa-sound-sticker` reference implementation
 * (https://github.com/alkhrzmy/wa-sound-sticker).
 */
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import {
    STICKER_SIDE_PX,
    buildWhatsAppStickerMeta,
    injectWhatsAppExif,
    parseWebpInfo,
    type StickerMeta,
} from "./webp";

export const MAX_SOUND_STICKER_WEBP_BYTES = 950_000;
export const MAX_PLAIN_ANIMATED_WEBP_BYTES = 490_000;
export const MAX_PLAIN_STATIC_WEBP_BYTES = 98_000;
export const MAX_STICKER_AUDIO_BYTES = 950_000;
export const DEFAULT_MAX_DURATION_SEC = 10;

const VIDEO_EXTS = new Set(["mp4", "mov", "webm", "mkv", "avi", "3gp", "m4v"]);

let cachedFfmpeg: string | null = null;
let cachedFfprobe: string | null = null;

/**
 * Finds ffmpeg/ffprobe: explicit env var first, then well-known locations
 * (including the Hermes tool bundle used on this server), then PATH fallback.
 */
export function resolveBinary(name: "ffmpeg" | "ffprobe"): string {
    const cache = name === "ffmpeg" ? cachedFfmpeg : cachedFfprobe;
    if (cache && existsSync(cache)) return cache;

    const envValue = process.env[name === "ffmpeg" ? "FFMPEG_PATH" : "FFPROBE_PATH"];
    if (envValue && existsSync(envValue)) {
        if (name === "ffmpeg") cachedFfmpeg = envValue; else cachedFfprobe = envValue;
        return envValue;
    }

    const home = homedir();
    const candidates = [
        `/usr/bin/${name}`,
        `/usr/local/bin/${name}`,
        `/opt/homebrew/bin/${name}`,
        `/data/data/com.termux/files/usr/bin/${name}`,
        path.join(home, "bin", name),
    ];

    // Hermes bundles ffmpeg under ~/.hermes/tools/ffmpeg-<version>-<platform>/bin
    try {
        const toolsDir = path.join(home, ".hermes", "tools");
        if (existsSync(toolsDir)) {
            for (const entry of readdirSync(toolsDir)) {
                if (entry.startsWith("ffmpeg")) candidates.push(path.join(toolsDir, entry, "bin", name));
            }
        }
    } catch { /* ignore */ }

    for (const candidate of candidates) {
        if (existsSync(candidate)) {
            if (name === "ffmpeg") cachedFfmpeg = candidate; else cachedFfprobe = candidate;
            return candidate;
        }
    }
    return name; // rely on PATH
}

export function probeDurationSec(filePath: string): number {
    try {
        const out = execFileSync(resolveBinary("ffprobe"), [
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            filePath,
        ], { timeout: 15_000, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
        const parsed = parseFloat(out);
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    } catch {
        return 0;
    }
}

export interface OpusResult {
    oggBuffer: Buffer;
    durationSec: number;
    seconds: number;
    soundSha256: string;
}

export function transcodeToWhatsAppOpus(inputPath: string, {
    startSec = 0,
    durationSec = null,
    maxDurationSec = DEFAULT_MAX_DURATION_SEC,
}: {
    startSec?: number;
    durationSec?: number | null;
    maxDurationSec?: number;
} = {}): OpusResult {
    const srcDur = probeDurationSec(inputPath);
    const start = Math.max(0, Number(startSec) || 0);
    const maxDur = Math.max(0.5, Number(maxDurationSec) || DEFAULT_MAX_DURATION_SEC);
    let targetDur = durationSec != null && Number(durationSec) > 0 ? Math.min(Number(durationSec), maxDur) : maxDur;
    if (srcDur > 0) targetDur = Math.min(targetDur, Math.max(0.2, srcDur - start));

    const tmpOut = path.join(tmpdir(), `waakg_aud_${randomBytes(6).toString("hex")}.ogg`);
    try {
        for (const bitrate of ["32k", "24k", "16k", "12k"]) {
            const args = ["-y", "-hide_banner", "-loglevel", "error"];
            if (start > 0) args.push("-ss", start.toFixed(3));
            args.push("-i", inputPath);
            if (targetDur > 0) args.push("-t", targetDur.toFixed(3));
            // -vn -map 0:a:0 prevents cover-art video streams inside .ogg
            args.push(
                "-vn", "-map", "0:a:0",
                "-af", "afade=t=in:st=0:d=0.008",
                "-ar", "48000", "-ac", "1",
                "-c:a", "libopus", "-b:a", bitrate, "-vbr", "on",
                "-f", "ogg", tmpOut,
            );
            execFileSync(resolveBinary("ffmpeg"), args, { timeout: 30_000, stdio: "pipe" });
            const oggBuffer = readFileSync(tmpOut);
            if (oggBuffer.length <= MAX_STICKER_AUDIO_BYTES || bitrate === "12k") {
                if (oggBuffer.length > MAX_STICKER_AUDIO_BYTES) {
                    throw new Error(`Encoded Ogg Opus (${oggBuffer.length} bytes) exceeds 950 KB limit`);
                }
                const actualDur = probeDurationSec(tmpOut) || targetDur || 1;
                const seconds = Math.max(1, Math.round(actualDur));
                const soundSha256 = createHash("sha256").update(oggBuffer).digest("base64");
                return { oggBuffer, durationSec: actualDur, seconds, soundSha256 };
            }
        }
    } finally {
        try { if (existsSync(tmpOut)) unlinkSync(tmpOut); } catch { /* ignore */ }
    }
    throw new Error("Failed to transcode audio to Opus");
}

export interface WebpResult {
    webpBuffer: Buffer;
    width: number;
    height: number;
    isAnimated: boolean;
    hasAlpha: boolean;
    hasExif: boolean;
    byteLength: number;
    exifMeta: StickerMeta | null;
}

export async function transcodeToStickerWebp(filePath: string, {
    hasAudio = false,
    targetDurationSec = 0,
    startSec = 0,
    fit = "contain",
    meta = null,
}: {
    hasAudio?: boolean;
    targetDurationSec?: number;
    startSec?: number;
    fit?: "contain" | "cover";
    meta?: StickerMeta | null;
} = {}): Promise<WebpResult> {
    const ext = path.extname(filePath).toLowerCase().replace(/^\./, "");
    const isVideo = VIDEO_EXTS.has(ext);
    const finalMeta = meta || buildWhatsAppStickerMeta();
    const sharpFit = fit === "cover" ? "cover" : "contain";

    if (isVideo) {
        const dur = Math.max(0.5, Math.min(Number(targetDurationSec) || probeDurationSec(filePath) || 5, DEFAULT_MAX_DURATION_SEC));
        const tmpOut = path.join(tmpdir(), `waakg_vid_${randomBytes(6).toString("hex")}.webp`);
        const presets: [number, number, number][] = [
            [512, 15, 72],
            [512, 12, 55],
            [384, 12, 50],
            [320, 10, 40],
            [256, 8, 30],
        ];
        const cap = hasAudio ? MAX_SOUND_STICKER_WEBP_BYTES : MAX_PLAIN_ANIMATED_WEBP_BYTES;
        try {
            for (const [side, fps, q] of presets) {
                const scaleFilter = fit === "cover"
                    ? `fps=${fps},scale=${side}:${side}:force_original_aspect_ratio=increase,crop=${side}:${side},format=rgba`
                    : `fps=${fps},scale=${side}:${side}:force_original_aspect_ratio=decrease,pad=${side}:${side}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba`;
                const args = ["-y", "-hide_banner", "-loglevel", "error"];
                if (startSec > 0) args.push("-ss", Number(startSec).toFixed(3));
                args.push(
                    "-i", filePath,
                    "-t", dur.toFixed(3),
                    "-an",
                    "-vf", scaleFilter,
                    "-c:v", "libwebp_anim", "-loop", "0", "-q:v", String(q),
                    tmpOut,
                );
                execFileSync(resolveBinary("ffmpeg"), args, { timeout: 60_000, stdio: "pipe" });
                const rawWebp = readFileSync(tmpOut);
                const withExif = injectWhatsAppExif(rawWebp, finalMeta, {
                    forceAnimatedDurationMs: hasAudio ? Math.round(dur * 1000) : 0,
                });
                if (withExif.length <= cap || side === 256) {
                    if (withExif.length > MAX_SOUND_STICKER_WEBP_BYTES) {
                        throw new Error(`Animated WebP (${withExif.length} bytes) exceeds max limit`);
                    }
                    return { webpBuffer: withExif, ...parseWebpInfo(withExif) };
                }
            }
        } finally {
            try { if (existsSync(tmpOut)) unlinkSync(tmpOut); } catch { /* ignore */ }
        }
    }

    const inputBuf = readFileSync(filePath);
    const imgMeta = await sharp(inputBuf, { animated: true }).metadata();
    const inputIsAnimated = (imgMeta.pages || 1) > 1;
    const maxBytes = hasAudio
        ? MAX_SOUND_STICKER_WEBP_BYTES
        : (inputIsAnimated ? MAX_PLAIN_ANIMATED_WEBP_BYTES : MAX_PLAIN_STATIC_WEBP_BYTES);

    if (inputIsAnimated) {
        for (const [side, q] of [[512, 75], [512, 55], [512, 35], [384, 45], [320, 35], [256, 25]] as [number, number][]) {
            const encoded = await sharp(inputBuf, { animated: true })
                .resize(side, side, { fit: sharpFit, background: { r: 0, g: 0, b: 0, alpha: 0 } })
                .webp({ quality: q, effort: 4, loop: 0 })
                .toBuffer();
            const withExif = injectWhatsAppExif(encoded, finalMeta);
            if (withExif.length <= maxBytes || side === 256) {
                if (withExif.length > MAX_SOUND_STICKER_WEBP_BYTES) {
                    throw new Error(`Animated sticker WebP (${withExif.length} bytes) exceeds 950 KB`);
                }
                return { webpBuffer: withExif, ...parseWebpInfo(withExif) };
            }
        }
    }

    const animDurMs = hasAudio ? Math.max(500, Math.min(10_000, Math.round((targetDurationSec || 2) * 1000))) : 0;
    for (const q of [88, 75, 60, 45, 30, 18]) {
        const encoded = await sharp(inputBuf)
            .ensureAlpha()
            .resize(STICKER_SIDE_PX, STICKER_SIDE_PX, { fit: sharpFit, background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .webp({ quality: q, effort: 4 })
            .toBuffer();
        const withExif = injectWhatsAppExif(encoded, finalMeta, { forceAnimatedDurationMs: animDurMs });
        if (withExif.length <= maxBytes || q === 18) {
            return { webpBuffer: withExif, ...parseWebpInfo(withExif) };
        }
    }

    throw new Error("Failed to encode sticker WebP within WhatsApp size limits");
}

export interface SoundStickerMedia {
    webpBuffer: Buffer;
    width: number;
    height: number;
    isAnimated: boolean;
    emojis: string[];
    exifMeta: StickerMeta;
    audioBuffer: Buffer | null;
    audioSeconds: number | null;
    audioMimetype: string | null;
    soundSha256: string | null;
}

export async function createSoundSticker({
    filePath,
    audioPath = null,
    useVideoAudio = false,
    emojis = null,
    packName = "WA-AKG",
    publisher = "WA-AKG",
    fit = "contain",
    startSec = 0,
    durationSec = null,
    maxDurationSec = DEFAULT_MAX_DURATION_SEC,
}: {
    filePath: string;
    audioPath?: string | null;
    useVideoAudio?: boolean;
    emojis?: string[] | string | null;
    packName?: string;
    publisher?: string;
    fit?: "contain" | "cover";
    startSec?: number;
    durationSec?: number | null;
    maxDurationSec?: number;
} = { filePath: "" }): Promise<SoundStickerMedia> {
    if (!filePath || !existsSync(filePath)) throw new Error("Sticker visual file not found");

    const ext = path.extname(filePath).toLowerCase().replace(/^\./, "");
    let audioResult: OpusResult | null = null;

    let effectiveAudioSource: string | null = audioPath || null;
    if (!effectiveAudioSource && useVideoAudio && VIDEO_EXTS.has(ext)) {
        effectiveAudioSource = filePath;
    }
    if (effectiveAudioSource) {
        if (!existsSync(effectiveAudioSource)) throw new Error("Audio file not found");
        audioResult = transcodeToWhatsAppOpus(effectiveAudioSource, { startSec, durationSec, maxDurationSec });
    }

    const defaultEmoji = audioResult ? "🔊" : "✨";
    const emojiList = Array.isArray(emojis)
        ? (emojis.length ? emojis : [defaultEmoji])
        : String(emojis || defaultEmoji).trim()
            ? [String(emojis || defaultEmoji).trim()]
            : [defaultEmoji];

    const exifMeta = buildWhatsAppStickerMeta({
        packName,
        publisher,
        emojis: emojiList,
        soundSha256: audioResult?.soundSha256 || null,
    });

    const webpResult = await transcodeToStickerWebp(filePath, {
        hasAudio: Boolean(audioResult),
        targetDurationSec: audioResult?.durationSec || durationSec || 0,
        startSec: !audioPath && useVideoAudio ? startSec : 0,
        fit,
        meta: exifMeta,
    });

    return {
        webpBuffer: webpResult.webpBuffer,
        width: webpResult.width,
        height: webpResult.height,
        isAnimated: webpResult.isAnimated,
        emojis: emojiList,
        exifMeta,
        audioBuffer: audioResult?.oggBuffer || null,
        audioSeconds: audioResult?.seconds || null,
        audioMimetype: audioResult ? "audio/ogg; codecs=opus" : null,
        soundSha256: audioResult?.soundSha256 || null,
    };
}
