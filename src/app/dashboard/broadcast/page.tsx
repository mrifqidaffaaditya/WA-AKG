"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import {
    RefreshCw,
    Send,
    History,
    Eye,
    FileText,
    Image as ImageIcon,
    Video as VideoIcon,
    Music,
    Paperclip,
    BookmarkPlus,
    Plus,
    Trash2,
    ExternalLink,
    PhoneCall,
    Copy,
    Upload,
    X,
    FileUp,
    FileSpreadsheet,
    Download,
    Check,
    Table,
    Search,
    ChevronLeft,
    ChevronRight,
    RotateCcw,
    MousePointerClick
} from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { useSocket } from "@/components/chat/socket-context";
import { useTranslations } from "next-intl";
import {
    generateBroadcastCsvTemplate,
    parseBroadcastRecipients,
    BroadcastParseResult
} from "@/lib/broadcast-import";

type BroadcastMessageType = "text" | "image" | "video" | "audio" | "document" | "interactive";
type ButtonType = "quick_reply" | "cta_url" | "cta_call" | "cta_copy" | "single_select";

interface InteractiveButtonItem {
    id: string;
    type: ButtonType;
    displayText: string;
    value: string;
}

interface BroadcastProgress {
    broadcastId: string;
    status: "running" | "completed";
    total: number;
    sent: number;
    failed: number;
    current?: string | null;
    progress?: number;
    errors?: { jid: string; error: string }[];
    startedAt?: string;
    completedAt?: string;
}

interface BroadcastRecipient {
    id: string;
    jid: string;
    status: string;
    error: string | null;
    sentAt: string | null;
}

interface BroadcastLog {
    id: string;
    sessionId: string;
    type?: BroadcastMessageType;
    message: string;
    mediaUrl?: string | null;
    mediaType?: string | null;
    fileName?: string | null;
    interactiveData?: any;
    total: number;
    sent: number;
    failed: number;
    status: string;
    delay: number;
    startedAt: string;
    completedAt: string | null;
    _count?: { recipients: number };
    recipients?: BroadcastRecipient[];
    recipientsTotal?: number;
    recipientsLimit?: number;
    recipientsOffset?: number;
}

interface BroadcastTemplate {
    id: string;
    sessionId?: string | null;
    name: string;
    type: BroadcastMessageType;
    message?: string | null;
    mediaUrl?: string | null;
    mediaType?: string | null;
    fileName?: string | null;
    interactiveData?: any;
    createdAt: string;
    updatedAt: string;
}

const HISTORY_PAGE_SIZE = 20;
const TEMPLATE_PAGE_SIZE = 12;
const DETAIL_PAGE_SIZE = 25;

const TYPE_LABELS: Record<string, string> = {
    text: "teks",
    image: "gambar",
    video: "video",
    audio: "audio",
    document: "dokumen",
    interactive: "interaktif",
};

