import test from "node:test";
import assert from "node:assert/strict";
import dns from "dns";
import { isPrivateOrReservedIp, validateSafeUrl, materializeSafeMediaPayload, createPinnedLookup } from "../security";

test("isPrivateOrReservedIp correctly identifies unsafe IPs", () => {
    // Unsafe IPv4
    assert.strictEqual(isPrivateOrReservedIp("127.0.0.1"), true, "Loopback must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("10.0.0.5"), true, "10.0.0.0/8 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("172.16.0.1"), true, "172.16.0.0/12 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("172.31.255.255"), true, "172.31.255.255 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("192.168.1.1"), true, "192.168.0.0/16 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("169.254.169.254"), true, "Cloud metadata 169.254 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("100.64.0.1"), true, "CGNAT 100.64 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("100.127.255.255"), true, "CGNAT 100.127 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("0.0.0.0"), true, "0.0.0.0 must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("255.255.255.255"), true, "Broadcast must be unsafe");

    // Unsafe IPv6
    assert.strictEqual(isPrivateOrReservedIp("::1"), true, "IPv6 loopback must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("::"), true, "IPv6 unspecified must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("fe80::1"), true, "IPv6 link-local must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("fc00::1"), true, "IPv6 unique local must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("fd12:3456::1"), true, "IPv6 unique local (fd) must be unsafe");
    assert.strictEqual(isPrivateOrReservedIp("::ffff:127.0.0.1"), true, "IPv4-mapped loopback must be unsafe");

    // Safe Public IPs
    assert.strictEqual(isPrivateOrReservedIp("8.8.8.8"), false, "Google DNS must be safe");
    assert.strictEqual(isPrivateOrReservedIp("1.1.1.1"), false, "Cloudflare DNS must be safe");
    assert.strictEqual(isPrivateOrReservedIp("93.184.216.34"), false, "example.com IP must be safe");
});

test("validateSafeUrl blocks SSRF and invalid protocols", async () => {
    // Malformed & local file paths
    const local1 = await validateSafeUrl("/app/.env");
    assert.strictEqual(local1.valid, false);

    const local2 = await validateSafeUrl("./.env");
    assert.strictEqual(local2.valid, false);

    const fileScheme = await validateSafeUrl("file:///app/.env");
    assert.strictEqual(fileScheme.valid, false);

    // Localhost & private IPs
    const localhost = await validateSafeUrl("http://localhost:3000", { allowHttp: true });
    assert.strictEqual(localhost.valid, false);

    const loopback = await validateSafeUrl("http://127.0.0.1:3000", { allowHttp: true });
    assert.strictEqual(loopback.valid, false);

    const metadata = await validateSafeUrl("http://169.254.169.254/latest/meta-data/", { allowHttp: true });
    assert.strictEqual(metadata.valid, false);

    // Default requires HTTPS
    const httpDefault = await validateSafeUrl("http://example.com/test.jpg");
    assert.strictEqual(httpDefault.valid, false, "Should require HTTPS by default");
});

test("materializeSafeMediaPayload blocks local file access", async () => {
    // Attempt to leak /app/.env via document
    await assert.rejects(
        async () => {
            await materializeSafeMediaPayload({
                document: { url: "/app/.env" },
                mimetype: "text/plain",
                fileName: "loot.txt"
            });
        },
        /SSRF Prevention|Malformed URL|Failed to process document media/,
        "Must reject local file path in document"
    );

    // Attempt to leak via image
    await assert.rejects(
        async () => {
            await materializeSafeMediaPayload({
                image: { url: "./.env" }
            });
        },
        /SSRF Prevention|Malformed URL|Failed to process image media/,
        "Must reject local file path in image"
    );

    // Attempt stream injection
    await assert.rejects(
        async () => {
            await materializeSafeMediaPayload({
                document: { stream: {} }
            });
        },
        /Stream uploads are not permitted/,
        "Must reject stream payload"
    );

    // Attempt to leak via thumbnail
    await assert.rejects(
        async () => {
            await materializeSafeMediaPayload({
                thumbnail: "/app/.env"
            });
        },
        /SSRF Prevention|Malformed URL|Failed to process thumbnail media/,
        "Must reject local file path in thumbnail"
    );

    // Attempt to leak via header media
    await assert.rejects(
        async () => {
            await materializeSafeMediaPayload({
                header: {
                    image: { url: "/app/.env" }
                }
            });
        },
        /SSRF Prevention|Malformed URL|Failed to process image media/,
        "Must reject local file path in header media"
    );

    // Attempt to leak via album items
    await assert.rejects(
        async () => {
            const items = [{ image: { url: "/app/.env" } }];
            await Promise.all(items.map(item => materializeSafeMediaPayload(item)));
        },
        /SSRF Prevention|Malformed URL|Failed to process image media/,
        "Must reject local file path in album items"
    );
});

test("createPinnedLookup returns the validated IP and performs no DNS lookup", async () => {
    const pinnedIps = ["93.184.216.34"];
    const lookup = createPinnedLookup(pinnedIps);

    let dnsLookups = 0;
    const originalLookup = dns.lookup;
    (dns as any).lookup = (...args: any[]) => {
        dnsLookups += 1;
        args[args.length - 1](new Error("pinned lookup must not call dns.lookup"));
    };

    try {
        // all:false -> single (address, family)
        const single = await new Promise<{ address: string; family: number }>((resolve, reject) => {
            lookup("attacker.example", { all: false, family: 0 }, (err: Error | null, address: string, family: number) => {
                if (err) reject(err);
                else resolve({ address, family });
            });
        });
        assert.equal(single.address, "93.184.216.34");
        assert.equal(single.family, 4);

        // all:true -> array of {address, family}
        const all = await new Promise<{ address: string; family: number }[]>((resolve, reject) => {
            lookup("attacker.example", { all: true }, (err: Error | null, addresses: { address: string; family: number }[]) => {
                if (err) reject(err);
                else resolve(addresses);
            });
        });
        assert.deepEqual(all, [{ address: "93.184.216.34", family: 4 }]);

        // The pin is returned for any requested hostname: the connector must not re-resolve DNS.
        const otherHost = await new Promise<string>((resolve, reject) => {
            lookup("rebind.attacker.test", { all: false }, (err: Error | null, address: string) => {
                if (err) reject(err);
                else resolve(address);
            });
        });
        assert.equal(otherHost, "93.184.216.34");

        assert.equal(dnsLookups, 0, "pinned connector lookup must not invoke dns.lookup");
    } finally {
        (dns as any).lookup = originalLookup;
    }
});

test("SSRF DNS rebinding: validated public IP is pinned and a later private resolution is never used", async () => {
    const publicIp = "93.184.216.34";
    const rebindIp = "169.254.169.254"; // link-local cloud metadata

    const originalPromisesLookup = dns.promises.lookup;
    const originalCallbackLookup = dns.lookup;

    try {
        // Stateful authoritative DNS: first query (validation) returns the public IP; any later
        // query (the fetch-time re-resolution after a short TTL / rebind) returns the metadata IP.
        let queries = 0;
        (dns.promises as any).lookup = async (_hostname: string, options?: any) => {
            queries += 1;
            const address = queries === 1 ? publicIp : rebindIp;
            return options && options.all ? [{ address, family: 4 }] : { address, family: 4 };
        };

        // Tripwire for the connector path: a fresh callback-style resolution would yield the rebind.
        let connectorDnsCalls = 0;
        (dns as any).lookup = (_hostname: string, options: any, callback: any) => {
            connectorDnsCalls += 1;
            const cb = typeof options === "function" ? options : callback;
            process.nextTick(() => cb(null, rebindIp, 4));
        };

        // 1) Validation resolves and approves the first (public) answer.
        const val = await validateSafeUrl("https://rebind.example/media.jpg");
        assert.equal(val.valid, true, val.error);
        assert.deepEqual(val.resolvedIps, [publicIp]);

        // 2) The attacker DNS has rebinded: a second, fresh resolution now returns a private IP.
        const secondResolution = await (dns.promises as any).lookup("rebind.example", { all: true });
        assert.equal(secondResolution[0].address, rebindIp);
        assert.equal(isPrivateOrReservedIp(rebindIp), true, "rebind target must be a blocked address");

        // 3) The actual connection uses the pinned lookup built from the validated IPs.
        const pinned = createPinnedLookup(val.resolvedIps ?? []);
        const connectedAddress = await new Promise<string>((resolve, reject) => {
            pinned("rebind.example", { all: false }, (err: Error | null, address: string) => {
                if (err) reject(err);
                else resolve(address);
            });
        });

        assert.equal(connectedAddress, publicIp, "connector must use the validated public IP");
        assert.notEqual(connectedAddress, rebindIp, "must not connect to the rebinded private/metadata IP");
        assert.equal(connectorDnsCalls, 0, "pinned connector must not perform a new dns.lookup");
    } finally {
        (dns.promises as any).lookup = originalPromisesLookup;
        (dns as any).lookup = originalCallbackLookup;
    }
});
