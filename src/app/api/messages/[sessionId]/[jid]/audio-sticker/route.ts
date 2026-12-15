import { NextResponse, NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { waManager } from "@/modules/whatsapp/manager";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { fireSentWebhook } from "@/lib/webhook";
import { createSoundSticker, sendSoundSticker, MAX_SOUND_STICKER_WEBP_BYTES, MAX_STICKER_AUDIO_BYTES } from "@/modules/whatsapp/sound-sticker";

const MAX_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB upload guard (encoded sticker is capped separately)
const ALLOWED_VISUAL = new Set([
    "image/png", "image/jpeg", "image/webp", "image/gif",
    "video/mp4", "video/quicktime", "video/webm", "video/3gpp", "video/x-matroska",
]);

function safeExt(name: string, fallback: string): string {
    const ext = path.extname(name).replace(/[^a-zA-Z0-9.]/g, "").toLowerCase().replace(/^\./, "");
    return ext.length > 0 && ext.length <= 10 ? ext : fallback;
}

async function saveTemp(buffer: Buffer, ext: string, prefix: string): Promise<string> {
    const dir = path.join(tmpdir(), "waakg-sound-sticker");
    await mkdir(dir, { recursive: true });
    const file = path.join(dir, `${prefix}_${randomBytes(8).toString("hex")}.${ext}`);
    await writeFile(file, buffer);
    return file;
}

async function cleanup(...files: (string | null | undefined)[]) {
    for (const f of files) {
        if (!f) continue;
        try { if (existsSync(f)) await unlink(f); } catch { /* ignore */ }
    }
}

// POST: Create and send a WhatsApp sound sticker (animated WebP + Ogg/Opus audio)
export async function POST(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; jid: string }> }
) {
    let visualPath: string | null = null;
    let audioPath: string | null = null;
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        const { sessionId, jid } = await params;
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        const formData = await request.formData();
        const file = formData.get("file");
        if (!(file instanceof File) || file.size === 0) {
            return NextResponse.json({ status: false, message: "file is required", error: "file is required" }, { status: 400 });
        }
        if (file.size > MAX_INPUT_BYTES) {
            return NextResponse.json({ status: false, message: "File too large (max 20MB)", error: "File too large (max 20MB)" }, { status: 413 });
        }
        const visualType = (file.type || "").toLowerCase();
        if (visualType && !ALLOWED_VISUAL.has(visualType)) {
            return NextResponse.json({ status: false, message: "file must be an image (PNG/JPG/WEBP/GIF) or video (MP4/MOV/WEBM)", error: "Unsupported visual type" }, { status: 415 });
        }

        const instance = waManager.getInstance(sessionId);
        if (!instance?.socket) {
            return NextResponse.json({ status: false, message: "Session not ready", error: "Session not ready" }, { status: 503 });
        }

        const audioField = formData.get("audio");
        const audioFile = audioField instanceof File && audioField.size > 0 ? audioField : null;
        if (audioFile && audioFile.size > MAX_INPUT_BYTES) {
            return NextResponse.json({ status: false, message: "Audio too large (max 20MB)", error: "Audio too large" }, { status: 413 });
        }
        const useVideoAudio = String(formData.get("useVideoAudio") || "false") === "true";
        const isVideo = visualType.startsWith("video/");
        if (!audioFile && !(useVideoAudio && isVideo)) {
            return NextResponse.json({ status: false, message: "Provide an audio file or enable useVideoAudio for a video", error: "audio is required" }, { status: 400 });
        }

        const pack = (formData.get("pack") as string) || "WA-AKG";
        const author = (formData.get("author") as string) || user.name || "WA-AKG";
        const emoji = (formData.get("emoji") as string) || "🔊";
        const durationRaw = Number(formData.get("duration") || 0);
        const durationSec = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.min(durationRaw, 10) : null;

        const decodedJid = decodeURIComponent(jid);

        const fileBuffer = Buffer.from(await file.arrayBuffer());
        const fileExt = safeExt(file.name || "", visualType.startsWith("video/") ? "mp4" : (visualType.split("/")[1] || "png"));
        visualPath = await saveTemp(fileBuffer, fileExt, "visual");

        if (audioFile) {
            const audioBuffer = Buffer.from(await audioFile.arrayBuffer());
            const audioExt = safeExt(audioFile.name || "", "mp3");
            audioPath = await saveTemp(audioBuffer, audioExt, "audio");
        }

        const media = await createSoundSticker({
            filePath: visualPath,
            audioPath,
            useVideoAudio: !audioPath && useVideoAudio,
            emojis: [emoji],
            packName: pack,
            publisher: author,
            durationSec,
        });

        if (media.webpBuffer.length > MAX_SOUND_STICKER_WEBP_BYTES) {
            return NextResponse.json({ status: false, message: "Sticker WebP exceeds 950 KB", error: "Sticker WebP exceeds 950 KB" }, { status: 413 });
        }
        if (media.audioBuffer && media.audioBuffer.length > MAX_STICKER_AUDIO_BYTES) {
            return NextResponse.json({ status: false, message: "Audio exceeds 950 KB", error: "Audio exceeds 950 KB" }, { status: 413 });
        }

        const sendResult = await sendSoundSticker(instance.socket, decodedJid, { media });

        fireSentWebhook(sessionId, decodedJid, { type: "sticker" }, sendResult).catch(() => {});

        return NextResponse.json({
            status: true,
            message: "Sound sticker sent",
            data: {
                messageId: sendResult.messageId,
                hasAudio: sendResult.hasAudio,
                isAnimated: sendResult.isAnimated,
                width: sendResult.width,
                height: sendResult.height,
                webpBytes: sendResult.webpBytes,
                audioBytes: sendResult.audioBytes,
                audioSeconds: sendResult.audioSeconds,
            },
        });
    } catch (e: any) {
        console.error("Sound sticker error", e);
        const message = e?.message || "Failed to create sound sticker";
        return NextResponse.json({ status: false, message, error: message }, { status: 500 });
    } finally {
        await cleanup(visualPath, audioPath);
    }
}
