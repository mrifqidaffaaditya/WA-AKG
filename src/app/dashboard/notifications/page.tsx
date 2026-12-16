"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Bell, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { FilterChip, ListEmpty, ListPagination, SearchFilter } from "@/components/dashboard/search-filter";

interface AdminNotification {
    id: string;
    title: string;
    message: string;
    type: string;
    read: boolean;
    href?: string;
    createdAt: string;
    user?: {
        id: string;
        name: string | null;
        email: string;
    };
}

const TYPE_LED: Record<string, string> = {
    INFO: "led",
    WARNING: "led led-warn",
    SUCCESS: "led led-live",
    SYSTEM: "led led-idle",
};

const NOTIFICATION_TYPES = ["INFO", "WARNING", "SUCCESS", "SYSTEM"] as const;

export default function NotificationAdminPage() {
    const t = useTranslations("notifications");
    const tCommon = useTranslations("common");
    const format = useFormatter();

    const [title, setTitle] = useState("");
    const [message, setMessage] = useState("");
    const [type, setType] = useState("INFO");
    const [broadcast, setBroadcast] = useState(true);
    const [targetUserId, setTargetUserId] = useState("");
    const [href, setHref] = useState("");
    const [sending, setSending] = useState(false);

    // Sent history
    const [history, setHistory] = useState<AdminNotification[]>([]);
    const [historyLoading, setHistoryLoading] = useState(true);
    const [historyError, setHistoryError] = useState<"forbidden" | "failed" | null>(null);
    const [historySearch, setHistorySearch] = useState("");
    const [historyType, setHistoryType] = useState("all");
    const [historySort, setHistorySort] = useState("createdAt:desc");
    const [historyPage, setHistoryPage] = useState(1);
    const [historyMeta, setHistoryMeta] = useState({ total: 0, totalPages: 1 });
    const historyRequestRef = useRef(0);

    const historySortOptions = useMemo(
        () => [
            { value: "createdAt:desc", label: tCommon("sortNewest") },
            { value: "createdAt:asc", label: tCommon("sortOldest") },
        ],
        [tCommon]
    );

    const typeLabel = (value: string) => {
        switch (value) {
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

    const fetchHistory = useCallback(async () => {
        const requestId = ++historyRequestRef.current;
        setHistoryLoading(true);
        setHistoryError(null);
        try {
            const [sortField, sortOrder] = historySort.split(":");
            const params = new URLSearchParams({
                scope: "admin",
                page: String(historyPage),
                limit: "25",
                q: historySearch,
                sort: sortField,
                order: sortOrder || "desc",
            });
            if (historyType !== "all") params.set("type", historyType);

            const res = await fetch(`/api/notifications?${params.toString()}`);
            if (requestId !== historyRequestRef.current) return;
            if (res.status === 403) {
                setHistory([]);
                setHistoryMeta({ total: 0, totalPages: 1 });
                setHistoryError("forbidden");
                return;
            }
            if (!res.ok) throw new Error("Failed to fetch notification history");
            const data = await res.json();
            setHistory(data?.data || []);
            setHistoryMeta({
                total: data.meta?.total ?? 0,
                totalPages: data.meta?.totalPages ?? 1,
            });
        } catch (err) {
            if (requestId !== historyRequestRef.current) return;
            console.error("Failed to fetch notification history", err);
            setHistory([]);
            setHistoryMeta({ total: 0, totalPages: 1 });
            setHistoryError("failed");
        } finally {
            if (requestId === historyRequestRef.current) setHistoryLoading(false);
        }
    }, [historyPage, historySearch, historySort, historyType]);

    useEffect(() => {
        fetchHistory();
    }, [fetchHistory]);

    const handleSend = async () => {
        if (!title || !message) return toast.error(t("toastTitleMessageRequired"));
        if (!broadcast && !targetUserId) return toast.error(t("toastTargetRequired"));

        setSending(true);
        try {
            const res = await fetch("/api/notifications", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title,
                    message,
                    type,
                    broadcast,
                    targetUserId: broadcast ? undefined : targetUserId,
                    href
                })
            });

            if (res.ok) {
                const responseData = await res.json();
                const data = responseData?.data || {};
                toast.success(t("toastSentSuccess", { count: data.count || 1 }));
                setTitle("");
                setMessage("");
                setHref("");
                if (historyPage === 1) {
                    fetchHistory();
                } else {
                    setHistoryPage(1);
                }
            } else {
                toast.error(t("toastSendFailed"));
            }
        } catch (err) {
            toast.error(t("toastSendError"));
        } finally {
            setSending(false);
        }
    };

    const isHistoryFiltered = historySearch.trim() !== "" || historyType !== "all";
    const hasHistoryFilters = isHistoryFiltered || historySort !== "createdAt:desc";

    return (
        <div className="max-w-5xl space-y-6">
            <div>
                <h1 className="text-xl font-semibold tracking-tight">{t("adminTitle")}</h1>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,320px)]">
                <div className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border p-4">
                        <h2 className="text-base font-semibold">{t("composeTitle")}</h2>
                        <p className="mt-0.5 text-sm text-muted-foreground">{t("composeDescription")}</p>
                    </div>
                    <div className="space-y-4 p-4">
                        <div className="space-y-2">
                            <Label htmlFor="notification-title">{t("fieldTitle")}</Label>
                            <Input
                                id="notification-title"
                                value={title}
                                onChange={e => setTitle(e.target.value)}
                                placeholder={t("placeholderTitle")}
                                className="h-11 sm:h-9"
                            />
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="notification-message">{t("fieldMessage")}</Label>
                            <Textarea
                                id="notification-message"
                                value={message}
                                onChange={e => setMessage(e.target.value)}
                                placeholder={t("placeholderMessage")}
                            />
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="notification-type">{t("fieldType")}</Label>
                                <Select value={type} onValueChange={setType}>
                                    <SelectTrigger
                                        id="notification-type"
                                        className="w-full data-[size=default]:h-11 sm:data-[size=default]:h-9"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="INFO">{t("typeInfo")}</SelectItem>
                                        <SelectItem value="WARNING">{t("typeWarning")}</SelectItem>
                                        <SelectItem value="SUCCESS">{t("typeSuccess")}</SelectItem>
                                        <SelectItem value="SYSTEM">{t("typeSystem")}</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="notification-href">{t("fieldActionLink")}</Label>
                                <Input
                                    id="notification-href"
                                    value={href}
                                    onChange={e => setHref(e.target.value)}
                                    placeholder={t("placeholderActionLink")}
                                    className="h-11 sm:h-9"
                                />
                            </div>
                        </div>

                        <div className="flex items-center gap-2 py-1">
                            <Switch id="broadcast" checked={broadcast} onCheckedChange={setBroadcast} />
                            <Label htmlFor="broadcast">{t("broadcastAll")}</Label>
                        </div>

                        {!broadcast && (
                            <div className="space-y-2">
                                <Label htmlFor="notification-target">{t("targetUserId")}</Label>
                                <Input
                                    id="notification-target"
                                    value={targetUserId}
                                    onChange={e => setTargetUserId(e.target.value)}
                                    placeholder={t("placeholderTargetUserId")}
                                    className="h-11 sm:h-9"
                                />
                            </div>
                        )}

                        <div className="pt-2">
                            <Button onClick={handleSend} disabled={sending} className="h-11 w-full sm:h-9">
                                {sending ? (
                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                ) : (
                                    <Send className="h-4 w-4" aria-hidden />
                                )}
                                {t("sendButton")}
                            </Button>
                        </div>
                    </div>
                </div>

                <div className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border p-4">
                        <h2 className="text-base font-semibold">{t("previewTitle")}</h2>
                    </div>
                    <div className="p-4">
                        <div className="rounded-md border border-border bg-background p-3">
                            <div className="flex items-start gap-2.5">
                                <span className={cn("mt-1.5", TYPE_LED[type] || TYPE_LED.INFO)} aria-hidden />
                                <div className="min-w-0">
                                    <p className="break-words text-sm font-semibold">
                                        {title || t("previewDefaultTitle")}
                                    </p>
                                    <p className="mt-0.5 break-words text-xs text-muted-foreground">
                                        {message || t("previewDefaultMessage")}
                                    </p>
                                    <p className="mt-2 font-mono text-[11px] text-muted-foreground">{t("justNow")}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>

            <div className="space-y-3">
                <div>
                    <h2 className="text-base font-semibold">{t("historyTitle")}</h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">{t("historyDescription")}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{t("historyHint")}</p>
                </div>

                <SearchFilter
                    value={historySearch}
                    onSearch={(value) => {
                        setHistorySearch(value);
                        setHistoryPage(1);
                    }}
                    placeholder={t("searchPlaceholder")}
                    sortOptions={historySortOptions}
                    sortValue={historySort}
                    onSortChange={(value) => {
                        setHistorySort(value);
                        setHistoryPage(1);
                    }}
                    onReset={() => {
                        setHistorySearch("");
                        setHistoryType("all");
                        setHistorySort("createdAt:desc");
                        setHistoryPage(1);
                    }}
                    showReset={hasHistoryFilters}
                >
                    <FilterChip
                        active={historyType === "all"}
                        onClick={() => {
                            setHistoryType("all");
                            setHistoryPage(1);
                        }}
                    >
                        {t("allTypes")}
                    </FilterChip>
                    {NOTIFICATION_TYPES.map((value) => (
                        <FilterChip
                            key={value}
                            active={historyType === value}
                            onClick={() => {
                                setHistoryType(value);
                                setHistoryPage(1);
                            }}
                        >
                            {typeLabel(value)}
                        </FilterChip>
                    ))}
                </SearchFilter>

                {historyLoading ? (
                    <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {tCommon("loading")}
                    </div>
                ) : historyError ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
                        <p className="text-sm text-muted-foreground">
                            {historyError === "forbidden" ? t("historyForbidden") : tCommon("loadFailed")}
                        </p>
                        {historyError === "failed" ? (
                            <Button variant="outline" size="sm" onClick={fetchHistory}>
                                {tCommon("retry")}
                            </Button>
                        ) : null}
                    </div>
                ) : history.length === 0 ? (
                    <ListEmpty
                        icon={<Bell className="h-8 w-8" />}
                        title={isHistoryFiltered ? tCommon("noResults") : t("historyEmpty")}
                    />
                ) : (
                    <>
                        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                            {history.map((notification) => (
                                <div key={notification.id} className="flex items-start gap-3 px-4 py-3">
                                    <span
                                        className={cn("mt-1.5", TYPE_LED[notification.type] || TYPE_LED.INFO)}
                                        aria-hidden
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-0.5">
                                            <p className="min-w-0 break-words text-sm font-medium">
                                                {notification.title}
                                            </p>
                                            <span className="shrink-0 font-mono text-[11px] text-muted-foreground tnum">
                                                {format.dateTime(new Date(notification.createdAt), {
                                                    dateStyle: "short",
                                                    timeStyle: "short",
                                                })}
                                            </span>
                                        </div>
                                        <p className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">
                                            {notification.message}
                                        </p>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-muted-foreground">
                                            <span>
                                                {t("colRecipient")}:{" "}
                                                <span className="font-mono">{notification.user?.email || "-"}</span>
                                            </span>
                                            <span>{typeLabel(notification.type)}</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                        <ListPagination
                            page={historyPage}
                            totalPages={historyMeta.totalPages}
                            total={historyMeta.total}
                            onPageChange={setHistoryPage}
                        />
                    </>
                )}
            </div>
        </div>
    );
}
