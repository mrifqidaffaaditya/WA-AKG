# WA-AKG — Security, Quality & Coverage Audit Report

> **Consolidated report date:** 2026-12-23
> **Codebase:** `WA-AKG` v1.8.0, branch `main`, HEAD `34f4f82`
> **Method:** Static, read-only review of the current working tree. Route-by-route auth/authz verification, manual review of all high-risk handlers (auth, users, settings, sessions/access, webhooks, media, broadcast, scheduler, notifications), plus reconciliation against `swagger.json`, `all_routes.txt`, `actual_routes.txt`, `tmp-missing-APIs.txt`, `ts_errors*.log`, `eslint*` and `lint_output.txt`.
> **Build/test:** **No build, lint, test, or network/DB probe was run**, per instruction. Findings are from source inspection only; items that "appear fixed" are based on current source, not a green build.
> **Working-tree note:** one uncommitted change exists — `deleted: data/media/.gitkeep`. No source code was modified to produce this report; only this file was added.

---

## Table of contents

1. [Summary](#1-summary)
2. [Critical](#2-critical)
3. [High](#3-high)
4. [Medium](#4-medium)
5. [Low](#5-low)
6. [Missed Files / Endpoints / Validation](#6-missed-files--endpoints--validation)
7. [Security — controls verified vs gaps](#7-security--controls-verified-vs-gaps)
8. [Recommendations (prioritized)](#8-recommendations-prioritized)
9. [Appendix A — Endpoint inventory](#appendix-a--endpoint-inventory)
10. [Appendix B — JSON-body routes without a shared Zod schema](#appendix-b--json-body-routes-without-a-shared-zod-schema)

---

## 1. Summary

WA-AKG is a Next.js 16 / App Router + custom `tsx` server WhatsApp gateway. The API surface is **large and fully accounted for**:

- **89** `route.ts` files under `src/app/api`
- **118** exported HTTP method handlers: **38 GET, 41 POST, 20 PUT, 4 PATCH, 15 DELETE**
- `swagger.json`: **86 paths / 114 operations**

The overall security posture is **better than the stale "no critical flaws" note in `docs/API_ANALYSIS_REPORT.md`** — a focused hardening pass is clearly visible (SSRF guards, path-traversal checks, IDOR checks on sub-resources, webhook secret masking, broadcast template ownership scoping, upload extension allow-list, and the GHSA media/SSRF fixes referenced in `src/lib/media-upload.ts`).

**Authentication coverage is complete.** The edge middleware deliberately excludes `/api` (`middleware.ts:8`), so every API route self-protects via `getAuthenticatedUser()` / `auth()`. An automated scan plus manual review confirmed that **every one of the 87 non-public route files enforces authentication**, and every session-scoped handler additionally calls `canAccessSession()` or `isSessionOwner()`. The only intentionally public endpoints are `POST /api/auth/register` and the NextAuth catch-all `/api/auth/[...nextauth]`.

The remaining material risk is **not unauthenticated remote takeover**, but:

1. **No rate limiting / brute-force protection exists anywhere**, despite documented env vars claiming it is enabled (`ENABLE_RATE_LIMITING`, `RATE_LIMIT_PER_MINUTE`).
2. **A fail-open default can silently re-enable public registration** when system settings are saved (`enableRegistration ?? true`).
3. **Secret exposure / over-privilege for shared collaborators**: bot-config returns a third-party API key and allows shared (non-owner) writes; the webhook update handler returns the HMAC `secret` even though the list handler deliberately masks it.
4. **Production secrets live in plaintext `.env`** (remote DB URL + `AUTH_SECRET`); the file is correctly untracked, but the working copy was transferred from an external machine and the DB host is internet-reachable — rotation is advised.
5. **API keys are stored and returned in plaintext**, and several admin/global endpoints lack input validation and last-admin safeguards.
6. **Documentation drift**: 17 live operations are missing from Swagger, 11 Swagger entries describe removed routes, and the repo root contains stale Windows-path logs and scratch/test files.

### Severity tally

| Severity | Count | Headline items |
|---|---:|---|
| Critical (confirmed unauth RCE/bypass) | **0** | None found in the current tree. One *potential incident* (plaintext prod `.env`) — see §2/§H4. |
| High | **12** | Consolidated H1–H4 (rate limiting; fail-open registration; collaborator secret exposure/owner-check inconsistency; plaintext `.env` incident) plus restored H5–H12 (message mutate ownership; spam/broadcast abuse; SSRF rebinding; cross-tenant webhook fan-out; session-row/media-download leaks; open redirect; webhook persistence after revocation; socket/auth-state lifecycle). |
| Medium | **6 + M7** | M1–M6 (user validation/lockout; plaintext API-key storage; coarse shared role; broadcast limits; no central authz wrapper; missing headers) plus the M7 route/runtime addendum (~20 grouped items: dead middleware, KDF, uploads, JID/ReDoS, scheduler/cron, socket/CORS, client URLs, dashboard guard, cookies, antispam fail-open, error-boundary leak). |
| Low | **7 + addendum** | Inconsistent Zod adoption; notification validation; media-list shared-session inconsistency; code-quality/`@ts-ignore`; first-admin bootstrap; unimplemented Swagger flag; stale artifacts/scratch files, plus the Low items folded into M7. |

> Calibration: findings are rated on **exploitability × impact × preconditions**. Several "High" items require an authenticated session, shared access, or local file access; they are ranked High because they either defeat a documented security control, expose credentials, or fail open on an authorization boundary.

---

## 2. Critical

**No confirmed critical, unauthenticated vulnerability (RCE, auth bypass, cross-tenant data leak, or SQL injection) was identified in the current source tree.**

- All 87 protected route files call an auth helper and return `401/403`; the two public routes are the intended auth endpoints.
- Prisma is used throughout with parameterized queries (no string-built SQL found).
- Outbound URL fetching (webhooks, media, stickers, broadcast media) passes through `validateSafeUrl` / `safeFetchBuffer`, which block private/loopback/link-local IPs, enforce HTTPS for webhooks, validate every redirect hop, cap size, and time out.
- File serving/upload paths block traversal, sanitize names, and keep media outside `public/`.

**Potential incident to treat as Critical-if-exposed (see H4):** the on-disk `.env` contains a live remote MySQL/MariaDB DSN (`mysql://wa-akg:****@nat2.keidev.my.id:36473/wa-akg`) and a real `AUTH_SECRET`. `.env` is **not** git-tracked (verified: `git ls-files` returns only `.env.example`; `.gitignore` has `.env*` / `!.env.example`), and the secret/password appear in **no tracked file** (a repo-wide search found them only in `./.env`). However, the stale logs show this tree was copied from `C:\Users\opc\Downloads\New folder\WA-AKG Project\WA-AKG`; if that transfer, backup, or sync included `.env` and was not fully trusted, the database password and session secret should be considered compromised and rotated immediately. I did **not** test reachability or validity of the remote DB.

---

## 3. High

### H1 — Rate limiting / brute-force & abuse protection is entirely absent (documented controls unimplemented)

- `.env.example:131-135` documents `ENABLE_RATE_LIMITING="true"` and `RATE_LIMIT_PER_MINUTE="60"`, and `docs/API_ANALYSIS_REPORT.md` recommends rate limiting.
- A source-wide search for `ratelimit|rate-limit|throttle|upstash|ENABLE_RATE_LIMITING|RATE_LIMIT_PER_MINUTE` in `src/` returns **no implementation and no reads of those env vars**.
- `middleware.ts:8` matcher excludes `api`, so there is also no edge-level throttling.

**Impact:**
- `POST /api/auth/register` and the NextAuth Credentials login (`/api/auth/callback/credentials`) have no throttling, lockout, or CAPTCHA — online password brute-force / credential stuffing is limited only by bcrypt cost.
- Authenticated messaging surfaces (`/api/messages/.../send`, `/api/messages/[sessionId]/broadcast`, forward, sticker, etc.) have no per-user/per-session send cap beyond WhatsApp's own limits; a stolen session or malicious shared collaborator can run large blasts rapidly (see also M4).

**Recommendation:** add real rate limiting (e.g., a shared store / Upstash / in-memory token bucket keyed by IP **and** user/session) at minimum on auth, registration, broadcast, and send endpoints; or remove the misleading env documentation until implemented.

---

### H2 — Fail-open public registration default in system settings

`src/app/api/settings/system/route.ts:35-39` (SUPERADMIN-only `POST`):

```ts
update: { ..., enableRegistration: enableRegistration ?? true },
create: { id: "default", ..., enableRegistration: enableRegistration ?? true }
```

- `enableRegistration ?? true` means a partial settings save that omits the field (e.g., the general-settings form posting only `appName/logoUrl/...`) **resets registration to enabled**, even if the administrator had explicitly disabled it.
- The `create` branch also overrides the Prisma schema default (`SystemConfig.enableRegistration @default(false)`, `prisma/schema.prisma:309`) to `true` the first time settings are upserted.

**Impact:** the registration gate (`src/app/api/auth/register/route.ts:20-29`, which otherwise correctly defaults to closed after the first user) can be silently re-opened. With registration open, anyone can create a `USER` account; any authenticated user may then call `POST /api/sessions` to provision/connect their own WhatsApp session and use messaging/broadcast features.

**Recommendation:** preserve the stored value on update (`enableRegistration: enableRegistration ?? existing.enableRegistration`, or omit when `undefined`) and default `create` to `false`. Validate the body with Zod.

---

### H3 — Shared-collaborator over-privilege and secret disclosure (bot-config & webhooks)

The app has two access levels — `canAccessSession` (owner **or** `SessionAccess` shared collaborator **or** admin) and `isSessionOwner` (owner/admin only). Several sensitive writes use the broader shared level where owner-only would be expected, and two handlers return secrets to non-owners:

1. **Bot config write is shared-access, and GET returns a third-party API key.**
   - `src/app/api/sessions/[sessionId]/bot-config/route.ts:76` authorizes `POST` with `canAccessSession` (shared collaborators allowed), whereas session settings (`settings/route.ts:54`) and lifecycle actions (`[action]/route.ts:21`) correctly use `isSessionOwner`.
   - `GET .../bot-config` (`:33-59`) returns the full config including `removeBgApiKey` in plaintext to **any** user with session access. A shared collaborator can both read and overwrite the owner's remove.bg key, bot allow/block JID lists, anti-spam and auto-reply behavior.

2. **Webhook HMAC secret returned on update, bypassing creator-only masking.**
   - The list handler deliberately strips `secret` for non-creators/non-admins (`src/app/api/webhooks/[sessionId]/route.ts:48-50`).
   - But `PUT /api/webhooks/[sessionId]/[id]` (`src/app/api/webhooks/[sessionId]/[id]/route.ts:62-73`) returns `prisma.webhook.update(...)` directly. Prisma returns the full row, **including the existing `secret`**, to any caller who passes `canAccessSession` + the webhook ownership `OR` (`:40-48`). A shared collaborator on the session matches `{ sessionId: session.id }` and can read/rotate the signing secret and modify the endpoint URL.

**Impact:** a user granted shared (collaborator) access — intended for operational help — can read third-party/webhook secrets and change security-relevant bot/webhook configuration. The webhook behavior directly contradicts the code's own stated intent ("Only the webhook creator (or an admin) may see its HMAC signing secret").

**Recommendation:**
- Make bot-config writes owner/admin-only (`isSessionOwner`), and mask `removeBgApiKey` (return a boolean/last-4, never the raw value) on GET for non-owners.
- In webhook `PUT`/`POST` responses, strip `secret` (and consider creator-or-admin authorization for webhook mutation, not just session-shared access).
- Introduce explicit roles/scopes on `SessionAccess` (see M3).

---

### H4 — Production secrets in plaintext `.env` (remote DB DSN + `AUTH_SECRET`)

- `.env` contains a live remote database URL with username/password and a real `AUTH_SECRET` (values masked here). The password is also duplicated inside an explanatory comment (`# Or: mysql://wa-akg:****@nat2.keidev.my.id:36473/wa-akg`).
- `.env` is correctly **untracked** and ignored; no secret is committed. But the file is present in the working directory, the DB host is internet-reachable, and the tree was externally transferred (see stale Windows paths in `ts_errors*.log`, `eslint-errors.txt`, `lint_output.txt`, `tmp-missing-APIs.txt`).

**Recommendation:**
- Rotate the database password and `AUTH_SECRET` if there is any chance the `.env` was copied, synced, screenshotted, or otherwise exposed. Rotating `AUTH_SECRET` invalidates existing sessions (acceptable).
- Remove the credential from the comment; keep only placeholder examples in `.env.example`.
- Prefer a secret manager / deployment secrets; add a secret-scanning step (e.g., gitleaks) to CI.
- Confirm the remote DB restricts source IPs / uses TLS and least-privilege credentials.

> **Calibration note on bootstrap:** the first-user `SUPERADMIN` promotion (`auth/register/route.ts:17-47`) is a common first-run pattern and registration is closed once a user exists (and `scripts/setup-admin.js` / Docker `ADMIN_EMAIL`+`ADMIN_PASSWORD` exist), so it is **not** an unauthenticated remote takeover of an initialized system. It remains a High hardening gap because there is no setup token and the count→create is a non-atomic race; on an internet-exposed fresh deployment the first caller can claim superadmin. See H12/L5.

### H5 — Message delete/edit/react/star trust client-supplied ownership (no DB verification)
- **Files:** `messages/[sessionId]/[jid]/[messageId]/route.ts:31-37` (DELETE hardcodes `fromMe:true`, `participant:undefined`), `:83-90` (PATCH edit hardcodes `fromMe:true`); `.../[messageId]/react/route.ts:45` (`fromMe:false`); `.../[messageId]/star/route.ts:23` (`fromMe` taken from body).
- **Issue:** session access is checked, but the stored message/key is never loaded and `fromMe`/`participant`/sender are not verified. Any session member can attempt delete-for-everyone/edit of arbitrary message IDs (including the owner's outgoing and group messages); reactions/stars are misattributed. WhatsApp may reject some operations server-side, but the API reports success from the socket call alone.
- **Recommendation:** load the message by `@@unique([sessionId,keyId])`/`id`, verify `message.sessionId` and (groups) `senderJid`/`participant`, use the stored `fromMe`; restrict delete/edit to the original sender or SUPERADMIN; never accept `fromMe` from the body.

### H6 — Unbounded "spam/bombing" endpoint with detached background job
- **File:** `messages/[sessionId]/[jid]/spam/route.ts:18` (`count=10, delay=500`, unvalidated), `:38-49` (fire-and-forget loop; response `Bombing ${count} messages started`).
- **Issue:** `count`/`delay` are unbounded; the send loop is an unawaited background promise with no tracking, cancellation, or rate limit; any shared user can invoke it. Built-in abuse/ban amplifier.
- **Recommendation:** remove if not required; otherwise hard-cap count (≤20–50), enforce minimum delay, require owner/SUPERADMIN, track/cancel the job, rate-limit, and validate JID/message.

### H7 — Broadcast abuse, unguarded background job, upload limits, cross-session media read
- **File:** `messages/[sessionId]/broadcast/route.ts`: `:163-180` multipart `file.arrayBuffer()` with no size/MIME cap; `:209-215` local `/api/media/<name>` read with **no check the file belongs to the caller's session** (IDOR; filenames are `{sessionId}-{keyId}.ext`, random keyId reduces guessability); `:268-277` unbounded recipients and `delay` may be `0`; `:331-461` background IIFE has no top-level `.catch()` (unhandled rejection; log can stay `running`).
- **Recommendation:** cap upload size + MIME/extension allowlist; on local media resolve the embedded session and `canAccessSession`/match the DB message before reading; cap recipients and enforce minimum delay; wrap the job in try/catch/finally and persist terminal status; add per-user/session rate limits. (See also M4 for the schema/multipart gap.)

### H8 — SSRF residual DNS-rebinding / TOCTOU between validation and fetch
- **Files:** `src/lib/security.ts:136-150` (DNS lookup + IP check; resolved IPs not pinned), fetch re-resolves at `:194-205`; callers `lib/webhook.ts`, `lib/cron.ts:50-54`, broadcast.
- **Issue:** direct private/loopback/link-local/CGNAT/metadata/localhost targets and redirect hops are blocked (strong baseline), but `validateSafeUrl` resolves and checks then `fetch` performs its own resolution; a short-TTL attacker DNS can return a public IP for validation and `127.0.0.1`/`169.254.169.254`/internal for the connection. Redirects are validated per hop but the final connect still re-resolves.
- **Recommendation:** pin the validated IP to the actual TCP/TLS connection (undici connector/`lookup` hook checking the socket remote address; connect by IP preserving Host/SNI), apply across redirects, and add rebinding/IPv6-transition tests.

### H9 — Cross-tenant superadmin webhook fan-out
- **File:** `src/lib/webhook.ts:14-36,50-65`.
- **Issue:** `dispatchWebhook` adds **all SUPERADMIN ids** to `userIds`, so every active global webhook owned by any superadmin receives message/connection events for **all** sessions/tenants. Not obviously opt-in; surprising cross-tenant data flow to external URLs.
- **Recommendation:** make cross-tenant superadmin delivery explicit/opt-in (or a dedicated audit stream); default delivery to session owner + current shared members + session-specific webhooks.

### H10 — Secret/session-row exposure to shared collaborators; media-download authz/redirect/header bugs
- **Files:**
  - `autoreplies/[sessionId]/route.ts:17-26` and `scheduler/[sessionId]/route.ts:67-76` use `include: { session: true }`, returning the full `Session` row (`qr`, `config`, `userId`, status) to any session member — the same data session detail deliberately redacts (`sessions/[sessionId]/route.ts:57-62`).
  - `messages/[sessionId]/download/[messageId]/media/route.ts:34-35` compares `Message.sessionId` (internal CUID) to the URL business `sessionId` slug, so the check almost always fails (fail-closed 403; endpoint effectively broken); `:44-45` redirects to any stored http(s) URL without validation (open redirect if reachable); `:80` embeds the raw filename in `Content-Disposition` (CRLF/quote header injection).
- **Recommendation:** select only needed session fields; resolve session by `{id} OR {sessionId}` and compare to the internal id; validate/proxy external media instead of blind redirect; sanitize header filenames (RFC 5987).

### H11 — Open redirect via unvalidated login `callbackUrl`
- **File:** `src/app/auth/login/page.tsx:58-59` (`window.location.href = searchParams.get('callbackUrl') || '/dashboard'`).
- **Issue:** `/auth/login?callbackUrl=https://evil.example` navigates off-site after login (phishing/token-leak surface).
- **Recommendation:** allow only same-origin relative paths (`/` and not `//` or `/\`, no scheme/host); otherwise fall back to `/dashboard`. Apply the same helper to notification `href`/media URLs pushed via `router.push` (`components/dashboard/navbar.tsx:85,141`, `app/dashboard/inbox/page.tsx:213`).

### H12 — Revoked collaborator webhooks keep firing; runtime socket/auth-state lifecycle
- **Files:** dispatch `src/lib/webhook.ts:31-36` matches session webhooks purely by `sessionId` (no creator/active-access revalidation); revocation `sessions/[sessionId]/access/route.ts:272-274` deletes only the `SessionAccess` row.
- **Issue:** revoking a collaborator does not disable/delete webhooks they created; those webhooks continue receiving the full event stream (durable exfiltration). Combined with the over-broad webhook `[id]` ownership filter (H3, §6.2), any current collaborator can also read/modify/delete/test/log any session webhook and its HMAC secret.
- **Runtime additions:** (a) AUTH_ERROR recovery can orphan an untracked live socket and drop `this.socket` without ending it (`modules/whatsapp/instance.ts:159-173`, `manager.ts:120-126,177-188`); (b) `AuthState.sessionId` has no FK/cascade, so deleting and recreating a custom session ID reloads the prior encrypted WhatsApp credentials (`prisma/schema.prisma:205-212`, `auth/usePrismaAuthState.ts`).
- **Recommendation:** on access revocation, deactivate/delete that user's webhooks and revalidate creator access in dispatch; scope webhook `[id]` PUT/DELETE/test/logs by `userId`/admin and never return `secret`; make the manager the sole owner of instance-map removal, close old sockets before drop, and cascade `deleteMany` auth state on session delete.

---

## 4. Medium

### M1 — User management: missing validation, password policy, and last-admin/self-demotion guard

`src/app/api/users/[id]/route.ts` (SUPERADMIN-only PATCH/DELETE):

- `PATCH` destructures `{ name, email, password, role }` with **no Zod schema and no enum check** (`:20-34`). Invalid `role` values rely on the Prisma `Role` enum to throw → unhandled `500` rather than a `400`.
- Password update has **no minimum length** (the create schema requires 6; `users/route.ts:10`). A truthy 1-character password is hashed and saved.
- Email change has no uniqueness pre-check; a duplicate email triggers Prisma `P2002` → generic `500`.
- The self-lockout guard is an **empty block** (`:24-26`):
  ```ts
  if (id === user.id && role && role !== "SUPERADMIN") {
      // Allow update but maybe warn? For now let it be.
  }
  ```
  A sole SUPERADMIN can demote themselves (DELETE self is blocked at `:69-71`, but PATCH self-demotion is not), potentially locking all admins out of user management.
- `role` is mass-assigned from the body (`:31`). Because the caller is already SUPERADMIN this is not vertical escalation, but it should be allow-listed and validated.

**Recommendation:** add a `updateUserSchema` (Zod), validate `role` against the enum, enforce password policy on update, handle email conflict gracefully, and block demoting/deleting the last active SUPERADMIN (or self-demotion when no other admin exists).

---

### M2 — API keys stored and returned in plaintext

- `User.apiKey String? @unique` (`prisma/schema.prisma:44`); generated by `generateApiKey()` (`src/lib/api-auth.ts:84-86`, 192-bit entropy — good) and stored verbatim (`src/app/api/user/api-key/route.ts:31-34`).
- `GET /api/user/api-key` returns the existing raw key (`:17`), and `validateApiKey` looks it up directly (`src/lib/api-auth.ts:27-30`).

**Impact:** any DB/read exposure (backup, SQL tooling, the H4 remote-DB exposure, or a future injection) yields immediately usable bearer keys; keys are also retrievable later rather than shown once.

**Recommendation:** store only a fast hash (e.g., SHA-256 of the key) with a unique index, look up by hash, and return the raw key **only once** at creation. Consider key prefixes (`wag_…`) and last-used tracking.

---

### M3 — Shared session access is an all-or-nothing collaborator role; owner checks are inconsistent

`SessionAccess` (`prisma/schema.prisma:363-375`) is a boolean grant (`@@unique([sessionId, userId])`) with no role/scope. Shared users pass `canAccessSession`, which authorizes full operational control: send/broadcast messages, delete media, edit labels/autoreplies/scheduler, operate webhooks, and (per H3) change bot config. Owner-only checks (`isSessionOwner`) are applied to: access management (`sessions/[sessionId]/access`), session lifecycle (`[action]`), session settings PATCH/DELETE, and session deletion — but **not** to bot-config writes, webhook mutation, or media deletion, which use the shared `canAccessSession`.

**Impact:** no read-only vs. operator vs. manager distinction; a collaborator grant is effectively full control of the WhatsApp session and its data. The inconsistency also makes the authorization model hard to audit.

**Recommendation:** add an access role/scope to `SessionAccess` (e.g., `VIEWER | OPERATOR | MANAGER`), centralize the policy, and apply owner/manager checks to sensitive writes (config, webhooks, media delete, broadcast). At minimum, reconcile bot-config/webhooks/media with the owner-only pattern used elsewhere.

---

### M4 — Broadcast abuse/resource limits and multipart validation gap

`src/app/api/messages/[sessionId]/broadcast/route.ts`:

- JSON body is validated by `broadcastBodySchema` (`:18-29`), but `recipients` has **no maximum length** and `delay` has **no min/max bound** (`z.number().optional().default(2000)`). `delay=0` removes pacing (rapid sends → WhatsApp bans/abuse), and a very large recipient list creates an unbounded background loop with per-recipient DB writes and socket events.
- `multipart/form-data` requests (`:129-180`) are parsed **manually** and bypass the Zod schema entirely (recipients, type, delay, interactiveData, file). Auth + session access still run first (`:103-114`), and uploads are traversal/extension-safe, but the same field constraints are not enforced.
- Media handling itself is safe: `isAllowedMediaUrl` + `safeFetchBuffer` (SSRF/size), `safeUploadFilename`, path containment, and unresolved URLs are rejected before Baileys (`:200-238`).

**Recommendation:** cap recipients per request and per day, bound `delay` (e.g., 250–60 000 ms), validate/normalize multipart fields with the same schema, and combine with rate limiting (H1).

---

### M5 — No central API authorization wrapper; `/api` is outside middleware

`middleware.ts:8` excludes `api`, so there is no edge gate. Security depends on **every** route remembering to call `getAuthenticatedUser(req)` and the appropriate `canAccessSession`/`isSessionOwner`/role check. Current coverage was verified complete (see §6), but there is no defense-in-depth: a future route that forgets the call is silently public, and the pattern is repeated manually in ~89 files (with subtle inconsistencies such as H3 and the `Request` vs `NextRequest` `@ts-ignore` in `settings/system/route.ts:25`).

**Recommendation:** introduce a small `withAuth(handler, { session: 'access'|'owner'|'admin' })` wrapper (or route-group middleware) that performs authentication + session resolution + access checks uniformly, and migrate routes incrementally. Add an automated test/grep that fails CI if a route handler lacks an auth call.

---

### M6 — Missing global security headers

`next.config.ts` sets no `headers()`, and `src/server/index.ts` / `middleware.ts` add no CSP, HSTS, `X-Frame-Options`, `Referrer-Policy`, or `Permissions-Policy`. The media route does set `X-Content-Type-Options: nosniff` and `Cache-Control: private` (`media/[filename]/route.ts:92-97`), which is good, but these are not applied app-wide.

**Recommendation:** add global headers in `next.config.ts` (or the custom server), starting with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`/CSP `frame-ancestors`, `Referrer-Policy`, and HSTS when behind HTTPS. A strict CSP can be staged in report-only mode.

### M7 — Additional route/runtime hardening (consolidated from the 10-pass review)

These were expanded in the working notes; grouped here so no area is silently skipped. Each has file:line in the referenced source.

- **Dead/duplicate edge middleware (fail-open drift).** `src/proxy.ts` (`proxy()`, broad `startsWith("/api/auth")` exemption) is not loaded by Next.js; root `middleware.ts:8` excludes `/api` and `auth.config.ts:14-37` `authorized()` protects only `/dashboard`. API routes self-auth (verified), but there is no defense-in-depth and the active edge layer is fail-open for non-dashboard pages. Consolidate to one middleware, default-deny with an explicit public allow-list, use segment-aware matching (`pathname === r || pathname.startsWith(r + "/")`), and add unauthenticated route tests. (`proxy.ts:10,13,29-54`; `middleware.ts`; H-21 runtime pass.)
- **No rate limiting** on login/register/API-key/socket failures (H1); `ENABLE_RATE_LIMITING`/`RATE_LIMIT_PER_MINUTE` are unimplemented.
- **Weak KDF:** `lib/crypto.ts:11-13,49-55` derives the AES key from unsalted SHA-256; use scrypt/argon2id with a salt (legacy decryption retained).
- **Media materialization:** `lib/security.ts:268-460` blocks `stream`/validates `url` but does not reject Baileys media objects carrying a local `path`; allow only validated `url` or `Buffer`, reject `path`/`stream`/file-reference fields recursively.
- **Loose validation / unguarded JSON:** most write routes lack Zod (46 files, Appendix B); `request.json()` without `.catch` yields 500 instead of 400. Add shared schemas for JID, boolean flags, pagination, `duration`, `messageIds`, group `participants`, label `name/color`, forward `toJids`, vCard, cron/sendAt; centralize a `parseJson` helper.
- **Duplicate/overlapping endpoints & contracts:** `chat` vs `chats` list; `[jid]/reply` vs `[jid]/[messageId]/reply`; inconsistent envelopes/status codes (400 vs 404). Consolidate.
- **JID authorization substring matching + ReDoS:** `bot/command-handler.ts:114-116,129-131`, `store/autoreply.ts:59-69` use `senderJid.includes(jid)` (empty string matches all; LID/alt variants not normalized) — compare exact normalized `user@server`; user regex `new RegExp` (`store/autoreply.ts:157`) can catastrophic-backtrack — validate/timeout/worker.
- **Session create race:** check-then-create custom `sessionId` (`modules/whatsapp/manager.ts:79-92`); rely on unique constraint + handle Prisma `P2002` as 409.
- **Unbounded in-memory state:** antispam `sessionHistory/configCache/processing/queues` and bot `startTimes` never cleared on session removal (`antispam.ts:24-27`, `command-handler.ts:16`). Add cleanup hook. **Antispam queue can hang forever and rate limiting fails open:** if `getAntiSpamConfig()` returns `null` after queueing (DB error/negative cache), queued promises never settle and `enqueue` treats DB-null as "disabled"; `recordSend` hardcodes a 60s window (`antispam.ts:53-89,157-165,200-242`). Flush/reject queued items, distinguish disabled vs DB-unavailable (short negative TTL, fail-closed/retry), trim by configured interval.
- **Socket.IO:** API key accepted from `handshake.query.apiKey` (leaks into logs/history) — use `handshake.auth`/header or a short-lived ticket (`server/socket.ts:124-133`); wrap per-cookie `decodeURIComponent` in try/catch (`:10-20`); restrict localhost CORS wildcard to dev and don't allow missing `Origin` with credentials in prod (`server/index.ts:77-89`).
- **Scheduler/cron:** no overlap lock/idempotency (double-send); relative `/api/media` URLs fail `validateSafeUrl`; invalid stored `cronExpression` throws in the catch and leaves the message `PENDING` with a past `sendAt`, causing repeat sends/head-of-line blocking (`lib/cron.ts:45-103`); duplicate broken poller `modules/whatsapp/scheduler.ts:22,48-60` looks up by business id while `ScheduledMessage.sessionId` is the DB cuid (never matches) — delete it and standardize on `lib/cron.ts`; offline messages need retry/expiry.
- **Broadcast templates:** helper `lib/broadcast-template-access.ts:6-14` does not itself enforce session access; global templates are readable by all and mutable via any accessible session — enforce `canAccessSession` + owner/admin on writes; validate `mediaUrl`/`interactiveData`.
- **Uploads/profile:** profile picture, group picture, message media/sticker routes buffer uploads with no size/MIME cap and cast `formData.get(...) as File` without `instanceof`; shared collaborators can mutate WhatsApp profile/account (owner-only elsewhere); raw `error.message` returned to client (`profile/[sessionId]/picture/route.ts:21-42`, `name/status`). Centralize upload validation, owner-gate account mutations, return generic errors.
- **Client navigation/URLs:** validate notification `href`/media URLs before `router.push`/`href`/`src` (`javascript:`/data); wrap `decodeURIComponent` in chat pages; add `rel="noopener noreferrer"` to external links; revoke object URLs; a11y names/labels (components pass).
- **Dashboard defense-in-depth:** `app/dashboard/layout.tsx` has no in-component `auth()` guard (relies on middleware); `app/dashboard/page.tsx:22` redirects to non-existent `/login` (should be `/auth/login`).
- **Cookies:** `lib/client-cookie.ts` writes without `Secure`/`SameSite`; set `SameSite=Lax/Strict` + `Secure` in prod.
- **Misc hardening:** encode GitHub owner/repo (`lib/github.ts:3-5`); restrict JID server domains (`lib/jid-utils.ts:39-43`); CSV escape + row limit + JID validation (`lib/broadcast-import.ts:43-50,113-115,152-167`); consistent webhook-secret redaction; `trustHost`/forwarded-host allowlist (`auth.config.ts:39`); don't return full user row from `authorize` (`lib/auth.ts:24-31`); production error boundary leaks `error.message`/`error.stack` (`app/error.tsx:77`) — dev-only; AUTH_SECRET strength check only blocks exact placeholders (`server/index.ts:29`) — require ≥32 bytes entropy; stale JWT role until refresh; telemetry default-on (`server/index.ts:116-150`).

---

## 5. Low

- **L1 — Inconsistent Zod adoption.** Only five shared schemas exist (`src/lib/validations.ts`: `createGroupSchema`, `messageContentSchema`, `broadcastSchema`, `broadcastTemplateSchema`, `stickerSchema`). An automated scan found **46 route files that parse a JSON body without referencing a shared Zod schema** (full list in Appendix B). Many have ad-hoc manual guards (e.g., send requires `message`; scheduler requires `jid/content/sendAt`; autoreply requires `keyword/response`), but constraints are uneven: message length/type, JID formats, array bounds, and enum values are often unchecked, producing `500`s instead of `400`s and allowing malformed payloads toward Baileys/Prisma. Consolidate validation into `validations.ts` and reuse it for both JSON and multipart paths.

- **L2 — Notification input/IDOR details.** IDOR protection is correct: `GET` scopes non-admins to `userId` (`notifications/route.ts:37`), `PATCH read` uses `updateMany({ where: { userId, id: { in: ids }}})` (`read/route.ts:20-26`), and `DELETE` uses `deleteMany({ where: { id, userId }})` (`delete/route.ts:18-23`). Minor gaps: `POST /api/notifications` (SUPERADMIN-only) does not validate `title/message/type/href`; `type` is not enum-checked on write (it is filtered on read), and `href` is stored and later emitted over Socket.IO — if the dashboard renders it as a raw link/`href`, a `javascript:`/data URI could be an admin-to-self stored-XSS vector (admin-only precondition). `PATCH read` does not validate that `ids` is an array of strings or cap its length (non-string values cause a Prisma `500`). Validate and sanitize.

- **L3 — Media list vs. shared sessions; path-prefix nit.** `GET /api/media` for non-admins lists only sessions where `userId = user.id` (`media/route.ts:63-67`), omitting `SessionAccess`-shared sessions, while direct file `GET /api/media/[filename]` and `DELETE /api/media` authorize via `canAccessSession` (shared allowed). Behavior is fail-closed for listing but inconsistent: shared collaborators cannot browse shared media yet can fetch/delete by exact filename. Also, the containment check in `media/[filename]/route.ts:60` uses `resolvedPath.startsWith(path.resolve(MEDIA_DIR))` without a trailing separator (the write path in `webhook.ts:498` correctly uses `mediaDir + path.sep`). Not exploitable today because filenames cannot contain `/`, `\`, or `..`, but align the check to `path.sep` for defense-in-depth.

- **L4 — Code quality / type-safety.** Several `@ts-ignore` suppress real mismatches: `settings/system/route.ts:12,25,34` (passing plain `Request` to a `NextRequest`-typed `getAuthenticatedUser`; `prisma.systemConfig` delegate), `scheduler/[sessionId]/route.ts:41`, and `bot-config/route.ts:22,90`. Widespread `any` (see stale `eslint-errors.txt`), unused variables (`isAdmin` in `autoreplies/[sessionId]/route.ts` and `autoreplies/route.ts`; unused `error` catches), and dead code (the empty self-demotion `if` in `users/[id]/route.ts:24-26`). Bot-config `update` omits `enabled` (toggling an existing config off does not persist) and `create` omits `botName` (uses default) — `bot-config/route.ts:93-142`. Session settings store unvalidated arbitrary JSON `config` (`settings/route.ts:59-65`).

- **L5 — First-user SUPERADMIN bootstrap has no setup token.** `POST /api/auth/register` makes the first account `SUPERADMIN` based solely on `userCount === 0` (`register/route.ts:18-47`). This is standard and registration is otherwise closed by default, but if the user table is ever empty/reset, anyone who reaches the endpoint first claims superadmin. `scripts/setup-admin.js` exists as an alternative; consider a one-time setup token or CLI-only bootstrap for production.

- **L6 — `NEXT_PUBLIC_SWAGGER_ENABLED` is unimplemented; docs exposure.** The flag is documented (`.env.example:77-78`) but referenced nowhere in `src/` (grep returns no usage). `GET /api/docs` (`docs/route.ts`) serves the full Swagger spec to **any** authenticated user (including `USER`), and the Swagger UI route is not gated by the flag. The spec documents admin-only endpoints; consider role-gating the spec/UI and actually honoring the env flag.

- **L7 — Stale artifacts, logs, and scratch/test files committed to the repo root.** These reference an old Windows path (`C:\Users\opc\Downloads\New folder\WA-AKG Project\WA-AKG`) and outdated route layout, and should be removed or regenerated:
  - Logs/reports: `ts_errors.log`, `ts_errors_utf8.log`, `eslint-errors.txt`, `eslint.json` (~1.7 MB), `lint_output.txt`, `tmp-missing-APIs.txt`, `all_routes.txt`, `actual_routes.txt`, `API_REFACTOR_TASK.txt`, `docs/API_ANALYSIS_REPORT.md` (overstates "no critical flaws").
  - Scratch/tests: `test_db.ts` (connects to the configured DB and **inserts then deletes a dummy `Message`**), `test-message.ts`, `test-prisma.js`, `test-media.js` (a broken stub importing a `.ts` route from Node), `lab/test-sound-sticker.ts`, root `test_db.ts`/`test-prisma.js`/`test-media.js`.
  - The stale `ts_errors_utf8.log` reports `getAuthenticatedUser` missing from `@/lib/auth`, `getSessionManager` missing from `@/modules/whatsapp/manager`, a missing `@/modules/whatsapp/store/session`, and a missing `@/components/ui/progress`. In the **current tree** the monitor routes import `getAuthenticatedUser` from `@/lib/api-auth` and `waManager` from the manager, `src/components/ui/progress.tsx` exists, and no file imports `getSessionManager` or `store/session` — so those specific errors appear resolved, but **this was not confirmed with a build/typecheck** (instructed not to run one).
  - Uncommitted: `deleted: data/media/.gitkeep`.

---

## 6. Missed Files / Endpoints / Validation

This section is the explicit coverage reconciliation so that nothing is silently omitted.

### 6.1 Endpoint inventory (current tree, authoritative)

- **89** `src/app/api/**/route.ts` files, **118** method handlers.
- By module (file count): messages 25, groups 12, chat 9, sessions 7, webhooks 4, profile 4, labels 4, system 3, notifications 3, contacts 3, users 2, scheduler 2, media 2, chats 2, autoreplies 2, auth 2, and one each of user, settings, docs.
- Method mix: 38 GET, 41 POST, 20 PUT, 4 PATCH, 15 DELETE.
- Full per-file method/auth/access matrix was generated during the audit; the only route files without an auth call are the two intentionally public auth routes (`auth/[...nextauth]`, `auth/register`). Every `[sessionId]` handler calls `canAccessSession` or `isSessionOwner`; global/admin handlers (`users`, `settings/system`, `system/monitor`, notifications broadcast) check `SUPERADMIN`; user-scoped handlers (`user/api-key`, `notifications`) use `auth()` + `session.user.id` and scope queries by `userId`.

### 6.2 IDOR / sub-resource ownership — checks present, with one exception (webhooks)

Sub-resource mutations were checked for cross-session/cross-user access and include ownership guards:

- Auto-reply update/delete: loads rule with session and compares `rule.session.sessionId !== sessionId` → 404 (`autoreplies/[sessionId]/[replyId]/route.ts:30-33,99-102`).
- Scheduler update/delete: same session comparison (`scheduler/[sessionId]/[scheduleId]/route.ts:58-61,109-112`).
- Label update/delete: `label.sessionId !== sessionId` then `canAccessSession` (`labels/[sessionId]/[labelId]/route.ts:30-38,91-99`).
- Webhook update/delete/test: **ownership filter is over-broad — see H3/H12.** The query `findFirst({ where: { id, OR: [{ sessionId: session.id }, { sessionId: null, userId: user.id }] }})` (`webhooks/[sessionId]/[id]/route.ts:40-48,111-119`; `.../test/route.ts:38-46`; logs `.../[id]/logs/route.ts`) matches **every** webhook in the session via the first branch with no `userId` constraint, so it is not a creator/owner guard for shared collaborators; PUT also returns the full row including `secret`. The list handler's secret masking (`webhooks/[sessionId]/route.ts:48-50`) and session-detail redaction (`sessions/[sessionId]/route.ts:57-62`) show the intended behavior. Fix by adding `userId: user.id` (or admin) to the `[id]` lookup and redacting `secret` in all responses.
- Broadcast template delete: `templateAccessWhere(user.id, role, sessionId, true)` scoping (`broadcast/templates/route.ts:150-155`); list/create also require session access.
- Notifications read/delete: `userId`-scoped `updateMany`/`deleteMany`.
- Media get/list/delete: auth + `canAccessSession(parsed.sessionId)` + traversal checks.
- Session access grant/revoke/list: `isSessionOwner` + owner-filtered session resolution.

### 6.3 Swagger documentation drift

`swagger.json` (86 paths / 114 operations) vs. live routes (118 operations). Normalized comparison (path params treated as wildcards):

**Live operations missing from Swagger (17):**

- `GET    /api/media`
- `DELETE /api/media`
- `GET    /api/chats/{sessionId}`
- `GET    /api/contacts/{sessionId}`
- `GET    /api/labels/{sessionId}/chats`
- `GET    /api/sessions/{sessionId}/settings`
- `GET    /api/system/monitor`
- `GET    /api/system/monitor/{sessionId}`
- `GET    /api/messages/{sessionId}/broadcast/templates`
- `POST   /api/messages/{sessionId}/broadcast/templates`
- `DELETE /api/messages/{sessionId}/broadcast/templates`
- `GET    /api/messages/{sessionId}/broadcast/templates/{templateId}`
- `PUT    /api/messages/{sessionId}/broadcast/templates/{templateId}`
- `DELETE /api/messages/{sessionId}/broadcast/templates/{templateId}`
- `GET    /api/messages/{sessionId}/broadcast/template-csv`
- `POST   /api/messages/{sessionId}/{jid}/album`
- `POST   /api/messages/{sessionId}/{jid}/audio-sticker`

**Swagger operations with no current route (13 entries; 11 truly stale + 2 NextAuth built-ins):**

- `DELETE /autoreplies/{sessionId}` — collection DELETE removed; DELETE now on `/{sessionId}/{replyId}`.
- `DELETE /labels/{sessionId}` — now `DELETE /labels/{sessionId}/{labelId}`.
- `PUT    /labels/{sessionId}` — now `PUT /labels/{sessionId}/{labelId}`.
- `DELETE /scheduler/{sessionId}` — now `DELETE /scheduler/{sessionId}/{scheduleId}`.
- `POST   /scheduler` — now `POST /scheduler/{sessionId}`.
- `DELETE /webhooks/{id}` — now `DELETE /webhooks/{sessionId}/{id}`.
- `GET    /chats/by-label/{labelId}` — now `GET /chats/{sessionId}/by-label/{labelId}`.
- `POST   /groups/{jid}/leave` — now `POST /groups/{sessionId}/{jid}/leave`.
- `PUT    /groups/{jid}/subject` — now `PUT /groups/{sessionId}/{jid}/subject`.
- `POST   /status/update` and `POST /status/{sessionId}/update` — the `src/app/api/status/` directory no longer exists; profile status is served by `PUT /api/profile/{sessionId}/status`. (Referenced by `src/lib/swagger.ts` and the dashboard API-docs page.)
- `GET /auth/csrf`, `GET /auth/session` — **not stale**: these are built-in NextAuth endpoints served by the `[...nextauth]` catch-all; they simply have no standalone `route.ts` file.

**Removed deprecated flat routes:** `all_routes.txt` lists 42 `[DEPRECATED]` entries (old flat layouts such as `/api/chat/send`, `/api/chat/read`, `/api/chat/archive`, `/api/messages/broadcast`, `/api/messages/forward`, `/api/messages/contact|location|poll|react|spam|sticker|list`, `/api/contacts`, `/api/contacts/block|unblock`, `/api/groups`, `/api/groups/create`, `/api/groups/invite/accept`, `/api/profile*`, `/api/scheduler*`, `/api/webhooks`, `/api/labels`, `/api/autoreplies`, `/api/status/update`). These flat files/directories were confirmed **absent from disk** and are not git-tracked at those paths; the new `[sessionId]`/`[jid]`-nested routes are the live implementations. `all_routes.txt`, `actual_routes.txt` ("111 routes"), and `tmp-missing-APIs.txt` ("27 undocumented") are therefore **stale Windows-era artifacts** and should not be treated as current findings.

### 6.4 Validation coverage

- **Shared Zod schemas:** only 5 (`src/lib/validations.ts`): group create, message content union, broadcast, broadcast template, sticker. A few routes define local schemas (e.g., `users/route.ts` create-user, `auth/register`, `sessions/[sessionId]/access`, broadcast/templates).
- **46 route files parse a JSON body without referencing any Zod/shared schema** (full list in Appendix B). Most still perform manual required-field checks; the gaps are type/enum/range/length/bounds validation and consistent `400` vs `500` behavior. The highest-priority validation gaps are called out in M1 (users PATCH), H2 (system settings), M4 (broadcast/multipart), L1/L2 (messaging + notifications).
- **No endpoint was found to be missing authentication or session authorization.** The "missed" items are documentation drift and input-validation consistency, not unprotected routes.

---

## 7. Security — controls verified vs gaps

### Verified working in current source

- **Authentication:** `getAuthenticatedUser()` supports API key (`x-api-key`) or NextAuth session; `auth()` used for session-only self-service routes. All non-auth routes enforce it.
- **Authorization / RBAC:** `SUPERADMIN`/`STAFF`/`USER` hierarchy (`session-access.ts`); `isAdmin`, `hasRole`, `canAccessSession` (owner/shared/admin), `isSessionOwner`, `getAccessibleSessions`. Admin-only routes (`users`, `settings/system` POST, `system/monitor`, global notifications) check `SUPERADMIN`.
- **IDOR protection:** sub-resource ownership/session comparison on autoreplies, scheduler, labels, webhooks, broadcast templates, notifications, and media (see §6.2).
- **SSRF / outbound fetch:** `validateSafeUrl` blocks non-HTTPS (webhooks), private/loopback/link-local/CGNAT/metadata IPs and localhost (direct targets); a residual DNS-rebinding/TOCTOU gap remains because the validated IP is not pinned to the actual connection — see H8; `safeFetchBuffer` re-validates each redirect hop, caps bytes, and times out; media/sticker/document URLs are materialized to buffers and raw local paths/stream uploads are rejected (`security.ts`, `media-upload.ts`, broadcast route).
- **Path traversal / uploads:** media filenames are sanitized (`safeSessionId`/`safeMessageId` allow-lists), upload names are regenerated with an extension allow-list and path containment, media is stored outside `public/`, served with `nosniff` + `private` cache, and list/delete authorize per session.
- **Webhook security:** optional HMAC-SHA256 signing (`X-Webhook-Signature`), 10–15s timeouts, manual redirects, delivery logs with retention/rotation, and secret masking on list for non-creators.
- **Credential storage:** passwords bcrypt-hashed (cost 10); API keys generated with 192 bits of entropy; Prisma parameterized queries; registration closed after first user unless explicitly enabled; first account is `SUPERADMIN`.
- **Data scoping:** session lists and media are scoped per user/shared access; shared webhook secrets are stripped in list responses; broadcast templates are scoped by session/user/global ownership.

### Gaps (cross-referenced)

- No rate limiting / brute-force or messaging-abuse controls (**H1**).
- Fail-open registration default (**H2**).
- Shared-collaborator secret exposure and inconsistent owner checks for bot-config/webhooks/media (**H3**, **M3**).
- Plaintext production `.env` secrets; plaintext API-key storage/retrieval (**H4**, **M2**).
- User-management validation/lockout and password-policy gaps (**M1**).
- No central authz wrapper / `/api` outside middleware (**M5**); no global security headers (**M6**).
- Inconsistent input validation and notification sanitization (**L1**, **L2**); media shared-session listing inconsistency (**L3**); stale docs/artifacts and unimplemented Swagger flag (**L6**, **L7**).

---

## 8. Recommendations (prioritized)

**P0 — do soon**

1. Rotate the remote DB password and `AUTH_SECRET` if the transferred `.env` may have been exposed; remove credentials from `.env` comments; add secret scanning and deployment secret management (**H4**).
2. Implement rate limiting on `/api/auth/*`, registration, broadcast, and message send/forward; or correct the misleading env documentation (**H1**).
3. Fix the settings upsert to preserve/ default `enableRegistration` to `false` (remove `?? true` fail-open) and validate settings with Zod (**H2**).
4. Lock bot-config writes and webhook mutation to owner/admin; mask `removeBgApiKey` and never return webhook `secret` in any response (including PUT/POST); align shared-access checks (**H3**, **M3**).

**P1 — current iteration**

5. Hash API keys at rest; show the raw key only once (**M2**).
6. Add `updateUserSchema`, enum/password/email validation, and last-SUPERADMIN/self-demotion protection in `users/[id]` (**M1**).
7. Add broadcast recipient/delay limits and validate multipart fields with the same schema as JSON (**M4**).
8. Introduce a `withAuth`/`withSession` wrapper or route-group middleware for uniform authz; add a CI check that every route handler calls an auth helper (**M5**).
9. Add global security headers (nosniff, frame-ancestors/X-Frame-Options, Referrer-Policy, HSTS, staged CSP) (**M6**).
10. Define `SessionAccess` roles/scopes (viewer/operator/manager) and reconcile owner vs. shared checks (**M3**).

**P2 — hardening & cleanup**

11. Expand Zod validation across the ~46 unguarded JSON-body route files; bound JID/array/text fields; return `400` for invalid input (**L1**, **L2**).
12. Validate notification `ids`/`type` and sanitize `href`; reconcile media list shared-session visibility and use `path.sep` containment (**L2**, **L3**).
13. Regenerate `swagger.json` from live routes (add the 17 missing operations; remove/rename the 11 stale entries; keep the 2 NextAuth built-ins), honor or remove `NEXT_PUBLIC_SWAGGER_ENABLED`, and consider role-gating `/api/docs` (**L6**, §6.3).
14. Delete stale logs/reports/scratch test files and the broken `test-media.js`; remove the empty self-demotion block and `@ts-ignore`s; fix bot-config `enabled`/`botName` upsert omissions; decide the `data/media/.gitkeep` deletion (**L4**, **L7**).
15. Consider a setup-token/CLI-only first-admin bootstrap for production (**L5**).
16. Run `npm run lint`, `npx tsc`/`next build`, and the test suite in CI to confirm the stale `ts_errors` are truly resolved (not run during this audit).

---

## Appendix A — Endpoint inventory

Counts per top-level module (`src/app/api`), route files only:

| Module | Files | Module | Files |
|---|---:|---|---:|
| messages | 25 | notifications | 3 |
| groups | 12 | contacts | 3 |
| chat | 9 | users | 2 |
| sessions | 7 | scheduler | 2 |
| webhooks | 4 | media | 2 |
| profile | 4 | chats | 2 |
| labels | 4 | autoreplies | 2 |
| system | 3 | auth | 2 |
| user / settings / docs | 1 each | | |

**Totals:** 89 route files · 118 handlers (38 GET, 41 POST, 20 PUT, 4 PATCH, 15 DELETE) · Swagger 86 paths / 114 operations.

Public (no auth helper) route files:

- `src/app/api/auth/[...nextauth]/route.ts` — NextAuth handlers (expected).
- `src/app/api/auth/register/route.ts` — public only for first-user bootstrap; otherwise gated by `SystemConfig.enableRegistration`.

All other 87 route files enforce authentication; session-scoped files additionally enforce `canAccessSession`/`isSessionOwner`; admin/global files enforce `SUPERADMIN`; self-service files scope by `session.user.id`.

---

## Appendix B — JSON-body routes without a shared Zod schema

Automated scan: files that call `.json()` on a request body but do **not** reference `safeParse`, `.parse(`, `z.object`, or an imported `Schema`. **46 files.** Many contain manual required-field/type guards; "no shared schema" does not mean "no validation." Grouped by module (methods shown are the exported handlers; GET-only files appear because a sibling method in the same file parses a body):

- **autoreplies**
  - `autoreplies/[sessionId]/route.ts` (GET, POST)
  - `autoreplies/[sessionId]/[replyId]/route.ts` (PUT, DELETE)
- **chat**
  - `chat/[sessionId]/check/route.ts` (POST)
  - `chat/[sessionId]/[jid]/archive/route.ts` (PUT)
  - `chat/[sessionId]/[jid]/mute/route.ts` (PUT)
  - `chat/[sessionId]/[jid]/pin/route.ts` (PUT)
  - `chat/[sessionId]/[jid]/presence/route.ts` (POST)
  - `chat/[sessionId]/[jid]/read/route.ts` (PUT)
- **groups**
  - `groups/[sessionId]/invite/accept/route.ts` (POST)
  - `groups/[sessionId]/[jid]/description/route.ts` (PUT)
  - `groups/[sessionId]/[jid]/ephemeral/route.ts` (PUT)
  - `groups/[sessionId]/[jid]/members/route.ts` (PUT)
  - `groups/[sessionId]/[jid]/settings/route.ts` (PUT)
  - `groups/[sessionId]/[jid]/subject/route.ts` (PUT)
- **labels**
  - `labels/[sessionId]/route.ts` (GET, POST)
  - `labels/[sessionId]/[labelId]/route.ts` (PUT, DELETE)
  - `labels/[sessionId]/chat/[jid]/labels/route.ts` (GET, PUT)
- **media**
  - `media/route.ts` (GET, DELETE)
- **messages**
  - `messages/[sessionId]/forward/route.ts` (POST)
  - `messages/[sessionId]/[jid]/album/route.ts` (POST)
  - `messages/[sessionId]/[jid]/contact/route.ts` (POST)
  - `messages/[sessionId]/[jid]/interactive/route.ts` (POST)
  - `messages/[sessionId]/[jid]/list/route.ts` (POST)
  - `messages/[sessionId]/[jid]/location/route.ts` (POST)
  - `messages/[sessionId]/[jid]/poll/route.ts` (POST)
  - `messages/[sessionId]/[jid]/reply/route.ts` (POST)
  - `messages/[sessionId]/[jid]/send/route.ts` (POST)
  - `messages/[sessionId]/[jid]/spam/route.ts` (POST)
  - `messages/[sessionId]/[jid]/sticker/route.ts` (POST)
  - `messages/[sessionId]/[jid]/[messageId]/route.ts` (DELETE, PATCH)
  - `messages/[sessionId]/[jid]/[messageId]/react/route.ts` (POST)
  - `messages/[sessionId]/[jid]/[messageId]/reply/route.ts` (POST)
  - `messages/[sessionId]/[jid]/[messageId]/star/route.ts` (POST)
- **notifications**
  - `notifications/route.ts` (GET, POST)
  - `notifications/read/route.ts` (PATCH)
- **profile**
  - `profile/[sessionId]/name/route.ts` (PUT)
  - `profile/[sessionId]/status/route.ts` (PUT)
- **scheduler**
  - `scheduler/[sessionId]/route.ts` (GET, POST)
  - `scheduler/[sessionId]/[scheduleId]/route.ts` (PUT, DELETE)
- **sessions**
  - `sessions/route.ts` (GET, POST)
  - `sessions/[sessionId]/[action]/route.ts` (POST)
  - `sessions/[sessionId]/bot-config/route.ts` (GET, POST)
  - `sessions/[sessionId]/settings/route.ts` (GET, PATCH, DELETE)
- **settings / users / webhooks**
  - `settings/system/route.ts` (GET, POST)
  - `users/[id]/route.ts` (PATCH, DELETE)
  - `webhooks/[sessionId]/route.ts` (GET, POST)
  - `webhooks/[sessionId]/[id]/route.ts` (PUT, DELETE)

> Note: routes that accept `multipart/form-data` (e.g., broadcast, profile/group picture, chat profile-picture) and GET-only handlers are not fully represented by a JSON-body scan; several already use `safeParse` on the JSON path or manual `FormData` guards. The recommendation (L1/M4) is to apply the same schema-driven validation to those paths and to bound all arrays, enums, lengths, and numeric ranges.

---

*End of report. No application source, configuration, or dependency was modified. The only file added is `AUDIT_REPORT.md`.*
