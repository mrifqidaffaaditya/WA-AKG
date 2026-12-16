'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import '@/app/globals.css';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background text-foreground antialiased flex items-center justify-center p-4 sm:p-6 md:p-8" suppressHydrationWarning>
        <div className="w-full max-w-md bg-card border border-border rounded-lg p-6 sm:p-8 flex flex-col" suppressHydrationWarning>
          <div className="flex items-center gap-2 mb-4" suppressHydrationWarning>
            <span className="led led-error" aria-hidden="true" suppressHydrationWarning />
            <span className="font-mono text-2xl font-semibold tracking-tight text-destructive" suppressHydrationWarning>Fatal error</span>
          </div>

          <h1 className="text-lg font-semibold text-foreground mb-2" suppressHydrationWarning>
            Sistem gagal memuat aplikasi
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed mb-6" suppressHydrationWarning>
            Terjadi kesalahan pada konfigurasi dasar. Muat ulang aplikasi untuk mencoba lagi.
          </p>

          <button
            onClick={() => reset()}
            className="w-full flex items-center justify-center gap-2 h-11 bg-destructive hover:bg-destructive/90 text-destructive-foreground font-medium rounded-md transition-colors duration-150"
          >
            <RotateCcw className="size-4" />
            <span>Muat ulang aplikasi</span>
          </button>

          {error.digest && (
            <div className="mt-4 text-[11px] text-muted-foreground font-mono bg-muted p-2.5 rounded-md border border-border w-full text-center break-all" suppressHydrationWarning>
              Digest ID: {error.digest}
            </div>
          )}
        </div>
      </body>
    </html>
  );
}
