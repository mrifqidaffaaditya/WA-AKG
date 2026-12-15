import { prisma } from "@/lib/prisma";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import {
    Plus,
    Wifi,
    WifiOff,
    MessageSquare,
    Bot,
    Send,
    Settings,
    QrCode,
    ArrowRight,
    Activity,
    Zap,
} from "lucide-react";

import { auth } from "@/lib/auth";
import { getAccessibleSessions } from "@/lib/api-auth";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

export const dynamic = 'force-dynamic';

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
    const otherSessions = 0;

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
            icon: QrCode,
            description: t("stats.totalSessionsDesc"),
            color: "text-blue-600 dark:text-blue-400",
            bg: "bg-blue-50 dark:bg-blue-500/10",
        },
        {
            title: t("stats.connected"),
            value: connectedSessions,
            icon: Wifi,
            description: t("stats.connectedDesc"),
            color: "text-emerald-600 dark:text-emerald-400",
            bg: "bg-emerald-50 dark:bg-emerald-500/10",
        },
        {
            title: t("stats.disconnected"),
            value: disconnectedSessions,
            icon: WifiOff,
            description: t("stats.disconnectedDesc"),
            color: "text-red-500 dark:text-red-400",
            bg: "bg-red-50 dark:bg-red-500/10",
        },
        {
            title: t("stats.autoReplyRules"),
            value: autoReplyCount,
            icon: Zap,
            description: t("stats.autoReplyRulesDesc"),
            color: "text-amber-600 dark:text-amber-400",
            bg: "bg-amber-50 dark:bg-amber-500/10",
        },
    ];

    const quickActions = [
        { href: "/dashboard/sessions", label: t("quickActions.newSession"), icon: Plus, description: t("quickActions.newSessionDesc") },
        { href: "/dashboard/chat", label: t("quickActions.sendMessage"), icon: Send, description: t("quickActions.sendMessageDesc") },
        { href: "/dashboard/bot-settings", label: t("quickActions.botSettings"), icon: Bot, description: t("quickActions.botSettingsDesc") },
        { href: "/dashboard/system-monitor", label: t("quickActions.systemMonitor"), icon: Activity, description: t("quickActions.systemMonitorDesc") },
    ];

    return (
        <div className="space-y-5 sm:space-y-8">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 sm:gap-4">
                <div className="min-w-0">
                    <h2 className="text-xl sm:text-3xl font-bold tracking-tight text-foreground">{t("title")}</h2>
                    <p className="text-xs sm:text-sm text-muted-foreground mt-1">{t("subtitle")}</p>
                </div>
                <Link href="/dashboard/sessions" className="shrink-0">
                    <Button size="sm" className="gap-2">
                        <Plus className="h-4 w-4" /> {t("addSession")}
                    </Button>
                </Link>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {stats.map((stat) => {
                    const Icon = stat.icon;
                    return (
                        <Card key={stat.title} className="glass-panel border-border/50 shadow-sm hover:shadow-md hover:shadow-primary/5 transition-all duration-300">
                            <CardContent className="p-3 sm:p-5">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="space-y-0.5 sm:space-y-1 min-w-0">
                                        <p className="text-[10px] sm:text-xs font-bold text-muted-foreground uppercase tracking-wide sm:tracking-widest leading-tight">{stat.title}</p>
                                        <p className="text-2xl sm:text-3xl font-extrabold text-foreground">{stat.value}</p>
                                        <p className="hidden sm:block text-xs text-muted-foreground/70">{stat.description}</p>
                                    </div>
                                    <div className={`${stat.bg} p-2 sm:p-2.5 rounded-xl border object-contain border-white/20 dark:border-white/10 shadow-sm shrink-0`}>
                                        <Icon className={`h-4 w-4 sm:h-5 sm:w-5 ${stat.color}`} />
                                    </div>
                                </div>
                            </CardContent>
                        </Card>
                    );
                })}
            </div>

            {/* Quick Actions */}
            <div>
                <h3 className="text-xs sm:text-sm font-semibold text-muted-foreground uppercase tracking-wide mb-2 sm:mb-3">{t("quickActions.title")}</h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                    {quickActions.map((action) => {
                        const Icon = action.icon;
                        return (
                            <Link key={action.href} href={action.href}>
                                <Card className="glass-panel border-border/50 shadow-sm hover:shadow-md hover:shadow-primary/10 hover:-translate-y-0.5 transition-all duration-300 group cursor-pointer h-full py-0">
                                    <CardContent className="p-3 sm:p-4 flex items-center gap-2.5 sm:gap-3">
                                        <div className="bg-muted/50 p-2 sm:p-2.5 rounded-xl group-hover:bg-primary transition-colors border border-border/50 shadow-sm shrink-0">
                                            <Icon className="h-5 w-5 text-muted-foreground group-hover:text-primary-foreground transition-colors" />
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-[13px] sm:text-sm font-semibold text-foreground truncate">{action.label}</p>
                                            <p className="text-[11px] sm:text-xs text-muted-foreground/80 truncate">{action.description}</p>
                                        </div>
                                    </CardContent>
                                </Card>
                            </Link>
                        );
                    })}
                </div>
            </div>

            {/* Sessions List */}
            <div>
                <div className="flex items-center justify-between mb-2 sm:mb-3">
                    <h3 className="text-xs sm:text-sm font-bold text-muted-foreground uppercase tracking-widest">{t("sessions.title")}</h3>
                    <Link href="/dashboard/sessions" className="text-xs text-primary hover:text-primary/80 font-medium flex items-center gap-1 transition-colors">
                        {t("sessions.viewAll")} <ArrowRight size={14} />
                    </Link>
                </div>

                {sessions.length === 0 ? (
                    <Card className="border-dashed border-2 border-border/70 shadow-none">
                        <CardContent className="py-10 sm:py-12 text-center">
                            <div className="bg-muted h-12 w-12 rounded-full flex items-center justify-center mx-auto mb-3">
                                <QrCode className="h-6 w-6 text-muted-foreground" />
                            </div>
                            <p className="text-sm font-medium text-foreground mb-1">{t("sessions.emptyTitle")}</p>
                            <p className="text-xs text-muted-foreground mb-4">{t("sessions.emptyDescription")}</p>
                            <Link href="/dashboard/sessions">
                                <Button size="sm" variant="outline" className="gap-2">
                                    <Plus className="h-4 w-4" /> {t("sessions.createSession")}
                                </Button>
                            </Link>
                        </CardContent>
                    </Card>
                ) : (
                    <div className="grid gap-2.5 sm:gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {sessions.map(s => {
                            const isConnected = s.status === 'CONNECTED';
                            const isDisconnected = !isConnected;

                            return (
                                <Link key={s.id} href={`/dashboard/sessions/${s.sessionId}`}>
                                    <Card className="glass-panel border-border/50 shadow-sm hover:shadow-md hover:shadow-primary/5 hover:-translate-y-0.5 transition-all duration-300 cursor-pointer h-full">
                                        <CardContent className="p-4">
                                            <div className="flex items-start justify-between mb-2">
                                                <div className="min-w-0 flex-1">
                                                    <p className="text-sm font-bold text-foreground truncate">{s.name}</p>
                                                    <p className="text-xs text-muted-foreground font-mono truncate mt-1">{s.sessionId}</p>
                                                </div>
                                                <div className={`flex items-center gap-1.5 text-xs font-medium px-2 py-1 rounded-full flex-shrink-0
                                                    ${isConnected ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' : isDisconnected ? 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400' : 'bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-400'}
                                                `}>
                                                    <span className={`h-1.5 w-1.5 rounded-full ${isConnected ? 'bg-emerald-500' : isDisconnected ? 'bg-red-400' : 'bg-amber-400'}`} />
                                                    {s.status}
                                                </div>
                                            </div>
                                        </CardContent>
                                    </Card>
                                </Link>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}
