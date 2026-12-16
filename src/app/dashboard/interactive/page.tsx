"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    Send,
    Plus,
    Trash2,
    ExternalLink,
    PhoneCall,
    Copy,
    ListFilter,
    MousePointerClick,
    Loader2,
    History,
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { ButtonType, InteractiveButtonItem } from "@/components/chat/interactive-message-dialog";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface TriggerLog {
    id: string;
    timestamp: string;
    target: string;
    type: string;
    status: "success" | "error";
    error?: string;
}

export default function InteractivePage() {
    return (
        <SessionGuard>
            <InteractiveContent />
        </SessionGuard>
    );
}

function InteractiveContent() {
    const t = useTranslations("interactive");
    const tCommon = useTranslations("common");
    const { sessionId, sessions } = useSession();
    const [targetPhone, setTargetPhone] = useState("");
    const [activeTab, setActiveTab] = useState("presets");
    const [triggerLogs, setTriggerLogs] = useState<TriggerLog[]>([]);

    // Sending states
    const [sendingPresetId, setSendingPresetId] = useState<string | null>(null);
    const [isSendingCustom, setIsSendingCustom] = useState(false);

    // Custom composer state
    const [title, setTitle] = useState("Pengumuman Penting");
    const [body, setBody] = useState("Halo! Ini adalah pesan interaktif native flow WhatsApp. Silakan pilih aksi di bawah:");
    const [footer, setFooter] = useState("WA-AKG Bot");
    const [buttons, setButtons] = useState<InteractiveButtonItem[]>([
        { id: "1", type: "quick_reply", displayText: "Konfirmasi Pesanan", value: "confirm_order" },
        { id: "2", type: "cta_url", displayText: "Kunjungi Website", value: "https://example.com" },
        { id: "3", type: "cta_copy", displayText: "Salin Voucher DISKON", value: "DISKON50" },
    ]);

    // Format target phone into WhatsApp JID
    const formatJid = (input: string): string => {
        let clean = input.trim();
        if (clean.includes("@")) return clean;
        clean = clean.replace(/\D/g, "");
        if (clean.startsWith("0")) {
            clean = "62" + clean.substring(1);
        }
        return `${clean}@s.whatsapp.net`;
    };

    const validateTarget = (): string | null => {
        if (!targetPhone.trim()) {
            toast.error(t("targetRequired"));
            return null;
        }
        const jid = formatJid(targetPhone);
        if (!jid.startsWith("62") && !jid.startsWith("1") && jid.length < 10) {
            toast.error(t("targetInvalid"));
            return null;
        }
        return jid;
    };

    // Predefined 1-Click Test Triggers
    const presets = [
        {
            id: "quick_reply",
            title: t("presets.quickReplyTitle"),
            subtitle: t("presets.quickReplySubtitle"),
            description: t("presets.quickReplyDescription"),
            badge: t("presets.quickReplyBadge"),
            payload: {
                title: "Konfirmasi Layanan",
                body: "Halo! Apakah Anda ingin melanjutkan konfirmasi dan aktivasi layanan sekarang?",
                footer: "Pilih salah satu tombol di bawah",
                buttons: [
                    { type: "quick_reply", displayText: "Ya, Lanjutkan", id: "btn_yes" },
                    { type: "quick_reply", displayText: "Batalkan", id: "btn_no" },
                    { type: "quick_reply", displayText: "Tanya Admin", id: "btn_cs" }
                ]
            }
        },
        {
            id: "cta_actions",
            title: t("presets.ctaTitle"),
            subtitle: t("presets.ctaSubtitle"),
            description: t("presets.ctaDescription"),
            badge: t("presets.ctaBadge"),
            payload: {
                title: "Promo Spesial Hari Ini",
                body: "Dapatkan penawaran terbatas! Gunakan tombol di bawah untuk langsung membuka promo, menghubungi kami, atau menyalin kode voucher.",
                footer: "Syarat & ketentuan berlaku",
                buttons: [
                    { type: "cta_url", displayText: "Buka Promo Website", url: "https://example.com" },
                    { type: "cta_call", displayText: "Hubungi Hotline", phoneNumber: "+628123456789" },
                    { type: "cta_copy", displayText: "Salin Kupon: HEMAT50", copyCode: "HEMAT50" }
                ]
            }
        },
        {
            id: "single_select",
            title: t("presets.listTitle"),
            subtitle: t("presets.listSubtitle"),
            description: t("presets.listDescription"),
            badge: t("presets.listBadge"),
            payload: {
                title: "Katalog Pilihan Layanan",
                body: "Silakan tekan tombol 'Buka Pilihan Menu' untuk melihat daftar layanan dan memilih opsi yang diinginkan:",
                footer: "Pilih dari daftar menu interaktif",
                buttons: [
                    {
                        type: "single_select",
                        title: "Daftar Layanan",
                        buttonText: "Buka Pilihan Menu",
                        sections: [
                            {
                                title: "Layanan Utama",
                                rows: [
                                    { id: "srv_wa", title: "WhatsApp Gateway", description: "Layanan broadcast & integrasi API" },
                                    { id: "srv_bot", title: "Smart Chatbot AI", description: "Otomasi customer service 24/7" }
                                ]
                            },
                            {
                                title: "Bantuan & Dukungan",
                                rows: [
                                    { id: "srv_faq", title: "Pusat Bantuan / FAQ", description: "Pertanyaan seputar integrasi" },
                                    { id: "srv_agent", title: "Hubungkan ke Live Agent", description: "Konsultasi langsung dengan tim support" }
                                ]
                            }
                        ]
                    }
                ]
            }
        },
        {
            id: "announcement",
            title: t("presets.announcementTitle"),
            subtitle: t("presets.announcementSubtitle"),
            description: t("presets.announcementDescription"),
            badge: t("presets.announcementBadge"),
            payload: {
                title: "Pemberitahuan Pemeliharaan Sistem",
                body: "Halo rekan-rekan, sistem server akan melakukan peningkatan infrastruktur pada malam ini pukul 23:00 - 01:00 WIB. Layanan akan kembali normal setelah proses selesai.",
                footer: "Tim Teknis WhatsApp AKG",
                buttons: [
                    { type: "quick_reply", displayText: "Saya Mengerti", id: "ack_ok" },
                    { type: "cta_url", displayText: "Cek Status Server", url: "https://example.com" }
                ]
            }
        }
    ];

    // Trigger test execution
    const handleTriggerTest = async (preset: typeof presets[0]) => {
        const jid = validateTarget();
        if (!jid) return;

        setSendingPresetId(preset.id);
        try {
            toast.info(t("sendingTo", { target: targetPhone }));
            const res = await fetch(`/api/messages/${sessionId}/${encodeURIComponent(jid)}/interactive`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(preset.payload)
            });
            const data = await res.json();
            if (!res.ok || !data.status) {
                throw new Error(data.message || data.error || t("failedToast", { error: "" }));
            }
            toast.success(t("successToast", { target: targetPhone }));

            setTriggerLogs(prev => [
                {
                    id: String(Date.now()),
                    timestamp: new Date().toLocaleTimeString(),
                    target: targetPhone,
                    type: preset.title,
                    status: "success"
                },
                ...prev.slice(0, 19)
            ]);
        } catch (error: any) {
            console.error("Test trigger error:", error);
            toast.error(error.message || t("failedToast", { error: "" }));
            setTriggerLogs(prev => [
                {
                    id: String(Date.now()),
                    timestamp: new Date().toLocaleTimeString(),
                    target: targetPhone,
                    type: preset.title,
                    status: "error",
                    error: error.message
                },
                ...prev.slice(0, 19)
            ]);
        } finally {
            setSendingPresetId(null);
        }
    };

    // Custom button handlers
    const handleAddButton = () => {
        if (buttons.length >= 10) {
            toast.warning(t("maxButtonsWarning"));
            return;
        }
        const newId = String(Date.now());
        setButtons(prev => [
            ...prev,
            { id: newId, type: "quick_reply", displayText: `Button ${prev.length + 1}`, value: `action_${newId}` }
        ]);
    };

    const handleRemoveButton = (id: string) => {
        setButtons(prev => prev.filter(b => b.id !== id));
    };

    const handleUpdateButton = (id: string, field: keyof InteractiveButtonItem, value: any) => {
        setButtons(prev =>
            prev.map(b => {
                if (b.id !== id) return b;
                const updated = { ...b, [field]: value };
                if (field === "type") {
                    if (value === "cta_url" && !b.value.startsWith("http")) updated.value = "https://";
                    else if (value === "cta_call" && !b.value.startsWith("+")) updated.value = "+62";
                    else if (value === "cta_copy") updated.value = "PROMOCODE";
                    else if (value === "single_select") updated.value = "Option 1, Option 2";
                }
                return updated;
            })
        );
    };

    const handleSendCustom = async () => {
        const jid = validateTarget();
        if (!jid) return;

        if (!body.trim() && !title.trim()) {
            toast.error(t("bodyOrTitleRequired"));
            return;
        }

        setIsSendingCustom(true);
        try {
            const formattedButtons = buttons.map((b, idx) => {
                if (b.type === "cta_url") {
                    return { type: "cta_url", displayText: b.displayText || `Link ${idx + 1}`, url: b.value || "https://example.com" };
                } else if (b.type === "cta_call") {
                    return { type: "cta_call", displayText: b.displayText || `Call ${idx + 1}`, phoneNumber: b.value || "+628123456789" };
                } else if (b.type === "cta_copy") {
                    return { type: "cta_copy", displayText: b.displayText || `Copy Code`, copyCode: b.value || "CODE" };
                } else if (b.type === "single_select") {
                    const items = (b.value || "Option 1, Option 2").split(",").map(s => s.trim()).filter(Boolean);
                    return {
                        type: "single_select",
                        title: b.displayText || "Menu",
                        buttonText: b.displayText || "Select Option",
                        sections: [
                            {
                                title: "Options",
                                rows: items.map((it, i) => ({ id: `row_${i}`, title: it, description: "" }))
                            }
                        ]
                    };
                } else {
                    return {
                        type: "quick_reply",
                        displayText: b.displayText || `Button ${idx + 1}`,
                        id: b.value || `btn_${idx + 1}`
                    };
                }
            });

            const res = await fetch(`/api/messages/${sessionId}/${encodeURIComponent(jid)}/interactive`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: title.trim() || undefined,
                    body: body.trim(),
                    footer: footer.trim() || undefined,
                    buttons: formattedButtons
                })
            });

            const data = await res.json();
            if (!res.ok || !data.status) {
                throw new Error(data.message || data.error || t("failedToast", { error: "" }));
            }

            toast.success(t("successToast", { target: targetPhone }));

            setTriggerLogs(prev => [
                {
                    id: String(Date.now()),
                    timestamp: new Date().toLocaleTimeString(),
                    target: targetPhone,
                    type: `Custom (${buttons.length})`,
                    status: "success"
                },
                ...prev.slice(0, 19)
            ]);
        } catch (error: any) {
            console.error("Custom interactive send error:", error);
            toast.error(error.message || t("failedToast", { error: "" }));
            setTriggerLogs(prev => [
                {
                    id: String(Date.now()),
                    timestamp: new Date().toLocaleTimeString(),
                    target: targetPhone,
                    type: `Custom (${buttons.length})`,
                    status: "error",
                    error: error.message
                },
                ...prev.slice(0, 19)
            ]);
        } finally {
            setIsSendingCustom(false);
        }
    };

    const buttonIcon = (type: string) => {
        if (type === "cta_url") return <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        if (type === "cta_call") return <PhoneCall className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        if (type === "cta_copy") return <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        if (type === "single_select") return <ListFilter className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
        return <MousePointerClick className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
    };

    const tabClass = (key: string) =>
        cn(
            "h-11 sm:h-9 px-3 text-sm rounded-md border transition-colors duration-150",
            activeTab === key
                ? "bg-secondary text-foreground border-border font-medium"
                : "bg-card text-muted-foreground border-transparent hover:text-foreground"
        );

    return (
        <div className="space-y-4 max-w-6xl mx-auto">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                    <p className="text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
                </div>
            </div>

            {/* Target & Session */}
            <section className="border border-border rounded-lg bg-card p-3 sm:p-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:items-start">
                    <div className="md:col-span-4 space-y-1.5">
                        <Label className="text-xs text-muted-foreground">{t("activeSessionLabel")}</Label>
                        <div className="text-sm font-medium px-3 py-2 rounded-md bg-muted border border-border truncate">
                            {sessions.find(s => s.sessionId === sessionId)?.name || sessionId || t("noActiveSession")}
                        </div>
                    </div>

                    <div className="md:col-span-8 space-y-1.5">
                        <Label htmlFor="interactive-target" className="text-xs text-muted-foreground">{t("targetLabel")}</Label>
                        <Input
                            id="interactive-target"
                            value={targetPhone}
                            onChange={(e) => setTargetPhone(e.target.value)}
                            placeholder={t("targetPlaceholder")}
                            className="text-sm font-mono h-11 sm:h-9"
                        />
                        <p className="text-xs text-muted-foreground">{t("targetDescription")}</p>
                    </div>
                </div>
            </section>

            {/* Tabs */}
            <div role="tablist" className="flex items-center gap-1 border-b border-border pb-2">
                <button type="button" role="tab" aria-selected={activeTab === "presets"} className={tabClass("presets")} onClick={() => setActiveTab("presets")}>
                    {t("tabPresets")}
                </button>
                <button type="button" role="tab" aria-selected={activeTab === "custom"} className={tabClass("custom")} onClick={() => setActiveTab("custom")}>
                    {t("tabCustom")}
                </button>
            </div>

            {activeTab === "presets" && (
                <div className="space-y-4">
                    <div className="border border-border rounded-md bg-muted p-3 flex items-start gap-2.5">
                        <span className="led led-warn mt-1" aria-hidden="true" />
                        <div>
                            <p className="text-sm font-medium text-foreground">{t("quickTestMode")}</p>
                            <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{t("quickTestDesc")}</p>
                        </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {presets.map((preset) => (
                            <div key={preset.id} className="border border-border rounded-lg bg-card flex flex-col">
                                <div className="p-3 sm:p-4 pb-3 space-y-1.5">
                                    <div className="flex items-center justify-between gap-2">
                                        <h2 className="text-base font-semibold text-foreground">{preset.title}</h2>
                                        <span className="shrink-0 text-xs text-muted-foreground border border-border rounded-sm px-1.5 py-0.5">
                                            {preset.badge}
                                        </span>
                                    </div>
                                    <p className="text-xs text-muted-foreground">{preset.subtitle}</p>
                                    <p className="text-xs text-muted-foreground leading-relaxed">{preset.description}</p>
                                </div>

                                <div className="px-3 sm:px-4 flex-1 flex flex-col">
                                    {/* Message preview */}
                                    <div className="bg-muted border border-border rounded-md p-3 space-y-2">
                                        <div className="space-y-1">
                                            <p className="text-xs font-medium text-foreground">{preset.payload.title}</p>
                                            <p className="text-xs text-muted-foreground line-clamp-3">{preset.payload.body}</p>
                                            {preset.payload.footer && (
                                                <p className="text-xs text-muted-foreground italic">{preset.payload.footer}</p>
                                            )}
                                        </div>

                                        <div className="pt-2 border-t border-border space-y-1.5">
                                            {preset.payload.buttons.map((b: any, idx) => (
                                                <div
                                                    key={idx}
                                                    className="text-xs py-1.5 px-3 rounded-md bg-card border border-border text-foreground flex items-center justify-center gap-2"
                                                >
                                                    {buttonIcon(b.type)}
                                                    <span className="truncate">{b.displayText || b.buttonText || b.title}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                <div className="p-3 sm:p-4">
                                    <Button
                                        className="w-full shadow-none rounded-md h-11 sm:h-9"
                                        disabled={sendingPresetId !== null}
                                        onClick={() => handleTriggerTest(preset)}
                                    >
                                        {sendingPresetId === preset.id ? (
                                            <>
                                                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                                {t("sendingTo", { target: targetPhone })}
                                            </>
                                        ) : (
                                            <>
                                                <Send className="h-4 w-4" aria-hidden="true" />
                                                {t("triggerTestNow")}
                                            </>
                                        )}
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {activeTab === "custom" && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                    {/* Composer */}
                    <section className="lg:col-span-7 border border-border rounded-lg bg-card">
                        <div className="p-3 sm:p-4 border-b border-border">
                            <h2 className="text-base font-semibold text-foreground">{t("customComposerTitle")}</h2>
                            <p className="text-sm text-muted-foreground mt-1">{t("customComposerDesc")}</p>
                        </div>
                        <div className="p-3 sm:p-4 space-y-4">
                            <div className="space-y-1.5">
                                <Label htmlFor="interactive-title" className="text-xs">{t("headerTitleLabel")}</Label>
                                <Input
                                    id="interactive-title"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    placeholder={t("headerTitlePlaceholder")}
                                    className="text-sm h-11 sm:h-9"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="interactive-body" className="text-xs">{t("bodyLabel")}</Label>
                                <Textarea
                                    id="interactive-body"
                                    value={body}
                                    onChange={(e) => setBody(e.target.value)}
                                    placeholder={t("bodyPlaceholder")}
                                    rows={4}
                                    className="text-sm resize-none"
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label htmlFor="interactive-footer" className="text-xs">{t("footerLabel")}</Label>
                                <Input
                                    id="interactive-footer"
                                    value={footer}
                                    onChange={(e) => setFooter(e.target.value)}
                                    placeholder={t("footerPlaceholder")}
                                    className="text-sm h-11 sm:h-9"
                                />
                            </div>

                            {/* Dynamic Buttons */}
                            <div className="space-y-3 pt-3 border-t border-border">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-xs text-muted-foreground">
                                        {t("buttonsCount", { count: buttons.length })}
                                    </span>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleAddButton}
                                        disabled={buttons.length >= 10}
                                        className="shadow-none rounded-md h-11 sm:h-8 text-xs"
                                    >
                                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                        {t("addButton")}
                                    </Button>
                                </div>

                                <div className="space-y-2 max-h-80 overflow-y-auto pr-1 styled-scrollbar">
                                    {buttons.length === 0 && (
                                        <p className="text-xs text-muted-foreground text-center py-6 bg-muted rounded-md border border-dashed border-border">
                                            {t("noButtons")}
                                        </p>
                                    )}
                                    {buttons.map((btn, index) => (
                                        <div
                                            key={btn.id}
                                            className="p-3 rounded-md border border-border bg-muted space-y-2 text-xs"
                                        >
                                            <div className="grid grid-cols-1 sm:flex sm:items-center gap-2">
                                                <Label className="sr-only" htmlFor={`btn-type-${btn.id}`}>{t("buttonsLabel")}</Label>
                                                <div className="flex items-center gap-2 sm:shrink-0">
                                                    <span className="h-7 w-7 shrink-0 border border-border rounded-sm bg-card text-xs font-mono tnum flex items-center justify-center text-muted-foreground">
                                                        {index + 1}
                                                    </span>
                                                    <div className="w-full sm:w-36">
                                                        <Select
                                                            value={btn.type}
                                                            onValueChange={(val: ButtonType) =>
                                                                handleUpdateButton(btn.id, "type", val)
                                                            }
                                                        >
                                                            <SelectTrigger id={`btn-type-${btn.id}`} className="h-11 sm:h-9 w-full text-xs">
                                                                <SelectValue />
                                                            </SelectTrigger>
                                                            <SelectContent>
                                                                <SelectItem value="quick_reply">Quick Reply</SelectItem>
                                                                <SelectItem value="cta_url">Open URL</SelectItem>
                                                                <SelectItem value="cta_call">Call Phone</SelectItem>
                                                                <SelectItem value="cta_copy">Copy Code</SelectItem>
                                                                <SelectItem value="single_select">List Menu</SelectItem>
                                                            </SelectContent>
                                                        </Select>
                                                    </div>
                                                </div>
                                                <Input
                                                    value={btn.displayText}
                                                    onChange={(e) =>
                                                        handleUpdateButton(btn.id, "displayText", e.target.value)
                                                    }
                                                    placeholder={t("buttonLabelPlaceholder")}
                                                    aria-label={t("buttonLabelPlaceholder")}
                                                    className="h-11 sm:h-9 text-sm flex-1"
                                                />
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-11 w-11 sm:h-9 sm:w-9 text-muted-foreground hover:text-destructive shrink-0 self-start sm:self-auto"
                                                    onClick={() => handleRemoveButton(btn.id)}
                                                    aria-label={`${tCommon("delete")} ${index + 1}`}
                                                >
                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                            </div>

                                            <div className="sm:pl-9">
                                                {btn.type === "cta_url" && (
                                                    <Input
                                                        value={btn.value}
                                                        onChange={(e) =>
                                                            handleUpdateButton(btn.id, "value", e.target.value)
                                                        }
                                                        placeholder="https://example.com/promo"
                                                        aria-label="URL"
                                                        className="h-11 sm:h-9 text-xs font-mono"
                                                    />
                                                )}
                                                {btn.type === "cta_call" && (
                                                    <Input
                                                        value={btn.value}
                                                        onChange={(e) =>
                                                            handleUpdateButton(btn.id, "value", e.target.value)
                                                        }
                                                        placeholder="+6281234567890"
                                                        aria-label="Phone"
                                                        className="h-11 sm:h-9 text-xs font-mono"
                                                    />
                                                )}
                                                {btn.type === "cta_copy" && (
                                                    <Input
                                                        value={btn.value}
                                                        onChange={(e) =>
                                                            handleUpdateButton(btn.id, "value", e.target.value)
                                                        }
                                                        placeholder="CODE50"
                                                        aria-label="Copy code"
                                                        className="h-11 sm:h-9 text-xs font-mono"
                                                    />
                                                )}
                                                {btn.type === "quick_reply" && (
                                                    <Input
                                                        value={btn.value}
                                                        onChange={(e) =>
                                                            handleUpdateButton(btn.id, "value", e.target.value)
                                                        }
                                                        placeholder="btn_confirm"
                                                        aria-label="Button id"
                                                        className="h-11 sm:h-9 text-xs font-mono"
                                                    />
                                                )}
                                                {btn.type === "single_select" && (
                                                    <Input
                                                        value={btn.value}
                                                        onChange={(e) =>
                                                            handleUpdateButton(btn.id, "value", e.target.value)
                                                        }
                                                        placeholder="Option 1, Option 2, Option 3"
                                                        aria-label="List options"
                                                        className="h-11 sm:h-9 text-xs"
                                                    />
                                                )}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* Preview & send */}
                    <section className="lg:col-span-5 border border-border rounded-lg bg-card self-start">
                        <div className="p-3 sm:p-4 border-b border-border">
                            <h2 className="text-base font-semibold text-foreground">{t("mockupTitle")}</h2>
                            <p className="text-sm text-muted-foreground mt-1">{t("mockupDesc")}</p>
                        </div>
                        <div className="p-3 sm:p-4">
                            <div className="bg-muted p-3 sm:p-4 rounded-md border border-border flex flex-col items-center justify-center min-h-[280px]">
                                <div className="w-full max-w-xs bg-card rounded-lg border border-border overflow-hidden text-left">
                                    <div className="p-3 space-y-1.5">
                                        {title && (
                                            <p className="text-xs font-semibold text-foreground leading-tight">{title}</p>
                                        )}
                                        <p className="text-xs text-foreground whitespace-pre-wrap leading-relaxed">
                                            {body || "..."}
                                        </p>
                                        {footer && (
                                            <p className="text-xs text-muted-foreground pt-1 border-t border-border">
                                                {footer}
                                            </p>
                                        )}
                                    </div>

                                    {buttons.length > 0 && (
                                        <div className="border-t border-border divide-y divide-border">
                                            {buttons.map((btn) => (
                                                <div
                                                    key={btn.id}
                                                    className="py-2.5 px-3 text-center text-xs font-medium text-foreground flex items-center justify-center gap-1.5"
                                                >
                                                    {buttonIcon(btn.type)}
                                                    <span className="truncate">{btn.displayText || "Action"}</span>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <span className="text-xs text-muted-foreground mt-3">
                                    Native Flow Protocol Baileys
                                </span>
                            </div>

                            <Button
                                onClick={handleSendCustom}
                                disabled={isSendingCustom}
                                className="w-full mt-4 shadow-none rounded-md h-11 sm:h-9"
                            >
                                {isSendingCustom ? (
                                    <>
                                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                                        {t("sendingTo", { target: targetPhone })}
                                    </>
                                ) : (
                                    <>
                                        <Send className="h-4 w-4" aria-hidden="true" />
                                        {t("sendCustomButton")}
                                    </>
                                )}
                            </Button>
                        </div>
                    </section>
                </div>
            )}

            {/* Recent Activity */}
            {triggerLogs.length > 0 && (
                <section className="border border-border rounded-lg bg-card">
                    <div className="p-3 sm:p-4 border-b border-border flex items-center gap-2">
                        <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        <h2 className="text-base font-semibold text-foreground">{t("historyTitle")}</h2>
                    </div>
                    <div className="divide-y divide-border max-h-60 overflow-y-auto styled-scrollbar">
                        {triggerLogs.map((log) => (
                            <div key={log.id} className="px-3 sm:px-4 py-3 flex items-start justify-between gap-3 text-xs">
                                <div className="flex items-start gap-2 min-w-0">
                                    <span className={cn("led mt-1", log.status === "success" ? "led-live" : "led-error")} aria-hidden="true" />
                                    <div className="min-w-0">
                                        <div>
                                            <span className="font-medium text-foreground">{log.type}</span>
                                            <span className="text-muted-foreground mx-1.5">{t("to")}</span>
                                            <span className="font-mono text-foreground break-all">{log.target}</span>
                                        </div>
                                        {log.error && (
                                            <p className="text-xs text-destructive mt-0.5 break-all">{log.error}</p>
                                        )}
                                    </div>
                                </div>
                                <span className="text-xs text-muted-foreground font-mono tnum shrink-0">{log.timestamp}</span>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    );
}
