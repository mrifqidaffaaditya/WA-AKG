'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useRouter } from 'next/navigation';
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

type RegisterValues = { name: string; email: string; password: string; confirmPassword: string };

export default function RegisterPage() {
    const t = useTranslations('auth');
    const formSchema = useMemo(() => z.object({
        name: z.string().min(2, t('register.nameMin', { min: 2 })),
        email: z.string().email(t('invalidEmail')),
        password: z.string().min(6, t('register.passwordMin', { min: 6 })),
        confirmPassword: z.string()
    }).refine((data) => data.password === data.confirmPassword, {
        message: t('register.passwordMismatch'),
        path: ["confirmPassword"],
    }), [t]);
    const router = useRouter();
    const [error, setError] = useState<string | null>(null);
    const [success, setSuccess] = useState(false);
    const [loading, setLoading] = useState(false);

    const form = useForm<RegisterValues>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            name: "",
            email: "",
            password: "",
            confirmPassword: ""
        },
    });

    async function onSubmit(values: RegisterValues) {
        setLoading(true);
        setError(null);
        try {
            const response = await fetch('/api/auth/register', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    name: values.name,
                    email: values.email,
                    password: values.password,
                }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.error || t('register.failed'));
            }

            setSuccess(true);
            setTimeout(() => {
                router.push('/auth/login');
            }, 2000);

        } catch (err: any) {
            setError(err.message || t('unexpectedError'));
        } finally {
            setLoading(false);
        }
    }

    if (success) {
        return (
            <div className="flex min-h-screen flex-col bg-background">
                <header className="border-b border-border">
                    <div className="mx-auto flex h-16 max-w-6xl items-center px-4 sm:px-6">
                        <Link
                            href="/"
                            className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span className="led led-live" aria-hidden="true" />
                            <span className="text-sm font-semibold">WA-AKG</span>
                        </Link>
                    </div>
                </header>
                <main className="flex flex-1 items-center justify-center px-4 py-16">
                    <div className="w-full max-w-[400px] rounded-lg border border-border bg-card p-6 text-center sm:p-8">
                        <div className="flex items-center justify-center gap-2">
                            <span className="led led-live" aria-hidden="true" />
                            <h1 className="text-xl font-semibold">{t('register.successTitle')}</h1>
                        </div>
                        <p className="mt-2 text-sm text-muted-foreground">
                            {t('register.successDescription')}
                        </p>
                    </div>
                </main>
            </div>
        );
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
                        <h1 className="text-xl font-semibold">{t('register.title')}</h1>
                        <p className="mt-2 text-sm text-muted-foreground">
                            {t('register.subtitle', { appName: 'WA-AKG' })}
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
                                    name="name"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t('register.fullName')}</FormLabel>
                                            <FormControl>
                                                <Input
                                                    autoComplete="name"
                                                    placeholder={t('register.fullNamePlaceholder')}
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
                                                    autoComplete="new-password"
                                                    placeholder="••••••••"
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
                                    name="confirmPassword"
                                    render={({ field }) => (
                                        <FormItem>
                                            <FormLabel>{t('register.confirmPassword')}</FormLabel>
                                            <FormControl>
                                                <Input
                                                    type="password"
                                                    autoComplete="new-password"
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
                                        <><Loader2 className="size-4 animate-spin" aria-hidden="true" /> {t('register.submitting')}</>
                                    ) : (
                                        <>{t('register.submit')}</>
                                    )}
                                </Button>
                            </form>
                        </Form>

                        <p className="mt-4 text-center text-xs leading-5 text-muted-foreground">
                            {t.rich('register.terms', {
                                terms: (chunks) => <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">{chunks}</Link>,
                                privacy: (chunks) => <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">{chunks}</Link>,
                            })}
                        </p>
                    </div>

                    <p className="mt-6 text-sm text-muted-foreground">
                        {t('register.haveAccount')}{" "}
                        <Link
                            href="/auth/login"
                            className="font-medium text-primary underline underline-offset-4 transition-colors duration-150 hover:text-primary/80"
                        >
                            {t('register.signIn')}
                        </Link>
                    </p>
                </div>
            </main>
        </div>
    );
}
