"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Pencil, Plus, ShieldAlert, ShieldCheck, Trash2, User, Users } from "lucide-react";
import { toast } from "sonner";
import { useFormatter, useTranslations } from "next-intl";
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FilterChip, ListEmpty, ListPagination, SearchFilter } from "@/components/dashboard/search-filter";

interface UserProfile {
    id: string;
    name: string | null;
    email: string;
    role: "SUPERADMIN" | "STAFF" | "USER";
    createdAt: string;
    _count?: {
        sessions: number;
    }
}

type RoleFilter = "all" | "SUPERADMIN" | "STAFF" | "USER";

export default function UsersPage() {
    const t = useTranslations("users");
    const tCommon = useTranslations("common");
    const format = useFormatter();
    const [users, setUsers] = useState<UserProfile[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<"forbidden" | "failed" | null>(null);

    const [search, setSearch] = useState("");
    const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
    const [sort, setSort] = useState("createdAt:desc");
    const [page, setPage] = useState(1);
    const [meta, setMeta] = useState({ total: 0, totalPages: 1 });
    const requestRef = useRef(0);

    const [showForm, setShowForm] = useState(false);
    const [editingUser, setEditingUser] = useState<UserProfile | null>(null);

    const [formData, setFormData] = useState({
        name: "",
        email: "",
        password: "",
        role: "USER"
    });

    const sortOptions = useMemo(
        () => [
            { value: "createdAt:desc", label: tCommon("sortNewest") },
            { value: "createdAt:asc", label: tCommon("sortOldest") },
            { value: "name:asc", label: tCommon("sortNameAsc") },
            { value: "name:desc", label: tCommon("sortNameDesc") },
        ],
        [tCommon]
    );

    const roleLabel = (role: string) => {
        if (role === "SUPERADMIN") return t("roleSuperadmin");
        if (role === "STAFF") return t("roleStaff");
        return t("roleUser");
    };

    const getRoleIcon = (role: string) => {
        switch (role) {
            case "SUPERADMIN":
                return <ShieldAlert className="h-3.5 w-3.5" aria-hidden />;
            case "STAFF":
                return <ShieldCheck className="h-3.5 w-3.5" aria-hidden />;
            default:
                return <User className="h-3.5 w-3.5" aria-hidden />;
        }
    };

    const fetchUsers = useCallback(async () => {
        const requestId = ++requestRef.current;
        setLoading(true);
        setError(null);
        try {
            const [sortField, sortOrder] = sort.split(":");
            const params = new URLSearchParams({
                page: String(page),
                limit: "25",
                q: search,
                sort: sortField,
                order: sortOrder || "desc",
            });
            if (roleFilter !== "all") params.set("role", roleFilter);

            const res = await fetch(`/api/users?${params.toString()}`);
            if (requestId !== requestRef.current) return;
            if (res.status === 403) {
                setUsers([]);
                setMeta({ total: 0, totalPages: 1 });
                setError("forbidden");
                return;
            }
            if (!res.ok) throw new Error("Failed to fetch users");
            const responseData = await res.json();
            setUsers(responseData?.data || []);
            setMeta({
                total: responseData.meta?.total ?? 0,
                totalPages: responseData.meta?.totalPages ?? 1,
            });
        } catch (err) {
            if (requestId !== requestRef.current) return;
            console.error("Failed to fetch users", err);
            setUsers([]);
            setMeta({ total: 0, totalPages: 1 });
            setError("failed");
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, [page, roleFilter, search, sort]);

    useEffect(() => {
        fetchUsers();
    }, [fetchUsers]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        try {
            const url = editingUser ? `/api/users/${editingUser.id}` : "/api/users";
            const method = editingUser ? "PATCH" : "POST";

            const res = await fetch(url, {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(formData)
            });

            if (res.ok) {
                toast.success(editingUser ? t("userUpdated") : t("userCreated"));
                setShowForm(false);
                setEditingUser(null);
                setFormData({ name: "", email: "", password: "", role: "USER" });

                if (!editingUser && (search.trim() !== "" || roleFilter !== "all")) {
                    setSearch("");
                    setRoleFilter("all");
                    setPage(1);
                } else {
                    fetchUsers();
                }
            } else {
                const errorData = await res.json();
                toast.error(errorData.error || "Operation failed");
            }
        } catch (err) {
            toast.error("Operation failed");
        }
    };

    const [deleteId, setDeleteId] = useState<string | null>(null);

    const confirmDelete = async () => {
        if (!deleteId) return;

        try {
            const res = await fetch(`/api/users/${deleteId}`, { method: "DELETE" });
            if (res.ok) {
                toast.success(t("userDeleted"));
                if (users.length === 1 && page > 1) {
                    setPage(page - 1);
                } else {
                    fetchUsers();
                }
            } else {
                const errorData = await res.json();
                toast.error(errorData.error || "Failed to delete");
            }
        } catch (err) {
            toast.error("Failed to delete user");
        } finally {
            setDeleteId(null);
        }
    };

    const openCreateForm = () => {
        setEditingUser(null);
        setFormData({ name: "", email: "", password: "", role: "USER" });
        setShowForm(true);
    };

    const openEditForm = (user: UserProfile) => {
        setEditingUser(user);
        setFormData({
            name: user.name || "",
            email: user.email,
            password: "",
            role: user.role
        });
        setShowForm(true);
    };

    const isFiltered = search.trim() !== "" || roleFilter !== "all";
    const hasActiveFilters = isFiltered || sort !== "createdAt:desc";

    return (
        <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                    <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
                    <p className="mt-0.5 text-sm text-muted-foreground">{t("subtitle")}</p>
                </div>
                <Button onClick={openCreateForm} className="h-11 sm:h-9">
                    <Plus className="h-4 w-4" aria-hidden />
                    {t("addUser")}
                </Button>
            </div>

            {/* User Form */}
            {showForm && (
                <div className="rounded-lg border border-border bg-card">
                    <div className="border-b border-border p-4">
                        <h2 className="text-base font-semibold">
                            {editingUser ? t("editUser") : t("newUser")}
                        </h2>
                    </div>
                    <form onSubmit={handleSubmit} className="space-y-4 p-4">
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="user-name">{t("name")}</Label>
                                <Input
                                    id="user-name"
                                    value={formData.name}
                                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                                    required
                                    className="h-11 sm:h-9"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="user-email">{t("email")}</Label>
                                <Input
                                    id="user-email"
                                    type="email"
                                    value={formData.email}
                                    onChange={e => setFormData({ ...formData, email: e.target.value })}
                                    required
                                    className="h-11 sm:h-9"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4">
                            <div className="space-y-2">
                                <Label htmlFor="user-password">
                                    {editingUser ? t("newPasswordHint") : t("password")}
                                </Label>
                                <Input
                                    id="user-password"
                                    type="password"
                                    value={formData.password}
                                    onChange={e => setFormData({ ...formData, password: e.target.value })}
                                    required={!editingUser}
                                    className="h-11 sm:h-9"
                                />
                            </div>
                            <div className="space-y-2">
                                <Label htmlFor="user-role">{t("colRole")}</Label>
                                <Select
                                    value={formData.role}
                                    onValueChange={(v: string) => setFormData({ ...formData, role: v })}
                                >
                                    <SelectTrigger
                                        id="user-role"
                                        className="w-full data-[size=default]:h-11 sm:data-[size=default]:h-9"
                                    >
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="SUPERADMIN">{t("roleSuperadmin")}</SelectItem>
                                        <SelectItem value="STAFF">{t("roleStaff")}</SelectItem>
                                        <SelectItem value="USER">{t("roleUser")}</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        </div>
                        <div className="flex justify-end gap-2">
                            <Button type="button" variant="ghost" onClick={() => setShowForm(false)} className="h-11 sm:h-9">
                                {tCommon("cancel")}
                            </Button>
                            <Button type="submit" className="h-11 sm:h-9">
                                {editingUser ? tCommon("save") : tCommon("create")}
                            </Button>
                        </div>
                    </form>
                </div>
            )}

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
                    setRoleFilter("all");
                    setSort("createdAt:desc");
                    setPage(1);
                }}
                showReset={hasActiveFilters}
            >
                <FilterChip
                    active={roleFilter === "all"}
                    onClick={() => {
                        setRoleFilter("all");
                        setPage(1);
                    }}
                >
                    {tCommon("all")}
                </FilterChip>
                {(["SUPERADMIN", "STAFF", "USER"] as const).map((role) => (
                    <FilterChip
                        key={role}
                        active={roleFilter === role}
                        onClick={() => {
                            setRoleFilter(role);
                            setPage(1);
                        }}
                    >
                        {roleLabel(role)}
                    </FilterChip>
                ))}
            </SearchFilter>

            {loading ? (
                <div className="flex items-center justify-center gap-2 rounded-lg border border-border bg-card p-10 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    {tCommon("loading")}
                </div>
            ) : error ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-10 text-center">
                    <p className="text-sm text-muted-foreground">
                        {error === "forbidden" ? t("unauthorizedSuperAdmin") : tCommon("loadFailed")}
                    </p>
                    <Button variant="outline" size="sm" onClick={fetchUsers}>
                        {tCommon("retry")}
                    </Button>
                </div>
            ) : users.length === 0 ? (
                <ListEmpty
                    icon={<Users className="h-8 w-8" />}
                    title={isFiltered ? tCommon("noResults") : t("empty")}
                />
            ) : (
                <>
                    <div className="overflow-hidden rounded-lg border border-border bg-card">
                        {/* Desktop table */}
                        <div className="hidden overflow-x-auto md:block">
                            <table className="w-full text-sm">
                                <thead>
                                    <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colUser")}</th>
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colRole")}</th>
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colSessions")}</th>
                                        <th scope="col" className="px-4 py-2 font-medium">{t("colCreated")}</th>
                                        <th scope="col" className="px-4 py-2 text-right font-medium">{t("colActions")}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {users.map(user => (
                                        <tr key={user.id} className="border-b border-border last:border-0">
                                            <td className="px-4 py-3">
                                                <div className="flex items-center gap-3">
                                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                                                        {(user.name || user.email).charAt(0).toUpperCase()}
                                                    </span>
                                                    <div className="min-w-0">
                                                        <p className="truncate font-medium">{user.name || "User"}</p>
                                                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3">
                                                <span className="inline-flex items-center gap-1.5 text-xs text-foreground">
                                                    {getRoleIcon(user.role)}
                                                    {roleLabel(user.role)}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 font-mono text-xs text-muted-foreground tnum">
                                                {user._count?.sessions || 0}
                                            </td>
                                            <td className="px-4 py-3 font-mono text-xs text-muted-foreground tnum">
                                                {format.dateTime(new Date(user.createdAt), { dateStyle: "medium" })}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="flex justify-end gap-0.5">
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8"
                                                        aria-label={`${tCommon("edit")} ${user.email}`}
                                                        onClick={() => openEditForm(user)}
                                                    >
                                                        <Pencil className="h-3.5 w-3.5" aria-hidden />
                                                    </Button>
                                                    <Button
                                                        variant="ghost"
                                                        size="icon"
                                                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                                                        aria-label={`${tCommon("delete")} ${user.email}`}
                                                        onClick={() => setDeleteId(user.id)}
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Mobile list */}
                        <div className="divide-y divide-border md:hidden">
                            {users.map(user => (
                                <div key={user.id} className="flex items-start gap-3 px-4 py-3">
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                                        {(user.name || user.email).charAt(0).toUpperCase()}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <p className="truncate text-sm font-medium">{user.name || "User"}</p>
                                        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
                                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                            <span className="inline-flex items-center gap-1.5">
                                                {getRoleIcon(user.role)}
                                                {roleLabel(user.role)}
                                            </span>
                                            <span className="tnum">
                                                {t("sessionsCountPlain", { count: user._count?.sessions || 0 })}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-0.5">
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-11 w-11 sm:h-8 sm:w-8"
                                            aria-label={`${tCommon("edit")} ${user.email}`}
                                            onClick={() => openEditForm(user)}
                                        >
                                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                                        </Button>
                                        <Button
                                            variant="ghost"
                                            size="icon"
                                            className="h-11 w-11 text-muted-foreground hover:text-destructive sm:h-8 sm:w-8"
                                            aria-label={`${tCommon("delete")} ${user.email}`}
                                            onClick={() => setDeleteId(user.id)}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                        </Button>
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

            {/* Confirmation Dialog */}
            <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>{t("deleteConfirmTitle")}</AlertDialogTitle>
                        <AlertDialogDescription>
                            {t("deleteConfirmDescription")}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>{tCommon("cancel")}</AlertDialogCancel>
                        <AlertDialogAction
                            onClick={confirmDelete}
                            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                            {tCommon("delete")}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    );
}
