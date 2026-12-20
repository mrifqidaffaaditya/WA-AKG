import fs from 'fs';
import path from 'path';
import Link from 'next/link';
import { DocsNav, type TocSection } from './docs-nav';
import { renderDocsHtml } from './render-markdown';
import { CopyEnhancer } from './copy-enhancer';

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'https://wa-akg.app';

export const metadata = {
    title: 'API Documentation - WA-AKG',
    description: 'Complete API reference for WA-AKG WhatsApp Gateway. Includes endpoints for messaging, groups, contacts, media, and webhooks.',
    alternates: {
        canonical: '/docs',
    },
    openGraph: {
        title: 'API Documentation - WA-AKG',
        description: 'Complete API reference for WA-AKG WhatsApp Gateway.',
        type: 'website',
        url: `${APP_URL}/docs`,
        images: [{ url: '/og-image.png', width: 1200, height: 630, alt: 'WA-AKG API Documentation' }],
    },
    twitter: {
        card: 'summary_large_image',
        title: 'API Documentation - WA-AKG',
        description: 'Complete API reference for WA-AKG WhatsApp Gateway.',
        images: ['/og-image.png'],
    },
};

function buildToc(content: string): TocSection[] {
    const toc: TocSection[] = [];
    let currentSection: TocSection | null = null;

    content.split('\n').forEach(line => {
        if (line.startsWith('## ')) {
            const text = line.replace(/^## /, '').trim();
            if (currentSection) toc.push(currentSection);
            currentSection = { title: text, id: text.toLowerCase().replace(/[^\w]+/g, '-'), items: [] };
        } else if (line.startsWith('### ') && currentSection) {
            const text = line.replace(/^### /, '').trim();
            currentSection.items.push({ text, id: text.toLowerCase().replace(/[^\w]+/g, '-') });
        }
    });
    if (currentSection) toc.push(currentSection);
    return toc;
}

function loadDocs() {
    const filePath = path.join(process.cwd(), 'docs', 'API_DOCUMENTATION.md');
    const packagePath = path.join(process.cwd(), 'package.json');
    let content = '';
    let version = 'v1.0.0';

    try {
        content = fs.readFileSync(filePath, 'utf8');
        content = content.replace(/\\(\[)/g, '$1').replace(/\\(])/g, '$1');
        version = `v${JSON.parse(fs.readFileSync(packagePath, 'utf8')).version}`;
    } catch (err) {
        content = '# Error\n\nCould not load documentation file.';
        console.error("Error loading docs:", err);
    }

    return { version, toc: buildToc(content), html: renderDocsHtml(content) };
}

export default async function PublicDocsPage() {
    const { version, toc, html } = loadDocs();

    return (
        <div className="flex min-h-screen flex-col bg-background">
            {/* Header */}
            <header className="sticky top-0 z-30 border-b border-border bg-background">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
                    <div className="flex items-center gap-3">
                        <Link
                            href="/"
                            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span className="led led-live" aria-hidden="true" />
                            <span className="text-sm font-semibold">WA-AKG</span>
                        </Link>
                        <span className="hidden font-mono tnum text-xs text-muted-foreground sm:inline">{version}</span>
                    </div>
                    <nav className="flex items-center gap-1" aria-label="Documentation links">
                        <Link
                            href="/swagger"
                            className="inline-flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
                        >
                            Swagger UI
                        </Link>
                        <Link
                            href="/dashboard"
                            className="inline-flex h-11 items-center rounded-md bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary/90"
                        >
                            Dashboard
                        </Link>
                    </nav>
                </div>
            </header>

            <div className="relative mx-auto flex w-full max-w-7xl flex-1 items-start px-4 sm:px-6 lg:px-8">
                <DocsNav toc={toc} />

                <main className="min-w-0 flex-1 overflow-x-hidden py-6 lg:py-8 lg:pl-12">
                    <div className="mb-8 flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3">
                        <span className="led led-idle mt-2" aria-hidden="true" />
                        <p className="text-sm leading-6 text-muted-foreground">
                            For the most up-to-date API reference and interactive testing, check the <Link href="/swagger" className="font-medium text-primary underline underline-offset-4 hover:text-primary/80">Swagger UI</Link> or the <Link href="/dashboard/api-docs" className="font-medium text-primary underline underline-offset-4 hover:text-primary/80">Dashboard API Docs</Link>.
                        </p>
                    </div>

                    <article
                        className="docs-content max-w-[68ch] break-words text-sm leading-7 text-foreground"
                        dangerouslySetInnerHTML={{ __html: html }}
                    />
                    <CopyEnhancer />

                    <footer className="mt-16 border-t border-border pt-6 text-xs text-muted-foreground">
                        <p>© {new Date().getFullYear()} WA-AKG. Released under MIT.</p>
                    </footer>
                </main>
            </div>
        </div>
    );
}