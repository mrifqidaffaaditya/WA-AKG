"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, RefreshCw, Users } from "lucide-react";
import { ListEmpty, ListPagination, SearchFilter } from "@/components/dashboard/search-filter";
import { useSession } from "@/components/dashboard/session-provider";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

interface Group {
    id: string;
    subject: string | null;
    jid: string;
    participants?: unknown;
}

interface GroupMeta {
    total: number;
    totalPages: number;
}

export default function GroupsPage() {
    const t = useTranslations("groups");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();

    const [groups, setGroups] = useState<Group[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [newGroupName, setNewGroupName] = useState("");
    const [creating, setCreating] = useState(false);
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState("subject:asc");
    const [page, setPage] = useState(1);
    const [meta, setMeta] = useState<GroupMeta>({ total: 0, totalPages: 1 });
    const requestRef = useRef(0);

    const sortOptions = useMemo(
        () => [
            { value: "subject:asc", label: tCommon("sortNameAsc") },
            { value: "subject:desc", label: tCommon("sortNameDesc") },
            { value: "createdAt:desc", label: tCommon("sortNewest") },
        ],
        [tCommon]
    );

    const fetchGroups = useCallback(async () => {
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
                order: sortOrder || "asc",
            });
            const res = await fetch(`/api/groups/${sessionId}?${params.toString()}`);
            if (!res.ok) throw new Error("Failed to fetch groups");
            const data = await res.json();
            if (requestId !== requestRef.current) return;
            setGroups(data.data || []);
            setMeta({
                total: data.meta?.total ?? 0,
                totalPages: data.meta?.totalPages ?? 1,
            });
        } catch (err) {
            if (requestId !== requestRef.current) return;
            console.error(err);
            setGroups([]);
            setMeta({ total: 0, totalPages: 1 });
            setError(true);
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [sessionId, page, search, sort]);

    useEffect(() => {
        if (sessionId) {
            fetchGroups();
        } else {
            setGroups([]);
            setMeta({ total: 0, totalPages: 1 });
        }
    }, [fetchGroups, sessionId]);

    useEffect(() => {
        setPage(1);
    }, [sessionId]);

    const handleCreateGroup = async () => {
        if (!sessionId || !newGroupName.trim()) return;
        setCreating(true);
        try {
            const res = await fetch(`/api/groups/${sessionId}/create`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ sessionId, subject: newGroupName.trim() }),
            });
            if (res.ok) {
                toast.success(t("createdSuccess"));
                setIsCreateOpen(false);
                setNewGroupName("");
                fetchGroups();
            } else {
                toast.error(t("createdFailed"));
            }
        } catch (err) {
            toast.error(t("createdFailed"));
        } finally {
            setCreating(false);
        }
    };

    const isFiltered = search.trim() !== "";

    return (
        <SessionGuard>
            <div className="space-y-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {sessionId ? t("subtitleActive") : t("subtitleNoSession")}
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <Button
                            variant="outline"
                            onClick={() => sessionId && fetchGroups()}
                            disabled={loading || !sessionId}
                            className="h-11 flex-1 sm:h-9 sm:flex-none"
                        >
                            <RefreshCw
                                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
                                aria-hidden
                            />
                            {t("refresh")}
                        </Button>
                        <Button
                            onClick={() => setIsCreateOpen(true)}
                            disabled={!sessionId}
                            className="h-11 flex-1 sm:h-9 sm:flex-none"
                        >
                            <Plus className="h-4 w-4" aria-hidden />
                            {t("create")}
                        </Button>
                    </div>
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
                        setSort("subject:asc");
                        setPage(1);
                    }}
                    showReset={isFiltered || sort !== "subject:asc"}
                />

                <Dialog
                    open={isCreateOpen}
                    onOpenChange={(open) => {
                        setIsCreateOpen(open);
                        if (!open) setNewGroupName("");
                    }}
                >
                    <DialogContent className="sm:max-w-sm">
                        <DialogHeader>
                            <DialogTitle>{t("dialogCreateTitle")}</DialogTitle>
                            <DialogDescription>{t("dialogCreateDescription")}</DialogDescription>
                        </DialogHeader>
                        <div className="space-y-2">
                            <Label htmlFor="group-subject">{t("subjectLabel")}</Label>
                            <Input
                                id="group-subject"
                                value={newGroupName}
                                onChange={(event) => setNewGroupName(event.target.value)}
                                placeholder={t("subjectPlaceholder")}
                                className="h-11 sm:h-9"
                            />
                        </div>
                        <DialogFooter>
                            <Button
                                type="button"
                                variant="outline"
                                onClick={() => setIsCreateOpen(false)}
                                className="h-11 sm:h-9"
                            >
                                {tCommon("cancel")}
                            </Button>
                            <Button
                                type="button"
                                onClick={handleCreateGroup}
                                disabled={creating || !newGroupName.trim()}
                                className="h-11 sm:h-9"
                            >
                                {creating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
                                {t("create")}
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>

                {loading ? (
                    <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {tCommon("loading")}
                    </div>
                ) : error ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
                        <p className="text-sm text-muted-foreground">{tCommon("loadFailed")}</p>
                        <Button variant="outline" size="sm" onClick={fetchGroups}>
                            {tCommon("retry")}
                        </Button>
                    </div>
                ) : !sessionId ? (
                    <ListEmpty icon={<Users className="h-8 w-8" />} title={t("noSessionSelected")} />
                ) : groups.length === 0 ? (
                    <ListEmpty
                        icon={<Users className="h-8 w-8" />}
                        title={isFiltered ? tCommon("noResults") : t("empty")}
                    />
                ) : (
                    <>
                        <div className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
                            {groups.map((group) => {
                                const participants = Array.isArray(group.participants)
                                    ? group.participants.length
                                    : 0;
                                return (
                                    <div
                                        key={group.id}
                                        className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                                    >
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium">
                                                {group.subject || tCommon("unknown")}
                                            </p>
                                            <p className="truncate font-mono text-xs text-muted-foreground">
                                                {group.jid}
                                            </p>
                                        </div>
                                        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground tnum">
                                            <Users className="h-3.5 w-3.5" aria-hidden />
                                            {t("participantsCount", { count: participants })}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                        <ListPagination
                            page={page}
                            totalPages={meta.totalPages}
                            total={meta.total}
                            onPageChange={setPage}
                        />
                    </>
                )}
            </div>
        </SessionGuard>
    );
}
