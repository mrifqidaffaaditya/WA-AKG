'use client';

import { useMemo, useState, Suspense } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Button } from "@/components/ui/button"
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form"
import { Input } from "@/components/ui/input"
import { Loader2 } from "lucide-react";
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { LanguageSwitcher } from '@/components/language-switcher';
import { safeCallbackUrl } from "@/lib/redirect-guard";

type LoginValues = { email: string; password: string };

function LoginForm() {
  const t = useTranslations('auth');
  const formSchema = useMemo(() => z.object({
    email: z.string().email(t('invalidEmail')),
    password: z.string().min(1, t('login.passwordRequired')),
  }), [t]);
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeCallbackUrl(searchParams.get('callbackUrl'));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const form = useForm<LoginValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginValues) {
    setLoading(true);
    setError(null);
    try {
      const result = await signIn('credentials', {
        redirect: false,
        email: values.email,
        password: values.password,
      });

      if (result?.error) {
        setError(t('login.invalidCredentials'));
      } else {
        window.location.href = callbackUrl;
        router.refresh();
      }
    } catch (err) {
      setError(t('unexpectedError'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="led led-live" aria-hidden="true" />
            <span className="text-sm font-semibold">WA-AKG</span>
          </Link>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center sm:py-16">
        <div className="w-full max-w-[400px]">
          <div className="mb-6">
            <h1 className="text-xl font-semibold">{t('login.title')}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {t('login.subtitle', { appName: 'WA-AKG' })}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-card p-5 sm:p-6">
            {error && (
              <div
                role="alert"
                className="mb-5 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
              >
                <span className="led led-error mt-1.5" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('email')}</FormLabel>
                      <FormControl>
                        <Input
                          type="email"
                          autoComplete="email"
                          placeholder={t('emailPlaceholder')}
                          className="h-11 rounded-md px-3 shadow-none"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('password')}</FormLabel>
                      <FormControl>
                        <Input
                          type="password"
                          autoComplete="current-password"
                          placeholder="••••••••"
                          className="h-11 rounded-md px-3 shadow-none"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Button
                  type="submit"
                  className="mt-2 h-11 w-full rounded-md shadow-none transition-colors duration-150"
                  disabled={loading}
                >
                  {loading ? (
                    <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('login.submitting')}</>
                  ) : (
                    <>{t('login.submit')}</>
                  )}
                </Button>
              </form>
            </Form>
          </div>

          <p className="mt-6 text-sm text-muted-foreground">
            {t('login.noAccount')}{" "}
            <Link
              href="/auth/register"
              className="font-medium text-primary underline underline-offset-4 transition-colors duration-150 hover:text-primary/80"
            >
              {t('login.createAccount')}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={
      <div
        role="status"
        aria-label="Loading"
        className="flex min-h-screen items-center justify-center bg-background"
      >
        <Loader2 className="size-5 animate-spin text-primary" aria-hidden="true" />
      </div>
    }>
      <LoginForm />
    </Suspense>
  );
}
