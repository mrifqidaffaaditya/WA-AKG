import { prisma } from "@/lib/prisma";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
    Plus,
    Send,
    Settings,
    Activity,
} from "lucide-react";

import { auth } from "@/lib/auth";
import { getAccessibleSessions } from "@/lib/api-auth";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

export const dynamic = 'force-dynamic';

const RECENT_SESSION_LIMIT = 6;

function statusLedClass(status: string) {
    if (status === "CONNECTED") return "led-live";
    if (status === "SCAN_QR" || status === "CONNECTING" || status === "STARTING") return "led-warn";
    if (status === "STOPPED" || status === "ZOMBIE") return "led-error";
    return "led-idle";
}

export default async function DashboardPage() {
    const session = await auth();
    if (!session?.user) {
        redirect("/login");
    }

    const t = await getTranslations("dashboard");

    const sessions = await getAccessibleSessions(session.user.id!, session.user.role || "USER");

    const totalSessions = sessions.length;
    const connectedSessions = sessions.filter(s => s.status === 'CONNECTED').length;
    const disconnectedSessions = totalSessions - connectedSessions; // Anything not connected is disconnected

    // Fetch auto-reply count for accessible sessions
    let autoReplyCount = 0;
    try {
        const sessionCuids = sessions.map(s => s.id);
        if (sessionCuids.length > 0) {
            autoReplyCount = await prisma.autoReply.count({
                where: { sessionId: { in: sessionCuids } }
            });
        }
    } catch {
        // If auto-reply table doesn't exist yet, just show 0
    }

    const stats = [
        {
            title: t("stats.totalSessions"),
            value: totalSessions,
            description: t("stats.totalSessionsDesc"),
            led: "led-idle",
        },
        {
            title: t("stats.connected"),
            value: connectedSessions,
            description: t("stats.connectedDesc"),
            led: "led-live",
        },
        {
            title: t("stats.disconnected"),
            value: disconnectedSessions,
            description: t("stats.disconnectedDesc"),
            led: "led-warn",
        },
        {
            title: t("stats.autoReplyRules"),
            value: autoReplyCount,
            description: t("stats.autoReplyRulesDesc"),
            led: "led-idle",
        },
    ];

    const quickActions = [
        { href: "/dashboard/sessions", label: t("quickActions.newSession"), icon: Plus, description: t("quickActions.newSessionDesc") },
        { href: "/dashboard/chat", label: t("quickActions.sendMessage"), icon: Send, description: t("quickActions.sendMessageDesc") },
        { href: "/dashboard/bot-settings", label: t("quickActions.botSettings"), icon: Settings, description: t("quickActions.botSettingsDesc") },
        { href: "/dashboard/system-monitor", label: t("quickActions.systemMonitor"), icon: Activity, description: t("quickActions.systemMonitorDesc") },
    ];

    const recentSessions = sessions.slice(0, RECENT_SESSION_LIMIT);

    return (
        <div className="space-y-4 sm:space-y-6">
            {/* Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                    <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                    <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
                </div>
                <Button asChild className="h-11 w-full rounded-md shadow-none sm:h-9 sm:w-auto">
                    <Link href="/dashboard/sessions">
                        <Plus className="h-4 w-4" aria-hidden="true" /> {t("addSession")}
                    </Link>
                </Button>
            </div>

            {/* Metrics */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {stats.map((stat) => (
                    <div key={stat.title} className="rounded-lg border border-border bg-card p-4">
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                            <span className={cn("led", stat.led)} aria-hidden="true" />
                            {stat.title}
                        </p>
                        <p className="mt-2 font-mono text-2xl font-semibold tnum text-foreground">{stat.value}</p>
                        <p className="mt-1 hidden text-xs text-muted-foreground sm:block">{stat.description}</p>
                    </div>
                ))}
            </div>

            {/* Quick Actions */}
            <section className="space-y-2">
                <h2 className="text-base font-semibold text-foreground">{t("quickActions.title")}</h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {quickActions.map((action) => {
                        const Icon = action.icon;
                        return (
                            <Link
                                key={action.href}
                                href={action.href}
                                className="flex min-h-11 items-center gap-3 rounded-lg border border-border bg-card px-3 py-3 transition-colors hover:bg-muted/50"
                            >
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-muted text-muted-foreground">
                                    <Icon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <span className="min-w-0">
                                    <span className="block truncate text-sm font-medium text-foreground">{action.label}</span>
                                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">{action.description}</span>
                                </span>
                            </Link>
                        );
                    })}
                </div>
            </section>

            {/* Sessions */}
            <section className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                    <h2 className="text-base font-semibold text-foreground">{t("sessions.title")}</h2>
                    <Link
                        href="/dashboard/sessions"
                        className="text-xs font-medium text-primary transition-colors hover:underline"
                    >
                        {t("sessions.viewAll")}
                    </Link>
                </div>

                {recentSessions.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-border px-4 py-10 text-center">
                        <p className="text-sm font-medium text-foreground">{t("sessions.emptyTitle")}</p>
                        <p className="mt-1 text-xs text-muted-foreground">{t("sessions.emptyDescription")}</p>
                        <Button asChild variant="outline" className="mt-4 h-11 rounded-md shadow-none sm:h-9">
                            <Link href="/dashboard/sessions">
                                <Plus className="h-4 w-4" aria-hidden="true" /> {t("sessions.createSession")}
                            </Link>
                        </Button>
                    </div>
                ) : (
                    <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                        {recentSessions.map(s => (
                            <li key={s.id}>
                                <Link
                                    href={`/dashboard/sessions/${s.sessionId}`}
                                    className="flex min-h-11 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
                                >
                                    <span className={cn("led", statusLedClass(s.status))} aria-hidden="true" />
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium text-foreground">{s.name}</span>
                                        <span className="mt-0.5 block truncate font-mono text-xs text-muted-foreground tnum">{s.sessionId}</span>
                                    </span>
                                    <span className="shrink-0 text-xs text-muted-foreground">{s.status}</span>
                                </Link>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
}
