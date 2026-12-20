"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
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
    ImageIcon,
    Video,
    Music,
    FileText,
    Trash2,
    Search,
    Download,
    Eye,
    CheckSquare,
    Square,
    X,
    RefreshCw,
    ChevronDown,
    ChevronRight,
    User as UserIcon,
    Smartphone,
    Contact,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface MediaFile {
    name: string;
    size: number;
    type: "image" | "video" | "audio" | "document";
    ext: string;
    sessionId: string;
    sessionName: string;
    ownerName: string;
    ownerId: string;
    from: string;
    fromName: string | null;
    fromMe: boolean;
    createdAt: string;
    modifiedAt: string;
    url: string;
}

interface MediaStats {
    totalCount: number;
    totalSize: number;
    image: number;
    video: number;
    audio: number;
    document: number;
}

const PAGE_SIZE = 50;

function formatFileSize(bytes: number): string {
    if (bytes === 0) return "0 B";
    const k = 1024;
    const sizes = ["B", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
}

function TypeIcon({ type, className }: { type: MediaFile["type"]; className?: string }) {
    if (type === "image") return <ImageIcon className={className} aria-hidden="true" />;
    if (type === "video") return <Video className={className} aria-hidden="true" />;
    if (type === "audio") return <Music className={className} aria-hidden="true" />;
    return <FileText className={className} aria-hidden="true" />;
}

function getSenderDisplay(file: MediaFile, meSentText: string): string {
    if (file.fromMe) return meSentText;
    if (file.fromName) return file.fromName;
    if (file.from && file.from !== "Unknown") return file.from.split("@")[0];
    return "Unknown";
}

// --- Grouped types ---
interface SenderGroup {
    senderKey: string;
    senderDisplay: string;
    files: MediaFile[];
    totalSize: number;
}

interface SessionGroup {
    sessionId: string;
    sessionName: string;
    totalSize: number;
    senders: SenderGroup[];
}

interface UserGroup {
    ownerId: string;
    ownerName: string;
    totalSize: number;
    sessions: SessionGroup[];
}

export default function MediaPage() {
    const t = useTranslations("media");
    const tCommon = useTranslations("common");
    const locale = useLocale();

    const [files, setFiles] = useState<MediaFile[]>([]);
    const [stats, setStats] = useState<MediaStats>({ totalCount: 0, totalSize: 0, image: 0, video: 0, audio: 0, document: 0 });
    const [totalCount, setTotalCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [page, setPage] = useState(1);

    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState("");
    const [filterType, setFilterType] = useState<string>("all");
    const [sort, setSort] = useState("newest");

    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [deleting, setDeleting] = useState(false);
    const [previewFile, setPreviewFile] = useState<MediaFile | null>(null);
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
    const requestIdRef = useRef(0);

    // Debounce the search box 250ms before hitting the API.
    useEffect(() => {
        const id = setTimeout(() => {
            setQuery(searchInput.trim());
            setPage(1);
        }, 250);
        return () => clearTimeout(id);
    }, [searchInput]);

    const fetchMedia = useCallback(async () => {
        const requestId = ++requestIdRef.current;
        setLoading(true);
        setLoadError(false);
        try {
            const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE), sort });
            if (query) params.set("q", query);
            if (filterType !== "all") params.set("type", filterType);
            const res = await fetch(`/api/media?${params.toString()}`);
            if (!res.ok) throw new Error("Failed to fetch");
            const responseData = await res.json();
            if (requestId !== requestIdRef.current) return;
            const mediaData = responseData?.data || {};
            setFiles(mediaData.files || []);
            setTotalCount(mediaData.totalCount || 0);
            if (mediaData.stats) setStats(mediaData.stats);
        } catch (error) {
            if (requestId !== requestIdRef.current) return;
            console.error("Failed to load media:", error);
            setLoadError(true);
            toast.error(t("toastLoadFailed"));
        } finally {
            if (requestId === requestIdRef.current) setLoading(false);
        }
    }, [page, query, filterType, sort, t]);

    useEffect(() => {
        fetchMedia();
    }, [fetchMedia]);

    // Build 3-level grouping: User > Session > Sender (current page only).
    const grouped = useMemo((): UserGroup[] => {
        const usersMap: Record<string, UserGroup> = {};

        for (const file of files) {
            if (!usersMap[file.ownerId]) {
                usersMap[file.ownerId] = {
                    ownerId: file.ownerId,
                    ownerName: file.ownerName,
                    totalSize: 0,
                    sessions: [],
                };
            }
            const userGroup = usersMap[file.ownerId];
            userGroup.totalSize += file.size;

            let sessionGroup = userGroup.sessions.find(s => s.sessionId === file.sessionId);
            if (!sessionGroup) {
                sessionGroup = {
                    sessionId: file.sessionId,
                    sessionName: file.sessionName,
                    totalSize: 0,
                    senders: [],
                };
                userGroup.sessions.push(sessionGroup);
            }
            sessionGroup.totalSize += file.size;

            const senderKey = file.fromMe ? "_me_" : file.from;
            let senderGroup = sessionGroup.senders.find(s => s.senderKey === senderKey);
            if (!senderGroup) {
                senderGroup = {
                    senderKey,
                    senderDisplay: getSenderDisplay(file, t("meSent")),
                    files: [],
                    totalSize: 0,
                };
                sessionGroup.senders.push(senderGroup);
            }
            senderGroup.files.push(file);
            senderGroup.totalSize += file.size;
        }

        const result = Object.values(usersMap).sort((a, b) => b.totalSize - a.totalSize);
        result.forEach(u => {
            u.sessions.sort((a, b) => b.totalSize - a.totalSize);
            u.sessions.forEach(s => s.senders.sort((a, b) => b.totalSize - a.totalSize));
        });
        return result;
    }, [files, t]);

    useEffect(() => {
        const allKeys = new Set<string>();
        grouped.forEach(userGroup => {
            allKeys.add(`user:${userGroup.ownerId}`);
            userGroup.sessions.forEach(sessionGroup => {
                allKeys.add(`session:${userGroup.ownerId}:${sessionGroup.sessionId}`);
                sessionGroup.senders.forEach(sender => {
                    allKeys.add(`sender:${userGroup.ownerId}:${sessionGroup.sessionId}:${sender.senderKey}`);
                });
            });
        });
        setCollapsed(allKeys);
    }, [grouped]);

    // Close the image preview on Escape.
    useEffect(() => {
        if (!previewFile) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setPreviewFile(null);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [previewFile]);

    const toggleCollapse = (key: string) => {
        setCollapsed(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key); else next.add(key);
            return next;
        });
    };

    const toggleSelect = (name: string) => {
        setSelected(prev => {
            const next = new Set(prev);
            if (next.has(name)) next.delete(name); else next.add(name);
            return next;
        });
    };

    const selectAllInGroup = (groupFiles: MediaFile[]) => {
        setSelected(prev => {
            const next = new Set(prev);
            const allSelected = groupFiles.every(f => next.has(f.name));
            groupFiles.forEach(f => allSelected ? next.delete(f.name) : next.add(f.name));
            return next;
        });
    };

    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

    const handleDelete = async () => {
        if (selected.size === 0) return;
        setShowDeleteConfirm(false);
        setDeleting(true);
        try {
            const res = await fetch("/api/media", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ filenames: Array.from(selected) }),
            });
            if (!res.ok) throw new Error("Failed to delete");
            const responseData = await res.json();
            const data = responseData?.data;
            toast.success(t("toastDeleted", { count: data?.deleted || 0 }));
            if (data?.failed > 0) toast.warning(t("toastDeleteFailedPartial", { count: data.failed }));
            setSelected(new Set());
            fetchMedia();
        } catch { toast.error(t("toastDeleteFailed")); }
        finally { setDeleting(false); }
    };

    const hasFilters = filterType !== "all" || query.length > 0;
    const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

    // If a delete emptied the current page, fall back to the last available page.
    useEffect(() => {
        if (!loading && page > totalPages) setPage(totalPages);
    }, [loading, page, totalPages]);
    const from = totalCount === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const to = Math.min(page * PAGE_SIZE, totalCount);

    const resetFilters = () => {
        setFilterType("all");
        setSearchInput("");
        setQuery("");
        setPage(1);
    };

    const ChevronIcon = ({ id }: { id: string }) =>
        collapsed.has(id)
            ? <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
            : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />;

    const typeFilters = [
        { key: "all", label: tCommon("all") },
        { key: "image", label: t("images") },
        { key: "video", label: t("videos") },
        { key: "audio", label: t("audio") },
        { key: "document", label: t("documents") },
    ];

    const sortOptions = [
        { value: "newest", label: t("sortNewest") },
        { value: "oldest", label: t("sortOldest") },
        { value: "largest", label: t("sortLargest") },
        { value: "smallest", label: t("sortSmallest") },
        { value: "name", label: t("sortName") },
    ];

    return (
        <div className="space-y-4 max-w-6xl mx-auto">
            {/* Header */}
            <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                    <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
                </div>
                <Button
                    variant="outline"
                    size="sm"
                    className="shadow-none rounded-md h-11 sm:h-9 px-3 shrink-0"
                    onClick={fetchMedia}
                    disabled={loading}
                    aria-label={tCommon("refresh")}
                >
                    <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} aria-hidden="true" />
                    <span className="hidden sm:inline">{tCommon("refresh")}</span>
                </Button>
            </div>

            {/* Stats: whole library, not just the visible page */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("totalStorage")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{formatFileSize(stats.totalSize)}</p>
                </div>
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("totalFiles")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{stats.totalCount}</p>
                </div>
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("images")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{stats.image}</p>
                </div>
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("other")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{stats.video + stats.audio + stats.document}</p>
                </div>
            </div>

            {/* Toolbar */}
            <div className="space-y-2.5">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <Input
                        placeholder={t("searchPlaceholder")}
                        aria-label={t("searchPlaceholder")}
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        className="h-11 sm:h-9 pl-9 text-sm"
                    />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {typeFilters.map((item) => {
                        const active = filterType === item.key;
                        return (
                            <button
                                key={item.key}
                                type="button"
                                onClick={() => { setFilterType(item.key); setPage(1); }}
                                aria-pressed={active}
                                className={cn(
                                    "h-11 sm:h-8 px-3 text-xs rounded-sm border transition-colors duration-150",
                                    active
                                        ? "bg-secondary text-foreground border-border font-medium"
                                        : "bg-card text-muted-foreground border-border hover:text-foreground"
                                )}
                            >
                                {active && <span className="led led-live mr-1.5 align-middle" aria-hidden="true" />}
                                {item.label}
                            </button>
                        );
                    })}
                    <div className="ml-auto flex items-center gap-2">
                        <select
                            aria-label={t("sortLabel")}
                            value={sort}
                            onChange={(e) => { setSort(e.target.value); setPage(1); }}
                            className="h-11 sm:h-8 rounded-md border border-input bg-card px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            {sortOptions.map((opt) => (
                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                            ))}
                        </select>
                        {hasFilters && (
                            <Button
                                variant="ghost"
                                size="sm"
                                className="h-11 sm:h-8 px-2 text-xs text-muted-foreground"
                                onClick={resetFilters}
                            >
                                {t("resetFilters")}
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Selection Bar */}
            {selected.size > 0 && (
                <div className="flex flex-wrap items-center gap-2 p-2.5 border border-border rounded-lg bg-card">
                    <span className="text-sm font-medium flex-1 min-w-0 truncate">{t("selectedCount", { count: selected.size })}</span>
                    <Button
                        variant="destructive"
                        size="sm"
                        className="shadow-none gap-1.5 h-11 sm:h-8 rounded-md"
                        onClick={() => setShowDeleteConfirm(true)}
                        disabled={deleting}
                    >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                        {deleting ? tCommon("deleting") : tCommon("delete")}
                    </Button>
                    <Button
                        variant="ghost"
                        size="sm"
                        className="h-11 sm:h-8 rounded-md"
                        onClick={() => setSelected(new Set())}
                    >
                        <X className="h-4 w-4 mr-1" aria-hidden="true" />
                        {tCommon("clear")}
                    </Button>
                </div>
            )}

            {/* Content */}
            {loading && files.length === 0 ? (
                <div className="space-y-3">
                    <Skeleton className="h-10 w-full rounded-lg" />
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2">
                        {Array.from({ length: 10 }).map((_, j) => <Skeleton key={j} className="h-40 rounded-lg" />)}
                    </div>
                </div>
            ) : loadError && files.length === 0 ? (
                <div className="border border-border rounded-lg bg-card py-16 px-4 flex flex-col items-center text-center gap-3">
                    <p className="text-sm text-muted-foreground">{t("toastLoadFailed")}</p>
                    <Button variant="outline" size="sm" className="shadow-none rounded-md h-11 sm:h-9" onClick={fetchMedia}>
                        <RefreshCw className="h-4 w-4" aria-hidden="true" />
                        {tCommon("refresh")}
                    </Button>
                </div>
            ) : files.length === 0 ? (
                <div className="border border-border rounded-lg bg-card py-16 px-4 flex flex-col items-center text-center gap-3">
                    <FileText className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground">
                        {hasFilters ? t("emptyFiltered") : t("empty")}
                    </p>
                    {hasFilters && (
                        <Button variant="outline" size="sm" className="shadow-none rounded-md h-11 sm:h-9" onClick={resetFilters}>
                            {t("resetFilters")}
                        </Button>
                    )}
                </div>
            ) : (
                <div className="space-y-6">
                    {grouped.map((userGroup) => {
                        const userId = `user:${userGroup.ownerId}`;
                        const isUserCollapsed = collapsed.has(userId);
                        const userFileCount = userGroup.sessions.reduce((sum, s) => sum + s.senders.reduce((ss, sn) => ss + sn.files.length, 0), 0);

                        return (
                            <div key={userGroup.ownerId} className="space-y-3">
                                {/* User Level Header */}
                                <div className="flex items-center justify-between gap-3 pb-2 border-b border-border">
                                    <button
                                        type="button"
                                        className="flex items-center gap-2 min-w-0 text-left hover:opacity-80 transition-opacity"
                                        onClick={() => toggleCollapse(userId)}
                                        aria-expanded={!isUserCollapsed}
                                    >
                                        <ChevronIcon id={userId} />
                                        <UserIcon className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                                        <span className="text-sm font-semibold text-foreground truncate">{userGroup.ownerName}</span>
                                    </button>
                                    <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 tnum">
                                        <span className="hidden sm:inline">{t("sessionCount", { count: userGroup.sessions.length })}</span>
                                        <span className="hidden sm:inline text-border">/</span>
                                        <span>{t("mediaCount", { count: userFileCount })}</span>
                                        <span className="text-border">/</span>
                                        <span className="font-mono text-foreground">{formatFileSize(userGroup.totalSize)}</span>
                                    </div>
                                </div>

                                {!isUserCollapsed && (
                                    <div className="space-y-3 sm:pl-4">
                                        {userGroup.sessions.map((sessionGroup) => {
                                            const sessionKey = `session:${userGroup.ownerId}:${sessionGroup.sessionId}`;
                                            const isSessionCollapsed = collapsed.has(sessionKey);
                                            const sessionFileCount = sessionGroup.senders.reduce((sum, s) => sum + s.files.length, 0);

                                            return (
                                                <div key={sessionGroup.sessionId} className="border border-border rounded-lg bg-card overflow-hidden">
                                                    {/* Session Level Header */}
                                                    <div className="px-3 py-2.5 flex items-center justify-between gap-3 border-b border-border">
                                                        <button
                                                            type="button"
                                                            className="flex items-center gap-2 min-w-0 flex-1 text-left hover:opacity-80 transition-opacity"
                                                            onClick={() => toggleCollapse(sessionKey)}
                                                            aria-expanded={!isSessionCollapsed}
                                                        >
                                                            <ChevronIcon id={sessionKey} />
                                                            <Smartphone className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                                                            <span className="min-w-0">
                                                                <span className="block text-sm font-medium text-foreground truncate">{sessionGroup.sessionName}</span>
                                                                <span className="block text-xs font-mono text-muted-foreground truncate">{sessionGroup.sessionId}</span>
                                                            </span>
                                                        </button>
                                                        <div className="flex items-center gap-2 text-xs text-muted-foreground shrink-0 tnum">
                                                            <span className="hidden sm:inline">{t("mediaCount", { count: sessionFileCount })}</span>
                                                            <span className="font-mono text-foreground">{formatFileSize(sessionGroup.totalSize)}</span>
                                                        </div>
                                                    </div>

                                                    {/* Senders List */}
                                                    {!isSessionCollapsed && (
                                                        <div className="divide-y divide-border">
                                                            {sessionGroup.senders.map((sender) => {
                                                                const senderKey = `sender:${userGroup.ownerId}:${sessionGroup.sessionId}:${sender.senderKey}`;
                                                                const isSenderCollapsed = collapsed.has(senderKey);
                                                                const allSelected = sender.files.length > 0 && sender.files.every(f => selected.has(f.name));

                                                                return (
                                                                    <div key={sender.senderKey}>
                                                                        {/* Sender Level Header */}
                                                                        <div className="flex items-center gap-2 px-3 py-2">
                                                                            <button
                                                                                type="button"
                                                                                className="flex items-center gap-2 flex-1 min-w-0 text-left py-1"
                                                                                onClick={() => toggleCollapse(senderKey)}
                                                                                aria-expanded={!isSenderCollapsed}
                                                                            >
                                                                                <ChevronIcon id={senderKey} />
                                                                                <Contact className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                                                                                <span className="text-sm text-foreground truncate">{sender.senderDisplay}</span>
                                                                                <span className="text-xs font-mono tnum text-muted-foreground shrink-0">
                                                                                    {sender.files.length} / {formatFileSize(sender.totalSize)}
                                                                                </span>
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => selectAllInGroup(sender.files)}
                                                                                className="h-11 w-11 sm:h-8 sm:w-8 flex items-center justify-center shrink-0 text-muted-foreground hover:text-foreground transition-colors"
                                                                                aria-label={allSelected ? t("deselectAll") : t("selectAll")}
                                                                            >
                                                                                {allSelected
                                                                                    ? <CheckSquare className="h-4 w-4 text-primary" aria-hidden="true" />
                                                                                    : <Square className="h-4 w-4" aria-hidden="true" />}
                                                                            </button>
                                                                        </div>

                                                                        {/* Files Grid */}
                                                                        {!isSenderCollapsed && (
                                                                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 px-3 pb-3">
                                                                                {sender.files.map((file) => {
                                                                                    const isSelected = selected.has(file.name);
                                                                                    return (
                                                                                        <div
                                                                                            key={file.name}
                                                                                            className={cn(
                                                                                                "border rounded-lg overflow-hidden bg-background transition-colors duration-150",
                                                                                                isSelected ? "border-primary" : "border-border"
                                                                                            )}
                                                                                        >
                                                                                            <button
                                                                                                type="button"
                                                                                                onClick={() => toggleSelect(file.name)}
                                                                                                aria-pressed={isSelected}
                                                                                                aria-label={file.name}
                                                                                                className="relative block w-full h-24 bg-muted flex items-center justify-center"
                                                                                            >
                                                                                                {file.type === "image" ? (
                                                                                                    <img src={file.url} alt={file.name} className="h-full w-full object-cover" loading="lazy" />
                                                                                                ) : (
                                                                                                    <span className="flex flex-col items-center gap-1">
                                                                                                        <TypeIcon type={file.type} className="h-5 w-5 text-muted-foreground" />
                                                                                                        <span className="text-xs font-mono text-muted-foreground">{file.ext}</span>
                                                                                                    </span>
                                                                                                )}
                                                                                                <span className="absolute top-1.5 left-1.5">
                                                                                                    {isSelected
                                                                                                        ? <CheckSquare className="h-4 w-4 text-primary bg-background rounded-sm" aria-hidden="true" />
                                                                                                        : <Square className="h-4 w-4 text-foreground/70 bg-background/80 rounded-sm" aria-hidden="true" />}
                                                                                                </span>
                                                                                            </button>
                                                                                            <div className="p-2 space-y-1">
                                                                                                <p className="text-xs text-foreground truncate" title={file.name}>{file.name}</p>
                                                                                                <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                                                                                                    <span className="font-mono tnum">{formatFileSize(file.size)}</span>
                                                                                                    <span className="font-mono tnum">{new Date(file.createdAt).toLocaleDateString(locale, { month: "short", day: "numeric" })}</span>
                                                                                                </div>
                                                                                                <div className="flex items-center gap-1 pt-0.5">
                                                                                                    {file.type === "image" && (
                                                                                                        <button
                                                                                                            type="button"
                                                                                                            onClick={() => setPreviewFile(file)}
                                                                                                            aria-label={`${tCommon("view")}: ${file.name}`}
                                                                                                            className="h-11 w-11 sm:h-8 sm:w-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                                                                                        >
                                                                                                            <Eye className="h-4 w-4" aria-hidden="true" />
                                                                                                        </button>
                                                                                                    )}
                                                                                                    <a
                                                                                                        href={file.url}
                                                                                                        download={file.name}
                                                                                                        aria-label={`${tCommon("download")}: ${file.name}`}
                                                                                                        className="h-11 w-11 sm:h-8 sm:w-8 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                                                                                                    >
                                                                                                        <Download className="h-4 w-4" aria-hidden="true" />
                                                                                                    </a>
                                                                                                </div>
                                                                                            </div>
                                                                                        </div>
                                                                                    );
                                                                                })}
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Pagination */}
            {!loadError && totalCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                    <p className="text-xs text-muted-foreground font-mono tnum">
                        {t("showing", { from, to, total: totalCount })}
                    </p>
                    {totalPages > 1 && (
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="shadow-none rounded-md h-11 sm:h-9"
                                disabled={page <= 1 || loading}
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                            >
                                {tCommon("previous")}
                            </Button>
                            <span className="text-xs font-mono tnum text-muted-foreground">{page}/{totalPages}</span>
                            <Button
                                variant="outline"
                                size="sm"
                                className="shadow-none rounded-md h-11 sm:h-9"
                                disabled={page >= totalPages || loading}
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                            >
                                {tCommon("next")}
                            </Button>
                        </div>
                    )}
                </div>
            )}

            {/* Preview */}
            <Dialog open={!!previewFile} onOpenChange={(o) => !o && setPreviewFile(null)}>
                <DialogContent className="max-w-4xl w-[calc(100%-1.5rem)] p-0 gap-0 overflow-hidden rounded-xl border-border bg-card shadow-lg">
                    <DialogDescription className="sr-only">{previewFile?.name}</DialogDescription>
                    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-border pr-12">
                        <DialogTitle className="text-sm font-medium truncate">{previewFile?.name}</DialogTitle>
                        <span className="text-xs font-mono tnum text-muted-foreground shrink-0">
                            {previewFile ? formatFileSize(previewFile.size) : ""}
                        </span>
                    </div>
                    {previewFile && (
                        <div className="bg-muted flex items-center justify-center p-3">
                            <img src={previewFile.url} alt={previewFile.name} className="max-h-[70vh] w-auto rounded-md object-contain" />
                        </div>
                    )}
                </DialogContent>
            </Dialog>

            {/* Delete Confirmation Dialog */}
            <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("deleteConfirmDescription")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="shadow-none rounded-md h-11 sm:h-9">{tCommon("cancel")}</AlertDialogCancel>
                        <AlertDialogAction onClick={handleDelete} className="shadow-none rounded-md h-11 sm:h-9 bg-destructive text-destructive-foreground hover:bg-destructive/90">
                            {tCommon("delete")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
