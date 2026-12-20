"use client";

import { useState } from "react";
import { Sheet, SheetContent, SheetTrigger, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu, LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession, signOut } from "next-auth/react";
import { useTranslations } from "next-intl";
import { LanguageSwitcher } from "@/components/language-switcher";
import { navGroups } from "./sidebar-nav";
import pkg from "../../../package.json";

export function MobileNav({ appName = "WA-AKG" }: { appName?: string }) {
    const [open, setOpen] = useState(false);
    const pathname = usePathname();
    const { data: session } = useSession();
    const t = useTranslations();
    // @ts-ignore
    const userRole = session?.user?.role;

    const isActive = (href: string) => {
        if (href === "/dashboard") return pathname === "/dashboard";
        return pathname.startsWith(href);
    };

    return (
        <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Open navigation menu" className="md:hidden h-10 w-10 rounded-md">
                    <Menu className="h-5 w-5" />
                </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[86vw] max-w-[320px] p-0 flex flex-col gap-0 bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
                <SheetHeader className="px-4 py-3 text-left border-b border-sidebar-border">
                    <SheetTitle className="flex items-center gap-2 text-base font-semibold text-sidebar-foreground">
                        <span className="led led-live" aria-hidden="true" />
                        {appName}
                    </SheetTitle>
                    <SheetDescription className="text-xs text-muted-foreground">{t("common.tagline")}</SheetDescription>
                </SheetHeader>

                <nav className="flex-1 min-h-0 px-2 py-3 overflow-y-auto space-y-1 styled-scrollbar">
                    {navGroups.map((group) => {
                        const visibleItems = group.items.filter((item) => {
                            if (item.superadminOnly && userRole !== "SUPERADMIN") return false;
                            if (item.allowedRoles && (!userRole || !item.allowedRoles.includes(userRole))) return false;
                            return true;
                        });
                        if (visibleItems.length === 0) return null;

                        return (
                            <div key={group.key} className="mb-1">
                                {group.key !== "main" && (
                                    <p className="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">
                                        {t(`nav.groups.${group.key}`)}
                                    </p>
                                )}
                                <div className="space-y-0.5">
                                    {visibleItems.map(({ href, key, icon: Icon, external }) => (
                                        <Link
                                            key={href}
                                            href={href}
                                            target={external ? "_blank" : undefined}
                                            onClick={() => setOpen(false)}
                                            className={`
                                                flex items-center rounded-md text-sm font-medium min-h-[44px]
                                                transition-colors duration-150 gap-3 px-2.5 py-2.5
                                                ${isActive(href)
                                                    ? "text-sidebar-accent-foreground bg-sidebar-accent"
                                                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                                                }
                                            `}
                                        >
                                            {isActive(href) && <span className="led led-live" aria-hidden="true" />}
                                            <Icon
                                                size={16}
                                                className={`flex-shrink-0 transition-colors duration-150 ${isActive(href) ? "text-primary" : "text-muted-foreground/70"}`}
                                            />
                                            <span className="truncate">{t(`nav.items.${key}`)}</span>
                                        </Link>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </nav>

                <div className="p-3 border-t border-sidebar-border pb-safe">
                    <div className="flex items-center gap-2.5 mb-2.5">
                        <div className="h-8 w-8 rounded-md bg-sidebar-accent border border-sidebar-border flex items-center justify-center text-xs font-semibold text-sidebar-foreground">
                            {session?.user?.name?.charAt(0)?.toUpperCase() || "U"}
                        </div>
                        <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-sidebar-foreground truncate">{session?.user?.name || t("common.user")}</p>
                            <p className="text-[11px] text-muted-foreground truncate">{session?.user?.email}</p>
                        </div>
                    </div>
                    <LanguageSwitcher className="w-full mb-2" />
                    <Button
                        variant="outline"
                        size="sm"
                        className="w-full flex items-center justify-center gap-2 text-xs h-9"
                        onClick={async () => {
                            setOpen(false);
                            await signOut({ callbackUrl: "/auth/login" });
                        }}
                    >
                        <LogOut size={14} /> {t("common.signOut")}
                    </Button>
                    <p className="text-[11px] text-muted-foreground/70 text-center mt-2 font-mono tnum">v{pkg.version}</p>
                </div>
            </SheetContent>
        </Sheet>
    );
}
