"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Send, Paperclip, ArrowLeft, FileText, Image as ImageIcon, Music, Video, Download, ArrowDown, CornerUpLeft, Copy, Trash2, Info, X, RefreshCw, Volume2, VolumeX, MousePointerClick } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { getChatMessages, sendChatMessage, sendMediaMessage } from "@/app/dashboard/chat/actions";
import { useSocket } from "./socket-context";
import { InteractiveMessageDialog } from "./interactive-message-dialog";
import { useTranslations } from "next-intl";

interface Message {
    id: string;
    keyId: string;
    content: string;
    fromMe: boolean;
    timestamp: string;
    type: string;
    status: string;
    pushName?: string;
    mediaUrl?: string;
    remoteJid?: string;
    quoteId?: string | null;
    quoted?: {
        keyId: string;
        content: string | null;
        fromMe: boolean;
        senderJid: string | null;
        pushName: string | null;
    } | null;
}

interface ChatWindowProps {
    sessionId: string;
    jid: string;
    name?: string;
    onBack?: () => void;
}

const PAGE_LIMIT = 50;

// ─── Lazy media (unchanged) ────────
function LazyMedia({ src, alt }: { src: string; alt: string }) {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    const [loaded, setLoaded] = useState(false);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { rootMargin: "200px" });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);
    return (
        <div ref={ref} className="mb-1.5 overflow-hidden rounded-lg">
            {visible ? <img src={src} alt={alt} className={`max-w-full max-h-60 object-cover rounded-lg transition-opacity ${loaded ? 'opacity-100' : 'opacity-0'}`} onLoad={() => setLoaded(true)} loading="lazy" />
                : <div className="h-40 bg-muted rounded-lg" />}
        </div>
    );
}
function LazyVideo({ src }: { src: string }) {
    const ref = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setVisible(true); obs.disconnect(); } }, { rootMargin: "200px" });
        obs.observe(el);
        return () => obs.disconnect();
    }, []);
    return (
        <div ref={ref} className="mb-1.5 overflow-hidden rounded-lg">
            {visible ? <video src={src} controls className="max-w-full max-h-60 rounded-lg" preload="none" />
                : <div className="h-32 bg-muted rounded-lg flex items-center justify-center"><Video className="h-6 w-6 text-muted-foreground" /></div>}
        </div>
    );
}

function parseSoundStickerContent(content: string | null | undefined): { audioUrl?: string } | null {
    if (!content || content[0] !== "{") return null;
    try {
        const parsed = JSON.parse(content);
        if (parsed?.soundSticker && typeof parsed.audioUrl === "string" && parsed.audioUrl.startsWith("/")) return parsed;
    } catch { /* not a sound sticker payload */ }
    return null;
}

function SoundStickerAudio({ src }: { src: string }) {
    const audioRef = useRef<HTMLAudioElement | null>(null);
    const [playing, setPlaying] = useState(false);
    useEffect(() => () => { audioRef.current?.pause(); audioRef.current = null; }, []);
    const toggle = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (!audioRef.current) {
            const a = new Audio(src);
            a.onended = () => setPlaying(false);
            a.onpause = () => setPlaying(false);
            audioRef.current = a;
        }
        const a = audioRef.current;
        if (playing) {
            a.pause();
            setPlaying(false);
        } else {
            a.currentTime = 0;
            a.play().then(() => setPlaying(true)).catch(() => toast.error("Audio unavailable"));
        }
    };
    return (
        <button type="button" onClick={toggle} title="Play sound" aria-label={playing ? "Stop sticker audio" : "Play sticker audio"}
            className="absolute -bottom-1 -right-1 h-8 w-8 rounded-full bg-background border border-border flex items-center justify-center text-primary hover:bg-muted transition-colors">
            {playing ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
    );
}

function useDateLabel() {
    const t = useTranslations("chat");
    const cache = useRef(new Map<string, string>());
    return (timestamp: string): string => {
        const cached = cache.current.get(timestamp);
        if (cached) return cached;
        const date = new Date(timestamp);
        const now = new Date();
        const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
        let label: string;
        if (diffDays === 0) label = t("today");
        else if (diffDays === 1) label = t("yesterday");
        else label = date.toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
        cache.current.set(timestamp, label);
        return label;
    };
}

function formatMessageContent(content: string) {
    if (!content) return "";
    const urlRegex = /(https?:\/\/[^\s]+)/g;
    const parts = content.split(urlRegex);
    if (parts.length === 1) return content;
    return parts.map((part, i) => {
        if (part.match(urlRegex)) {
            return (
                <a
                    key={i}
                    href={part}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-2 hover:opacity-80 font-medium break-all text-info"
                    onClick={(e) => e.stopPropagation()}
                >
                    {part}
                </a>
            );
        }
        return part;
    });
}

