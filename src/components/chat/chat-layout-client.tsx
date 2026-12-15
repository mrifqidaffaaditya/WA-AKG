"use client";

import { useState, useEffect } from "react";
import { ChatList } from "./chat-list";
import { ChatWindow } from "./chat-window";
import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

interface ChatLayoutClientProps {
    sessionId: string;
    initialJid?: string;
}

interface SelectedChat {
    jid: string;
    name?: string;
}

export function ChatLayoutClient({ sessionId, initialJid }: ChatLayoutClientProps) {
    const t = useTranslations("chat");
    const [selectedChat, setSelectedChat] = useState<SelectedChat | null>(
        initialJid ? { jid: initialJid } : null
    );

    // Sync selected chat to URL pathname
    useEffect(() => {
        if (typeof window === "undefined") return;
        const base = "/dashboard/chat";
        if (selectedChat) {
            const jidSlug = selectedChat.jid.endsWith("@s.whatsapp.net")
                ? selectedChat.jid.split("@")[0]
                : encodeURIComponent(selectedChat.jid);
            const newPath = `${base}/${jidSlug}`;
            if (window.location.pathname !== newPath) {
                window.history.replaceState(null, "", newPath);
            }
        } else {
            if (window.location.pathname !== base) {
                window.history.replaceState(null, "", base);
            }
        }
    }, [selectedChat]);

    // Handle browser back/forward
    useEffect(() => {
        const handlePopState = () => {
            const path = window.location.pathname;
            if (path.startsWith("/dashboard/chat/")) {
                const rawParam = decodeURIComponent(path.replace("/dashboard/chat/", ""));
                if (rawParam.includes("@")) {
                    setSelectedChat({ jid: rawParam });
                } else if (rawParam.length >= 16 && rawParam.startsWith("120363")) {
                    setSelectedChat({ jid: `${rawParam}@g.us` });
                } else {
                    let clean = rawParam.replace(/\D/g, "");
                    if (clean.startsWith("0")) clean = "62" + clean.substring(1);
                    setSelectedChat({ jid: `${clean}@s.whatsapp.net` });
                }
            } else {
                setSelectedChat(null);
            }
        };
        window.addEventListener("popstate", handlePopState);
        return () => window.removeEventListener("popstate", handlePopState);
    }, []);

    const handleSelectChat = (jid: string, name?: string) => {
        setSelectedChat({ jid, name });
    };

    const handleBack = () => {
        setSelectedChat(null);
        if (typeof window !== "undefined") {
            window.history.replaceState(null, "", "/dashboard/chat");
        }
    };

    return (
        // Outer: flex row, full height, overflow hidden — containment chain root
        <div className="flex h-full w-full min-h-0 overflow-hidden bg-background md:rounded-xl md:border md:border-border/40 md:shadow-sm">
            {/* Chat List Panel */}
            <div className={`w-full min-h-0 shrink-0 flex-col overflow-hidden md:flex md:w-80 lg:w-[340px] md:border-r md:border-border/40
                ${selectedChat ? "hidden md:flex" : "flex"}`}
            >
                {/* Inner flex-col: header fixed + virtuoso fills rest */}
                <ChatList
                    sessionId={sessionId}
                    onSelectChat={handleSelectChat}
                    selectedJid={selectedChat?.jid}
                />
            </div>

            {/* Chat Window Panel */}
            <div className={`flex-1 min-w-0 min-h-0 flex-col overflow-hidden
                ${!selectedChat ? "hidden md:flex" : "flex"}`}
            >
                {selectedChat ? (
                    <ChatWindow
                        sessionId={sessionId}
                        jid={selectedChat.jid}
                        name={selectedChat.name}
                        onBack={handleBack}
                    />
                ) : (
                    <div className="flex-1 flex items-center justify-center min-w-0 min-h-0">
                        <div className="text-center p-6">
                            <div className="h-16 w-16 rounded-2xl bg-muted/50 flex items-center justify-center mx-auto mb-4">
                                <MessageCircle className="h-8 w-8 text-muted-foreground/40" />
                            </div>
                            <p className="text-sm text-muted-foreground">
                                {t("selectChat")}
                            </p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}
