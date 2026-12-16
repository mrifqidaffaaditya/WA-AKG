"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Virtuoso } from "react-virtuoso";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MessageSquarePlus, Search, MessageCircle, X, Tag, CornerUpLeft, Info, Check, RotateCcw } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useSocket } from "./socket-context";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import type { ChatListFilter } from "@/modules/whatsapp/chat.service";

interface ChatContact {
    jid: string;
    name: string | null;
    notify: string | null;
    profilePic: string | null;
    lastMessage?: {
        content: string | null;
        timestamp: string;
        type: string;
    };
}

interface LabelData {
    id: string;
    name: string;
    colorHex: string;
}

interface ChatListProps {
    sessionId: string;
    onSelectChat: (jid: string, name?: string) => void;
    selectedJid?: string;
}

const PAGE_SIZE = parseInt(process.env.NEXT_PUBLIC_CHAT_PAGE_SIZE || "50", 10);
const SEARCH_DEBOUNCE_MS = 250;

const FILTER_STORAGE_KEY = "chat-list-filter";
const FILTER_OPTIONS: { value: ChatListFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "private", label: "Chats" },
    { value: "groups", label: "Groups" },
];

function readStoredFilter(): ChatListFilter {
    try {
        const stored = localStorage.getItem(FILTER_STORAGE_KEY);
        if (FILTER_OPTIONS.some(o => o.value === stored)) return stored as ChatListFilter;
    } catch { /* storage unavailable */ }
    return "all";
}

// Client-side mirror of the SQL filter in ChatService.getChatsList (used for realtime updates)
function matchesFilter(jid: string, filter: ChatListFilter): boolean {
    if (jid.endsWith("@broadcast")) return false;
    const isGroup = jid.endsWith("@g.us");
    if (filter === "groups") return isGroup;
    if (filter === "private") return !isGroup && !jid.endsWith("@newsletter");
    return true;
}

function getDisplayName(chat: ChatContact): string {
    return chat.name || chat.notify || chat.jid.split('@')[0];
}

function isSoundStickerContent(content: string | null | undefined): boolean {
    if (!content || content[0] !== "{") return false;
    try {
        return JSON.parse(content)?.soundSticker === true;
    } catch {
        return false;
    }
}

function getMessagePreview(chat: ChatContact, noMessagesLabel: string): string {
    if (!chat.lastMessage?.content && chat.lastMessage?.type !== "STICKER") return noMessagesLabel;
    const content = chat.lastMessage.content || "";
    if (chat.lastMessage.type !== "TEXT") {
        if (chat.lastMessage.type === "STICKER" && isSoundStickerContent(content)) return "Sound sticker";
        return `[${chat.lastMessage.type.charAt(0) + chat.lastMessage.type.slice(1).toLowerCase()}]`;
    }
    return content.length > 40 ? content.slice(0, 40) + "…" : content;
}

