import Link from "next/link";
import Image from "next/image";
import { Github } from "lucide-react";
import fs from "fs";
import path from "path";

const APP_URL = process.env.NEXT_PUBLIC_APP_URL || "https://wa-akg.app";

export const metadata = {
  title: "Self-hosted WhatsApp gateway",
  description:
    "Run your own WhatsApp gateway: multi-session dashboard, auto-reply, scheduler, broadcast, webhooks, and a REST API. Self-hosted and MIT licensed.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "WA-AKG | Self-hosted WhatsApp gateway",
    description:
      "Self-hosted WhatsApp gateway with a session dashboard, auto-reply, broadcast, webhooks, and a REST API.",
    type: "website",
    url: APP_URL,
    siteName: "WA-AKG",
    locale: "en_US",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "WA-AKG self-hosted WhatsApp Gateway dashboard preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "WA-AKG | Self-hosted WhatsApp gateway",
    description:
      "Self-hosted WhatsApp gateway with a session dashboard, auto-reply, broadcast, webhooks, and a REST API.",
    images: ["/og-image.png"],
  },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": `${APP_URL}/#website`,
      url: APP_URL,
      name: "WA-AKG",
      description:
        "Self-hosted WhatsApp Gateway with multi-session dashboard, REST API, broadcast, auto-reply, scheduler and webhooks.",
    },
    {
      "@type": "SoftwareApplication",
      name: "WA-AKG",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Linux, macOS, Windows (Node.js 20+)",
      url: APP_URL,
      license: "https://opensource.org/licenses/MIT",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      description:
        "Self-hosted WhatsApp gateway built on Baileys with multi-session management, broadcast, auto-reply, scheduler, webhooks and a REST API.",
    },
  ],
};

const PRIMARY_ACTION =
  "inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const SECONDARY_ACTION =
  "inline-flex h-11 items-center justify-center rounded-md border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";

const CAPABILITIES = [
  {
    name: "Sessions",
    label: "sessions",
    description:
      "Pair several WhatsApp numbers by QR scan and keep them connected at once. Each session has its own status and settings, connected through Baileys.",
  },
  {
    name: "Auto-reply",
    label: "autoreply",
    description:
      "Match keywords with context (private, group, or all) and attach media to the reply. Whitelist and blacklist rules decide which chats and commands get an answer.",
  },
  {
    name: "Scheduler",
    label: "scheduler",
    description:
      "Queue text, images, video, or documents for a later time.",
  },
  {
    name: "Broadcast",
    label: "broadcast",
    description:
      "Send to a list in batches with randomized 10 to 30 second delays between messages.",
  },
  {
    name: "Webhooks",
    label: "webhook",
    description:
      "Register an endpoint per session and receive message, connection, status, and group events. Payloads include sessionId, sender, content, and quoted media.",
  },
  {
    name: "REST API and access",
    label: "api",
    description:
      "Message, group, session, webhook, and auto-reply endpoints with an OpenAPI spec. Roles are SUPERADMIN, STAFF, and USER; API calls use the X-API-Key header.",
  },
];

const CURL_EXAMPLE = `curl -X POST http://localhost:3000/api/messages/session_01/62812345678@s.whatsapp.net/send \\
  -H "X-API-Key: $WA_AKG_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "message": { "text": "Hello from WA-AKG!" }
  }'`;

const RUN_STEPS = [
  {
    title: "Clone and install",
    commands: [
      "git clone https://github.com/mrifqidaffaaditya/WA-AKG.git",
      "cd WA-AKG && npm install",
    ],
    note: "Needs Node.js 20 or newer, plus MySQL or PostgreSQL.",
  },
  {
    title: "Configure the environment",
    commands: ["cp .env.example .env"],
    note: "Set DATABASE_URL, AUTH_SECRET, and PORT. AUTH_SECRET has no fallback.",
  },
  {
    title: "Create the schema and an admin",
    commands: [
      "npm run db:push",
      "npm run make-admin admin@example.com password123",
    ],
    note: "Run db:push again after pulling schema changes.",
  },
  {
    title: "Start the gateway",
    commands: ["npm run dev"],
    note: "For production, ./start.sh runs the build and PM2 process, or use docker compose up -d.",
  },
];

