"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "@/components/dashboard/session-provider";
import { Button } from "@/components/ui/button";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ListEmpty, ListPagination, SearchFilter } from "@/components/dashboard/search-filter";
import { BadgeCheck, Download, Loader2, User } from "lucide-react";
import { SessionGuard } from "@/components/dashboard/session-guard";
import { useTranslations } from "next-intl";

interface Contact {
    id: string;
    jid: string;
    name?: string;
    notify?: string;
    verifiedName?: string;
    profilePic?: string;
    remoteJidAlt?: string;
}

interface ContactMeta {
    total: number;
    totalPages: number;
}

export default function ContactListPage() {
    const t = useTranslations("contacts");
    const tCommon = useTranslations("common");
    const { sessionId } = useSession();
    const [contacts, setContacts] = useState<Contact[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(false);

    const [search, setSearch] = useState("");
    const [page, setPage] = useState(1);
    const [limit, setLimit] = useState("25");
    const [sort, setSort] = useState("name:asc");
    const [meta, setMeta] = useState<ContactMeta>({ total: 0, totalPages: 1 });
    const [exporting, setExporting] = useState(false);
    const requestRef = useRef(0);

    const sortOptions = useMemo(
        () => [
            { value: "name:asc", label: tCommon("sortNameAsc") },
            { value: "name:desc", label: tCommon("sortNameDesc") },
            { value: "createdAt:desc", label: tCommon("sortNewest") },
            { value: "createdAt:asc", label: tCommon("sortOldest") },
        ],
        [tCommon]
    );

    const fetchContacts = useCallback(async () => {
        if (!sessionId) return;
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(false);
        try {
            const [sortField, sortOrder] = sort.split(":");
            const params = new URLSearchParams({
                page: String(page),
                limit,
                q: search,
                sort: sortField,
                order: sortOrder || "asc",
            });
            const res = await fetch(`/api/contacts/${sessionId}?${params.toString()}`);
            if (!res.ok) throw new Error("Failed to fetch contacts");
            const data = await res.json();
            if (requestId !== requestRef.current) return;
            setContacts(data.data || []);
            setMeta({
                total: data.meta?.total ?? 0,
                totalPages: data.meta?.totalPages ?? 1,
            });
        } catch (err) {
            if (requestId !== requestRef.current) return;
            console.error(err);
            setContacts([]);
            setMeta({ total: 0, totalPages: 1 });
            setError(true);
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [sessionId, page, limit, search, sort]);

    useEffect(() => {
        fetchContacts();
    }, [fetchContacts]);

    useEffect(() => {
        setPage(1);
    }, [sessionId]);

    const phoneFrom = (c: Contact) => {
        const source = c.jid.endsWith("@s.whatsapp.net") ? c.jid : c.remoteJidAlt || "";
        return source.endsWith("@s.whatsapp.net") ? source.split("@")[0] : "";
    };

    const exportCsv = async () => {
        if (!sessionId) return;
        setExporting(true);
        try {
            const params = new URLSearchParams({ limit: "all", search });
            const res = await fetch(`/api/contacts/${sessionId}?${params.toString()}`);
            if (!res.ok) return;
            const data = await res.json();
            const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
            const rows = ((data.data || []) as Contact[]).map((c) =>
                [c.name || c.notify || "", phoneFrom(c), c.jid].map(esc).join(";")
            );
            const csv = "\uFEFF" + ["nome;telefone;jid", ...rows].join("\r\n");
            const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
            const a = document.createElement("a");
            a.href = url;
            a.download = `contatos${search ? `-${search}` : ""}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        } catch (err) {
            console.error(err);
        } finally {
            setExporting(false);
        }
    };

    const hasActiveFilters = search.trim() !== "" || sort !== "name:asc";
    const isFiltered = search.trim() !== "";

    const handleReset = () => {
        setSearch("");
        setSort("name:asc");
        setPage(1);
    };

    return (
        <SessionGuard>
            <div className="space-y-4">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">{t("subtitle")}</p>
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
                    onReset={handleReset}
                    showReset={hasActiveFilters}
                />

                <div className="flex flex-wrap items-center justify-end gap-2">
                    <Select
                        value={limit}
                        onValueChange={(val) => {
                            setLimit(val);
                            setPage(1);
                        }}
                    >
                        <SelectTrigger
                            aria-label={t("perPagePlaceholder")}
                            className="w-[140px] data-[size=default]:h-11 sm:data-[size=default]:h-9"
                        >
                            <SelectValue placeholder={t("perPagePlaceholder")} />
                        </SelectTrigger>
                        <SelectContent>
                            {[10, 25, 50, 100].map((l) => (
                                <SelectItem key={l} value={String(l)}>
                                    {t("perPage", { count: l })}
                                </SelectItem>
                            ))}
                            <SelectItem value="all">{t("showAll")}</SelectItem>
                        </SelectContent>
                    </Select>
                    <Button
                        variant="outline"
                        onClick={exportCsv}
                        disabled={exporting || meta.total === 0}
                        className="h-11 sm:h-9"
                    >
                        {exporting ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        ) : (
                            <Download className="h-4 w-4" aria-hidden />
                        )}
                        {t("exportCsv")}
                    </Button>
                </div>

                {loading ? (
                    <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-10 text-sm text-muted-foreground">
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                        {tCommon("loading")}
                    </div>
                ) : error ? (
                    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
                        <p className="text-sm text-muted-foreground">{tCommon("loadFailed")}</p>
                        <Button variant="outline" size="sm" onClick={fetchContacts}>
                            {tCommon("retry")}
                        </Button>
                    </div>
                ) : contacts.length === 0 ? (
                    <ListEmpty
                        icon={<User className="h-8 w-8" />}
                        title={isFiltered ? tCommon("noResults") : t("empty")}
                    />
                ) : (
                    <>
                        <div className="overflow-hidden rounded-lg border border-border bg-card">
                            {/* Desktop table */}
                            <table className="hidden w-full text-sm md:table">
                                <thead>
                                    <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colName")}</th>
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colJid")}</th>
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colPhone")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {contacts.map((contact) => (
                                        <tr key={contact.id} className="border-b border-border last:border-0">
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <Avatar className="h-8 w-8">
                                                        <AvatarImage src={contact.profilePic || undefined} alt="" />
                                                        <AvatarFallback>
                                                            <User className="h-4 w-4" aria-hidden />
                                                        </AvatarFallback>
                                                    </Avatar>
                                                    <div className="min-w-0">
                                                        <p className="truncate font-medium">
                                                            {contact.name || contact.notify || tCommon("unknown")}
                                                        </p>
                                                        {contact.verifiedName ? (
                                                            <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                                                <BadgeCheck className="h-3 w-3 shrink-0" aria-hidden />
                                                                {contact.verifiedName}
                                                            </p>
                                                        ) : null}
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="max-w-[260px] truncate px-4 py-3 font-mono text-xs text-muted-foreground">
                                                {contact.jid}
                                            </td>
                                            <td className="px-4 py-3 font-mono text-xs text-muted-foreground tnum">
                                                {phoneFrom(contact) || contact.remoteJidAlt || "-"}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {/* Mobile list */}
                            <div className="divide-y divide-border md:hidden">
                                {contacts.map((contact) => (
                                    <div key={contact.id} className="flex items-center gap-3 px-4 py-3">
                                        <Avatar className="h-8 w-8 shrink-0">
                                            <AvatarImage src={contact.profilePic || undefined} alt="" />
                                            <AvatarFallback>
                                                <User className="h-4 w-4" aria-hidden />
                                            </AvatarFallback>
                                        </Avatar>
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium">
                                                {contact.name || contact.notify || tCommon("unknown")}
                                            </p>
                                            {contact.verifiedName ? (
                                                <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                                                    <BadgeCheck className="h-3 w-3 shrink-0" aria-hidden />
                                                    {contact.verifiedName}
                                                </p>
                                            ) : null}
                                            <p className="truncate font-mono text-[11px] text-muted-foreground">
                                                {contact.jid}
                                            </p>
                                        </div>
                                    </div>
                                ))}
                            </div>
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
