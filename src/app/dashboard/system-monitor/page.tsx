"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Activity, Cpu, HardDrive, Network, Server, MemoryStick } from "lucide-react";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const HISTORY_SIZE = 40;

function Meter({ value, tone }: { value: number; tone?: string }) {
    const clamped = Math.min(100, Math.max(0, Number.isFinite(value) ? value : 0));
    const color = tone ?? (clamped >= 85 ? "bg-destructive" : clamped >= 60 ? "bg-warning" : "bg-primary");
    return (
        <div className="h-1.5 w-full overflow-hidden rounded-sm bg-muted">
            <div
                className={cn("h-full transition-[width] duration-150 ease-out", color)}
                style={{ width: `${clamped}%` }}
            />
        </div>
    );
}

function HistoryBars({ values, label }: { values: number[]; label: string }) {
    const padded = values.length > 0 ? values : [];
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">{label}</span>
                <span className="text-[11px] text-muted-foreground tnum">{padded.length > 0 ? `${padded[padded.length - 1].toFixed(0)}%` : "--"}</span>
            </div>
            <div className="flex h-10 items-end gap-px border-b border-border" aria-hidden="true">
                {padded.length === 0 ? (
                    <div className="h-px w-full bg-border" />
                ) : (
                    padded.map((v, i) => (
                        <div
                            key={i}
                            className="flex-1 bg-primary/60"
                            style={{ height: `${Math.max(3, Math.min(100, v))}%` }}
                        />
                    ))
                )}
            </div>
        </div>
    );
}

