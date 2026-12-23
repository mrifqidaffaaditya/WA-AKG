import test from "node:test";
import assert from "node:assert/strict";
import { fixedWindowLimit, sweepExpiredBuckets } from "../rate-limit";

test("allows exactly the limit then blocks within the same window", () => {
    const now = 1_000;
    for (let i = 1; i <= 5; i++) {
        const result = fixedWindowLimit("key-allow", 5, 60_000, now);
        assert.equal(result.allowed, true, `attempt ${i} should be allowed`);
        assert.equal(result.remaining, 5 - i);
    }

    const blocked = fixedWindowLimit("key-allow", 5, 60_000, now);
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.remaining, 0);
});

test("resets after the window elapses", () => {
    const start = 10_000;
    for (let i = 0; i < 3; i++) {
        fixedWindowLimit("key-reset", 3, 10_000, start);
    }
    assert.equal(fixedWindowLimit("key-reset", 3, 10_000, start).allowed, false);

    // Still blocked one millisecond before resetAt.
    assert.equal(fixedWindowLimit("key-reset", 3, 10_000, start + 9_999).allowed, false);

    // New window once resetAt has passed.
    const after = fixedWindowLimit("key-reset", 3, 10_000, start + 10_001);
    assert.equal(after.allowed, true);
    assert.equal(after.remaining, 2);
});

test("isolates buckets by key", () => {
    assert.equal(fixedWindowLimit("key-a", 1, 1_000, 0).allowed, true);
    assert.equal(fixedWindowLimit("key-a", 1, 1_000, 0).allowed, false);
    assert.equal(fixedWindowLimit("key-b", 1, 1_000, 0).allowed, true);
});

test("sweepExpiredBuckets removes only elapsed windows", () => {
    // "old" window: resetAt = 1_000; "fresh" window: resetAt = 1_500.
    fixedWindowLimit("key-old", 5, 1_000, 0);
    fixedWindowLimit("key-fresh", 5, 1_000, 500);

    sweepExpiredBuckets(1_200);

    // "old" was swept: next hit starts a fresh window (count 1, remaining 4).
    const oldAfter = fixedWindowLimit("key-old", 5, 1_000, 1_200);
    assert.equal(oldAfter.allowed, true);
    assert.equal(oldAfter.remaining, 4);

    // "fresh" survived: it already had 1 hit, so this is count 2 (remaining 3).
    const freshAfter = fixedWindowLimit("key-fresh", 5, 1_000, 1_200);
    assert.equal(freshAfter.allowed, true);
    assert.equal(freshAfter.remaining, 3);

    // After everything expires, sweep clears all.
    sweepExpiredBuckets(5_000);
    const freshAgain = fixedWindowLimit("key-fresh", 5, 1_000, 5_000);
    assert.equal(freshAgain.remaining, 4);
});
