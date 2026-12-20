"use client";

import { useRef, useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RefreshCw, Send, Image as ImageIcon, Music, Volume2, Video, X, FileAudio } from "lucide-react";
import { toast } from "sonner";

import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { cn } from "@/lib/utils";

type StickerMode = "plain" | "sound";

export default function StickerPage() {
    const t = useTranslations("sticker");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();
    const [mode, setMode] = useState<StickerMode>("sound");
    const [target, setTarget] = useState("");
    const [file, setFile] = useState<File | null>(null);
    const [preview, setPreview] = useState<string | null>(null);
    const [audioFile, setAudioFile] = useState<File | null>(null);
    const [audioPreview, setAudioPreview] = useState<string | null>(null);
    const [useVideoAudio, setUseVideoAudio] = useState(true);
    const [loading, setLoading] = useState(false);

    // Advanced options
    const [pack, setPack] = useState("WA-AKG");
    const [author, setAuthor] = useState("User");
    const [quality, setQuality] = useState(50);
    const [type, setType] = useState("full");
    const [showAdvanced, setShowAdvanced] = useState(false);

    const visualInputRef = useRef<HTMLInputElement>(null);

    const isVideo = !!file && file.type.startsWith("video/");
    const isSoundReady = mode === "plain" || !!audioFile || (useVideoAudio && isVideo);

    useEffect(() => {
        return () => {
            if (preview) URL.revokeObjectURL(preview);
        };
    }, [preview]);

    useEffect(() => {
        return () => {
            if (audioPreview) URL.revokeObjectURL(audioPreview);
        };
    }, [audioPreview]);

    const reset = () => {
        if (preview) URL.revokeObjectURL(preview);
        if (audioPreview) URL.revokeObjectURL(audioPreview);
        setFile(null);
        setPreview(null);
        setAudioFile(null);
        setAudioPreview(null);
        setTarget("");
        if (visualInputRef.current) visualInputRef.current.value = "";
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (preview) URL.revokeObjectURL(preview);
        setFile(f);
        setPreview(URL.createObjectURL(f));
        if (f.type.startsWith("video/")) setMode("sound");
    };

    const handleAudioChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        if (!f) return;
        if (audioPreview) URL.revokeObjectURL(audioPreview);
        setAudioFile(f);
        setAudioPreview(URL.createObjectURL(f));
        setMode("sound");
    };

    const clearAudio = () => {
        if (audioPreview) URL.revokeObjectURL(audioPreview);
        setAudioFile(null);
        setAudioPreview(null);
    };

    const handleSend = async () => {
        if (!sessionId || !target || !file) return toast.error(t("toastFillFields"));
        if (!isSoundReady) return toast.error(t("audioRequired"));

        const jid = target.includes("@") ? target : `${target}@s.whatsapp.net`;
        const encodedJid = encodeURIComponent(jid);

        setLoading(true);
        try {
            const formData = new FormData();
            formData.append("file", file);
            formData.append("pack", pack);
            formData.append("author", author);

            let res: Response;
            if (mode === "sound") {
                formData.append("useVideoAudio", String(useVideoAudio && isVideo && !audioFile));
                formData.append("emoji", "🔊");
                if (audioFile) formData.append("audio", audioFile);
                res = await fetch(`/api/messages/${sessionId}/${encodedJid}/audio-sticker`, {
                    method: "POST",
                    body: formData,
                });
            } else {
                formData.append("quality", quality.toString());
                formData.append("type", type);
                res = await fetch(`/api/messages/${sessionId}/${encodedJid}/sticker`, {
                    method: "POST",
                    body: formData,
                });
            }

            if (res.ok) {
                toast.success(t("sentSuccess"));
                reset();
            } else {
                const err = await res.json().catch(() => ({}));
                toast.error(err.error || t("toastFailed"));
            }
        } catch (e) {
            console.error(e);
            toast.error(t("toastError"));
        } finally {
            setLoading(false);
        }
    };

    return (
        <SessionGuard>
            <div className="mx-auto max-w-5xl space-y-5">
                <div className="min-w-0">
                    <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <section className="min-w-0 rounded-lg border border-border bg-card">
                        <div className="border-b border-border px-3 py-2.5 sm:px-4">
                            <h2 className="text-sm font-medium">{t("cardTitle")}</h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">{t("cardDescription")}</p>
                        </div>
                        <div className="space-y-4 p-3 sm:p-4">
                            {/* Mode selector */}
                            <div role="group" aria-label={t("modeLabel")} className="grid grid-cols-2 gap-1 rounded-md border border-border p-1">
                                <button
                                    type="button"
                                    aria-pressed={mode === "plain"}
                                    onClick={() => setMode("plain")}
                                    className={cn(
                                        "flex h-10 items-center justify-center gap-1.5 rounded-sm text-xs transition-colors sm:text-sm",
                                        mode === "plain" ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                                    )}
                                >
                                    <ImageIcon className="h-4 w-4" aria-hidden="true" />
                                    {t("modePlain")}
                                </button>
                                <button
                                    type="button"
                                    aria-pressed={mode === "sound"}
                                    onClick={() => setMode("sound")}
                                    className={cn(
                                        "flex h-10 items-center justify-center gap-1.5 rounded-sm text-xs transition-colors sm:text-sm",
                                        mode === "sound" ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:text-foreground"
                                    )}
                                >
                                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                                    {t("modeSound")}
                                </button>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="sticker-visual">{mode === "sound" ? t("selectVisual") : t("imageFile")}</Label>
                                <input
                                    ref={visualInputRef}
                                    id="sticker-visual"
                                    type="file"
                                    className="sr-only"
                                    accept={mode === "sound" ? "image/*,video/*" : "image/*"}
                                    onChange={handleFileChange}
                                />
                                <button
                                    type="button"
                                    onClick={() => visualInputRef.current?.click()}
                                    className="flex min-h-[128px] w-full flex-col items-center justify-center gap-1 rounded-md border border-dashed border-border bg-muted/30 px-4 py-5 text-center transition-colors hover:bg-muted/60"
                                >
                                    {preview && !isVideo ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={preview} alt={t("previewTitle")} className="max-h-28 max-w-full rounded-sm border border-border object-contain" />
                                    ) : preview && isVideo ? (
                                        <video src={preview} className="max-h-28 max-w-full rounded-sm border border-border" muted playsInline />
                                    ) : (
                                        <>
                                            <ImageIcon className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
                                            <p className="text-sm text-muted-foreground">
                                                <span className="font-medium text-foreground">{t("clickToUpload")}</span> {t("orDragDrop")}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground">{mode === "sound" ? t("visualFormats") : t("formatSupport")}</p>
                                        </>
                                    )}
                                </button>
                                {file && (
                                    <div className="flex items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
                                        <span className="flex min-w-0 items-center gap-1.5 font-medium">
                                            {isVideo ? <Video className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /> : <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                                            <span className="truncate">{file.name}</span>
                                        </span>
                                        <span className="shrink-0 font-mono text-[11px] tnum">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                                    </div>
                                )}
                            </div>

                            {mode === "sound" && (
                                <div className="space-y-2 rounded-md border border-border bg-muted/20 p-3">
                                    <Label htmlFor="sticker-audio" className="flex items-center gap-1.5">
                                        <Music className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                                        {t("audioLabel")}
                                    </Label>

                                    {isVideo && (
                                        <label className="flex cursor-pointer select-none items-center gap-2 py-1 text-xs">
                                            <input type="checkbox" checked={useVideoAudio} onChange={(e) => setUseVideoAudio(e.target.checked)}
                                                className="h-4 w-4 accent-[var(--primary)]" />
                                            {t("useVideoAudio")}
                                        </label>
                                    )}

                                    <input
                                        id="sticker-audio"
                                        type="file"
                                        className="sr-only"
                                        accept="audio/*"
                                        onChange={handleAudioChange}
                                    />
                                    {audioFile ? (
                                        <div className="space-y-2 rounded-sm border border-border bg-background p-2.5">
                                            <div className="flex items-center justify-between gap-2 text-xs">
                                                <span className="flex min-w-0 items-center gap-1.5 font-medium">
                                                    <FileAudio className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                                    <span className="truncate">{audioFile.name}</span>
                                                </span>
                                                <Button variant="ghost" size="icon" aria-label={`${tCommon("delete")} ${t("audioLabel")}`} className="h-9 w-9 shrink-0" onClick={clearAudio}>
                                                    <X className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                            {audioPreview && <audio src={audioPreview} controls className="h-9 w-full" preload="metadata" />}
                                        </div>
                                    ) : (
                                        <Button type="button" variant="outline" className="h-11 w-full justify-center gap-2 text-xs sm:h-10"
                                            onClick={() => document.getElementById("sticker-audio")?.click()}>
                                            <Music className="h-3.5 w-3.5" aria-hidden="true" />
                                            {t("audioHint")}
                                        </Button>
                                    )}
                                    <p className="text-[11px] leading-relaxed text-muted-foreground">{t("audioHelp")}</p>
                                </div>
                            )}

                            <div className="space-y-2">
                                <Label htmlFor="sticker-target">{t("targetLabel")}</Label>
                                <Input
                                    id="sticker-target"
                                    placeholder="628123456789"
                                    inputMode="tel"
                                    value={target}
                                    onChange={e => setTarget(e.target.value)}
                                    className="h-11 font-mono sm:h-10"
                                />
                            </div>

                            <Button variant="ghost" size="sm" className="h-10 w-full text-xs" onClick={() => setShowAdvanced(!showAdvanced)} aria-expanded={showAdvanced}>
                                {showAdvanced ? t("hideAdvanced") : t("showAdvanced")}
                            </Button>

                            {showAdvanced && (
                                <div className="space-y-4 rounded-md border border-border bg-muted/20 p-3">
                                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                        <div className="space-y-2">
                                            <Label htmlFor="sticker-pack">{t("packName")}</Label>
                                            <Input id="sticker-pack" value={pack} onChange={e => setPack(e.target.value)} className="h-10" />
                                        </div>
                                        <div className="space-y-2">
                                            <Label htmlFor="sticker-author">{t("authorName")}</Label>
                                            <Input id="sticker-author" value={author} onChange={e => setAuthor(e.target.value)} className="h-10" />
                                        </div>
                                    </div>
                                    {mode === "plain" && (
                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="space-y-2">
                                                <Label htmlFor="sticker-quality">{t("qualityInputLabel")}</Label>
                                                <Input id="sticker-quality" type="number" min={1} max={100} value={quality} onChange={e => setQuality(parseInt(e.target.value) || 1)} className="h-11 font-mono sm:h-10" />
                                            </div>
                                            <div className="space-y-2">
                                                <Label htmlFor="sticker-crop">{t("cropType")}</Label>
                                                <select
                                                    id="sticker-crop"
                                                    className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm outline-none transition-colors focus-visible:border-ring"
                                                    value={type}
                                                    onChange={e => setType(e.target.value)}
                                                >
                                                    <option value="full">{t("cropFull")}</option>
                                                    <option value="crop">{t("cropCrop")}</option>
                                                    <option value="circle">{t("cropCircle")}</option>
                                                </select>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            <Button className="h-11 w-full" onClick={handleSend} disabled={loading || !sessionId || !file || !isSoundReady}>
                                {loading ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                                {loading ? t("sendingSticker") : mode === "sound" ? t("sendSoundSticker") : t("sendSticker")}
                            </Button>
                        </div>
                    </section>

                    <section className="min-w-0 rounded-lg border border-border bg-card">
                        <div className="border-b border-border px-3 py-2.5 sm:px-4">
                            <h2 className="text-sm font-medium">{t("previewTitle")}</h2>
                            <p className="mt-0.5 text-xs text-muted-foreground">{mode === "sound" ? t("previewSoundDesc") : t("previewDesc")}</p>
                        </div>
                        <div className="p-3 sm:p-4">
                            <div className="flex min-h-[240px] flex-col items-center justify-center gap-4 rounded-md border border-border bg-muted/20 p-4 sm:min-h-[320px]">
                                {preview ? (
                                    <div className="relative flex items-center justify-center">
                                        {isVideo ? (
                                            <video src={preview} className="max-h-[220px] max-w-[220px] rounded-sm border border-border object-contain" muted loop autoPlay playsInline />
                                        ) : (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={preview} alt={t("previewTitle")} className={cn("max-h-[220px] max-w-[220px] border border-border object-contain", type === "circle" && mode === "plain" ? "rounded-full" : "rounded-sm")} />
                                        )}
                                        {mode === "sound" && (
                                            <span className="absolute -bottom-2 -right-2 flex h-8 w-8 items-center justify-center rounded-sm border border-border bg-card">
                                                <Volume2 className="h-4 w-4 text-primary" aria-hidden="true" />
                                            </span>
                                        )}
                                    </div>
                                ) : (
                                    <div className="px-4 text-center text-muted-foreground">
                                        <span className="led led-idle mx-auto mb-3 block" aria-hidden="true" />
                                        <p className="text-sm">{t("noImageSelected")}</p>
                                    </div>
                                )}
                                {mode === "sound" && preview && (
                                    <p className="max-w-xs text-center text-[11px] text-muted-foreground">
                                        {audioFile ? t("audioAttached", { name: audioFile.name }) : (isVideo && useVideoAudio) ? t("videoAudioAttached") : t("audioMissing")}
                                    </p>
                                )}
                            </div>
                        </div>
                    </section>
                </div>
            </div>
        </SessionGuard>
    );
}
