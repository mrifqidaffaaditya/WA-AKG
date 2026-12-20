import fs from 'fs';
import path from 'path';
import Link from 'next/link';
import { DocsClient } from './docs-client';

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

// Interface for Nested TOC
export interface TocItem {
    text: string;
    id: string;
}

export interface TocSection {
    title: string;
    id: string;
    items: TocItem[];
}

export default async function PublicDocsPage() {
    const filePath = path.join(process.cwd(), 'docs', 'API_DOCUMENTATION.md');
    const packagePath = path.join(process.cwd(), 'package.json');
    let content = '';
    let version = 'v1.0.0';

    try {
        content = fs.readFileSync(filePath, 'utf8');
        // Strip extraneous backslash escapes used for markdown brackets
        content = content.replace(/\\(\[)/g, '$1').replace(/\\(])/g, '$1');
        const packageJson = JSON.parse(fs.readFileSync(packagePath, 'utf8'));
        version = `v${packageJson.version}`;
    } catch (err) {
        content = '# Error\n\nCould not load documentation file.';
        console.error("Error loading docs:", err);
    }

    // Nested TOC Generation
    const toc: TocSection[] = [];
    let currentSection: TocSection | null = null;

    content.split('\n').forEach(line => {
        if (line.startsWith('## ')) {
            // H2 - New Section
            const text = line.replace(/^## /, '').trim();
            const id = text.toLowerCase().replace(/[^\w]+/g, '-');

            // If we have a current section, push it to toc
            if (currentSection) {
                toc.push(currentSection);
            }

            currentSection = {
                title: text,
                id: id,
                items: []
            };
        } else if (line.startsWith('### ') && currentSection) {
            // H3 - Item in current section
            const text = line.replace(/^### /, '').trim();
            const id = text.toLowerCase().replace(/[^\w]+/g, '-');
            currentSection.items.push({ text, id });
        }
    });

    // Push the last section if exists
    if (currentSection) {
        toc.push(currentSection);
    }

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

            <DocsClient content={content} toc={toc} />
        </div>
    );
}