'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return (
      <div className="flex-1 flex items-center justify-center p-4 min-h-[80vh]" suppressHydrationWarning>
        <div className="w-6 h-6 rounded-full border-2 border-border border-t-primary animate-spin" suppressHydrationWarning />
      </div>
    );
  }

  return (
    <div className="flex-1 flex items-center justify-center p-4 sm:p-6 md:p-8 min-h-[80vh] w-full" suppressHydrationWarning>
      <div className="w-full max-w-md bg-card border border-border rounded-lg p-6 sm:p-8 flex flex-col items-center" suppressHydrationWarning>
        <div className="flex items-center gap-2 mb-6" suppressHydrationWarning>
          <span className="led led-idle" aria-hidden="true" suppressHydrationWarning />
          <span className="font-mono text-5xl sm:text-6xl font-semibold tnum tracking-tight text-foreground" suppressHydrationWarning>404</span>
        </div>

        <div className="text-center mb-8 w-full" suppressHydrationWarning>
          <h1 className="text-xl font-semibold text-foreground mb-2" suppressHydrationWarning>
            Halaman tidak ditemukan
          </h1>
          <p className="text-sm text-muted-foreground leading-relaxed max-w-sm mx-auto" suppressHydrationWarning>
            Halaman yang Anda cari tidak ada, sudah dipindahkan, atau alamatnya salah ketik.
          </p>
        </div>

        <div className="w-full flex flex-col sm:flex-row gap-2" suppressHydrationWarning>
          <Button
            onClick={() => router.back()}
            variant="outline"
            className="w-full flex-1 h-11 gap-2"
          >
            <ArrowLeft className="size-4" />
            <span>Kembali</span>
          </Button>
          <Button asChild variant="default" className="w-full flex-1 h-11 gap-2">
            <Link href="/dashboard">
              <Home className="size-4" />
              <span>Beranda</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
