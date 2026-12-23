/**
 * Validate a post-login redirect target against open redirects.
 *
 * Only same-origin absolute paths are allowed. Rejected:
 *  - absolute URIs with a scheme (`https:`, `http:`, `javascript:`, `data:`, ...)
 *  - protocol-relative URLs (`//evil.example`)
 *  - backslash-relative URLs (`/\evil.example` — browsers treat `\` as `/`)
 *  - anything that does not start with `/`
 *
 * Returns the normalized path when safe, otherwise `fallback` (`/dashboard`).
 */
export function safeCallbackUrl(input: unknown, fallback = "/dashboard"): string {
    if (typeof input !== "string") return fallback;

    // Browsers trim leading/trailing whitespace and strip tabs/newlines before
    // navigating; normalize the same way so they cannot smuggle a host past the
    // prefix checks (e.g. "/\t/evil.example" -> "//evil.example").
    const url = input.replace(/[\t\n\r]/g, "").trim();
    if (!url) return fallback;

    // Absolute scheme: https:, http:, javascript:, data:, mailto:, ...
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return fallback;

    // Same-origin absolute path only.
    if (!url.startsWith("/")) return fallback;

    // Not protocol-relative ("//host") or backslash-relative ("/\host").
    if (url.startsWith("//") || url.startsWith("/\\")) return fallback;

    return url;
}