function getTimeLabel(timestamp: string): string {
    const date = new Date(timestamp);
    const now = new Date();
    const diffDays = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 0) return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    if (diffDays === 1) return "Yesterday";
    if (diffDays < 7) return date.toLocaleDateString([], { weekday: 'short' });
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// ─── Label Assignment Popover ──────
function LabelAssignPopover({ sessionId, jid, children }: { sessionId: string; jid: string; children: React.ReactNode }) {
    const [labels, setLabels] = useState<LabelData[]>([]);
    const [assigned, setAssigned] = useState<Set<string>>(new Set());
    const [loading, setLoading] = useState(false);
    const openRef = useRef(false);

    const fetchLabels = useCallback(async () => {
        setLoading(true);
        try {
            const [labelRes, assignedRes] = await Promise.all([
                fetch(`/api/labels/${sessionId}`),
                fetch(`/api/labels/${sessionId}/chats?jid=${encodeURIComponent(jid)}`)
            ]);
            const labelData = await labelRes.json();
            const assignedData = await assignedRes.json();

            if (labelRes.ok) setLabels(labelData.data?.labels || []);
            if (assignedRes.ok) {
                setAssigned(new Set((assignedData.data || []).map((cl: any) => cl.labelId)));
            }
        } catch (e) {
            console.error("Failed to fetch labels", e);
        } finally {
            setLoading(false);
        }
    }, [sessionId, jid]);

    useEffect(() => {
        if (openRef.current) fetchLabels();
    }, [fetchLabels]);

    const toggleLabel = async (labelId: string) => {
        const isAssigned = assigned.has(labelId);
        try {
            const res = await fetch(`/api/labels/${sessionId}/chat/${encodeURIComponent(jid)}/labels`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ labelIds: [labelId], action: isAssigned ? "remove" : "add" })
            });
            if (res.ok) {
                setAssigned(prev => {
                    const next = new Set(prev);
                    isAssigned ? next.delete(labelId) : next.add(labelId);
                    return next;
                });
                toast.success(isAssigned ? "Label removed" : "Label assigned");
            }
        } catch (e) {
            toast.error("Failed to update label");
        }
    };

    return (
        <Popover onOpenChange={(open) => { openRef.current = open; if (open) fetchLabels(); }}>
            <PopoverTrigger asChild>{children}</PopoverTrigger>
            <PopoverContent className="w-56 p-1.5 rounded-xl" side="bottom" align="end" collisionPadding={8}>
                <div className="text-xs font-medium text-muted-foreground px-2 py-1.5">Assign labels</div>
                {loading ? (
                    <div className="flex items-center justify-center py-4"><Skeleton className="h-4 w-24" /></div>
                ) : labels.length === 0 ? (
                    <p className="text-xs text-muted-foreground px-2 py-2">No labels. Create one in Labels page.</p>
                ) : (
                    <div className="flex flex-col gap-0.5 max-h-48 overflow-y-auto styled-scrollbar">
                        {labels.map(label => (
                            <button key={label.id} onClick={() => toggleLabel(label.id)}
                                className="flex items-center gap-2 px-2 py-2 rounded-md text-sm hover:bg-muted transition-colors cursor-pointer text-left">
                                <span className={cn(
                                    "h-4 w-4 rounded-sm border flex items-center justify-center shrink-0 transition-colors",
                                    assigned.has(label.id) ? "border-primary bg-primary/10" : "border-border"
                                )}>
                                    {assigned.has(label.id) && <Check className="h-3 w-3 text-primary" />}
                                </span>
                                <span className="h-2 w-2 rounded-sm shrink-0" style={{ backgroundColor: label.colorHex }} />
                                <span className="truncate text-xs font-medium">{label.name}</span>
                            </button>
                        ))}
                    </div>
                )}
            </PopoverContent>
        </Popover>
    );
}

// ─── Context Menu ──────────────────
interface CtxMenuState { x: number; y: number; jid: string; name: string; }
function ChatContextMenu({ state, onClose, onSelect }: { state: CtxMenuState; onClose: () => void; onSelect: (jid: string, name?: string) => void }) {
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
        document.addEventListener("mousedown", h);
        return () => document.removeEventListener("mousedown", h);
    }, [onClose]);

    const items = [
        { label: "Open chat", icon: MessageCircle, action: () => { onSelect(state.jid, state.name); onClose(); } },
        { label: "Copy JID", icon: Info, action: () => { navigator.clipboard.writeText(state.jid).then(() => toast.success("JID copied!")); onClose(); } },
    ];

    const style: React.CSSProperties = { position: "fixed", top: state.y, left: state.x, zIndex: 9999 };
    if (state.x > window.innerWidth - 180) style.left = state.x - 180;
    if (state.y > window.innerHeight - 120) style.top = state.y - 120;

    return (
        <div ref={ref} style={style} className="w-44 rounded-xl bg-popover border border-border py-1 shadow-lg animate-in fade-in duration-150">
            {items.map((item, i) => (
                <button key={i} onClick={item.action} className="w-full flex items-center gap-2.5 px-3 py-2 text-sm transition-colors cursor-pointer text-foreground hover:bg-muted">
                    <item.icon className="h-3.5 w-3.5 shrink-0" />
                    {item.label}
                </button>
            ))}
        </div>
    );
}

