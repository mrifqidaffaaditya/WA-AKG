// Custom session ids share the URL namespace with Session.id (cuid) lookups, so they must be
// simple slugs and must never collide with an existing session id or slug (GHSA-c7xh-4972-89pv).
export function isValidCustomSessionId(sessionId: string): boolean {
    return /^[A-Za-z0-9_-]{3,64}$/.test(sessionId);
}
