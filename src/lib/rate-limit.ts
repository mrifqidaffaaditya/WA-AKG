/**
 * Tiny in-process fixed-window rate limiter (no dependencies).
 *
 * State is per Node instance. shortcut: in-memory buckets do not sync across
 * server replicas and reset on restart; move to Redis/Upstash when running more
 * than one production instance or when limits must survive restarts.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export type RateLimitResult = {
    allowed: boolean;
    remaining: number;
    resetAt: number;
};

/**
 * Record one hit for `key` and report whether it is within `limit` per
 * `windowMs`. Time is injectable (`now`) for deterministic tests.
 */
export function fixedWindowLimit(
    key: string,
    limit: number,
    windowMs: number,
    now: number = Date.now()
): RateLimitResult {
    let bucket = buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(key, bucket);
    }

    bucket.count += 1;

    return {
        allowed: bucket.count <= limit,
        remaining: Math.max(0, limit - bucket.count),
        resetAt: bucket.resetAt,
    };
}

/** Delete buckets whose window has elapsed. Call periodically to bound Map size. */
export function sweepExpiredBuckets(now: number = Date.now()): void {
    for (const [key, bucket] of buckets) {
        if (bucket.resetAt <= now) {
            buckets.delete(key);
        }
    }
}
