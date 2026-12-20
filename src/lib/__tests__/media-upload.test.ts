import test from "node:test";
import assert from "node:assert/strict";
import { safeUploadFilename, isAllowedMediaUrl } from "@/lib/media-upload";
import { isValidCustomSessionId } from "@/lib/session-id";

test("safeUploadFilename blocks traversal and script extensions", () => {
    const name = safeUploadFilename("../../../app/public/shell", "x.html", "abcd1234", "document");
    assert.equal(name, "apppublicshell-abcd1234.bin");
    assert.equal(name.includes("/"), false);
    assert.equal(name.includes(".."), false);

    assert.equal(safeUploadFilename("sess-1", "photo.PNG", "ab", "image"), "sess-1-ab.png");
    assert.equal(safeUploadFilename("sess-1", "evil.js", "ab", "document"), "sess-1-ab.bin");
    assert.equal(safeUploadFilename("..", "noext", "ab", "image"), "session-ab.jpeg");
});

test("isAllowedMediaUrl only accepts uploaded media paths and http(s) URLs", () => {
    assert.equal(isAllowedMediaUrl("/api/media/abc.jpg"), true);
    assert.equal(isAllowedMediaUrl("https://cdn.example.com/a.pdf"), true);
    assert.equal(isAllowedMediaUrl("http://cdn.example.com/a.pdf"), true);
    for (const bad of [".env", "/app/.env", "file:///app/.env", "HTTP://169.254.169.254/", "data:text/html,x"]) {
        assert.equal(isAllowedMediaUrl(bad), false, bad);
    }
});

test("isValidCustomSessionId rejects traversal and cuid-like collisions are checked elsewhere", () => {
    assert.equal(isValidCustomSessionId("my-wa-bot_1"), true);
    assert.equal(isValidCustomSessionId("../evil"), false);
    assert.equal(isValidCustomSessionId("a/b"), false);
    assert.equal(isValidCustomSessionId("ab"), false);
    assert.equal(isValidCustomSessionId("x".repeat(65)), false);
});
