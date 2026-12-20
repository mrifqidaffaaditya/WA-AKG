"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Trash2, Plus, CalendarClock, RefreshCw, Pencil, X, Search } from "lucide-react";
import { toast } from "sonner";
import moment from "moment-timezone";
import { useTranslations } from "next-intl";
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
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { cn } from "@/lib/utils";

interface ScheduledMessage {
    id: string;
    jid: string;
    content: string | null;
    sendAt: string;
    status: string;
    mediaUrl?: string;
    mediaType?: string;
    cronExpression?: string;
    recurrenceRule?: string;
}

type SortKey = "nearest" | "furthest";

interface ListQuery {
    q: string;
    type: string;
    status: string;
    sort: SortKey;
    page: number;
}

const PAGE_SIZE = 25;

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                "h-11 shrink-0 rounded-sm border px-2.5 text-xs transition-colors sm:h-8",
                active
                    ? "border-primary/60 bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
        >
            {children}
        </button>
    );
}

function StatusTag({ status, label }: { status: string; label: string }) {
    const led = status === "SENT" ? "led led-live" : status === "FAILED" ? "led led-error" : "led led-warn";
    return (
        <span className="inline-flex items-center gap-1.5 rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
            <span className={led} aria-hidden="true" />
            {label}
        </span>
    );
}

