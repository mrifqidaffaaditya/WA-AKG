import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
    title: "Terms of Service | WA-AKG",
    alternates: {
        canonical: "/terms",
    },
    description: "Terms of Service for WA-AKG self-hosted WhatsApp Gateway. Usage guidelines, security requirements, and acceptable use policy.",
    openGraph: {
        title: "Terms of Service | WA-AKG",
        description: "Terms of Service for WA-AKG self-hosted WhatsApp Gateway.",
        type: "website",
        url: `${process.env.NEXT_PUBLIC_APP_URL || "https://wa-akg.app"}/terms`,
        images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Terms of Service | WA-AKG" }],
    },
    twitter: {
        card: "summary_large_image",
        images: ["/og-image.png"],
        title: "Terms of Service | WA-AKG",
        description: "Terms of Service for WA-AKG self-hosted WhatsApp Gateway.",
    },
};

const HEADING = "mt-8 text-base font-semibold";
const BODY = "mt-3 text-sm leading-7 text-foreground";
const LIST = "mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-foreground";

export default function TermsPage() {
    return (
        <div className="min-h-screen bg-background">
            <header className="border-b border-border">
                <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
                    <Link
                        href="/"
                        className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <span className="led led-live" aria-hidden="true" />
                        <span className="text-sm font-semibold">WA-AKG</span>
                    </Link>
                    <Link
                        href="/"
                        className="inline-flex h-11 items-center gap-2 rounded-md px-2 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
                    >
                        <ArrowLeft className="size-4" aria-hidden="true" />
                        Back to home
                    </Link>
                </div>
            </header>

            <main className="mx-auto max-w-[68ch] px-4 py-10 sm:px-6 sm:py-14">
                <h1 className="text-xl font-semibold">Terms of Service</h1>
                <p className="mt-2 text-xs text-muted-foreground">
                    Last updated: {new Date().toLocaleDateString()}
                </p>

                <div className="mt-8">
                    <p className="text-sm leading-7 text-muted-foreground">
                        Welcome to WA-AKG. By accessing or using our WhatsApp Gateway platform, you agree to be bound by these Terms. If you do not agree, please do not use the service.
                    </p>

                    <h2 className={HEADING}>1. Data Security and Responsibility</h2>
                    <p className={BODY}>
                        Security forms the core of the service. As a self-hosted platform, WA-AKG ensures that your data remains strictly within your own infrastructure.
                    </p>
                    <ul className={LIST}>
                        <li><strong className="font-medium">Your data is yours:</strong> We do not track, intercept, or sell your WhatsApp messages, contact lists, or session data. Your information is secure and not misused.</li>
                        <li><strong className="font-medium">Safe usage:</strong> You are responsible for ensuring your hardware and server environments are properly secured.</li>
                        <li><strong className="font-medium">Authentication:</strong> You must safeguard your account credentials. Do not share your login details with unauthorized personnel.</li>
                    </ul>

                    <h2 className={HEADING}>2. Acceptable Use Policy</h2>
                    <p className={BODY}>
                        When utilizing WA-AKG's API, auto-replies, and broadcasting capabilities, you agree to abide by WhatsApp's official Terms of Service and Anti-Spam policies. You agree not to:
                    </p>
                    <ul className={LIST}>
                        <li>Send unsolicited "spam" messages or bulk promotional campaigns to users who have not explicitly opted in.</li>
                        <li>Use the platform to distribute malicious software, phishing links, or illegal content.</li>
                        <li>Attempt to reverse-engineer the core API or overload the service with excessive requests.</li>
                    </ul>

                    <h2 className={HEADING}>3. Account Integrity</h2>
                    <p className={BODY}>
                        WA-AKG provides tools to manage multiple WhatsApp sessions. It is crucial to monitor your active devices. If you suspect unauthorized access to your gateway dashboard, immediately change your password and revoke any connected WhatsApp sessions from your physical device.
                    </p>

                    <h2 className={HEADING}>4. Disclaimers and Limitations</h2>
                    <p className={BODY}>
                        WA-AKG is provided "as is" and without warranties of any kind. We utilize third-party libraries (such as Baileys) to connect to WhatsApp web protocols. Changes to WhatsApp's internal systems may occasionally disrupt service. We are not liable for any account suspensions or bans imposed by WhatsApp as a result of your usage.
                    </p>

                    <div className="mt-10 rounded-md border border-border bg-muted/40 p-4">
                        <p className="text-sm font-medium">Have questions about these terms?</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                            Review the <Link href="/docs" className="text-primary underline underline-offset-4 hover:text-primary/80">Documentation</Link> or reach out to the project maintainers for further clarification.
                        </p>
                    </div>
                </div>
            </main>
        </div>
    );
}