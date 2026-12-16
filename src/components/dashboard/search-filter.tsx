"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ChevronLeft, ChevronRight, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";

export interface SortOption {
    label: string;
    value: string;
}

interface SearchFilterProps {
    /** Controlled search value. Omit to let the component keep its own state. */
    value?: string;
    /** Called after the user stops typing for 250ms. */
    onSearch?: (value: string) => void;
    placeholder?: string;
    sortOptions?: SortOption[];
    sortValue?: string;
    onSortChange?: (value: string) => void;
    onReset?: () => void;
    showReset?: boolean;
    children?: ReactNode;
    className?: string;
}

export function SearchFilter({
    value,
    onSearch,
    placeholder,
    sortOptions,
    sortValue,
    onSortChange,
    onReset,
    showReset = true,
    children,
    className,
}: SearchFilterProps) {
    const t = useTranslations("common");
    const [term, setTerm] = useState(value ?? "");
    const lastSent = useRef((value ?? "").trim());
    const onSearchRef = useRef(onSearch);
    onSearchRef.current = onSearch;

    // Keep the local term in sync only when the parent changes it from outside
    // (our own debounced value is already equal to lastSent).
    useEffect(() => {
        if (value === undefined) return;
        if (value === lastSent.current) return;
        setTerm(value);
        lastSent.current = value.trim();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    useEffect(() => {
        const next = term.trim();
        if (next === lastSent.current) return;
        const timer = setTimeout(() => {
            lastSent.current = next;
            onSearchRef.current?.(next);
        }, 250);
        return () => clearTimeout(timer);
    }, [term]);

    const handleReset = () => {
        setTerm("");
        lastSent.current = "";
        onReset?.();
    };

    return (
        <div className={cn("space-y-2", className)}>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="relative min-w-0 flex-1">
                    <Search
                        className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden
                    />
                    <Input
                        type="search"
                        value={term}
                        onChange={(event) => setTerm(event.target.value)}
                        placeholder={placeholder || t("search")}
                        aria-label={placeholder || t("search")}
                        className="h-11 bg-background pl-9 sm:h-9"
                    />
                </div>
                {(sortOptions?.length || onReset) ? (
                    <div className="flex w-full items-center gap-2 sm:w-auto">
                        {sortOptions?.length && onSortChange ? (
                            <Select value={sortValue} onValueChange={onSortChange}>
                                <SelectTrigger
                                    aria-label={t("sortBy")}
                                    className="min-w-0 flex-1 data-[size=default]:h-11 sm:w-[190px] sm:flex-none sm:data-[size=default]:h-9"
                                >
                                    <SelectValue placeholder={t("sortBy")} />
                                </SelectTrigger>
                                <SelectContent>
                                    {sortOptions.map((option) => (
                                        <SelectItem key={option.value} value={option.value}>
                                            {option.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : null}
                        {onReset && showReset ? (
                            <Button
                                type="button"
                                variant="outline"
                                onClick={handleReset}
                                className="h-11 shrink-0 sm:h-9"
                            >
                                <X className="h-4 w-4" aria-hidden />
                                {t("resetFilters")}
                            </Button>
                        ) : null}
                    </div>
                ) : null}
            </div>
            {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
        </div>
    );
}

interface FilterChipProps {
    active: boolean;
    onClick: () => void;
    children: ReactNode;
    count?: number;
}

export function FilterChip({ active, onClick, children, count }: FilterChipProps) {
    return (
        <button
            type="button"
            aria-pressed={active}
            onClick={onClick}
            className={cn(
                "inline-flex h-11 items-center gap-1.5 rounded-sm border px-3 text-xs font-medium transition-colors sm:h-8",
                active
                    ? "border-foreground/40 bg-secondary text-foreground"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
        >
            {children}
            {typeof count === "number" && count > 0 ? (
                <span className="font-mono text-[11px] tnum text-muted-foreground">{count}</span>
            ) : null}
        </button>
    );
}

interface ListPaginationProps {
    page: number;
    totalPages: number;
    total: number;
    onPageChange: (page: number) => void;
    className?: string;
}

export function ListPagination({ page, totalPages, total, onPageChange, className }: ListPaginationProps) {
    const t = useTranslations("common");
    return (
        <div
            className={cn(
                "flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between",
                className
            )}
        >
            <p className="text-xs text-muted-foreground tnum">{t("totalResults", { count: total })}</p>
            {totalPages > 1 ? (
                <div className="flex items-center gap-2 sm:justify-end">
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={t("previous")}
                        className="h-11 w-11 shrink-0 sm:h-9 sm:w-auto sm:px-3"
                        disabled={page <= 1}
                        onClick={() => onPageChange(page - 1)}
                    >
                        <ChevronLeft className="h-4 w-4" aria-hidden />
                        <span className="hidden sm:inline">{t("previous")}</span>
                    </Button>
                    <span className="whitespace-nowrap px-1 font-mono text-xs tnum text-muted-foreground">
                        {t("pageOf", { page, totalPages })}
                    </span>
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={t("next")}
                        className="h-11 w-11 shrink-0 sm:h-9 sm:w-auto sm:px-3"
                        disabled={page >= totalPages}
                        onClick={() => onPageChange(page + 1)}
                    >
                        <span className="hidden sm:inline">{t("next")}</span>
                        <ChevronRight className="h-4 w-4" aria-hidden />
                    </Button>
                </div>
            ) : null}
        </div>
    );
}

interface ListEmptyProps {
    icon?: ReactNode;
    title: string;
    description?: string;
    action?: ReactNode;
}

export function ListEmpty({ icon, title, description, action }: ListEmptyProps) {
    return (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-4 py-12 text-center">
            {icon ? <div className="mb-3 text-muted-foreground/60" aria-hidden>{icon}</div> : null}
            <p className="text-sm font-medium">{title}</p>
            {description ? <p className="mt-1 max-w-sm text-xs text-muted-foreground">{description}</p> : null}
            {action ? <div className="mt-4">{action}</div> : null}
        </div>
    );
}
