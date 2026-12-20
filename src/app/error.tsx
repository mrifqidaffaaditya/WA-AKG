'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { RotateCcw, Home, ChevronRight, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [showDetails, setShowDetails] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    console.error('Application runtime error boundary caught:', error);
  }, [error]);

  if (!mounted) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 min-h-[80vh]" suppressHydrationWarning>
        <div className="w-6 h-6 rounded-full border-2 border-border border-t-destructive animate-spin" suppressHydrationWarning />
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center p-4 sm:p-6 md:p-8 min-h-[80vh] w-full" suppressHydrationWarning>
      <div className="w-full max-w-md bg-card border border-border rounded-lg p-6 sm:p-8 flex flex-col" suppressHydrationWarning>
        <div className="flex items-center gap-2 mb-4" suppressHydrationWarning>
          <span className="led led-error" aria-hidden="true" suppressHydrationWarning />
          <span className="font-mono text-3xl sm:text-4xl font-semibold tnum tracking-tight text-destructive" suppressHydrationWarning>500</span>
        </div>

        <div className="mb-6 w-full" suppressHydrationWarning>
          <h1 className="text-xl font-semibold text-foreground mb-2" suppressHydrationWarning>
            Terjadi kesalahan
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed" suppressHydrationWarning>
            Aplikasi gagal menyelesaikan permintaan ini. Coba lagi, atau kembali ke dashboard bila masih gagal.
          </p>
        </div>

        <div className="w-full flex flex-col sm:flex-row gap-2 mb-6" suppressHydrationWarning>
          <Button
            onClick={() => reset()}
            variant="outline"
            className="w-full flex-1 h-11 gap-2"
          >
            <RotateCcw className="size-4" />
            <span>Coba lagi</span>
          </Button>
          <Button asChild variant="default" className="w-full flex-1 h-11 gap-2">
            <Link href="/dashboard">
              <Home className="size-4" />
              <span>Dashboard</span>
            </Link>
          </Button>
        </div>

        <div className="w-full border-t border-border pt-4" suppressHydrationWarning>
          <button
            onClick={() => setShowDetails(!showDetails)}
            className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors w-full py-1.5"
          >
            {showDetails ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            <span>{showDetails ? 'Sembunyikan detail teknis' : 'Lihat detail teknis'}</span>
          </button>

          {showDetails && (
            <div className="mt-3 p-3 bg-muted rounded-md border border-border text-left space-y-2 max-h-56 overflow-y-auto font-mono text-[11px] leading-relaxed break-all text-muted-foreground styled-scrollbar" suppressHydrationWarning>
              <div suppressHydrationWarning>
                <span className="font-semibold text-foreground">Message:</span> {error.message || 'Unknown runtime error'}
              </div>
              {error.digest && (
                <div suppressHydrationWarning>
                  <span className="font-semibold text-foreground">Digest ID:</span> {error.digest}
                </div>
              )}
              {error.stack && (
                <div className="whitespace-pre-wrap mt-2 pt-2 border-t border-border" suppressHydrationWarning>
                  {error.stack}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
