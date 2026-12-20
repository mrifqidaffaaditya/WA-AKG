'use client';

import { useState, useEffect, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useRouter } from 'next/navigation';
import { toast } from "sonner";
import {
    ArrowDown,
    ArrowUp,
    Loader2,
    Plus,
    RefreshCw,
    Search,
    Settings,
    UserPlus,
    X,
} from 'lucide-react';
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

type Session = {
    id: string;
    name: string;
    sessionId: string;
    status: string;
    qr?: string | null;
    user?: {
        name: string | null;
        email: string;
    } | null;
};

type StatusFilter = "ALL" | "CONNECTED" | "DISCONNECTED";

const PAGE_SIZE = 25;

const COPY = {
    en: {
        searchPlaceholder: "Search name, session ID, or owner",
        sortNewest: "Newest",
        sortOldest: "Oldest",
        sortNameAsc: "Name A to Z",
        sortNameDesc: "Name Z to A",
        sortStatusAsc: "Status A to Z",
        sortStatusDesc: "Status Z to A",
        resetFilters: "Reset filters",
        noResultsTitle: "No sessions match these filters",
        noResultsHint: "Change the keyword or status, or reset the filters.",
        loadFailed: "Failed to load sessions",
        showing: "{from}-{to} of {total}",
    },
    id: {
        searchPlaceholder: "Cari nama, ID sesi, atau pemilik",
        sortNewest: "Terbaru",
        sortOldest: "Terlama",
        sortNameAsc: "Nama A ke Z",
        sortNameDesc: "Nama Z ke A",
        sortStatusAsc: "Status A ke Z",
        sortStatusDesc: "Status Z ke A",
        resetFilters: "Atur ulang filter",
        noResultsTitle: "Tidak ada sesi yang cocok dengan filter",
        noResultsHint: "Ubah kata kunci atau status, atau atur ulang filter.",
        loadFailed: "Gagal memuat sesi",
        showing: "{from}-{to} dari {total}",
    },
    "pt-BR": {
        searchPlaceholder: "Buscar nome, ID da sessão ou proprietário",
        sortNewest: "Mais recentes",
        sortOldest: "Mais antigas",
        sortNameAsc: "Nome de A a Z",
        sortNameDesc: "Nome de Z a A",
        sortStatusAsc: "Status de A a Z",
        sortStatusDesc: "Status de Z a A",
        resetFilters: "Limpar filtros",
        noResultsTitle: "Nenhuma sessão corresponde a estes filtros",
        noResultsHint: "Altere a palavra-chave ou o status, ou limpe os filtros.",
        loadFailed: "Falha ao carregar sessões",
        showing: "{from}-{to} de {total}",
    },
} as const;

function statusLedClass(status: string) {
    if (status === "CONNECTED") return "led-live";
    if (status === "SCAN_QR" || status === "CONNECTING" || status === "STARTING") return "led-warn";
    if (status === "STOPPED" || status === "ZOMBIE") return "led-error";
    return "led-idle";
}

function formatShowing(template: string, from: number, to: number, total: number) {
    return template
        .replace("{from}", String(from))
        .replace("{to}", String(to))
        .replace("{total}", String(total));
}

