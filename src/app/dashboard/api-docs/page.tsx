"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { FileText, ExternalLink, Copy, Search, Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";

const METHOD_OPTIONS = ["All", "GET", "POST", "PUT", "PATCH", "DELETE"];
const PAGE_SIZE = 25;

export default function ApiDocsPage() {
    const t = useTranslations("apiDocs");
    const tCommon = useTranslations("common");
    const { data: session, status } = useSession();
    const router = useRouter();
    const [filter, setFilter] = useState("");
    const [selectedCategory, setSelectedCategory] = useState("All");
    const [methodFilter, setMethodFilter] = useState("All");
    const [page, setPage] = useState(1);

    useEffect(() => {
        if (status === "unauthenticated") {
            router.push("/auth/login");
        }
    }, [status, router]);

    const apiEndpoints = [
        // Sessions
        { category: "Sessions", method: "GET", path: "/api/sessions", description: "List all sessions", params: "-" },
        { category: "Sessions", method: "POST", path: "/api/sessions", description: "Create new session", params: "Body: { name, sessionId }" },
        { category: "Sessions", method: "GET", path: "/api/sessions/[sessionId]", description: "Get session details", params: "Path: sessionId" },
        { category: "Sessions", method: "GET", path: "/api/sessions/[sessionId]/qr", description: "Get QR code", params: "Path: sessionId" },
        { category: "Sessions", method: "GET", path: "/api/sessions/[sessionId]/bot-config", description: "Get bot config", params: "Path: sessionId" },
        { category: "Sessions", method: "POST", path: "/api/sessions/[sessionId]/bot-config", description: "Update bot config", params: "Path: sessionId, Body: { enabled, botMode, ... }" },
        { category: "Sessions", method: "PATCH", path: "/api/sessions/[sessionId]/settings", description: "Update settings", params: "Path: sessionId, Body: { config }" },
        { category: "Sessions", method: "DELETE", path: "/api/sessions/[sessionId]/settings", description: "Delete session", params: "Path: sessionId" },
        { category: "Sessions", method: "POST", path: "/api/sessions/[sessionId]/[action]", description: "Control session", params: "Path: sessionId, action (start|stop|restart|logout)" },

        // Groups
        { category: "Groups", method: "GET", path: "/api/groups/[sessionId]", description: "List groups", params: "Path: sessionId" },
        { category: "Groups", method: "POST", path: "/api/groups/[sessionId]/create", description: "Create group", params: "Path: sessionId, Body: { subject, participants }" },
        { category: "Groups", method: "POST", path: "/api/groups/[sessionId]/invite/accept", description: "Accept invite", params: "Path: sessionId, Body: { code }" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/picture", description: "Update group picture", params: "Path: sessionId, jid, Body: { file } (multipart/form-data)" },
        { category: "Groups", method: "DELETE", path: "/api/groups/[sessionId]/[jid]/picture", description: "Remove group picture", params: "Path: sessionId, jid" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/subject", description: "Update group name", params: "Path: sessionId, jid, Body: { subject }" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/description", description: "Update description", params: "Path: sessionId, jid, Body: { description }" },
        { category: "Groups", method: "GET", path: "/api/groups/[sessionId]/[jid]/invite", description: "Get invite code", params: "Path: sessionId, jid" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/invite/revoke", description: "Revoke invite", params: "Path: sessionId, jid" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/members", description: "Manage members", params: "Path: sessionId, jid, Body: { action, participants }" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/settings", description: "Update settings", params: "Path: sessionId, jid, Body: { settings }" },
        { category: "Groups", method: "PUT", path: "/api/groups/[sessionId]/[jid]/ephemeral", description: "Toggle disappearing", params: "Path: sessionId, jid, Body: { ephemeral }" },
        { category: "Groups", method: "POST", path: "/api/groups/[sessionId]/[jid]/leave", description: "Leave group", params: "Path: sessionId, jid" },

        // Groups (Legacy)
        { category: "Groups", method: "GET", path: "/api/groups", description: "List groups [DEPRECATED]", params: "Query: sessionId" },
        { category: "Groups", method: "POST", path: "/api/groups/create", description: "Create group [DEPRECATED]", params: "Body: { sessionId, subject, participants }" },
        { category: "Groups", method: "POST", path: "/api/groups/invite/accept", description: "Accept invite [DEPRECATED]", params: "Body: { sessionId, code }" },

        // Profile
        { category: "Profile", method: "GET", path: "/api/profile/[sessionId]", description: "Get own profile", params: "Path: sessionId" },
        { category: "Profile", method: "PUT", path: "/api/profile/[sessionId]/name", description: "Update name", params: "Path: sessionId, Body: { name }" },
        { category: "Profile", method: "PUT", path: "/api/profile/[sessionId]/status", description: "Update status", params: "Path: sessionId, Body: { status }" },
        { category: "Profile", method: "PUT", path: "/api/profile/[sessionId]/picture", description: "Update picture", params: "Path: sessionId, Body: { image } (multipart/form-data)" },
        { category: "Profile", method: "DELETE", path: "/api/profile/[sessionId]/picture", description: "Remove picture", params: "Path: sessionId" },

        // Profile (Legacy)
        { category: "Profile", method: "GET", path: "/api/profile", description: "Get profile [DEPRECATED]", params: "Query: sessionId" },
        { category: "Profile", method: "PUT", path: "/api/profile/name", description: "Update name [DEPRECATED]", params: "Body: { sessionId, name }" },
        { category: "Profile", method: "PUT", path: "/api/profile/picture", description: "Update picture [DEPRECATED]", params: "Body: { sessionId, image }" },
        { category: "Profile", method: "DELETE", path: "/api/profile/picture", description: "Remove picture [DEPRECATED]", params: "Body: { sessionId }" },
        { category: "Profile", method: "PUT", path: "/api/profile/status", description: "Update status [DEPRECATED]", params: "Body: { sessionId, status }" },

        // Messaging
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/send", description: "Send message", params: "Path: sessionId, jid, Body: { message }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/interactive", description: "Send rich interactive message (Native Flow buttons, CTA, URL, Call, Copy, List)", params: "Path: sessionId, jid, Body: { title, body, footer, buttons: [] }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/album", description: "Send album message (multiple media files)", params: "Path: sessionId, jid, Body: { items: [{ image|video, caption }] }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/list", description: "Send list message", params: "Path: sessionId, jid, Body: { ... }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/location", description: "Send location", params: "Path: sessionId, jid, Body: { location }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/poll", description: "Send poll", params: "Path: sessionId, jid, Body: { poll }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/spam", description: "Report spam", params: "Path: sessionId, jid" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/sticker", description: "Send sticker", params: "Path: sessionId, jid, Body: { file, pack, author, type, quality } (multipart/form-data)" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/[messageId]/react", description: "Send reaction", params: "Path: sessionId, jid, messageId" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/contact", description: "Send contact", params: "Path: sessionId, jid, Body: { vcard }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/[jid]/forward", description: "Forward message", params: "Path: sessionId, jid, Body: { messageId }" },
        { category: "Messaging", method: "POST", path: "/api/messages/[sessionId]/broadcast", description: "Broadcast message", params: "Path: sessionId, Body: { recipients[], message, delay }" },
        { category: "Messaging", method: "GET", path: "/api/messages/[sessionId]/broadcast/history", description: "Get broadcast history", params: "Path: sessionId, Query: limit, offset" },
        { category: "Messaging", method: "GET", path: "/api/messages/[sessionId]/broadcast/history/[logId]", description: "Get broadcast detail", params: "Path: sessionId, logId" },
        { category: "Messaging", method: "DELETE", path: "/api/messages/[sessionId]/[jid]/[messageId]", description: "Delete message", params: "Path: sessionId, jid, messageId" },

        { category: "Messaging", method: "GET", path: "/api/messages/[sessionId]/download/[messageId]/media", description: "Download media", params: "Path: sessionId, messageId" },
        { category: "Messaging", method: "GET", path: "/api/media/[filename]", description: "Serve media file", params: "Path: filename" },

        // Messaging (Legacy)
        { category: "Messaging", method: "POST", path: "/api/messages/broadcast", description: "Broadcast message [DEPRECATED]", params: "Body: { sessionId, jids[], message }" },
        { category: "Messaging", method: "POST", path: "/api/messages/contact", description: "Send contact [DEPRECATED]", params: "Body: { sessionId, jid, vcard }" },
        { category: "Messaging", method: "DELETE", path: "/api/messages/delete", description: "Delete message [DEPRECATED]", params: "Body: { sessionId, jid, messageId }" },
        { category: "Messaging", method: "POST", path: "/api/messages/forward", description: "Forward message [DEPRECATED]", params: "Body: { sessionId, jid, messageId }" },
        { category: "Messaging", method: "POST", path: "/api/messages/list", description: "Send list message [DEPRECATED]", params: "Body: { sessionId, jid, ... }" },
        { category: "Messaging", method: "POST", path: "/api/messages/location", description: "Send location [DEPRECATED]", params: "Body: { sessionId, jid, location }" },
        { category: "Messaging", method: "POST", path: "/api/messages/poll", description: "Send poll [DEPRECATED]", params: "Body: { sessionId, jid, poll }" },
        { category: "Messaging", method: "POST", path: "/api/messages/react", description: "Send reaction [DEPRECATED]", params: "Body: { sessionId, jid, reaction }" },
        { category: "Messaging", method: "POST", path: "/api/messages/spam", description: "Report spam [DEPRECATED]", params: "Body: { sessionId, jid }" },
        { category: "Messaging", method: "POST", path: "/api/messages/sticker", description: "Send sticker [DEPRECATED]", params: "Body: { sessionId, jid, sticker }" },

        // Chat
        { category: "Chat", method: "GET", path: "/api/chat/[sessionId]", description: "Get chats", params: "Path: sessionId, Query: page, limit" },
        { category: "Chat", method: "GET", path: "/api/chat/[sessionId]/[jid]", description: "Get specific chat", params: "Path: sessionId, jid, Query: limit" },
        { category: "Chat", method: "POST", path: "/api/chat/[sessionId]/check", description: "Check WhatsApp numbers", params: "Path: sessionId, Body: { phones[] }" },
        { category: "Chat", method: "PUT", path: "/api/chat/[sessionId]/[jid]/read", description: "Mark as read", params: "Path: sessionId, jid" },
        { category: "Chat", method: "POST", path: "/api/chat/[sessionId]/[jid]/archive", description: "Archive chat", params: "Path: sessionId, jid, Body: { archive }" },
        { category: "Chat", method: "POST", path: "/api/chat/[sessionId]/[jid]/presence", description: "Send presence", params: "Path: sessionId, jid, Body: { presence }" },
        { category: "Chat", method: "POST", path: "/api/chat/[sessionId]/[jid]/profile-picture", description: "Get profile picture", params: "Path: sessionId, jid" },
        { category: "Chat", method: "PUT", path: "/api/chat/[sessionId]/[jid]/mute", description: "Mute chat", params: "Path: sessionId, jid, Body: { mute }" },
        { category: "Chat", method: "PUT", path: "/api/chat/[sessionId]/[jid]/pin", description: "Pin chat", params: "Path: sessionId, jid, Body: { pin }" },
        { category: "Chat", method: "GET", path: "/api/chats/[sessionId]/by-label/[labelId]", description: "Filter by label", params: "Path: sessionId, labelId" },

        // Chat (Legacy)
        { category: "Chat", method: "POST", path: "/api/chat/[sessionId]/send", description: "Send message [DEPRECATED]", params: "Path: sessionId, Body: { jid, message }" },
        { category: "Chat", method: "PUT", path: "/api/chat/archive", description: "Archive chat [DEPRECATED]", params: "Body: { sessionId, jid, archive }" },
        { category: "Chat", method: "POST", path: "/api/chat/check", description: "Check WhatsApp numbers [DEPRECATED]", params: "Body: { sessionId, phones[] }" },
        { category: "Chat", method: "PUT", path: "/api/chat/mute", description: "Mute chat [DEPRECATED]", params: "Body: { sessionId, jid, mute }" },
        { category: "Chat", method: "PUT", path: "/api/chat/pin", description: "Pin chat [DEPRECATED]", params: "Body: { sessionId, jid, pin }" },
        { category: "Chat", method: "POST", path: "/api/chat/presence", description: "Send presence [DEPRECATED]", params: "Body: { sessionId, jid, presence }" },
        { category: "Chat", method: "POST", path: "/api/chat/profile-picture", description: "Get profile picture [DEPRECATED]", params: "Body: { sessionId, jid }" },
        { category: "Chat", method: "PUT", path: "/api/chat/read", description: "Mark as read [DEPRECATED]", params: "Body: { sessionId, jid }" },
        { category: "Chat", method: "POST", path: "/api/chat/send", description: "Send message [DEPRECATED]", params: "Body: { sessionId, jid, message }" },
        { category: "Chat", method: "GET", path: "/api/chats/by-label/[labelId]", description: "Filter by label [DEPRECATED]", params: "Path: labelId, Query: sessionId" },

        // Contacts
        { category: "Contacts", method: "GET", path: "/api/contacts/[sessionId]", description: "List contacts", params: "Path: sessionId, Query: search" },
        { category: "Contacts", method: "POST", path: "/api/contacts/[sessionId]/[jid]/block", description: "Block contact", params: "Path: sessionId, jid" },
        { category: "Contacts", method: "POST", path: "/api/contacts/[sessionId]/[jid]/unblock", description: "Unblock contact", params: "Path: sessionId, jid" },

        // Contacts (Legacy)
        { category: "Contacts", method: "GET", path: "/api/contacts", description: "List contacts [DEPRECATED]", params: "Query: search" },
        { category: "Contacts", method: "POST", path: "/api/contacts/block", description: "Block contact [DEPRECATED]", params: "Body: { sessionId, jid }" },
        { category: "Contacts", method: "POST", path: "/api/contacts/unblock", description: "Unblock contact [DEPRECATED]", params: "Body: { sessionId, jid }" },

        // Labels
        { category: "Labels", method: "GET", path: "/api/labels/[sessionId]", description: "List labels", params: "Path: sessionId" },
        { category: "Labels", method: "POST", path: "/api/labels/[sessionId]", description: "Create label", params: "Path: sessionId, Body: { name, color }" },
        { category: "Labels", method: "PUT", path: "/api/labels/[sessionId]/[id]", description: "Update label", params: "Path: sessionId, id, Body: { name, color }" },
        { category: "Labels", method: "DELETE", path: "/api/labels/[sessionId]/[id]", description: "Delete label", params: "Path: sessionId, id" },
        { category: "Labels", method: "GET", path: "/api/labels/[sessionId]/chat-labels/[jid]", description: "Get chat labels", params: "Path: sessionId, jid" },
        { category: "Labels", method: "PUT", path: "/api/labels/[sessionId]/chat-labels/[jid]", description: "Add/remove labels", params: "Path: sessionId, jid, Body: { labelIds[], action }" },

        // Labels (Legacy)
        { category: "Labels", method: "GET", path: "/api/labels", description: "List labels [DEPRECATED]", params: "Query: sessionId" },
        { category: "Labels", method: "POST", path: "/api/labels", description: "Create label [DEPRECATED]", params: "Body: { sessionId, name, color }" },
        { category: "Labels", method: "GET", path: "/api/labels/chat-labels", description: "Get chat labels [DEPRECATED]", params: "Query: sessionId, jid" },
        { category: "Labels", method: "PUT", path: "/api/labels/chat-labels", description: "Update chat labels [DEPRECATED]", params: "Body: { sessionId, jid, labelIds[], action }" },

        // Auto Reply
        { category: "Auto Reply", method: "GET", path: "/api/autoreplies/[sessionId]", description: "List auto replies", params: "Path: sessionId" },
        { category: "Auto Reply", method: "POST", path: "/api/autoreplies/[sessionId]", description: "Create auto reply", params: "Path: sessionId, Body: { keyword, response, matchType }" },
        { category: "Auto Reply", method: "GET", path: "/api/autoreplies/[sessionId]/[id]", description: "Get auto reply", params: "Path: sessionId, id" },
        { category: "Auto Reply", method: "PUT", path: "/api/autoreplies/[sessionId]/[id]", description: "Update auto reply", params: "Path: sessionId, id, Body: { ... }" },
        { category: "Auto Reply", method: "DELETE", path: "/api/autoreplies/[sessionId]/[id]", description: "Delete auto reply", params: "Path: sessionId, id" },

        // Auto Reply (Legacy)
        { category: "Auto Reply", method: "GET", path: "/api/autoreplies", description: "List auto replies [DEPRECATED]", params: "Query: sessionId" },
        { category: "Auto Reply", method: "POST", path: "/api/autoreplies", description: "Create auto reply [DEPRECATED]", params: "Body: { sessionId, keyword, ... }" },

        // Scheduler
        { category: "Scheduler", method: "GET", path: "/api/scheduler/[sessionId]", description: "List scheduled", params: "Path: sessionId" },
        { category: "Scheduler", method: "POST", path: "/api/scheduler/[sessionId]", description: "Create scheduled", params: "Path: sessionId, Body: { jid, content, sendAt }" },
        { category: "Scheduler", method: "GET", path: "/api/scheduler/[sessionId]/[id]", description: "Get scheduled", params: "Path: sessionId, id" },
        { category: "Scheduler", method: "PUT", path: "/api/scheduler/[sessionId]/[id]", description: "Update scheduled", params: "Path: sessionId, id, Body: { ... }" },
        { category: "Scheduler", method: "DELETE", path: "/api/scheduler/[sessionId]/[id]", description: "Delete scheduled", params: "Path: sessionId, id" },

        // Scheduler (Legacy)
        { category: "Scheduler", method: "GET", path: "/api/scheduler", description: "List scheduled [DEPRECATED]", params: "Query: sessionId" },
        { category: "Scheduler", method: "POST", path: "/api/scheduler", description: "Create scheduled [DEPRECATED]", params: "Body: { sessionId, content, ... }" },

        // Webhooks
        { category: "Webhooks", method: "GET", path: "/api/webhooks/[sessionId]", description: "List webhooks", params: "Path: sessionId" },
        { category: "Webhooks", method: "POST", path: "/api/webhooks/[sessionId]", description: "Create webhook", params: "Path: sessionId, Body: { name, url, events[] }" },
        { category: "Webhooks", method: "PUT", path: "/api/webhooks/[sessionId]/[id]", description: "Update webhook", params: "Path: sessionId, id, Body: { ... }" },
        { category: "Webhooks", method: "DELETE", path: "/api/webhooks/[sessionId]/[id]", description: "Delete webhook", params: "Path: sessionId, id" },

        // Webhooks (Legacy)
        { category: "Webhooks", method: "GET", path: "/api/webhooks", description: "List webhooks [DEPRECATED]", params: "Query: sessionId" },
        { category: "Webhooks", method: "POST", path: "/api/webhooks", description: "Create webhook [DEPRECATED]", params: "Body: { sessionId, url, ... }" },

        // Notifications
        { category: "Notifications", method: "GET", path: "/api/notifications", description: "List notifications", params: "-" },
        { category: "Notifications", method: "POST", path: "/api/notifications", description: "Create notification", params: "Body: { title, message, ... }" },
        { category: "Notifications", method: "PATCH", path: "/api/notifications/read", description: "Mark as read", params: "Body: { ids[] }" },
        { category: "Notifications", method: "DELETE", path: "/api/notifications/delete", description: "Delete notifications", params: "Query: id" },

        // Users
        { category: "Users", method: "GET", path: "/api/users", description: "List users", params: "-" },
        { category: "Users", method: "POST", path: "/api/users", description: "Create user", params: "Body: { name, email, password }" },
        { category: "Users", method: "GET", path: "/api/users/[id]", description: "Get user", params: "Path: id" },
        { category: "Users", method: "PATCH", path: "/api/users/[id]", description: "Update user", params: "Path: id, Body: { ... }" },
        { category: "Users", method: "DELETE", path: "/api/users/[id]", description: "Delete user", params: "Path: id" },
        { category: "Users", method: "GET", path: "/api/user/api-key", description: "Get API key", params: "-" },
        { category: "Users", method: "POST", path: "/api/user/api-key", description: "Generate API key", params: "-" },
        { category: "Users", method: "DELETE", path: "/api/user/api-key", description: "Revoke API key", params: "-" },

        // System
        { category: "System", method: "GET", path: "/api/settings/system", description: "Get system settings", params: "-" },
        { category: "System", method: "POST", path: "/api/settings/system", description: "Update system settings", params: "Body: { appName, logoUrl, timezone }" },
        { category: "System", method: "POST", path: "/api/status/[sessionId]/update", description: "Update status", params: "Path: sessionId, Body: { status }" },
        { category: "System", method: "GET", path: "/api/system/check-updates", description: "Check updates", params: "-" },
    ];


    const categories = ["All", ...Array.from(new Set(apiEndpoints.map(e => e.category)))];
    const query = filter.trim().toLowerCase();

    const filteredEndpoints = apiEndpoints.filter(endpoint => {
        const matchesFilter = !query ||
            endpoint.path.toLowerCase().includes(query) ||
            endpoint.description.toLowerCase().includes(query) ||
            endpoint.category.toLowerCase().includes(query);
        const matchesCategory = selectedCategory === "All" || endpoint.category === selectedCategory;
        const matchesMethod = methodFilter === "All" || endpoint.method === methodFilter;
        return matchesFilter && matchesCategory && matchesMethod;
    });

    const totalPages = Math.max(1, Math.ceil(filteredEndpoints.length / PAGE_SIZE));
    const currentPage = Math.min(page, totalPages);
    const pagedEndpoints = filteredEndpoints.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
    const from = filteredEndpoints.length === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
    const to = Math.min(currentPage * PAGE_SIZE, filteredEndpoints.length);
    const hasFilters = query.length > 0 || selectedCategory !== "All" || methodFilter !== "All";

    const resetFilters = () => {
        setFilter("");
        setSelectedCategory("All");
        setMethodFilter("All");
        setPage(1);
    };

    const copyPath = (path: string) => {
        navigator.clipboard.writeText(path);
        toast.success(t("copiedPath"));
    };

    const methodChipClass = "inline-flex items-center justify-center h-6 min-w-[46px] px-1.5 rounded-sm border border-border bg-muted font-mono text-xs text-foreground";

    if (status === "loading") {
        return (
            <div className="flex items-center justify-center py-24 gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {tCommon("loading")}
            </div>
        );
    }

    return (
        <div className="space-y-4 max-w-6xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div className="min-w-0">
                    <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                    <p className="text-sm text-muted-foreground mt-1">
                        {t("subtitle", { count: apiEndpoints.length })}
                    </p>
                </div>
                <Button asChild variant="outline" className="shadow-none rounded-md h-11 sm:h-9 shrink-0 self-start">
                    <a href="/swagger" target="_blank" rel="noreferrer">
                        {t("openSwagger")}
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </a>
                </Button>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("statTotal")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{apiEndpoints.length}</p>
                </div>
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("statCategories")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{categories.length - 1}</p>
                </div>
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("statPost")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{apiEndpoints.filter(e => e.method === "POST").length}</p>
                </div>
                <div className="border border-border rounded-lg bg-card px-3 py-2.5">
                    <p className="text-xs text-muted-foreground">{t("statGet")}</p>
                    <p className="mt-1 text-base font-semibold font-mono tnum text-foreground">{apiEndpoints.filter(e => e.method === "GET").length}</p>
                </div>
            </div>

            {/* Quick links */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                <a
                    href="/swagger"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-start justify-between gap-2 border border-border rounded-lg bg-card p-3 hover:bg-muted/50 transition-colors duration-150"
                >
                    <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{t("swaggerTitle")}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{t("swaggerSubtitle")}</p>
                    </div>
                    <ExternalLink className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </a>
                <a
                    href="/api/docs"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-start justify-between gap-2 border border-border rounded-lg bg-card p-3 hover:bg-muted/50 transition-colors duration-150"
                >
                    <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">{t("openapiTitle")}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{t("openapiSubtitle")}</p>
                    </div>
                    <ExternalLink className="h-4 w-4 text-muted-foreground shrink-0" aria-hidden="true" />
                </a>
                <div className="border border-border rounded-lg bg-card p-3">
                    <p className="text-sm font-medium text-foreground">{t("baseUrl")}</p>
                    <p className="text-xs font-mono text-muted-foreground mt-0.5 break-all">
                        {process.env.NEXT_PUBLIC_API_URL || "/api"}
                    </p>
                </div>
            </div>

            {/* Master documentation */}
            <div className="border border-border rounded-lg bg-card p-3 flex items-start gap-2.5">
                <FileText className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                    <h2 className="text-sm font-medium text-foreground">{t("masterDocTitle")}</h2>
                    <p className="text-sm text-muted-foreground">{t("masterDocDescription")}</p>
                    <a
                        href="/docs/PROJECT_DOCUMENTATION.md"
                        className="inline-block text-sm text-foreground underline underline-offset-4 hover:text-muted-foreground transition-colors duration-150"
                    >
                        {t("masterDocLink")}
                    </a>
                </div>
            </div>

            {/* Filters */}
            <div className="space-y-2.5">
                <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                    <Input
                        type="text"
                        value={filter}
                        onChange={(e) => { setFilter(e.target.value); setPage(1); }}
                        placeholder={t("searchPlaceholder")}
                        aria-label={t("searchLabel")}
                        className="h-11 sm:h-9 pl-9 text-sm"
                    />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {METHOD_OPTIONS.map((method) => {
                        const active = methodFilter === method;
                        return (
                            <button
                                key={method}
                                type="button"
                                onClick={() => { setMethodFilter(method); setPage(1); }}
                                aria-pressed={active}
                                className={
                                    "h-11 sm:h-8 px-2.5 text-xs rounded-sm border font-mono transition-colors duration-150 " +
                                    (active
                                        ? "bg-secondary text-foreground border-border font-medium"
                                        : "bg-card text-muted-foreground border-border hover:text-foreground")
                                }
                            >
                                {method === "All" ? t("methodAll") : method}
                            </button>
                        );
                    })}
                    <div className="ml-auto flex items-center gap-2">
                        <select
                            aria-label={t("categoryLabel")}
                            value={selectedCategory}
                            onChange={(e) => { setSelectedCategory(e.target.value); setPage(1); }}
                            className="h-11 sm:h-8 rounded-md border border-input bg-card px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            {categories.map(cat => (
                                <option key={cat} value={cat}>{cat === "All" ? t("categoryAll") : cat}</option>
                            ))}
                        </select>
                        {hasFilters && (
                            <Button variant="ghost" size="sm" className="h-11 sm:h-8 px-2 text-xs text-muted-foreground" onClick={resetFilters}>
                                {t("resetFilters")}
                            </Button>
                        )}
                    </div>
                </div>
            </div>

            {/* Endpoints */}
            <div className="border border-border rounded-lg bg-card overflow-hidden">
                <div className="hidden sm:grid sm:grid-cols-[64px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.3fr)_96px] gap-x-3 px-3 py-2 border-b border-border text-xs text-muted-foreground">
                    <span>{t("tableMethod")}</span>
                    <span>{t("tableEndpoint")}</span>
                    <span>{t("tableParams")}</span>
                    <span>{t("tableDescription")}</span>
                    <span>{t("tableCategory")}</span>
                </div>

                {pagedEndpoints.length === 0 ? (
                    <div className="py-12 px-4 text-center space-y-3">
                        <p className="text-sm text-muted-foreground">{t("noEndpoints")}</p>
                        {hasFilters && (
                            <Button variant="outline" size="sm" className="shadow-none rounded-md h-11 sm:h-9" onClick={resetFilters}>
                                {t("resetFilters")}
                            </Button>
                        )}
                    </div>
                ) : (
                    <div className="divide-y divide-border">
                        {pagedEndpoints.map((endpoint, index) => (
                            <div
                                key={`${endpoint.method}-${endpoint.path}-${index}`}
                                className="grid grid-cols-1 sm:grid-cols-[64px_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.3fr)_96px] gap-x-3 gap-y-1 px-3 py-3"
                            >
                                <div>
                                    <span className={methodChipClass}>{endpoint.method}</span>
                                </div>
                                <div className="min-w-0 flex items-start gap-1.5">
                                    <code className="font-mono text-xs text-foreground break-all flex-1">{endpoint.path}</code>
                                    <button
                                        type="button"
                                        onClick={() => copyPath(endpoint.path)}
                                        aria-label={`${t("copyPath")}: ${endpoint.path}`}
                                        className="shrink-0 h-11 w-11 sm:h-7 sm:w-7 flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors duration-150"
                                    >
                                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                </div>
                                <p className="text-xs font-mono text-muted-foreground break-all">
                                    {endpoint.params || "-"}
                                </p>
                                <p className="text-sm text-muted-foreground break-words">{endpoint.description}</p>
                                <span className="text-xs text-muted-foreground">{endpoint.category}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Pagination */}
            {filteredEndpoints.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                    <p className="text-xs text-muted-foreground font-mono tnum">
                        {t("showing", { from, to, total: filteredEndpoints.length })}
                    </p>
                    {totalPages > 1 && (
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="shadow-none rounded-md h-11 sm:h-9"
                                disabled={currentPage <= 1}
                                onClick={() => setPage(p => Math.max(1, Math.min(p, totalPages) - 1))}
                            >
                                {tCommon("previous")}
                            </Button>
                            <span className="text-xs font-mono tnum text-muted-foreground">{currentPage}/{totalPages}</span>
                            <Button
                                variant="outline"
                                size="sm"
                                className="shadow-none rounded-md h-11 sm:h-9"
                                disabled={currentPage >= totalPages}
                                onClick={() => setPage(p => Math.min(totalPages, Math.min(p, totalPages) + 1))}
                            >
                                {tCommon("next")}
                            </Button>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
