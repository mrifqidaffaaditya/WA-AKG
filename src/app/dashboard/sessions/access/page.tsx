"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
    Check,
    ChevronLeft,
    ChevronRight,
    Loader2,
    Lock,
    Search,
    Shield,
    ShieldAlert,
    ShieldCheck,
    Trash2,
    User,
    UserPlus,
    Users,
    X,
} from "lucide-react";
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
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface SessionInfo {
    id: string;
    sessionId: string;
    name: string;
    userId: string;
    status: string;
}

interface AccessEntry {
    id: string;
    sessionId: string;
    userId: string;
    createdAt: string;
    user: {
        id: string;
        name: string | null;
        email: string;
        role: string;
    };
}

type StatusFilter = "ALL" | "CONNECTED" | "DISCONNECTED";

const SESSION_PAGE_SIZE = 10;
const ACCESS_PAGE_SIZE = 10;

const COPY = {
    en: {
        searchSessions: "Search name or session ID",
        searchAccess: "Search name or email",
        sortNewest: "Newest",
        sortOldest: "Oldest",
        sortNameAsc: "Name A to Z",
        sortStatusAsc: "Status A to Z",
        resetFilters: "Reset filters",
        noResultsSessions: "No sessions match these filters",
        noResultsSessionsHint: "Change the keyword or status, or reset the filters.",
        noResultsAccess: "No users match this search",
        noResultsAccessHint: "Clear the search to see everyone with access.",
        clearSearch: "Clear search",
        showing: "{from}-{to} of {total}",
        emailLabel: "Email",
        loadFailed: "Failed to load sessions",
    },
    id: {
        searchSessions: "Cari nama atau ID sesi",
        searchAccess: "Cari nama atau email",
        sortNewest: "Terbaru",
        sortOldest: "Terlama",
        sortNameAsc: "Nama A ke Z",
        sortStatusAsc: "Status A ke Z",
        resetFilters: "Atur ulang filter",
        noResultsSessions: "Tidak ada sesi yang cocok dengan filter",
        noResultsSessionsHint: "Ubah kata kunci atau status, atau atur ulang filter.",
        noResultsAccess: "Tidak ada pengguna yang cocok",
        noResultsAccessHint: "Bersihkan pencarian untuk melihat semua pengguna dengan akses.",
        clearSearch: "Bersihkan pencarian",
        showing: "{from}-{to} dari {total}",
        emailLabel: "Email",
        loadFailed: "Gagal memuat sesi",
    },
    "pt-BR": {
        searchSessions: "Buscar nome ou ID da sessão",
        searchAccess: "Buscar nome ou e-mail",
        sortNewest: "Mais recentes",
        sortOldest: "Mais antigas",
        sortNameAsc: "Nome de A a Z",
        sortStatusAsc: "Status de A a Z",
        resetFilters: "Limpar filtros",
        noResultsSessions: "Nenhuma sessão corresponde a estes filtros",
        noResultsSessionsHint: "Altere a palavra-chave ou o status, ou limpe os filtros.",
        noResultsAccess: "Nenhum usuário corresponde à busca",
        noResultsAccessHint: "Limpe a busca para ver todos com acesso.",
        clearSearch: "Limpar busca",
        showing: "{from}-{to} de {total}",
        emailLabel: "E-mail",
        loadFailed: "Falha ao carregar sessões",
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

export default function SessionAccessPage() {
    const t = useTranslations("sessionAccess");
    const tCommon = useTranslations("common");
    const tSessions = useTranslations("sessions");
    const locale = useLocale();
    const c = COPY[locale as keyof typeof COPY] ?? COPY.en;
    const searchParams = useSearchParams();
    const sessionFromUrl = searchParams.get("session") || "";

    const [sessions, setSessions] = useState<SessionInfo[]>([]);
    const [selectedSession, setSelectedSession] = useState<string>(sessionFromUrl);
    const [sessionTotal, setSessionTotal] = useState(0);
    const [sessionHasMore, setSessionHasMore] = useState(false);
    const [sessionPage, setSessionPage] = useState(1);
    const [sessionQuery, setSessionQuery] = useState("");
    const [sessionQueryDebounced, setSessionQueryDebounced] = useState("");
    const [sessionStatus, setSessionStatus] = useState<StatusFilter>("ALL");
    const [sessionSortValue, setSessionSortValue] = useState("createdAt_desc");
    const [loading, setLoading] = useState(true);
    const [sessionsRefreshing, setSessionsRefreshing] = useState(false);
    const [sessionsReloadKey, setSessionsReloadKey] = useState(0);

    const [accessList, setAccessList] = useState<AccessEntry[]>([]);
    const [accessTotal, setAccessTotal] = useState(0);
    const [accessHasMore, setAccessHasMore] = useState(false);
    const [accessPage, setAccessPage] = useState(1);
    const [accessQuery, setAccessQuery] = useState("");
    const [accessQueryDebounced, setAccessQueryDebounced] = useState("");
    const [accessLoading, setAccessLoading] = useState(false);
    const [accessReloadKey, setAccessReloadKey] = useState(0);

    const [email, setEmail] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // For revoke confirmation
    const [revokeTarget, setRevokeTarget] = useState<AccessEntry | null>(null);

    const sessionHasNarrowing = sessionQueryDebounced.length > 0 || sessionStatus !== "ALL";
    const showSessionReset = sessionQuery.trim().length > 0 || sessionHasNarrowing || sessionSortValue !== "createdAt_desc";
    const accessHasNarrowing = accessQueryDebounced.length > 0;

    // Debounce session search (250ms)
    useEffect(() => {
        const timer = setTimeout(() => {
            setSessionQueryDebounced(sessionQuery.trim());
            setSessionPage(1);
        }, 250);
        return () => clearTimeout(timer);
    }, [sessionQuery]);

    // Debounce access search (250ms)
    useEffect(() => {
        const timer = setTimeout(() => {
            setAccessQueryDebounced(accessQuery.trim());
            setAccessPage(1);
        }, 250);
        return () => clearTimeout(timer);
    }, [accessQuery]);

    // Owned sessions: server-side search + status filter + sort + pagination.
    useEffect(() => {
        let active = true;
        const controller = new AbortController();
        setSessionsRefreshing(true);

        const [sort, order] = sessionSortValue.split("_");
        const params = new URLSearchParams({
            owned: "1",
            page: String(sessionPage),
            limit: String(SESSION_PAGE_SIZE),
            sort: sort || "createdAt",
            order: order === "asc" ? "asc" : "desc",
        });
        if (sessionQueryDebounced) params.set("q", sessionQueryDebounced);
        if (sessionStatus !== "ALL") params.set("status", sessionStatus);

        fetch(`/api/sessions?${params.toString()}`, { signal: controller.signal })
            .then(res => {
                if (!res.ok) throw new Error("Failed to fetch sessions");
                return res.json();
            })
            .then(data => {
                if (!active) return;
                const list: SessionInfo[] = Array.isArray(data?.data) ? data.data : [];
                setSessions(list);
                setSessionTotal(typeof data?.total === "number" ? data.total : list.length);
                setSessionHasMore(Boolean(data?.hasMore));
                setSelectedSession(prev => prev || list[0]?.sessionId || "");
            })
            .catch(error => {
                if (!active || error?.name === "AbortError") return;
                console.error("Failed to fetch sessions", error);
                toast.error(t("toastLoadSessionsError"));
            })
            .finally(() => {
                if (active) {
                    setSessionsRefreshing(false);
                    setLoading(false);
                }
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [sessionQueryDebounced, sessionStatus, sessionSortValue, sessionPage, sessionsReloadKey, t]);

    // Access list: server-side search + pagination for the selected session.
    useEffect(() => {
        if (!selectedSession) {
            setAccessList([]);
            setAccessTotal(0);
            setAccessHasMore(false);
            return;
        }

        let active = true;
        const controller = new AbortController();
        setAccessLoading(true);

        const params = new URLSearchParams({
            page: String(accessPage),
            limit: String(ACCESS_PAGE_SIZE),
        });
        if (accessQueryDebounced) params.set("q", accessQueryDebounced);

        fetch(`/api/sessions/${selectedSession}/access?${params.toString()}`, { signal: controller.signal })
            .then(res => {
                if (res.status === 403) {
                    toast.error(t("toastPermissionError"));
                    return null;
                }
                if (!res.ok) throw new Error("Failed to fetch access list");
                return res.json();
            })
            .then(data => {
                if (!active) return;
                if (!data) {
                    setAccessList([]);
                    setAccessTotal(0);
                    setAccessHasMore(false);
                    return;
                }
                const list: AccessEntry[] = data?.data || [];
                setAccessList(list);
                setAccessTotal(typeof data?.total === "number" ? data.total : list.length);
                setAccessHasMore(Boolean(data?.hasMore));
            })
            .catch(error => {
                if (!active || error?.name === "AbortError") return;
                console.error("Failed to fetch access list", error);
                toast.error(t("toastLoadAccessError"));
            })
            .finally(() => {
                if (active) setAccessLoading(false);
            });

        return () => {
            active = false;
            controller.abort();
        };
    }, [selectedSession, accessQueryDebounced, accessPage, accessReloadKey, t]);

    const selectSession = (sessionId: string) => {
        if (sessionId === selectedSession) return;
        setSelectedSession(sessionId);
        setAccessList([]);
        setAccessTotal(0);
        setAccessHasMore(false);
        setAccessQuery("");
        setAccessQueryDebounced("");
        setAccessPage(1);
    };

    const resetSessionFilters = () => {
        setSessionQuery("");
        setSessionQueryDebounced("");
        setSessionStatus("ALL");
        setSessionSortValue("createdAt_desc");
        setSessionPage(1);
    };

    const clearAccessSearch = () => {
        setAccessQuery("");
        setAccessQueryDebounced("");
        setAccessPage(1);
    };

    const handleGrantAccess = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim() || !selectedSession) return;

        setSubmitting(true);
        try {
            const res = await fetch(`/api/sessions/${selectedSession}/access`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: email.trim() })
            });

            const data = await res.json();

            if (res.ok) {
                toast.success(data.message || t("toastGrantSuccess"));
                setEmail("");
                if (accessPage === 1) {
                    setAccessReloadKey(k => k + 1);
                } else {
                    setAccessPage(1);
                }
            } else {
                toast.error(data.message || t("toastGrantFailed"));
            }
        } catch (error) {
            toast.error(t("toastGrantFailed"));
        } finally {
            setSubmitting(false);
        }
    };

    const confirmRevoke = async () => {
        if (!revokeTarget || !selectedSession) return;

        try {
            const res = await fetch(`/api/sessions/${selectedSession}/access`, {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ userId: revokeTarget.user.id })
            });

            const data = await res.json();

            if (res.ok) {
                toast.success(t("toastRevokeSuccess"));
                if (accessList.length <= 1 && accessPage > 1) {
                    setAccessPage(p => p - 1);
                } else {
                    setAccessReloadKey(k => k + 1);
                }
            } else {
                toast.error(data.message || t("toastRevokeFailed"));
            }
        } catch (error) {
            toast.error(t("toastRevokeFailed"));
        } finally {
            setRevokeTarget(null);
        }
    };

    const getRoleIcon = (role: string) => {
        switch (role) {
            case "SUPERADMIN": return <ShieldAlert className="h-3 w-3" aria-hidden="true" />;
            case "STAFF": return <ShieldCheck className="h-3 w-3" aria-hidden="true" />;
            default: return <User className="h-3 w-3" aria-hidden="true" />;
        }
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
        { value: "status_asc", label: c.sortStatusAsc },
    ];

    const sessionFrom = sessionTotal === 0 ? 0 : (sessionPage - 1) * SESSION_PAGE_SIZE + 1;
    const sessionTo = sessionFrom + sessions.length - 1;
    const accessFrom = accessTotal === 0 ? 0 : (accessPage - 1) * ACCESS_PAGE_SIZE + 1;
    const accessTo = accessFrom + accessList.length - 1;

    if (loading) {
        return (
            <div className="flex items-center justify-center gap-2 p-12 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t("loadingSessions")}
            </div>
        );
    }

    return (
        <div className="space-y-4 sm:space-y-6">
            {/* Header */}
            <div className="min-w-0">
                <h1 className="flex items-center gap-2 text-xl font-semibold text-foreground">
                    <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    {t("title")}
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] lg:items-start">
                {/* Session picker */}
                <section className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border px-4 py-3">
                        <h2 className="text-base font-semibold text-foreground">{t("selectCardTitle")}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">{t("selectCardDescription")}</p>
                    </div>

                    <div className="space-y-3 p-4">
                        <div className="relative">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <Input
                                type="search"
                                value={sessionQuery}
                                onChange={e => setSessionQuery(e.target.value)}
                                placeholder={c.searchSessions}
                                aria-label={c.searchSessions}
                                className="h-11 rounded-md pl-9 sm:h-9"
                            />
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                            {statusOptions.map(option => (
                                <button
                                    key={option.value}
                                    type="button"
                                    aria-pressed={sessionStatus === option.value}
                                    onClick={() => {
                                        setSessionStatus(option.value);
                                        setSessionPage(1);
                                    }}
                                    className={cn(
                                        "inline-flex h-11 items-center gap-2 rounded-sm border px-2.5 text-xs font-medium transition-colors sm:h-9",
                                        sessionStatus === option.value
                                            ? "border-primary/60 bg-primary/10 text-foreground"
                                            : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                                    )}
                                >
                                    <span className={cn("led", option.led)} aria-hidden="true" />
                                    {option.label}
                                </button>
                            ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Select
                                value={sessionSortValue}
                                onValueChange={value => {
                                    setSessionSortValue(value);
                                    setSessionPage(1);
                                }}
                            >
                                <SelectTrigger
                                    aria-label={tCommon("sortBy")}
                                    className="h-11 min-w-0 flex-1 rounded-md data-[size=default]:h-11 sm:h-9 sm:data-[size=default]:h-9"
                                >
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent className="rounded-xl border border-border shadow-lg">
                                    {sortOptions.map(option => (
                                        <SelectItem key={option.value} value={option.value} className="cursor-pointer rounded-md">
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            {showSessionReset && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={resetSessionFilters}
                                    className="h-11 shrink-0 gap-1.5 rounded-md border-border px-3 text-xs shadow-none sm:h-9"
                                >
                                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                                    {c.resetFilters}
                                </Button>
                            )}
                        </div>

                        {sessionsRefreshing && sessions.length === 0 ? (
                            <div className="flex items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-xs text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                {tCommon("loading")}
                            </div>
                        ) : sessions.length === 0 ? (
                            <div className="rounded-md border border-dashed border-border px-4 py-8 text-center">
                                {sessionHasNarrowing ? (
                                    <>
                                        <p className="text-sm font-medium text-foreground">{c.noResultsSessions}</p>
                                        <p className="mt-1 text-xs text-muted-foreground">{c.noResultsSessionsHint}</p>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={resetSessionFilters}
                                            className="mt-3 h-11 rounded-md border-border shadow-none sm:h-9"
                                        >
                                            {c.resetFilters}
                                        </Button>
                                    </>
                                ) : (
                                    <>
                                        <p className="text-sm text-muted-foreground">{t("noOwnedSessions")}</p>
                                        <Button asChild variant="outline" className="mt-3 h-11 rounded-md border-border shadow-none sm:h-9">
                                            <Link href="/dashboard/sessions">{tSessions("createButton")}</Link>
                                        </Button>
                                    </>
                                )}
                            </div>
                        ) : (
                            <ul className={cn("space-y-1.5", sessionsRefreshing && "opacity-60")}>
                                {sessions.map(session => {
                                    const active = session.sessionId === selectedSession;
                                    return (
                                        <li key={session.sessionId}>
                                            <button
                                                type="button"
                                                aria-pressed={active}
                                                onClick={() => selectSession(session.sessionId)}
                                                className={cn(
                                                    "flex min-h-11 w-full items-center gap-2.5 rounded-md border px-3 py-2 text-left transition-colors",
                                                    active
                                                        ? "border-primary/60 bg-primary/10"
                                                        : "border-border bg-background hover:bg-muted/50"
                                                )}
                                            >
                                                <span className={cn("led", statusLedClass(session.status))} aria-hidden="true" />
                                                <span className="min-w-0 flex-1">
                                                    <span className="block truncate text-sm font-medium text-foreground">{session.name}</span>
                                                    <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground tnum">{session.sessionId}</span>
                                                </span>
                                                <span className="shrink-0 text-[11px] text-muted-foreground">{session.status}</span>
                                                {active && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}

                        {sessionTotal > 0 && (
                            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                <p className="text-xs text-muted-foreground tnum">
                                    {formatShowing(c.showing, sessionFrom, sessionTo, sessionTotal)}
                                </p>
                                <div className="flex items-center gap-1">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label={tCommon("previous")}
                                        title={tCommon("previous")}
                                        onClick={() => setSessionPage(p => Math.max(1, p - 1))}
                                        disabled={sessionPage <= 1 || sessionsRefreshing}
                                        className="h-11 w-11 rounded-md border-border shadow-none sm:h-8 sm:w-8"
                                    >
                                        <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        aria-label={tCommon("next")}
                                        title={tCommon("next")}
                                        onClick={() => setSessionPage(p => p + 1)}
                                        disabled={!sessionHasMore || sessionsRefreshing}
                                        className="h-11 w-11 rounded-md border-border shadow-none sm:h-8 sm:w-8"
                                    >
                                        <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                </div>
                            </div>
                        )}
                    </div>
                </section>

                {/* Detail column */}
                <div className="min-w-0 space-y-4">
                    {selectedSession && (
                        <section className="rounded-lg border border-border bg-card">
                            <div className="border-b border-border px-4 py-3 sm:px-5">
                                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                                    <UserPlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                    {t("grantCardTitle")}
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">{t("grantCardDescription")}</p>
                                <p className="mt-2 truncate font-mono text-xs text-muted-foreground tnum">{selectedSession}</p>
                            </div>
                            <form onSubmit={handleGrantAccess} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-end sm:px-5">
                                <div className="min-w-0 flex-1 space-y-1.5">
                                    <Label htmlFor="email" className="text-sm">{c.emailLabel}</Label>
                                    <Input
                                        id="email"
                                        type="email"
                                        placeholder="user@example.com"
                                        value={email}
                                        onChange={e => setEmail(e.target.value)}
                                        required
                                        disabled={submitting}
                                        className="h-11 rounded-md sm:h-9"
                                    />
                                </div>
                                <Button
                                    type="submit"
                                    disabled={submitting || !email.trim()}
                                    className="h-11 rounded-md shadow-none sm:h-9"
                                >
                                    {submitting ? (
                                        <>
                                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                            {t("grantingButton")}
                                        </>
                                    ) : (
                                        <>
                                            <UserPlus className="h-4 w-4" aria-hidden="true" />
                                            {t("grantButton")}
                                        </>
                                    )}
                                </Button>
                            </form>
                        </section>
                    )}

                    {selectedSession && (
                        <section className="rounded-lg border border-border bg-card">
                            <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                                <div className="min-w-0">
                                    <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                                        <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                        {t("usersWithAccessTitle")}
                                    </h2>
                                    <p className="mt-1 text-xs text-muted-foreground tnum">
                                        {t("userCount", { count: accessTotal })}
                                    </p>
                                </div>
                                <div className="relative w-full sm:w-64">
                                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                    <Input
                                        type="search"
                                        value={accessQuery}
                                        onChange={e => setAccessQuery(e.target.value)}
                                        placeholder={c.searchAccess}
                                        aria-label={c.searchAccess}
                                        className={cn(
                                            "h-11 rounded-md pl-9 sm:h-9",
                                            accessQuery.length > 0 && "pr-10 [&::-webkit-search-cancel-button]:hidden"
                                        )}
                                    />
                                    {accessQuery.length > 0 && (
                                        <button
                                            type="button"
                                            onClick={clearAccessSearch}
                                            aria-label={c.clearSearch}
                                            title={c.clearSearch}
                                            className="absolute right-0 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:w-9"
                                        >
                                            <X className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="px-4 py-4 sm:px-5">
                                {accessLoading && accessList.length === 0 ? (
                                    <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                        {tCommon("loading")}
                                    </div>
                                ) : accessList.length === 0 ? (
                                    <div className="rounded-md border border-dashed border-border px-4 py-8 text-center">
                                        {accessHasNarrowing ? (
                                            <>
                                                <p className="text-sm font-medium text-foreground">{c.noResultsAccess}</p>
                                                <p className="mt-1 text-xs text-muted-foreground">{c.noResultsAccessHint}</p>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    onClick={clearAccessSearch}
                                                    className="mt-3 h-11 rounded-md border-border shadow-none sm:h-9"
                                                >
                                                    {c.clearSearch}
                                                </Button>
                                            </>
                                        ) : (
                                            <>
                                                <Shield className="mx-auto h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                                <p className="mt-2 text-sm text-muted-foreground">{t("noUsersGranted")}</p>
                                            </>
                                        )}
                                    </div>
                                ) : (
                                    <>
                                        <ul className={cn("divide-y divide-border", accessLoading && "opacity-60")}>
                                            {accessList.map(entry => (
                                                <li key={entry.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <span
                                                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-medium text-foreground"
                                                            aria-hidden="true"
                                                        >
                                                            {entry.user.name?.charAt(0)?.toUpperCase() || entry.user.email.charAt(0).toUpperCase()}
                                                        </span>
                                                        <div className="min-w-0">
                                                            <p className="truncate text-sm font-medium text-foreground">
                                                                {entry.user.name || tCommon("user")}
                                                            </p>
                                                            <p className="truncate text-xs text-muted-foreground">{entry.user.email}</p>
                                                        </div>
                                                    </div>
                                                    <div className="flex shrink-0 items-center gap-2">
                                                        <span className="hidden items-center gap-1 rounded-sm border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
                                                            {getRoleIcon(entry.user.role)}
                                                            {entry.user.role}
                                                        </span>
                                                        <span className="hidden text-xs text-muted-foreground tnum md:inline">
                                                            {new Date(entry.createdAt).toLocaleDateString(locale)}
                                                        </span>
                                                        <Button
                                                            size="icon"
                                                            variant="ghost"
                                                            className="h-11 w-11 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:h-9 sm:w-9"
                                                            onClick={() => setRevokeTarget(entry)}
                                                            title={t("revokeButtonTitle")}
                                                            aria-label={t("revokeButtonTitle")}
                                                        >
                                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                        </Button>
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>

                                        {accessTotal > 0 && (
                                            <div className="mt-3 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                                                <p className="text-xs text-muted-foreground tnum">
                                                    {formatShowing(c.showing, accessFrom, accessTo, accessTotal)}
                                                </p>
                                                <div className="flex items-center gap-2">
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => setAccessPage(p => Math.max(1, p - 1))}
                                                        disabled={accessPage <= 1 || accessLoading}
                                                        className="h-11 flex-1 rounded-md border-border text-xs shadow-none sm:h-8 sm:flex-none"
                                                    >
                                                        {tCommon("previous")}
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={() => setAccessPage(p => p + 1)}
                                                        disabled={!accessHasMore || accessLoading}
                                                        className="h-11 flex-1 rounded-md border-border text-xs shadow-none sm:h-8 sm:flex-none"
                                                    >
                                                        {tCommon("next")}
                                                    </Button>
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}
                            </div>
                        </section>
                    )}
                </div>
            </div>

            {/* Revoke Confirmation Dialog */}
            <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t("revokeTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("revokeDescription", { target: revokeTarget?.user.name || revokeTarget?.user.email || "" })}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmRevoke}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {t("revokeButton")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