export function SessionManager({ user }: { user: any }) {
    const t = useTranslations("sessions");
    const tCommon = useTranslations("common");
    const locale = useLocale();
    const c = COPY[locale as keyof typeof COPY] ?? COPY.en;

    const [sessions, setSessions] = useState<Session[]>([]);
    const [total, setTotal] = useState(0);
    const [hasMore, setHasMore] = useState(false);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [reloadKey, setReloadKey] = useState(0);

    const [q, setQ] = useState("");
    const [debouncedQ, setDebouncedQ] = useState("");
    const [status, setStatus] = useState<StatusFilter>("ALL");
    const [sort, setSort] = useState("createdAt");
    const [order, setOrder] = useState<"asc" | "desc">("desc");

    const [newSessionName, setNewSessionName] = useState("");
    const [newSessionId, setNewSessionId] = useState("");
    const [creating, setCreating] = useState(false);

    const socketRef = useRef<Socket | null>(null);
    const sessionsRef = useRef<Session[]>([]);
    const joinedSessionsRef = useRef<Set<string>>(new Set());
    const router = useRouter();

    const sortValue = `${sort}_${order}`;
    const hasNarrowing = debouncedQ.length > 0 || status !== "ALL";
    const showReset = q.trim().length > 0 || hasNarrowing || sort !== "createdAt" || order !== "desc";

    // Debounce the search box (250ms) before hitting the API.
    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedQ(q.trim());
            setPage(1);
        }, 250);
        return () => clearTimeout(timer);
    }, [q]);

    const applySort = (value: string) => {
        const [field, direction] = value.split("_");
        if (!field) return;
        setSort(field);
        setOrder(direction === "asc" ? "asc" : "desc");
        setPage(1);
    };

    const toggleSort = (field: "name" | "status") => {
        if (sort === field) {
            setOrder(order === "asc" ? "desc" : "asc");
        } else {
            setSort(field);
            setOrder("asc");
        }
        setPage(1);
    };

    const resetFilters = () => {
        setQ("");
        setDebouncedQ("");
        setStatus("ALL");
        setSort("createdAt");
        setOrder("desc");
        setPage(1);
    };

    // Socket: live status updates for visible rows. A reconnect/refresh is delegated to reloadKey.
    useEffect(() => {
        const socketInstance = io({
            path: "/api/socket/io",
            addTrailingSlash: false,
        });

        socketInstance.on('connect', () => {
            joinedSessionsRef.current.clear();
            sessionsRef.current.forEach(s => {
                if (s.sessionId) {
                    socketInstance.emit("join-session", s.sessionId);
                    joinedSessionsRef.current.add(s.sessionId);
                }
            });
        });

        socketInstance.on('disconnect', () => {
            // Socket.IO rooms are dropped on disconnect; re-join after reconnect.
            joinedSessionsRef.current.clear();
        });

        socketInstance.on('connection.update', (data: { sessionId: string, status: string, qr?: string }) => {
            setSessions(prev => {
                const next = prev.map(s => {
                    if (s.sessionId === data.sessionId) {
                        return { ...s, status: data.status, qr: data.qr };
                    }
                    return s;
                });
                sessionsRef.current = next;
                return next;
            });

            if (data.status === 'CONNECTED') {
                setReloadKey(k => k + 1);
            }
        });

        socketRef.current = socketInstance;

        return () => {
            socketInstance.disconnect();
            socketRef.current = null;
        };
    }, []);

    // Join the session rooms once the list has been fetched (and for new rows).
    // Joining only on socket "connect" raced the async fetch and left the client
    // subscribed to nothing, so connection.update never arrived.
    useEffect(() => {
        const socketInstance = socketRef.current;
        if (!socketInstance?.connected) return;
        sessions.forEach(s => {
            if (s.sessionId && !joinedSessionsRef.current.has(s.sessionId)) {
                socketInstance.emit("join-session", s.sessionId);
                joinedSessionsRef.current.add(s.sessionId);
            }
        });
    }, [sessions]);

    // Server-side list: search + status filter + sort + pagination.
    useEffect(() => {
        let active = true;
        const controller = new AbortController();
        setRefreshing(true);

        const params = new URLSearchParams({
            page: String(page),
            limit: String(PAGE_SIZE),
            sort,
            order,
        });
        if (debouncedQ) params.set("q", debouncedQ);
        if (status !== "ALL") params.set("status", status);

        fetch(`/api/sessions?${params.toString()}`, { signal: controller.signal })
            .then(res => {
                if (!res.ok) throw new Error("Failed to load sessions");
                return res.json();
            })
            .then(responseData => {
                if (!active) return;
                const data: Session[] = Array.isArray(responseData?.data) ? responseData.data : [];
                setSessions(data);
                sessionsRef.current = data;
                setTotal(typeof responseData?.total === "number" ? responseData.total : data.length);
                setHasMore(Boolean(responseData?.hasMore));

                if (socketRef.current) {
                    data.forEach(s => {
                        if (s.sessionId) {
                            socketRef.current?.emit("join-session", s.sessionId);
                        }
                    });
                }
            })
            .catch(error => {
                if (!active || error?.name === "AbortError") return;
                console.error(error);
                toast.error(c.loadFailed);
                setSessions([]);
                sessionsRef.current = [];
                setTotal(0);
                setHasMore(false);
            })
            .finally(() => {
                if (active) {
                    setRefreshing(false);
                    setLoading(false);
                }
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [debouncedQ, status, sort, order, page, reloadKey, c]);

    const createSession = async () => {
        if (!newSessionName) {
            toast.error(t("nameRequired"));
            return;
        }

        // If ID matches existing
        if (newSessionId && sessions.some(s => s.sessionId === newSessionId)) {
            toast.error(t("idExists"));
            return;
        }

        setCreating(true);
        try {
            const res = await fetch('/api/sessions', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    userId: user.id,
                    name: newSessionName,
                    sessionId: newSessionId || undefined // Optional, backend will generate if empty
                })
            });
            const responseData = await res.json();
            const session = responseData?.data;

            if (!res.ok || !session) throw new Error(responseData.error || responseData.message || t("createdFailed"));

            setNewSessionName("");
            setNewSessionId("");
            toast.success(t("createdSuccess"));

            setPage(1);
            setReloadKey(k => k + 1);
        } catch (e: any) {
            console.error(e);
            toast.error(e.message || t("createdFailed"));
        } finally {
            setCreating(false);
        }
    };

    const handleManageSession = (sessionId: string) => {
        router.push(`/dashboard/sessions/${sessionId}`);
    };

    const statusOptions: { value: StatusFilter; label: string; led: string }[] = [
        { value: "ALL", label: tCommon("all"), led: "led-idle" },
        { value: "CONNECTED", label: tCommon("connected"), led: "led-live" },
        { value: "DISCONNECTED", label: tCommon("disconnected"), led: "led-warn" },
    ];

    const sortOptions = [
        { value: "createdAt_desc", label: c.sortNewest },
        { value: "createdAt_asc", label: c.sortOldest },
        { value: "name_asc", label: c.sortNameAsc },
        { value: "name_desc", label: c.sortNameDesc },
        { value: "status_asc", label: c.sortStatusAsc },
        { value: "status_desc", label: c.sortStatusDesc },
    ];

    const from = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
    const to = from + sessions.length - 1;

    return (
        <div className="space-y-4 sm:space-y-6">
            {/* Create New Session */}
            <section className="rounded-lg border border-border bg-card">
                <div className="border-b border-border px-4 py-3 sm:px-5">
                    <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                        <Plus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        {t("createTitle")}
                    </h2>
                    <p className="mt-1 text-sm text-muted-foreground">{t("createDescription")}</p>
                </div>
                <div className="grid grid-cols-1 gap-3 px-4 py-4 sm:px-5 md:grid-cols-[1fr_1fr_auto] md:items-end">
                    <div className="space-y-1.5">
                        <Label htmlFor="session-name" className="text-sm">{t("nameLabel")}</Label>
                        <Input
                            id="session-name"
                            value={newSessionName}
                            onChange={e => setNewSessionName(e.target.value)}
                            placeholder={t("namePlaceholder")}
                            className="h-11 rounded-md sm:h-9"
                        />
                    </div>
                    <div className="space-y-1.5">
                        <Label htmlFor="session-id" className="text-sm">{t("customIdLabel")}</Label>
                        <Input
                            id="session-id"
                            value={newSessionId}
                            onChange={e => setNewSessionId(e.target.value.replace(/[^a-zA-Z0-9-_]/g, ''))}
                            placeholder={t("customIdPlaceholder")}
                            className="h-11 rounded-md font-mono sm:h-9"
                        />
                        <p className="text-xs text-muted-foreground">{t("customIdHint")}</p>
                    </div>
                    <Button
                        type="button"
                        onClick={createSession}
                        disabled={creating}
                        className="h-11 rounded-md shadow-none md:mb-6"
                    >
                        {creating ? (
                            <>
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                {t("creatingButton")}
                            </>
                        ) : (
                            t("createButton")
                        )}
                    </Button>
                </div>
            </section>

            {/* Sessions List */}
            <section className="rounded-lg border border-border bg-card">
                <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
                    <div className="min-w-0">
                        <h2 className="text-base font-semibold text-foreground">
                            {t("activeTitle", { count: total })}
                        </h2>
                        <p className="mt-1 text-sm text-muted-foreground">{t("activeDescription")}</p>
                    </div>
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => setReloadKey(k => k + 1)}
                        disabled={refreshing}
                        aria-label={tCommon("refresh")}
                        title={tCommon("refresh")}
                        className="h-11 w-11 shrink-0 rounded-md border-border shadow-none sm:h-9 sm:w-9"
                    >
                        <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} aria-hidden="true" />
                    </Button>
                </div>

                <div className="space-y-3 px-4 py-3 sm:px-5">
                    {/* Toolbar */}
                    <div className="flex flex-col gap-2">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                            <div className="relative min-w-0 flex-1">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                <Input
                                    type="search"
                                    value={q}
                                    onChange={e => setQ(e.target.value)}
                                    placeholder={c.searchPlaceholder}
                                    aria-label={c.searchPlaceholder}
                                    className="h-11 rounded-md pl-9 sm:h-9"
                                />
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                                <Select value={sortValue} onValueChange={applySort}>
                                    <SelectTrigger
                                        aria-label={tCommon("sortBy")}
                                        className="h-11 min-w-[140px] flex-1 rounded-md data-[size=default]:h-11 sm:h-9 sm:w-[170px] sm:flex-none sm:data-[size=default]:h-9"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl border border-border shadow-lg">
                                        {sortOptions.map(option => (
                                            <SelectItem key={option.value} value={option.value} className="rounded-md">
                                                {option.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                {showReset && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={resetFilters}
                                        className="h-11 shrink-0 gap-1.5 rounded-md border-border px-3 text-xs shadow-none sm:h-9"
                                    >
                                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                                        {c.resetFilters}
                                    </Button>
                                )}
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {statusOptions.map(option => (
                                <button
                                    key={option.value}
                                    type="button"
                                    aria-pressed={status === option.value}
                                    onClick={() => {
                                        setStatus(option.value);
                                        setPage(1);
                                    }}
                                    className={cn(
                                        "inline-flex h-11 items-center gap-2 rounded-sm border px-3 text-xs font-medium transition-colors sm:h-9",
                                        status === option.value
                                            ? "border-primary/60 bg-primary/10 text-foreground"
                                            : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                                    )}
                                >
                                    <span className={cn("led", option.led)} aria-hidden="true" />
                                    {option.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            {tCommon("loading")}
                        </div>
                    ) : refreshing && sessions.length === 0 ? (
                        <div className="flex items-center justify-center gap-2 rounded-md border border-border py-10 text-sm text-muted-foreground">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            {tCommon("loading")}
                        </div>
                    ) : sessions.length === 0 ? (
                        <div className="rounded-md border border-dashed border-border px-4 py-10 text-center">
                            <p className="text-sm font-medium text-foreground">
                                {hasNarrowing ? c.noResultsTitle : t("empty")}
                            </p>
                            {hasNarrowing && (
                                <>
                                    <p className="mt-1 text-xs text-muted-foreground">{c.noResultsHint}</p>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={resetFilters}
                                        className="mt-4 h-11 rounded-md border-border shadow-none sm:h-9"
                                    >
                                        {c.resetFilters}
                                    </Button>
                                </>
                            )}
                        </div>
                    ) : (
                        <>
                            {/* Desktop table */}
                            <div className={cn("hidden overflow-x-auto md:block", refreshing && "opacity-60")}>
                                <table className="w-full border-collapse text-sm">
                                    <thead>
                                        <tr className="border-b border-border text-left text-xs text-muted-foreground">
                                            <th
                                                scope="col"
                                                aria-sort={sort === "name" ? (order === "asc" ? "ascending" : "descending") : "none"}
                                                className="py-2 pr-4 font-medium"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => toggleSort("name")}
                                                    className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground"
                                                >
                                                    {t("colDevice")}
                                                    {sort === "name" && (
                                                        order === "asc"
                                                            ? <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                                            : <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                                    )}
                                                </button>
                                            </th>
                                            <th
                                                scope="col"
                                                aria-sort={sort === "status" ? (order === "asc" ? "ascending" : "descending") : "none"}
                                                className="py-2 pr-4 font-medium"
                                            >
                                                <button
                                                    type="button"
                                                    onClick={() => toggleSort("status")}
                                                    className="inline-flex items-center gap-1 rounded-sm transition-colors hover:text-foreground"
                                                >
                                                    {t("colStatus")}
                                                    {sort === "status" && (
                                                        order === "asc"
                                                            ? <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                                            : <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                                    )}
                                                </button>
                                            </th>
                                            <th scope="col" className="py-2 pr-4 font-medium">{t("colOwner")}</th>
                                            <th scope="col" className="py-2 text-right font-medium">{t("colActions")}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {sessions.map(session => (
                                            <tr key={session.id} className="border-b border-border last:border-b-0">
                                                <td className="py-3 pr-4">
                                                    <div className="max-w-[260px] truncate text-sm font-medium text-foreground">{session.name}</div>
                                                    <div className="mt-0.5 truncate font-mono text-xs text-muted-foreground tnum">{session.sessionId}</div>
                                                </td>
                                                <td className="py-3 pr-4">
                                                    <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                                                        <span className={cn("led", statusLedClass(session.status))} aria-hidden="true" />
                                                        {session.status}
                                                    </span>
                                                </td>
                                                <td className="py-3 pr-4">
                                                    {session.user ? (
                                                        <div className="leading-tight">
                                                            <div className="text-xs font-medium text-foreground">{session.user.name || t("noName")}</div>
                                                            <div className="mt-0.5 text-xs text-muted-foreground">{session.user.email}</div>
                                                        </div>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">-</span>
                                                    )}
                                                </td>
                                                <td className="py-3 text-right">
                                                    <div className="flex items-center justify-end gap-1.5">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-8 gap-1.5 rounded-md border-border px-2.5 text-xs shadow-none"
                                                            onClick={() => router.push(`/dashboard/sessions/access?session=${session.sessionId}`)}
                                                        >
                                                            <UserPlus className="h-3.5 w-3.5" aria-hidden="true" /> {t("share")}
                                                        </Button>
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            className="h-8 gap-1.5 rounded-md border-border px-2.5 text-xs shadow-none"
                                                            onClick={() => handleManageSession(session.sessionId)}
                                                        >
                                                            <Settings className="h-3.5 w-3.5" aria-hidden="true" /> {t("manage")}
                                                        </Button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>

                            {/* Mobile rows */}
                            <ul className={cn("divide-y divide-border md:hidden", refreshing && "opacity-60")}>
                                {sessions.map(session => (
                                    <li key={session.id} className="py-3 first:pt-0 last:pb-0">
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium text-foreground">{session.name}</p>
                                                <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground tnum">{session.sessionId}</p>
                                            </div>
                                            <span className="inline-flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                                                <span className={cn("led", statusLedClass(session.status))} aria-hidden="true" />
                                                {session.status}
                                            </span>
                                        </div>
                                        {session.user && (
                                            <p className="mt-1.5 truncate text-xs text-muted-foreground">
                                                {session.user.name || t("noName")} · {session.user.email}
                                            </p>
                                        )}
                                        <div className="mt-2 grid grid-cols-2 gap-2">
                                            <Button
                                                variant="outline"
                                                className="h-11 w-full gap-1.5 rounded-md border-border text-xs shadow-none"
                                                onClick={() => router.push(`/dashboard/sessions/access?session=${session.sessionId}`)}
                                            >
                                                <UserPlus className="h-4 w-4" aria-hidden="true" /> {t("share")}
                                            </Button>
                                            <Button
                                                variant="outline"
                                                className="h-11 w-full gap-1.5 rounded-md border-border text-xs shadow-none"
                                                onClick={() => handleManageSession(session.sessionId)}
                                            >
                                                <Settings className="h-4 w-4" aria-hidden="true" /> {t("manage")}
                                            </Button>
                                        </div>
                                    </li>
                                ))}
                            </ul>

                            <div className="flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                                <p className="text-xs text-muted-foreground tnum">
                                    {formatShowing(c.showing, from, to, total)}
                                </p>
                                <div className="flex items-center gap-2">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setPage(p => Math.max(1, p - 1))}
                                        disabled={page <= 1 || refreshing}
                                        className="h-11 flex-1 rounded-md border-border text-xs shadow-none sm:h-8 sm:flex-none"
                                    >
                                        {tCommon("previous")}
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setPage(p => p + 1)}
                                        disabled={!hasMore || refreshing}
                                        className="h-11 flex-1 rounded-md border-border text-xs shadow-none sm:h-8 sm:flex-none"
                                    >
                                        {tCommon("next")}
                                    </Button>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </section>
        </div>
    );
}