function Wordmark() {
  return (
    <Link
      href="/"
      className="flex items-center gap-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="led led-live" aria-hidden="true" />
      <span className="text-sm font-semibold">WA-AKG</span>
    </Link>
  );
}

export default function Home() {
  const packagePath = path.join(process.cwd(), "package.json");
  let version = "v1.2.0";
  try {
    const packageJson = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    version = `v${packageJson.version}`;
  } catch (error) {
    console.error("Failed to read package.json", error);
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      {process.env.NEXT_PUBLIC_ALLOW_INDEXING === "true" && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }}
        />
      )}
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Wordmark />

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main">
            <Link
              href="#capabilities"
              className="inline-flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
              Capabilities
            </Link>
            <Link
              href="/docs"
              className="inline-flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
              Docs
            </Link>
            <Link
              href="/swagger"
              className="inline-flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
              Swagger
            </Link>
            <Link
              href="https://github.com/mrifqidaffaaditya/WA-AKG"
              className="inline-flex h-11 items-center gap-2 rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
              aria-label="WA-AKG on GitHub"
            >
              <Github className="size-4" aria-hidden="true" />
              GitHub
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/auth/login"
              className="inline-flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground"
            >
              Sign in
            </Link>
            <Link href="/dashboard" className={PRIMARY_ACTION}>
              Open dashboard
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-border">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12 lg:py-20">
            <div>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span className="led led-live" aria-hidden="true" />
                <span className="font-mono tnum">{version}</span>
                <span>MIT licensed</span>
              </div>

              <h1 className="mt-6 text-[2rem] font-semibold leading-[1.15] tracking-tight sm:text-5xl lg:text-[3.5rem]">
                A WhatsApp gateway you host and operate yourself.
              </h1>

              <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
                WA-AKG connects WhatsApp sessions through Baileys, exposes them as a REST
                API, and gives you a dashboard for sessions, auto-replies, scheduled
                messages, broadcasts, and webhooks. Everything runs on your own server
                with your own database.
              </p>

              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link href="/dashboard" className={PRIMARY_ACTION}>
                  Open dashboard
                </Link>
                <Link href="/docs" className={SECONDARY_ACTION}>
                  Read the API documentation
                </Link>
              </div>

              <p className="mt-6 text-xs leading-5 text-muted-foreground">
                No hosted service. Run it with Node.js 20+ and MySQL or PostgreSQL.
              </p>
            </div>

            <figure>
              <div className="overflow-hidden rounded-lg border border-border bg-card">
                <Image
                  src="/preview-dashboard.png"
                  alt="WA-AKG dashboard preview: session list with connected and stopped WhatsApp sessions, status indicators, message counts and recent API calls"
                  width={1600}
                  height={1000}
                  priority
                  sizes="(min-width: 1024px) 620px, (min-width: 640px) 90vw, 100vw"
                  className="h-auto w-full"
                />
              </div>
              <figcaption className="mt-3 text-xs text-muted-foreground">
                Sessions dashboard — live connection state, message counts and API activity from the current build.
              </figcaption>
            </figure>
          </div>
        </section>

        <section id="capabilities" className="border-b border-border">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-16">
            <div className="max-w-2xl">
              <h2 className="text-base font-semibold">What the gateway does</h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                All of these ship in this repository.
              </p>
            </div>

            <div className="mt-8">
              {CAPABILITIES.map((capability) => (
                <div
                  key={capability.label}
                  className="grid gap-2 border-t border-border py-6 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-8"
                >
                  <div>
                    <h3 className="text-sm font-medium">{capability.name}</h3>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">
                      {capability.label}
                    </p>
                  </div>
                  <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
                    {capability.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start lg:py-16">
            <div>
              <h2 className="text-base font-semibold">Send a message from your backend</h2>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                One request per message. Use the API key from your dashboard profile in
                the X-API-Key header and pass the session id in the path.
              </p>
              <Link
                href="/docs"
                className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 sm:min-h-0"
              >
                All endpoints in the API reference
              </Link>
            </div>

            <div className="overflow-hidden rounded-lg border border-border bg-card">
              <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-2">
                <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
                  POST /api/messages/&#123;sessionId&#125;/&#123;jid&#125;/send
                </span>
              </div>
              <pre className="styled-scrollbar overflow-x-auto p-4 font-mono text-xs leading-6 text-foreground">
                <code>{CURL_EXAMPLE}</code>
              </pre>
            </div>
          </div>
        </section>

        <section className="border-b border-border">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start lg:py-16">
            <div>
              <h2 className="text-base font-semibold">How to run it</h2>
              <p className="mt-2 max-w-md text-sm leading-6 text-muted-foreground">
                From a fresh clone to a running dashboard. The full guide, environment
                variables, and deployment notes live in the repository README.
              </p>
              <Link
                href="https://github.com/mrifqidaffaaditya/WA-AKG#readme"
                className="mt-4 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 sm:min-h-0"
              >
                Read the install guide
              </Link>
            </div>

            <ol className="border-t border-border">
              {RUN_STEPS.map((step, index) => (
                <li
                  key={step.title}
                  className="grid gap-3 border-b border-border py-5 sm:grid-cols-[2rem_minmax(0,1fr)]"
                >
                  <span className="font-mono text-xs text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-medium">{step.title}</h3>
                    <div className="styled-scrollbar mt-2 overflow-x-auto rounded-md border border-border bg-muted/50 px-3 py-2">
                      <pre className="font-mono text-xs leading-6 text-foreground">
                        <code>{step.commands.join("\n")}</code>
                      </pre>
                    </div>
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      {step.note}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>

      <footer className="bg-background">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
          <div className="flex flex-col gap-3 border-b border-border pb-8 sm:flex-row sm:items-center sm:justify-between">
            <Wordmark />
            <p className="text-xs text-muted-foreground">
              MIT licensed. <span className="font-mono tnum">{version}</span>
            </p>
          </div>

          <div className="grid gap-8 py-8 sm:grid-cols-2">
            <div>
              <h2 className="text-xs font-medium text-muted-foreground">Documentation</h2>
              <ul className="mt-3">
                <li>
                  <Link
                    href="/docs"
                    className="inline-flex min-h-11 items-center text-sm text-foreground transition-colors duration-150 hover:text-primary sm:min-h-0 sm:py-1.5"
                  >
                    API reference
                  </Link>
                </li>
                <li>
                  <Link
                    href="/swagger"
                    className="inline-flex min-h-11 items-center text-sm text-foreground transition-colors duration-150 hover:text-primary sm:min-h-0 sm:py-1.5"
                  >
                    Swagger UI
                  </Link>
                </li>
                <li>
                  <Link
                    href="/auth/register"
                    className="inline-flex min-h-11 items-center text-sm text-foreground transition-colors duration-150 hover:text-primary sm:min-h-0 sm:py-1.5"
                  >
                    Create an account
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-medium text-muted-foreground">Code</h2>
              <ul className="mt-3">
                <li>
                  <Link
                    href="https://github.com/mrifqidaffaaditya/WA-AKG"
                    className="inline-flex min-h-11 items-center text-sm text-foreground transition-colors duration-150 hover:text-primary sm:min-h-0 sm:py-1.5"
                  >
                    GitHub repository
                  </Link>
                </li>
                <li>
                  <Link
                    href="/terms"
                    className="inline-flex min-h-11 items-center text-sm text-foreground transition-colors duration-150 hover:text-primary sm:min-h-0 sm:py-1.5"
                  >
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link
                    href="/privacy"
                    className="inline-flex min-h-11 items-center text-sm text-foreground transition-colors duration-150 hover:text-primary sm:min-h-0 sm:py-1.5"
                  >
                    Privacy Policy
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          <p className="border-t border-border pt-6 text-xs text-muted-foreground">
            © {new Date().getFullYear()} WA-AKG.
          </p>
        </div>
      </footer>
    </div>
  );
}