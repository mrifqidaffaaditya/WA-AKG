"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "@/components/dashboard/session-provider";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2, Plus, Trash2, Image as ImageIcon, Pencil, Link2, Search } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { getAutoReplies, createAutoReply, deleteAutoReply, updateAutoReply } from "./actions";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

interface AutoReply {
    id: string;
    keyword: string;
    matchType: string;
    response: string;
    isMedia: boolean;
    mediaUrl: string | null;
    mediaType: string | null;
    triggerType: string;
    createdAt: Date;
}

type SortKey = "newest" | "oldest" | "keyword";

interface ListState {
    q: string;
    matchType: string;
    triggerType: string;
    sort: SortKey;
    page: number;
}

const PAGE_SIZE = 25;

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                "h-11 shrink-0 rounded-sm border px-2.5 text-xs transition-colors sm:h-8",
                active
                    ? "border-primary/60 bg-primary/10 text-foreground"
                    : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
        >
            {children}
        </button>
    );
}

// Textarea with a formatting toolbar: wraps the selection (or inserts markers) for WhatsApp styles
// and inserts the {{url:...}} dynamic-content token.
function ResponseEditor({ value, onChange }: { value: string; onChange: (v: string) => void }) {
    const t = useTranslations("autoreply");
    const ref = useRef<HTMLTextAreaElement>(null);

    // Replace the selection with before + selected + after, then restore selection on `selected` (or the placeholder)
    const apply = (before: string, after: string, placeholder = "") => {
        const el = ref.current;
        if (!el) return;
        const start = el.selectionStart ?? value.length;
        const end = el.selectionEnd ?? value.length;
        const selected = value.slice(start, end) || placeholder;
        onChange(value.slice(0, start) + before + selected + after + value.slice(end));
        requestAnimationFrame(() => {
            el.focus();
            el.setSelectionRange(start + before.length, start + before.length + selected.length);
        });
    };

    const tools: { label: React.ReactNode; title: string; run: () => void; className?: string }[] = [
        { label: "B", title: t("toolBold"), run: () => apply("*", "*"), className: "font-bold" },
        { label: "I", title: t("toolItalic"), run: () => apply("_", "_"), className: "italic" },
        { label: "S", title: t("toolStrike"), run: () => apply("~", "~"), className: "line-through" },
        { label: "</>", title: t("toolMono"), run: () => apply("```", "```"), className: "font-mono text-xs" },
        { label: <><Link2 className="mr-1 h-3.5 w-3.5" />{t("toolDynamicLink")}</>, title: t("toolDynamicLinkHint"), run: () => apply("{{url:", "}}", "https://") },
    ];

    return (
        <div className="space-y-2">
            <div className="flex flex-wrap gap-1">
                {tools.map((tool, i) => (
                    <Button key={i} type="button" variant="outline" size="sm" className={`h-8 px-2.5 ${tool.className ?? ""}`} title={tool.title} aria-label={tool.title} onMouseDown={e => e.preventDefault()} onClick={tool.run}>
                        {tool.label}
                    </Button>
                ))}
            </div>
            <Textarea
                ref={ref}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                placeholder={t("responsePlaceholder")}
                className="min-h-[120px]"
            />
            <p className="text-xs text-muted-foreground">{t("formattingTip")}</p>
        </div>
    );
}

