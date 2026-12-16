"use client";

import { useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import SwaggerUI from "swagger-ui-react";
import "swagger-ui-react/swagger-ui.css";
import { ArrowLeft, Loader2 } from "lucide-react";

// Suppress third-party legacy lifecycle warnings from swagger-ui-react (ModelCollapse)
if (typeof window !== "undefined") {
    const isModelCollapseWarning = (...args: any[]): boolean => {
        const fullMessage = args
            .map(arg => {
                if (typeof arg === "string") return arg;
                if (typeof arg === "object") {
                    try { return JSON.stringify(arg); } catch { return String(arg); }
                }
                return String(arg);
            })
            .join(" ");
        return (
            fullMessage.includes("ModelCollapse") &&
            (fullMessage.includes("UNSAFE_componentWillReceiveProps") || fullMessage.includes("unsafe-component-lifecycles"))
        );
    };

    const originalError = console.error;
    console.error = (...args: any[]) => {
        if (isModelCollapseWarning(...args)) return;
        originalError.apply(console, args);
    };

    const originalWarn = console.warn;
    console.warn = (...args: any[]) => {
        if (isModelCollapseWarning(...args)) return;
        originalWarn.apply(console, args);
    };
}

export default function SwaggerPage() {
    const { data: session, status } = useSession();
    const router = useRouter();

    useEffect(() => {
        if (status === "unauthenticated" || (status === "authenticated" && !session?.user)) {
            router.push("/auth/login?callbackUrl=/swagger");
        }
    }, [status, session, router]);

    if (status === "loading") {
        return (
            <div className="flex items-center justify-center min-h-[60vh] gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Loading API Documentation...
            </div>
        );
    }

    if (status === "unauthenticated" || !session?.user) {
        return null;
    }

    return (
        <div className="min-h-screen bg-background">
            <header className="bg-background border-b border-border">
                <div className="max-w-6xl mx-auto px-3 sm:px-6 h-14 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 min-w-0">
                        <Link
                            href="/dashboard"
                            className="inline-flex items-center gap-1.5 h-11 sm:h-9 px-2 rounded-md text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors duration-150 shrink-0"
                            aria-label="Dashboard"
                        >
                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                            <span className="hidden sm:inline">Dashboard</span>
                        </Link>
                        <span className="h-5 w-px bg-border shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                            <h1 className="text-sm sm:text-base font-semibold text-foreground truncate">
                                WA-AKG API Documentation
                            </h1>
                            <p className="hidden sm:block text-xs text-muted-foreground truncate">
                                Interactive API specifications &amp; testing playground
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        <span className="hidden sm:inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground max-w-[260px] truncate">
                            {session.user.email}
                            <span className="text-border">/</span>
                            {session.user.role || "USER"}
                        </span>
                        <Link
                            href="/dashboard/api-docs"
                            className="inline-flex items-center h-11 sm:h-9 px-3 rounded-md border border-border bg-card text-xs text-foreground hover:bg-muted transition-colors duration-150"
                        >
                            Overview
                        </Link>
                    </div>
                </div>
            </header>

            {/* Swagger UI ships a light stylesheet only, so the widget keeps its white surface
                inside the flat token frame instead of being restyled. */}
            <main className="max-w-6xl mx-auto py-4 px-3 sm:px-6">
                <div className="border border-border rounded-lg bg-white overflow-x-auto px-3 sm:px-5 py-3">
                    <SwaggerUI url="/api/docs" />
                </div>
            </main>
        </div>
    );
}
