/**
 * Functional test for the WA-AKG sound sticker pipeline (no network, no WhatsApp send).
 * Run: npx tsx lab/test-sound-sticker.ts
 */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { proto } from "@whiskeysockets/baileys";
import {
    createSoundSticker,
    installSoundStickerCodec,
    parseWebpInfo,
    registerPendingSoundSticker,
    resolveBinary,
    unwrapSoundStickerOnly,
} from "../src/modules/whatsapp/sound-sticker";

async function main() {
    const dir = mkdtempSync(path.join(tmpdir(), "waakg-sticker-test-"));

    // 1. Test visual: 640x480 PNG (non-square to check 512x512 resize)
    const pngPath = path.join(dir, "visual.png");
    await sharp({ create: { width: 640, height: 480, channels: 4, background: { r: 30, g: 180, b: 120, alpha: 1 } } })
        .png().toFile(pngPath);

    // 2. Test audio: 1.2s sine wave WAV through ffmpeg
    const wavPath = path.join(dir, "tone.wav");
    execFileSync(resolveBinary("ffmpeg"), ["-y", "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=1.2", "-ac", "1", wavPath]);

    const media = await createSoundSticker({
        filePath: pngPath,
        audioPath: wavPath,
        packName: "AiKei Lab",
        publisher: "WA-AKG",
    });

    const info = parseWebpInfo(media.webpBuffer);
    const sha = createHash("sha256").update(media.audioBuffer!).digest("base64");

    console.log("webp:", {
        bytes: media.webpBuffer.length,
        magic: media.webpBuffer.toString("ascii", 0, 4) + "/" + media.webpBuffer.toString("ascii", 8, 12),
        width: info.width, height: info.height,
        isAnimated: info.isAnimated, hasExif: info.hasExif,
    });
    console.log("exifMeta:", info.exifMeta);
    console.log("audio:", {
        bytes: media.audioBuffer?.length,
        magic: media.audioBuffer?.toString("ascii", 0, 4),
        seconds: media.audioSeconds,
        shaMatches: info.exifMeta?.["sound-sha256"] === sha,
    });

    // 3. Protobuf round-trip through the runtime codec patch
    installSoundStickerCodec(proto);
    const sticker = { mimetype: "image/webp", width: 512, height: 512, isAnimated: true, fileSha256: new Uint8Array(32), fileEncSha256: new Uint8Array(32), mediaKey: new Uint8Array(32), directPath: "/v/test" };
    const msg: any = {
        stickerMessage: sticker,
        messageContextInfo: { messageSecret: new Uint8Array(32) },
    };
    const audioMsg = proto.Message.AudioMessage.encode({
        url: "https://mmg.whatsapp.net/test-audio",
        directPath: "/v/test-audio",
        mimetype: media.audioMimetype || "audio/ogg; codecs=opus",
        seconds: media.audioSeconds || 1,
        ptt: false,
        mediaKey: new Uint8Array(32),
        fileSha256: new Uint8Array(32),
        fileEncSha256: new Uint8Array(32),
        fileLength: media.audioBuffer!.length,
    }).finish() as Uint8Array;
    registerPendingSoundSticker(sticker, { audioBytes: Buffer.from(audioMsg), emojis: "🔊", premium: 0 });
    const wire = proto.Message.encode(msg).finish();

    // verify field 134 tag byte exists in wire encoding (134 << 3 | 2 = 0x432 varint)
    const decoded: any = proto.Message.decode(wire);
    const inner = decoded.audioStickerMessage?.message?.stickerMessage;
    console.log("wire:", {
        bytes: wire.length,
        has134: !!decoded.audioStickerMessage,
        innerMimetype: inner?.mimetype,
        innerEmojis: inner?.emojis,
        innerAudioMimetype: inner?.audioMessage?.mimetype,
        unwrapOk: !!unwrapSoundStickerOnly(decoded)?.stickerMessage,
    });

    const ok =
        info.width === 512 && info.height === 512 && info.isAnimated && info.hasExif &&
        info.exifMeta?.["sound-sha256"] === sha &&
        media.audioBuffer?.subarray(0, 4).toString() === "OggS" && media.audioSeconds === 1 &&
        !!decoded.audioStickerMessage && inner?.emojis === "🔊" && inner?.audioMessage?.mimetype === "audio/ogg; codecs=opus" &&
        !!unwrapSoundStickerOnly(decoded);

    console.log(ok ? "RESULT: PASS" : "RESULT: FAIL");
    writeFileSync(path.join(dir, "out.webp"), media.webpBuffer);
    writeFileSync(path.join(dir, "out.ogg"), media.audioBuffer!);
    console.log("artifacts:", dir);
    process.exit(ok ? 0 : 1);
}

main().catch(e => { console.error(e); process.exit(1); });