export default function AutoReplyPage() {
    const t = useTranslations("autoreply");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();
    const [rules, setRules] = useState<AutoReply[]>([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);

    // Search / filter state. The input is debounced, the list query is server-side.
    const [searchInput, setSearchInput] = useState("");
    const [list, setList] = useState<ListState>({ q: "", matchType: "ALL", triggerType: "ALL", sort: "newest", page: 1 });

    // Form states
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [submitting, setSubmitting] = useState(false);

    const [keyword, setKeyword] = useState("");
    const [response, setResponse] = useState("");
    const [matchType, setMatchType] = useState("EXACT");
    const [triggerType, setTriggerType] = useState("ALL");
    const [mediaUrl, setMediaUrl] = useState("");
    const [mediaType, setMediaType] = useState("image");

    // Edit states
    const [isEditOpen, setIsEditOpen] = useState(false);
    const [editId, setEditId] = useState<string | null>(null);
    const [editKeyword, setEditKeyword] = useState("");
    const [editResponse, setEditResponse] = useState("");
    const [editMatchType, setEditMatchType] = useState("EXACT");
    const [editTriggerType, setEditTriggerType] = useState("ALL");
    const [editMediaUrl, setEditMediaUrl] = useState("");
    const [editMediaType, setEditMediaType] = useState("image");

    const fetchRules = async (state: ListState) => {
        if (!sessionId) return;
        setLoading(true);
        try {
            // Using direct Server Action instead of API route
            const result = await getAutoReplies(sessionId, {
                q: state.q,
                matchType: state.matchType,
                triggerType: state.triggerType,
                sort: state.sort,
                page: state.page,
                pageSize: PAGE_SIZE
            });
            setRules(result.data as unknown as AutoReply[]);
            setTotal(result.total);
        } catch (error: any) {
            console.error(error);
            toast.error(error.message || "Error fetching auto-replies");
        } finally {
            setLoading(false);
        }
    };

    // Debounce typed queries so each keystroke does not hit the database.
    useEffect(() => {
        const timer = setTimeout(() => {
            setList(prev => (prev.q === searchInput ? prev : { ...prev, q: searchInput, page: 1 }));
        }, 250);
        return () => clearTimeout(timer);
    }, [searchInput]);

    useEffect(() => {
        if (sessionId) {
            fetchRules(list);
        } else {
            setRules([]);
            setTotal(0);
            setLoading(false);
        }
    }, [sessionId, list]);

    const refresh = () => fetchRules(list);

    const handleCreate = async () => {
        if (!sessionId) return;
        if (!keyword.trim() || (!response.trim() && !mediaUrl.trim())) {
            toast.error(t("requiredFields"));
            return;
        }

        setSubmitting(true);
        try {
            // Using direct Server Action instead of API route
            await createAutoReply(sessionId, {
                keyword: keyword.trim(),
                response: response.trim(),
                matchType,
                triggerType,
                isMedia: !!mediaUrl.trim(),
                mediaUrl: mediaUrl.trim() || null,
                mediaType: mediaType || null
            });

            toast.success(tCommon("saved"));
            setIsCreateOpen(false);
            refresh();
            resetForm();
        } catch (error: any) {
            console.error(error);
            toast.error(error.message || "Error creating auto-reply");
        } finally {
            setSubmitting(false);
        }
    };

    const handleDelete = async (ruleId: string) => {
        if (!sessionId) return;
        try {
            // Using direct Server Action
            await deleteAutoReply(sessionId, ruleId);
            toast.success(tCommon("deleted"));
            if (rules.length === 1 && list.page > 1) {
                setList(prev => ({ ...prev, page: prev.page - 1 }));
            } else {
                refresh();
            }
        } catch (error: any) {
            console.error(error);
            toast.error(error.message || "Error deleting auto-reply");
        }
    };

    const resetForm = () => {
        setKeyword("");
        setResponse("");
        setMatchType("EXACT");
        setTriggerType("ALL");
        setMediaUrl("");
        setMediaType("image");
    };

    const handleEdit = (rule: AutoReply) => {
        setEditId(rule.id);
        setEditKeyword(rule.keyword);
        setEditResponse(rule.response || "");
        setEditMatchType(rule.matchType);
        setEditTriggerType(rule.triggerType);
        setEditMediaUrl(rule.mediaUrl || "");
        setEditMediaType(rule.mediaType || "image");
        setIsEditOpen(true);
    };

    const handleUpdate = async () => {
        if (!sessionId || !editId) return;
        if (!editKeyword.trim() || (!editResponse.trim() && !editMediaUrl.trim())) {
            toast.error(t("requiredFields"));
            return;
        }

        setSubmitting(true);
        try {
            await updateAutoReply(sessionId, editId, {
                keyword: editKeyword.trim(),
                response: editResponse.trim(),
                matchType: editMatchType,
                triggerType: editTriggerType,
                isMedia: !!editMediaUrl.trim(),
                mediaUrl: editMediaUrl.trim() || null,
                mediaType: editMediaType || null
            });

            toast.success(t("updatedSuccess"));
            setIsEditOpen(false);
            refresh();
        } catch (error: any) {
            console.error(error);
            toast.error(error.message || "Error updating auto-reply");
        } finally {
            setSubmitting(false);
        }
    };

    const matchFilters: { value: string; label: string }[] = [
        { value: "ALL", label: t("filterAll") },
        { value: "EXACT", label: t("matchExact") },
        { value: "CONTAINS", label: t("matchContains") },
        { value: "STARTS_WITH", label: t("matchStartsWith") },
        { value: "REGEX", label: t("matchRegex") },
    ];

    const triggerFilters: { value: string; label: string }[] = [
        { value: "ALL", label: t("filterAll") },
        { value: "PRIVATE", label: t("triggerPersonal") },
        { value: "GROUP", label: t("triggerGroups") },
    ];

    const isFiltered = list.q !== "" || list.matchType !== "ALL" || list.triggerType !== "ALL";
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const rangeStart = total === 0 ? 0 : (list.page - 1) * PAGE_SIZE + 1;
    const rangeEnd = Math.min(list.page * PAGE_SIZE, total);
    const showPagination = total > PAGE_SIZE;

    const resetFilters = () => {
        setSearchInput("");
        setList({ q: "", matchType: "ALL", triggerType: "ALL", sort: "newest", page: 1 });
    };

    return (
        <SessionGuard>
            <div className="mx-auto max-w-6xl space-y-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                        <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>
                    </div>

                    <Dialog open={isCreateOpen} onOpenChange={(open) => {
                        setIsCreateOpen(open);
                        if (!open) resetForm();
                    }}>
                        <DialogTrigger asChild>
                            <Button className="h-11 w-full sm:h-9 sm:w-auto">
                                <Plus className="h-4 w-4" />
                                {t("addRule")}
                            </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[500px]">
                            <DialogHeader>
                                <DialogTitle>{t("dialogCreateTitle")}</DialogTitle>
                                <DialogDescription>{t("dialogCreateDescription")}</DialogDescription>
                            </DialogHeader>
                            <div className="space-y-4 py-4">
                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="space-y-2">
                                        <Label htmlFor="create-keyword">{t("keyword")}</Label>
                                        <Input
                                            id="create-keyword"
                                            value={keyword}
                                            onChange={(e) => setKeyword(e.target.value)}
                                            placeholder={t("keywordPlaceholder")}
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="create-match">{t("matchType")}</Label>
                                        <Select value={matchType} onValueChange={setMatchType}>
                                            <SelectTrigger id="create-match" className="w-full">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="EXACT">{t("matchExact")}</SelectItem>
                                                <SelectItem value="CONTAINS">{t("matchContains")}</SelectItem>
                                                <SelectItem value="STARTS_WITH">{t("matchStartsWith")}</SelectItem>
                                                <SelectItem value="REGEX">{t("matchRegex")}</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label htmlFor="create-trigger">{t("triggerType")}</Label>
                                    <Select value={triggerType} onValueChange={setTriggerType}>
                                        <SelectTrigger id="create-trigger" className="w-full">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ALL">{t("triggerAll")}</SelectItem>
                                            <SelectItem value="PRIVATE">{t("triggerPersonal")}</SelectItem>
                                            <SelectItem value="GROUP">{t("triggerGroups")}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>

                                <div className="space-y-2">
                                    <Label>{t("response")}</Label>
                                    <ResponseEditor value={response} onChange={setResponse} />
                                </div>

                                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                    <div className="space-y-2">
                                        <Label htmlFor="create-media-url">{t("mediaUrl")}</Label>
                                        <Input
                                            id="create-media-url"
                                            value={mediaUrl}
                                            onChange={(e) => setMediaUrl(e.target.value)}
                                            placeholder="https://example.com/image.jpg"
                                        />
                                    </div>
                                    <div className="space-y-2">
                                        <Label htmlFor="create-media-type">{t("mediaType")}</Label>
                                        <Select value={mediaType} onValueChange={setMediaType}>
                                            <SelectTrigger id="create-media-type" className="w-full">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="image">{t("mediaImage")}</SelectItem>
                                                <SelectItem value="video">{t("mediaVideo")}</SelectItem>
                                                <SelectItem value="document">{t("mediaDocument")}</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                            </div>
                            <DialogFooter>
                                <Button variant="outline" onClick={() => setIsCreateOpen(false)}>{tCommon("cancel")}</Button>
                                <Button onClick={handleCreate} disabled={submitting || !keyword.trim() || (!response.trim() && !mediaUrl.trim())}>
                                    {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : tCommon("save")}
                                </Button>
                            </DialogFooter>
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="space-y-3 border-y border-border py-3">
                    <div className="flex flex-col gap-2 sm:flex-row">
                        <div className="relative flex-1">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                            <Input
                                value={searchInput}
                                onChange={(e) => setSearchInput(e.target.value)}
                                placeholder={t("searchPlaceholder")}
                                aria-label={t("searchPlaceholder")}
                                className="h-11 pl-9 sm:h-9"
                            />
                        </div>
                        <div className="flex items-center gap-2">
                            <Label htmlFor="autoreply-sort" className="shrink-0 text-xs text-muted-foreground">
                                {tCommon("sortBy")}
                            </Label>
                            <Select value={list.sort} onValueChange={(v) => setList(prev => ({ ...prev, sort: v as SortKey, page: 1 }))}>
                                <SelectTrigger id="autoreply-sort" className="h-11 w-full sm:h-9 sm:w-[170px]">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="newest">{t("sortNewest")}</SelectItem>
                                    <SelectItem value="oldest">{t("sortOldest")}</SelectItem>
                                    <SelectItem value="keyword">{t("sortKeyword")}</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 text-xs text-muted-foreground sm:w-auto">{t("filterMatch")}</span>
                            <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 no-scrollbar sm:flex-wrap sm:overflow-visible">
                                {matchFilters.map(f => (
                                    <FilterChip
                                        key={f.value}
                                        active={list.matchType === f.value}
                                        onClick={() => setList(prev => ({ ...prev, matchType: f.value, page: 1 }))}
                                    >
                                        {f.label}
                                    </FilterChip>
                                ))}
                            </div>
                        </div>

                        <div className="flex items-center gap-2">
                            <span className="w-16 shrink-0 text-xs text-muted-foreground sm:w-auto">{t("filterTrigger")}</span>
                            <div className="-mx-1 flex flex-1 gap-1.5 overflow-x-auto px-1 no-scrollbar sm:flex-wrap sm:overflow-visible">
                                {triggerFilters.map(f => (
                                    <FilterChip
                                        key={f.value}
                                        active={list.triggerType === f.value}
                                        onClick={() => setList(prev => ({ ...prev, triggerType: f.value, page: 1 }))}
                                    >
                                        {f.label}
                                    </FilterChip>
                                ))}
                            </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <p className="text-xs text-muted-foreground tnum">
                                {loading ? tCommon("loading") : t("resultCount", { total })}
                            </p>
                            {isFiltered && (
                                <Button variant="ghost" size="sm" className="h-11 px-2 text-xs sm:h-8" onClick={resetFilters}>
                                    {t("resetFilters")}
                                </Button>
                            )}
                        </div>
                    </div>
                </div>

                {loading && rules.length === 0 ? (
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
                        {[0, 1, 2].map(i => <div key={i} className="h-40 rounded-lg border border-border bg-muted/40" />)}
                    </div>
                ) : rules.length === 0 ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border px-4 py-12 text-center">
                        <span className="led led-idle" aria-hidden="true" />
                        <h2 className="text-base font-medium">{isFiltered ? t("noResults") : t("empty")}</h2>
                        <p className="max-w-sm text-sm text-muted-foreground">
                            {isFiltered ? t("noResultsDesc") : t("emptyDescription")}
                        </p>
                        {isFiltered ? (
                            <Button variant="outline" onClick={resetFilters}>{t("resetFilters")}</Button>
                        ) : (
                            <Button variant="outline" onClick={() => setIsCreateOpen(true)}>{t("createFirst")}</Button>
                        )}
                    </div>
                ) : (
                    <>
                        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                            {rules.map((rule) => (
                                <li key={rule.id} className="flex min-w-0 flex-col rounded-lg border border-border bg-card">
                                    <div className="flex items-start justify-between gap-2 border-b border-border px-3 py-2.5">
                                        <div className="min-w-0 space-y-1.5">
                                            <p className="break-all font-mono text-sm tnum">{rule.keyword}</p>
                                            <div className="flex flex-wrap items-center gap-1">
                                                <span className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                                    {rule.matchType}
                                                </span>
                                                <span className="rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                                    {rule.triggerType === "PRIVATE" ? t("triggerPersonal") : rule.triggerType === "GROUP" ? t("triggerGroups") : t("triggerAll")}
                                                </span>
                                                {rule.isMedia && (
                                                    <span className="flex items-center gap-1 rounded-sm border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                                        <ImageIcon className="h-3 w-3" aria-hidden="true" />
                                                        {rule.mediaType === "video" ? t("mediaVideo") : rule.mediaType === "document" ? t("mediaDocument") : t("mediaImage")}
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                        <div className="-mr-1 flex shrink-0 items-center gap-0.5">
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                aria-label={`${tCommon("edit")} ${rule.keyword}`}
                                                className="h-11 w-11 text-muted-foreground sm:h-8 sm:w-8"
                                                onClick={() => handleEdit(rule)}
                                            >
                                                <Pencil className="h-4 w-4" />
                                            </Button>
                                            <AlertDialog>
                                                <AlertDialogTrigger asChild>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        aria-label={`${tCommon("delete")} ${rule.keyword}`}
                                                        className="h-11 w-11 text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-8 sm:w-8"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </AlertDialogTrigger>
                                                <AlertDialogContent>
                                                    <AlertDialogHeader>
                                                        <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
                                                        <AlertDialogDescription>
                                                            {t("deleteConfirmDescriptionWithName", { keyword: rule.keyword })}
                                                        </AlertDialogDescription>
                                                    </AlertDialogHeader>
                                                    <AlertDialogFooter>
                                                        <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                                                        <AlertDialogAction onClick={() => handleDelete(rule.id)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                                                            {tCommon("delete")}
                                                        </AlertDialogAction>
                                                    </AlertDialogFooter>
                                                </AlertDialogContent>
                                            </AlertDialog>
                                        </div>
                                    </div>
                                    <div className="flex flex-1 flex-col gap-2 px-3 py-2.5">
                                        <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">
                                            {rule.response || t("mediaOnly")}
                                        </p>
                                        <p className="mt-auto text-[11px] text-muted-foreground tnum">
                                            {new Date(rule.createdAt).toLocaleDateString()}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ul>

                        {showPagination && (
                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                <p className="text-xs text-muted-foreground tnum">
                                    {t("pageRange", { from: rangeStart, to: rangeEnd, total })} · {t("pageOf", { page: list.page, pages: totalPages })}
                                </p>
                                <div className="flex items-center gap-2">
                                    <Button
                                        variant="outline"
                                        className="h-11 sm:h-9"
                                        disabled={list.page <= 1 || loading}
                                        onClick={() => setList(prev => ({ ...prev, page: prev.page - 1 }))}
                                    >
                                        {tCommon("previous")}
                                    </Button>
                                    <Button
                                        variant="outline"
                                        className="h-11 sm:h-9"
                                        disabled={list.page >= totalPages || loading}
                                        onClick={() => setList(prev => ({ ...prev, page: prev.page + 1 }))}
                                    >
                                        {tCommon("next")}
                                    </Button>
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* Edit Auto-Reply Dialog Modal */}
                <Dialog open={isEditOpen} onOpenChange={(open) => {
                    setIsEditOpen(open);
                    if (!open) setEditId(null);
                }}>
                    <DialogContent className="sm:max-w-[500px]">
                        <DialogHeader>
                            <DialogTitle>{t("dialogEditTitle")}</DialogTitle>
                            <DialogDescription>{t("dialogEditDescription")}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-4 py-4">
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="edit-keyword">{t("keyword")}</Label>
                                    <Input
                                        id="edit-keyword"
                                        value={editKeyword}
                                        onChange={(e) => setEditKeyword(e.target.value)}
                                        placeholder={t("keywordPlaceholder")}
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="edit-match">{t("matchType")}</Label>
                                    <Select value={editMatchType} onValueChange={setEditMatchType}>
                                        <SelectTrigger id="edit-match" className="w-full">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="EXACT">{t("matchExact")}</SelectItem>
                                            <SelectItem value="CONTAINS">{t("matchContains")}</SelectItem>
                                            <SelectItem value="STARTS_WITH">{t("matchStartsWith")}</SelectItem>
                                            <SelectItem value="REGEX">{t("matchRegex")}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <div className="space-y-2">
                                <Label htmlFor="edit-trigger">{t("triggerType")}</Label>
                                <Select value={editTriggerType} onValueChange={setEditTriggerType}>
                                    <SelectTrigger id="edit-trigger" className="w-full">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="ALL">{t("triggerAll")}</SelectItem>
                                        <SelectItem value="PRIVATE">{t("triggerPersonal")}</SelectItem>
                                        <SelectItem value="GROUP">{t("triggerGroups")}</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="space-y-2">
                                <Label>{t("response")}</Label>
                                <ResponseEditor value={editResponse} onChange={setEditResponse} />
                            </div>
                            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                                <div className="space-y-2">
                                    <Label htmlFor="edit-media-url">{t("mediaUrl")}</Label>
                                    <Input
                                        id="edit-media-url"
                                        value={editMediaUrl}
                                        onChange={(e) => setEditMediaUrl(e.target.value)}
                                        placeholder="https://example.com/image.jpg"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <Label htmlFor="edit-media-type">{t("mediaType")}</Label>
                                    <Select value={editMediaType} onValueChange={setEditMediaType}>
                                        <SelectTrigger id="edit-media-type" className="w-full">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="image">{t("mediaImage")}</SelectItem>
                                            <SelectItem value="video">{t("mediaVideo")}</SelectItem>
                                            <SelectItem value="document">{t("mediaDocument")}</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>
                        </div>
                        <DialogFooter>
                            <Button variant="outline" onClick={() => setIsEditOpen(false)}>{tCommon("cancel")}</Button>
                            <Button onClick={handleUpdate} disabled={submitting || !editKeyword.trim() || (!editResponse.trim() && !editMediaUrl.trim())}>
                                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : tCommon("save")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            </div>
        </SessionGuard>
    );
}
