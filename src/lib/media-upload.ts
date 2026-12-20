import path from "path";

export const ALLOWED_UPLOAD_EXTS = [
    ".jpg", ".jpeg", ".png", ".gif", ".webp",
    ".mp4", ".mov", ".3gp", ".webm",
    ".mp3", ".ogg", ".opus", ".m4a", ".wav", ".aac",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".csv", ".txt", ".zip"
];

// Builds the on-disk media name from the URL sessionId and uploaded filename without allowing
// path traversal or a served script extension (GHSA-3gfq-xxh9-qpq7).
export function safeUploadFilename(sessionId: string, originalName: string, uniqueId: string, type: string): string {
    const rawExt = path.extname(originalName || "").toLowerCase();
    const fallback = type === "image" ? ".jpeg" : type === "video" ? ".mp4" : type === "audio" ? ".mp3" : ".bin";
    const fileExt = ALLOWED_UPLOAD_EXTS.includes(rawExt) ? rawExt : fallback;
    const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "") || "session";
    return `${safeSession}-${uniqueId}${fileExt}`;
}

// Only uploaded media files and http(s) URLs may reach the download step; anything else would be
// passed to Baileys as a local filesystem path (GHSA-m92j-qm65-r9rv).
export function isAllowedMediaUrl(mediaUrl: string): boolean {
    return mediaUrl.startsWith("/api/media/") || mediaUrl.startsWith("http://") || mediaUrl.startsWith("https://");
}
