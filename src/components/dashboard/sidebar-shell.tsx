"use client";

import { SidebarNav } from "./sidebar-nav";
import { useSidebar } from "./sidebar-context";
import { Button } from "@/components/ui/button";
import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { useTranslations } from "next-intl";

interface SidebarShellProps {
    appName: string;
    userName?: string | null;
    userEmail?: string | null;
    version: string;
}

export function SidebarShell({ appName, userName, userEmail, version }: SidebarShellProps) {
    const { isCollapsed } = useSidebar();
    const t = useTranslations("common");

    return (
        <aside
            className={`
                bg-sidebar text-sidebar-foreground border-r border-sidebar-border
                hidden md:flex flex-col h-full sticky left-0 top-0 z-20
                transition-[width] duration-150 ease-out
                ${isCollapsed ? "w-16" : "w-60"}
            `}
        >
            {/* Brand */}
            <div className={`border-b border-sidebar-border ${isCollapsed ? "px-3 py-3" : "px-4 py-3"}`}>
                {isCollapsed ? (
                    <div className="flex justify-center">
                        <div className="h-8 w-8 rounded-md bg-sidebar-accent border border-sidebar-border flex items-center justify-center text-sidebar-foreground font-semibold text-sm">
                            {appName.charAt(0)}
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-2 min-w-0">
                        <span className="led led-live" aria-hidden="true" />
                        <h1 className="text-base font-semibold tracking-tight text-sidebar-foreground truncate">
                            {appName}
                        </h1>
                    </div>
                )}
            </div>

            {/* Navigation */}
            <SidebarNav />

            {/* User footer */}
            <div
                suppressHydrationWarning={true}
                className={`border-t border-sidebar-border ${isCollapsed ? "p-2" : "p-3"}`}
            >
                {isCollapsed ? (
                    <div suppressHydrationWarning={true} className="flex flex-col items-center gap-1.5">
                        <div
                            suppressHydrationWarning={true}
                            className="h-8 w-8 rounded-md bg-sidebar-accent border border-sidebar-border flex items-center justify-center text-xs font-semibold text-sidebar-foreground"
                        >
                            {userName?.charAt(0)?.toUpperCase() || "U"}
                        </div>
                        <button
                            onClick={() => signOut({ callbackUrl: "/auth/login" })}
                            aria-label={t("signOut")}
                            title={t("signOut")}
                            className="p-2 rounded-md text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
                        >
                            <LogOut size={16} />
                        </button>
                    </div>
                ) : (
                    <>
                        <div suppressHydrationWarning={true} className="flex items-center gap-2.5 mb-2.5">
                            <div
                                suppressHydrationWarning={true}
                                className="h-8 w-8 rounded-md bg-sidebar-accent border border-sidebar-border flex items-center justify-center text-xs font-semibold text-sidebar-foreground shrink-0"
                            >
                                {userName?.charAt(0)?.toUpperCase() || "U"}
                            </div>
                            <div suppressHydrationWarning={true} className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-sidebar-foreground truncate">{userName || t("user")}</p>
                                <p className="text-[11px] text-muted-foreground truncate">{userEmail}</p>
                            </div>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            className="w-full justify-center gap-2 text-xs h-8"
                            onClick={() => signOut({ callbackUrl: "/auth/login" })}
                        >
                            <LogOut size={14} /> {t("signOut")}
                        </Button>
                        <p className="text-[11px] text-muted-foreground/70 text-center mt-2 font-mono tnum">v{version}</p>
                    </>
                )}
            </div>
        </aside>
    );
}
