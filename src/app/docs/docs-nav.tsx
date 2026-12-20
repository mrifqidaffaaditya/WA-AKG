"use client";

import { useMemo, useState } from "react";
import { Menu, Search, ChevronRight } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";

export interface TocItem {
    text: string;
    id: string;
}

export interface TocSection {
    title: string;
    id: string;
    items: TocItem[];
}

export function DocsNav({ toc }: { toc: TocSection[] }) {
    const [query, setQuery] = useState("");
    const [openMobileMenu, setOpenMobileMenu] = useState(false);
    const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        if (!q) return toc;
        return toc
            .map(section => {
                const titleMatches = section.title.toLowerCase().includes(q);
                const items = titleMatches ? section.items : section.items.filter(i => i.text.toLowerCase().includes(q));
                return titleMatches || items.length > 0 ? { ...section, items } : null;
            })
            .filter(Boolean) as TocSection[];
    }, [query, toc]);

    const scrollToSection = (id: string, closeMobile = true) => {
        document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
        if (closeMobile) setOpenMobileMenu(false);
    };

    const sidebar = (isMobile: boolean) => (
        <nav className="space-y-1 pb-8" aria-label="Documentation sections">
            {filtered.length > 0 ? filtered.map(section => {
                const isOpen = query ? true : !collapsed[section.id];
                return (
                    <div key={section.id}>
                        <button
                            onClick={() => section.items.length > 0
                                ? setCollapsed(prev => ({ ...prev, [section.id]: !prev[section.id] }))
                                : scrollToSection(section.id, isMobile)}
                            className="flex min-h-11 w-full items-center justify-between rounded-md px-2 text-left text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted"
                        >
                            <span className="truncate pr-2">{section.title}</span>
                            {section.items.length > 0 && (
                                <ChevronRight
                                    className={`size-4 flex-shrink-0 text-muted-foreground transition-transform duration-150 ${isOpen ? "rotate-90" : ""}`}
                                    aria-hidden="true"
                                />
                            )}
                        </button>
                        {isOpen && section.items.length > 0 && (
                            <div className="ml-2 space-y-0.5 border-l border-border py-1 pl-2">
                                {section.items.map(item => (
                                    <button
                                        key={item.id}
                                        onClick={() => scrollToSection(item.id, isMobile)}
                                        className={`flex w-full items-center rounded-md px-2 text-left text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground ${isMobile ? "min-h-11" : "min-h-9"}`}
                                        title={item.text}
                                    >
                                        <span className="truncate">{item.text}</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                );
            }) : (
                <p className="py-4 text-center text-sm text-muted-foreground">No results found</p>
            )}
        </nav>
    );

    return (
        <>
            <aside className="styled-scrollbar sticky top-16 mt-6 hidden h-[calc(100vh-5.5rem)] w-72 overflow-y-auto border-r border-border pr-6 lg:block">
                <div className="relative mb-6">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <input
                        type="text"
                        placeholder="Filter documentation..."
                        aria-label="Filter documentation"
                        className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-4 text-sm text-foreground outline-none transition-colors duration-150 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                    />
                </div>
                {sidebar(false)}
            </aside>

            <div className="fixed bottom-4 right-4 z-40 lg:hidden">
                <Sheet open={openMobileMenu} onOpenChange={setOpenMobileMenu}>
                    <SheetTrigger asChild>
                        <Button size="icon" aria-label="Open documentation navigation" className="size-11 rounded-md shadow-none">
                            <Menu className="size-5" aria-hidden="true" />
                        </Button>
                    </SheetTrigger>
                    <SheetContent side="left" className="flex w-[85vw] flex-col border-border bg-background p-0 sm:w-[400px]">
                        <div className="border-b border-border p-4">
                            <h2 className="text-sm font-semibold text-foreground">Documentation</h2>
                            <p className="mt-1 text-xs text-muted-foreground">Navigate through sections</p>
                        </div>
                        <div className="styled-scrollbar flex-1 overflow-y-auto overscroll-contain p-4">
                            <div className="relative mb-4">
                                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                                <input
                                    type="text"
                                    placeholder="Search topic..."
                                    aria-label="Search topics"
                                    className="h-11 w-full rounded-md border border-input bg-background pl-9 pr-4 text-base text-foreground outline-none transition-colors duration-150 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                />
                            </div>
                            {sidebar(true)}
                        </div>
                    </SheetContent>
                </Sheet>
            </div>
        </>
    );
}