export default function SchedulerPage() {
    const t = useTranslations("scheduler");
    const tCommon = useTranslations("common");
    const { sessionId: selectedSessionId } = useSession();

    const [messages, setMessages] = useState<ScheduledMessage[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [searchInput, setSearchInput] = useState("");
    const [query, setQuery] = useState<ListQuery>({ q: "", type: "ALL", status: "ALL", sort: "nearest", page: 1 });
    const [systemTimezone, setSystemTimezone] = useState("Asia/Jakarta");
    const [activeTab, setActiveTab] = useState("pending");

    // Form state
    const [showForm, setShowForm] = useState(false);
    const [newJidType, setNewJidType] = useState("personal");
    const [newJid, setNewJid] = useState("");
    const [newContent, setNewContent] = useState("");
    const [newSendAt, setNewSendAt] = useState("");
    const [newSendTime, setNewSendTime] = useState("");
    const [newMediaUrl, setNewMediaUrl] = useState("");
    const [newMediaType, setNewMediaType] = useState("image");

    // Recurrence State for Create
    const [isRecurring, setIsRecurring] = useState("once");
    const [recurrenceType, setRecurrenceType] = useState("minutes");
    const [recurringMinutes, setRecurringMinutes] = useState(5);
    const [recurringHours, setRecurringHours] = useState(1);
    const [recurringDays, setRecurringDays] = useState<number[]>([]);
    const [customCron, setCustomCron] = useState("");

    // Delete state
    const [deleteId, setDeleteId] = useState<string | null>(null);

    // Edit state
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [editId, setEditId] = useState<string | null>(null);
    const [editJidType, setEditJidType] = useState("personal");
    const [editJid, setEditJid] = useState("");
    const [editContent, setEditContent] = useState("");
    const [editSendAt, setEditSendAt] = useState("");
    const [editSendTime, setEditSendTime] = useState("");
    const [editMediaUrl, setEditMediaUrl] = useState("");
    const [editMediaType, setEditMediaType] = useState("image");

    const [editIsRecurring, setEditIsRecurring] = useState("once");
    const [editRecurrenceType, setEditRecurrenceType] = useState("minutes");
    const [editRecurringMinutes, setEditRecurringMinutes] = useState(5);
    const [editRecurringHours, setEditRecurringHours] = useState(1);
    const [editRecurringDays, setEditRecurringDays] = useState<number[]>([]);
    const [editCustomCron, setEditCustomCron] = useState("");

    useEffect(() => {
        fetch('/api/settings/system')
            .then(res => res.json())
            .then(data => {
                if (data.status && data.data?.timezone) {
                    setSystemTimezone(data.data.timezone);
                }
            })
            .catch(() => { });
    }, []);

    // Debounce the search box; the list itself is filtered by the API.
    useEffect(() => {
        const timer = setTimeout(() => {
            setQuery(prev => (prev.q === searchInput ? prev : { ...prev, q: searchInput, page: 1 }));
        }, 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    useEffect(() => {
        if (selectedSessionId) {
            fetchMessages(selectedSessionId, activeTab, query);
        } else {
            setMessages([]);
            setTotal(0);
            setLoading(false);
        }
    }, [selectedSessionId, activeTab, query]);

    const fetchMessages = async (sessionId: string, tab: string, state: ListQuery) => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ tab, limit: String(PAGE_SIZE) });
            if (state.q) params.set("q", state.q);
            if (state.type !== "ALL") params.set("type", state.type);
            if (tab === "history" && state.status !== "ALL") params.set("status", state.status);
            params.set("sort", state.sort === "furthest" ? "desc" : "asc");
            params.set("page", String(state.page));

            const res = await fetch(`/api/scheduler/${sessionId}?${params.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setMessages(data?.data || []);
                setTotal(typeof data?.total === "number" ? data.total : (data?.data?.length || 0));
            } else {
                setMessages([]);
                setTotal(0);
            }
        } catch {
            toast.error(t("toastFetchError"));
        } finally {
            setLoading(false);
        }
    };

    const refresh = () => {
        if (selectedSessionId) fetchMessages(selectedSessionId, activeTab, query);
    };

    const parseRecurrence = (ruleStr: string | undefined, cronExpr: string | undefined, setRecurring: any, setType: any, setMins: any, setHrs: any, setDays: any, setCron: any) => {
        if (!cronExpr) {
            setRecurring("once");
            return;
        }
        setRecurring("recurring");
        setCron(cronExpr);
        if (ruleStr) {
            try {
                const rule = JSON.parse(ruleStr);
                setType(rule.type || "cron");
                if (rule.type === "minutes") setMins(rule.value);
                if (rule.type === "hours") setHrs(rule.value);
                if (rule.type === "days") setDays(rule.value);
            } catch (e) {
                setType("cron");
            }
        } else {
            setType("cron");
        }
    };

    const handleEdit = (msg: ScheduledMessage) => {
        setEditId(msg.id);
        const isGroup = msg.jid.includes("@g.us");
        const isNewsletter = msg.jid.includes("@newsletter");
        setEditJidType(isGroup ? "group" : isNewsletter ? "newsletter" : "personal");
        const jidUser = msg.jid.split('@')[0];
        setEditJid(jidUser);
        setEditContent(msg.content || "");
        setEditMediaUrl(msg.mediaUrl || "");
        setEditMediaType(msg.mediaType || "image");

        const localIso = moment.tz(msg.sendAt, systemTimezone).format('YYYY-MM-DDTHH:mm');
        setEditSendAt(localIso);

        const localTime = moment.tz(msg.sendAt, systemTimezone).format('HH:mm');
        setEditSendTime(localTime);

        parseRecurrence(msg.recurrenceRule, msg.cronExpression, setEditIsRecurring, setEditRecurrenceType, setEditRecurringMinutes, setEditRecurringHours, setEditRecurringDays, setEditCustomCron);

        setIsEditOpen(true);
    };

    const buildCronData = (isRec: string, type: string, mins: number, hrs: number, days: number[], custom: string, finalSendAt: string) => {
        if (isRec === "once") return { cronExpression: null, recurrenceRule: null };

        let cron = "";
        const rule: any = { type };

        if (type === "minutes") {
            cron = `*/${mins} * * * *`;
            rule.value = mins;
        } else if (type === "hours") {
            cron = `0 */${hrs} * * *`;
            rule.value = hrs;
        } else if (type === "days") {
            // Because finalSendAt for days is constructed as YYYY-MM-DDT14:30:00,
            // parsing it via Date locally gives correct local hours and minutes.
            const date = new Date(finalSendAt);
            const m = date.getMinutes();
            const h = date.getHours();
            const dStr = days.length > 0 ? days.join(',') : '*';
            cron = `${m} ${h} * * ${dStr}`;
            rule.value = days;
        } else {
            cron = custom;
            rule.value = custom;
        }

        return { cronExpression: cron, recurrenceRule: JSON.stringify(rule) };
    };

    const handleSaveSchedule = async () => {
        if (!selectedSessionId || !newJid || (!newContent && !newMediaUrl)) {
            toast.error(t("toastRequiredError"));
            return;
        }

        let finalSendAt = newSendAt;
        if (isRecurring === "recurring") {
            if (recurrenceType === "days") {
                if (!newSendTime) {
                    toast.error(t("toastSpecifyTimeOfDay"));
                    return;
                }
                // Construct a valid local date-time string
                finalSendAt = `${moment().format('YYYY-MM-DD')}T${newSendTime}:00`;
            } else {
                // For minutes, hours, cron: start from now
                finalSendAt = moment().tz(systemTimezone).format('YYYY-MM-DDTHH:mm:ss');
            }
        } else {
            if (!newSendAt) {
                toast.error(t("toastSpecifySendAt"));
                return;
            }
        }

        let jid = newJid;
        if (!jid.includes("@")) {
            if (newJidType === "group") jid += "@g.us";
            else if (newJidType === "newsletter") jid += "@newsletter";
            else jid += "@s.whatsapp.net";
        }

        const cronData = buildCronData(isRecurring, recurrenceType, recurringMinutes, recurringHours, recurringDays, customCron, finalSendAt);

        try {
            const res = await fetch(`/api/scheduler/${selectedSessionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    jid,
                    content: newContent,
                    sendAt: finalSendAt,
                    mediaUrl: newMediaUrl,
                    mediaType: newMediaType,
                    ...cronData
                })
            });

            if (res.ok) {
                toast.success(t("toastScheduled"));
                setShowForm(false);
                setNewJid("");
                setNewContent("");
                setNewSendAt("");
                setNewSendTime("");
                setNewMediaUrl("");
                setNewMediaType("image");
                setNewJidType("personal");
                refresh();
            } else {
                toast.error(t("toastScheduleFailed"));
            }
        } catch {
            toast.error(t("toastError"));
        }
    };

    const handleUpdateSchedule = async () => {
        if (!selectedSessionId || !editId || !editJid || (!editContent && !editMediaUrl)) {
            toast.error(t("toastRequiredFields"));
            return;
        }

        let finalSendAt = editSendAt;
        if (editIsRecurring === "recurring") {
            if (editRecurrenceType === "days") {
                if (!editSendTime) {
                    toast.error(t("toastSpecifyTimeOfDay"));
                    return;
                }
                finalSendAt = `${moment().format('YYYY-MM-DD')}T${editSendTime}:00`;
            } else {
                finalSendAt = moment().tz(systemTimezone).format('YYYY-MM-DDTHH:mm:ss');
            }
        } else {
            if (!editSendAt) {
                toast.error(t("toastSpecifySendAt"));
                return;
            }
        }

        let jid = editJid;
        if (!jid.includes("@")) {
            if (editJidType === "group") jid += "@g.us";
            else if (editJidType === "newsletter") jid += "@newsletter";
            else jid += "@s.whatsapp.net";
        }

        const cronData = buildCronData(editIsRecurring, editRecurrenceType, editRecurringMinutes, editRecurringHours, editRecurringDays, editCustomCron, finalSendAt);

        try {
            const res = await fetch(`/api/scheduler/${selectedSessionId}/${editId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    jid,
                    content: editContent,
                    sendAt: finalSendAt,
                    mediaUrl: editMediaUrl,
                    mediaType: editMediaType,
                    ...cronData
                })
            });

            if (res.ok) {
                toast.success(t("toastUpdated"));
                setIsEditOpen(false);
                refresh();
            } else {
                toast.error(t("toastUpdateFailed"));
            }
        } catch (error) {
            toast.error(t("toastError"));
        }
    };

    const confirmDelete = async () => {
        if (!deleteId) return;
        try {
            const res = await fetch(`/api/scheduler/${selectedSessionId}/${deleteId}`, { method: "DELETE" });
            if (res.ok) {
                toast.success(t("toastDeleted"));
                if (messages.length === 1 && query.page > 1) {
                    setQuery(prev => ({ ...prev, page: prev.page - 1 }));
                } else {
                    refresh();
                }
            } else {
                toast.error(t("toastDeleteFailed"));
            }
        } catch (error) {
            toast.error(t("toastDeleteFailed"));
        } finally {
            setDeleteId(null);
        }
    };

    const weekDays = [
        { id: 0, label: t("days.sun") },
        { id: 1, label: t("days.mon") },
        { id: 2, label: t("days.tue") },
        { id: 3, label: t("days.wed") },
        { id: 4, label: t("days.thu") },
        { id: 5, label: t("days.fri") },
        { id: 6, label: t("days.sat") }
    ];

    const renderRecurrenceForm = (
        isRec: string, setRec: any,
        type: string, setType: any,
        mins: number, setMins: any,
        hrs: number, setHrs: any,
        days: number[], setDays: any,
        cron: string, setCron: any,
        sendAtStr: string, setSendAtStr: any,
        sendTimeStr: string, setSendTimeStr: any
    ) => (
        <div className="mt-4 space-y-4 rounded-md border border-border bg-muted/40 p-3 sm:p-4">
            <Label className="text-sm font-medium">{t("scheduleType")}</Label>
            <RadioGroup value={isRec} onValueChange={setRec} className="flex flex-wrap gap-4">
                <div className="flex items-center gap-2">
                    <RadioGroupItem value="once" id={`r-once-${type}`} />
                    <Label htmlFor={`r-once-${type}`} className="font-normal">{t("once")}</Label>
                </div>
                <div className="flex items-center gap-2">
                    <RadioGroupItem value="recurring" id={`r-rec-${type}`} />
                    <Label htmlFor={`r-rec-${type}`} className="font-normal">{t("recurring")}</Label>
                </div>
            </RadioGroup>

            {isRec === "once" && (
                <div className="mt-4 space-y-2 border-t border-border pt-4">
                    <Label htmlFor={`send-at-${type}`}>{t("sendAtLabel")}</Label>
                    <Input id={`send-at-${type}`} type="datetime-local" value={sendAtStr} onChange={e => setSendAtStr(e.target.value)} className="h-10" />
                    <p className="text-xs text-muted-foreground">{t("sendAtHint")}</p>
                </div>
            )}

            {isRec === "recurring" && (
                <div className="mt-2 space-y-4 border-t border-border pt-4">
                    <div className="space-y-2">
                        <Label htmlFor={`repeat-${type}`} className="font-medium">{t("repeatInterval")}</Label>
                        <Select value={type} onValueChange={setType}>
                            <SelectTrigger id={`repeat-${type}`} className="h-10 w-full">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="minutes">{t("repeatMinutes")}</SelectItem>
                                <SelectItem value="hours">{t("repeatHours")}</SelectItem>
                                <SelectItem value="days">{t("repeatDays")}</SelectItem>
                                <SelectItem value="cron">{t("repeatCron")}</SelectItem>
                            </SelectContent>
                        </Select>
                    </div>

                    {type === "minutes" && (
                        <div className="flex items-center gap-2">
                            <Label htmlFor={`mins-${type}`}>{t("every")}</Label>
                            <Input id={`mins-${type}`} type="number" min={1} value={mins} onChange={e => setMins(parseInt(e.target.value) || 1)} className="h-10 w-20" />
                            <Label htmlFor={`mins-${type}`}>{t("minutesUnit")}</Label>
                        </div>
                    )}

                    {type === "hours" && (
                        <div className="flex items-center gap-2">
                            <Label htmlFor={`hrs-${type}`}>{t("every")}</Label>
                            <Input id={`hrs-${type}`} type="number" min={1} value={hrs} onChange={e => setHrs(parseInt(e.target.value) || 1)} className="h-10 w-20" />
                            <Label htmlFor={`hrs-${type}`}>{t("hoursUnit")}</Label>
                        </div>
                    )}

                    {type === "days" && (
                        <div className="space-y-4">
                            <div className="space-y-2">
                                <Label>{t("selectDays")}</Label>
                                <div className="flex flex-wrap gap-x-4 gap-y-2">
                                    {weekDays.map(d => (
                                        <div key={d.id} className="flex items-center gap-2">
                                            <Checkbox
                                                id={`d-${d.id}-${type}`}
                                                checked={days.includes(d.id)}
                                                onCheckedChange={(c) => {
                                                    if (c) setDays([...days, d.id]);
                                                    else setDays(days.filter(x => x !== d.id));
                                                }}
                                            />
                                            <Label htmlFor={`d-${d.id}-${type}`} className="font-normal">{d.label}</Label>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="space-y-2 border-t border-border pt-2">
                                <Label htmlFor={`time-${type}`}>{t("timeOfDay")}</Label>
                                <Input id={`time-${type}`} type="time" value={sendTimeStr} onChange={e => setSendTimeStr(e.target.value)} className="h-10 w-32" />
                            </div>
                        </div>
                    )}

                    {type === "cron" && (
                        <div className="space-y-2">
                            <Label htmlFor={`cron-${type}`}>{t("cronExpression")}</Label>
                            <Input id={`cron-${type}`} value={cron} onChange={e => setCron(e.target.value)} placeholder="0 12 * * *" className="h-10 font-mono" />
                        </div>
                    )}

                    {type !== "days" && (
                        <p className="mt-2 text-xs text-muted-foreground">
                            {t("evalHint")}
                        </p>
                    )}
                </div>
            )}
        </div>
    );

    const typeFilters: { value: string; label: string }[] = [
        { value: "ALL", label: t("filterAll") },
        { value: "personal", label: t("personal") },
        { value: "group", label: t("group") },
        { value: "newsletter", label: t("newsletter") },
        { value: "recurring", label: t("recurring") },
    ];

    const statusFilters: { value: string; label: string }[] = [
        { value: "ALL", label: t("filterAll") },
        { value: "SENT", label: t("sentBadge") },
        { value: "FAILED", label: t("failedBadge") },
    ];

    const statusLabel = (status: string) =>
        status === "SENT" ? t("sentBadge") : status === "FAILED" ? t("failedBadge") : t("pendingBadge");

    const isFiltered = query.q !== "" || query.type !== "ALL" || query.status !== "ALL";
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const rangeStart = total === 0 ? 0 : (query.page - 1) * PAGE_SIZE + 1;
    const rangeEnd = Math.min(query.page * PAGE_SIZE, total);

    const resetFilters = () => {
        setSearchInput("");
        setQuery({ q: "", type: "ALL", status: "ALL", sort: "nearest", page: 1 });
    };

    const changeTab = (tab: string) => {
        setActiveTab(tab);
        setQuery(prev => ({ ...prev, page: 1, status: "ALL", sort: tab === "history" ? "furthest" : "nearest" }));
    };

    return (
        <SessionGuard>
            <div className="mx-auto max-w-5xl space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
                            <CalendarClock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                            {t("title")}
                        </h1>
                        <p className="mt-1 text-sm text-muted-foreground">
                            {selectedSessionId ? t("subtitle") : t("selectSessionHint")}
                        </p>
                    </div>

                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            className="h-11 flex-1 sm:h-9 sm:flex-none"
                            onClick={refresh}
                            disabled={loading || !selectedSessionId}
                            aria-label={tCommon("refresh")}
                        >
                            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                            <span className="sm:hidden">{tCommon("refresh")}</span>
                        </Button>
                        <Button className="h-11 flex-1 sm:h-9 sm:flex-none" onClick={() => setShowForm(!showForm)} disabled={!selectedSessionId}>
                            <Plus className="h-4 w-4" />
                            {t("buttonSchedule")}
                        </Button>
                    </div>
                </div>

                <div className="space-y-3 border-y border-border py-3">
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <Input
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder={t("searchPlaceholder")}
                                aria-label={t("searchPlaceholder")}
                                className="h-11 pl-9 sm:h-9"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <Label htmlFor="scheduler-sort" className="shrink-0 text-xs text-muted-foreground">
                                {tCommon("sortBy")}
                            </Label>
                            <Select value={query.sort} onValueChange={(v) => setQuery(prev => ({ ...prev, sort: v as SortKey, page: 1 }))}>
                                <SelectTrigger id="scheduler-sort" className="h-11 w-full sm:h-9 sm:w-[190px]">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="nearest">{t("sortNearest")}</SelectItem>
                                    <SelectItem value="furthest">{t("sortFurthest")}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="flex items-center gap-2">
                        <span className="w-12 shrink-0 text-xs text-muted-foreground sm:w-auto">{t("filterType")}</span>
                        <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 no-scrollbar sm:flex-wrap sm:overflow-visible">
                            {typeFilters.map(f => (
                                <FilterChip
                                    key={f.value}
                                    active={query.type === f.value}
                                    onClick={() => setQuery(prev => ({ ...prev, type: f.value, page: 1 }))}
                                >
                                    {f.label}
                                </FilterChip>
                            ))}
                        </div>
                    </div>

                    {activeTab === "history" && (
                        <div className="flex items-center gap-2">
                            <span className="w-12 shrink-0 text-xs text-muted-foreground sm:w-auto">{t("filterStatus")}</span>
                            <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 no-scrollbar sm:flex-wrap sm:overflow-visible">
                                {statusFilters.map(f => (
                                    <FilterChip
                                        key={f.value}
                                        active={query.status === f.value}
                                        onClick={() => setQuery(prev => ({ ...prev, status: f.value, page: 1 }))}
                                    >
                                        {f.label}
                                    </FilterChip>
                                ))}
                            </div>
                        </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <p className="text-xs text-muted-foreground tnum">
                            {loading ? tCommon("loading") : t("resultCount", { total })}
                        </p>
                        {isFiltered && (
                            <Button variant="ghost" size="sm" className="h-11 px-2 text-xs sm:h-8" onClick={resetFilters}>
                                {t("resetFilters")}
                            </Button>
                        )}
                    </div>
                </div>

                {showForm && (
                    <div className="rounded-lg border border-border bg-card">
                        <div className="flex items-center justify-between border-b border-border px-3 py-2.5 sm:px-4">
                            <h2 className="text-sm font-medium">{t("newSchedule")}</h2>
                            <Button variant="ghost" size="icon" className="h-11 w-11 sm:h-8 sm:w-8" onClick={() => setShowForm(false)} aria-label={tCommon("close")}>
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                        <div className="space-y-4 p-3 sm:p-4">
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label>{t("recipientJid")}</Label>
                                    <RadioGroup value={newJidType} onValueChange={setNewJidType} className="flex flex-wrap gap-4">
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem value="personal" id="new-personal" />
                                            <Label htmlFor="new-personal" className="cursor-pointer font-normal">{t("personal")}</Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem value="group" id="new-group" />
                                            <Label htmlFor="new-group" className="cursor-pointer font-normal">{t("group")}</Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem value="newsletter" id="new-newsletter" />
                                            <Label htmlFor="new-newsletter" className="cursor-pointer font-normal">{t("newsletter")}</Label>
                                        </div>
                                    </RadioGroup>
                                </div>
                                <Input
                                    value={newJid}
                                    onChange={e => setNewJid(e.target.value)}
                                    aria-label={t("recipientJid")}
                                    placeholder={newJidType === 'group' ? t("placeholderGroup") : newJidType === 'newsletter' ? t("placeholderNewsletter") : t("placeholderPersonal")}
                                    className="h-10 font-mono"
                                />
                            </div>

                            {renderRecurrenceForm(
                                isRecurring, setIsRecurring,
                                recurrenceType, setRecurrenceType,
                                recurringMinutes, setRecurringMinutes,
                                recurringHours, setRecurringHours,
                                recurringDays, setRecurringDays,
                                customCron, setCustomCron,
                                newSendAt, setNewSendAt,
                                newSendTime, setNewSendTime
                            )}

                            <div className="mt-4 space-y-2">
                                <Label htmlFor="new-content">{t("messageOptional")}</Label>
                                <Textarea id="new-content" value={newContent} onChange={e => setNewContent(e.target.value)} placeholder={t("messagePlaceholder")} className="min-h-24" />
                            </div>

                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="new-media-url">{t("mediaUrlOptional")}</Label>
                                    <Input id="new-media-url" value={newMediaUrl} onChange={e => setNewMediaUrl(e.target.value)} placeholder="https://..." className="h-10" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="new-media-type">{t("mediaType")}</Label>
                                    <Select value={newMediaType} onValueChange={setNewMediaType}>
                                        <SelectTrigger id="new-media-type" className="h-10 w-full"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="image">{t("mediaImage")}</SelectItem>
                                            <SelectItem value="video">{t("mediaVideo")}</SelectItem>
                                            <SelectItem value="document">{t("mediaDocument")}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                            <div className="mt-4 flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                                <Button variant="ghost" className="h-11 sm:h-9" onClick={() => setShowForm(false)}>{tCommon("cancel")}</Button>
                                <Button className="h-11 sm:h-9" onClick={handleSaveSchedule} disabled={(!newContent && !newMediaUrl) || !newJid}>
                                    {t("buttonSchedule")}
                                </Button>
                            </div>
                        </div>
                    </div>
                )}

                <div>
                    <div role="group" aria-label={t("title")} className="mb-3 grid grid-cols-2 gap-1 rounded-md border border-border p-1">
                        <button
                            type="button"
                            aria-pressed={activeTab === "pending"}
                            onClick={() => changeTab("pending")}
                            className={cn(
                                "flex h-11 items-center justify-center gap-2 rounded-sm text-sm transition-colors sm:h-9",
                                activeTab === "pending" ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                            )}
                        >
                            <span className={activeTab === "pending" ? "led led-live" : "led led-idle"} aria-hidden="true" />
                            {t("pendingQueue")}
                        </button>
                        <button
                            type="button"
                            aria-pressed={activeTab === "history"}
                            onClick={() => changeTab("history")}
                            className={cn(
                                "flex h-11 items-center justify-center gap-2 rounded-sm text-sm transition-colors sm:h-9",
                                activeTab === "history" ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                            )}
                        >
                            <span className={activeTab === "history" ? "led led-live" : "led led-idle"} aria-hidden="true" />
                            {t("historyLogs")}
                        </button>
                    </div>

                    {loading && messages.length === 0 ? (
                        <div className="space-y-px" aria-busy="true">
                            {[0, 1, 2, 3].map(i => <div key={i} className="h-20 border-b border-border bg-muted/40" />)}
                        </div>
                    ) : messages.length === 0 ? (
                        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-4 py-12 text-center">
                            <span className="led led-idle" aria-hidden="true" />
                            <h2 className="text-base font-medium">
                                {isFiltered ? t("noResults") : activeTab === "pending" ? t("noPending") : t("noHistory")}
                            </h2>
                            <p className="max-w-sm text-sm text-muted-foreground">
                                {isFiltered ? t("noResultsDesc") : activeTab === "pending" ? t("noPendingDesc") : t("noHistoryDesc")}
                            </p>
                            {isFiltered ? (
                                <Button variant="outline" className="h-11 sm:h-9" onClick={resetFilters}>{t("resetFilters")}</Button>
                            ) : activeTab === "pending" ? (
                                <Button variant="outline" className="h-11 sm:h-9" onClick={() => setShowForm(true)} disabled={!selectedSessionId}>
                                    <Plus className="h-4 w-4" /> {t("buttonSchedule")}
                                </Button>
                            ) : null}
                        </div>
                    ) : (
                        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                            {messages.map(msg => (
                                <li key={msg.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
                                    <div className="min-w-0 space-y-1.5">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <StatusTag status={msg.status} label={statusLabel(msg.status)} />
                                            <span className="break-all font-mono text-xs text-muted-foreground tnum">{msg.jid.split('@')[0]}</span>
                                            {msg.jid.includes("@g.us") && (
                                                <span className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">{t("groupBadge")}</span>
                                            )}
                                            {msg.jid.includes("@newsletter") && (
                                                <span className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">{t("channelBadge")}</span>
                                            )}
                                            {msg.cronExpression && (
                                                <span className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">{t("recurringBadge")}</span>
                                            )}
                                        </div>
                                        <p className="line-clamp-2 break-words text-sm">
                                            {msg.content || <span className="text-muted-foreground">{t("mediaOnly")}</span>}
                                        </p>
                                        <p className="text-xs text-muted-foreground tnum">
                                            {activeTab === "history"
                                                ? t("processed", { time: moment(msg.sendAt).tz(systemTimezone).format('YYYY-MM-DD HH:mm:ss') })
                                                : t("nextRun", { time: moment(msg.sendAt).tz(systemTimezone).format('YYYY-MM-DD HH:mm:ss') })}
                                        </p>
                                    </div>
                                    <div className="-mr-1 flex shrink-0 items-center gap-1">
                                        {activeTab === "pending" && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-11 w-11 text-muted-foreground sm:h-9 sm:w-9"
                                                onClick={() => handleEdit(msg)}
                                                aria-label={`${tCommon("edit")} ${msg.jid.split('@')[0]}`}
                                            >
                                                <Pencil className="h-4 w-4" />
                                            </Button>
                                        )}
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-11 w-11 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-9 sm:w-9"
                                            onClick={() => setDeleteId(msg.id)}
                                            aria-label={`${tCommon("delete")} ${msg.jid.split('@')[0]}`}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}

                    {total > PAGE_SIZE && (
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                            <p className="text-xs text-muted-foreground tnum">
                                {t("pageRange", { from: rangeStart, to: rangeEnd, total })} · {t("pageOf", { page: query.page, pages: totalPages })}
                            </p>
                            <div className="flex items-center gap-2">
                                <Button
                                    variant="outline"
                                    className="h-11 sm:h-9"
                                    disabled={query.page <= 1 || loading}
                                    onClick={() => setQuery(prev => ({ ...prev, page: prev.page - 1 }))}
                                >
                                    {tCommon("previous")}
                                </Button>
                                <Button
                                    variant="outline"
                                    className="h-11 sm:h-9"
                                    disabled={query.page >= totalPages || loading}
                                    onClick={() => setQuery(prev => ({ ...prev, page: prev.page + 1 }))}
                                >
                                    {tCommon("next")}
                                </Button>
                            </div>
                        </div>
                    )}
                </div>

                <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>{t("deleteRecordTitle")}</AlertDialogTitle>
                            <AlertDialogDescription>{t("deleteRecordDesc")}</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                            <AlertDialogAction onClick={confirmDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{tCommon("delete")}</AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>

                <Dialog open={isEditOpen} onOpenChange={o => !o && setIsEditOpen(false)}>
                    <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
                        <DialogHeader>
                            <DialogTitle>{t("editSchedule")}</DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <Label>{t("recipientJid")}</Label>
                                    <RadioGroup value={editJidType} onValueChange={setEditJidType} className="flex flex-wrap gap-4">
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem value="personal" id="edit-personal" />
                                            <Label htmlFor="edit-personal" className="cursor-pointer font-normal">{t("personal")}</Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem value="group" id="edit-group" />
                                            <Label htmlFor="edit-group" className="cursor-pointer font-normal">{t("group")}</Label>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <RadioGroupItem value="newsletter" id="edit-newsletter" />
                                            <Label htmlFor="edit-newsletter" className="cursor-pointer font-normal">{t("newsletter")}</Label>
                                        </div>
                                    </RadioGroup>
                                </div>
                                <Input
                                    value={editJid}
                                    onChange={e => setEditJid(e.target.value)}
                                    aria-label={t("recipientJid")}
                                    placeholder={editJidType === 'group' ? t("placeholderGroup") : editJidType === 'newsletter' ? t("placeholderNewsletter") : t("placeholderPersonal")}
                                    className="h-10 font-mono"
                                />
                            </div>

                            {renderRecurrenceForm(
                                editIsRecurring, setEditIsRecurring,
                                editRecurrenceType, setEditRecurrenceType,
                                editRecurringMinutes, setEditRecurringMinutes,
                                editRecurringHours, setEditRecurringHours,
                                editRecurringDays, setEditRecurringDays,
                                editCustomCron, setEditCustomCron,
                                editSendAt, setEditSendAt,
                                editSendTime, setEditSendTime
                            )}

                            <div className="mt-4 space-y-2">
                                <Label htmlFor="edit-content">{t("messageOptional")}</Label>
                                <Textarea id="edit-content" value={editContent} onChange={e => setEditContent(e.target.value)} className="min-h-24" />
                            </div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="edit-media-url">{t("mediaUrlOptional")}</Label>
                                    <Input id="edit-media-url" value={editMediaUrl} onChange={e => setEditMediaUrl(e.target.value)} className="h-10" />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="edit-media-type">{t("mediaType")}</Label>
                                    <Select value={editMediaType} onValueChange={setEditMediaType}>
                                        <SelectTrigger id="edit-media-type" className="h-10 w-full"><SelectValue /></SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="image">{t("mediaImage")}</SelectItem>
                                            <SelectItem value="video">{t("mediaVideo")}</SelectItem>
                                            <SelectItem value="document">{t("mediaDocument")}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="ghost" onClick={() => setIsEditOpen(false)}>{tCommon("cancel")}</Button>
                            <Button onClick={handleUpdateSchedule} disabled={(!editContent && !editMediaUrl) || !editJid}>{t("saveChanges")}</Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </SessionGuard>
    );
}
