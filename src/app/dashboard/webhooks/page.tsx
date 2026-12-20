"use client";

import { useState, useEffect, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Trash2, Plus, Copy, RefreshCw, Webhook, Key, Eye, EyeOff, Play, History, Loader2, Search } from "lucide-react";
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
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";

import { SessionGuard } from "@/components/dashboard/session-guard";
import WebhookLogDialog from "@/components/dashboard/webhook-log-dialog";
import { cn } from "@/lib/utils";

interface WebhookConfig {
    id: string;
    name: string;
    url: string;
    secret?: string;
    sessionId?: string;
    events: string[];
    isActive: boolean;
    createdAt: string;
}

import { useTranslations } from "next-intl";
import { useSession } from "@/components/dashboard/session-provider";

interface EventDef {
    id: string;
    labelKey: "events.messageReceived" | "events.messageSent" | "events.messageStatus" | "events.connectionUpdate" | "events.groupUpdate" | "events.groupParticipant" | "events.contactUpdate" | "events.statusUpdate" | "events.messageEdited" | "events.messageDeleted";
    descKey: "events.messageReceivedDesc" | "events.messageSentDesc" | "events.messageStatusDesc" | "events.connectionUpdateDesc" | "events.groupUpdateDesc" | "events.groupParticipantDesc" | "events.contactUpdateDesc" | "events.statusUpdateDesc" | "events.messageEditedDesc" | "events.messageDeletedDesc";
}

const AVAILABLE_EVENTS: EventDef[] = [
    { id: "message.received", labelKey: "events.messageReceived", descKey: "events.messageReceivedDesc" },
    { id: "message.sent", labelKey: "events.messageSent", descKey: "events.messageSentDesc" },
    { id: "message.status", labelKey: "events.messageStatus", descKey: "events.messageStatusDesc" },
    { id: "connection.update", labelKey: "events.connectionUpdate", descKey: "events.connectionUpdateDesc" },
    { id: "group.update", labelKey: "events.groupUpdate", descKey: "events.groupUpdateDesc" },
    { id: "group.participant", labelKey: "events.groupParticipant", descKey: "events.groupParticipantDesc" },
    { id: "contact.update", labelKey: "events.contactUpdate", descKey: "events.contactUpdateDesc" },
    { id: "status.update", labelKey: "events.statusUpdate", descKey: "events.statusUpdateDesc" },
    { id: "message.edited", labelKey: "events.messageEdited", descKey: "events.messageEditedDesc" },
    { id: "message.deleted", labelKey: "events.messageDeleted", descKey: "events.messageDeletedDesc" },
];

const switchClass = "h-6 w-11 rounded-md [&>span]:size-5 [&>span]:rounded-sm";