function handleDownload(url: string, fileName: string) {
    toast.info("Downloading...");
    fetch(url).then(res => { if (!res.ok) throw new Error(); return res.blob(); }).then(blob => {
        const dlUrl = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = dlUrl; link.download = fileName;
        document.body.appendChild(link);
        link.click(); link.remove();
        window.URL.revokeObjectURL(dlUrl);
    }).catch(() => toast.error("Download failed!"));
}

// ─── Context Menu ──────────────────
interface ContextMenuState {
    x: number;
    y: number;
    msg: Message;
}
function ContextMenu({ state, onClose, onReply, onDelete }: { state: ContextMenuState; onClose: () => void; onReply: (msg: Message) => void; onDelete: (msg: Message) => void }) {
    const t = useTranslations("chat");
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const handler = (e: MouseEvent) => {
            if (ref.current && !ref.current.contains(e.target as Node)) onClose();
        };
        document.addEventListener("mousedown", handler);
        return () => document.removeEventListener("mousedown", handler);
    }, [onClose]);

    const items = [
        { label: t("reply"), icon: CornerUpLeft, action: () => { onReply(state.msg); onClose(); } },
        { label: t("copy"), icon: Copy, action: () => { navigator.clipboard.writeText(state.msg.content || "").then(() => toast.success(t("copied"))).catch(() => {}); onClose(); } },
        { label: t("delete"), icon: Trash2, action: () => { onDelete(state.msg); onClose(); }, dangerous: true },
        { label: t("info"), icon: Info, action: () => { toast.info(`ID: ${state.msg.keyId}\nStatus: ${state.msg.status}\nTime: ${new Date(state.msg.timestamp).toLocaleString()}`); onClose(); } },
    ];

    // Adjust position to not overflow viewport
    const style: React.CSSProperties = { position: "fixed", top: state.y, left: state.x, zIndex: 9999 };
    if (state.x > window.innerWidth - 180) style.left = state.x - 180;
    if (state.y > window.innerHeight - 200) style.top = state.y - 180;

    return (
        <div ref={ref} style={style} className="w-44 rounded-xl bg-popover border border-border py-1 shadow-lg animate-in fade-in duration-150">
            {items.map((item, i) => (
                <button key={i} onClick={item.action} className={cn(
                    "w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors cursor-pointer",
                    item.dangerous ? "text-destructive hover:bg-destructive/10" : "text-foreground hover:bg-muted"
                )}>
                    <item.icon className="h-3.5 w-3.5 shrink-0" />
                    {item.label}
                </button>
            ))}
        </div>
    );
}

