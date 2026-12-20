"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
    History,
    Loader2,
    ChevronDown,
    Copy,
    RefreshCw,
    ArrowLeft,
    FileJson,
    Search,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface WebhookLog {
    id: string;
    webhookId: string;
    event: string;
    status: string;
    requestUrl: string;
    requestHeaders?: any;
    requestBody?: any;
    responseStatusCode?: number;
    responseBody?: string;
    responseTimeMs?: number;
    errorMessage?: string;
    createdAt: string;
}

interface Props {
    webhookId: string;
    webhookName: string;
    targetSessionId: string;
    open: boolean;
    onClose: () => void;
}

type StatusFilter = "all" | "SUCCESS" | "FAILED";

const PAGE_SIZE = 50;

function formatTime(ts: string, tz: string) {
    if (!ts) return "";
    const d = new Date(ts);
    if (isNaN(d.getTime())) return ts || "";
    try {
        return d.toLocaleString("id-ID", { timeZone: tz });
    } catch {
        return d.toLocaleString("id-ID");
    }
}

function formatTimeOnly(ts: string, tz: string) {
    if (!ts) return "";
    const d = new Date(ts);
    if (isNaN(d.getTime())) return "";
    try {
        return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: tz });
    } catch {
        return d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    }
}

function formatJson(obj: any): string {
    try {
        return JSON.stringify(obj, null, 2);
    } catch {
        return String(obj);
    }
}

