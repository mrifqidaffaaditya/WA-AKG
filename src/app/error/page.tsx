'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { ArrowLeft, Home } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorConfig {
  title: string;
  subtitle: string;
  description: string;
  tone: 'warn' | 'error' | 'idle';
}

const ERROR_CONFIGS: Record<string, ErrorConfig> = {
  '400': {
    title: '400',
    subtitle: 'Permintaan Tidak Valid',
    description: 'Server tidak dapat memproses permintaan Anda karena format yang tidak valid.',
    tone: 'warn',
  },
  '401': {
    title: '401',
    subtitle: 'Akses Ditolak',
    description: 'Anda harus masuk (login) terlebih dahulu untuk mengakses halaman ini.',
    tone: 'error',
  },
  '403': {
    title: '403',
    subtitle: 'Akses Terlarang',
    description: 'Anda tidak memiliki izin yang cukup untuk mengakses halaman atau sumber daya ini.',
    tone: 'error',
  },
  '429': {
    title: '429',
    subtitle: 'Terlalu Banyak Permintaan',
    description: 'Batas permintaan terlampaui. Harap tunggu beberapa saat sebelum mencoba lagi.',
    tone: 'warn',
  },
  '500': {
    title: '500',
    subtitle: 'Kesalahan Server',
    description: 'Terjadi kesalahan tak terduga pada server saat memproses permintaan Anda.',
    tone: 'error',
  },
};

const TONE_CLASS: Record<ErrorConfig['tone'], string> = {
  warn: 'led led-warn',
  error: 'led led-error',
  idle: 'led led-idle',
};

function ErrorContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const code = searchParams.get('code') || '500';
  const customMessage = searchParams.get('message');

  useEffect(() => {
    setMounted(true);
  }, []);

  const config = ERROR_CONFIGS[code] || {
    title: code,
    subtitle: 'Terjadi Kesalahan',
    description: customMessage || 'Terjadi kesalahan atau kendala tak terduga pada aplikasi.',
    tone: 'idle' as const,
  };

  if (!mounted) {
    return (
      <div className="flex min-h-[80vh] flex-1 items-center justify-center p-4" suppressHydrationWarning>
        <div
          role="status"
          aria-label="Memuat"
          className="size-5 animate-spin rounded-full border-2 border-border border-t-primary"
          suppressHydrationWarning
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-[80vh] w-full flex-1 items-center justify-center px-4 py-12" suppressHydrationWarning>
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 sm:p-8" suppressHydrationWarning>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className={TONE_CLASS[config.tone]} aria-hidden="true" />
          <span>Kode {config.title}</span>
        </div>

        <h1 className="mt-4 font-mono tnum text-5xl font-semibold" suppressHydrationWarning>
          {config.title}
        </h1>
        <h2 className="mt-3 text-xl font-semibold" suppressHydrationWarning>
          {config.subtitle}
        </h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground" suppressHydrationWarning>
          {customMessage || config.description}
        </p>

        <div className="mt-8 flex flex-col gap-2 sm:flex-row" suppressHydrationWarning>
          <Button
            onClick={() => router.back()}
            variant="outline"
            className="h-11 w-full flex-1 rounded-md shadow-none transition-colors duration-150"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Kembali</span>
          </Button>
          <Button
            asChild
            className="h-11 w-full flex-1 rounded-md shadow-none transition-colors duration-150"
          >
            <Link href="/dashboard">
              <Home className="size-4" aria-hidden="true" />
              <span>Beranda</span>
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function GenericErrorPage() {
  return (
    <Suspense fallback={
      <div className="flex min-h-[80vh] flex-1 items-center justify-center p-4" suppressHydrationWarning>
        <div
          role="status"
          aria-label="Memuat"
          className="size-5 animate-spin rounded-full border-2 border-border border-t-primary"
          suppressHydrationWarning
        />
      </div>
    }>
      <ErrorContent />
    </Suspense>
  );
}