// ─── Main Component ─────────────────
export function ChatWindow({ sessionId, jid, name, onBack }: ChatWindowProps) {
    const t = useTranslations("chat");
    const tCommon = useTranslations("common");
    const [messages, setMessages] = useState<Message[]>([]);
    const [input, setInput] = useState("");
    const scrollRef = useRef<HTMLDivElement>(null);
    const bottomRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const inputRef = useRef<HTMLTextAreaElement>(null);
    const [uploadType, setUploadType] = useState<string>("image");
    const [isDragging, setIsDragging] = useState(false);
    const dragCounter = useRef(0);
    const [loading, setLoading] = useState(true);
    const [hasMore, setHasMore] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [oldestTimestamp, setOldestTimestamp] = useState<string | null>(null);
    const [autoScroll, setAutoScroll] = useState(true);
    const autoScrollRef = useRef(true);
    const lastScrollTopRef = useRef(0);
    const [newMsgBadge, setNewMsgBadge] = useState(false);

    // Media confirmation dialog state
    const [pendingMedia, setPendingMedia] = useState<{
        file: File;
        type: string;
        previewUrl: string | null;
    } | null>(null);
    const [mediaCaption, setMediaCaption] = useState("");
    const [sendingMedia, setSendingMedia] = useState(false);

    // Delete confirmation
    const [deleteConfirmMsg, setDeleteConfirmMsg] = useState<Message | null>(null);

    // Reply state
    const [replyingTo, setReplyingTo] = useState<Message | null>(null);

    // Context menu state
    const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

    // Interactive message dialog state
    const [interactiveDialogOpen, setInteractiveDialogOpen] = useState(false);

    const { socket, joinSession } = useSocket();
    const getDateLabel = useDateLabel();

    const scrollToBottom = useCallback((smooth = true) => {
        bottomRef.current?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "end" });
    }, []);

    const fetchMessages = useCallback(async (before?: string) => {
        try {
            if (!before) setLoading(true);
            else setLoadingMore(true);
            const data: any = await getChatMessages(sessionId, jid, PAGE_LIMIT, before);
            if (!before) { setMessages(data.messages || []); setAutoScroll(true); }
            else if (data.messages?.length > 0) setMessages(prev => [...(data.messages || []), ...prev]);
            setHasMore(data.hasMore);
            if (data.messages?.length > 0) setOldestTimestamp(data.messages[0].timestamp);
        } catch (e) { console.error("Failed to load messages", e); }
        finally { setLoading(false); setLoadingMore(false); }
    }, [sessionId, jid]);

    useEffect(() => { setMessages([]); setOldestTimestamp(null); setHasMore(false); fetchMessages(); }, [fetchMessages]);

    // Auto focus input when chat changes and finished loading
    useEffect(() => {
        if (!loading && inputRef.current) {
            // A tiny delay ensures React has fully flushed the DOM for the new chat
            setTimeout(() => {
                inputRef.current?.focus();
            }, 10);
        }
    }, [jid, loading]);

    // Socket real-time + sync missed messages on reconnect/focus
    useEffect(() => {
        if (!socket) return;
        const onConnect = () => {
            joinSession(sessionId);
            fetchMessages();
        };
        if (socket.connected) joinSession(sessionId);
        socket.on("connect", onConnect);
        const normalizedJid = jid.endsWith("@c.us") ? jid.replace("@c.us", "@s.whatsapp.net") : jid;
        const handler = (newMessages: Message[]) => {
            setMessages(prev => {
                const relevant = newMessages.filter(m =>
                    m.remoteJid === normalizedJid ||
                    m.remoteJid === jid ||
                    prev.some(p => p.remoteJid === m.remoteJid)
                );
                if (relevant.length === 0) return prev;
                const combined = [...prev, ...relevant];
                const unique = Array.from(new Map(combined.map(m => [m.keyId, m])).values());
                return unique.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
            });
        };
        const statusHandler = ({ keyId, status }: { keyId?: string; status?: string }) => {
            if (!keyId || !status) return;
            setMessages(prev => prev.map(m => m.keyId === keyId ? { ...m, status } : m));
        };
        const historyHandler = () => {
            fetchMessages();
        };
        const onVisibility = () => {
            if (document.visibilityState === "visible") {
                joinSession(sessionId);
                fetchMessages();
            }
        };
        socket.on("message.update", handler);
        socket.on("message.status", statusHandler);
        socket.on("history.synced", historyHandler);
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("focus", onVisibility);
        return () => {
            socket.off("connect", onConnect);
            socket.off("message.update", handler);
            socket.off("message.status", statusHandler);
            socket.off("history.synced", historyHandler);
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("focus", onVisibility);
        };
    }, [sessionId, jid, socket, joinSession, fetchMessages]);

    useEffect(() => {
        autoScrollRef.current = autoScroll;
        if (autoScroll) scrollToBottom(false);
    }, [messages, autoScroll, scrollToBottom]);

    // Keep the newest message visible when the list box resizes: the mobile
    // keyboard opening (--app-vvh) and the growing textarea both shrink it.
    useEffect(() => {
        const el = scrollRef.current;
        if (!el || typeof ResizeObserver === "undefined") return;
        let raf = 0;
        const ro = new ResizeObserver(() => {
            if (!autoScrollRef.current) return;
            cancelAnimationFrame(raf);
            raf = requestAnimationFrame(() => scrollToBottom(false));
        });
        ro.observe(el);
        return () => {
            ro.disconnect();
            cancelAnimationFrame(raf);
        };
    }, [scrollToBottom]);

    const handleScroll = useCallback(() => {
        const el = scrollRef.current;
        if (!el) return;
        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        const scrolledUp = el.scrollTop < lastScrollTopRef.current - 4;
        lastScrollTopRef.current = el.scrollTop;
        if (atBottom) {
            setAutoScroll(true);
            autoScrollRef.current = true;
            setNewMsgBadge(false);
        } else if (scrolledUp) {
            // Only an intentional upward scroll detaches from the bottom; a
            // shrinking viewport (keyboard) must not be treated as one.
            setAutoScroll(false);
            autoScrollRef.current = false;
        }
        if (el.scrollTop < 100 && hasMore && !loadingMore && oldestTimestamp) {
            const prevHeight = el.scrollHeight;
            fetchMessages(oldestTimestamp).then(() => {
                requestAnimationFrame(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight - prevHeight; });
            });
        }
    }, [hasMore, loadingMore, oldestTimestamp, fetchMessages]);

    const handleSend = async () => {
        if (!input.trim()) return;
        try {
            await sendChatMessage(sessionId, jid, input, replyingTo?.keyId);
            setInput("");
            if (inputRef.current) inputRef.current.style.height = "36px";
            setReplyingTo(null);
            setTimeout(() => fetchMessages(), 800);
        } catch (e: any) { toast.error(e.message || "Failed to send"); }
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
    };

    // Focus input when replying
    useEffect(() => {
        if (replyingTo && inputRef.current) {
            inputRef.current.focus();
        }
    }, [replyingTo]);

    // Global keyboard shortcuts
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            // Escape: cancel reply
            if (e.key === "Escape" && replyingTo) {
                e.preventDefault();
                setReplyingTo(null);
                return;
            }
            // ? : show shortcuts
            if (e.key === "?" && !e.ctrlKey && !e.metaKey && !e.shiftKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) {
                toast.success("Shortcuts", {
                    description: "Enter: Send\nShift+Enter: New line\nEsc: Cancel reply\n?: Show this help"
                });
            }
        };
        window.addEventListener("keydown", handler);
        return () => window.removeEventListener("keydown", handler);
    }, [replyingTo]);

    const openMediaConfirm = (file: File, explicitType?: string) => {
        let type = explicitType;
        if (!type || type === '*') {
            if (file.type.startsWith('image/')) type = 'image';
            else if (file.type.startsWith('video/')) type = 'video';
            else if (file.type.startsWith('audio/')) type = 'audio';
            else type = 'document';
        }
        const previewUrl = (file.type.startsWith('image/') || file.type.startsWith('video/') || file.type.startsWith('audio/'))
            ? URL.createObjectURL(file)
            : null;

        setPendingMedia({ file, type, previewUrl });
        setMediaCaption(input.trim());
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    const closeMediaConfirm = () => {
        if (pendingMedia?.previewUrl) {
            URL.revokeObjectURL(pendingMedia.previewUrl);
        }
        setPendingMedia(null);
        setMediaCaption("");
        setSendingMedia(false);
    };

    const confirmAndSendMedia = async () => {
        if (!pendingMedia) return;
        setSendingMedia(true);
        const formData = new FormData();
        formData.append("file", pendingMedia.file);
        formData.append("type", pendingMedia.type);
        formData.append("sessionId", sessionId);
        formData.append("jid", jid);
        if (mediaCaption.trim()) {
            formData.append("caption", mediaCaption.trim());
        }
        try {
            toast.info(`Sending ${pendingMedia.file.name}...`);
            await sendMediaMessage(formData);
            toast.success("Sent!");
            setInput("");
            closeMediaConfirm();
            setTimeout(() => fetchMessages(), 800);
        } catch (error: any) {
            toast.error(error.message || "Failed to send media");
            setSendingMedia(false);
        }
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        openMediaConfirm(file, uploadType);
    };

    const triggerUpload = (type: string) => {
        setUploadType(type);
        if (fileInputRef.current) {
            fileInputRef.current.accept = type === 'image' ? "image/*" : type === 'video' ? "video/*" : type === 'audio' ? "audio/*" : "*/*";
            fileInputRef.current.click();
        }
    };

    const handleDragEnter = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current++;
        if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
            setIsDragging(true);
        }
    };

    const handleDragLeave = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current--;
        if (dragCounter.current <= 0) {
            dragCounter.current = 0;
            setIsDragging(false);
        }
    };

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        e.stopPropagation();
        dragCounter.current = 0;
        setIsDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) openMediaConfirm(f);
    };

    // Right-click handler
    const handleContextMenu = useCallback((e: React.MouseEvent, msg: Message) => {
        e.preventDefault();
        setContextMenu({ x: e.clientX, y: e.clientY, msg });
    }, []);

    const displayName = name || jid.split('@')[0];

    // Loading is now handled gracefully inside the message list to prevent unmounting the layout

    return (
        <div
            className="flex-1 flex flex-col bg-background min-w-0 min-h-0 relative"
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
        >
            {/* Context menu */}
            {contextMenu && (
                <ContextMenu
                    state={contextMenu}
                    onClose={() => setContextMenu(null)}
                    onReply={(msg) => { setReplyingTo(msg); scrollToBottom(true); }}
                    onDelete={(msg) => {
                        setDeleteConfirmMsg(msg);
                    }}
                />
            )}

            {/* Drag overlay with pointer-events-none to prevent flickering */}
            {isDragging && (
                <div className="pointer-events-none absolute inset-0 z-50 bg-background/95 border-2 border-dashed border-primary flex items-center justify-center flex-col gap-3 rounded-lg m-2">
                    <Paperclip className="h-8 w-8 text-foreground" />
                    <p className="text-sm font-medium text-foreground">Drop files here</p>
                </div>
            )}

            {/* Delete confirmation dialog */}
            <AlertDialog open={!!deleteConfirmMsg} onOpenChange={(open) => { if (!open) setDeleteConfirmMsg(null); }}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t("deleteTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("deleteDescription")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                        <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            onClick={() => {
                                const msg = deleteConfirmMsg;
                                if (!msg) return;
                                fetch(`/api/messages/${sessionId}/${jid}/${msg.keyId}`, { method: "DELETE" })
                                    .then(() => { setMessages(p => p.filter(m => m.keyId !== msg.keyId)); toast.success(tCommon("deleted")); })
                                    .catch(() => toast.error(tCommon("error")));
                                setDeleteConfirmMsg(null);
                            }}
                        >{t("delete")}</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Loading older indicator */}
            {loadingMore && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 bg-background px-3 py-1.5 rounded-md border border-border text-xs flex items-center gap-2">
                    <div className="h-3 w-3 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                    {t("loadingOlder")}
                </div>
            )}

            {/* Header */}
            <div className="shrink-0 h-14 px-2.5 sm:px-3 border-b border-border bg-background flex items-center gap-2.5 sm:gap-3 z-10">
                {onBack && (
                    <Button variant="ghost" size="icon" aria-label={tCommon("back")} className="h-11 w-11 md:hidden shrink-0 -ml-1 rounded-md text-muted-foreground hover:text-foreground" onClick={onBack}>
                        <ArrowLeft className="h-4.5 w-4.5" />
                    </Button>
                )}
                <Avatar className="h-9 w-9 shrink-0">
                    <AvatarFallback className="text-xs font-medium bg-secondary text-muted-foreground">
                        {displayName.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                    <h3 className="text-sm font-semibold text-foreground truncate">{displayName}</h3>
                    <p className="text-[11px] font-mono tnum text-muted-foreground truncate">{jid}</p>
                </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto px-2.5 sm:px-4 py-2.5 sm:py-3 min-h-0 styled-scrollbar bg-background" onScroll={handleScroll}>
                <div className="flex flex-col gap-2 sm:gap-3 max-w-3xl mx-auto">
                    {loading && messages.length === 0 && (
                        <div className="flex-1 flex items-center justify-center py-32">
                            <div className="h-6 w-6 border-2 border-primary/30 border-t-primary rounded-full animate-spin" />
                        </div>
                    )}
                    {!hasMore && messages.length > 0 && (
                        <div className="text-center py-4">
                            <span className="text-[11px] text-muted-foreground bg-background px-2.5 py-1 rounded-sm border border-border">{t("beginningOfConversation")}</span>
                        </div>
                    )}
                    {messages.length === 0 && !loading && (
                        <div className="flex-1 flex items-center justify-center py-16"><p className="text-sm text-muted-foreground">{t("noMessages")}</p></div>
                    )}
                    {messages.map((msg, idx) => {
                        const showDate = idx === 0 || getDateLabel(msg.timestamp) !== getDateLabel(messages[idx - 1].timestamp);
                        return (
                            <div key={msg.keyId} id={`msg-${msg.keyId}`}>
                                {showDate && (
                                    <div className="flex justify-center my-2">
                                        <span className="text-[11px] font-mono tnum text-muted-foreground bg-background px-2.5 py-1 rounded-sm border border-border">
                                            {getDateLabel(msg.timestamp)}
                                        </span>
                                    </div>
                                )}
                                <div className={cn("flex gap-1 group", msg.fromMe ? "justify-end" : "justify-start")}>
                                    {/* Reply button: my msg on left */}
                                    {msg.fromMe && (
                                        <button onClick={() => { setReplyingTo(msg); scrollToBottom(true); }}
                                            className="hidden sm:flex self-center h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer shrink-0 order-first"
                                            title={t("reply")} aria-label={t("reply")}>
                                            <CornerUpLeft className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                    <div className={cn(
                                        "flex flex-col max-w-[86%] sm:max-w-[70%] rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 overflow-hidden cursor-context-menu border",
                                        msg.fromMe ? "bg-primary/12 border-primary/25 rounded-br-sm" : "bg-card border-border rounded-bl-sm"
                                    )} onContextMenu={(e) => handleContextMenu(e, msg)}>
                                        {!msg.fromMe && jid.endsWith("@g.us") && msg.pushName && (
                                            <span className="text-[11px] font-medium text-muted-foreground block mb-0.5">{msg.pushName}</span>
                                        )}
                                        {msg.quoted && (
                                            <div 
                                                className={cn(
                                                    "mb-1.5 px-2 py-1 rounded-sm border-l-2 text-xs select-none cursor-pointer text-left",
                                                    msg.fromMe
                                                        ? "border-primary/60 bg-background/50 text-muted-foreground hover:bg-background/70"
                                                        : "border-primary/60 bg-muted text-muted-foreground hover:bg-muted/70"
                                                )}
                                                onClick={(e) => {
                                                    e.stopPropagation();
                                                    const target = document.getElementById(`msg-${msg.quoted?.keyId}`);
                                                    if (target) {
                                                        target.scrollIntoView({ behavior: "smooth", block: "center" });
                                                        target.classList.add("bg-primary/10", "transition-colors", "duration-500");
                                                        setTimeout(() => {
                                                            target.classList.remove("bg-primary/10");
                                                        }, 1500);
                                                    } else {
                                                        toast.info("Original message not loaded in view");
                                                    }
                                                }}
                                            >
                                                <span className="font-medium block text-[11px]">
                                                    {msg.quoted.fromMe ? t("you") : (msg.quoted.pushName || msg.quoted.senderJid?.split('@')[0] || "Contact")}
                                                </span>
                                                <span className="line-clamp-2 block break-all text-xs">
                                                    {msg.quoted.content || "Media"}
                                                </span>
                                            </div>
                                        )}
                                        {/* IMAGE */}
                                        {msg.type === 'IMAGE' && msg.mediaUrl && (
                                            <div className="relative group/media">
                                                <LazyMedia src={msg.mediaUrl} alt="Image" />
                                                <Button size="icon" variant="secondary" className="absolute top-2 right-2 h-9 w-9 rounded-md opacity-0 group-hover/media:opacity-100 focus-visible:opacity-100 transition-opacity bg-background border border-border shadow-none"
                                                    aria-label="Download image" onClick={() => handleDownload(msg.mediaUrl!, `IMAGE-${msg.keyId}.jpg`)}><Download className="h-4 w-4" /></Button>
                                            </div>
                                        )}
                                        {/* VIDEO */}
                                        {msg.type === 'VIDEO' && msg.mediaUrl && (
                                            <div className="relative group/media">
                                                <LazyVideo src={msg.mediaUrl} />
                                                <Button size="icon" variant="secondary" className="absolute top-2 right-2 h-9 w-9 rounded-md opacity-0 group-hover/media:opacity-100 focus-visible:opacity-100 transition-opacity bg-background border border-border shadow-none z-10"
                                                    aria-label="Download video" onClick={() => handleDownload(msg.mediaUrl!, `VIDEO-${msg.keyId}.mp4`)}><Download className="h-4 w-4" /></Button>
                                            </div>
                                        )}
                                        {/* AUDIO */}
                                        {msg.type === 'AUDIO' && msg.mediaUrl && (
                                            <div className="flex items-center gap-2 mb-1.5">
                                                <audio src={msg.mediaUrl} controls className="h-9 max-w-[200px]" preload="none" />
                                                <Button size="icon" variant="ghost" aria-label="Download audio" className="h-9 w-9 rounded-md shadow-none" onClick={() => handleDownload(msg.mediaUrl!, `AUDIO-${msg.keyId}.mp3`)}><Download className="h-3.5 w-3.5" /></Button>
                                            </div>
                                        )}
                                        {/* STICKER */}
                                        {msg.type === 'STICKER' && msg.mediaUrl && (() => {
                                            const sound = parseSoundStickerContent(msg.content);
                                            return (
                                                <div className="relative group/media mb-1">
                                                    <img src={msg.mediaUrl} alt="Sticker" className="max-h-32 sm:max-h-40 object-contain rounded-lg" loading="lazy" />
                                                    {sound?.audioUrl && <SoundStickerAudio src={sound.audioUrl} />}
                                                    <Button size="icon" variant="secondary" className="absolute -top-1 -right-1 h-8 w-8 rounded-md opacity-100 md:opacity-0 md:group-hover/media:opacity-100 transition-opacity bg-background border border-border shadow-none"
                                                        aria-label="Download sticker"
                                                        onClick={() => handleDownload(msg.mediaUrl!, `STICKER-${msg.keyId}.webp`)}><Download className="h-3.5 w-3.5" /></Button>
                                                </div>
                                            );
                                        })()}
                                        {/* DOCUMENT */}
                                        {msg.type !== 'TEXT' && msg.type !== 'IMAGE' && msg.type !== 'STICKER' && msg.type !== 'VIDEO' && msg.type !== 'AUDIO' && (
                                            <div className={cn("flex items-center justify-between gap-2 py-1.5 px-2 rounded-sm mb-1", msg.fromMe ? "bg-background/60" : "bg-muted")}>
                                                <div className="flex items-center gap-2 truncate min-w-0">
                                                    <FileText className="h-3.5 w-3.5 shrink-0" />
                                                    <span className="text-xs font-medium truncate">{msg.type} Message</span>
                                                </div>
                                                {msg.mediaUrl && <Button size="icon" variant="ghost" aria-label="Download file" className="h-8 w-8 rounded-md shrink-0 shadow-none" onClick={() => handleDownload(msg.mediaUrl!, `${msg.type}-${msg.keyId}`)}><Download className="h-3.5 w-3.5" /></Button>}
                                            </div>
                                        )}
                                        {/* Interactive Response Badge */}
                                        {(msg.content?.includes("[Interactive Response]") || msg.content?.includes("[Button Response]") || msg.content?.includes("[List Response]") || msg.content?.includes("[Button Reply]")) && (
                                            <div className="mb-1">
                                                <span className={cn(
                                                    "inline-flex items-center gap-1 text-[11px] font-medium px-1.5 py-0.5 rounded-sm border",
                                                    msg.fromMe ? "bg-background/60 border-border text-muted-foreground" : "bg-muted border-border text-muted-foreground"
                                                )}>
                                                    <MousePointerClick className="h-3 w-3" /> {t("buttonClicked")}
                                                </span>
                                            </div>
                                        )}
                                        {/* Text (sound sticker metadata is JSON, never shown as text) */}
                                        {!parseSoundStickerContent(msg.content) && (
                                            <div className="flex items-end gap-2">
                                                <span className="flex-1 text-sm break-all whitespace-pre-wrap">{formatMessageContent(msg.content)}</span>
                                                <span className={cn("text-[10px] font-mono tnum shrink-0 leading-none", "text-muted-foreground")}>
                                                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                            </div>
                                        )}
                                    </div>
                                    {/* Reply button: other msg on right */}
                                    {!msg.fromMe && (
                                        <button onClick={() => { setReplyingTo(msg); scrollToBottom(true); }}
                                            className="hidden sm:flex self-center h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors opacity-0 group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer shrink-0"
                                            title={t("reply")} aria-label={t("reply")}>
                                            <CornerUpLeft className="h-3.5 w-3.5" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                    <div ref={bottomRef} />
                </div>
            </div>

            {/* New message badge */}
            {newMsgBadge && (
                <button onClick={() => { scrollToBottom(true); setNewMsgBadge(false); }}
                    className="absolute bottom-24 right-3 sm:bottom-[90px] sm:right-6 z-20 flex items-center gap-2 rounded-md bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:bg-primary/90 transition-colors shadow-none">
                    <ArrowDown className="h-4 w-4" /> {t("newMessagesBadge")}
                </button>
            )}

            {/* Input */}
            <div className="shrink-0 px-2 sm:px-3 pt-2 pb-safe bg-background border-t border-border">
                <div className="flex items-center gap-1.5 sm:gap-2 max-w-3xl mx-auto">
                    <input type="file" ref={fileInputRef} className="hidden" onChange={handleFileUpload} />
                    <Popover>
                        <PopoverTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="Attach" className="h-11 w-11 sm:h-10 sm:w-10 rounded-md shrink-0 text-muted-foreground hover:text-foreground shadow-none"><Paperclip className="h-4.5 w-4.5" /></Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-48 p-1.5" side="top" align="start">
                            <div className="flex flex-col gap-0.5">
                                <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-xs shadow-none" onClick={() => triggerUpload('image')}><ImageIcon className="h-3.5 w-3.5 text-muted-foreground" /> {t("image")}</Button>
                                <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-xs shadow-none" onClick={() => triggerUpload('video')}><Video className="h-3.5 w-3.5 text-muted-foreground" /> {t("video")}</Button>
                                <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-xs shadow-none" onClick={() => triggerUpload('audio')}><Music className="h-3.5 w-3.5 text-muted-foreground" /> {t("audio")}</Button>
                                <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-xs shadow-none" onClick={() => triggerUpload('document')}><FileText className="h-3.5 w-3.5 text-muted-foreground" /> {t("document")}</Button>
                                <div className="my-1 border-t border-border" />
                                <Button variant="ghost" size="sm" className="justify-start gap-2 h-9 text-xs shadow-none" onClick={() => setInteractiveDialogOpen(true)}>
                                    <MousePointerClick className="h-3.5 w-3.5 text-muted-foreground" /> {t("interactiveAndTest")}
                                </Button>
                            </div>
                        </PopoverContent>
                    </Popover>

                    <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t("interactiveTitle")}
                        className="hidden sm:inline-flex h-10 w-10 rounded-md shrink-0 text-muted-foreground hover:text-foreground shadow-none"
                        title={t("interactiveTitle")}
                        onClick={() => setInteractiveDialogOpen(true)}
                    >
                        <MousePointerClick className="h-4.5 w-4.5" />
                    </Button>

                    <div className="flex-1">
                        {/* Reply preview bar */}
                        {replyingTo && (
                            <div className="mb-2 flex items-start gap-2 px-2 py-1.5 rounded-sm bg-muted border-l-2 border-primary text-xs overflow-hidden">
                                <div className="flex-1 min-w-0 overflow-hidden">
                                    <span className="font-medium text-foreground block text-[11px]">{t("replyingTo", { name: replyingTo.fromMe ? t("you") : (replyingTo.pushName || jid.split('@')[0]) })}</span>
                                    <span className="text-muted-foreground truncate block w-full">{replyingTo.content || `[${replyingTo.type}]`}</span>
                                </div>
                                <button type="button" aria-label={tCommon("clear")} onClick={() => setReplyingTo(null)} className="h-7 w-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background shrink-0"><X className="h-3.5 w-3.5" /></button>
                            </div>
                        )}
                        <div className="flex items-end gap-2 p-1 rounded-md border border-input bg-background focus-within:border-ring transition-colors">
                            <textarea ref={inputRef} value={input} onChange={(e) => {
                                setInput(e.target.value);
                                const el = e.target;
                                el.style.height = "auto";
                                el.style.height = Math.min(el.scrollHeight, 120) + "px";
                                if (autoScrollRef.current) requestAnimationFrame(() => scrollToBottom(false));
                            }}
                                onFocus={() => {
                                    // Typing should always keep the latest message in view,
                                    // including after the mobile keyboard shrinks the viewport.
                                    setAutoScroll(true);
                                    autoScrollRef.current = true;
                                    requestAnimationFrame(() => scrollToBottom(false));
                                }}
                                onKeyDown={handleKeyDown} placeholder={t("typePlaceholder")} rows={1} style={{ minHeight: "36px", maxHeight: "120px" }}
                                className="flex-1 resize-none bg-transparent px-2 py-2 text-base sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none leading-normal" />
                        </div>
                    </div>

                    <Button onClick={handleSend} disabled={!input.trim()} size="icon" aria-label={tCommon("send")} className="h-11 w-11 sm:h-10 sm:w-10 rounded-md shrink-0 shadow-none"><Send className="h-4 w-4" /></Button>
                </div>
            </div>

            {/* Interactive Message & Test Trigger Dialog */}
            <InteractiveMessageDialog
                open={interactiveDialogOpen}
                onOpenChange={setInteractiveDialogOpen}
                sessionId={sessionId}
                jid={jid}
                recipientName={displayName}
                onSuccess={() => {
                    setTimeout(() => fetchMessages(), 600);
                }}
            />

            {/* Media Send Confirmation Dialog */}
            <Dialog open={!!pendingMedia} onOpenChange={(open) => { if (!open) closeMediaConfirm(); }}>
                <DialogContent className="max-w-md rounded-xl">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-base">
                            <Paperclip className="h-4.5 w-4.5 text-muted-foreground" />
                            Kirim File ke {displayName}
                        </DialogTitle>
                    </DialogHeader>

                    {pendingMedia && (
                        <div className="space-y-4 py-2">
                            {/* Preview */}
                            {pendingMedia.type === "image" && pendingMedia.previewUrl && (
                                <div className="max-h-60 overflow-hidden rounded-lg border border-border bg-muted flex items-center justify-center">
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img src={pendingMedia.previewUrl} alt="Preview" className="max-h-60 object-contain rounded-lg" />
                                </div>
                            )}
                            {pendingMedia.type === "video" && pendingMedia.previewUrl && (
                                <div className="max-h-60 overflow-hidden rounded-lg border border-border bg-muted flex items-center justify-center">
                                    <video src={pendingMedia.previewUrl} controls className="max-h-60 rounded-lg" />
                                </div>
                            )}
                            {pendingMedia.type === "audio" && pendingMedia.previewUrl && (
                                <div className="p-3 bg-muted rounded-lg border border-border">
                                    <audio src={pendingMedia.previewUrl} controls className="w-full" />
                                </div>
                            )}
                            {pendingMedia.type === "document" && (
                                <div className="flex items-center gap-3 p-3 bg-muted rounded-lg border border-border">
                                    <FileText className="h-8 w-8 text-muted-foreground shrink-0" />
                                    <div className="min-w-0 flex-1">
                                        <p className="text-sm font-semibold truncate">{pendingMedia.file.name}</p>
                                        <p className="text-xs text-muted-foreground">
                                            {(pendingMedia.file.size / 1024 / 1024).toFixed(2)} MB
                                        </p>
                                    </div>
                                </div>
                            )}

                            {/* File Name & Size badge */}
                            <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                                <span className="truncate max-w-[250px] font-medium">{pendingMedia.file.name}</span>
                                <span className="font-mono text-[11px] shrink-0">
                                    {(pendingMedia.file.size / 1024 / 1024).toFixed(2)} MB
                                </span>
                            </div>

                            {/* Caption input */}
                            {pendingMedia.type !== "audio" && (
                                <div className="space-y-1.5">
                                    <Label className="text-xs">Keterangan / Caption (Opsional)</Label>
                                    <Input
                                        placeholder="Ketik keterangan media..."
                                        value={mediaCaption}
                                        onChange={(e) => setMediaCaption(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === "Enter" && !e.shiftKey) {
                                                e.preventDefault();
                                                confirmAndSendMedia();
                                            }
                                        }}
                                        autoFocus
                                    />
                                </div>
                            )}
                        </div>
                    )}

                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button variant="outline" size="sm" onClick={closeMediaConfirm} disabled={sendingMedia}>
                            {tCommon("cancel")}
                        </Button>
                        <Button size="sm" onClick={confirmAndSendMedia} disabled={sendingMedia} className="gap-1.5 shadow-none">
                            {sendingMedia ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                            {sendingMedia ? "Mengirim..." : "Kirim File"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}
