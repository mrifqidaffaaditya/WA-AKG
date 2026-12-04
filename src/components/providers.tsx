"use client";

import { SessionProvider } from "next-auth/react";

export function Providers({ children }: { children: React.ReactNode }) {
  // SocketProvider lives inside the dashboard layout on purpose: creating the
  // socket on public pages (login) produced unauthenticated connections that
  // never recovered after sign-in, so realtime updates only worked after a
  // manual reload/relogin.
  return (
    <SessionProvider>
      {children}
    </SessionProvider>
  );
}
