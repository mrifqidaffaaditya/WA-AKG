"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    CheckCheck,
    ChevronLeft,
    ExternalLink,
    Inbox,
    Loader2,
    Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { FilterChip, ListEmpty, ListPagination, SearchFilter } from "@/components/dashboard/search-filter";

interface Notification {
    id: string;
    title: string;
    message: string;
    type: string;
    read: boolean;
    href?: string;
    createdAt: string;
}

type ReadFilter = "all" | "unread" | "read";

const TYPE_LED: Record<string, string> = {
    INFO: "led",
    WARNING: "led led-warn",
    SUCCESS: "led led-live",
    SYSTEM: "led led-idle",
};

export default function InboxPage() {
    const t = useTranslations("notifications");
    const tCommon = useTranslations("common");
    const router = useRouter();

    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [filter, setFilter] = useState<ReadFilter>("all");
    const [typeFilter, setTypeFilter] = useState("all");
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState("createdAt:desc");
    const [page, setPage] = useState(1);
    const [meta, setMeta] = useState({ total: 0, totalPages: 1, unread: 0 });
    const requestRef = useRef(0);

    const sortOptions = useMemo(
        () => [
            { value: "createdAt:desc", label: tCommon("sortNewest") },
            { value: "createdAt:asc", label: tCommon("sortOldest") },
        ],
        [tCommon]
    );

    const typeLabel = (type: string) => {
        switch (type) {
            case "WARNING":
                return t("typeWarning");
            case "SUCCESS":
                return t("typeSuccess");
            case "SYSTEM":
                return t("typeSystem");
            case "INFO":
            default:
                return t("typeInfo");
        }
    };

    const fetchNotifications = useCallback(async () => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(false);
        try {
            const [sortField, sortOrder] = sort.split(":");
            const params = new URLSearchParams({
                page: String(page),
                limit: "25",
                q: search,
                sort: sortField,
                order: sortOrder || "desc",
            });
            if (filter === "unread") params.set("read", "unread");
            if (filter === "read") params.set("read", "read");
            if (typeFilter !== "all") params.set("type", typeFilter);

            const res = await fetch(`/api/notifications?${params.toString()}`);
            if (!res.ok) throw new Error("Failed to fetch notifications");
            const data = await res.json();
            if (requestId !== requestRef.current) return;
            setNotifications(data?.data || []);
            setMeta({
                total: data.meta?.total ?? 0,
                totalPages: data.meta?.totalPages ?? 1,
                unread: data.meta?.unread ?? 0,
            });
        } catch (err) {
            if (requestId !== requestRef.current) return;
            console.error("Failed to fetch notifications", err);
            setNotifications([]);
            setMeta({ total: 0, totalPages: 1, unread: 0 });
            setError(true);
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [filter, page, search, sort, typeFilter]);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    // Real-time socket for new notifications
    useEffect(() => {
        const socketIo = (window as any).__socket;
        if (!socketIo) return;
        const handler = (n: Notification) => {
            if (page !== 1) return;
            if (filter === "read") return;
            if (typeFilter !== "all" && n.type !== typeFilter) return;
            if (search.trim()) {
                const needle = search.trim().toLowerCase();
                if (
                    !n.title.toLowerCase().includes(needle) &&
                    !n.message.toLowerCase().includes(needle)
                ) {
                    return;
                }
            }
            setNotifications(prev => {
                if (prev.some(item => item.id === n.id)) return prev;
                return [n, ...prev];
            });
            setMeta(prev => ({
                ...prev,
                total: prev.total + 1,
                unread: prev.unread + (n.read ? 0 : 1),
            }));
        };
        socketIo.on("notification:new", handler);
        return () => socketIo.off("notification:new", handler);
    }, [filter, page, search, typeFilter]);

    const markAsRead = async (id?: string) => {
        try {
            const ids = id ? [id] : [];
            const res = await fetch("/api/notifications/read", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids })
            });
            if (res.ok) {
                if (id) {
                    const target = notifications.find(item => item.id === id);
                    setNotifications(prev => prev.map(item =>
                        item.id === id ? { ...item, read: true } : item
                    ));
                    setMeta(prev => ({
                        ...prev,
                        unread: Math.max(0, prev.unread - (target && !target.read ? 1 : 0)),
                    }));
                } else {
                    setNotifications(prev => prev.map(item => ({ ...item, read: true })));
                    setMeta(prev => ({ ...prev, unread: 0 }));
                }
                if (filter === "unread") fetchNotifications();
            }
        } catch (err) {
            console.error("Failed to mark read", err);
        }
    };

    const deleteNotification = async (id: string) => {
        try {
            const res = await fetch(`/api/notifications/delete?id=${id}`, { method: "DELETE" });
            if (res.ok) {
                toast.success(t("deleted"));
                const target = notifications.find(item => item.id === id);
                setNotifications(prev => prev.filter(item => item.id !== id));
                setMeta(prev => ({
                    ...prev,
                    total: Math.max(0, prev.total - 1),
                    unread: target && !target.read ? Math.max(0, prev.unread - 1) : prev.unread,
                }));
                if (notifications.length === 1 && page > 1) {
                    setPage(page - 1);
                } else {
                    fetchNotifications();
                }
            } else {
                toast.error(t("toastDeleteFailed"));
            }
        } catch (err) {
            toast.error(t("toastDeleteFailed"));
        }
    };

    const handleClick = (n: Notification) => {
        if (!n.read) void markAsRead(n.id);
        if (n.href) router.push(n.href);
    };

    const hasActiveFilters =
        search.trim() !== "" ||
        filter !== "all" ||
        typeFilter !== "all" ||
        sort !== "createdAt:desc";

    const isFiltered = search.trim() !== "" || typeFilter !== "all";
    const emptyTitle = isFiltered ? tCommon("noResults") : t("emptyTitle");
    const emptyDescription = filter === "unread"
        ? t("emptyUnread")
        : filter === "read"
            ? t("emptyRead")
            : isFiltered
                ? undefined
                : t("emptyAll");

    return (
        <div className="mx-auto max-w-3xl space-y-4">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">{t("inboxTitle")}</h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                        {loading
                            ? tCommon("loading")
                            : meta.unread > 0
                                ? t("unreadCountSummary", { count: meta.unread })
                                : t("allCaughtUp")}
                    </p>
                </div>
                <Button
                    variant="outline"
                    onClick={() => router.push("/dashboard")}
                    className="h-11 shrink-0 sm:h-9"
                >
                    <ChevronLeft className="h-4 w-4" aria-hidden />
                    {tCommon("back")}
                </Button>
            </div>

            <SearchFilter
                value={search}
                onSearch={(value) => {
                    setSearch(value);
                    setPage(1);
                }}
                placeholder={t("searchPlaceholder")}
                sortOptions={sortOptions}
                sortValue={sort}
                onSortChange={(value) => {
                    setSort(value);
                    setPage(1);
                }}
                onReset={() => {
                    setSearch("");
                    setFilter("all");
                    setTypeFilter("all");
                    setSort("createdAt:desc");
                    setPage(1);
                }}
                showReset={hasActiveFilters}
            >
                <FilterChip
                    active={filter === "all"}
                    onClick={() => {
                        setFilter("all");
                        setPage(1);
                    }}
                >
                    {t("filterAll")}
                </FilterChip>
                <FilterChip
                    active={filter === "unread"}
                    onClick={() => {
                        setFilter("unread");
                        setPage(1);
                    }}
                    count={meta.unread}
                >
                    {t("filterUnread")}
                </FilterChip>
                <FilterChip
                    active={filter === "read"}
                    onClick={() => {
                        setFilter("read");
                        setPage(1);
                    }}
                >
                    {t("filterRead")}
                </FilterChip>
                <div className="ml-auto">
                    <Select
                        value={typeFilter}
                        onValueChange={(value) => {
                            setTypeFilter(value);
                            setPage(1);
                        }}
                    >
                        <SelectTrigger
                            aria-label={t("filterType")}
                            className="w-[150px] data-[size=default]:h-11 sm:data-[size=default]:h-8"
                        >
                            <SelectValue placeholder={t("allTypes")} />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="all">{t("allTypes")}</SelectItem>
                            <SelectItem value="INFO">{t("typeInfo")}</SelectItem>
                            <SelectItem value="WARNING">{t("typeWarning")}</SelectItem>
                            <SelectItem value="SUCCESS">{t("typeSuccess")}</SelectItem>
                            <SelectItem value="SYSTEM">{t("typeSystem")}</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
            </SearchFilter>

            {meta.unread > 0 && !loading ? (
                <div className="flex justify-end">
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => markAsRead()}
                        className="h-11 sm:h-9"
                    >
                        <CheckCheck className="h-4 w-4" aria-hidden />
                        {t("markAllRead")}
                    </Button>
                </div>
            ) : null}

            {loading ? (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-10 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    {tCommon("loading")}
                </div>
            ) : error ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
                    <p className="text-sm text-muted-foreground">{tCommon("loadFailed")}</p>
                    <Button variant="outline" size="sm" onClick={fetchNotifications}>
                        {tCommon("retry")}
                    </Button>
                </div>
            ) : notifications.length === 0 ? (
                <ListEmpty
                    icon={<Inbox className="h-8 w-8" />}
                    title={emptyTitle}
                    description={emptyDescription}
                />
            ) : (
                <>
                    <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                        {notifications.map((n) => (
                            <div
                                key={n.id}
                                className={cn("flex items-start gap-2 px-3 py-3 sm:px-4", !n.read && "bg-muted/20")}
                            >
                                <button
                                    type="button"
                                    onClick={() => handleClick(n)}
                                    className="flex min-w-0 flex-1 items-start gap-3 text-left"
                                >
                                    <span
                                        className={cn("mt-1.5", TYPE_LED[n.type] || TYPE_LED.INFO)}
                                        aria-hidden
                                    />
                                    <span className="min-w-0 flex-1">
                                        <span
                                            className={cn(
                                                "block truncate text-sm",
                                                n.read ? "font-medium text-muted-foreground" : "font-semibold text-foreground"
                                            )}
                                        >
                                            {n.title}
                                        </span>
                                        <span className="mt-0.5 line-clamp-2 block break-words text-xs text-muted-foreground">
                                            {n.message}
                                        </span>
                                        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                                            <span>{typeLabel(n.type)}</span>
                                            {!n.read ? <span className="text-foreground">{t("filterUnread")}</span> : null}
                                            <span className="font-mono tnum">
                                                {formatDistanceToNow(new Date(n.createdAt), { addSuffix: true })}
                                            </span>
                                            {n.href ? (
                                                <span className="inline-flex items-center gap-1">
                                                    <ExternalLink className="h-3 w-3" aria-hidden />
                                                    {t("clickToView")}
                                                </span>
                                            ) : null}
                                        </span>
                                    </span>
                                </button>
                                <div className="flex shrink-0 items-center gap-0.5">
                                    {!n.read ? (
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-11 w-11 sm:h-9 sm:w-9"
                                            aria-label={t("markAsReadTitle")}
                                            onClick={() => markAsRead(n.id)}
                                        >
                                            <CheckCheck className="h-4 w-4" aria-hidden />
                                        </Button>
                                    ) : null}
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-11 w-11 text-muted-foreground hover:text-destructive sm:h-9 sm:w-9"
                                        aria-label={t("deleteTitle")}
                                        onClick={() => deleteNotification(n.id)}
                                    >
                                        <Trash2 className="h-4 w-4" aria-hidden />
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                    <ListPagination
                        page={page}
                        totalPages={meta.totalPages}
                        total={meta.total}
                        onPageChange={setPage}
                    />
                </>
            )}
        </div>
    );
}