function Chip({ children, className = "" }: { children: ReactNode; className?: string }) {
    return (
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-sm border border-border px-1.5 py-0.5 text-[11px] leading-none text-muted-foreground ${className}`}>
            {children}
        </span>
    );
}

function Pager({
    offset,
    limit,
    total,
    onPrev,
    onNext,
    prevLabel,
    nextLabel,
}: {
    offset: number;
    limit: number;
    total: number;
    onPrev: () => void;
    onNext: () => void;
    prevLabel: string;
    nextLabel: string;
}) {
    const from = total === 0 ? 0 : offset + 1;
    const to = Math.min(offset + limit, total);
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground">
            <span className="font-mono tnum">{from}-{to} / {total}</span>
            <div className="flex items-center gap-2">
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onPrev}
                    disabled={offset <= 0}
                    className="h-11 gap-1 px-3 text-xs shadow-none sm:h-9"
                >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    {prevLabel}
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onNext}
                    disabled={offset + limit >= total}
                    className="h-11 gap-1 px-3 text-xs shadow-none sm:h-9"
                >
                    {nextLabel}
                    <ChevronRight className="h-3.5 w-3.5" />
                </Button>
            </div>
        </div>
    );
}

export default function BroadcastPage() {
    const t = useTranslations("broadcast");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();

    // Tabs
    const [activeTab, setActiveTab] = useState<"new" | "templates" | "history">("new");

    // Composer Form State
    const [contacts, setContacts] = useState("");
    const [messageType, setMessageType] = useState<BroadcastMessageType>("text");
    const [message, setMessage] = useState("");
    const [mediaSourceMode, setMediaSourceMode] = useState<"upload" | "url">("upload");
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [filePreview, setFilePreview] = useState<string | null>(null);
    const [mediaUrl, setMediaUrl] = useState("");
    const [fileName, setFileName] = useState("");
    const [ptt, setPtt] = useState(false);
    const [delay, setDelay] = useState([2000]);
    const [loading, setLoading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Interactive Composer State
    const [interactiveTitle, setInteractiveTitle] = useState("");
    const [interactiveBody, setInteractiveBody] = useState("");
    const [interactiveFooter, setInteractiveFooter] = useState("");
    const [buttons, setButtons] = useState<InteractiveButtonItem[]>([
        { id: "1", type: "quick_reply", displayText: "Konfirmasi Pesanan", value: "confirm" },
        { id: "2", type: "cta_url", displayText: "Kunjungi Website", value: "https://google.com" },
    ]);

    // Live Socket Progress
    const [broadcastProgress, setBroadcastProgress] = useState<BroadcastProgress | null>(null);

    // Saved Broadcast Templates
    const [templates, setTemplates] = useState<BroadcastTemplate[]>([]);
    const [templatesLoading, setTemplatesLoading] = useState(false);
    const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
    const [templateName, setTemplateName] = useState("");
    const [savingTemplate, setSavingTemplate] = useState(false);
    // Templates list query (server-side)
    const [templateQuery, setTemplateQuery] = useState("");
    const [templateType, setTemplateType] = useState("all");
    const [templateOffset, setTemplateOffset] = useState(0);
    const [templateTotal, setTemplateTotal] = useState(0);
    const [templateSearch, setTemplateSearch] = useState("");

    // History
    const [history, setHistory] = useState<BroadcastLog[]>([]);
    const [historyLoading, setHistoryLoading] = useState(false);
    const [selectedLog, setSelectedLog] = useState<BroadcastLog | null>(null);
    const [detailOpen, setDetailOpen] = useState(false);
    const [detailLoading, setDetailLoading] = useState(false);
    // History list query (server-side)
    const [historyQuery, setHistoryQuery] = useState("");
    const [historyStatus, setHistoryStatus] = useState("all");
    const [historyType, setHistoryType] = useState("all");
    const [historyOffset, setHistoryOffset] = useState(0);
    const [historyTotal, setHistoryTotal] = useState(0);
    const [historySearch, setHistorySearch] = useState("");
    // Detail recipients query (server-side)
    const [detailQuery, setDetailQuery] = useState("");
    const [detailStatus, setDetailStatus] = useState("all");
    const [detailOffset, setDetailOffset] = useState(0);
    const [detailTotal, setDetailTotal] = useState(0);
    const [detailSearch, setDetailSearch] = useState("");

    // Recipient Import Modal State
    const [importDialogOpen, setImportDialogOpen] = useState(false);
    const [importTab, setImportTab] = useState<"file" | "paste">("file");
    const [importRawText, setImportRawText] = useState("");
    const [importFileName, setImportFileName] = useState("");
    const [importParseResult, setImportParseResult] = useState<BroadcastParseResult | null>(null);
    const [importMode, setImportMode] = useState<"append" | "replace">("append");
    const [importSkipDuplicates, setImportSkipDuplicates] = useState(true);
    const [importAutoFormatIndo, setImportAutoFormatIndo] = useState(true);
    const [isDragOverImport, setIsDragOverImport] = useState(false);
    const importFileInputRef = useRef<HTMLInputElement>(null);

    // Re-parse when text or parsing options change
    useEffect(() => {
        if (!importRawText.trim()) {
            setImportParseResult(null);
            return;
        }
        const result = parseBroadcastRecipients(importRawText, {
            autoFormatIndo: importAutoFormatIndo,
            removeDuplicates: importSkipDuplicates
        });
        setImportParseResult(result);
    }, [importRawText, importSkipDuplicates, importAutoFormatIndo]);

    const handleDownloadTemplate = () => {
        const csvContent = generateBroadcastCsvTemplate();
        const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = "template_broadcast.csv";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success(t("downloadTemplate"));
    };

    const handleCopyTemplate = () => {
        const rawCsv = generateBroadcastCsvTemplate().replace(/^\uFEFF/, "");
        navigator.clipboard.writeText(rawCsv);
        toast.success(t("templateCopied"));
    };

    const handleFileImport = (file: File) => {
        if (!file) return;
        setImportFileName(file.name);
        const reader = new FileReader();
        reader.onload = (e) => {
            const content = (e.target?.result as string) || "";
            setImportRawText(content);
        };
        reader.readAsText(file, "UTF-8");
    };

    const handleApplyImport = () => {
        if (!importParseResult || importParseResult.validPhones.length === 0) {
            toast.error(t("noValidContactsFound"));
            return;
        }

        const newNumbers = importParseResult.validPhones;
        if (importMode === "replace") {
            setContacts(newNumbers.join("\n"));
        } else {
            const existing = contacts.trim()
                ? contacts.split(/[\n,]+/).map(s => s.trim()).filter(Boolean)
                : [];
            const merged = Array.from(new Set([...existing, ...newNumbers]));
            setContacts(merged.join("\n"));
        }

        toast.success(t("importSuccessToast", { count: newNumbers.length }));
        setImportDialogOpen(false);
    };

    const { socket, joinSession } = useSocket();

    // Clean up file preview URL on unmount or file change
    useEffect(() => {
        if (!selectedFile) {
            setFilePreview(null);
            return;
        }
        const objectUrl = URL.createObjectURL(selectedFile);
        setFilePreview(objectUrl);
        return () => URL.revokeObjectURL(objectUrl);
    }, [selectedFile]);

    // Socket for progress updates
    useEffect(() => {
        if (!socket || !sessionId) return;

        const onConnect = () => joinSession(sessionId);
        if (socket.connected) joinSession(sessionId);
        socket.on("connect", onConnect);

        const handler = (data: BroadcastProgress) => {
            setBroadcastProgress(data);
            if (data.status === "completed") {
                setLoading(false);
                fetchHistory();
                if (data.failed === 0) {
                    toast.success(t("completeSuccess", { sent: data.sent }));
                } else {
                    toast.warning(t("completeWarning", { sent: data.sent, failed: data.failed }));
                }
            }
        };

        socket.on("broadcast.progress", handler);
        return () => {
            socket.off("connect", onConnect);
            socket.off("broadcast.progress", handler);
        };
    }, [sessionId, socket, joinSession, t]);

    // Debounced searches (250ms) so lists filter on the server, not per keystroke
    useEffect(() => {
        const id = setTimeout(() => setHistorySearch(historyQuery.trim()), 250);
        return () => clearTimeout(id);
    }, [historyQuery]);

    useEffect(() => {
        const id = setTimeout(() => setTemplateSearch(templateQuery.trim()), 250);
        return () => clearTimeout(id);
    }, [templateQuery]);

    useEffect(() => {
        const id = setTimeout(() => setDetailSearch(detailQuery.trim()), 250);
        return () => clearTimeout(id);
    }, [detailQuery]);

    // Fetch history (server-side search, filter, pagination)
    const fetchHistory = useCallback(async () => {
        if (!sessionId) return;
        setHistoryLoading(true);
        try {
            const qs = new URLSearchParams();
            qs.set("limit", String(HISTORY_PAGE_SIZE));
            qs.set("offset", String(historyOffset));
            if (historySearch) qs.set("q", historySearch);
            if (historyStatus !== "all") qs.set("status", historyStatus);
            if (historyType !== "all") qs.set("type", historyType);
            const res = await fetch(`/api/messages/${sessionId}/broadcast/history?${qs.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setHistory(data.data || []);
                setHistoryTotal(typeof data.total === "number" ? data.total : 0);
            }
        } catch (e) {
            console.error("Failed to fetch broadcast history", e);
        } finally {
            setHistoryLoading(false);
        }
    }, [sessionId, historySearch, historyStatus, historyType, historyOffset]);

    // Fetch templates (server-side search, filter, pagination)
    const fetchTemplates = useCallback(async () => {
        if (!sessionId) return;
        setTemplatesLoading(true);
        try {
            const qs = new URLSearchParams();
            qs.set("limit", String(TEMPLATE_PAGE_SIZE));
            qs.set("offset", String(templateOffset));
            if (templateSearch) qs.set("q", templateSearch);
            if (templateType !== "all") qs.set("type", templateType);
            const res = await fetch(`/api/messages/${sessionId}/broadcast/templates?${qs.toString()}`);
            if (res.ok) {
                const data = await res.json();
                setTemplates(data.data || []);
                setTemplateTotal(typeof data.total === "number" ? data.total : 0);
            }
        } catch (e) {
            console.error("Failed to fetch templates", e);
        } finally {
            setTemplatesLoading(false);
        }
    }, [sessionId, templateSearch, templateType, templateOffset]);

    // Load data on mount & tab switch
    useEffect(() => {
        if (sessionId) {
            if (activeTab === "history") fetchHistory();
            if (activeTab === "templates") fetchTemplates();
        }
    }, [activeTab, sessionId, fetchHistory, fetchTemplates]);

    // Fetch detail with paginated / filtered recipients
    const loadDetail = useCallback(async (logId: string, params: { q: string; status: string; offset: number }) => {
        if (!sessionId) {
            setDetailLoading(false);
            return;
        }
        setDetailLoading(true);
        try {
            const qs = new URLSearchParams();
            qs.set("limit", String(DETAIL_PAGE_SIZE));
            qs.set("offset", String(params.offset));
            if (params.q) qs.set("q", params.q);
            if (params.status !== "all") qs.set("status", params.status);
            const res = await fetch(`/api/messages/${sessionId}/broadcast/history/${logId}?${qs.toString()}`);
            if (res.ok) {
                const data = await res.json();
                if (data.data) {
                    setSelectedLog(data.data);
                    setDetailTotal(typeof data.data.recipientsTotal === "number" ? data.data.recipientsTotal : 0);
                }
            }
        } catch (e) {
            console.error("Failed to fetch broadcast detail", e);
        } finally {
            setDetailLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        if (!detailOpen || !selectedLog?.id) return;
        loadDetail(selectedLog.id, { q: detailSearch, status: detailStatus, offset: detailOffset });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [detailOpen, detailSearch, detailStatus, detailOffset, loadDetail]);

    // Open detail modal
    const openDetail = (log: BroadcastLog) => {
        setSelectedLog(log);
        setDetailLoading(true);
        setDetailQuery("");
        setDetailSearch("");
        setDetailStatus("all");
        setDetailOffset(0);
        setDetailTotal(log._count?.recipients ?? log.recipients?.length ?? 0);
        setDetailOpen(true);
    };

    const normalizeRecipientInput = (input: string): string | null => {
        let clean = input.trim();
        if (!clean) return null;
        if (clean.endsWith("@g.us") || clean.endsWith("@newsletter")) {
            return clean;
        }
        if (clean.includes("@")) {
            const [user, server] = clean.split("@");
            const numeric = user.replace(/\D/g, "");
            if (!numeric) return null;
            return `${numeric}@${server || "s.whatsapp.net"}`;
        }
        clean = clean.replace(/\D/g, "");
        if (!clean) return null;
        if (clean.startsWith("0")) {
            clean = "62" + clean.substring(1);
        }
        return `${clean}@s.whatsapp.net`;
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setSelectedFile(file);
            if (!fileName) setFileName(file.name);
        }
    };

    const clearFile = () => {
        setSelectedFile(null);
        setFilePreview(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

    // Button management for interactive messages
    const addButton = () => {
        if (buttons.length >= 3) {
            toast.warning(t("maxButtonsHint"));
            return;
        }
        const newId = String(Date.now());
        setButtons([...buttons, { id: newId, type: "quick_reply", displayText: `Button ${buttons.length + 1}`, value: `btn_${newId}` }]);
    };

    const updateButton = (id: string, field: keyof InteractiveButtonItem, val: string) => {
        setButtons(buttons.map(b => b.id === id ? { ...b, [field]: val } : b));
    };

    const removeButton = (id: string) => {
        setButtons(buttons.filter(b => b.id !== id));
    };

    // Presets for interactive messages
    const interactivePresets = [
        {
            id: "quick_reply",
            name: "Konfirmasi Cepat (Quick Reply)",
            payload: {
                title: "Konfirmasi Pesanan",
                body: "Halo! Terima kasih telah menghubungi kami. Silakan konfirmasi pesanan Anda dengan memilih salah satu tombol di bawah:",
                footer: "Pilih untuk membalas",
                buttons: [
                    { id: "1", type: "quick_reply" as const, displayText: "Konfirmasi", value: "confirm_yes" },
                    { id: "2", type: "quick_reply" as const, displayText: "Batalkan", value: "confirm_no" },
                    { id: "3", type: "quick_reply" as const, displayText: "Tanya CS", value: "confirm_cs" }
                ]
            }
        },
        {
            id: "promo_cta",
            name: "Promo & CTA Link (Diskon 50%)",
            payload: {
                title: "Promo Spesial Hari Ini",
                body: "Dapatkan diskon potongan 50% untuk semua produk favorit Anda. Gunakan kode promo berikut sekarang!",
                footer: "Syarat & ketentuan berlaku",
                buttons: [
                    { id: "1", type: "cta_url" as const, displayText: "Kunjungi Website", value: "https://google.com" },
                    { id: "2", type: "cta_call" as const, displayText: "Hubungi Hotline", value: "+628123456789" },
                    { id: "3", type: "cta_copy" as const, displayText: "Salin DISKON50", value: "DISKON50" }
                ]
            }
        },
        {
            id: "customer_support",
            name: "Bantuan & Layanan Pelanggan",
            payload: {
                title: "Pusat Bantuan Pelanggan",
                body: "Ada pertanyaan atau kendala? Tim dukungan kami siap melayani Anda 24/7.",
                footer: "Official Support Service",
                buttons: [
                    { id: "1", type: "quick_reply" as const, displayText: "Pertanyaan Umum (FAQ)", value: "faq" },
                    { id: "2", type: "cta_url" as const, displayText: "Live Chat Support", value: "https://wa.me/628123456789" },
                    { id: "3", type: "cta_copy" as const, displayText: "Salin Email CS", value: "support@example.com" }
                ]
            }
        }
    ];

    const applyPreset = (presetId: string) => {
        const preset = interactivePresets.find(p => p.id === presetId);
        if (!preset) return;
        setInteractiveTitle(preset.payload.title);
        setInteractiveBody(preset.payload.body);
        setInteractiveFooter(preset.payload.footer);
        setButtons(preset.payload.buttons.map(b => ({ ...b })));
        toast.info(t("presetLoaded", { name: preset.name }));
    };

    // Load saved template into composer
    const applySavedTemplate = (tmpl: BroadcastTemplate) => {
        setMessageType(tmpl.type || "text");
        setMessage(tmpl.message || "");
        setMediaUrl(tmpl.mediaUrl || "");
        setFileName(tmpl.fileName || "");
        clearFile();

        if (tmpl.interactiveData) {
            setInteractiveTitle(tmpl.interactiveData.title || "");
            setInteractiveBody(tmpl.interactiveData.body || tmpl.message || "");
            setInteractiveFooter(tmpl.interactiveData.footer || "");
            if (Array.isArray(tmpl.interactiveData.buttons)) {
                setButtons(tmpl.interactiveData.buttons);
            }
        }
        setActiveTab("new");
        toast.info(t("presetLoaded", { name: tmpl.name }));
    };

    // Save current broadcast as template
    const handleSaveTemplate = async () => {
        if (!templateName.trim()) {
            toast.error("Nama template wajib diisi");
            return;
        }
        setSavingTemplate(true);
        try {
            const payload: any = {
                name: templateName.trim(),
                type: messageType,
                message: messageType === "interactive" ? (interactiveBody || message) : message,
                mediaUrl: mediaUrl || undefined,
                fileName: fileName || undefined,
            };
            if (messageType === "interactive") {
                payload.interactiveData = {
                    title: interactiveTitle,
                    body: interactiveBody || message,
                    footer: interactiveFooter,
                    buttons
                };
            }
            const res = await fetch(`/api/messages/${sessionId}/broadcast/templates`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();
            if (res.ok) {
                toast.success(t("templateSavedSuccess"));
                setSaveTemplateOpen(false);
                setTemplateName("");
                setTemplateOffset(0);
                if (templateOffset === 0) fetchTemplates();
            } else {
                toast.error(data.message || "Failed to save template");
            }
        } catch (e: any) {
            toast.error(e.message || "Error saving template");
        } finally {
            setSavingTemplate(false);
        }
    };

    // Delete saved template
    const handleDeleteTemplate = async (templateId: string) => {
        try {
            const res = await fetch(`/api/messages/${sessionId}/broadcast/templates/${templateId}`, {
                method: "DELETE"
            });
            if (res.ok) {
                toast.success(t("templateDeletedSuccess"));
                if (templates.length <= 1 && templateOffset > 0) {
                    setTemplateOffset(Math.max(0, templateOffset - TEMPLATE_PAGE_SIZE));
                } else {
                    fetchTemplates();
                }
            } else {
                toast.error("Failed to delete template");
            }
        } catch (e) {
            toast.error("Error deleting template");
        }
    };

    // Send Broadcast
    const handleSend = async () => {
        if (!sessionId) return toast.error(t("noActiveSession"));

        const recipients = Array.from(
            new Set(contacts.split(/[\n,]+/).map(normalizeRecipientInput).filter((s): s is string => Boolean(s)))
        );

        if (recipients.length === 0) {
            return toast.error(t("recipientsRequired"));
        }

        if (messageType === "text" && !message.trim()) {
            return toast.error(t("messageRequired"));
        }

        if (["image", "video", "audio", "document"].includes(messageType) && !selectedFile && !mediaUrl.trim()) {
            return toast.error("Please provide a file or media URL");
        }

        if (messageType === "interactive" && !interactiveBody.trim() && !message.trim()) {
            return toast.error("Interactive body text is required");
        }

        setLoading(true);
        setBroadcastProgress(null);

        try {
            let res: Response;

            if (selectedFile) {
                // Send via FormData
                const formData = new FormData();
                formData.append("recipients", JSON.stringify(recipients));
                formData.append("type", messageType);
                formData.append("message", messageType === "interactive" ? (interactiveBody || message) : message);
                formData.append("file", selectedFile);
                if (fileName) formData.append("fileName", fileName);
                if (mediaUrl) formData.append("mediaUrl", mediaUrl);
                formData.append("ptt", ptt ? "true" : "false");
                formData.append("delay", String(delay[0]));

                if (messageType === "interactive") {
                    formData.append("interactiveData", JSON.stringify({
                        title: interactiveTitle,
                        body: interactiveBody || message,
                        footer: interactiveFooter,
                        buttons: buttons.map(b => ({
                            type: b.type,
                            displayText: b.displayText,
                            id: b.type === "quick_reply" ? (b.value || b.id) : undefined,
                            url: b.type === "cta_url" ? b.value : undefined,
                            phoneNumber: b.type === "cta_call" ? b.value : undefined,
                            copyCode: b.type === "cta_copy" ? b.value : undefined,
                        }))
                    }));
                }

                res = await fetch(`/api/messages/${sessionId}/broadcast`, {
                    method: "POST",
                    body: formData
                });
            } else {
                // Send via JSON
                const payload: any = {
                    recipients,
                    type: messageType,
                    message: messageType === "interactive" ? (interactiveBody || message) : message,
                    mediaUrl: mediaUrl.trim() || undefined,
                    fileName: fileName.trim() || undefined,
                    ptt,
                    delay: delay[0]
                };

                if (messageType === "interactive") {
                    payload.interactiveData = {
                        title: interactiveTitle,
                        body: interactiveBody || message,
                        footer: interactiveFooter,
                        buttons: buttons.map(b => ({
                            type: b.type,
                            displayText: b.displayText,
                            id: b.type === "quick_reply" ? (b.value || b.id) : undefined,
                            url: b.type === "cta_url" ? b.value : undefined,
                            phoneNumber: b.type === "cta_call" ? b.value : undefined,
                            copyCode: b.type === "cta_copy" ? b.value : undefined,
                        }))
                    };
                }

                res = await fetch(`/api/messages/${sessionId}/broadcast`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });
            }

            const data = await res.json();

            if (res.ok) {
                toast.info(t("broadcastStarted", { count: recipients.length }));
            } else {
                toast.error(data.message || t("failedToStart"));
                setLoading(false);
            }
        } catch (e: any) {
            console.error(e);
            toast.error(t("errorSending"));
            setLoading(false);
        }
    };

    const recipientCount = Array.from(
        new Set(contacts.split(/[\n,]+/).map(normalizeRecipientInput).filter((s): s is string => Boolean(s)))
    ).length;

    const formatJid = (jid: string) => {
        if (!jid) return "-";
        return jid.replace("@s.whatsapp.net", "").replace("@g.us", " (Group)");
    };

    const formatTime = (ts: string) => {
        const d = new Date(ts);
        return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    };

    const tabs = [
        { id: "new" as const, label: t("tabNew"), icon: Send },
        { id: "templates" as const, label: t("tabTemplates"), icon: BookmarkPlus },
        { id: "history" as const, label: t("tabHistory"), icon: History },
    ];

    const messageTypeOptions: { type: BroadcastMessageType; label: string; icon: any }[] = [
        { type: "text", label: t("typeText"), icon: FileText },
        { type: "image", label: t("typeImage"), icon: ImageIcon },
        { type: "video", label: t("typeVideo"), icon: VideoIcon },
        { type: "audio", label: t("typeAudio"), icon: Music },
        { type: "document", label: t("typeDocument"), icon: Paperclip },
        { type: "interactive", label: t("typeInteractive"), icon: MousePointerClick },
    ];

    return (
        <SessionGuard>
            <div className="space-y-6">
                {/* Page header */}
                <div>
                    <h2 className="text-xl font-semibold">{t("title")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
                </div>

                {/* Tabs */}
                <div className="styled-scrollbar flex gap-6 overflow-x-auto border-b border-border">
                    {tabs.map(tab => (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            aria-current={activeTab === tab.id ? "page" : undefined}
                            className={`-mb-px flex h-11 shrink-0 items-center gap-2 border-b-2 px-1 text-sm transition-colors ${
                                activeTab === tab.id
                                    ? "border-foreground font-medium text-foreground"
                                    : "border-transparent text-muted-foreground hover:text-foreground"
                            }`}
                        >
                            <tab.icon className="h-4 w-4" aria-hidden="true" />
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Tab: New Broadcast */}
                {activeTab === "new" && (
                    <div className="space-y-4">
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                            {/* Recipients */}
                            <section className="flex flex-col rounded-lg border border-border bg-card lg:col-span-5">
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
                                    <div className="min-w-0">
                                        <h3 className="text-sm font-medium">{t("recipientsTitle")}</h3>
                                        <p className="mt-0.5 text-xs text-muted-foreground">{t("recipientsDescription")}</p>
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setImportDialogOpen(true)}
                                            disabled={loading}
                                            className="h-11 gap-1.5 px-3 text-xs shadow-none sm:h-9"
                                        >
                                            <FileUp className="h-4 w-4" aria-hidden="true" />
                                            {t("importContacts")}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="icon"
                                            onClick={handleDownloadTemplate}
                                            disabled={loading}
                                            aria-label={t("downloadTemplate")}
                                            title={t("downloadTemplate")}
                                            className="h-11 w-11 text-muted-foreground shadow-none hover:text-foreground sm:h-9 sm:w-9"
                                        >
                                            <Download className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    </div>
                                </div>
                                <div className="flex flex-1 flex-col gap-4 px-4 py-4">
                                    <div className="flex flex-1 flex-col gap-2">
                                        <Label htmlFor="broadcast-contacts">{t("targetLabel")}</Label>
                                        <Textarea
                                            id="broadcast-contacts"
                                            placeholder={"628123456789\n628987654321"}
                                            className="min-h-[180px] flex-1 font-mono text-sm"
                                            value={contacts}
                                            onChange={e => setContacts(e.target.value)}
                                            disabled={loading}
                                        />
                                        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                            <span className="tnum">{t("numbersIdentified", { count: recipientCount })}</span>
                                            {recipientCount > 0 && (
                                                <span className="flex items-center gap-1.5 font-mono tnum text-foreground">
                                                    <span className="led led-live" aria-hidden="true" />
                                                    {recipientCount}
                                                </span>
                                            )}
                                        </div>
                                    </div>

                                    {/* Delay */}
                                    <div className="space-y-2 border-t border-border pt-3">
                                        <div className="flex items-center justify-between gap-2">
                                            <Label>{t("delayLabel")}</Label>
                                            <span className="font-mono text-xs tnum text-foreground">
                                                {(delay[0] / 1000).toFixed(1)}s
                                            </span>
                                        </div>
                                        <Slider
                                            aria-label={t("delayLabel")}
                                            defaultValue={[2000]}
                                            min={1000}
                                            max={15000}
                                            step={500}
                                            value={delay}
                                            onValueChange={setDelay}
                                            disabled={loading}
                                        />
                                        <p className="text-xs text-muted-foreground">{t("delayAntarPesan")}</p>
                                    </div>
                                </div>
                            </section>

                            {/* Composer */}
                            <section className="flex flex-col rounded-lg border border-border bg-card lg:col-span-7">
                                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
                                    <div className="min-w-0">
                                        <h3 className="text-sm font-medium">{t("messageTitle")}</h3>
                                        <p className="mt-0.5 text-xs text-muted-foreground">{t("subtitle")}</p>
                                    </div>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setSaveTemplateOpen(true)}
                                        disabled={loading}
                                        className="h-11 gap-1.5 px-3 text-xs shadow-none sm:h-9"
                                    >
                                        <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
                                        {t("saveAsTemplate")}
                                    </Button>
                                </div>
                                <div className="space-y-4 px-4 py-4">
                                    {/* Message type */}
                                    <div className="space-y-2">
                                        <p className="text-xs font-medium text-muted-foreground">{t("typeLabel")}</p>
                                        <div role="group" aria-label={t("typeLabel")} className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                                            {messageTypeOptions.map(opt => (
                                                <button
                                                    key={opt.type}
                                                    type="button"
                                                    onClick={() => setMessageType(opt.type)}
                                                    aria-pressed={messageType === opt.type}
                                                    className={`flex h-11 items-center gap-2 rounded-md border px-3 text-left text-xs transition-colors ${
                                                        messageType === opt.type
                                                            ? "border-primary bg-primary/5 text-foreground"
                                                            : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                                                    }`}
                                                >
                                                    <opt.icon
                                                        className={`h-4 w-4 shrink-0 ${messageType === opt.type ? "text-primary" : "text-muted-foreground"}`}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="truncate">{opt.label}</span>
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Media */}
                                    {["image", "video", "audio", "document"].includes(messageType) && (
                                        <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <span className="flex items-center gap-1.5 text-xs font-medium">
                                                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                                                    {t("mediaSource")}
                                                </span>
                                                <div className="flex items-center rounded-md border border-border bg-card p-0.5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setMediaSourceMode("upload")}
                                                        aria-pressed={mediaSourceMode === "upload"}
                                                        className={`h-11 rounded-sm px-3 text-xs transition-colors sm:h-9 ${
                                                            mediaSourceMode === "upload"
                                                                ? "bg-secondary text-foreground"
                                                                : "text-muted-foreground hover:text-foreground"
                                                        }`}
                                                    >
                                                        {t("uploadFile")}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => setMediaSourceMode("url")}
                                                        aria-pressed={mediaSourceMode === "url"}
                                                        className={`h-11 rounded-sm px-3 text-xs transition-colors sm:h-9 ${
                                                            mediaSourceMode === "url"
                                                                ? "bg-secondary text-foreground"
                                                                : "text-muted-foreground hover:text-foreground"
                                                        }`}
                                                    >
                                                        {t("mediaUrl")}
                                                    </button>
                                                </div>
                                            </div>

                                            {mediaSourceMode === "upload" ? (
                                                <div className="space-y-2">
                                                    <input
                                                        ref={fileInputRef}
                                                        type="file"
                                                        className="hidden"
                                                        aria-label={t("chooseFile")}
                                                        accept={
                                                            messageType === "image" ? "image/*" :
                                                            messageType === "video" ? "video/*" :
                                                            messageType === "audio" ? "audio/*" :
                                                            "*/*"
                                                        }
                                                        onChange={handleFileChange}
                                                    />

                                                    {!selectedFile ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => fileInputRef.current?.click()}
                                                            className="flex w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-border px-4 py-6 text-center transition-colors hover:border-primary/50 hover:bg-card"
                                                        >
                                                            <Upload className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                                                            <span className="text-sm font-medium">{t("chooseFile")}</span>
                                                            <span className="text-xs text-muted-foreground">
                                                                {messageType === "image" && "PNG, JPG, WebP maks 25 MB"}
                                                                {messageType === "video" && "MP4, MKV maks 50 MB"}
                                                                {messageType === "audio" && "MP3, OGG, WAV, M4A maks 25 MB"}
                                                                {messageType === "document" && "PDF, DOCX, ZIP maks 50 MB"}
                                                            </span>
                                                        </button>
                                                    ) : (
                                                        <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-card px-3 py-2">
                                                            <div className="flex min-w-0 items-center gap-2">
                                                                {messageType === "image" && <ImageIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                                                                {messageType === "video" && <VideoIcon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                                                                {messageType === "audio" && <Music className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                                                                {messageType === "document" && <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                                                                <span className="min-w-0 truncate font-mono text-xs">{selectedFile.name}</span>
                                                                <span className="shrink-0 font-mono text-xs tnum text-muted-foreground">
                                                                    {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                                                                </span>
                                                            </div>
                                                            <Button
                                                                type="button"
                                                                variant="ghost"
                                                                size="icon"
                                                                onClick={clearFile}
                                                                aria-label={t("removeFile")}
                                                                title={t("removeFile")}
                                                                className="h-11 w-11 shrink-0 text-muted-foreground shadow-none hover:text-destructive sm:h-9 sm:w-9"
                                                            >
                                                                <X className="h-4 w-4" aria-hidden="true" />
                                                            </Button>
                                                        </div>
                                                    )}

                                                    {filePreview && messageType === "image" && (
                                                        <div className="mt-2 flex max-h-48 items-center justify-center overflow-hidden rounded-md border border-border bg-muted">
                                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                                            <img src={filePreview} alt="Pratinjau gambar" className="max-h-48 object-contain" />
                                                        </div>
                                                    )}
                                                    {filePreview && messageType === "audio" && (
                                                        <audio controls src={filePreview} className="mt-2 w-full" />
                                                    )}
                                                </div>
                                            ) : (
                                                <Input
                                                    placeholder={t("mediaUrlPlaceholder")}
                                                    aria-label={t("mediaUrl")}
                                                    className="h-11 bg-card sm:h-9"
                                                    value={mediaUrl}
                                                    onChange={e => setMediaUrl(e.target.value)}
                                                />
                                            )}

                                            {messageType === "document" && (
                                                <div className="space-y-1.5">
                                                    <Label htmlFor="broadcast-file-name" className="text-xs">{t("fileNameLabel")}</Label>
                                                    <Input
                                                        id="broadcast-file-name"
                                                        placeholder="file.pdf"
                                                        className="h-11 bg-card sm:h-9"
                                                        value={fileName}
                                                        onChange={e => setFileName(e.target.value)}
                                                    />
                                                </div>
                                            )}

                                            {messageType === "audio" && (
                                                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                                                    <Label htmlFor="broadcast-ptt" className="text-xs font-medium">{t("voiceNote")}</Label>
                                                    <Switch id="broadcast-ptt" checked={ptt} onCheckedChange={setPtt} />
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* Interactive */}
                                    {messageType === "interactive" && (
                                        <div className="space-y-4 rounded-lg border border-border bg-muted/40 p-3">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <Label htmlFor="broadcast-preset" className="text-xs font-medium">
                                                    {t("loadPreset")}
                                                </Label>
                                                <Select onValueChange={applyPreset}>
                                                    <SelectTrigger id="broadcast-preset" className="h-11 w-full text-xs sm:h-9 sm:w-[220px]">
                                                        <SelectValue placeholder={t("selectPreset")} />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {interactivePresets.map(p => (
                                                            <SelectItem key={p.id} value={p.id} className="text-xs">
                                                                {p.name}
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="broadcast-interactive-title" className="text-xs">{t("interactiveTitle")}</Label>
                                                <Input
                                                    id="broadcast-interactive-title"
                                                    placeholder="Pengumuman / Judul Pesan"
                                                    className="h-11 bg-card sm:h-9"
                                                    value={interactiveTitle}
                                                    onChange={e => setInteractiveTitle(e.target.value)}
                                                />
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="broadcast-interactive-body" className="text-xs font-medium">{t("messageLabel")} *</Label>
                                                <Textarea
                                                    id="broadcast-interactive-body"
                                                    placeholder="Halo, silakan pilih salah satu tombol berikut."
                                                    className="min-h-[90px] bg-card text-sm"
                                                    value={interactiveBody}
                                                    onChange={e => {
                                                        setInteractiveBody(e.target.value);
                                                        setMessage(e.target.value);
                                                    }}
                                                />
                                            </div>

                                            <div className="space-y-1.5">
                                                <Label htmlFor="broadcast-interactive-footer" className="text-xs">{t("interactiveFooter")}</Label>
                                                <Input
                                                    id="broadcast-interactive-footer"
                                                    placeholder="Balas dengan memilih tombol di bawah"
                                                    className="h-11 bg-card sm:h-9"
                                                    value={interactiveFooter}
                                                    onChange={e => setInteractiveFooter(e.target.value)}
                                                />
                                            </div>

                                            {/* Buttons builder */}
                                            <div className="space-y-2 border-t border-border pt-3">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="text-xs font-medium">
                                                        {t("buttonsLabel")} <span className="font-mono tnum text-muted-foreground">{buttons.length}/3</span>
                                                    </span>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        onClick={addButton}
                                                        disabled={buttons.length >= 3}
                                                        className="h-11 gap-1 px-3 text-xs shadow-none sm:h-9"
                                                    >
                                                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                                        {t("addButton")}
                                                    </Button>
                                                </div>

                                                <div className="space-y-2">
                                                    {buttons.map(btn => (
                                                        <div key={btn.id} className="space-y-2 rounded-md border border-border bg-card p-3">
                                                            <div className="flex items-center gap-2">
                                                                <Select
                                                                    value={btn.type}
                                                                    onValueChange={(val: ButtonType) => updateButton(btn.id, "type", val)}
                                                                >
                                                                    <SelectTrigger className="h-11 flex-1 text-xs sm:h-9 sm:w-[160px] sm:flex-none" aria-label={t("buttonType")}>
                                                                        <SelectValue />
                                                                    </SelectTrigger>
                                                                    <SelectContent>
                                                                        <SelectItem value="quick_reply" className="text-xs">{t("btnQuickReply")}</SelectItem>
                                                                        <SelectItem value="cta_url" className="text-xs">{t("btnCtaUrl")}</SelectItem>
                                                                        <SelectItem value="cta_call" className="text-xs">{t("btnCtaCall")}</SelectItem>
                                                                        <SelectItem value="cta_copy" className="text-xs">{t("btnCtaCopy")}</SelectItem>
                                                                    </SelectContent>
                                                                </Select>
                                                                <Button
                                                                    type="button"
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    onClick={() => removeButton(btn.id)}
                                                                    aria-label={tCommon("delete")}
                                                                    className="h-11 w-11 shrink-0 text-muted-foreground shadow-none hover:text-destructive sm:h-9 sm:w-9"
                                                                >
                                                                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                                </Button>
                                                            </div>

                                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                                <Input
                                                                    placeholder={t("buttonText")}
                                                                    aria-label={t("buttonText")}
                                                                    value={btn.displayText}
                                                                    onChange={e => updateButton(btn.id, "displayText", e.target.value)}
                                                                    className="h-11 text-xs sm:h-9"
                                                                />
                                                                <Input
                                                                    placeholder={
                                                                        btn.type === "cta_url" ? "https://example.com" :
                                                                        btn.type === "cta_call" ? "+628123456789" :
                                                                        btn.type === "cta_copy" ? "KODEKUPON" :
                                                                        "ID / Payload"
                                                                    }
                                                                    aria-label={t("buttonValue")}
                                                                    value={btn.value}
                                                                    onChange={e => updateButton(btn.id, "value", e.target.value)}
                                                                    className="h-11 text-xs sm:h-9"
                                                                />
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* Preview */}
                                            <div className="border-t border-border pt-3">
                                                <p className="mb-2 text-xs font-medium text-muted-foreground">{t("preview")}</p>
                                                <div className="max-w-sm space-y-2 rounded-lg border border-border bg-card p-3">
                                                    {interactiveTitle && (
                                                        <p className="text-sm font-medium text-foreground">{interactiveTitle}</p>
                                                    )}
                                                    <p className="whitespace-pre-wrap text-xs text-foreground">
                                                        {interactiveBody || message || "Pratinjau isi pesan interaktif."}
                                                    </p>
                                                    {interactiveFooter && (
                                                        <p className="text-[11px] text-muted-foreground">{interactiveFooter}</p>
                                                    )}
                                                    <div className="space-y-1 border-t border-border pt-2">
                                                        {buttons.map((b, i) => (
                                                            <div
                                                                key={i}
                                                                className="flex items-center justify-center gap-1.5 rounded-sm border border-border bg-muted/60 px-3 py-2 text-xs text-foreground"
                                                            >
                                                                {b.type === "cta_url" && <ExternalLink className="h-3 w-3" aria-hidden="true" />}
                                                                {b.type === "cta_call" && <PhoneCall className="h-3 w-3" aria-hidden="true" />}
                                                                {b.type === "cta_copy" && <Copy className="h-3 w-3" aria-hidden="true" />}
                                                                <span className="truncate">{b.displayText || `Tombol ${i + 1}`}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                </div>
                                            </div>
                                        </div>
                                    )}

                                    {/* Message / caption */}
                                    {messageType !== "interactive" && (
                                        <div className="space-y-2">
                                            <Label htmlFor="broadcast-message">
                                                {["image", "video", "document"].includes(messageType) ? t("captionLabel") : t("messageLabel")}
                                            </Label>
                                            <Textarea
                                                id="broadcast-message"
                                                placeholder={t("messagePlaceholder")}
                                                className="min-h-[140px]"
                                                value={message}
                                                onChange={e => setMessage(e.target.value)}
                                                disabled={loading}
                                            />
                                        </div>
                                    )}
                                </div>
                            </section>
                        </div>

                        {/* Primary action */}
                        <div className="flex flex-col gap-3 rounded-lg border border-border bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                <span className="tnum">{t("numbersIdentified", { count: recipientCount })}</span>
                                <span className="font-mono tnum">{(delay[0] / 1000).toFixed(1)}s</span>
                            </div>
                            <Button
                                type="button"
                                size="lg"
                                className="h-11 w-full shadow-none sm:w-auto"
                                onClick={handleSend}
                                disabled={loading || !sessionId || recipientCount === 0}
                            >
                                {loading
                                    ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    : <Send className="h-4 w-4" aria-hidden="true" />}
                                {loading ? t("broadcasting") : t("startButton")}
                            </Button>
                        </div>

                        {/* Live progress */}
                        {broadcastProgress && (
                            <section className="rounded-lg border border-border bg-card">
                                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
                                    <div className="flex min-w-0 items-start gap-2">
                                        <span
                                            className={`led mt-1.5 ${broadcastProgress.failed > 0 && broadcastProgress.status === "completed" ? "led-warn" : "led-live"}`}
                                            aria-hidden="true"
                                        />
                                        <div className="min-w-0">
                                            <h3 className="text-sm font-medium">
                                                {broadcastProgress.status === "running"
                                                    ? t("broadcastInProgress")
                                                    : broadcastProgress.failed === 0
                                                        ? t("broadcastCompleted")
                                                        : t("broadcastCompletedWithErrors")}
                                            </h3>
                                            <p className="mt-0.5 truncate font-mono text-xs text-muted-foreground">
                                                {broadcastProgress.broadcastId}
                                            </p>
                                        </div>
                                    </div>
                                    <span className="font-mono text-xs tnum text-muted-foreground">
                                        {broadcastProgress.sent + broadcastProgress.failed} / {broadcastProgress.total} ({broadcastProgress.progress || 0}%)
                                    </span>
                                </div>
                                <div className="space-y-4 px-4 py-4">
                                    <Progress
                                        value={broadcastProgress.progress || 0}
                                        className="h-2 rounded-sm"
                                        indicatorClassName="rounded-sm"
                                    />

                                    <div className="grid grid-cols-3 divide-x divide-border rounded-md border border-border">
                                        <div className="px-3 py-3">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <span className="led led-live" aria-hidden="true" />
                                                {t("sent")}
                                            </div>
                                            <div className="mt-1 font-mono text-xl tnum">{broadcastProgress.sent}</div>
                                        </div>
                                        <div className="px-3 py-3">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <span className="led led-error" aria-hidden="true" />
                                                {t("failed")}
                                            </div>
                                            <div className="mt-1 font-mono text-xl tnum">{broadcastProgress.failed}</div>
                                        </div>
                                        <div className="px-3 py-3">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <span className="led led-idle" aria-hidden="true" />
                                                {t("pending")}
                                            </div>
                                            <div className="mt-1 font-mono text-xl tnum">
                                                {broadcastProgress.total - broadcastProgress.sent - broadcastProgress.failed}
                                            </div>
                                        </div>
                                    </div>

                                    {broadcastProgress.status === "running" && broadcastProgress.current && (
                                        <div className="flex items-center gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-xs">
                                            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
                                            <span className="text-muted-foreground">{t("nowSending")}</span>
                                            <span className="truncate font-mono">{formatJid(broadcastProgress.current)}</span>
                                        </div>
                                    )}

                                    {broadcastProgress.status === "completed" && broadcastProgress.errors && broadcastProgress.errors.length > 0 && (
                                        <div className="space-y-2">
                                            <h4 className="flex items-center gap-1.5 text-xs font-medium">
                                                <span className="led led-error" aria-hidden="true" />
                                                {t("failed")} ({broadcastProgress.errors.length})
                                            </h4>
                                            <div className="styled-scrollbar max-h-40 overflow-y-auto rounded-md border border-border">
                                                {broadcastProgress.errors.map((err, i) => (
                                                    <div key={i} className="flex items-center justify-between gap-2 border-b border-border px-2 py-1.5 text-xs last:border-b-0">
                                                        <span className="truncate font-mono">{formatJid(err.jid)}</span>
                                                        <span className="max-w-[55%] truncate text-destructive">{err.error}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>
                        )}
                    </div>
                )}

                {/* Tab: Saved Templates */}
                {activeTab === "templates" && (
                    <section className="rounded-lg border border-border bg-card">
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border px-4 py-3">
                            <div className="min-w-0">
                                <h3 className="flex items-center gap-2 text-sm font-medium">
                                    <BookmarkPlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                    {t("savedTemplatesTitle")}
                                </h3>
                                <p className="mt-0.5 text-xs text-muted-foreground">{t("savedTemplatesDesc")}</p>
                            </div>
                            <Button
                                type="button"
                                size="sm"
                                onClick={() => { setActiveTab("new"); setSaveTemplateOpen(true); }}
                                className="h-11 gap-1.5 shadow-none sm:h-9"
                            >
                                <Plus className="h-4 w-4" aria-hidden="true" />
                                {t("saveAsTemplate")}
                            </Button>
                        </div>
                        <div className="space-y-4 px-4 py-4">
                            {/* Search + filter */}
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <div className="relative flex-1">
                                    <Search
                                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        value={templateQuery}
                                        onChange={e => { setTemplateQuery(e.target.value); setTemplateOffset(0); }}
                                        placeholder="Cari nama atau isi template"
                                        aria-label="Cari template"
                                        className="h-11 pl-9 sm:h-9"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <Select
                                        value={templateType}
                                        onValueChange={value => { setTemplateType(value); setTemplateOffset(0); }}
                                    >
                                        <SelectTrigger className="h-11 flex-1 text-xs sm:h-9 sm:w-[170px] sm:flex-none" aria-label="Filter tipe template">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all" className="text-xs">{tCommon("all")}</SelectItem>
                                            {messageTypeOptions.map(opt => (
                                                <SelectItem key={opt.type} value={opt.type} className="text-xs">
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {(templateQuery || templateType !== "all") && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            onClick={() => { setTemplateQuery(""); setTemplateType("all"); setTemplateOffset(0); }}
                                            aria-label="Reset filter"
                                            title="Reset filter"
                                            className="h-11 w-11 shrink-0 shadow-none sm:h-9 sm:w-9"
                                        >
                                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    )}
                                </div>
                            </div>

                            {templatesLoading ? (
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                                    {[0, 1, 2].map(i => (
                                        <div key={i} className="h-36 rounded-lg border border-border bg-muted/40" />
                                    ))}
                                </div>
                            ) : templates.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
                                    <BookmarkPlus className="h-8 w-8 opacity-50" aria-hidden="true" />
                                    <p className="text-sm">
                                        {templateSearch || templateType !== "all"
                                            ? "Tidak ada template yang cocok dengan filter."
                                            : t("noTemplates")}
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                                        {templates.map(tmpl => (
                                            <article
                                                key={tmpl.id}
                                                className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-background p-3"
                                            >
                                                <div className="space-y-2">
                                                    <div className="flex items-start justify-between gap-2">
                                                        <h4 className="min-w-0 flex-1 truncate text-sm font-medium">{tmpl.name}</h4>
                                                        <Chip>{TYPE_LABELS[tmpl.type] || tmpl.type}</Chip>
                                                    </div>
                                                    <p className="line-clamp-3 text-xs text-muted-foreground">
                                                        {tmpl.message || (tmpl.interactiveData?.body || tmpl.fileName || `Template ${TYPE_LABELS[tmpl.type] || tmpl.type}`)}
                                                    </p>
                                                    {tmpl.fileName && (
                                                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                            <Paperclip className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                            <span className="min-w-0 truncate font-mono">{tmpl.fileName}</span>
                                                        </div>
                                                    )}
                                                    {tmpl.interactiveData?.buttons && (
                                                        <div className="flex flex-wrap gap-1 pt-1">
                                                            {tmpl.interactiveData.buttons.slice(0, 3).map((b: any, idx: number) => (
                                                                <span key={idx} className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                                                    {b.displayText}
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                </div>

                                                <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
                                                    <span className="font-mono text-xs tnum text-muted-foreground">
                                                        {new Date(tmpl.createdAt).toLocaleDateString()}
                                                    </span>
                                                    <div className="flex items-center gap-1">
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            aria-label={`${t("deleteTemplate")}: ${tmpl.name}`}
                                                            title={t("deleteTemplate")}
                                                            className="h-11 w-11 text-muted-foreground shadow-none hover:text-destructive sm:h-9 sm:w-9"
                                                            onClick={() => handleDeleteTemplate(tmpl.id)}
                                                        >
                                                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                        </Button>
                                                        <Button
                                                            type="button"
                                                            size="sm"
                                                            className="h-11 gap-1.5 px-3 text-xs shadow-none sm:h-9"
                                                            onClick={() => applySavedTemplate(tmpl)}
                                                        >
                                                            <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                                            {t("useTemplate")}
                                                        </Button>
                                                    </div>
                                                </div>
                                            </article>
                                        ))}
                                    </div>

                                    {templateTotal > TEMPLATE_PAGE_SIZE && (
                                        <Pager
                                            offset={templateOffset}
                                            limit={TEMPLATE_PAGE_SIZE}
                                            total={templateTotal}
                                            onPrev={() => setTemplateOffset(Math.max(0, templateOffset - TEMPLATE_PAGE_SIZE))}
                                            onNext={() => setTemplateOffset(templateOffset + TEMPLATE_PAGE_SIZE)}
                                            prevLabel={tCommon("previous")}
                                            nextLabel={tCommon("next")}
                                        />
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                )}

                {/* Tab: History */}
                {activeTab === "history" && (
                    <section className="rounded-lg border border-border bg-card">
                        <div className="border-b border-border px-4 py-3">
                            <h3 className="flex items-center gap-2 text-sm font-medium">
                                <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                {t("historyTitle")}
                            </h3>
                            <p className="mt-0.5 text-xs text-muted-foreground">{t("historyPermanent")}</p>
                        </div>
                        <div className="space-y-4 px-4 py-4">
                            {/* Search + filter */}
                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                                <div className="relative flex-1">
                                    <Search
                                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    <Input
                                        value={historyQuery}
                                        onChange={e => { setHistoryQuery(e.target.value); setHistoryOffset(0); }}
                                        placeholder="Cari isi pesan kampanye"
                                        aria-label="Cari riwayat kampanye"
                                        className="h-11 pl-9 sm:h-9"
                                    />
                                </div>
                                <div className="flex items-center gap-2">
                                    <Select
                                        value={historyStatus}
                                        onValueChange={value => { setHistoryStatus(value); setHistoryOffset(0); }}
                                    >
                                        <SelectTrigger className="h-11 flex-1 text-xs sm:h-9 sm:w-[130px] sm:flex-none" aria-label="Filter status kampanye">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all" className="text-xs">Semua status</SelectItem>
                                            <SelectItem value="completed" className="text-xs">Selesai</SelectItem>
                                            <SelectItem value="running" className="text-xs">Berjalan</SelectItem>
                                            <SelectItem value="failed" className="text-xs">Ada gagal</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Select
                                        value={historyType}
                                        onValueChange={value => { setHistoryType(value); setHistoryOffset(0); }}
                                    >
                                        <SelectTrigger className="h-11 flex-1 text-xs sm:h-9 sm:w-[130px] sm:flex-none" aria-label="Filter tipe pesan">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all" className="text-xs">Semua tipe</SelectItem>
                                            {messageTypeOptions.map(opt => (
                                                <SelectItem key={opt.type} value={opt.type} className="text-xs">
                                                    {opt.label}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                    {(historyQuery || historyStatus !== "all" || historyType !== "all") && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="icon"
                                            onClick={() => {
                                                setHistoryQuery("");
                                                setHistoryStatus("all");
                                                setHistoryType("all");
                                                setHistoryOffset(0);
                                            }}
                                            aria-label="Reset filter"
                                            title="Reset filter"
                                            className="h-11 w-11 shrink-0 shadow-none sm:h-9 sm:w-9"
                                        >
                                            <RotateCcw className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    )}
                                </div>
                            </div>

                            {historyLoading ? (
                                <div className="space-y-2">
                                    {[0, 1, 2].map(i => (
                                        <div key={i} className="h-16 rounded-md border border-border bg-muted/40" />
                                    ))}
                                </div>
                            ) : history.length === 0 ? (
                                <div className="flex flex-col items-center gap-2 py-12 text-center text-muted-foreground">
                                    <History className="h-8 w-8 opacity-50" aria-hidden="true" />
                                    <p className="text-sm">
                                        {historySearch || historyStatus !== "all" || historyType !== "all"
                                            ? "Tidak ada kampanye yang cocok dengan filter."
                                            : t("noHistoryShort")}
                                    </p>
                                </div>
                            ) : (
                                <>
                                    <ul className="divide-y divide-border rounded-md border border-border">
                                        {history.map(log => {
                                            const running = log.status !== "completed";
                                            const led = running
                                                ? "led-live"
                                                : log.failed > 0
                                                    ? "led-warn"
                                                    : "led-live";
                                            return (
                                                <li
                                                    key={log.id}
                                                    className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center"
                                                >
                                                    <div className="flex min-w-0 flex-1 items-start gap-3">
                                                        <span className={`led mt-1.5 ${led}`} aria-hidden="true" />
                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center gap-2">
                                                                <Chip>{TYPE_LABELS[log.type || "text"] || log.type || "text"}</Chip>
                                                                <p className="min-w-0 flex-1 truncate text-sm">{log.message}</p>
                                                            </div>
                                                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                                <span className="tnum">
                                                                    {t("sent")} <span className="font-mono text-foreground">{log.sent}</span>
                                                                </span>
                                                                <span className="tnum">
                                                                    {t("failed")} <span className="font-mono text-foreground">{log.failed}</span>
                                                                </span>
                                                                <span className="tnum">
                                                                    {t("total")} <span className="font-mono text-foreground">{log.total}</span>
                                                                </span>
                                                                <span className="font-mono tnum">{formatTime(log.startedAt)}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-11 w-full shrink-0 gap-1.5 shadow-none sm:h-9 sm:w-auto"
                                                        onClick={() => openDetail(log)}
                                                    >
                                                        <Eye className="h-4 w-4" aria-hidden="true" />
                                                        {t("detailButton")}
                                                    </Button>
                                                </li>
                                            );
                                        })}
                                    </ul>

                                    {historyTotal > HISTORY_PAGE_SIZE && (
                                        <Pager
                                            offset={historyOffset}
                                            limit={HISTORY_PAGE_SIZE}
                                            total={historyTotal}
                                            onPrev={() => setHistoryOffset(Math.max(0, historyOffset - HISTORY_PAGE_SIZE))}
                                            onNext={() => setHistoryOffset(historyOffset + HISTORY_PAGE_SIZE)}
                                            prevLabel={tCommon("previous")}
                                            nextLabel={tCommon("next")}
                                        />
                                    )}
                                </>
                            )}
                        </div>
                    </section>
                )}

                {/* Detail */}
                <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
                    <DialogContent className="flex max-h-[88vh] flex-col gap-4 overflow-hidden rounded-xl p-4 sm:max-w-2xl sm:p-6">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-base">
                                <span
                                    className={`led ${selectedLog?.status === "completed" ? (selectedLog.failed > 0 ? "led-warn" : "led-live") : "led-live"}`}
                                    aria-hidden="true"
                                />
                                {t("detailTitle")}
                            </DialogTitle>
                        </DialogHeader>

                        {selectedLog && (
                            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden">
                                {/* Summary */}
                                <div className="grid shrink-0 grid-cols-3 divide-x divide-border rounded-md border border-border">
                                    <div className="px-3 py-2.5">
                                        <div className="text-xs text-muted-foreground">{t("sent")}</div>
                                        <div className="font-mono text-lg tnum">{selectedLog.sent}</div>
                                    </div>
                                    <div className="px-3 py-2.5">
                                        <div className="text-xs text-muted-foreground">{t("failed")}</div>
                                        <div className="font-mono text-lg tnum">{selectedLog.failed}</div>
                                    </div>
                                    <div className="px-3 py-2.5">
                                        <div className="text-xs text-muted-foreground">{t("total")}</div>
                                        <div className="font-mono text-lg tnum">{selectedLog.total}</div>
                                    </div>
                                </div>

                                {/* Message */}
                                <div className="shrink-0 space-y-2 rounded-md border border-border bg-muted/40 p-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <Chip>{TYPE_LABELS[selectedLog.type || "text"] || selectedLog.type || "text"}</Chip>
                                        {selectedLog.mediaUrl && (
                                            <a
                                                href={selectedLog.mediaUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                                            >
                                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                                <span className="truncate">{selectedLog.fileName || "Lihat lampiran"}</span>
                                            </a>
                                        )}
                                    </div>

                                    {selectedLog.mediaUrl && selectedLog.type === "image" && (
                                        <div className="flex max-h-32 items-center justify-center overflow-hidden rounded-md border border-border bg-background">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={selectedLog.mediaUrl} alt="Lampiran broadcast" className="max-h-32 object-contain" />
                                        </div>
                                    )}

                                    <p className="styled-scrollbar max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-sm">
                                        {selectedLog.message}
                                    </p>

                                    {selectedLog.interactiveData?.buttons && (
                                        <div className="space-y-1 border-t border-border pt-2">
                                            <p className="text-[11px] text-muted-foreground">{t("buttonsLabel")}</p>
                                            <div className="flex flex-wrap gap-1">
                                                {selectedLog.interactiveData.buttons.map((btn: any, idx: number) => (
                                                    <span key={idx} className="rounded-sm border border-border bg-background px-2 py-0.5 text-xs">
                                                        {btn.displayText}
                                                    </span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>

                                {/* Times */}
                                <div className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                                    <span>
                                        {t("started")} <span className="font-mono tnum">{formatTime(selectedLog.startedAt)}</span>
                                    </span>
                                    {selectedLog.completedAt && (
                                        <span>
                                            {t("completed")} <span className="font-mono tnum">{formatTime(selectedLog.completedAt)}</span>
                                        </span>
                                    )}
                                </div>

                                {/* Recipients */}
                                <div className="flex min-h-0 flex-1 flex-col gap-2">
                                    <h4 className="text-xs font-medium">
                                        {t("recipients")}{" "}
                                        <span className="font-mono tnum text-muted-foreground">({detailTotal})</span>
                                    </h4>

                                    <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                                        <div className="relative flex-1">
                                            <Search
                                                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
                                                aria-hidden="true"
                                            />
                                            <Input
                                                value={detailQuery}
                                                onChange={e => { setDetailQuery(e.target.value); setDetailOffset(0); }}
                                                placeholder="Cari nomor atau pesan galat"
                                                aria-label="Cari penerima"
                                                className="h-11 pl-8 text-xs sm:h-9"
                                            />
                                        </div>
                                        <Select
                                            value={detailStatus}
                                            onValueChange={value => { setDetailStatus(value); setDetailOffset(0); }}
                                        >
                                            <SelectTrigger className="h-11 text-xs sm:h-9 sm:w-[130px]" aria-label="Filter status penerima">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="all" className="text-xs">Semua status</SelectItem>
                                                <SelectItem value="sent" className="text-xs">Terkirim</SelectItem>
                                                <SelectItem value="failed" className="text-xs">Gagal</SelectItem>
                                                <SelectItem value="pending" className="text-xs">Menunggu</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>

                                    <div className="styled-scrollbar divide-y divide-border min-h-[96px] flex-1 overflow-y-auto rounded-md border border-border">
                                        {detailLoading ? (
                                            <div className="space-y-2 p-2">
                                                {[0, 1, 2].map(i => (
                                                    <div key={i} className="h-8 rounded-sm bg-muted/60" />
                                                ))}
                                            </div>
                                        ) : selectedLog.recipients && selectedLog.recipients.length > 0 ? (
                                            selectedLog.recipients.map(r => (
                                                <div key={r.id} className="flex items-center justify-between gap-2 px-2 py-2 text-xs">
                                                    <div className="flex min-w-0 items-center gap-2">
                                                        <span
                                                            className={`led ${r.status === "sent" ? "led-live" : r.status === "failed" ? "led-error" : "led-idle"}`}
                                                            aria-hidden="true"
                                                        />
                                                        <span className="truncate font-mono">{formatJid(r.jid)}</span>
                                                    </div>
                                                    <div className="flex shrink-0 items-center gap-2">
                                                        {r.error && (
                                                            <span className="max-w-[110px] truncate text-destructive sm:max-w-[200px]" title={r.error}>
                                                                {r.error}
                                                            </span>
                                                        )}
                                                        <span className="text-muted-foreground">{r.status}</span>
                                                    </div>
                                                </div>
                                            ))
                                        ) : (
                                            <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                                                {detailSearch || detailStatus !== "all"
                                                    ? "Tidak ada penerima yang cocok dengan filter."
                                                    : "Belum ada data penerima."}
                                            </p>
                                        )}
                                    </div>

                                    {detailTotal > DETAIL_PAGE_SIZE && (
                                        <Pager
                                            offset={detailOffset}
                                            limit={DETAIL_PAGE_SIZE}
                                            total={detailTotal}
                                            onPrev={() => setDetailOffset(Math.max(0, detailOffset - DETAIL_PAGE_SIZE))}
                                            onNext={() => setDetailOffset(detailOffset + DETAIL_PAGE_SIZE)}
                                            prevLabel={tCommon("previous")}
                                            nextLabel={tCommon("next")}
                                        />
                                    )}
                                </div>
                            </div>
                        )}
                    </DialogContent>
                </Dialog>

                {/* Save template */}
                <Dialog open={saveTemplateOpen} onOpenChange={setSaveTemplateOpen}>
                    <DialogContent className="rounded-xl p-4 sm:max-w-md sm:p-6">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-base">
                                <BookmarkPlus className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                {t("saveTemplateDialogTitle")}
                            </DialogTitle>
                        </DialogHeader>
                        <div className="space-y-4 py-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="templateName">{t("templateNameLabel")}</Label>
                                <Input
                                    id="templateName"
                                    placeholder={t("templateNamePlaceholder")}
                                    className="h-11 sm:h-9"
                                    value={templateName}
                                    onChange={e => setTemplateName(e.target.value)}
                                    autoFocus
                                />
                            </div>
                            <div className="space-y-1.5 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                                <p className="font-medium text-foreground">Detail template</p>
                                <div className="flex items-center justify-between gap-3">
                                    <span>{t("typeLabel")}</span>
                                    <span className="font-mono uppercase text-foreground">{messageType}</span>
                                </div>
                                {selectedFile && (
                                    <div className="flex items-center justify-between gap-3">
                                        <span>File</span>
                                        <span className="truncate font-mono text-foreground">{selectedFile.name}</span>
                                    </div>
                                )}
                                {mediaUrl && (
                                    <div className="flex items-center justify-between gap-3">
                                        <span>URL</span>
                                        <span className="truncate font-mono text-foreground">{mediaUrl}</span>
                                    </div>
                                )}
                                {messageType === "interactive" && buttons.length > 0 && (
                                    <div className="flex items-center justify-between gap-3">
                                        <span>{t("buttonsLabel")}</span>
                                        <span className="font-mono tnum text-foreground">{buttons.length}</span>
                                    </div>
                                )}
                            </div>
                        </div>
                        <DialogFooter className="gap-2">
                            <Button type="button" variant="outline" className="h-11 shadow-none sm:h-9" onClick={() => setSaveTemplateOpen(false)}>
                                {tCommon("cancel")}
                            </Button>
                            <Button type="button" className="h-11 shadow-none sm:h-9" onClick={handleSaveTemplate} disabled={savingTemplate || !templateName.trim()}>
                                {savingTemplate
                                    ? <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                                    : <BookmarkPlus className="h-4 w-4" aria-hidden="true" />}
                                {t("saveTemplateBtn")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Import recipients */}
                <Dialog open={importDialogOpen} onOpenChange={setImportDialogOpen}>
                    <DialogContent className="flex max-h-[90vh] flex-col gap-4 overflow-hidden rounded-xl p-4 sm:max-w-2xl sm:p-6">
                        <DialogHeader>
                            <DialogTitle className="flex items-center gap-2 text-base">
                                <FileSpreadsheet className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                                {t("importDialogTitle")}
                            </DialogTitle>
                            <p className="text-xs text-muted-foreground">{t("importDialogDesc")}</p>
                        </DialogHeader>

                        <div className="styled-scrollbar -mr-1 flex-1 space-y-4 overflow-y-auto pr-1">
                            {/* Column guide */}
                            <div className="space-y-2 rounded-md border border-border bg-muted/40 p-3">
                                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                                    <span className="flex items-center gap-1.5 text-xs font-medium">
                                        <Table className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                        {t("templateGuideTitle")}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={handleDownloadTemplate}
                                            className="h-11 gap-1 px-2.5 text-xs shadow-none sm:h-9"
                                        >
                                            <Download className="h-3.5 w-3.5" aria-hidden="true" />
                                            {t("downloadTemplate")}
                                        </Button>
                                        <Button
                                            type="button"
                                            variant="ghost"
                                            size="sm"
                                            onClick={handleCopyTemplate}
                                            className="h-11 gap-1 px-2.5 text-xs text-muted-foreground shadow-none hover:text-foreground sm:h-9"
                                        >
                                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                            {t("copyTemplate")}
                                        </Button>
                                    </div>
                                </div>

                                <div className="space-y-1 text-[11px] text-muted-foreground">
                                    <p className="font-medium text-foreground">{t("templateGuideSubtitle")}</p>
                                    <p><span className="font-medium text-foreground">nomor / phone</span> (wajib): {t("colPhoneDesc")}</p>
                                    <p><span className="font-medium text-foreground">nama / name</span> (opsional): {t("colNameDesc")}</p>
                                    <p><span className="font-medium text-foreground">catatan / notes</span> (opsional): {t("colNotesDesc")}</p>
                                </div>

                                <div className="styled-scrollbar overflow-x-auto rounded-sm border border-border bg-background p-2 font-mono text-[11px] text-muted-foreground">
                                    <div className="text-foreground">nomor,nama,catatan</div>
                                    <div className="whitespace-nowrap">6281234567890,&quot;Budi Santoso&quot;,&quot;Pelanggan Prioritas&quot;</div>
                                    <div className="whitespace-nowrap">6289876543210,&quot;Siti Aminah&quot;,&quot;Pesanan Grosir #1024&quot;</div>
                                    <div className="whitespace-nowrap">085712345678,&quot;Ahmad Fauzi&quot;,&quot;Follow-up Penawaran&quot;</div>
                                </div>
                            </div>

                            {/* Input method */}
                            <div className="space-y-3">
                                <div className="flex w-fit items-center rounded-md border border-border bg-muted/40 p-0.5">
                                    <button
                                        type="button"
                                        onClick={() => setImportTab("file")}
                                        aria-pressed={importTab === "file"}
                                        className={`flex h-11 items-center gap-1.5 rounded-sm px-3 text-xs transition-colors sm:h-9 ${
                                            importTab === "file"
                                                ? "bg-card text-foreground"
                                                : "text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                                        {t("tabUploadFile")}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setImportTab("paste")}
                                        aria-pressed={importTab === "paste"}
                                        className={`flex h-11 items-center gap-1.5 rounded-sm px-3 text-xs transition-colors sm:h-9 ${
                                            importTab === "paste"
                                                ? "bg-card text-foreground"
                                                : "text-muted-foreground hover:text-foreground"
                                        }`}
                                    >
                                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                        {t("tabPasteText")}
                                    </button>
                                </div>

                                {importTab === "file" ? (
                                    <div>
                                        <input
                                            ref={importFileInputRef}
                                            type="file"
                                            accept=".csv,.txt,text/csv,text/plain"
                                            className="hidden"
                                            aria-label={t("tabUploadFile")}
                                            onChange={e => {
                                                const file = e.target.files?.[0];
                                                if (file) handleFileImport(file);
                                            }}
                                        />
                                        <button
                                            type="button"
                                            onClick={() => importFileInputRef.current?.click()}
                                            onDragOver={e => { e.preventDefault(); setIsDragOverImport(true); }}
                                            onDragLeave={() => setIsDragOverImport(false)}
                                            onDrop={e => {
                                                e.preventDefault();
                                                setIsDragOverImport(false);
                                                const file = e.dataTransfer.files?.[0];
                                                if (file) handleFileImport(file);
                                            }}
                                            className={`flex w-full flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center transition-colors ${
                                                isDragOverImport
                                                    ? "border-primary bg-primary/5"
                                                    : "border-border hover:border-primary/50 hover:bg-muted/30"
                                            }`}
                                        >
                                            <FileSpreadsheet className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                                            <span className="text-xs font-medium text-foreground">
                                                {importFileName ? `File: ${importFileName}` : "Pilih file CSV atau seret ke sini"}
                                            </span>
                                            <span className="text-[11px] text-muted-foreground">
                                                Format .csv atau .txt (koma, titik koma, atau tab)
                                            </span>
                                        </button>
                                    </div>
                                ) : (
                                    <Textarea
                                        placeholder={t("pastePlaceholder")}
                                        aria-label={t("tabPasteText")}
                                        className="min-h-[110px] font-mono text-xs"
                                        value={importRawText}
                                        onChange={e => setImportRawText(e.target.value)}
                                    />
                                )}
                            </div>

                            {/* Parse result */}
                            {importParseResult && (
                                <div className="space-y-3 border-t border-border pt-3">
                                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                        <div className="rounded-md border border-border bg-card p-2.5">
                                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                <span className="led led-idle" aria-hidden="true" />
                                                {t("importStatsTotal")}
                                            </div>
                                            <div className="mt-1 font-mono text-lg tnum">{importParseResult.stats.totalRows}</div>
                                        </div>
                                        <div className="rounded-md border border-border bg-card p-2.5">
                                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                <span className="led led-live" aria-hidden="true" />
                                                {t("importStatsValid")}
                                            </div>
                                            <div className="mt-1 font-mono text-lg tnum">{importParseResult.stats.validCount}</div>
                                        </div>
                                        <div className="rounded-md border border-border bg-card p-2.5">
                                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                <span className="led led-warn" aria-hidden="true" />
                                                {t("importStatsDuplicate")}
                                            </div>
                                            <div className="mt-1 font-mono text-lg tnum">{importParseResult.stats.duplicateCount}</div>
                                        </div>
                                        <div className="rounded-md border border-border bg-card p-2.5">
                                            <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                                <span className="led led-error" aria-hidden="true" />
                                                {t("importStatsInvalid")}
                                            </div>
                                            <div className="mt-1 font-mono text-lg tnum">{importParseResult.stats.invalidCount}</div>
                                        </div>
                                    </div>

                                    {importParseResult.items.length > 0 && (
                                        <div className="space-y-1.5">
                                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                                                <span>
                                                    {t("previewContacts")} ({Math.min(importParseResult.items.length, 6)} baris pertama)
                                                </span>
                                                <Chip className="font-mono">
                                                    {importParseResult.detectedDelimiter === "\t" ? "TAB" : importParseResult.detectedDelimiter === ";" ? "titik koma" : "koma"}
                                                </Chip>
                                            </div>
                                            <div className="styled-scrollbar max-h-36 overflow-x-auto overflow-y-auto rounded-md border border-border">
                                                <table className="w-full min-w-[420px] text-left text-[11px]">
                                                    <thead className="border-b border-border text-[10px] text-muted-foreground">
                                                        <tr>
                                                            <th className="px-2 py-1.5 font-medium">Status</th>
                                                            <th className="px-2 py-1.5 font-medium">WhatsApp JID</th>
                                                            <th className="px-2 py-1.5 font-medium">Nama</th>
                                                            <th className="px-2 py-1.5 font-medium">Catatan</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-border">
                                                        {importParseResult.items.slice(0, 6).map((item, idx) => (
                                                            <tr key={idx}>
                                                                <td className="whitespace-nowrap px-2 py-1.5">
                                                                    {!item.isValid ? (
                                                                        <Chip className="text-destructive">
                                                                            <span className="led led-error" aria-hidden="true" />
                                                                            {item.error || "Invalid"}
                                                                        </Chip>
                                                                    ) : item.isDuplicate ? (
                                                                        <Chip>
                                                                            <span className="led led-warn" aria-hidden="true" />
                                                                            Duplikat
                                                                        </Chip>
                                                                    ) : (
                                                                        <Chip>
                                                                            <span className="led led-live" aria-hidden="true" />
                                                                            Valid
                                                                        </Chip>
                                                                    )}
                                                                </td>
                                                                <td className="px-2 py-1.5 font-mono text-[10px]">{item.phone || item.raw}</td>
                                                                <td className="max-w-[120px] truncate px-2 py-1.5 text-muted-foreground">{item.name || "-"}</td>
                                                                <td className="max-w-[120px] truncate px-2 py-1.5 text-muted-foreground">{item.notes || "-"}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* Options */}
                            <div className="space-y-3 border-t border-border pt-3 text-xs">
                                <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
                                    <span className="font-medium">Mode import</span>
                                    <div className="flex flex-wrap items-center gap-4">
                                        <label className="flex min-h-11 cursor-pointer items-center gap-2">
                                            <input
                                                type="radio"
                                                name="importMode"
                                                value="append"
                                                checked={importMode === "append"}
                                                onChange={() => setImportMode("append")}
                                                className="accent-primary"
                                            />
                                            <span>{t("importModeAppend")}</span>
                                        </label>
                                        <label className="flex min-h-11 cursor-pointer items-center gap-2">
                                            <input
                                                type="radio"
                                                name="importMode"
                                                value="replace"
                                                checked={importMode === "replace"}
                                                onChange={() => setImportMode("replace")}
                                                className="accent-primary"
                                            />
                                            <span>{t("importModeReplace")}</span>
                                        </label>
                                    </div>
                                </div>

                                <div className="flex flex-col gap-1 sm:flex-row sm:gap-6">
                                    <div className="flex min-h-11 items-center gap-2">
                                        <Switch
                                            id="import-skip-dup"
                                            checked={importSkipDuplicates}
                                            onCheckedChange={setImportSkipDuplicates}
                                        />
                                        <Label htmlFor="import-skip-dup" className="text-xs font-normal text-muted-foreground">
                                            {t("importOptionSkipDup")}
                                        </Label>
                                    </div>
                                    <div className="flex min-h-11 items-center gap-2">
                                        <Switch
                                            id="import-format-indo"
                                            checked={importAutoFormatIndo}
                                            onCheckedChange={setImportAutoFormatIndo}
                                        />
                                        <Label htmlFor="import-format-indo" className="text-xs font-normal text-muted-foreground">
                                            {t("importOptionFormatIndo")}
                                        </Label>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <DialogFooter className="mt-auto gap-2 border-t border-border pt-3">
                            <Button type="button" variant="outline" className="h-11 shadow-none sm:h-9" onClick={() => setImportDialogOpen(false)}>
                                {tCommon("cancel")}
                            </Button>
                            <Button
                                type="button"
                                onClick={handleApplyImport}
                                disabled={!importParseResult || importParseResult.validPhones.length === 0}
                                className="h-11 gap-1.5 shadow-none sm:h-9"
                            >
                                <Check className="h-4 w-4" aria-hidden="true" />
                                {t("importApplyBtn", { count: importParseResult?.validPhones.length || 0 })}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </SessionGuard>
    );
}
