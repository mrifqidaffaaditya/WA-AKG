"use client";

import { useRef, useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { RefreshCw, Send, Image as ImageIcon, Music, Volume2, Video, X, FileAudio } from "lucide-react";
import { toast } from "sonner";

import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { cn } from "@/lib/utils";

type StickerMode = "plain" | "sound";

export default function StickerPage() {
    const t = useTranslations("sticker");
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
            <div className="space-y-4 sm:space-y-6">
                <div className="min-w-0">
                    <h2 className="text-xl sm:text-3xl font-bold tracking-tight">{t("title")}</h2>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
                    <Card className="min-w-0">
                        <CardHeader>
                            <CardTitle>{t("cardTitle")}</CardTitle>
                            <CardDescription>{t("cardDescription")}</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                            {/* Mode selector */}
                            <div role="tablist" aria-label={t("modeLabel")} className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/50">
                                <button type="button" role="tab" aria-selected={mode === "plain"}
                                    onClick={() => setMode("plain")}
                                    className={cn("h-9 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                                        mode === "plain" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                                    <ImageIcon className="h-4 w-4" /> {t("modePlain")}
                                </button>
                                <button type="button" role="tab" aria-selected={mode === "sound"}
                                    onClick={() => setMode("sound")}
                                    className={cn("h-9 rounded-lg text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer",
                                        mode === "sound" ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
                                    <Volume2 className="h-4 w-4" /> {t("modeSound")}
                                </button>
                            </div>

                            <div className="space-y-2">
                                <Label>{mode === "sound" ? t("selectVisual") : t("imageFile")}</Label>
                                <input
                                    ref={visualInputRef}
                                    id="sticker-visual"
                                    type="file"
                                    className="hidden"
                                    accept={mode === "sound" ? "image/*,video/*" : "image/*"}
                                    onChange={handleFileChange}
                                />
                                <button
                                    type="button"
                                    onClick={() => visualInputRef.current?.click()}
                                    className="flex flex-col items-center justify-center w-full min-h-[112px] px-4 py-5 border-2 border-dashed border-border/70 rounded-xl bg-muted/30 hover:bg-muted/60 active:bg-muted transition-colors cursor-pointer text-center"
                                >
                                    {preview && !isVideo ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={preview} alt="Selected visual" className="max-h-28 max-w-full object-contain rounded-lg" />
                                    ) : preview && isVideo ? (
                                        <video src={preview} className="max-h-28 max-w-full rounded-lg" muted playsInline />
                                    ) : (
                                        <>
                                            <ImageIcon className="w-7 h-7 mb-2 text-muted-foreground" />
                                            <p className="text-sm text-muted-foreground">
                                                <span className="font-semibold text-foreground">{t("clickToUpload")}</span> {t("orDragDrop")}
                                            </p>
                                            <p className="text-[11px] text-muted-foreground/80 mt-1">{mode === "sound" ? t("visualFormats") : t("formatSupport")}</p>
                                        </>
                                    )}
                                </button>
                                {file && (
                                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground px-1">
                                        <span className="truncate font-medium flex items-center gap-1.5">
                                            {isVideo ? <Video className="h-3.5 w-3.5 shrink-0" /> : <ImageIcon className="h-3.5 w-3.5 shrink-0" />}
                                            <span className="truncate">{file.name}</span>
                                        </span>
                                        <span className="font-mono text-[11px] shrink-0">{(file.size / 1024 / 1024).toFixed(2)} MB</span>
                                    </div>
                                )}
                            </div>

                            {mode === "sound" && (
                                <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-3">
                                    <Label className="flex items-center gap-1.5"><Music className="h-3.5 w-3.5 text-primary" /> {t("audioLabel")}</Label>

                                    {isVideo && (
                                        <label className="flex items-center gap-2 text-xs cursor-pointer select-none py-1">
                                            <input type="checkbox" checked={useVideoAudio} onChange={(e) => setUseVideoAudio(e.target.checked)}
                                                className="h-4 w-4 accent-[var(--primary)]" />
                                            {t("useVideoAudio")}
                                        </label>
                                    )}

                                    <input
                                        id="sticker-audio"
                                        type="file"
                                        className="hidden"
                                        accept="audio/*"
                                        onChange={handleAudioChange}
                                    />
                                    {audioFile ? (
                                        <div className="rounded-lg bg-background border border-border/60 p-2.5 space-y-2">
                                            <div className="flex items-center justify-between gap-2 text-xs">
                                                <span className="truncate font-medium flex items-center gap-1.5">
                                                    <FileAudio className="h-3.5 w-3.5 shrink-0 text-primary" />
                                                    <span className="truncate">{audioFile.name}</span>
                                                </span>
                                                <Button variant="ghost" size="icon" aria-label="Remove audio" className="h-7 w-7 shrink-0" onClick={clearAudio}>
                                                    <X className="h-3.5 w-3.5" />
                                                </Button>
                                            </div>
                                            {audioPreview && <audio src={audioPreview} controls className="w-full h-9" preload="metadata" />}
                                        </div>
                                    ) : (
                                        <Button type="button" variant="outline" className="w-full justify-center gap-2 h-9 text-xs"
                                            onClick={() => document.getElementById("sticker-audio")?.click()}>
                                            <Music className="h-3.5 w-3.5" /> {t("audioHint")}
                                        </Button>
                                    )}
                                    <p className="text-[11px] text-muted-foreground/80 leading-relaxed">{t("audioHelp")}</p>
                                </div>
                            )}

                            <div className="space-y-2">
                                <Label>{t("targetLabel")}</Label>
                                <Input
                                    placeholder="628123456789"
                                    inputMode="tel"
                                    value={target}
                                    onChange={e => setTarget(e.target.value)}
                                />
                            </div>

                            <div className="pt-1">
                                <Button variant="ghost" size="sm" onClick={() => setShowAdvanced(!showAdvanced)} className="w-full">
                                    {showAdvanced ? t("hideAdvanced") : t("showAdvanced")}
                                </Button>
                            </div>

                            {showAdvanced && (
                                <div className="space-y-4 border border-border/60 p-3 sm:p-4 rounded-xl bg-muted/30">
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                        <div className="space-y-2">
                                            <Label>{t("packName")}</Label>
                                            <Input value={pack} onChange={e => setPack(e.target.value)} />
                                        </div>
                                        <div className="space-y-2">
                                            <Label>{t("authorName")}</Label>
                                            <Input value={author} onChange={e => setAuthor(e.target.value)} />
                                        </div>
                                    </div>
                                    {mode === "plain" && (
                                        <div className="grid grid-cols-2 gap-3">
                                            <div className="space-y-2">
                                                <Label>{t("qualityInputLabel")}</Label>
                                                <Input type="number" min={1} max={100} value={quality} onChange={e => setQuality(parseInt(e.target.value) || 1)} />
                                            </div>
                                            <div className="space-y-2">
                                                <Label>{t("cropType")}</Label>
                                                <select
                                                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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

                            <Button className="w-full h-10" onClick={handleSend} disabled={loading || !sessionId || !file || !isSoundReady}>
                                {loading ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                                {loading ? t("sendingSticker") : mode === "sound" ? t("sendSoundSticker") : t("sendSticker")}
                            </Button>
                        </CardContent>
                    </Card>

                    <Card className="min-w-0">
                        <CardHeader>
                            <CardTitle>{t("previewTitle")}</CardTitle>
                            <CardDescription>{mode === "sound" ? t("previewSoundDesc") : t("previewDesc")}</CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="flex flex-col items-center justify-center min-h-[240px] sm:min-h-[300px] gap-4 bg-muted/30 rounded-xl border border-border/50 p-4">
                                {preview ? (
                                    <div className="relative flex items-center justify-center">
                                        {isVideo ? (
                                            <video src={preview} className="max-w-[220px] max-h-[220px] rounded-xl object-contain shadow-lg" muted loop autoPlay playsInline />
                                        ) : (
                                            // eslint-disable-next-line @next/next/no-img-element
                                            <img src={preview} alt="Preview" className={cn("max-w-[220px] max-h-[220px] object-contain shadow-lg", type === "circle" && mode === "plain" ? "rounded-full" : "rounded-xl")} />
                                        )}
                                        {mode === "sound" && (
                                            <span className="absolute -bottom-2 -right-2 h-8 w-8 rounded-full bg-background border shadow-sm flex items-center justify-center text-primary">
                                                <Volume2 className="h-4 w-4" />
                                            </span>
                                        )}
                                    </div>
                                ) : (
                                    <div className="text-center text-muted-foreground px-4">
                                        <ImageIcon className="w-10 h-10 mx-auto mb-2 opacity-40" />
                                        <p className="text-sm">{t("noImageSelected")}</p>
                                    </div>
                                )}
                                {mode === "sound" && preview && (
                                    <p className="text-[11px] text-muted-foreground text-center max-w-xs">
                                        {audioFile ? t("audioAttached", { name: audioFile.name }) : (isVideo && useVideoAudio) ? t("videoAudioAttached") : t("audioMissing")}
                                    </p>
                                )}
                            </div>
                        </CardContent>
                    </Card>
                </div>
            </div>
        </SessionGuard>
    );
}
