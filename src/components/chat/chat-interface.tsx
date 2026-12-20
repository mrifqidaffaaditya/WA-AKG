"use client";

import { ChatLayoutClient } from "./chat-layout-client";
import { useTranslations } from "next-intl";

interface ChatInterfaceProps {
    sessionId: string | null;
}

export function ChatInterface({ sessionId }: ChatInterfaceProps) {
    const t = useTranslations("chat");

    if (!sessionId) {
        return (
            <div className="flex h-full items-center justify-center p-8 text-center text-muted-foreground">
                {t("noActiveSession")}
            </div>
        );
    }

    return <ChatLayoutClient key={sessionId} sessionId={sessionId} />;
}

