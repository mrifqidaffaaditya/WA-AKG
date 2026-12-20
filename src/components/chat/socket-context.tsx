"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";

type SocketContextValue = {
    /** The live socket instance, or null until it has been created. */
    socket: Socket | null;
    /** True once the socket is connected and authenticated. */
    connected: boolean;
    getSocket: () => Socket | null;
    /** Join a session room. Safe to call before the socket is connected. */
    joinSession: (sessionId: string) => void;
};

const SocketContext = createContext<SocketContextValue>({
    socket: null,
    connected: false,
    getSocket: () => null,
    joinSession: () => { },
});

export function useSocket() {
    return useContext(SocketContext);
}

export function SocketProvider({ children }: { children: React.ReactNode }) {
    const socketRef = useRef<Socket | null>(null);
    const [socket, setSocket] = useState<Socket | null>(null);
    const [connected, setConnected] = useState(false);

    // Session rooms this client wants to be in. Kept across reconnects because
    // Socket.IO rooms are lost whenever the transport reconnects.
    const desiredSessionsRef = useRef<Set<string>>(new Set());
    const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const reconnectAttemptRef = useRef(0);

    useEffect(() => {
        const instance = io({
            path: "/api/socket/io",
            addTrailingSlash: false,
            transports: ["websocket", "polling"],
            reconnection: true,
            reconnectionAttempts: Infinity,
        });

        const joinDesiredSessions = () => {
            for (const sessionId of desiredSessionsRef.current) {
                instance.emit("join-session", sessionId);
            }
        };

        const clearReconnectTimer = () => {
            if (reconnectTimerRef.current) {
                clearTimeout(reconnectTimerRef.current);
                reconnectTimerRef.current = null;
            }
        };

        instance.on("connect", () => {
            clearReconnectTimer();
            reconnectAttemptRef.current = 0;
            setConnected(true);
            joinDesiredSessions();
        });

        instance.on("disconnect", () => {
            setConnected(false);
        });

        // Socket.IO does not auto-retry after a middleware/auth error. Retry
        // with backoff so a renewed login cookie (or a transient failure) can
        // recover without forcing the user to reload the page.
        instance.on("connect_error", (err) => {
            setConnected(false);
            if (reconnectTimerRef.current) return;

            const attempt = reconnectAttemptRef.current++;
            const delay = Math.min(30_000, 1000 * Math.pow(2, Math.min(attempt, 5)));
            console.warn(`Socket connect_error (${err?.message || "unknown"}); retrying in ${delay}ms`);
            reconnectTimerRef.current = setTimeout(() => {
                reconnectTimerRef.current = null;
                if (!instance.connected) instance.connect();
            }, delay);
        });

        socketRef.current = instance;
        setSocket(instance);

        return () => {
            clearReconnectTimer();
            instance.removeAllListeners();
            instance.disconnect();
            socketRef.current = null;
            setSocket(null);
            setConnected(false);
        };
    }, []);

    const getSocket = useCallback(() => socketRef.current, []);

    const joinSession = useCallback((sessionId: string) => {
        if (!sessionId) return;
        desiredSessionsRef.current.add(sessionId);

        // Emit immediately when connected; otherwise the connect handler will
        // join it as soon as the socket is ready. This removes the old race
        // where components mounted before the socket existed never joined.
        const current = socketRef.current;
        if (current?.connected) {
            current.emit("join-session", sessionId);
        }
    }, []);

    return (
        <SocketContext.Provider value={{ socket, connected, getSocket, joinSession }}>
            {children}
        </SocketContext.Provider>
    );
}