export default function WebhookLogDialog({ webhookId, webhookName, targetSessionId, open, onClose }: Props) {
    const t = useTranslations("webhooks.logs");
    const tCommon = useTranslations("common");
    const [logs, setLogs] = useState<WebhookLog[]>([]);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [meta, setMeta] = useState({ total: 0, offset: PAGE_SIZE });
    const [selectedLogId, setSelectedLogId] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<"payload" | "response" | "headers">("payload");
    const [showMobileDetails, setShowMobileDetails] = useState(false);
    const [timezone, setTimezone] = useState<string>("Asia/Jakarta");

    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState("");

    // Debounce the search box 250ms before hitting the API.
    useEffect(() => {
        const id = setTimeout(() => setQuery(searchInput.trim()), 250);
        return () => clearTimeout(id);
    }, [searchInput]);

    const buildQuery = useCallback((limit: number, offset: number) => {
        const params = new URLSearchParams({ limit: String(limit), offset: String(offset) });
        if (statusFilter !== "all") params.set("status", statusFilter);
        if (query) params.set("q", query);
        return params.toString();
    }, [statusFilter, query]);

    // Reset selection, filters and fetch timezone when dialog changes state
    useEffect(() => {
        if (open) {
            setSelectedLogId(null);
            setShowMobileDetails(false);
            setActiveTab("payload");
            setStatusFilter("all");
            setSearchInput("");
            setQuery("");

            const fetchTimezone = async () => {
                try {
                    const res = await fetch("/api/settings/system");
                    if (res.ok) {
                        const data = await res.json();
                        if (data?.status && data?.data?.timezone) {
                            setTimezone(data.data.timezone);
                        }
                    }
                } catch (e) {
                    console.error("Failed to fetch system timezone", e);
                }
            };
            fetchTimezone();
        }
    }, [open]);

    const fetchLogs = useCallback(async () => {
        setLoading(true);
        setLogs([]);
        try {
            const res = await fetch(`/api/webhooks/${targetSessionId}/${webhookId}/logs?${buildQuery(PAGE_SIZE, 0)}`);
            if (res.ok) {
                const data = await res.json();
                const fetched = data?.data || [];
                setLogs(fetched);
                setMeta({ total: data.total || 0, offset: fetched.length });
                setSelectedLogId(prev => {
                    if (prev && fetched.some((l: WebhookLog) => l.id === prev)) {
                        return prev;
                    }
                    return fetched[0]?.id || null;
                });
            }
        } catch (e) {
            console.error("Failed to fetch logs", e);
        } finally {
            setLoading(false);
        }
    }, [webhookId, targetSessionId, buildQuery]);

    const loadMore = async () => {
        setLoadingMore(true);
        try {
            const res = await fetch(`/api/webhooks/${targetSessionId}/${webhookId}/logs?${buildQuery(PAGE_SIZE, meta.offset)}`);
            if (res.ok) {
                const data = await res.json();
                const newEntries = data?.data || [];
                setLogs(prev => [...prev, ...newEntries]);
                setMeta(prev => ({ total: data.total || prev.total, offset: prev.offset + newEntries.length }));
            }
        } catch (e) {
            console.error("Failed to load more", e);
        } finally {
            setLoadingMore(false);
        }
    };

    // Use a ref to store the latest log ID to prevent stale closures in polling interval
    const latestLogIdRef = useRef<string | null>(null);
    useEffect(() => {
        latestLogIdRef.current = logs[0]?.id || null;
    }, [logs]);

    // Realtime polling: header of the list only, respecting the active filters.
    useEffect(() => {
        if (!open) return;
        fetchLogs();

        const interval = setInterval(async () => {
            try {
                const res = await fetch(`/api/webhooks/${targetSessionId}/${webhookId}/logs?${buildQuery(1, 0)}`);
                if (res.ok) {
                    const data = await res.json();
                    const latest = data?.data?.[0];
                    if (latest && latest.id !== latestLogIdRef.current) {
                        const silentRes = await fetch(`/api/webhooks/${targetSessionId}/${webhookId}/logs?${buildQuery(PAGE_SIZE, 0)}`);
                        if (silentRes.ok) {
                            const silentData = await silentRes.json();
                            const fetched = silentData?.data || [];
                            setLogs(fetched);
                            setMeta({ total: silentData.total || 0, offset: fetched.length });
                            setSelectedLogId(prev => {
                                if (prev && fetched.some((l: WebhookLog) => l.id === prev)) {
                                    return prev;
                                }
                                return fetched[0]?.id || null;
                            });
                        }
                    }
                }
            } catch { /* silent */ }
        }, 5000);
        return () => clearInterval(interval);
    }, [open, webhookId, targetSessionId, fetchLogs, buildQuery]);

    const copyToClipboard = (text: string, message: string) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        toast.success(message);
    };

    const shown = logs.length;
    const total = meta.total;
    const hasMore = shown < total;
    const hasFilters = statusFilter !== "all" || query.length > 0;

    const selectedLog = logs.find(l => l.id === selectedLogId) || null;

    const resetFilters = () => {
        setStatusFilter("all");
        setSearchInput("");
        setQuery("");
    };

    const statusFilters: { key: StatusFilter; label: string }[] = [
        { key: "all", label: t("filterAll") },
        { key: "SUCCESS", label: t("filterSuccess") },
        { key: "FAILED", label: t("filterFailed") },
    ];

    const tabs: { key: "payload" | "response" | "headers"; label: string }[] = [
        { key: "payload", label: t("tabPayload") },
        { key: "response", label: t("tabResponse") },
        { key: "headers", label: t("tabHeaders") },
    ];

    return (
        <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
            <DialogContent className="max-w-5xl sm:max-w-5xl w-[96vw] h-[85vh] max-h-[85vh] flex flex-col p-0 overflow-hidden gap-0 rounded-xl border border-border bg-card shadow-lg">
                <DialogHeader className="p-3 sm:p-4 border-b border-border shrink-0 pr-12 text-left">
                    <DialogTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
                        <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        <span className="truncate">{t("dialogTitle")}</span>
                    </DialogTitle>
                    <DialogDescription className="text-xs text-muted-foreground truncate">
                        {t("dialogDesc", { name: webhookName })}
                    </DialogDescription>
                </DialogHeader>

                <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden">
                    <div className={cn(
                        "w-full md:w-[300px] lg:w-[340px] border-r border-border flex flex-col min-h-0 shrink-0",
                        showMobileDetails ? "hidden md:flex" : "flex"
                    )}>
                        {/* Left Column: filters + log list */}
                            {/* Filters */}
                            <div className="p-2.5 space-y-2 border-b border-border shrink-0">
                                <div className="relative">
                                    <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                    <Input
                                        value={searchInput}
                                        onChange={(e) => setSearchInput(e.target.value)}
                                        placeholder={t("searchPlaceholder")}
                                        aria-label={t("searchPlaceholder")}
                                        className="h-11 sm:h-8 pl-8 text-sm"
                                    />
                                </div>
                                <div className="flex items-center gap-1.5">
                                    {statusFilters.map((f) => {
                                        const active = statusFilter === f.key;
                                        return (
                                            <button
                                                key={f.key}
                                                type="button"
                                                onClick={() => setStatusFilter(f.key)}
                                                aria-pressed={active}
                                                className={cn(
                                                    "h-11 sm:h-7 px-2.5 text-xs rounded-sm border transition-colors duration-150",
                                                    active
                                                        ? "bg-secondary text-foreground border-border font-medium"
                                                        : "bg-card text-muted-foreground border-border hover:text-foreground"
                                                )}
                                            >
                                                {f.label}
                                            </button>
                                        );
                                    })}
                                    <div className="ml-auto flex items-center gap-1.5">
                                        {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" />}
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-11 w-11 sm:h-8 sm:w-8 text-muted-foreground"
                                            onClick={fetchLogs}
                                            aria-label={t("refreshTitle")}
                                            title={t("refreshTitle")}
                                        >
                                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    </div>
                                </div>
                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                    <span className="font-mono tnum">{t("count", { count: total })}</span>
                                    <span className="flex items-center gap-1.5">
                                        <span className="led led-live" aria-hidden="true" />
                                        {t("live")}
                                    </span>
                                </div>
                            </div>

                            {/* Scroll Container */}
                            <div className="flex-1 overflow-y-auto min-h-0 styled-scrollbar">
                                {loading && logs.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
                                        <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                                        <p className="text-xs">{t("loading")}</p>
                                    </div>
                                ) : logs.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center">
                                        <History className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                        <div className="space-y-1 max-w-[260px]">
                                            <p className="text-sm font-medium text-foreground">
                                                {hasFilters ? t("noMatches") : t("empty")}
                                            </p>
                                            {!hasFilters && (
                                                <p className="text-xs text-muted-foreground">{t("emptyDesc")}</p>
                                            )}
                                        </div>
                                        {hasFilters && (
                                            <Button variant="outline" size="sm" className="shadow-none rounded-md h-11 sm:h-9" onClick={resetFilters}>
                                                {t("resetFilters")}
                                            </Button>
                                        )}
                                    </div>
                                ) : (
                                <>
                                {logs.map((log) => {
                                    const isSelected = log.id === selectedLogId;
                                    const isSuccess = log.status === "SUCCESS";
                                    const isStatusError = log.responseStatusCode != null && log.responseStatusCode >= 400;

                                    return (
                                        <button
                                            key={log.id}
                                            type="button"
                                            onClick={() => {
                                                setSelectedLogId(log.id);
                                                setShowMobileDetails(true);
                                            }}
                                            aria-current={isSelected}
                                            className={cn(
                                                "w-full text-left px-3 py-2.5 border-b border-border flex flex-col gap-1.5 transition-colors duration-150",
                                                isSelected ? "bg-secondary" : "hover:bg-muted/60"
                                            )}
                                        >
                                            <div className="flex items-center justify-between gap-2 w-full">
                                                <span className="font-mono text-xs text-foreground truncate">{log.event}</span>
                                                <span className="text-xs text-muted-foreground font-mono tnum shrink-0">
                                                    {formatTimeOnly(log.createdAt, timezone)}
                                                </span>
                                            </div>

                                            <div className="flex items-center gap-2 w-full text-xs">
                                                <span className="flex items-center gap-1.5 shrink-0">
                                                    <span className={cn("led", isSuccess ? "led-live" : "led-error")} aria-hidden="true" />
                                                    <span className={isSuccess ? "text-foreground" : "text-destructive"}>
                                                        {isSuccess ? t("filterSuccess") : t("filterFailed")}
                                                    </span>
                                                </span>

                                                {log.responseStatusCode != null && (
                                                    <span className={cn(
                                                        "font-mono tnum",
                                                        isStatusError ? "text-destructive" : "text-muted-foreground"
                                                    )}>
                                                        {log.responseStatusCode}
                                                    </span>
                                                )}

                                                {log.responseTimeMs != null && (
                                                    <span className="text-muted-foreground font-mono tnum ml-auto shrink-0">
                                                        {log.responseTimeMs}ms
                                                    </span>
                                                )}
                                            </div>

                                            <div className="text-xs font-mono text-muted-foreground truncate w-full">
                                                {log.requestUrl}
                                            </div>
                                        </button>
                                    );
                                })}

                                {hasMore ? (
                                    <div className="p-3">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="w-full text-xs shadow-none rounded-md h-11 sm:h-9"
                                            onClick={loadMore}
                                            disabled={loadingMore}
                                        >
                                            {loadingMore ? (
                                                <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <ChevronDown className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                            )}
                                            {t("loadMore", { count: total - shown })}
                                        </Button>
                                    </div>
                                ) : shown > 0 ? (
                                    <div className="p-3 text-xs text-center text-muted-foreground font-mono tnum">
                                        {t("allLoaded", { count: total })}
                                    </div>
                                ) : null}
                                </>
                                )}
                            </div>
                        </div>

                        {/* Right Column: Log Details */}
                        <div className={cn(
                            "flex-1 flex flex-col min-h-0 bg-card",
                            !showMobileDetails ? "hidden md:flex" : "flex"
                        )}>
                            {selectedLog ? (
                                <div className="flex-1 flex flex-col min-h-0">
                                    {/* Details Subheader */}
                                    <div className="p-3 sm:p-4 border-b border-border flex flex-col gap-2.5 shrink-0">
                                        <div className="flex items-center justify-between gap-2 flex-wrap">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="md:hidden -ml-2 h-11 px-2 text-xs"
                                                onClick={() => setShowMobileDetails(false)}
                                            >
                                                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                                {tCommon("back")}
                                            </Button>

                                            <span className="font-mono text-xs text-foreground truncate max-w-full">
                                                {selectedLog.event}
                                            </span>

                                            <div className="flex flex-wrap items-center gap-2 text-xs ml-auto">
                                                <span className="flex items-center gap-1.5">
                                                    <span
                                                        className={cn("led", selectedLog.status === "SUCCESS" ? "led-live" : "led-error")}
                                                        aria-hidden="true"
                                                    />
                                                    <span className={selectedLog.status === "SUCCESS" ? "text-foreground" : "text-destructive"}>
                                                        {selectedLog.status}
                                                    </span>
                                                </span>

                                                {selectedLog.responseStatusCode != null && (
                                                    <span className={cn(
                                                        "font-mono tnum",
                                                        selectedLog.responseStatusCode >= 400 ? "text-destructive" : "text-muted-foreground"
                                                    )}>
                                                        {selectedLog.responseStatusCode}
                                                    </span>
                                                )}

                                                {selectedLog.responseTimeMs != null && (
                                                    <span className="text-muted-foreground font-mono tnum">
                                                        {selectedLog.responseTimeMs}ms
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        {/* URL bar */}
                                        <div className="flex items-start gap-2 bg-muted border border-border px-2.5 py-2 rounded-md w-full">
                                            <span className="text-xs font-mono text-muted-foreground shrink-0">POST</span>
                                            <div className="text-xs font-mono text-foreground break-all select-all flex-1 max-h-[60px] overflow-y-auto styled-scrollbar">
                                                {selectedLog.requestUrl}
                                            </div>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-11 w-11 sm:h-7 sm:w-7 text-muted-foreground shrink-0 -my-1"
                                                onClick={() => copyToClipboard(selectedLog.requestUrl, t("urlCopied"))}
                                                aria-label={tCommon("copy")}
                                            >
                                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                            </Button>
                                        </div>

                                        {/* Timestamp + ID */}
                                        <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tnum">
                                            <span>
                                                {t("attempted")} <span className="text-foreground">{formatTime(selectedLog.createdAt, timezone)}</span>
                                            </span>
                                            <span className="truncate">
                                                {t("id")} <span className="text-foreground select-all">{selectedLog.id}</span>
                                            </span>
                                        </div>
                                    </div>

                                    {/* Error Message */}
                                    {selectedLog.errorMessage && (
                                        <div className="mx-3 sm:mx-4 mt-3 p-3 border border-destructive/40 bg-destructive/5 rounded-md text-xs">
                                            <p className="font-medium text-destructive">{t("deliveryFailure")}</p>
                                            <p className="font-mono break-all text-foreground mt-1 leading-relaxed">{selectedLog.errorMessage}</p>
                                        </div>
                                    )}

                                    {/* Payload / Response / Headers */}
                                    <div className="flex-1 flex flex-col min-h-0">
                                        <div className="flex border-b border-border shrink-0 px-3 sm:px-4 py-2 items-center justify-between gap-2">
                                            <div role="tablist" className="flex items-center gap-1">
                                                {tabs.map((tab) => {
                                                    const active = activeTab === tab.key;
                                                    return (
                                                        <button
                                                            key={tab.key}
                                                            type="button"
                                                            role="tab"
                                                            aria-selected={active}
                                                            onClick={() => setActiveTab(tab.key)}
                                                            className={cn(
                                                                "h-11 sm:h-8 px-3 text-xs rounded-md border transition-colors duration-150",
                                                                active
                                                                    ? "bg-secondary text-foreground border-border font-medium"
                                                                    : "bg-card text-muted-foreground border-transparent hover:text-foreground"
                                                            )}
                                                        >
                                                            {tab.label}
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="flex-1 min-h-0 bg-muted flex flex-col">
                                            <div className="text-xs text-muted-foreground py-1.5 px-3 sm:px-4 border-b border-border flex items-center justify-between gap-2 shrink-0">
                                                <span className="font-mono truncate">
                                                    {activeTab === "payload" ? "payload.json" : activeTab === "response" ? "response.txt" : "headers.json"}
                                                </span>
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-11 sm:h-7 px-2 text-xs rounded-md shadow-none bg-card font-mono"
                                                    onClick={() => {
                                                        const textToCopy = activeTab === "payload"
                                                            ? formatJson(selectedLog.requestBody)
                                                            : activeTab === "response"
                                                                ? selectedLog.responseBody || ""
                                                                : formatJson(selectedLog.requestHeaders);
                                                        const msg = activeTab === "payload"
                                                            ? t("copiedPayload")
                                                            : activeTab === "response"
                                                                ? t("copiedResponse")
                                                                : t("copiedHeaders");
                                                        copyToClipboard(textToCopy, msg);
                                                    }}
                                                >
                                                    <Copy className="h-3.5 w-3.5 mr-1" aria-hidden="true" />
                                                    {tCommon("copy")}
                                                </Button>
                                            </div>

                                            <div className="flex-1 overflow-auto p-3 sm:p-4 select-text styled-scrollbar">
                                                <pre className="font-mono text-xs text-foreground leading-relaxed select-text whitespace-pre-wrap break-all">
                                                    {activeTab === "payload" && (selectedLog.requestBody ? formatJson(selectedLog.requestBody) : "{}")}
                                                    {activeTab === "response" && (selectedLog.responseBody || t("noResponse"))}
                                                    {activeTab === "headers" && (selectedLog.requestHeaders ? formatJson(selectedLog.requestHeaders) : "{}")}
                                                </pre>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ) : (
                                <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground p-6 text-center gap-3">
                                    <FileJson className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                    <div className="max-w-[280px] space-y-1">
                                        <p className="text-sm font-medium text-foreground">{t("noLogSelected")}</p>
                                        <p className="text-xs text-muted-foreground">{t("noLogSelectedDesc")}</p>
                                    </div>
                                </div>
                            )}
                        </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
