/**
 * Sends a native WhatsApp sound sticker over an active Baileys 7.x socket.
 * Adapted from the MIT-licensed `wa-sound-sticker` reference implementation.
 */
import { generateWAMessage, prepareWAMessageMedia, proto, type WASocket } from "@whiskeysockets/baileys";
import { installSoundStickerCodec, registerPendingSoundSticker } from "./codec";
import { createSoundSticker, type SoundStickerMedia } from "./media";

export interface SendSoundStickerOptions {
    /** Pre-built media (from createSoundSticker). When omitted, filePath/audioPath are converted. */
    media?: SoundStickerMedia;
    filePath?: string;
    audioPath?: string | null;
    useVideoAudio?: boolean;
    packName?: string;
    publisher?: string;
    emojis?: string[] | string | null;
    fit?: "contain" | "cover";
    startSec?: number;
    durationSec?: number | null;
    maxDurationSec?: number;
    premium?: number;
    mentions?: string[];
}

export interface SendSoundStickerResult {
    messageId: string;
    fullMsg: any;
    hasAudio: boolean;
    isAnimated: boolean;
    width: number;
    height: number;
    webpBytes: number;
    audioBytes: number;
    audioSeconds: number;
}

export async function sendSoundSticker(sock: WASocket, jid: string, options: SendSoundStickerOptions = {}): Promise<SendSoundStickerResult> {
    if (!sock || typeof (sock as any).relayMessage !== "function" || typeof (sock as any).waUploadToServer !== "function") {
        throw new Error("A connected Baileys socket is required");
    }
    if (!jid) throw new Error("Target WhatsApp JID is required");

    installSoundStickerCodec(proto);

    const media = options.media || await createSoundSticker({
        filePath: options.filePath || "",
        audioPath: options.audioPath,
        useVideoAudio: options.useVideoAudio,
        emojis: options.emojis,
        packName: options.packName,
        publisher: options.publisher,
        fit: options.fit,
        startSec: options.startSec,
        durationSec: options.durationSec,
        maxDurationSec: options.maxDurationSec,
    });

    const socketAny = sock as any;
    const userJid = socketAny.authState?.creds?.me?.id || socketAny.user?.id;
    if (!userJid) throw new Error("Baileys socket is missing authenticated userJid");

    const stickerContent: Record<string, unknown> = {
        sticker: media.webpBuffer,
        width: media.width,
        height: media.height,
        isAnimated: media.isAnimated,
        mimetype: "image/webp",
    };
    if (options.mentions?.length) stickerContent.mentions = options.mentions;

    let audioBytes: Buffer | null = null;
    if (media.audioBuffer) {
        const audioPrepared: any = await prepareWAMessageMedia({
            audio: media.audioBuffer,
            mimetype: media.audioMimetype || "audio/ogg; codecs=opus",
            ptt: false,
            ...(media.audioSeconds != null ? { seconds: media.audioSeconds } : {}),
        } as any, {
            upload: socketAny.waUploadToServer,
            logger: socketAny.logger,
            jid,
        } as any);
        const audioMsg = audioPrepared?.audioMessage;
        audioBytes = audioMsg ? proto.Message.AudioMessage.encode(audioMsg).finish() as Buffer : null;
    }

    const fullMsg: any = await generateWAMessage(jid, stickerContent as any, {
        userJid,
        upload: socketAny.waUploadToServer,
        logger: socketAny.logger,
    } as any);

    if (fullMsg.message?.stickerMessage) {
        fullMsg.message.stickerMessage.stickerSentTs = Date.now();
        if (audioBytes) {
            registerPendingSoundSticker(fullMsg.message.stickerMessage, {
                audioBytes,
                premium: options.premium ?? 0,
                emojis: media.emojis.join(""),
            });
        }
    }

    await socketAny.relayMessage(jid, fullMsg.message, {
        messageId: fullMsg.key.id,
    });

    return {
        messageId: fullMsg.key.id,
        fullMsg,
        hasAudio: Boolean(audioBytes),
        isAnimated: media.isAnimated,
        width: media.width,
        height: media.height,
        webpBytes: media.webpBuffer.length,
        audioBytes: media.audioBuffer?.length || 0,
        audioSeconds: media.audioSeconds || 0,
    };
}
