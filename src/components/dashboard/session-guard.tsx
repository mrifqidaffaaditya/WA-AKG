"use client";

import { useSession } from "./session-provider";
import { Loader2 } from "lucide-react";
import { ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";

export function SessionGuard({ children }: { children: ReactNode }) {
    const { sessionId, loading, sessions } = useSession();
    const t = useTranslations("sessions.guard");

    if (loading) {
        return (
            <div className="flex h-full items-center justify-center gap-2 p-8 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                {t("loading")}
            </div>
        );
    }

    if (!sessionId) {
        return (
            <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <div className="w-full max-w-md rounded-lg border border-border bg-card p-6">
                    <span className="mb-3 flex justify-center" aria-hidden="true">
                        <span className="led led-idle" />
                    </span>
                    <h2 className="text-base font-semibold text-foreground">{t("noActiveTitle")}</h2>
                    <p className="mt-1 text-sm text-muted-foreground">{t("noActiveDescription")}</p>

                    {sessions.length === 0 && (
                        <div className="mt-4 flex flex-col items-center gap-2">
                            <p className="text-xs text-muted-foreground">{t("noSessionsYet")}</p>
                            <Button asChild variant="outline" className="h-11 rounded-md shadow-none sm:h-9">
                                <Link href="/dashboard/sessions">{t("createSession")}</Link>
                            </Button>
                        </div>
                    )}
                </div>
            </div>
        );
    }

    return <>{children}</>;
}