export default function WebhooksPage() {
    const t = useTranslations("webhooks");
    const tCommon = useTranslations("common");
    const { sessionId, sessions } = useSession();
    const [webhooks, setWebhooks] = useState<WebhookConfig[]>([]);
    const [apiKey, setApiKey] = useState<string | null>(null);
    const [showApiKey, setShowApiKey] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [showRegenConfirm, setShowRegenConfirm] = useState(false);

    // New webhook form
    const [showNewForm, setShowNewForm] = useState(false);
    const [newName, setNewName] = useState("");
    const [newUrl, setNewUrl] = useState("");
    const [newSecret, setNewSecret] = useState("");
    const [newEvents, setNewEvents] = useState<string[]>(["message.received", "message.sent"]);

    // List search + status filter
    const [searchQuery, setSearchQuery] = useState("");
    const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

    // Testing state
    const [testingId, setTestingId] = useState<string | null>(null);
    const [testResults, setTestResults] = useState<Record<string, any>>({});

    // Log viewer state
    const [logDialogId, setLogDialogId] = useState<string | null>(null);
    const [logDialogName, setLogDialogName] = useState("");
    const [logDialogSessionId, setLogDialogSessionId] = useState("");

    useEffect(() => {
        if (sessions.length > 0) {
            fetchWebhooks();
        }
        fetchApiKey();
    }, [sessionId, sessions]);

    const fetchWebhooks = async () => {
        setLoading(true);
        setLoadError(false);
        try {
            const res = await fetch(`/api/webhooks/${sessionId}`);
            if (res.ok) {
                const responseData = await res.json();
                const data = responseData?.data || [];
                const currentSession = sessions.find(s => s.sessionId === sessionId);
                const currentSessionCuid = currentSession?.id;

                const filtered = data.filter((w: WebhookConfig) =>
                    w.sessionId === sessionId ||
                    w.sessionId === currentSessionCuid ||
                    !w.sessionId
                );
                setWebhooks(filtered);
            } else {
                setLoadError(true);
            }
        } catch (error) {
            console.error("Failed to fetch webhooks", error);
            setLoadError(true);
        } finally {
            setLoading(false);
        }
    };

    const fetchApiKey = async () => {
        try {
            const res = await fetch("/api/user/api-key");
            if (res.ok) {
                const data = await res.json();
                setApiKey(data?.data?.apiKey);
            }
        } catch (error) {
            console.error("Failed to fetch API key", error);
        }
    };

    const generateNewApiKey = async () => {
        try {
            const res = await fetch("/api/user/api-key", { method: "POST" });
            if (res.ok) {
                const data = await res.json();
                setApiKey(data?.data?.apiKey);
                toast.success(t("toastKeyGenerated"));
            }
        } catch (error) {
            toast.error(t("toastKeyFailed"));
        }
    };

    const handleTestWebhook = async (webhook: WebhookConfig) => {
        setTestingId(webhook.id);
        setTestResults(prev => ({ ...prev, [webhook.id]: { testing: true } }));
        try {
            const targetSessionId = webhook.sessionId || sessionId;
            const res = await fetch(`/api/webhooks/${targetSessionId}/${webhook.id}/test`, { method: "POST" });
            const data = await res.json();
            setTestResults(prev => ({ ...prev, [webhook.id]: data?.data || { success: false, error: "No response" } }));
            if (data?.data?.success) {
                toast.success(t("toastTestSuccess"));
            } else {
                toast.error(t("toastTestFailed", { error: data?.data?.error || "Unknown error" }));
            }
        } catch (error: any) {
            setTestResults(prev => ({ ...prev, [webhook.id]: { success: false, error: error.message } }));
            toast.error(t("toastTestError"));
        } finally {
            setTestingId(null);
        }
    };

    const openLogDialog = (webhook: WebhookConfig) => {
        const targetSessionId = webhook.sessionId || sessionId || "";
        setLogDialogId(webhook.id);
        setLogDialogName(webhook.name);
        setLogDialogSessionId(targetSessionId);
    };

    const closeLogDialog = () => {
        setLogDialogId(null);
        setLogDialogName("");
        setLogDialogSessionId("");
    };

    // Edit state
    const [editingId, setEditingId] = useState<string | null>(null);
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [editName, setEditName] = useState("");
    const [editUrl, setEditUrl] = useState("");
    const [editSecret, setEditSecret] = useState("");
    const [editEvents, setEditEvents] = useState<string[]>([]);

    const handleEdit = (webhook: WebhookConfig) => {
        setEditingId(webhook.id);
        setEditName(webhook.name);
        setEditUrl(webhook.url);
        setEditSecret(webhook.secret || "");
        setEditEvents(webhook.events);
        setIsEditOpen(true);
    };

    const handleSaveWebhook = async () => {
        if (!newName || !newUrl || newEvents.length === 0) {
            toast.error(t("toastRequired"));
            return;
        }
        if (!sessionId) {
            toast.error(t("toastNoSession"));
            return;
        }
        try {
            const payload: any = { name: newName, url: newUrl, events: newEvents };
            if (newSecret) payload.secret = newSecret;
            const res = await fetch(`/api/webhooks/${sessionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                toast.success(t("toastCreated"));
                setShowNewForm(false);
                setNewName("");
                setNewUrl("");
                setNewSecret("");
                setNewEvents(["message.received", "message.sent"]);
                fetchWebhooks();
            } else {
                toast.error(t("toastCreateFailed"));
            }
        } catch (error) {
            toast.error(tCommon("error"));
        }
    };

    const handleUpdateWebhook = async () => {
        if (!editName || !editUrl || editEvents.length === 0) {
            toast.error(t("toastRequired"));
            return;
        }
        if (!sessionId || !editingId) return;
        try {
            const webhook = webhooks.find(w => w.id === editingId);
            const targetSessionId = webhook?.sessionId || sessionId;
            const payload: any = { name: editName, url: editUrl, events: editEvents };
            if (editSecret) payload.secret = editSecret;
            const res = await fetch(`/api/webhooks/${targetSessionId}/${editingId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                toast.success(t("toastUpdated"));
                setIsEditOpen(false);
                setEditingId(null);
                fetchWebhooks();
            } else {
                toast.error(t("toastUpdateFailed"));
            }
        } catch (error) {
            toast.error(tCommon("error"));
        }
    };

    const toggleWebhookActive = async (id: string, isActive: boolean) => {
        try {
            const webhook = webhooks.find(w => w.id === id);
            const targetSessionId = webhook?.sessionId || sessionId;
            await fetch(`/api/webhooks/${targetSessionId}/${id}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isActive })
            });
            setWebhooks(webhooks.map(w => w.id === id ? { ...w, isActive } : w));
        } catch (error) {
            toast.error(t("toastUpdateFailed"));
        }
    };

    const toggleEventForWebhook = async (webhookId: string, eventId: string) => {
        const webhook = webhooks.find(w => w.id === webhookId);
        if (!webhook) return;
        const newEvents = webhook.events.includes(eventId)
            ? webhook.events.filter(e => e !== eventId)
            : [...webhook.events, eventId];
        const targetSessionId = webhook.sessionId || sessionId;
        try {
            await fetch(`/api/webhooks/${targetSessionId}/${webhookId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ events: newEvents })
            });
            setWebhooks(webhooks.map(w => w.id === webhookId ? { ...w, events: newEvents } : w));
        } catch (error) {
            toast.error(t("toastEventsFailed"));
        }
    };

    const [deleteId, setDeleteId] = useState<string | null>(null);

    const deleteWebhook = async (id: string) => {
        setDeleteId(id);
    };

    const confirmDelete = async () => {
        if (!deleteId) return;
        try {
            const webhook = webhooks.find(w => w.id === deleteId);
            const targetSessionId = webhook?.sessionId || sessionId;
            await fetch(`/api/webhooks/${targetSessionId}/${deleteId}`, { method: "DELETE" });
            setWebhooks(webhooks.filter(w => w.id !== deleteId));
            toast.success(t("toastDeleted"));
        } catch (error) {
            toast.error(t("toastDeleteFailed"));
        } finally {
            setDeleteId(null);
        }
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        toast.success(tCommon("copied"));
    };

    const hasFilters = searchQuery.trim().length > 0 || statusFilter !== "all";
    const filteredWebhooks = useMemo(() => {
        const q = searchQuery.trim().toLowerCase();
        return webhooks.filter((w) => {
            if (statusFilter === "active" && !w.isActive) return false;
            if (statusFilter === "inactive" && w.isActive) return false;
            if (!q) return true;
            return w.name.toLowerCase().includes(q) || w.url.toLowerCase().includes(q);
        });
    }, [webhooks, searchQuery, statusFilter]);

    const resetFilters = () => {
        setSearchQuery("");
        setStatusFilter("all");
    };

    const statusFilters: { key: "all" | "active" | "inactive"; label: string }[] = [
        { key: "all", label: t("filterAll") },
        { key: "active", label: t("filterActive") },
        { key: "inactive", label: t("filterInactive") },
    ];

    const chipBase = "h-11 sm:h-7 px-2.5 text-xs rounded-sm border transition-colors duration-150";

    return (
        <div className="space-y-4 max-w-5xl mx-auto">
            <div>
                <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
            </div>

            {/* API Key Section */}
            <section className="border border-border rounded-lg bg-card p-3 sm:p-4 space-y-3">
                <div className="flex items-start gap-2">
                    <Key className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                        <h2 className="text-base font-semibold text-foreground">{t("apiKeyCardTitle")}</h2>
                        <p className="text-sm text-muted-foreground">{t("apiKeyCardDesc")}</p>
                    </div>
                </div>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                    <div className="flex-1 min-w-0 bg-muted border border-border rounded-md px-2.5 py-2 font-mono text-xs overflow-x-auto styled-scrollbar">
                        {apiKey ? (
                            showApiKey ? apiKey : "••••••••••••••••••••••••••••••••"
                        ) : (
                            <span className="text-muted-foreground font-sans">{t("noApiKey")}</span>
                        )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                        {apiKey && (
                            <>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-11 w-11 sm:h-9 sm:w-9 text-muted-foreground"
                                    onClick={() => setShowApiKey(!showApiKey)}
                                    aria-label={showApiKey ? tCommon("close") : tCommon("view")}
                                >
                                    {showApiKey ? <EyeOff className="h-4 w-4" aria-hidden="true" /> : <Eye className="h-4 w-4" aria-hidden="true" />}
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-11 w-11 sm:h-9 sm:w-9 text-muted-foreground"
                                    onClick={() => copyToClipboard(apiKey)}
                                    aria-label={tCommon("copy")}
                                >
                                    <Copy className="h-4 w-4" aria-hidden="true" />
                                </Button>
                            </>
                        )}
                        <Button
                            variant="outline"
                            className="shadow-none rounded-md h-11 sm:h-9"
                            onClick={() => {
                                if (apiKey) setShowRegenConfirm(true);
                                else generateNewApiKey();
                            }}
                        >
                            <RefreshCw className="h-4 w-4" aria-hidden="true" />
                            {apiKey ? t("regenerateKey") : t("generateKey")}
                        </Button>
                    </div>
                </div>
                {apiKey && (
                    <p className="text-xs text-muted-foreground">
                        {t("curlExample")}:{" "}
                        <code className="font-mono bg-muted border border-border rounded-sm px-1.5 py-0.5 break-all">
                            curl -H &quot;X-API-Key: ***&quot; http://your-server/api/sessions
                        </code>
                    </p>
                )}

                <AlertDialog open={showRegenConfirm} onOpenChange={setShowRegenConfirm}>
                    <AlertDialogContent>
                        <AlertDialogHeader>
                            <AlertDialogTitle>{t("regenKeyTitle")}</AlertDialogTitle>
                            <AlertDialogDescription>
                                {t("regenConfirmDesc")}
                            </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                            <AlertDialogCancel className="shadow-none rounded-md h-11 sm:h-9">{tCommon("cancel")}</AlertDialogCancel>
                            <AlertDialogAction
                                onClick={() => { setShowRegenConfirm(false); generateNewApiKey(); }}
                                className="shadow-none rounded-md h-11 sm:h-9 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                            >
                                {t("regenerateKey")}
                            </AlertDialogAction>
                        </AlertDialogFooter>
                    </AlertDialogContent>
                </AlertDialog>
            </section>

            {/* Webhooks Section */}
            <SessionGuard>
                <section className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
                                <Webhook className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                {t("sectionTitle")}
                            </h2>
                            <p className="text-sm text-muted-foreground mt-1">{t("sectionDescription")}</p>
                        </div>
                        <Button
                            className="shadow-none rounded-md h-11 sm:h-9 shrink-0"
                            onClick={() => {
                                setNewName("");
                                setNewUrl("");
                                setNewSecret("");
                                setNewEvents(["message.received", "message.sent"]);
                                setShowNewForm(!showNewForm);
                            }}
                        >
                            <Plus className="h-4 w-4" aria-hidden="true" />
                            {t("addWebhook")}
                        </Button>
                    </div>

                    {showNewForm && (
                        <div className="border border-border rounded-lg bg-card p-3 sm:p-4 space-y-4">
                            <h3 className="text-base font-semibold text-foreground">{t("addNewWebhook")}</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div className="space-y-1.5">
                                    <Label htmlFor="webhook-name">{t("nameLabel")}</Label>
                                    <Input
                                        id="webhook-name"
                                        placeholder={t("namePlaceholder")}
                                        value={newName}
                                        onChange={(e) => setNewName(e.target.value)}
                                        className="h-11 sm:h-9"
                                    />
                                </div>
                                <div className="space-y-1.5">
                                    <Label htmlFor="webhook-url">{t("webhookUrl")}</Label>
                                    <Input
                                        id="webhook-url"
                                        placeholder="https://example.com/webhook"
                                        value={newUrl}
                                        onChange={(e) => setNewUrl(e.target.value)}
                                        className="h-11 sm:h-9 font-mono text-xs"
                                    />
                                </div>
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="webhook-secret">{t("secretKey")}</Label>
                                <Input
                                    id="webhook-secret"
                                    placeholder={t("secretPlaceholder")}
                                    value={newSecret}
                                    onChange={(e) => setNewSecret(e.target.value)}
                                    className="h-11 sm:h-9 font-mono text-xs"
                                />
                            </div>
                            <div className="space-y-2">
                                <span className="block text-xs text-muted-foreground">{t("eventsLabel")}</span>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                    {AVAILABLE_EVENTS.map(event => (
                                        <div key={event.id} className="flex items-start gap-2 p-2.5 rounded-md border border-border">
                                            <Switch
                                                id={`new-event-${event.id}`}
                                                className={switchClass}
                                                checked={newEvents.includes(event.id)}
                                                onCheckedChange={(checked) => {
                                                    if (checked) setNewEvents([...newEvents, event.id]);
                                                    else setNewEvents(newEvents.filter(e => e !== event.id));
                                                }}
                                            />
                                            <Label htmlFor={`new-event-${event.id}`} className="cursor-pointer">
                                                <span className="block text-sm font-medium text-foreground">{t(event.labelKey)}</span>
                                                <span className="block text-xs font-normal text-muted-foreground">{t(event.descKey)}</span>
                                            </Label>
                                        </div>
                                    ))}
                                </div>
                            </div>
                            <div className="flex flex-wrap gap-2 justify-end">
                                <Button variant="ghost" className="h-11 sm:h-9 rounded-md" onClick={() => setShowNewForm(false)}>{tCommon("cancel")}</Button>
                                <Button className="shadow-none h-11 sm:h-9 rounded-md" onClick={handleSaveWebhook}>{t("addWebhook")}</Button>
                            </div>
                        </div>
                    )}

                    {/* Search + status filter */}
                    <div className="flex flex-col sm:flex-row gap-2">
                        <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                            <Input
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                placeholder={t("searchPlaceholder")}
                                aria-label={t("searchPlaceholder")}
                                className="h-11 sm:h-9 pl-9 text-sm"
                            />
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                            {statusFilters.map((f) => {
                                const active = statusFilter === f.key;
                                return (
                                    <button
                                        key={f.key}
                                        type="button"
                                        onClick={() => setStatusFilter(f.key)}
                                        aria-pressed={active}
                                        className={cn(
                                            chipBase,
                                            active
                                                ? "bg-secondary text-foreground border-border font-medium"
                                                : "bg-card text-muted-foreground border-border hover:text-foreground"
                                        )}
                                    >
                                        {f.label}
                                    </button>
                                );
                            })}
                            {hasFilters && (
                                <Button variant="ghost" size="sm" className="h-11 sm:h-8 px-2 text-xs text-muted-foreground" onClick={resetFilters}>
                                    {t("resetFilters")}
                                </Button>
                            )}
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex items-center gap-2 text-sm text-muted-foreground py-8 justify-center">
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            {tCommon("loading")}
                        </div>
                    ) : loadError ? (
                        <div className="border border-border rounded-lg bg-card py-12 px-4 text-center space-y-3">
                            <p className="text-sm text-muted-foreground">{t("loadFailed")}</p>
                            <Button variant="outline" size="sm" className="shadow-none rounded-md h-11 sm:h-9" onClick={fetchWebhooks}>
                                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                                {tCommon("refresh")}
                            </Button>
                        </div>
                    ) : webhooks.length === 0 ? (
                        <div className="border border-border rounded-lg bg-card py-12 px-4 text-center">
                            <p className="text-sm text-muted-foreground">{t("empty")}</p>
                        </div>
                    ) : filteredWebhooks.length === 0 ? (
                        <div className="border border-border rounded-lg bg-card py-12 px-4 text-center space-y-3">
                            <p className="text-sm text-muted-foreground">{t("noMatches")}</p>
                            <Button variant="outline" size="sm" className="shadow-none rounded-md h-11 sm:h-9" onClick={resetFilters}>
                                {t("resetFilters")}
                            </Button>
                        </div>
                    ) : (
                        filteredWebhooks.map((webhook) => {
                            const isTesting = testingId === webhook.id;
                            const testResult = testResults[webhook.id];

                            return (
                                <article key={webhook.id} className="border border-border rounded-lg bg-card p-3 sm:p-4 space-y-3">
                                    {/* Header */}
                                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className={cn("led", webhook.isActive ? "led-live" : "led-idle")} aria-hidden="true" />
                                                <h3 className="text-sm font-medium text-foreground truncate">{webhook.name}</h3>
                                                <span className="text-xs text-muted-foreground">
                                                    {webhook.isActive ? t("activeLabel") : t("inactiveLabel")}
                                                </span>
                                                {webhook.sessionId && (
                                                    <span className="text-xs font-mono text-muted-foreground border border-border rounded-sm px-1.5 py-0.5">
                                                        {webhook.sessionId}
                                                    </span>
                                                )}
                                            </div>
                                            <p className="text-xs text-muted-foreground font-mono break-all">{webhook.url}</p>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            <Switch
                                                aria-label={webhook.name}
                                                className={switchClass}
                                                checked={webhook.isActive}
                                                onCheckedChange={(checked) => toggleWebhookActive(webhook.id, checked)}
                                            />
                                            <Button variant="ghost" size="sm" className="h-11 sm:h-8 rounded-md" onClick={() => handleEdit(webhook)}>
                                                {tCommon("edit")}
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-11 w-11 sm:h-8 sm:w-8"
                                                onClick={() => deleteWebhook(webhook.id)}
                                                aria-label={`${tCommon("delete")}: ${webhook.name}`}
                                            >
                                                <Trash2 className="h-4 w-4 text-destructive" aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Event Toggles */}
                                    <div className="space-y-1.5">
                                        <span className="block text-xs text-muted-foreground">{t("eventsToggleHint")}</span>
                                        <div className="flex flex-wrap gap-1.5">
                                            {AVAILABLE_EVENTS.map(event => {
                                                const on = webhook.events.includes(event.id);
                                                return (
                                                    <button
                                                        key={event.id}
                                                        type="button"
                                                        aria-pressed={on}
                                                        onClick={() => toggleEventForWebhook(webhook.id, event.id)}
                                                        className={cn(
                                                            "h-11 sm:h-7 px-2.5 text-xs rounded-sm border transition-colors duration-150",
                                                            on
                                                                ? "bg-secondary text-foreground border-border font-medium"
                                                                : "bg-card text-muted-foreground border-border hover:text-foreground"
                                                        )}
                                                    >
                                                        {on && <span className="led led-live mr-1.5 align-middle" aria-hidden="true" />}
                                                        {t(event.labelKey)}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* Test & Logs Buttons */}
                                    <div className="flex flex-wrap items-center gap-2">
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="shadow-none rounded-md h-11 sm:h-8"
                                            onClick={() => handleTestWebhook(webhook)}
                                            disabled={isTesting}
                                        >
                                            {isTesting ? (
                                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                            ) : (
                                                <Play className="h-4 w-4" aria-hidden="true" />
                                            )}
                                            {t("testButton")}
                                        </Button>
                                        <Button
                                            variant="outline"
                                            size="sm"
                                            className="shadow-none rounded-md h-11 sm:h-8"
                                            onClick={() => openLogDialog(webhook)}
                                        >
                                            <History className="h-4 w-4" aria-hidden="true" />
                                            {t("logsButton")}
                                        </Button>
                                    </div>

                                    {/* Test Result */}
                                    {testResult && !testResult.testing && (
                                        <div className="p-2.5 rounded-md border border-border bg-muted text-xs font-mono whitespace-pre-wrap">
                                            <div className="flex items-center gap-2 mb-1">
                                                <span className={cn("led", testResult.success ? "led-live" : "led-error")} aria-hidden="true" />
                                                <span className="font-medium text-foreground">
                                                    {testResult.success ? t("testSuccess") : t("testFailed")}
                                                </span>
                                                <span className="text-muted-foreground tnum ml-auto">
                                                    {testResult.responseTimeMs}ms
                                                </span>
                                            </div>
                                            {testResult.statusCode && (
                                                <div className="text-muted-foreground">{t("testStatus", { status: testResult.statusCode })}</div>
                                            )}
                                            {testResult.error && (
                                                <div className="text-destructive">{t("testError", { error: testResult.error })}</div>
                                            )}
                                            {testResult.responseBody && (
                                                <details className="mt-1">
                                                    <summary className="cursor-pointer text-muted-foreground">{t("testResponse")}</summary>
                                                    <pre className="mt-1 text-xs overflow-x-auto styled-scrollbar">{testResult.responseBody}</pre>
                                                </details>
                                            )}
                                        </div>
                                    )}
                                </article>
                            );
                        })
                    )}
                </section>
            </SessionGuard>

            {/* Edit Webhook Dialog */}
            <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
                <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto rounded-xl">
                    <DialogHeader>
                        <DialogTitle>{t("dialogEditTitle")}</DialogTitle>
                        <DialogDescription>{t("dialogEditDesc")}</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-webhook-name">{t("nameLabel")}</Label>
                                <Input
                                    id="edit-webhook-name"
                                    placeholder={t("namePlaceholder")}
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    className="h-11 sm:h-9"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="edit-webhook-url">{t("webhookUrl")}</Label>
                                <Input
                                    id="edit-webhook-url"
                                    placeholder="https://example.com/webhook"
                                    value={editUrl}
                                    onChange={(e) => setEditUrl(e.target.value)}
                                    className="h-11 sm:h-9 font-mono text-xs"
                                />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label htmlFor="edit-webhook-secret">{t("secretKey")}</Label>
                            <Input
                                id="edit-webhook-secret"
                                placeholder={t("secretPlaceholder")}
                                value={editSecret}
                                onChange={(e) => setEditSecret(e.target.value)}
                                className="h-11 sm:h-9 font-mono text-xs"
                            />
                        </div>
                        <div className="space-y-2">
                            <span className="block text-xs text-muted-foreground">{t("eventsLabel")}</span>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                {AVAILABLE_EVENTS.map(event => (
                                    <div key={event.id} className="flex items-start gap-2 p-2.5 rounded-md border border-border">
                                        <Switch
                                            id={`edit-event-${event.id}`}
                                            className={switchClass}
                                            checked={editEvents.includes(event.id)}
                                            onCheckedChange={(checked) => {
                                                if (checked) setEditEvents([...editEvents, event.id]);
                                                else setEditEvents(editEvents.filter(e => e !== event.id));
                                            }}
                                        />
                                        <Label htmlFor={`edit-event-${event.id}`} className="cursor-pointer">
                                            <span className="block text-sm font-medium text-foreground">{t(event.labelKey)}</span>
                                            <span className="block text-xs font-normal text-muted-foreground">{t(event.descKey)}</span>
                                        </Label>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </div>
                    <DialogFooter className="gap-2">
                        <Button variant="ghost" className="h-11 sm:h-9 rounded-md" onClick={() => setIsEditOpen(false)}>{tCommon("cancel")}</Button>
                        <Button className="shadow-none h-11 sm:h-9 rounded-md" onClick={handleUpdateWebhook}>{tCommon("save")}</Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("deleteConfirmDesc")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel className="shadow-none rounded-md h-11 sm:h-9">{tCommon("cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmDelete}
                            className="shadow-none rounded-md h-11 sm:h-9 bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {tCommon("delete")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Webhook Log Dialog */}
            {logDialogId && (
                <WebhookLogDialog
                    webhookId={logDialogId}
                    webhookName={logDialogName}
                    targetSessionId={logDialogSessionId}
                    open={!!logDialogId}
                    onClose={closeLogDialog}
                />
            )}
        </div>
    );
}
