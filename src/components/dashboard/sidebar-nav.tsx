"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { ChevronDown, PanelLeftClose, PanelLeft } from "lucide-react";
import {
    LayoutDashboard,
    MessageSquare,
    Users,
    Settings,
    QrCode,
    ImageIcon,
    Webhook,
    CalendarClock,
    SlidersHorizontal,
    Bell,
    FileText,
    Code,
    Megaphone,
    HardDrive,
    Activity,
    UserCircle,
    Tag,
    MessageCircleReply,
    UserCheck,
    UserPlus,
    MousePointerClick,
} from "lucide-react";
import { useSidebar } from "./sidebar-context";
import { useTranslations } from "next-intl";
import type messages from "@/i18n/messages/en.json";
import {
    Tooltip,
    TooltipContent,
    TooltipProvider,
    TooltipTrigger,
} from "@/components/ui/tooltip";

export interface NavGroup {
    key: keyof typeof messages.nav.groups;
    items: NavItem[];
}

export interface NavItem {
    href: string;
    key: keyof typeof messages.nav.items;
    icon: React.ElementType;
    external?: boolean;
    superadminOnly?: boolean;
    allowedRoles?: string[];
}

export const navGroups: NavGroup[] = [
    {
        key: "main",
        items: [
            { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
            { href: "/dashboard/sessions", key: "sessions", icon: QrCode },
        ],
    },
    {
        key: "messaging",
        items: [
            { href: "/dashboard/chat", key: "chat", icon: MessageSquare },
            { href: "/dashboard/broadcast", key: "broadcast", icon: Megaphone },
            { href: "/dashboard/interactive", key: "interactive", icon: MousePointerClick },
            { href: "/dashboard/sticker", key: "sticker", icon: ImageIcon },
        ],
    },
    {
        key: "contacts",
        items: [
            { href: "/dashboard/contacts", key: "contacts", icon: UserCheck },
            { href: "/dashboard/groups", key: "groups", icon: Users },
            { href: "/dashboard/labels", key: "labels", icon: Tag },
        ],
    },
    {
        key: "automation",
        items: [
            { href: "/dashboard/bot-settings", key: "botSettings", icon: SlidersHorizontal },
            { href: "/dashboard/autoreply", key: "autoReply", icon: MessageCircleReply },
            { href: "/dashboard/profile", key: "botProfile", icon: UserCircle },
            { href: "/dashboard/scheduler", key: "scheduler", icon: CalendarClock },
            { href: "/dashboard/webhooks", key: "webhooks", icon: Webhook },
        ],
    },
    {
        key: "developer",
        items: [
            { href: "/docs", key: "apiDocs", icon: FileText },
            { href: "/swagger", key: "swagger", icon: Code, external: true },
        ],
    },
    {
        key: "administration",
        items: [
            { href: "/dashboard/media", key: "media", icon: HardDrive },
            { href: "/dashboard/sessions/access", key: "sessionAccess", icon: UserPlus },
            { href: "/dashboard/users", key: "users", icon: Users, superadminOnly: true },
            { href: "/dashboard/settings", key: "settings", icon: Settings },
            { href: "/dashboard/system-monitor", key: "systemMonitor", icon: Activity, superadminOnly: true },
            { href: "/dashboard/notifications", key: "notifications", icon: Bell, superadminOnly: true },
        ],
    },
];

export function SidebarNav() {
    const pathname = usePathname();
    const { data: session } = useSession();
    const { isCollapsed, toggleCollapse } = useSidebar();
    const t = useTranslations();
    // @ts-ignore
    const userRole = session?.user?.role;

    // Track collapsed groups — all expanded by default
    const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

    const toggleGroup = (key: string) => {
        setCollapsedGroups(prev => ({ ...prev, [key]: !prev[key] }));
    };

    const isActive = (href: string) => {
        if (href === "/dashboard") return pathname === "/dashboard";
        return pathname.startsWith(href);
    };

    return (
        <TooltipProvider delayDuration={0}>
            <nav className="flex-1 px-2 py-2 overflow-y-auto overflow-x-hidden space-y-0.5 styled-scrollbar">
                {navGroups.map((group) => {
                    const visibleItems = group.items.filter((item) => {
                        if (item.superadminOnly && userRole !== "SUPERADMIN") return false;
                        if (item.allowedRoles && (!userRole || !item.allowedRoles.includes(userRole))) return false;
                        return true;
                    });
                    if (visibleItems.length === 0) return null;

                    const isGroupCollapsed = collapsedGroups[group.key] ?? false;

                    // "Main" group doesn't show a collapsible header
                    if (group.key === "main") {
                        return (
                            <div key={group.key} className="mb-1">
                                {visibleItems.map((item) => (
                                    <NavLink
                                        key={item.href}
                                        item={item}
                                        active={isActive(item.href)}
                                        isCollapsed={isCollapsed}
                                    />
                                ))}
                            </div>
                        );
                    }

                    return (
                        <div key={group.key} className="mb-1">
                            {/* Group header — hidden when sidebar collapsed */}
                            {!isCollapsed && (
                                <button
                                    onClick={() => toggleGroup(group.key)}
                                    className="flex items-center justify-between w-full px-2 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                                >
                                    {t(`nav.groups.${group.key}`)}
                                    <ChevronDown
                                        size={12}
                                        className={`transition-transform duration-150 ${isGroupCollapsed ? "-rotate-90" : ""}`}
                                    />
                                </button>
                            )}

                            {/* Collapsed sidebar: show a thin divider between groups */}
                            {isCollapsed && (
                                <div className="mx-3 my-2 border-t border-border/30" />
                            )}

                            {(!isGroupCollapsed || isCollapsed) && (
                                <div className="space-y-0.5">
                                    {visibleItems.map((item) => (
                                        <NavLink
                                            key={item.href}
                                            item={item}
                                            active={isActive(item.href)}
                                            isCollapsed={isCollapsed}
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}
            </nav>

            {/* Collapse Toggle Button */}
            <div className="px-2 py-2 border-t border-sidebar-border">
                <button
                    onClick={toggleCollapse}
                    className="flex items-center justify-center w-full gap-2 px-2 py-2 rounded-md text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
                >
                    {isCollapsed ? (
                        <PanelLeft size={18} />
                    ) : (
                        <>
                            <PanelLeftClose size={16} />
                            <span>{t("common.collapse")}</span>
                        </>
                    )}
                </button>
            </div>
        </TooltipProvider>
    );
}

function NavLink({ item, active, isCollapsed }: { item: NavItem; active: boolean; isCollapsed: boolean }) {
    const t = useTranslations("nav.items");
    const Icon = item.icon;
    const label = t(item.key);

    const linkContent = (
        <Link
            href={item.href}
            target={item.external ? "_blank" : undefined}
            className={`
                flex items-center rounded-md text-sm font-medium
                transition-colors duration-150 group relative
                ${isCollapsed ? "justify-center px-2 py-2.5 mx-1 min-h-[40px]" : "gap-3 px-2.5 py-2 min-h-[40px]"}
                ${active
                    ? "text-sidebar-accent-foreground bg-sidebar-accent"
                    : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground"
                }
            `}
        >
            {active && <span className="led led-live" aria-hidden="true" />}
            <Icon
                size={isCollapsed ? 18 : 16}
                className={`flex-shrink-0 transition-colors duration-150 ${active ? "text-primary" : "text-muted-foreground/70 group-hover:text-foreground"}`}
            />
            {!isCollapsed && <span className="truncate">{label}</span>}
        </Link>
    );

    if (isCollapsed) {
        return (
            <Tooltip>
                <TooltipTrigger asChild>
                    {linkContent}
                </TooltipTrigger>
                <TooltipContent side="right" sideOffset={8}>
                    <p className="text-xs font-medium">{label}</p>
                </TooltipContent>
            </Tooltip>
        );
    }

    return linkContent;
}
