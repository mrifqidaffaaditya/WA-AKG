"use client";

import { useEffect, useMemo, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { Check, ChevronDown, RefreshCw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "./session-provider";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

function statusLedClass(status: string) {
    if (status === "CONNECTED") return "led-live";
    if (status === "SCAN_QR" || status === "CONNECTING" || status === "STARTING") return "led-warn";
    if (status === "STOPPED" || status === "ZOMBIE") return "led-error";
    return "led-idle";
}

export function SessionSelector() {
    const { sessions, sessionId, setSessionId, loading, refreshSessions } = useSession();
    const t = useTranslations("sessions.selector");
    const tCommon = useTranslations("common");
    const selectedSession = sessions.find(s => s.sessionId === sessionId);

    // Mobile opens a bottom sheet instead of the Radix select: the popper
    // fights with page scroll on touch and makes the viewport jump.
    const [isMobile, setIsMobile] = useState(false);
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");

    useEffect(() => {
        const mq = window.matchMedia("(max-width: 639px)");
        const update = () => setIsMobile(mq.matches);
        update();
        mq.addEventListener("change", update);
        return () => mq.removeEventListener("change", update);
    }, []);

    useEffect(() => {
        if (!open) setQuery("");
    }, [open]);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return sessions;
        return sessions.filter(
            s => s.name.toLowerCase().includes(q) || s.sessionId.toLowerCase().includes(q)
        );
    }, [sessions, query]);

    return (
        <div className="flex items-center gap-1 sm:gap-2">
            <span className="hidden text-xs text-muted-foreground lg:inline">{t("label")}</span>

            {isMobile ? (
                <Sheet open={open} onOpenChange={setOpen}>
                    <SheetTrigger asChild>
                        <Button
                            variant="outline"
                            className="h-11 w-[116px] min-[400px]:w-[140px] justify-between gap-1.5 px-2.5"
                            disabled={loading || sessions.length === 0}
                            aria-label={t("sheetTitle")}
                        >
                            <span className="flex min-w-0 items-center gap-2">
                                <span
                                    className={cn("led", selectedSession ? statusLedClass(selectedSession.status) : "led-idle")}
                                    aria-hidden="true"
                                />
                                <span className="truncate text-xs font-medium">
                                    {selectedSession ? selectedSession.name : (loading ? t("loading") : t("placeholder"))}
                                </span>
                            </span>
                            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        </Button>
                    </SheetTrigger>
                    <SheetContent side="bottom" className="max-h-[75dvh] p-0 flex flex-col gap-0 rounded-t-xl border-t border-border">
                        <SheetHeader className="px-4 pt-4 pb-3 border-b border-border text-left">
                            <SheetTitle className="text-base font-semibold">{t("sheetTitle")}</SheetTitle>
                            <SheetDescription className="sr-only">{t("sheetTitle")}</SheetDescription>
                        </SheetHeader>

                        <div className="p-3 border-b border-border">
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                <Input
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder={t("searchPlaceholder")}
                                    className="h-11 pl-8 text-base sm:text-sm"
                                    autoComplete="off"
                                />
                            </div>
                        </div>

                        <div className="flex-1 min-h-0 overflow-y-auto styled-scrollbar p-2">
                            {filtered.length === 0 ? (
                                <p className="px-3 py-8 text-center text-xs text-muted-foreground">
                                    {sessions.length === 0 ? t("noConnected") : tCommon("noResults")}
                                </p>
                            ) : (
                                <div className="space-y-0.5">
                                    {filtered.map((s) => {
                                        const active = s.sessionId === sessionId;
                                        return (
                                            <button
                                                key={s.sessionId}
                                                type="button"
                                                onClick={() => {
                                                    setSessionId(s.sessionId);
                                                    setOpen(false);
                                                }}
                                                className={cn(
                                                    "w-full min-h-[52px] flex items-center gap-2.5 rounded-md px-3 py-2 text-left transition-colors",
                                                    active ? "bg-accent" : "hover:bg-muted"
                                                )}
                                            >
                                                <span className={cn("led", statusLedClass(s.status))} aria-hidden="true" />
                                                <span className="flex-1 min-w-0">
                                                    <span className="block truncate text-sm font-medium text-foreground">{s.name}</span>
                                                    <span className="block truncate font-mono text-[11px] text-muted-foreground tnum">{s.sessionId}</span>
                                                </span>
                                                {active && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    </SheetContent>
                </Sheet>
            ) : (
                <div className="w-[200px]">
                    <Select value={sessionId} onValueChange={setSessionId} disabled={loading || sessions.length === 0}>
                        <SelectTrigger className="h-9 w-full rounded-md border-border bg-background shadow-none transition-colors hover:bg-muted/50">
                            <SelectValue placeholder={loading ? t("loading") : t("placeholder")}>
                                {selectedSession ? (
                                    <div className="flex min-w-0 items-center gap-2 text-left">
                                        <span className={cn("led", statusLedClass(selectedSession.status))} aria-hidden="true" />
                                        <span className="truncate text-sm font-medium text-foreground">{selectedSession.name}</span>
                                    </div>
                                ) : null}
                            </SelectValue>
                        </SelectTrigger>
                        <SelectContent className="rounded-xl border border-border shadow-lg">
                            {sessions.map((s) => (
                                <SelectItem key={s.sessionId} value={s.sessionId} className="cursor-pointer rounded-md">
                                    <div className="flex min-w-0 items-center gap-2">
                                        <span className={cn("led", statusLedClass(s.status))} aria-hidden="true" />
                                        <div className="flex min-w-0 flex-col">
                                            <span className="truncate text-sm font-medium text-foreground">{s.name}</span>
                                            <span className="truncate font-mono text-[11px] text-muted-foreground tnum">{s.sessionId}</span>
                                        </div>
                                    </div>
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>
            )}

            <Button
                variant="ghost"
                size="icon"
                aria-label={t("refresh")}
                className="h-11 w-11 shrink-0 rounded-md sm:h-9 sm:w-9"
                onClick={refreshSessions}
                title={t("refresh")}
                disabled={loading}
            >
                <RefreshCw className={cn("h-4 w-4 text-muted-foreground", loading && "animate-spin")} aria-hidden="true" />
            </Button>
        </div>
    );
}