// ─── Chat Row ──────────────────────
function ChatRow({
    chat, isSelected, onSelect, sessionId, labelDots, noMessagesLabel
}: {
    chat: ChatContact; isSelected: boolean; onSelect: (jid: string, name?: string) => void; sessionId: string;
    labelDots: { colorHex: string }[];
    noMessagesLabel: string;
}) {
    const displayName = getDisplayName(chat);
    const [ctxMenu, setCtxMenu] = useState<CtxMenuState | null>(null);

    return (
        <>
            {ctxMenu && (
                <ChatContextMenu state={ctxMenu} onClose={() => setCtxMenu(null)} onSelect={onSelect} />
            )}
            <div
                role="button"
                tabIndex={0}
                aria-current={isSelected ? "true" : undefined}
                aria-label={displayName}
                className={cn(
                    "relative w-full flex items-center gap-3 px-3 py-2.5 transition-colors duration-150 border-b border-border group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                    isSelected ? "bg-secondary" : "hover:bg-muted/60 active:bg-muted"
                )}
                onClick={() => onSelect(chat.jid, displayName)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(chat.jid, displayName); } }}
                onContextMenu={(e) => { e.preventDefault(); setCtxMenu({ x: e.clientX, y: e.clientY, jid: chat.jid, name: displayName }); }}
            >
                <Avatar className="h-10 w-10 flex-shrink-0 border border-border">
                    <AvatarImage src={chat.profilePic || ""} />
                    <AvatarFallback className="text-xs font-medium bg-secondary text-muted-foreground">
                        {displayName.slice(0, 2).toUpperCase()}
                    </AvatarFallback>
                </Avatar>

                <div className="flex-1 min-w-0 overflow-hidden">
                    <div className="flex justify-between items-baseline gap-2 overflow-hidden">
                        <h4 className={cn("text-sm truncate flex items-center gap-1.5", isSelected ? "font-semibold text-foreground" : "font-medium text-foreground")}>
                            {isSelected && <span aria-hidden className="led led-live" />}
                            {displayName}
                            {labelDots.length > 0 && (
                                <span className="flex items-center gap-[2px] shrink-0">
                                    {labelDots.map((d, i) => (
                                        <span key={i} className="h-2 w-2 rounded-sm inline-block" style={{ backgroundColor: d.colorHex }} />
                                    ))}
                                </span>
                            )}
                        </h4>
                        {chat.lastMessage && (
                            <span className="text-[11px] font-mono tnum text-muted-foreground flex-shrink-0">{getTimeLabel(chat.lastMessage.timestamp)}</span>
                        )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">{getMessagePreview(chat, noMessagesLabel)}</p>
                </div>

                <LabelAssignPopover sessionId={sessionId} jid={chat.jid}>
                    <Button variant="ghost" size="icon" aria-label="Assign labels"
                        className="h-11 w-11 sm:h-9 sm:w-9 rounded-md shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                        onClick={(e) => e.stopPropagation()}>
                        <Tag className="h-4 w-4" />
                    </Button>
                </LabelAssignPopover>
            </div>
        </>
    );
}

function SkeletonRow() {
    return (
        <div className="flex items-center gap-3 px-3 py-3 border-b border-border">
            <Skeleton className="h-10 w-10 rounded-full flex-shrink-0" />
            <div className="flex-1 space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-40" />
            </div>
        </div>
    );
}

