import { NextResponse, NextRequest } from "next/server";
import { getAuthenticatedUser, canAccessSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import fs from "fs";
import path from "path";

// Strip CR/LF, quotes, backslashes and ASCII control chars so a stored filename cannot inject response headers.
export function sanitizeMediaFileName(raw: string): string {
    const base = path.basename(String(raw || "media"));
    const cleaned = base.replace(/[\r\n"\\\x00-\x1f\x7f]/g, "_").replace(/[\\/]/g, "_");
    return cleaned.slice(0, 255) || "media";
}

// Only relative or same-origin absolute URLs may be redirected; cross-origin external URLs are refused.
export function isSameOriginMediaUrl(mediaUrl: string, requestUrl: string): boolean {
    try {
        const target = new URL(mediaUrl, requestUrl);
        const origin = new URL(requestUrl);
        return (target.protocol === "http:" || target.protocol === "https:") && target.origin === origin.origin;
    } catch {
        return false;
    }
}

// GET: Download media from message
export async function GET(
    request: NextRequest,
    { params }: { params: Promise<{ sessionId: string; messageId: string }> }
) {
    const { sessionId, messageId } = await params;
    try {
        const user = await getAuthenticatedUser(request);
        if (!user) {
            return NextResponse.json({ status: false, message: "Unauthorized", error: "Unauthorized" }, { status: 401 });
        }

        // Check if user can access this session
        const canAccess = await canAccessSession(user.id, user.role, sessionId);
        if (!canAccess) {
            return NextResponse.json({ status: false, message: "Forbidden - Cannot access this session", error: "Forbidden - Cannot access this session" }, { status: 403 });
        }

        // Find message in database
        const message = await prisma.message.findUnique({
            where: { id: messageId },
        });

        if (!message) {
            return NextResponse.json({ status: false, message: "Message not found", error: "Message not found" }, { status: 404 });
        }

        // message.sessionId is the internal Session CUID; the route param is the user-facing slug (or CUID).
        const dbSession = await prisma.session.findFirst({
            where: { OR: [{ id: sessionId }, { sessionId: sessionId }] },
            select: { id: true }
        });
        if (!dbSession) {
            return NextResponse.json({ status: false, message: "Session not found", error: "Session not found" }, { status: 404 });
        }

        if (message.sessionId !== dbSession.id) {
            return NextResponse.json({ status: false, message: "Message does not belong to this session", error: "Message does not belong to this session" }, { status: 403 });
        }

        if (!message.mediaUrl) {
            return NextResponse.json({ status: false, message: "Message has no media", error: "Message has no media" }, { status: 404 });
        }

        // External http(s) mediaUrl would be a blind open redirect: only same-origin/relative URLs
        // may redirect, and remote bytes are never proxied through this endpoint.
        if (/^https?:\/\//i.test(message.mediaUrl)) {
            if (!isSameOriginMediaUrl(message.mediaUrl, request.url)) {
                return NextResponse.json({ status: false, message: "External media URL is not allowed", error: "External redirect refused" }, { status: 400 });
            }
            return NextResponse.redirect(message.mediaUrl);
        }

        // For local files, verify path confinement to prevent directory traversal
        const allowedDirs = [
            path.resolve(process.cwd(), "data", "media"),
            path.resolve(process.cwd(), "public", "uploads")
        ];

        const resolvedFilePath = path.resolve(process.cwd(), message.mediaUrl);
        const isAllowedPath = allowedDirs.some(dir => 
            resolvedFilePath === dir || resolvedFilePath.startsWith(dir + path.sep)
        );

        if (!isAllowedPath) {
            return NextResponse.json({ status: false, message: "Forbidden - Invalid media path", error: "Forbidden" }, { status: 403 });
        }
        
        if (!fs.existsSync(resolvedFilePath)) {
            return NextResponse.json({ status: false, message: "Media file not found on disk", error: "Media file not found on disk" }, { status: 404 });
        }

        const fileBuffer = fs.readFileSync(resolvedFilePath);
        const mimeType = message.type === 'IMAGE' ? 'image/jpeg' 
            : message.type === 'VIDEO' ? 'video/mp4'
            : message.type === 'AUDIO' ? 'audio/mpeg'
            : message.type === 'DOCUMENT' ? 'application/pdf'
            : 'application/octet-stream';

        // Extract and sanitize filename to prevent CR/LF/header injection.
        const fileName = sanitizeMediaFileName(message.mediaUrl);

        return new NextResponse(fileBuffer, {
            headers: {
                'Content-Type': mimeType,
                'Content-Disposition': `attachment; filename="${fileName}"`,
            },
        });

    } catch (error) {
        console.error("Download media error:", error);
        return NextResponse.json({ status: false, message: "Failed to download media", error: "Failed to download media" }, { status: 500 });
    }
}
