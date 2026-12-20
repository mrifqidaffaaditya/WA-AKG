import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export const metadata = {
    title: "Privacy Policy | WA-AKG",
    alternates: {
        canonical: "/privacy",
    },
    description: "Privacy Policy for WA-AKG self-hosted WhatsApp Gateway. Zero-tracking architecture, data ownership, and security practices.",
    openGraph: {
        title: "Privacy Policy | WA-AKG",
        description: "Privacy Policy for WA-AKG self-hosted WhatsApp Gateway.",
        type: "website",
        url: `${process.env.NEXT_PUBLIC_APP_URL || "https://wa-akg.app"}/privacy`,
        images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "Privacy Policy | WA-AKG" }],
    },
    twitter: {
        card: "summary_large_image",
        images: ["/og-image.png"],
        title: "Privacy Policy | WA-AKG",
        description: "Privacy Policy for WA-AKG self-hosted WhatsApp Gateway.",
    },
};

const HEADING = "mt-8 text-base font-semibold";
const BODY = "mt-3 text-sm leading-7 text-foreground";
const LIST = "mt-3 list-disc space-y-2 pl-5 text-sm leading-7 text-foreground";

export default function PrivacyPage() {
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
                <h1 className="text-xl font-semibold">Privacy Policy</h1>
                <p className="mt-2 text-xs text-muted-foreground">
                    Effective date: {new Date().toLocaleDateString()}
                </p>

                <div className="mt-8">
                    <p className="text-sm leading-7 text-muted-foreground">
                        At WA-AKG, we believe that your data is your property. This Privacy Policy details the strict boundaries regarding how information is handled when using our open-source, self-hosted WhatsApp Gateway.
                    </p>

                    <h2 className={HEADING}>1. Zero-Tracking Architecture</h2>
                    <p className={BODY}>
                        Because WA-AKG is designed to be <strong className="font-medium">self-hosted</strong>, all core data processing occurs exclusively on the hardware where you deploy the application.
                    </p>
                    <ul className={LIST}>
                        <li><strong className="font-medium">No centralized telemetry:</strong> The creators of WA-AKG do not receive telemetry, analytics, or usage reports about your WhatsApp interactions.</li>
                        <li><strong className="font-medium">Data ownership:</strong> Your contacts, messages, schedules, and auto-replies remain in your own database. We cannot and will not access it.</li>
                    </ul>

                    <h2 className={HEADING}>2. Data We Process Locally</h2>
                    <p className={BODY}>
                        When you deploy the gateway, the application running on your server interacts with:
                    </p>
                    <ul className={LIST}>
                        <li><strong className="font-medium">Authentication credentials:</strong> Passwords you create for the dashboard are securely hashed using bcrypt before being stored in your local database.</li>
                        <li><strong className="font-medium">WhatsApp sessions:</strong> WA-AKG acts as a bridge to WhatsApp Web. The session tokens (keys) necessary to maintain this connection are stored locally on your server.</li>
                        <li><strong className="font-medium">Communication logs:</strong> Messages sent and received via the gateway are logged within your local database to provide you with historical data and webhook functionality.</li>
                    </ul>

                    <h2 className={HEADING}>3. Protecting Your Information</h2>
                    <p className={BODY}>
                        While WA-AKG is built with modern security practices, the ultimate safety of your data depends on your hosting environment. We strongly recommend:
                    </p>
                    <ul className={LIST}>
                        <li>Deploying the application behind a reverse proxy with enforced <strong className="font-medium">SSL/TLS encryption</strong> (HTTPS).</li>
                        <li>Securing the host server with firewalls and SSH key authentication.</li>
                        <li>Keeping the underlying operating system and Node.js environment constantly updated.</li>
                    </ul>

                    <h2 className={HEADING}>4. Third-Party Integrations</h2>
                    <p className={BODY}>
                        WA-AKG utilizes the <code className="rounded-sm border border-border bg-muted px-1 py-0.5 font-mono text-[13px]">@whiskeysockets/baileys</code> library to communicate directly with WhatsApp's servers. By using this gateway, your server will establish a direct web-socket connection to WhatsApp. Please be aware that your use of WhatsApp is still subject to Meta's Privacy Policy.
                    </p>

                    <div className="mt-10 rounded-md border border-border bg-muted/40 p-4">
                        <p className="text-sm font-medium">Need further details?</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                            If you have specific questions about data handling or wish to audit the code, visit our <Link href="https://github.com/mrifqidaffaaditya/WA-AKG" className="text-primary underline underline-offset-4 hover:text-primary/80">GitHub Repository</Link>.
                        </p>
                    </div>
                </div>
            </main>
        </div>
    );
}