export default function SystemMonitorPage() {
    const t = useTranslations("systemMonitor");
    const { data: session } = useSession();
    const [data, setData] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [history, setHistory] = useState<{ cpu: number[]; mem: number[] }>({ cpu: [], mem: [] });

    // Fetch stats
    const fetchStats = async () => {
        try {
            const res = await fetch("/api/system/monitor");
            const result = await res.json();
            if (result.status) {
                setData(result.data);
                setHistory(prev => {
                    const cpu = result.data?.cpu?.load ?? 0;
                    const mem = result.data?.memory?.total
                        ? (result.data.memory.used / result.data.memory.total) * 100
                        : 0;
                    return {
                        cpu: [...prev.cpu, cpu].slice(-HISTORY_SIZE),
                        mem: [...prev.mem, mem].slice(-HISTORY_SIZE)
                    };
                });
            } else {
                toast.error(result.message || "Failed to fetch metrics");
            }
        } catch (error) {
            console.error("Monitor fetch error:", error);
        } finally {
            setLoading(false);
        }
    };

    // Poll every 3 seconds only if visible
    useEffect(() => {
        let isVisible = true;
        const handleVisibilityChange = () => {
            isVisible = document.visibilityState === 'visible';
            if (isVisible) fetchStats();
        };

        document.addEventListener('visibilitychange', handleVisibilityChange);
        fetchStats();

        const interval = setInterval(() => {
            if (isVisible) fetchStats();
        }, 3000);

        return () => {
            clearInterval(interval);
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, []);

    if (session?.user?.role !== "SUPERADMIN") {
        return (
            <div className="mx-auto flex min-h-[50vh] max-w-3xl flex-col items-center justify-center gap-3 text-center">
                <span className="led led-error" aria-hidden="true" />
                <h1 className="text-xl font-semibold tracking-tight">{t("accessDenied")}</h1>
                <p className="max-w-sm text-sm text-muted-foreground">{t("accessDeniedDesc")}</p>
            </div>
        );
    }

    if (loading && !data) {
        return (
            <div className="mx-auto max-w-6xl space-y-5" aria-busy="true">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {[0, 1, 2, 3].map(i => <div key={i} className="h-28 rounded-lg border border-border bg-muted/40" />)}
                </div>
                <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                    <div className="h-64 rounded-lg border border-border bg-muted/40" />
                    <div className="h-64 rounded-lg border border-border bg-muted/40" />
                </div>
            </div>
        );
    }

    if (!data) return null;

    // Formatters
    const formatBytes = (bytes: number) => {
        if (bytes === 0) return '0 B';
        const k = 1024, sizes = ['B', 'KB', 'MB', 'GB', 'TB'], i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    };

    const formatUptime = (seconds: number) => {
        const d = Math.floor(seconds / 86400);
        const h = Math.floor(seconds % 86400 / 3600);
        const m = Math.floor(seconds % 3600 / 60);
        return `${d > 0 ? d + 'd ' : ''}${h}h ${m}m`;
    };

    const memPercent = (data.memory.used / data.memory.total) * 100;
    const processMemPercent = (data.process.rss / data.memory.total) * 100;

    return (
        <div className="mx-auto max-w-6xl space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                    <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
                        {t("title")}
                        <span className="led led-live" aria-hidden="true" />
                        <span className="text-xs font-normal text-muted-foreground">{t("liveBadge")}</span>
                    </h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
                    <Server className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate font-mono tnum">{data.os.distro} {data.os.release}</span>
                    <span className="hidden sm:inline">{data.os.platform}</span>
                    <span className="h-3 w-px bg-border" aria-hidden="true" />
                    <span className="tnum">{t("uptimeLabel")}: {formatUptime(data.os.uptime)}</span>
                </div>
            </div>

            {/* Top metrics */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <section className="rounded-lg border border-border bg-card p-3">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs text-muted-foreground">{t("cpuLoad")}</h2>
                        <Cpu className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold tnum">{data.cpu.load.toFixed(1)}%</p>
                    <div className="mt-2">
                        <Meter value={data.cpu.load} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground tnum">{t("coresAverage", { count: data.cpu.cores.length })}</p>
                </section>

                <section className="rounded-lg border border-border bg-card p-3">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs text-muted-foreground">{t("systemRam")}</h2>
                        <MemoryStick className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold tnum">{memPercent.toFixed(1)}%</p>
                    <div className="mt-2">
                        <Meter value={memPercent} />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground tnum">
                        {formatBytes(data.memory.used)} / {formatBytes(data.memory.total)}
                    </p>
                </section>

                <section className="rounded-lg border border-border bg-card p-3">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs text-muted-foreground">{t("nodeProcess")}</h2>
                        <Activity className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold tnum">{formatBytes(data.process.rss)}</p>
                    <div className="mt-2">
                        <Meter value={processMemPercent} tone="bg-primary/70" />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground tnum">
                        {t("uptimeLabel")}: {formatUptime(data.process.uptime)}, {t("heap")}: {formatBytes(data.process.heapUsed)}
                    </p>
                </section>

                <section className="rounded-lg border border-border bg-card p-3">
                    <div className="flex items-center justify-between gap-2">
                        <h2 className="text-xs text-muted-foreground">{t("networkTraffic")}</h2>
                        <Network className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    </div>
                    <dl className="mt-2 space-y-1">
                        <div className="flex items-baseline justify-between gap-2">
                            <dt className="w-10 text-xs text-muted-foreground">{t("rx")}</dt>
                            <dd className="font-mono text-sm tnum">{formatBytes(data.network[0]?.rx_sec || 0)}/s</dd>
                        </div>
                        <div className="flex items-baseline justify-between gap-2">
                            <dt className="w-10 text-xs text-muted-foreground">{t("tx")}</dt>
                            <dd className="font-mono text-sm tnum">{formatBytes(data.network[0]?.tx_sec || 0)}/s</dd>
                        </div>
                    </dl>
                    <p className="mt-2 truncate border-t border-border pt-2 font-mono text-[11px] text-muted-foreground">
                        {t("iface", { iface: data.network[0]?.iface || 'Unknown' })}
                    </p>
                </section>
            </div>

            {/* Recent samples from the live poll */}
            <section className="rounded-lg border border-border bg-card">
                <div className="flex items-baseline justify-between gap-2 border-b border-border px-3 py-2.5 sm:px-4">
                    <h2 className="text-sm font-medium">{t("historyTitle")}</h2>
                    <span className="text-[11px] text-muted-foreground tnum">{t("historyHint", { count: HISTORY_SIZE })}</span>
                </div>
                <div className="grid gap-4 p-3 sm:grid-cols-2 sm:p-4">
                    <HistoryBars values={history.cpu} label={t("cpuLoad")} />
                    <HistoryBars values={history.mem} label={t("systemRam")} />
                </div>
            </section>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {/* CPU Cores */}
                <section className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border px-3 py-2.5 sm:px-4">
                        <h2 className="text-sm font-medium">{t("cpuCoresBreakdown")}</h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">{t("cpuCoresDesc")}</p>
                    </div>
                    <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 sm:p-4">
                        {data.cpu.cores.map((load: number, i: number) => (
                            <div key={i} className="rounded-sm border border-border p-2">
                                <p className="font-mono text-[11px] text-muted-foreground tnum">{t("core", { index: i })}</p>
                                <p className={cn("font-mono text-sm tnum", load > 85 ? "text-destructive" : "text-foreground")}>{load.toFixed(1)}%</p>
                                <div className="mt-1.5">
                                    <Meter value={load} tone={load > 85 ? "bg-destructive" : "bg-primary"} />
                                </div>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Storage Disks */}
                <section className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border px-3 py-2.5 sm:px-4">
                        <h2 className="text-sm font-medium">{t("storageVolumes")}</h2>
                        <p className="mt-0.5 text-xs text-muted-foreground">{t("storageDesc")}</p>
                    </div>
                    {data.disk.length === 0 ? (
                        <div className="flex flex-col items-center gap-2 px-4 py-10 text-center text-muted-foreground">
                            <span className="led led-idle" aria-hidden="true" />
                            <p className="text-sm">{t("noDiskInfo")}</p>
                        </div>
                    ) : (
                        <ul className="divide-y divide-border">
                            {data.disk.map((d: any, i: number) => (
                                <li key={i} className="space-y-2 p-3 sm:px-4">
                                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <HardDrive className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                                            <span className="truncate font-mono text-xs tnum">{d.fs}</span>
                                            <span className="truncate font-mono text-[11px] text-muted-foreground tnum">({d.mount})</span>
                                        </div>
                                        <span className="font-mono text-xs tnum">
                                            {formatBytes(d.used)} / {formatBytes(d.size)}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <Meter value={d.usePercent} tone={d.usePercent > 90 ? "bg-destructive" : "bg-primary"} />
                                        <span className={cn("w-12 text-right font-mono text-xs tnum", d.usePercent > 90 ? "text-destructive" : "text-muted-foreground")}>
                                            {d.usePercent.toFixed(1)}%
                                        </span>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>
        </div>
    );
}