// ─── Main ──────────────────────────
export function ChatList({ sessionId, onSelectChat, selectedJid }: ChatListProps) {
    const t = useTranslations("chat");
    const tCommon = useTranslations("common");
    const [chats, setChats] = useState<ChatContact[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchInput, setSearchInput] = useState("");
    const [searchQuery, setSearchQuery] = useState("");
    const [isNewChatOpen, setIsNewChatOpen] = useState(false);
    const [newChatNumber, setNewChatNumber] = useState("");
    const [hasMore, setHasMore] = useState(true);
    const [filter, setFilter] = useState<ChatListFilter>("all");
    const [filterReady, setFilterReady] = useState(false);

    const filterOptions: { value: ChatListFilter; label: string }[] = useMemo(() => [
        { value: "all", label: t("filterAll") },
        { value: "private", label: t("filterChats") },
        { value: "groups", label: t("filterGroups") },
    ], [t]);
    // Label dots per JID: {colorHex}[]
    const [chatLabelMap, setChatLabelMap] = useState<Map<string, {colorHex: string}[]>>(new Map());

    const { socket, joinSession } = useSocket();
    const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const fetchingRef = useRef(false);
    const pendingReloadRef = useRef(false);
    const pageRef = useRef(1);
    // Incremented on every list reset so responses from a previous filter/search are discarded
    const requestIdRef = useRef(0);

    // Load persisted filter after mount (localStorage is unavailable during SSR)
    useEffect(() => {
        setFilter(readStoredFilter());
        setFilterReady(true);
    }, []);

    const handleFilterChange = (value: ChatListFilter) => {
        if (value === filter) return;
        setFilter(value);
        try { localStorage.setItem(FILTER_STORAGE_KEY, value); } catch { /* storage unavailable */ }
    };

    const fetchChats = useCallback(async (page = 1, append = false) => {
        if (fetchingRef.current) {
            if (!append) pendingReloadRef.current = true;
            return;
        }
        fetchingRef.current = true;
        const requestId = requestIdRef.current;
        try {
            if (!append) setLoading(true);
            const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
            if (searchQuery.trim()) params.set("q", searchQuery.trim());
            if (filter !== "all") params.set("filter", filter);
            const res = await fetch(`/api/chats/${encodeURIComponent(sessionId)}?${params.toString()}`);
            if (!res.ok) throw new Error(`Failed to load chats (${res.status})`);
            const json = await res.json();
            const rawChats: any = json.data || [];
            if (requestId !== requestIdRef.current) return;

            const processChats = (newChatsList: ChatContact[], existingChatsList: ChatContact[] = []) => {
                const merged = new Map(existingChatsList.map(c => [c.jid, c]));
                (newChatsList || []).forEach((c: any) => {
                    const existing = merged.get(c.jid);
                    if (!existing || (c.lastMessage?.timestamp && (!existing.lastMessage?.timestamp || new Date(c.lastMessage.timestamp) > new Date(existing.lastMessage.timestamp)))) {
                        merged.set(c.jid, c);
                    }
                });
                return Array.from(merged.values());
            };

            if (append) {
                setChats(prev => processChats(rawChats, prev));
            } else {
                setChats(processChats(rawChats));
            }
            pageRef.current = page;
            setHasMore(Boolean(json.pagination?.hasMore));
        } catch (error) {
            console.error("Failed to load chats", error);
        } finally {
            if (requestId === requestIdRef.current) {
                setLoading(false);
                fetchingRef.current = false;
                if (pendingReloadRef.current) {
                    pendingReloadRef.current = false;
                    fetchChats();
                }
            }
        }
    }, [sessionId, searchQuery, filter]);

    useEffect(() => {
        if (!filterReady) return;
        requestIdRef.current++;
        fetchingRef.current = false;
        pageRef.current = 1;
        setChats([]);
        setHasMore(true);
        fetchChats(1);
    }, [fetchChats, filterReady]);

    useEffect(() => {
        if (!socket) return;
        const onConnect = () => {
            joinSession(sessionId);
            fetchChats(1);
        };
        if (socket.connected) joinSession(sessionId);
        socket.on("connect", onConnect);
        const handler = async (incoming: any[]) => {
            const newMessages = incoming.filter(msg => msg.remoteJid && matchesFilter(msg.remoteJid, filter));
            if (newMessages.length === 0) return;
            let needsReload = false;
            setChats(prev => {
                const updated = [...prev];
                newMessages.forEach(msg => {
                    const jid = msg.remoteJid;
                    const idx = updated.findIndex(c => c.jid === jid);
                    if (idx !== -1) {
                        updated[idx] = { ...updated[idx], lastMessage: { content: msg.content, timestamp: msg.timestamp, type: msg.type } };
                    } else { needsReload = true; }
                });
                updated.sort((a, b) => {
                    const tA = a.lastMessage?.timestamp ? new Date(a.lastMessage.timestamp).getTime() : 0;
                    const tB = b.lastMessage?.timestamp ? new Date(b.lastMessage.timestamp).getTime() : 0;
                    return tB - tA;
                });
                return updated;
            });
            if (needsReload) fetchChats(1);
        };
        const historyHandler = () => fetchChats(1);
        const onVisibility = () => {
            if (document.visibilityState === "visible") {
                joinSession(sessionId);
                fetchChats(1);
            }
        };
        socket.on("message.update", handler);
        socket.on("history.synced", historyHandler);
        document.addEventListener("visibilitychange", onVisibility);
        window.addEventListener("focus", onVisibility);
        return () => {
            socket.off("connect", onConnect);
            socket.off("message.update", handler);
            socket.off("history.synced", historyHandler);
            document.removeEventListener("visibilitychange", onVisibility);
            window.removeEventListener("focus", onVisibility);
        };
    }, [sessionId, socket, joinSession, fetchChats, filter]);

    // Fetch label assignments for all chats
    useEffect(() => {
        if (!sessionId) return;
        (async () => {
            try {
                // Batch fetch all chat-label assignments in 1 call
                const res = await fetch(`/api/labels/${sessionId}/chats`);
                if (!res.ok) return;
                const data = await res.json();
                const map = new Map<string, { colorHex: string }[]>();
                for (const cl of (data.data || [])) {
                    const jid = cl.chatJid;
                    if (!map.has(jid)) map.set(jid, []);
                    map.get(jid)!.push({ colorHex: cl.colorHex });
                }
                setChatLabelMap(map);
            } catch (e) {
                console.error("Failed to load label assignments", e);
            }
        })();
    }, [sessionId]);

    const handleSearchChange = (val: string) => {
        setSearchInput(val);
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        searchTimerRef.current = setTimeout(() => {
            setSearchQuery(val);
        }, SEARCH_DEBOUNCE_MS);
    };

    const handleReset = () => {
        if (searchTimerRef.current) clearTimeout(searchTimerRef.current);
        setSearchInput("");
        setSearchQuery("");
        setFilter("all");
        try { localStorage.setItem(FILTER_STORAGE_KEY, "all"); } catch { /* storage unavailable */ }
    };

    const handleEndReached = useCallback(() => {
        if (hasMore && !loading) {
            fetchChats(pageRef.current + 1, true);
        }
    }, [hasMore, loading, fetchChats]);

    const itemContent = useCallback(
        (_: number, chat: ChatContact) => <ChatRow key={chat.jid} chat={chat} isSelected={selectedJid === chat.jid} onSelect={onSelectChat} sessionId={sessionId} labelDots={chatLabelMap.get(chat.jid) || []} noMessagesLabel={t("noMessages")} />,
        [selectedJid, onSelectChat, sessionId, chatLabelMap, t]
    );

    const handleStartNewChat = () => {
        if (!newChatNumber) return;
        let clean = newChatNumber.replace(/\D/g, '');
        if (clean.startsWith('0')) clean = '62' + clean.substring(1);
        onSelectChat(`${clean}@s.whatsapp.net`);
        setIsNewChatOpen(false);
        setNewChatNumber("");
    };

    const isFiltered = filter !== "all" || searchQuery.trim().length > 0;
    const emptyLabel = searchQuery.trim()
        ? t("emptySearch")
        : filter === "groups" ? t("emptyGroups") : t("emptyChats");

    return (
        <div className="flex flex-col h-full overflow-hidden bg-background">
            {/* Header */}
            <div className="shrink-0 px-3 pt-3 pb-2.5 space-y-2 border-b border-border">
                <div className="flex justify-between items-center">
                    <h3 className="font-semibold text-sm text-foreground flex items-baseline gap-1.5">
                        {t("title")}
                        {chats.length > 0 && <span className="text-xs font-normal font-mono tnum text-muted-foreground">{chats.length}</span>}
                    </h3>
                    <Button variant="ghost" size="icon" aria-label={isNewChatOpen ? tCommon("clear") : t("newChat")}
                        className="h-11 w-11 sm:h-9 sm:w-9 rounded-md text-muted-foreground hover:text-foreground"
                        onClick={() => setIsNewChatOpen(!isNewChatOpen)}>
                        {isNewChatOpen ? <X className="h-4 w-4" /> : <MessageSquarePlus className="h-4 w-4" />}
                    </Button>
                </div>

                <div className="relative">
                    <Search aria-hidden className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                    <Input placeholder={t("searchPlaceholder")} value={searchInput}
                        aria-label={t("searchPlaceholder")}
                        onChange={(e) => handleSearchChange(e.target.value)}
                        className="h-11 sm:h-9 pl-9 pr-9 text-base sm:text-sm bg-background border border-input rounded-md" />
                    {searchInput && (
                        <button type="button" aria-label={tCommon("clear")}
                            onClick={() => handleSearchChange("")}
                            className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors">
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>

                <div className="flex items-center gap-1.5">
                    <div role="tablist" aria-label="Filter chats" className="flex gap-1.5 overflow-x-auto no-scrollbar flex-1 min-w-0">
                        {filterOptions.map(option => (
                            <button key={option.value} type="button" role="tab"
                                aria-selected={filter === option.value}
                                onClick={() => handleFilterChange(option.value)}
                                className={cn(
                                    "inline-flex items-center gap-1.5 shrink-0 h-11 sm:h-9 px-3 rounded-sm border text-xs font-medium transition-colors cursor-pointer",
                                    filter === option.value
                                        ? "border-primary/40 bg-secondary text-foreground"
                                        : "border-border text-muted-foreground hover:text-foreground hover:bg-muted"
                                )}>
                                {filter === option.value && <span aria-hidden className="led led-live" />}
                                {option.label}
                            </button>
                        ))}
                    </div>
                    {isFiltered && (
                        <button type="button" onClick={handleReset}
                            aria-label={tCommon("clear")}
                            className="inline-flex items-center gap-1.5 shrink-0 h-11 sm:h-9 px-2.5 rounded-sm border border-border text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer">
                            <RotateCcw className="h-3.5 w-3.5" />
                            {tCommon("clear")}
                        </button>
                    )}
                </div>

                {isNewChatOpen && (
                    <div className="p-2.5 bg-muted rounded-md space-y-2 border border-border">
                        <Label className="text-xs text-muted-foreground font-medium">{t("phoneNumber")}</Label>
                        <div className="flex gap-1.5">
                            <Input placeholder="628123456789" inputMode="tel" value={newChatNumber}
                                onChange={(e) => setNewChatNumber(e.target.value)}
                                onKeyDown={(e) => e.key === "Enter" && handleStartNewChat()}
                                className="h-11 sm:h-9 text-sm bg-background rounded-md" />
                            <Button size="sm" className="h-11 sm:h-9 px-3 rounded-md shadow-none" onClick={handleStartNewChat}>{t("go")}</Button>
                        </div>
                    </div>
                )}
            </div>

            {/* Chat list */}
            <div className="flex-1 min-h-0">
                {loading && chats.length === 0 ? (
                    <div>
                        {[1, 2, 3, 4, 5].map(i => <SkeletonRow key={i} />)}
                    </div>
                ) : chats.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-16 px-4 text-center gap-3">
                        <div className="h-10 w-10 rounded-md border border-border bg-card flex items-center justify-center">
                            <MessageCircle className="h-5 w-5 text-muted-foreground" />
                        </div>
                        <p className="text-sm text-muted-foreground">{emptyLabel}</p>
                        {isFiltered && (
                            <button type="button" onClick={handleReset}
                                className="inline-flex items-center gap-1.5 h-11 sm:h-9 px-3 rounded-sm border border-border text-xs font-medium text-foreground hover:bg-muted transition-colors cursor-pointer">
                                <RotateCcw className="h-3.5 w-3.5" />
                                {tCommon("clear")}
                            </button>
                        )}
                    </div>
                ) : (
                    <Virtuoso style={{ height: "100%" }} data={chats}
                        computeItemKey={(_: number, chat: ChatContact) => chat.jid} itemContent={itemContent}
                        endReached={handleEndReached} increaseViewportBy={200}
                        components={{ Footer: () => hasMore && !loading ? (
                            <div className="py-4 text-center">
                                <span className="text-xs font-mono tnum text-muted-foreground">{t("scrollForMore")}</span>
                            </div>
                        ) : null }} />
                )}
            </div>
        </div>
    );
}
