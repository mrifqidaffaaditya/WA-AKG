"use client";

import { useState, useEffect } from "react";
import { useSession as useSessionProvider } from "@/components/dashboard/session-provider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { RefreshCw, Save, X, Plus } from "lucide-react";
import { toast } from "sonner";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { useTranslations } from "next-intl";

const switchClass = "h-6 w-11 rounded-md [&>span]:size-5 [&>span]:rounded-sm";

export default function BotSettingsPage() {
    const t = useTranslations("botSettings");
    const tCommon = useTranslations("common");
    const { sessionId } = useSessionProvider();

    const [botConfig, setBotConfig] = useState({
        botName: "WA-AKG Bot",
        prefix: "#",
        enableSticker: true,
        enableVideoSticker: true,
        maxStickerDuration: 10,
        enablePing: true,
        enableUptime: true,
        removeBgApiKey: "",
        botMode: "OWNER",
        autoReplyMode: "ALL",
        antiSpamEnabled: false,
        spamLimit: 5,
        spamInterval: 10,
        spamDelayMin: 1000,
        spamDelayMax: 3000,

        // New fields
        welcomeMessage: "",
        autoRead: false,
        alwaysOnline: false,
        botAllowedJids: [] as string[],
        botBlockedJids: [] as string[],
        autoReplyAllowedJids: [] as string[],
        autoReplyBlockedJids: [] as string[],
    });
    const [botLoading, setBotLoading] = useState(false);

    const [newJid, setNewJid] = useState("");

    const [privacyConfig, setPrivacyConfig] = useState({
        ghostMode: false,
        antiDelete: false,
        readReceipts: true,
    });
    const [privacyLoading, setPrivacyLoading] = useState(false);

    useEffect(() => {
        if (!sessionId) return;

        fetch(`/api/sessions/${sessionId}/bot-config`)
            .then(res => { if (!res.ok) throw new Error(); return res.json(); })
            .then(responseData => {
                const data = responseData?.data;
                if (data && !responseData.error) {
                    setBotConfig(prev => ({
                        ...prev,
                        ...data,
                        removeBgApiKey: data.removeBgApiKey || "",
                        prefix: data.prefix || "#",
                        welcomeMessage: data.welcomeMessage || "",
                        botAllowedJids: data.botAllowedJids || [],
                        botBlockedJids: data.botBlockedJids || [],
                        autoReplyAllowedJids: data.autoReplyAllowedJids || [],
                        autoReplyBlockedJids: data.autoReplyBlockedJids || [],
                    }));
                }
            })
            .catch(() => { });

        fetch(`/api/sessions/${sessionId}/settings`)
            .then(res => { if (!res.ok) throw new Error(); return res.json(); })
            .then(responseData => {
                const data = responseData?.data;
                if (data && !responseData.error) {
                    setPrivacyConfig({
                        ghostMode: data.config?.ghostMode || false,
                        antiDelete: data.config?.antiDelete || false,
                        readReceipts: data.config?.readReceipts ?? true
                    });
                }
            })
            .catch(() => { });
    }, [sessionId]);

    const handleSaveBot = async () => {
        if (!sessionId) return;
        setBotLoading(true);
        try {
            const res = await fetch(`/api/sessions/${sessionId}/bot-config`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(botConfig)
            });

            if (res.ok) {
                toast.success(t("savedSuccessBot"));
            } else {
                toast.error(t("saveFailedBot"));
            }
        } catch (e) {
            console.error(e);
            toast.error(t("saveFailedBot"));
        } finally {
            setBotLoading(false);
        }
    };

    const handleSavePrivacy = async () => {
        if (!sessionId) return;
        setPrivacyLoading(true);
        try {
            const res = await fetch(`/api/sessions/${sessionId}/settings`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    config: {
                        ghostMode: privacyConfig.ghostMode,
                        antiDelete: privacyConfig.antiDelete,
                        readReceipts: privacyConfig.readReceipts
                    }
                })
            });

            if (res.ok) {
                toast.success(t("savedSuccessPrivacy"));
            } else {
                toast.error(t("saveFailedPrivacy"));
            }
        } catch (e) {
            console.error(e);
            toast.error(t("saveFailedPrivacy"));
        } finally {
            setPrivacyLoading(false);
        }
    };

    const addJid = (listName: 'botAllowedJids' | 'botBlockedJids' | 'autoReplyAllowedJids' | 'autoReplyBlockedJids') => {
        if (!newJid || !newJid.trim()) return;
        let formatted = newJid.trim();
        if (!formatted.includes('@')) formatted += '@s.whatsapp.net';

        if (!botConfig[listName].includes(formatted)) {
            setBotConfig(prev => ({
                ...prev,
                [listName]: [...prev[listName], formatted]
            }));
        }
        setNewJid("");
    };

    const removeJid = (listName: 'botAllowedJids' | 'botBlockedJids' | 'autoReplyAllowedJids' | 'autoReplyBlockedJids', jid: string) => {
        setBotConfig(prev => ({
            ...prev,
            [listName]: prev[listName].filter(item => item !== jid)
        }));
    };

    const saveButton = (label: string, onClick: () => void, loading: boolean, disabled: boolean) => (
        <Button
            className="shadow-none rounded-md h-11 sm:h-9 w-full sm:w-auto"
            onClick={onClick}
            disabled={loading || disabled}
        >
            {loading ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
            {label}
        </Button>
    );

    return (
        <SessionGuard>
            <div className="space-y-4 max-w-3xl mx-auto">
                <div>
                    <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                    <p className="text-muted-foreground text-sm mt-1">{t("headerSubtitle")}</p>
                </div>

                {/* Bot Mode & Access */}
                <section className="border border-border rounded-lg bg-card">
                    <div className="p-3 sm:p-4 border-b border-border">
                        <h2 className="text-base font-semibold text-foreground">{t("modeTitle")}</h2>
                        <p className="text-sm text-muted-foreground mt-1">{t("modeDescription")}</p>
                    </div>
                    <div className="p-3 sm:p-4 space-y-4">
                        <div className="grid gap-1.5">
                            <Label htmlFor="bot-name">{t("botName")}</Label>
                            <Input
                                id="bot-name"
                                placeholder="WA-AKG Bot"
                                value={botConfig.botName}
                                onChange={(e) => setBotConfig(prev => ({ ...prev, botName: e.target.value }))}
                                className="h-11 sm:h-9"
                            />
                            <p className="text-xs text-muted-foreground">{t("botNameDesc")}</p>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3">
                            <div className="grid gap-1.5">
                                <Label htmlFor="bot-prefix">{t("prefix")}</Label>
                                <Input
                                    id="bot-prefix"
                                    className="max-w-[100px] h-11 sm:h-9 font-mono"
                                    placeholder="#"
                                    maxLength={3}
                                    value={botConfig.prefix}
                                    onChange={(e) => setBotConfig(prev => ({ ...prev, prefix: e.target.value }))}
                                />
                                <p className="text-xs text-muted-foreground">{t("prefixDesc")}</p>
                            </div>
                            <div className="grid gap-1.5">
                                <Label htmlFor="bot-interaction-mode">{t("botInteractionMode")}</Label>
                                <Select
                                    value={botConfig.botMode}
                                    onValueChange={(v: any) => setBotConfig(prev => ({ ...prev, botMode: v }))}
                                >
                                    <SelectTrigger id="bot-interaction-mode" className="h-11 sm:h-9 w-full">
                                        <SelectValue placeholder="Select Mode" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL">{t("modePublic")}</SelectItem>
                                        <SelectItem value="OWNER">{t("modePrivate")}</SelectItem>
                                        <SelectItem value="SPECIFIC">{t("modeWhitelist")}</SelectItem>
                                        <SelectItem value="BLACKLIST">{t("modeBlacklist")}</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-xs text-muted-foreground">{t("modeDesc")}</p>
                            </div>
                        </div>

                        {(botConfig.botMode === 'SPECIFIC' || botConfig.botMode === 'BLACKLIST') && (
                            <div className="space-y-2.5 pt-4 border-t border-border">
                                <Label htmlFor="bot-jid-input">
                                    {botConfig.botMode === 'SPECIFIC' ? t("whitelistedNumbers") : t("blacklistedNumbers")}
                                </Label>
                                <div className="flex gap-2">
                                    <Input
                                        id="bot-jid-input"
                                        placeholder="628123456789@s.whatsapp.net"
                                        value={newJid}
                                        onChange={(e) => setNewJid(e.target.value)}
                                        onKeyDown={(e) => e.key === 'Enter' && addJid(botConfig.botMode === 'SPECIFIC' ? 'botAllowedJids' : 'botBlockedJids')}
                                        className="h-11 sm:h-9 font-mono text-xs"
                                    />
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        className="shadow-none h-11 w-11 sm:h-9 sm:w-9 shrink-0"
                                        onClick={() => addJid(botConfig.botMode === 'SPECIFIC' ? 'botAllowedJids' : 'botBlockedJids')}
                                        aria-label={tCommon("add")}
                                    >
                                        <Plus className="h-4 w-4" aria-hidden="true" />
                                    </Button>
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                    {(botConfig.botMode === 'SPECIFIC' ? botConfig.botAllowedJids : botConfig.botBlockedJids).map(jid => (
                                        <span key={jid} className="inline-flex items-center gap-1.5 bg-secondary text-secondary-foreground border border-border px-2 py-1 rounded-sm text-xs font-mono">
                                            {jid}
                                            <button
                                                type="button"
                                                onClick={() => removeJid(botConfig.botMode === 'SPECIFIC' ? 'botAllowedJids' : 'botBlockedJids', jid)}
                                                aria-label={`${tCommon("delete")}: ${jid}`}
                                                className="text-muted-foreground hover:text-destructive transition-colors duration-150"
                                            >
                                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                                            </button>
                                        </span>
                                    ))}
                                    {(botConfig.botMode === 'SPECIFIC' ? botConfig.botAllowedJids : botConfig.botBlockedJids).length === 0 && (
                                        <p className="text-xs text-muted-foreground">{t("noNumbersAdded")}</p>
                                    )}
                                </div>
                            </div>
                        )}

                        <div className="grid sm:grid-cols-2 gap-2 pt-4 border-t border-border">
                            <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                                <Label htmlFor="enable-ping" className="cursor-pointer">
                                    <span className="block text-sm font-medium text-foreground">{t("enablePing")}</span>
                                    <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("pingDesc", { prefix: botConfig.prefix })}</span>
                                </Label>
                                <Switch
                                    id="enable-ping"
                                    className={switchClass}
                                    checked={botConfig.enablePing}
                                    onCheckedChange={c => setBotConfig(prev => ({ ...prev, enablePing: c }))}
                                />
                            </div>
                            <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                                <Label htmlFor="enable-uptime" className="cursor-pointer">
                                    <span className="block text-sm font-medium text-foreground">{t("enableUptime")}</span>
                                    <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("uptimeDesc", { prefix: botConfig.prefix })}</span>
                                </Label>
                                <Switch
                                    id="enable-uptime"
                                    className={switchClass}
                                    checked={botConfig.enableUptime}
                                    onCheckedChange={c => setBotConfig(prev => ({ ...prev, enableUptime: c }))}
                                />
                            </div>
                        </div>

                        {saveButton(t("saveBot"), handleSaveBot, botLoading, !sessionId)}
                    </div>
                </section>

                {/* Automation & Presence */}
                <section className="border border-border rounded-lg bg-card">
                    <div className="p-3 sm:p-4 border-b border-border">
                        <h2 className="text-base font-semibold text-foreground">{t("automationTitle")}</h2>
                        <p className="text-sm text-muted-foreground mt-1">{t("automationDesc")}</p>
                    </div>
                    <div className="p-3 sm:p-4 space-y-4">
                        <div className="grid sm:grid-cols-2 gap-2">
                            <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                                <Label htmlFor="always-online" className="cursor-pointer">
                                    <span className="block text-sm font-medium text-foreground">{t("alwaysOnline")}</span>
                                    <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("alwaysOnlineDesc")}</span>
                                </Label>
                                <Switch
                                    id="always-online"
                                    className={switchClass}
                                    checked={botConfig.alwaysOnline}
                                    onCheckedChange={c => setBotConfig(prev => ({ ...prev, alwaysOnline: c }))}
                                />
                            </div>
                            <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                                <Label htmlFor="auto-read" className="cursor-pointer">
                                    <span className="block text-sm font-medium text-foreground">{t("autoRead")}</span>
                                    <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("autoReadDesc")}</span>
                                </Label>
                                <Switch
                                    id="auto-read"
                                    className={switchClass}
                                    checked={botConfig.autoRead}
                                    onCheckedChange={c => setBotConfig(prev => ({ ...prev, autoRead: c }))}
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5 border-t border-border pt-4">
                            <Label htmlFor="welcome-message">{t("welcomeMessageTitle")}</Label>
                            <Textarea
                                id="welcome-message"
                                placeholder={t("welcomePlaceholder")}
                                className="min-h-[100px]"
                                value={botConfig.welcomeMessage}
                                onChange={(e) => setBotConfig(prev => ({ ...prev, welcomeMessage: e.target.value }))}
                            />
                            <p className="text-xs text-muted-foreground">{t("welcomeMessageHelp")}</p>
                        </div>

                        {saveButton(t("saveAutomation"), handleSaveBot, botLoading, !sessionId)}
                    </div>
                </section>

                {/* Media & Stickers */}
                <section className="border border-border rounded-lg bg-card">
                    <div className="p-3 sm:p-4 border-b border-border">
                        <h2 className="text-base font-semibold text-foreground">{t("mediaTitle")}</h2>
                        <p className="text-sm text-muted-foreground mt-1">{t("mediaDesc")}</p>
                    </div>
                    <div className="p-3 sm:p-4 space-y-4">
                        <div className="grid sm:grid-cols-2 gap-2">
                            <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                                <Label htmlFor="enable-sticker" className="cursor-pointer">
                                    <span className="block text-sm font-medium text-foreground">{t("imageToSticker")}</span>
                                    <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("imageToStickerDesc")}</span>
                                </Label>
                                <Switch
                                    id="enable-sticker"
                                    className={switchClass}
                                    checked={botConfig.enableSticker}
                                    onCheckedChange={c => setBotConfig(prev => ({ ...prev, enableSticker: c }))}
                                />
                            </div>
                            <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                                <Label htmlFor="enable-video-sticker" className="cursor-pointer">
                                    <span className="block text-sm font-medium text-foreground">{t("videoToSticker")}</span>
                                    <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("videoToStickerDesc")}</span>
                                </Label>
                                <Switch
                                    id="enable-video-sticker"
                                    className={switchClass}
                                    checked={botConfig.enableVideoSticker}
                                    onCheckedChange={c => setBotConfig(prev => ({ ...prev, enableVideoSticker: c }))}
                                />
                            </div>
                        </div>

                        <div className="grid gap-1.5 border-t border-border pt-4">
                            <span className="block text-sm font-medium text-foreground">{t("maxVideoDuration", { seconds: botConfig.maxStickerDuration })}</span>
                            <Slider
                                value={[botConfig.maxStickerDuration]}
                                onValueChange={([v]) => setBotConfig(prev => ({ ...prev, maxStickerDuration: v }))}
                                min={3}
                                max={30}
                                step={1}
                            />
                            <p className="text-xs text-muted-foreground">{t("maxVideoDurationDesc")}</p>
                        </div>

                        <div className="grid gap-1.5 border-t border-border pt-4">
                            <Label htmlFor="remove-bg-key">{t("removeBgLabel")}</Label>
                            <Input
                                id="remove-bg-key"
                                type="password"
                                placeholder={t("removeBgPlaceholder")}
                                value={botConfig.removeBgApiKey || ""}
                                onChange={(e) => setBotConfig(prev => ({ ...prev, removeBgApiKey: e.target.value }))}
                                className="h-11 sm:h-9 font-mono text-xs"
                            />
                            <p className="text-xs text-muted-foreground">{t("removeBgDesc")}</p>
                        </div>

                        {saveButton(t("saveMedia"), handleSaveBot, botLoading, !sessionId)}
                    </div>
                </section>

                {/* Anti-Ban Protection */}
                <section className="border border-border rounded-lg bg-card">
                    <div className="p-3 sm:p-4 border-b border-border">
                        <h2 className="text-base font-semibold text-foreground">{t("antiBanTitle")}</h2>
                        <p className="text-sm text-muted-foreground mt-1">{t("antiBanDesc")}</p>
                    </div>
                    <div className="p-3 sm:p-4 space-y-4">
                        <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                            <Label htmlFor="anti-spam" className="cursor-pointer">
                                <span className="block text-sm font-medium text-foreground">{t("antiSpamDelayLabel")}</span>
                                <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("antiSpamDelayDesc")}</span>
                            </Label>
                            <Switch
                                id="anti-spam"
                                className={switchClass}
                                checked={botConfig.antiSpamEnabled}
                                onCheckedChange={c => setBotConfig(prev => ({ ...prev, antiSpamEnabled: c }))}
                            />
                        </div>

                        {botConfig.antiSpamEnabled && (
                            <div className="space-y-4">
                                <div className="rounded-md border border-border bg-muted p-3 space-y-1.5">
                                    <p className="text-sm font-medium text-foreground flex items-center gap-2">
                                        <span className="led led-warn" aria-hidden="true" />
                                        {t("howItWorksTitle")}
                                    </p>
                                    <p className="text-xs text-muted-foreground leading-relaxed">
                                        {t("howItWorksDesc")}
                                    </p>
                                </div>

                                <div className="grid sm:grid-cols-2 gap-3">
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="spam-limit">{t("thresholdLabel")}</Label>
                                        <Input
                                            id="spam-limit"
                                            type="number"
                                            className="h-11 sm:h-9 font-mono"
                                            value={botConfig.spamLimit}
                                            onChange={e => setBotConfig(prev => ({ ...prev, spamLimit: parseInt(e.target.value) || 1 }))}
                                            min={1}
                                        />
                                        <p className="text-xs text-muted-foreground">
                                            {t("thresholdDesc")}{" "}
                                            <span className="text-warning">{t("thresholdSafer")}</span>
                                        </p>
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="spam-interval">{t("windowLabel")}</Label>
                                        <Input
                                            id="spam-interval"
                                            type="number"
                                            className="h-11 sm:h-9 font-mono"
                                            value={botConfig.spamInterval}
                                            onChange={e => setBotConfig(prev => ({ ...prev, spamInterval: parseInt(e.target.value) || 1 }))}
                                            min={1}
                                        />
                                        <p className="text-xs text-muted-foreground">
                                            {t("windowDesc")}{" "}
                                            <span className="text-warning">{t("windowConservative")}</span>
                                        </p>
                                    </div>
                                </div>

                                <div className="grid sm:grid-cols-2 gap-3">
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="spam-delay-min">{t("minDelayLabel")}</Label>
                                        <Input
                                            id="spam-delay-min"
                                            type="number"
                                            className="h-11 sm:h-9 font-mono"
                                            value={botConfig.spamDelayMin}
                                            onChange={e => setBotConfig(prev => ({ ...prev, spamDelayMin: parseInt(e.target.value) || 0 }))}
                                            min={0}
                                            step={100}
                                        />
                                        <p className="text-xs text-muted-foreground">{t("minDelayDesc")}</p>
                                    </div>
                                    <div className="grid gap-1.5">
                                        <Label htmlFor="spam-delay-max">{t("maxDelayLabel")}</Label>
                                        <Input
                                            id="spam-delay-max"
                                            type="number"
                                            className="h-11 sm:h-9 font-mono"
                                            value={botConfig.spamDelayMax}
                                            onChange={e => setBotConfig(prev => ({ ...prev, spamDelayMax: parseInt(e.target.value) || 0 }))}
                                            min={0}
                                            step={100}
                                        />
                                        <p className="text-xs text-muted-foreground">{t("maxDelayDesc")}</p>
                                    </div>
                                </div>

                                <div className="rounded-md border border-border bg-muted p-3">
                                    <p className="text-xs text-muted-foreground flex items-start gap-2">
                                        <span className="led led-warn mt-1" aria-hidden="true" />
                                        {t("safeSettingsTip")}
                                    </p>
                                </div>
                            </div>
                        )}

                        {saveButton(t("saveProtection"), handleSaveBot, botLoading, !sessionId)}
                    </div>
                </section>

                {/* Privacy & Utility */}
                <section className="border border-border rounded-lg bg-card">
                    <div className="p-3 sm:p-4 border-b border-border">
                        <h2 className="text-base font-semibold text-foreground">{t("privacyTitle")}</h2>
                        <p className="text-sm text-muted-foreground mt-1">{t("privacyDesc")}</p>
                    </div>
                    <div className="p-3 sm:p-4 space-y-3">
                        <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                            <Label htmlFor="ghost-mode" className="cursor-pointer">
                                <span className="block text-sm font-medium text-foreground">{t("ghostMode")}</span>
                                <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("ghostModeDesc")}</span>
                            </Label>
                            <Switch
                                id="ghost-mode"
                                className={switchClass}
                                checked={privacyConfig.ghostMode}
                                onCheckedChange={c => setPrivacyConfig(prev => ({ ...prev, ghostMode: c }))}
                            />
                        </div>

                        <div className="flex items-start justify-between gap-3 border border-border p-3 rounded-md">
                            <Label htmlFor="anti-delete" className="cursor-pointer">
                                <span className="block text-sm font-medium text-foreground">{t("antiDelete")}</span>
                                <span className="block text-xs font-normal text-muted-foreground mt-0.5">{t("antiDeleteDesc")}</span>
                            </Label>
                            <Switch
                                id="anti-delete"
                                className={switchClass}
                                checked={privacyConfig.antiDelete}
                                onCheckedChange={c => setPrivacyConfig(prev => ({ ...prev, antiDelete: c }))}
                            />
                        </div>

                        {saveButton(t("savePrivacy"), handleSavePrivacy, privacyLoading, !sessionId)}
                    </div>
                </section>
            </div>
        </SessionGuard>
    );
}
