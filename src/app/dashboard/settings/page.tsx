"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { RefreshCw, Save } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

export default function SettingsPage() {
    const t = useTranslations("settings");
    const { data: authSession } = useSession();
    const isSuperAdmin = (authSession?.user as any)?.role === "SUPERADMIN";

    const [systemConfig, setSystemConfig] = useState({
        appName: "WA-AKG",
        logoUrl: "",
        timezone: "Asia/Jakarta",
        enableRegistration: true
    });
    const [systemLoading, setSystemLoading] = useState(false);
    const [timezones, setTimezones] = useState<string[]>(["UTC", "Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura"]);

    useEffect(() => {
        try {
            if (typeof Intl !== "undefined" && Intl.supportedValuesOf) {
                const list = Intl.supportedValuesOf("timeZone");
                if (!list.includes("UTC")) {
                    list.push("UTC");
                }
                list.sort();
                setTimezones(list);
            }
        } catch (e) {
            console.error("Failed to load timezones dynamically", e);
        }
    }, []);

    useEffect(() => {
        fetch('/api/settings/system')
            .then(r => { if (!r.ok) throw new Error(); return r.json(); })
            .then(responseData => {
                const data = responseData?.data;
                if (data && !responseData.error) {
                    setSystemConfig({
                        appName: data.appName || "WA-AKG",
                        logoUrl: data.logoUrl || "",
                        // @ts-ignore
                        faviconUrl: data.faviconUrl || "/favicon.ico",
                        timezone: data.timezone || "Asia/Jakarta",
                        enableRegistration: data.enableRegistration !== undefined ? data.enableRegistration : true
                    });
                }
            })
            .catch(() => { });
    }, []);

    const handleSaveSystem = async () => {
        setSystemLoading(true);
        try {
            const res = await fetch('/api/settings/system', {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(systemConfig)
            });

            if (res.ok) {
                toast.success(t("savedSuccess"));
            } else {
                toast.error(t("saveFailed"));
            }
        } catch (e) {
            console.error(e);
            toast.error(t("saveFailed"));
        } finally {
            setSystemLoading(false);
        }
    };

    const handleCheckUpdates = async () => {
        setSystemLoading(true);
        try {
            const res = await fetch("/api/system/check-updates", { method: "POST" });
            const data = await res.json();
            if (data.status) {
                toast.success(data.message || "Check complete!");
            } else {
                toast.error(data.message || "Failed to check updates");
            }
        } catch (e) {
            toast.error(t("checkUpdatesError"));
        } finally {
            setSystemLoading(false);
        }
    };

    return (
        <div className="mx-auto max-w-3xl space-y-5">
            <div className="min-w-0">
                <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t("headerSubtitle")}</p>
            </div>

            {!isSuperAdmin && (
                <div className="flex items-start gap-3 rounded-md border border-border bg-muted/40 p-3">
                    <span className="led led-warn mt-1.5" aria-hidden="true" />
                    <div className="min-w-0">
                        <p className="text-sm font-medium">{t("viewOnlyTitle")}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{t("viewOnlyDesc")}</p>
                    </div>
                </div>
            )}

            {/* System Configuration (Global) */}
            <section className="rounded-lg border border-border bg-card">
                <div className="border-b border-border px-3 py-2.5 sm:px-4">
                    <h2 className="text-sm font-medium">{t("appConfigTitle")}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t("appConfigDesc")}</p>
                </div>

                <div className="divide-y divide-border">
                    <div className="grid gap-4 p-3 sm:grid-cols-2 sm:p-4">
                        <div className="grid gap-2">
                            <Label htmlFor="settings-app-name">{t("appName")}</Label>
                            <Input
                                id="settings-app-name"
                                className="h-11 sm:h-10"
                                placeholder="WA-AKG"
                                value={systemConfig.appName}
                                onChange={(e) => setSystemConfig(prev => ({ ...prev, appName: e.target.value }))}
                                disabled={!isSuperAdmin}
                            />
                            <p className="text-xs text-muted-foreground">{t("appNameDesc")}</p>
                        </div>

                        <div className="grid gap-2">
                            <Label htmlFor="settings-timezone">{t("timezone")}</Label>
                            <select
                                id="settings-timezone"
                                className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm outline-none transition-colors focus-visible:border-ring disabled:cursor-not-allowed disabled:opacity-50"
                                value={systemConfig.timezone}
                                onChange={(e) => setSystemConfig(prev => ({ ...prev, timezone: e.target.value }))}
                                disabled={!isSuperAdmin}
                            >
                                {timezones.map((tz) => (
                                    <option key={tz} value={tz}>
                                        {tz}
                                    </option>
                                ))}
                            </select>
                            <p className="text-xs text-muted-foreground">{t("timezoneDesc")}</p>
                        </div>
                    </div>

                    <div className="grid gap-4 p-3 sm:grid-cols-2 sm:p-4">
                        <div className="grid gap-2">
                            <Label htmlFor="settings-logo">{t("logoUrl")}</Label>
                            <Input
                                id="settings-logo"
                                className="h-11 font-mono text-xs sm:h-10"
                                placeholder={t("logoPlaceholder")}
                                value={systemConfig.logoUrl}
                                onChange={(e) => setSystemConfig(prev => ({ ...prev, logoUrl: e.target.value }))}
                                disabled={!isSuperAdmin}
                            />
                            <p className="text-xs text-muted-foreground">{t("logoUrlDesc")}</p>
                        </div>
                        <div className="grid gap-2">
                            <Label htmlFor="settings-favicon">{t("faviconUrl")}</Label>
                            <Input
                                id="settings-favicon"
                                className="h-11 font-mono text-xs sm:h-10"
                                placeholder="/favicon.ico"
                                value={(systemConfig as any).faviconUrl || ""}
                                onChange={(e) => setSystemConfig(prev => ({ ...prev, faviconUrl: e.target.value }))}
                                disabled={!isSuperAdmin}
                            />
                            <p className="text-xs text-muted-foreground">{t("faviconUrlDesc")}</p>
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-4 p-3 sm:p-4">
                        <Label htmlFor="enable-registration" className="flex flex-col gap-1">
                            <span>{t("enableRegistrationLabel")}</span>
                            <span className="text-xs font-normal text-muted-foreground">{t("enableRegistrationSub")}</span>
                        </Label>
                        <Switch
                            id="enable-registration"
                            checked={systemConfig.enableRegistration}
                            onCheckedChange={c => setSystemConfig(prev => ({ ...prev, enableRegistration: c }))}
                            disabled={!isSuperAdmin}
                        />
                    </div>

                    <div className="flex justify-end p-3 sm:p-4">
                        <Button
                            className="h-11 w-full sm:h-10 sm:w-auto"
                            onClick={handleSaveSystem}
                            disabled={systemLoading || !isSuperAdmin}
                        >
                            {systemLoading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                            {t("saveConfig")}
                        </Button>
                    </div>
                </div>
            </section>

            {/* System Updates */}
            <section className="rounded-lg border border-border bg-card">
                <div className="border-b border-border px-3 py-2.5 sm:px-4">
                    <h2 className="text-sm font-medium">{t("systemUpdatesTitle")}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">{t("systemUpdatesDesc")}</p>
                </div>
                <div className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-end sm:p-4">
                    <Button
                        variant="outline"
                        className="h-11 w-full sm:h-10 sm:w-auto"
                        onClick={handleCheckUpdates}
                        disabled={systemLoading}
                    >
                        <RefreshCw className={systemLoading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
                        {t("checkUpdates")}
                    </Button>
                </div>
            </section>
        </div>
    );
}
