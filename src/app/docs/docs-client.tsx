"use client";

import React, { useState, useEffect, useCallback } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import Link from "next/link";
import { Menu, Search, ChevronRight, Copy, Check } from "lucide-react";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

interface TocItem {
    text: string;
    id: string;
}

interface TocSection {
    title: string;
    id: string;
    items: TocItem[];
}

interface DocsClientProps {
    content: string;
    toc: TocSection[];
}

function CopyButton({ code }: { code: string }) {
    const [copied, setCopied] = useState(false);
    const handleCopy = useCallback(() => {
        navigator.clipboard.writeText(code).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        }).catch(() => toast.error("Copy failed"));
    }, [code]);
    return (
        <button
            type="button"
            onClick={handleCopy}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-sm px-2 text-xs text-muted-foreground transition-colors duration-150 hover:bg-background hover:text-foreground"
        >
            {copied ? <Check className="size-3.5 text-primary" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
            <span className="font-medium">{copied ? "Copied" : "Copy"}</span>
        </button>
    );
}

export function DocsClient({ content, toc }: DocsClientProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [filteredToc, setFilteredToc] = useState(toc);
    const [openMobileMenu, setOpenMobileMenu] = useState(false);
    const [openSections, setOpenSections] = useState<Record<string, boolean>>({});

    // Initialize openSections (all open by default or logic based)
    useEffect(() => {
        const initial: Record<string, boolean> = {};
        toc.forEach(section => {
            initial[section.id] = true;
        });
        setOpenSections(initial);
    }, [toc]);

    // Debounce search query to prevent excessive re-renders
    const [debouncedQuery, setDebouncedQuery] = useState("");

    useEffect(() => {
        const timer = setTimeout(() => {
            setDebouncedQuery(searchQuery);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchQuery]);

    useEffect(() => {
        if (!debouncedQuery) {
            setFilteredToc(toc);
            return;
        }

        const lowerQuery = debouncedQuery.toLowerCase();
        const filtered = toc.map(section => {
            const titleMatches = section.title.toLowerCase().includes(lowerQuery);
            const matchingItems = section.items.filter(item =>
                item.text.toLowerCase().includes(lowerQuery)
            );

            if (titleMatches || matchingItems.length > 0) {
                return {
                    ...section,
                    items: titleMatches ? section.items : matchingItems
                };
            }
            return null;
        }).filter(Boolean) as TocSection[];

        setFilteredToc(filtered);

        const allOpen: Record<string, boolean> = {};
        filtered.forEach(s => allOpen[s.id] = true);
        setOpenSections(allOpen);

    }, [debouncedQuery, toc]);

    const toggleSection = (id: string) => {
        setOpenSections(prev => ({ ...prev, [id]: !prev[id] }));
    };

    const scrollToSection = (id: string, closeMobile = true) => {
        const element = document.getElementById(id);
        if (element) {
            const headerOffset = 100;
            const elementPosition = element.getBoundingClientRect().top;
            const offsetPosition = elementPosition + window.pageYOffset - headerOffset;

            window.scrollTo({
                top: offsetPosition,
                behavior: "smooth"
            });
            if (closeMobile) setOpenMobileMenu(false);
        }
    };

    // Memoized Sidebar Item to prevent full list re-renders
    const SidebarItem = React.memo(({ section, isOpen, onToggle, onScroll, isMobile }: {
        section: TocSection,
        isOpen: boolean,
        onToggle: (id: string) => void,
        onScroll: (id: string, mobile: boolean) => void,
        isMobile: boolean
    }) => (
        <div>
            <button
                onClick={() => section.items.length > 0 ? onToggle(section.id) : onScroll(section.id, isMobile)}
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

            {isOpen && (
                <div className="ml-2 space-y-0.5 border-l border-border py-1 pl-2">
                    {section.items.map((item) => (
                        <button
                            key={item.id}
                            onClick={() => onScroll(item.id, isMobile)}
                            className={`flex w-full items-center rounded-md px-2 text-left text-sm text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground ${isMobile ? "min-h-11" : "min-h-9"}`}
                            title={item.text}
                        >
                            <span className="truncate">{item.text}</span>
                        </button>
                    ))}
                    {section.items.length === 0 && (
                        <p className="px-2 py-1 text-xs text-muted-foreground/70">No subsections</p>
                    )}
                </div>
            )}
        </div>
    ));
    SidebarItem.displayName = "SidebarItem";

    const renderSidebarContent = (isMobile = false) => (
        <nav className="space-y-1 pb-8" aria-label="Documentation sections">
            {filteredToc.length > 0 ? (
                filteredToc.map((section) => (
                    <SidebarItem
                        key={section.id}
                        section={section}
                        isOpen={!!openSections[section.id]}
                        onToggle={toggleSection}
                        onScroll={scrollToSection}
                        isMobile={isMobile}
                    />
                ))
            ) : (
                <p className="py-4 text-center text-sm text-muted-foreground">No results found</p>
            )}
        </nav>
    );

    return (
        <div className="relative mx-auto flex w-full max-w-7xl flex-1 items-start px-4 sm:px-6 lg:px-8">
            {/* Sidebar (Desktop) */}
            <aside className="styled-scrollbar sticky top-16 mt-6 hidden h-[calc(100vh-5.5rem)] w-72 overflow-y-auto border-r border-border pr-6 lg:block">
                <div className="relative mb-6">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                    <input
                        type="text"
                        placeholder="Filter documentation..."
                        aria-label="Filter documentation"
                        className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-4 text-sm text-foreground outline-none transition-colors duration-150 placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                    />
                </div>
                {renderSidebarContent(false)}
            </aside>

            {/* Mobile Sidebar (Drawer) */}
            <div className="fixed bottom-4 right-4 z-40 lg:hidden">
                <Sheet open={openMobileMenu} onOpenChange={setOpenMobileMenu}>
                    <SheetTrigger asChild>
                        <Button
                            size="icon"
                            aria-label="Open documentation navigation"
                            className="size-11 rounded-md shadow-none"
                        >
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
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                            </div>
                            {renderSidebarContent(true)}
                        </div>
                    </SheetContent>
                </Sheet>
            </div>

            {/* Main Content */}
            <main className="min-w-0 flex-1 overflow-x-hidden py-6 lg:py-8 lg:pl-12">
                <div className="mb-8 flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3">
                    <span className="led led-idle mt-2" aria-hidden="true" />
                    <p className="text-sm leading-6 text-muted-foreground">
                        For the most up-to-date API reference and interactive testing, check the <Link href="/swagger" className="font-medium text-primary underline underline-offset-4 hover:text-primary/80">Swagger UI</Link> or the <Link href="/dashboard/api-docs" className="font-medium text-primary underline underline-offset-4 hover:text-primary/80">Dashboard API Docs</Link>.
                    </p>
                </div>

                <article className="max-w-[68ch] break-words text-sm leading-7 text-foreground">
                    <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                            h1: ({ node, ...props }) => <h1 {...props} className="mt-8 text-xl font-semibold first:mt-0" />,
                            h2: ({ node, ...props }) => {
                                const id = props.children?.toString().toLowerCase().replace(/[^\w]+/g, '-') || '';
                                return <h2 id={id} {...props} className="mt-10 scroll-mt-24 border-b border-border pb-2 text-base font-semibold first:mt-0" />;
                            },
                            h3: ({ node, ...props }) => {
                                const id = props.children?.toString().toLowerCase().replace(/[^\w]+/g, '-') || '';
                                return <h3 id={id} {...props} className="mt-6 scroll-mt-24 text-sm font-semibold" />;
                            },
                            h4: ({ node, ...props }) => <h4 {...props} className="mt-4 text-sm font-medium" />,
                            p: ({ node, ...props }) => <p {...props} className="mt-3 leading-7" />,
                            ul: ({ node, ...props }) => <ul {...props} className="mt-3 list-disc space-y-1.5 pl-5" />,
                            ol: ({ node, ...props }) => <ol {...props} className="mt-3 list-decimal space-y-1.5 pl-5" />,
                            li: ({ node, ...props }) => <li {...props} className="leading-7" />,
                            a: ({ node, ...props }) => <a {...props} className="text-primary underline underline-offset-4 hover:text-primary/80" />,
                            strong: ({ node, ...props }) => <strong {...props} className="font-medium" />,
                            blockquote: ({ node, ...props }) => <blockquote {...props} className="mt-4 border-l-2 border-border pl-4 text-muted-foreground" />,
                            hr: ({ node, ...props }) => <hr {...props} className="my-8 border-border" />,
                            code: ({ node, className, children, ...props }: any) => {
                                const match = /language-(\w+)/.exec(className || '');
                                const codeStr = String(children).replace(/\n$/, '');
                                return match ? (
                                    <div className="my-6 overflow-hidden rounded-lg border border-border bg-card">
                                        <div className="flex items-center justify-between border-b border-border bg-muted/50 px-3 py-1.5">
                                            <span className="font-mono text-xs text-muted-foreground">{match[1]}</span>
                                            <CopyButton code={codeStr} />
                                        </div>
                                        <pre className="styled-scrollbar overflow-x-auto p-4 text-xs leading-6 text-foreground">
                                            <code className="font-mono">{codeStr}</code>
                                        </pre>
                                    </div>
                                ) : (
                                    <code className="rounded-sm border border-border bg-muted px-1 py-0.5 font-mono text-[13px] break-all" {...props}>
                                        {children}
                                    </code>
                                );
                            },
                            pre: ({ children }) => <>{children}</>,
                            table: ({ node, ...props }) => (
                                <div className="styled-scrollbar my-6 overflow-x-auto rounded-lg border border-border">
                                    <table {...props} className="min-w-full divide-y divide-border text-sm" />
                                </div>
                            ),
                            thead: ({ node, ...props }) => <thead {...props} className="bg-muted/50" />,
                            tr: ({ node, ...props }) => <tr {...props} className="border-t border-border" />,
                            th: ({ node, ...props }) => <th {...props} className="px-3 py-2.5 text-left text-xs font-medium text-muted-foreground" />,
                            td: ({ node, ...props }) => <td {...props} className="whitespace-normal break-words px-3 py-2.5 align-top text-sm text-foreground" />
                        }}
                    >
                        {content}
                    </ReactMarkdown>
                </article>

                <footer className="mt-16 border-t border-border pt-6 text-xs text-muted-foreground">
                    <p>© {new Date().getFullYear()} WA-AKG. Released under MIT.</p>
                </footer>
            </main>
        </div>
    );
}
