"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "@/components/dashboard/session-provider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
    Tag,
    Loader2,
    Plus,
    Pencil,
    Trash2,
    ChevronDown,
    ChevronUp,
    X,
    Search,
    MessageSquare,
    UserCheck,
} from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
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
import { ListEmpty, ListPagination, SearchFilter } from "@/components/dashboard/search-filter";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

export const WAP_COLORS = [
    "#FF0000", "#FF7F00", "#FFFF00", "#00FF00", "#0000FF",
    "#4B0082", "#9400D3", "#FF1493", "#00CED1", "#32CD32",
    "#FFD700", "#FF69B4", "#8B4513", "#2F4F4F", "#696969",
    "#708090", "#778899", "#B0C4DE", "#ADD8E6", "#F0E68C"
];

interface LabelData {
    id: string;
    sessionId: string;
    name: string;
    color: number;
    colorHex: string;
    _count: {
        chatLabels: number;
    };
}

interface ChatLabelEntry {
    id: string;
    chatJid: string;
    labelId: string;
    contactName?: string;
}

interface Contact {
    id: string;
    jid: string;
    name?: string;
    notify?: string;
}

export default function LabelsPage() {
    const t = useTranslations("labels");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();
    const [labels, setLabels] = useState<LabelData[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);

    // List controls
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState("createdAt:desc");
    const [page, setPage] = useState(1);
    const [meta, setMeta] = useState({ total: 0, totalPages: 1 });

    // Form states
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [isEditOpen, setIsEditOpen] = useState(false);

    const [currentName, setCurrentName] = useState("");
    const [currentColor, setCurrentColor] = useState(0);
    const [currentLabelId, setCurrentLabelId] = useState<string | null>(null);
    const [submitting, setSubmitting] = useState(false);

    // Expanded label detail
    const [expandedLabelId, setExpandedLabelId] = useState<string | null>(null);
    const [chatLabels, setChatLabels] = useState<ChatLabelEntry[]>([]);
    const [chatLabelsLoading, setChatLabelsLoading] = useState(false);
    const [chatLabelsMeta, setChatLabelsMeta] = useState({ page: 1, total: 0, hasMore: false });

    // Assign chat dialog
    const [isAssignOpen, setIsAssignOpen] = useState(false);
    const [assignLabelId, setAssignLabelId] = useState<string | null>(null);
    const [contactSearch, setContactSearch] = useState("");
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [contactsLoading, setContactsLoading] = useState(false);
    const requestRef = useRef(0);
    const chatRequestRef = useRef(0);

    const sortOptions = useMemo(
        () => [
            { value: "createdAt:desc", label: tCommon("sortNewest") },
            { value: "name:asc", label: tCommon("sortNameAsc") },
            { value: "name:desc", label: tCommon("sortNameDesc") },
            { value: "chats:desc", label: t("sortChatsDesc") },
        ],
        [t, tCommon]
    );

    const fetchLabels = useCallback(async () => {
        if (!sessionId) return;
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(false);
        try {
            const [sortField, sortOrder] = sort.split(":");
            const params = new URLSearchParams({
                page: String(page),
                limit: "25",
                q: search,
                sort: sortField,
                order: sortOrder || "desc",
            });
            const res = await fetch(`/api/labels/${sessionId}?${params.toString()}`);
            const data = await res.json();
            if (!res.ok) throw new Error(data?.message || "Failed to load labels");
            if (requestId !== requestRef.current) return;
            setLabels(data.data?.labels || []);
            setMeta({
                total: data.meta?.total ?? 0,
                totalPages: data.meta?.totalPages ?? 1,
            });
        } catch (err) {
            if (requestId !== requestRef.current) return;
            console.error(err);
            setLabels([]);
            setMeta({ total: 0, totalPages: 1 });
            setError(true);
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [sessionId, page, search, sort]);

    useEffect(() => {
        if (sessionId) {
            fetchLabels();
        } else {
            setLabels([]);
        }
    }, [fetchLabels, sessionId]);

    useEffect(() => {
        setPage(1);
    }, [sessionId]);

    const reloadLabelListAfterMutation = () => {
        if (search.trim() !== "" || page !== 1) {
            setSearch("");
            setPage(1);
        } else {
            fetchLabels();
        }
    };

    const handleCreate = async () => {
        if (!sessionId) return;
        if (!currentName.trim()) {
            toast.error(t("nameRequired"));
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch(`/api/labels/${sessionId}`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: currentName.trim(), color: currentColor })
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(tCommon("saved"));
                setIsCreateOpen(false);
                resetForm();
                reloadLabelListAfterMutation();
            } else {
                toast.error(data.message || data.error || "Failed to create label");
            }
        } catch (err) {
            console.error(err);
            toast.error("Error creating label");
        } finally {
            setSubmitting(false);
        }
    };

    const handleEdit = async () => {
        if (!sessionId || !currentLabelId) return;
        if (!currentName.trim()) {
            toast.error(t("nameRequired"));
            return;
        }

        setSubmitting(true);
        try {
            const res = await fetch(`/api/labels/${sessionId}/${currentLabelId}`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name: currentName.trim(), color: currentColor })
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(tCommon("saved"));
                setIsEditOpen(false);
                resetForm();
                fetchLabels();
            } else {
                toast.error(data.message || data.error || "Failed to update label");
            }
        } catch (err) {
            console.error(err);
            toast.error("Error updating label");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (labelId: string) => {
        if (!sessionId) return;
        try {
            const res = await fetch(`/api/labels/${sessionId}/${labelId}`, {
                method: "DELETE"
            });
            const data = await res.json();

            if (res.ok) {
                toast.success(tCommon("deleted"));
                if (expandedLabelId === labelId) {
                    setExpandedLabelId(null);
                }
                if (labels.length === 1 && page > 1) {
                    setPage(page - 1);
                } else {
                    fetchLabels();
                }
            } else {
                toast.error(data.message || "Failed to delete label");
            }
        } catch (err) {
            console.error(err);
            toast.error("Error deleting label");
        }
    };

    const resetForm = () => {
        setCurrentName("");
        setCurrentColor(0);
        setCurrentLabelId(null);
    };

    const openEditModal = (label: LabelData) => {
        setCurrentLabelId(label.id);
        setCurrentName(label.name);
        setCurrentColor(label.color);
        setIsEditOpen(true);
    };

    // --- Chat Label Management ---
    const fetchChatLabels = useCallback(async (labelId: string, pageToFetch = 1, append = false) => {
        if (!sessionId) return;
        const requestId = ++chatRequestRef.current;
        setChatLabelsLoading(true);
        try {
            const res = await fetch(
                `/api/labels/${sessionId}/chats?labelId=${labelId}&page=${pageToFetch}&limit=20`
            );
            const data = await res.json();
            if (requestId !== chatRequestRef.current) return;
            if (res.ok) {
                const items = (data.data || []) as ChatLabelEntry[];
                setChatLabels((prev) => (append ? [...prev, ...items] : items));
                setChatLabelsMeta({
                    page: pageToFetch,
                    total: data.meta?.total ?? items.length,
                    hasMore: Boolean(data.meta?.hasMore),
                });
            } else if (!append) {
                setChatLabels([]);
                setChatLabelsMeta({ page: 1, total: 0, hasMore: false });
            }
        } catch (err) {
            if (requestId !== chatRequestRef.current) return;
            console.error(err);
            if (!append) {
                setChatLabels([]);
                setChatLabelsMeta({ page: 1, total: 0, hasMore: false });
            }
        } finally {
            if (requestId === chatRequestRef.current) setChatLabelsLoading(false);
        }
    }, [sessionId]);

    const toggleLabelExpand = async (labelId: string) => {
        if (expandedLabelId === labelId) {
            setExpandedLabelId(null);
            return;
        }
        setExpandedLabelId(labelId);
        setChatLabels([]);
        setChatLabelsMeta({ page: 1, total: 0, hasMore: false });
        await fetchChatLabels(labelId, 1, false);
    };

    const loadMoreChats = async () => {
        if (!expandedLabelId || chatLabelsLoading) return;
        await fetchChatLabels(expandedLabelId, chatLabelsMeta.page + 1, true);
    };

    const searchContacts = useCallback(async (query: string) => {
        if (!sessionId || !query.trim()) {
            setContacts([]);
            return;
        }
        setContactsLoading(true);
        try {
            const res = await fetch(`/api/contacts/${sessionId}?q=${encodeURIComponent(query)}&limit=20`);
            const data = await res.json();
            if (res.ok) {
                setContacts(data.data || []);
            }
        } catch (err) {
            console.error(err);
        } finally {
            setContactsLoading(false);
        }
    }, [sessionId]);

    useEffect(() => {
        const timer = setTimeout(() => {
            searchContacts(contactSearch);
        }, 250);
        return () => clearTimeout(timer);
    }, [contactSearch, searchContacts]);

    const assignChatToLabel = async (jid: string) => {
        if (!sessionId || !assignLabelId) return;
        try {
            const res = await fetch(`/api/labels/${sessionId}/chat/${encodeURIComponent(jid)}/labels`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ labelIds: [assignLabelId], action: "add" })
            });

            if (res.ok) {
                toast.success(t("assigned"));
                fetchLabels();
                if (expandedLabelId === assignLabelId) {
                    fetchChatLabels(assignLabelId, 1, false);
                }
            } else {
                const data = await res.json();
                toast.error(data.message || "Failed to assign label");
            }
        } catch (err) {
            toast.error("Error assigning label");
        }
    };

    const removeChatFromLabel = async (labelId: string, jid: string) => {
        if (!sessionId) return;
        try {
            const res = await fetch(`/api/labels/${sessionId}/chat/${encodeURIComponent(jid)}/labels`, {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ labelIds: [labelId], action: "remove" })
            });

            if (res.ok) {
                toast.success(tCommon("saved"));
                fetchLabels();
                if (expandedLabelId === labelId) {
                    fetchChatLabels(labelId, 1, false);
                }
            } else {
                toast.error("Failed to remove label");
            }
        } catch (err) {
            toast.error("Error removing label");
        }
    };

    const openAssignDialog = (labelId: string) => {
        setAssignLabelId(labelId);
        setContactSearch("");
        setContacts([]);
        setIsAssignOpen(true);
    };

    // --- Color Picker Component ---
    const ColorPicker = () => (
        <div className="space-y-2">
            <Label>{t("colorLabel")}</Label>
            <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
                {WAP_COLORS.map((hex, index) => (
                    <button
                        key={index}
                        type="button"
                        aria-label={`${t("colorLabel")} ${index + 1}`}
                        aria-pressed={currentColor === index}
                        title={hex}
                        onClick={() => setCurrentColor(index)}
                        className={cn(
                            "h-11 w-full rounded-sm border transition-colors sm:h-8",
                            currentColor === index
                                ? "border-transparent ring-2 ring-foreground ring-offset-2 ring-offset-background"
                                : "border-border hover:opacity-80"
                        )}
                        style={{ backgroundColor: hex }}
                    />
                ))}
            </div>
        </div>
    );

    const isFiltered = search.trim() !== "";

    return (
        <SessionGuard>
            <div className="max-w-5xl space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">{t("subtitle")}</p>
                    </div>

                    <Dialog open={isCreateOpen} onOpenChange={(open) => {
                        setIsCreateOpen(open);
                        if (!open) resetForm();
                    }}>
                        <DialogTrigger asChild>
                            <Button className="h-11 sm:h-9">
                                <Plus className="h-4 w-4" aria-hidden />
                                {t("createLabel")}
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>{t("dialogCreateTitle")}</DialogTitle>
                                <DialogDescription>{t("dialogCreateDescription")}</DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                <div className="space-y-2">
                                    <Label htmlFor="label-name">{t("nameLabel")}</Label>
                                    <Input
                                        id="label-name"
                                        value={currentName}
                                        onChange={(e) => setCurrentName(e.target.value)}
                                        placeholder={t("namePlaceholder")}
                                        className="h-11 sm:h-9"
                                    />
                                </div>
                                <ColorPicker />
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setIsCreateOpen(false)} className="h-11 sm:h-9">
                                    {tCommon("cancel")}
                                </Button>
                                <Button onClick={handleCreate} disabled={submitting || !currentName.trim()} className="h-11 sm:h-9">
                                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                                    {t("createLabel")}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                </div>

                <SearchFilter
                    value={search}
                    onSearch={(value) => {
                        setSearch(value);
                        setPage(1);
                    }}
                    placeholder={t("searchPlaceholder")}
                    sortOptions={sortOptions}
                    sortValue={sort}
                    onSortChange={(value) => {
                        setSort(value);
                        setPage(1);
                    }}
                    onReset={() => {
                        setSearch("");
                        setSort("createdAt:desc");
                        setPage(1);
                    }}
                    showReset={isFiltered || sort !== "createdAt:desc"}
                />

                {loading ? (
                    <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {tCommon("loading")}
                    </div>
                ) : error ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
                        <p className="text-sm text-muted-foreground">{tCommon("loadFailed")}</p>
                        <Button variant="outline" size="sm" onClick={fetchLabels}>
                            {tCommon("retry")}
                        </Button>
                    </div>
                ) : labels.length === 0 ? (
                    isFiltered ? (
                        <ListEmpty icon={<Tag className="h-8 w-8" />} title={tCommon("noResults")} />
                    ) : (
                        <ListEmpty
                            icon={<Tag className="h-8 w-8" />}
                            title={t("empty")}
                            description={t("emptyDescription")}
                            action={
                                <Button variant="outline" onClick={() => setIsCreateOpen(true)}>
                                    {t("createFirst")}
                                </Button>
                            }
                        />
                    )
                ) : (
                    <>
                        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                            {labels.map((label) => (
                                <div key={label.id} className="px-4 py-3">
                                    <div className="flex items-start gap-2 sm:items-center">
                                        <button
                                            type="button"
                                            className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left sm:min-h-0"
                                            onClick={() => toggleLabelExpand(label.id)}
                                            aria-expanded={expandedLabelId === label.id}
                                        >
                                            <span
                                                className="h-2.5 w-2.5 shrink-0 rounded-sm"
                                                style={{ backgroundColor: label.colorHex }}
                                                aria-hidden
                                            />
                                            <span className="truncate text-sm font-medium">{label.name}</span>
                                            <span
                                                className="shrink-0 rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground tnum"
                                                title={t("chatsCount", { count: label._count.chatLabels })}
                                            >
                                                {label._count.chatLabels}
                                            </span>
                                            {expandedLabelId === label.id ? (
                                                <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                            ) : (
                                                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                                            )}
                                        </button>

                                        <div className="flex shrink-0 items-center gap-0.5">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-11 min-w-11 px-2 sm:h-8 sm:min-w-0"
                                                aria-label={t("assign")}
                                                onClick={() => openAssignDialog(label.id)}
                                            >
                                                <UserCheck className="h-4 w-4" aria-hidden />
                                                <span className="hidden sm:inline">{t("assign")}</span>
                                            </Button>
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-11 w-11 sm:h-8 sm:w-8"
                                                aria-label={t("editLabel")}
                                                onClick={() => openEditModal(label)}
                                            >
                                                <Pencil className="h-3.5 w-3.5" aria-hidden />
                                            </Button>
                                            <AlertDialog>
                                                <AlertDialogTrigger asChild>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-11 w-11 text-muted-foreground hover:text-destructive sm:h-8 sm:w-8"
                                                        aria-label={tCommon("delete")}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                                    </Button>
                                                </AlertDialogTrigger>
                                                <AlertDialogContent>
                                                    <AlertDialogHeader>
                                                        <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
                                                        <AlertDialogDescription>
                                                            {t("deleteConfirmDescriptionWithName", { name: label.name })}
                                                        </AlertDialogDescription>
                                                    </AlertDialogHeader>
                                                    <AlertDialogFooter>
                                                        <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                                                        <AlertDialogAction
                                                            onClick={() => handleDelete(label.id)}
                                                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                                        >
                                                            {tCommon("delete")}
                                                        </AlertDialogAction>
                                                    </AlertDialogFooter>
                                                </AlertDialogContent>
                                            </AlertDialog>
                                        </div>
                                    </div>

                                    {expandedLabelId === label.id && (
                                        <div className="mt-3 border-t border-border pt-3">
                                            {chatLabelsLoading && chatLabels.length === 0 ? (
                                                <div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
                                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                                    {tCommon("loading")}
                                                </div>
                                            ) : chatLabels.length === 0 ? (
                                                <div className="py-3 text-center">
                                                    <MessageSquare className="mx-auto mb-2 h-6 w-6 text-muted-foreground/50" aria-hidden />
                                                    <p className="text-sm text-muted-foreground">{t("noChatsAssigned")}</p>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="mt-3 h-11 sm:h-9"
                                                        onClick={() => openAssignDialog(label.id)}
                                                    >
                                                        <UserCheck className="h-4 w-4" aria-hidden />
                                                        {t("assignChat")}
                                                    </Button>
                                                </div>
                                            ) : (
                                                <>
                                                    <div className="divide-y divide-border">
                                                        {chatLabels.map((cl) => (
                                                            <div
                                                                key={cl.id}
                                                                className="flex items-center justify-between gap-2 py-2"
                                                            >
                                                                <div className="flex min-w-0 items-center gap-2">
                                                                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-muted-foreground">
                                                                        {(cl.contactName || cl.chatJid).charAt(0).toUpperCase()}
                                                                    </span>
                                                                    <div className="min-w-0">
                                                                        <p className="truncate text-sm font-medium">{cl.contactName || cl.chatJid}</p>
                                                                        {cl.contactName ? (
                                                                            <p className="truncate font-mono text-[11px] text-muted-foreground">{cl.chatJid}</p>
                                                                        ) : null}
                                                                    </div>
                                                                </div>
                                                                <Button
                                                                    variant="ghost"
                                                                    size="icon"
                                                                    className="h-11 w-11 shrink-0 text-muted-foreground hover:text-destructive sm:h-8 sm:w-8"
                                                                    onClick={() => removeChatFromLabel(label.id, cl.chatJid)}
                                                                    aria-label={t("remove")}
                                                                >
                                                                    <X className="h-3.5 w-3.5" aria-hidden />
                                                                </Button>
                                                            </div>
                                                        ))}
                                                    </div>
                                                    {chatLabelsMeta.hasMore ? (
                                                        <div className="flex justify-center pt-2">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                className="h-11 sm:h-9"
                                                                onClick={loadMoreChats}
                                                                disabled={chatLabelsLoading}
                                                            >
                                                                {chatLabelsLoading ? (
                                                                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                                                                ) : null}
                                                                {tCommon("loadMore")}
                                                            </Button>
                                                        </div>
                                                    ) : null}
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                        <ListPagination
                            page={page}
                            totalPages={meta.totalPages}
                            total={meta.total}
                            onPageChange={setPage}
                        />
                    </>
                )}

                {/* Edit Label Modal */}
                <Dialog open={isEditOpen} onOpenChange={(open) => {
                    setIsEditOpen(open);
                    if (!open) resetForm();
                }}>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>{t("editLabel")}</DialogTitle>
                            <DialogDescription>{t("dialogCreateDescription")}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="space-y-2">
                                <Label htmlFor="label-edit-name">{t("nameLabel")}</Label>
                                <Input
                                    id="label-edit-name"
                                    value={currentName}
                                    onChange={(e) => setCurrentName(e.target.value)}
                                    placeholder={t("namePlaceholder")}
                                    className="h-11 sm:h-9"
                                />
                            </div>
                            <ColorPicker />
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setIsEditOpen(false)} className="h-11 sm:h-9">
                                {tCommon("cancel")}
                            </Button>
                            <Button onClick={handleEdit} disabled={submitting || !currentName.trim()} className="h-11 sm:h-9">
                                {submitting ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                                {tCommon("save")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {/* Assign Chat to Label Modal */}
                <Dialog open={isAssignOpen} onOpenChange={(open) => {
                    setIsAssignOpen(open);
                    if (!open) {
                        setAssignLabelId(null);
                        setContactSearch("");
                        setContacts([]);
                    }
                }}>
                    <DialogContent className="max-w-md">
                        <DialogHeader>
                            <DialogTitle>{t("assignDialogTitle")}</DialogTitle>
                            <DialogDescription>{t("assignDialogDescription")}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4">
                            <div className="relative">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                                <Input
                                    placeholder={t("searchContactsPlaceholder")}
                                    className="h-11 pl-9 sm:h-9"
                                    value={contactSearch}
                                    onChange={(e) => setContactSearch(e.target.value)}
                                    aria-label={t("searchContactsPlaceholder")}
                                    autoFocus
                                />
                            </div>

                            <div className="styled-scrollbar max-h-[300px] space-y-1 overflow-y-auto">
                                {contactsLoading ? (
                                    <div className="flex items-center justify-center py-6">
                                        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden />
                                    </div>
                                ) : contacts.length > 0 ? (
                                    contacts.map((c) => (
                                        <button
                                            key={c.id}
                                            type="button"
                                            className="flex min-h-11 w-full items-center gap-3 rounded-md px-2 py-2 text-left transition-colors hover:bg-muted"
                                            onClick={() => assignChatToLabel(c.jid)}
                                        >
                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                                                {(c.name || c.notify || c.jid).charAt(0).toUpperCase()}
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-sm font-medium">
                                                    {c.name || c.notify || tCommon("unknown")}
                                                </span>
                                                <span className="block truncate font-mono text-[11px] text-muted-foreground">
                                                    {c.jid}
                                                </span>
                                            </span>
                                            <span className="shrink-0 text-xs text-muted-foreground">{t("assign")}</span>
                                        </button>
                                    ))
                                ) : contactSearch.trim() ? (
                                    <div className="space-y-3 py-6 text-center">
                                        <p className="text-sm text-muted-foreground">{tCommon("noResults")}</p>
                                        {contactSearch.includes("@") && (
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                className="h-11 sm:h-9"
                                                onClick={() => assignChatToLabel(contactSearch.trim())}
                                            >
                                                {t("assign")} &quot;{contactSearch.trim()}&quot;
                                            </Button>
                                        )}
                                    </div>
                                ) : (
                                    <p className="py-6 text-center text-sm text-muted-foreground">
                                        {t("searchContactsPlaceholder")}
                                    </p>
                                )}
                            </div>
                        </div>
                    </DialogContent>
                </Dialog>
            </div>
        </SessionGuard>
    );
}
