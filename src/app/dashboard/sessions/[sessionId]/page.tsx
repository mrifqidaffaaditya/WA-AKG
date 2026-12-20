"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ArrowLeft, Play, Square, RotateCcw, LogOut, Trash2, Activity, Wifi, MemoryStick, Copy, Loader2 } from "lucide-react";
import Link from "next/link";
import { io } from "socket.io-client";
import { QRCodeSVG } from "qrcode.react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

type SessionDetail = {
    id: string;
    name: string;
    sessionId: string;
    status: string;
    userId: string;
    uptime: number; // in seconds
    me?: {
        id: string;
        name: string;
    };
    hasInstance: boolean;
};

function statusLedClass(status: string) {
    if (status === "CONNECTED") return "led-live";
    if (status === "SCAN_QR" || status === "CONNECTING" || status === "STARTING") return "led-warn";
    if (status === "STOPPED" || status === "ZOMBIE") return "led-error";
    return "led-idle";
}

export default function SessionDetailPage() {
    const t = useTranslations("sessions.detail");
    const tCommon = useTranslations("common");
    const params = useParams();
    const router = useRouter();
    const sessionId = params.sessionId as string;

    const [session, setSession] = useState<SessionDetail | null>(null);
    const [loading, setLoading] = useState(true);
    const [qrCode, setQrCode] = useState<string | null>(null);
    const [uptime, setUptime] = useState(0);
    const [systemMetrics, setSystemMetrics] = useState<any>(null);
    const [phoneNumber, setPhoneNumber] = useState("");
    const [pairingCode, setPairingCode] = useState<string | null>(null);
    const [isPairing, setIsPairing] = useState(false);

    const fetchSession = async () => {
        try {
            const res = await fetch(`/api/sessions/${sessionId}`);
            if (!res.ok) {
                if (res.status === 404) {
                    toast.error(t("notFound"));
                    router.push("/dashboard/sessions");
                    return;
                }
                throw new Error("Failed to fetch");
            }
            const responseData = await res.json();
            const data = responseData?.data;
            if (!data) throw new Error("No data returned");
            setSession(data);
            setQrCode(data.qr || null);
            setPairingCode(data.pairingCode || null);
            setUptime(data.uptime || 0);
        } catch (error) {
            console.error(error);
            toast.error(t("loadFailed"));
        } finally {
            setLoading(false);
        }
    };

    const fetchMetrics = async () => {
        try {
            const res = await fetch(`/api/system/monitor/${sessionId}`);
            const result = await res.json();
            if (result.status) {
                setSystemMetrics(result.data);
            }
        } catch (e) {
            // silent ignore
        }
    };

    useEffect(() => {
        fetchSession();

        const socketInstance = io({
            path: "/api/socket/io",
            addTrailingSlash: false,
        });

        socketInstance.on("connect", () => {
            console.log("Connected to socket");
            socketInstance.emit("join-session", sessionId);
        });

        socketInstance.on("connection.update", (data: { status: string, qr: string, pairingCode?: string }) => {
            console.log("Socket update:", data);
            setSession(prev => prev ? { ...prev, status: data.status } : null);
            setQrCode(data.qr || null);
            if (data.pairingCode) setPairingCode(data.pairingCode);

            // Re-fetch full details on major status change (like connection) to get 'me' info
            if (data.status === 'CONNECTED') {
                fetchSession();
            }
        });

        // Uptime counter
        const interval = setInterval(() => {
            setUptime(prev => prev + 1);
        }, 1000);

        // Fetch metrics periodically
        fetchMetrics();
        const metricsInterval = setInterval(fetchMetrics, 3000);

        return () => {
            socketInstance.disconnect();
            clearInterval(interval);
            clearInterval(metricsInterval);
        };
    }, [sessionId]);

    const performAction = async (action: string, payload: any = {}) => {
        const loadingToast = toast.loading(t("performing", { action }));
        try {
            const res = await fetch(`/api/sessions/${sessionId}/${action}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            if (!res.ok) throw new Error(data.message || data.error || "Action failed");

            toast.success(data.message || "Success");

            // Refresh logic
            if (action === 'logout') {
                setQrCode(null);
                setPairingCode(null);
            }
            if (action === 'pair' && data.data?.pairingCode) {
                setPairingCode(data.data.pairingCode);
            }
            fetchSession();

        } catch (error: any) {
            toast.error(error.message);
        } finally {
            toast.dismiss(loadingToast);
        }
    };

    const handlePairingRequest = async () => {
        if (!phoneNumber) {
            toast.error(t("enterPhonePrompt"));
            return;
        }
        setIsPairing(true);
        await performAction('pair', { phoneNumber });
        setIsPairing(false);
    };

    const copyToClipboard = (text: string) => {
        navigator.clipboard.writeText(text);
        toast.success(t("copiedToClipboard"));
    };

    const deleteSession = async () => {
        try {
            const res = await fetch(`/api/sessions/${sessionId}/settings`, { method: 'DELETE' });
            if (res.ok) {
                toast.success(t("sessionDeleted"));
                router.push("/dashboard/sessions");
            } else {
                toast.error(t("deleteFailed"));
            }
        } catch (e) {
            toast.error(t("deleteError"));
        }
    };

    const formatUptime = (seconds: number) => {
        if (!session?.status || session.status !== "CONNECTED") return t("offline");
        const d = Math.floor(seconds / (3600 * 24));
        const h = Math.floor((seconds % (3600 * 24)) / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        return `${d}d ${h}h ${m}m ${s}s`;
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {tCommon("loading")}
            </div>
        );
    }

    if (!session) {
        return (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
                <p className="text-sm text-muted-foreground">{t("notFound")}</p>
                <Button asChild variant="outline" className="h-11 rounded-md shadow-none sm:h-9">
                    <Link href="/dashboard/sessions">{t("back")}</Link>
                </Button>
            </div>
        );
    }

    return (
        <div className="mx-auto max-w-4xl space-y-4 sm:space-y-6">
            <div className="space-y-2">
                <Button
                    variant="ghost"
                    asChild
                    className="-ml-2 h-11 w-fit rounded-md px-2 text-muted-foreground sm:h-8"
                >
                    <Link href="/dashboard/sessions">
                        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t("back")}
                    </Link>
                </Button>
                <div className="min-w-0">
                    <h1 className="truncate text-xl font-semibold text-foreground">{session.name}</h1>
                    <p className="mt-1 truncate font-mono text-xs text-muted-foreground tnum">{session.sessionId}</p>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {/* Status */}
                <section className="rounded-lg border border-border bg-card md:col-span-2">
                    <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
                        <div className="min-w-0">
                            <h2 className="text-base font-semibold text-foreground">{t("statusTitle")}</h2>
                            <p className="mt-1 text-sm text-muted-foreground">{t("statusDesc")}</p>
                        </div>
                        <span className="inline-flex shrink-0 items-center gap-2 rounded-sm border border-border px-2 py-1 text-xs font-medium text-foreground">
                            <span className={cn("led", statusLedClass(session.status))} aria-hidden="true" />
                            {session.status}
                        </span>
                    </div>

                    <div className="space-y-4 px-4 py-4 sm:px-5">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div className="rounded-md border border-border p-4">
                                <p className="text-xs text-muted-foreground">{t("uptime")}</p>
                                <p className="mt-1 font-mono text-lg font-medium text-foreground tnum">{formatUptime(uptime)}</p>
                            </div>
                            <div className="rounded-md border border-border p-4">
                                <p className="text-xs text-muted-foreground">{t("connectedAs")}</p>
                                <p className="mt-1 truncate text-sm font-medium text-foreground">
                                    {session.me?.name || session.me?.id || "-"}
                                </p>
                            </div>
                        </div>

                        {/* System Resource Extension */}
                        {session.status === 'CONNECTED' && systemMetrics && (
                            <div className="border-t border-border pt-4">
                                <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
                                    <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                                    {t("systemHealth")}
                                </h3>
                                <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                                    <div className="rounded-md border border-border p-3">
                                        <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
                                            {t("pingState")}
                                        </dt>
                                        <dd className="mt-1 font-mono text-base font-medium text-foreground tnum">{systemMetrics.ping}</dd>
                                    </div>
                                    <div className="rounded-md border border-border p-3">
                                        <dt className="text-xs text-muted-foreground">{t("storeContacts")}</dt>
                                        <dd className="mt-1 font-mono text-base font-medium text-foreground tnum">{systemMetrics.store?.contacts || 0}</dd>
                                    </div>
                                    <div className="rounded-md border border-border p-3">
                                        <dt className="text-xs text-muted-foreground">{t("storeChats")}</dt>
                                        <dd className="mt-1 font-mono text-base font-medium text-foreground tnum">{systemMetrics.store?.chats || 0}</dd>
                                    </div>
                                    <div className="rounded-md border border-border p-3">
                                        <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                            <MemoryStick className="h-3.5 w-3.5" aria-hidden="true" />
                                            {t("storeMsgs")}
                                        </dt>
                                        <dd className="mt-1 font-mono text-base font-medium text-foreground tnum">{systemMetrics.store?.messages || 0}</dd>
                                    </div>
                                </dl>
                            </div>
                        )}

                        {qrCode && (
                            <div className="rounded-md border border-dashed border-border p-4 sm:p-6">
                                <div className="flex flex-col items-center">
                                    <div className="rounded-sm bg-white p-3">
                                        <QRCodeSVG value={qrCode} size={224} />
                                    </div>
                                    <p className="mt-3 text-sm text-muted-foreground">{t("scanInstructionShort")}</p>

                                    <div className="mt-4 w-full border-t border-border pt-4">
                                        <p className="text-center text-xs font-medium text-muted-foreground">{t("pairingCode")}</p>
                                        <div className="mx-auto mt-2 flex max-w-sm flex-col gap-2 sm:flex-row">
                                            <Input
                                                placeholder={t("phonePlaceholder")}
                                                value={phoneNumber}
                                                onChange={(e: React.ChangeEvent<HTMLInputElement>) => setPhoneNumber(e.target.value)}
                                                className="h-11 rounded-md font-mono sm:h-9"
                                            />
                                            <Button
                                                onClick={handlePairingRequest}
                                                disabled={isPairing || !phoneNumber}
                                                className="h-11 rounded-md shadow-none sm:h-9"
                                            >
                                                {t("linkButton")}
                                            </Button>
                                        </div>
                                        <p className="mt-1.5 text-center text-xs text-muted-foreground">{t("phoneInstruction")}</p>

                                        {pairingCode && (
                                            <div className="relative mx-auto mt-4 w-full max-w-[320px] rounded-md border border-border bg-muted p-4 text-center">
                                                <p className="text-xs text-muted-foreground">{t("yourPairingCode")}</p>
                                                <div className="mt-2 flex items-center justify-center gap-2">
                                                    <button
                                                        type="button"
                                                        className="inline-flex items-center justify-center py-1 font-mono text-2xl font-semibold tracking-[0.2em] text-foreground tnum transition-colors hover:text-primary sm:text-3xl"
                                                        onClick={() => copyToClipboard(pairingCode)}
                                                        title={t("clickToCopy")}
                                                        aria-label={t("clickToCopy")}
                                                    >
                                                        {pairingCode.toUpperCase().replace('-', '').split('').map((char, i) => (
                                                            <span key={i} className="flex items-center">
                                                                {char}
                                                                {i === 3 && <span className="mx-2 text-muted-foreground">-</span>}
                                                            </span>
                                                        ))}
                                                    </button>
                                                    <Button
                                                        type="button"
                                                        size="icon"
                                                        variant="ghost"
                                                        className="h-9 w-9 shrink-0 rounded-md text-muted-foreground"
                                                        onClick={() => copyToClipboard(pairingCode)}
                                                        aria-label={t("clickToCopy")}
                                                        title={t("clickToCopy")}
                                                    >
                                                        <Copy className="h-4 w-4" aria-hidden="true" />
                                                    </Button>
                                                </div>
                                                <p className="mt-2 text-xs text-muted-foreground">{t("enterCodeOnPhone")}</p>
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                </section>

                {/* Actions */}
                <section className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border px-4 py-3 sm:px-5">
                        <h2 className="text-base font-semibold text-foreground">{t("controls")}</h2>
                        <p className="mt-1 text-sm text-muted-foreground">{t("controlsDesc")}</p>
                    </div>
                    <div className="space-y-2 px-4 py-4 sm:px-5">
                        <Button
                            variant="outline"
                            className="h-11 w-full justify-start rounded-md border-border shadow-none"
                            onClick={() => performAction('start')}
                            disabled={session.status === 'CONNECTED' || session.status === 'SCAN_QR'}
                        >
                            <Play className="h-4 w-4" aria-hidden="true" /> {t("startSession")}
                        </Button>

                        <Button
                            variant="outline"
                            className="h-11 w-full justify-start rounded-md border-border shadow-none"
                            onClick={() => performAction('restart')}
                            disabled={!session.hasInstance && session.status !== 'CONNECTED'}
                        >
                            <RotateCcw className="h-4 w-4" aria-hidden="true" /> {t("restartSession")}
                        </Button>

                        <Button
                            variant="outline"
                            className="h-11 w-full justify-start rounded-md border-border shadow-none"
                            onClick={() => performAction('stop')}
                            disabled={session.status === 'STOPPED'}
                        >
                            <Square className="h-4 w-4" aria-hidden="true" /> {t("stopSession")}
                        </Button>

                        <div className="my-2 border-t border-border" />

                        <Button
                            variant="outline"
                            className="h-11 w-full justify-start rounded-md border-border shadow-none"
                            onClick={() => performAction('logout')}
                            disabled={session.status !== 'CONNECTED'}
                        >
                            <LogOut className="h-4 w-4" aria-hidden="true" /> {t("logout")}
                        </Button>

                        <AlertDialog>
                            <AlertDialogTrigger asChild>
                                <Button
                                    variant="destructive"
                                    className="h-11 w-full justify-start rounded-md shadow-none"
                                >
                                    <Trash2 className="h-4 w-4" aria-hidden="true" /> {t("deleteSession")}
                                </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                                <AlertDialogHeader>
                                    <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
                                    <AlertDialogDescription>
                                        {t("deleteConfirmDescription")}
                                    </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                    <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                                    <AlertDialogAction onClick={deleteSession} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                        {tCommon("delete")}
                                    </AlertDialogAction>
                                </AlertDialogFooter>
                            </AlertDialogContent>
                        </AlertDialog>
                    </div>
                </section>
            </div>
        </div>
    );
}
