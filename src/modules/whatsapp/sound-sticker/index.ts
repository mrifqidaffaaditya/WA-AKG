/**
 * WhatsApp Sound Stickers (audioStickerMessage, protobuf field 134).
 *
 * Public surface for WA-AKG:
 *  - installSoundStickerCodec()  -> call once before sockets are created
 *  - unwrapSoundStickerOnly()    -> detect/unwrap inbound sound stickers
 *  - createSoundSticker()        -> convert image/video + audio into WebP+Opus
 *  - sendSoundSticker()          -> send it over a Baileys socket
 */
export {
    installSoundStickerCodec,
    registerPendingSoundSticker,
    unwrapSoundStickerMessage,
    unwrapSoundStickerOnly,
    extractSoundStickerInfo,
    scanWireFields,
} from "./codec";

export {
    createSoundSticker,
    transcodeToStickerWebp,
    transcodeToWhatsAppOpus,
    probeDurationSec,
    resolveBinary,
    MAX_SOUND_STICKER_WEBP_BYTES,
    MAX_STICKER_AUDIO_BYTES,
    DEFAULT_MAX_DURATION_SEC,
    type SoundStickerMedia,
} from "./media";

export { sendSoundSticker, type SendSoundStickerOptions, type SendSoundStickerResult } from "./sender";

export {
    STICKER_SIDE_PX,
    buildWhatsAppExif,
    buildWhatsAppStickerMeta,
    extractWhatsAppExifMeta,
    injectWhatsAppExif,
    parseWebpInfo,
    readWebpChunks,
    type StickerMeta,
} from "./webp";
