import { auth } from "@/lib/auth";
import { SessionManager } from "@/components/dashboard/session-manager";
import { getTranslations } from "next-intl/server";

export default async function SessionsPage() {
    const session = await auth();
    const t = await getTranslations("sessions");

    return (
        <div className="space-y-4 sm:space-y-6">
            <div className="min-w-0">
                <h1 className="text-xl font-semibold text-foreground">{t("title")}</h1>
                <p className="mt-1 text-sm text-muted-foreground">{t("activeDescription")}</p>
            </div>
            <SessionManager user={session?.user} />
        </div>
    );
}
