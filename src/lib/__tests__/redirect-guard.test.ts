import test from "node:test";
import assert from "node:assert/strict";
import { safeCallbackUrl } from "../redirect-guard";

test("allows same-origin relative paths", () => {
    assert.equal(safeCallbackUrl("/dashboard"), "/dashboard");
    assert.equal(safeCallbackUrl("/"), "/");
    assert.equal(safeCallbackUrl("/sessions/abc?tab=messages#top"), "/sessions/abc?tab=messages#top");
    assert.equal(safeCallbackUrl("  /dashboard  "), "/dashboard");
});

test("falls back for absolute and external URLs", () => {
    assert.equal(safeCallbackUrl("https://evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("http://evil.example/path"), "/dashboard");
    assert.equal(safeCallbackUrl("https://evil.example/dashboard"), "/dashboard");
    assert.equal(safeCallbackUrl("javascript:alert(1)"), "/dashboard");
    assert.equal(safeCallbackUrl("data:text/html,<script>alert(1)</script>"), "/dashboard");
    assert.equal(safeCallbackUrl("mailto:attacker@example.com"), "/dashboard");
    assert.equal(safeCallbackUrl("evil.example/path"), "/dashboard");
    assert.equal(safeCallbackUrl("dashboard"), "/dashboard");
});

test("blocks protocol-relative and backslash-relative URLs", () => {
    assert.equal(safeCallbackUrl("//evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("//evil.example/dashboard"), "/dashboard");
    // "/\evil.example" (slash + backslash + host) — browsers normalize \ to /
    assert.equal(safeCallbackUrl("/\\evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("/\\/evil.example"), "/dashboard");
});

test("blocks whitespace-smuggled protocol-relative hosts", () => {
    // Tab/newline are stripped by browsers before URL parsing.
    assert.equal(safeCallbackUrl("/\t/evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("/\n/evil.example"), "/dashboard");
    assert.equal(safeCallbackUrl("/\t\\evil.example"), "/dashboard");
});

test("falls back for empty or non-string input", () => {
    assert.equal(safeCallbackUrl(""), "/dashboard");
    assert.equal(safeCallbackUrl("   "), "/dashboard");
    assert.equal(safeCallbackUrl(null), "/dashboard");
    assert.equal(safeCallbackUrl(undefined), "/dashboard");
    assert.equal(safeCallbackUrl(123), "/dashboard");
    assert.equal(safeCallbackUrl({}), "/dashboard");
});

test("respects a custom fallback", () => {
    assert.equal(safeCallbackUrl("https://evil.example", "/"), "/");
    assert.equal(safeCallbackUrl("/ok", "/"), "/ok");
    assert.equal(safeCallbackUrl(null, "/auth/login"), "/auth/login");
});
