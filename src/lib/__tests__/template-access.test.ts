import test from "node:test";
import assert from "node:assert/strict";
import { templateAccessWhere } from "@/lib/broadcast-template-access";

const or = (w: any) => w.OR as any[];

test("templateAccessWhere scopes reads to own session, own templates and global", () => {
    const w = templateAccessWhere("u1", "USER", "s1");
    assert.deepEqual(or(w), [
        { sessionId: "s1" },
        { sessionId: null, userId: "u1" },
        { sessionId: null, userId: null }
    ]);
});

test("templateAccessWhere excludes global templates from non-superadmin writes", () => {
    const w = templateAccessWhere("u1", "USER", "s1", true);
    assert.deepEqual(or(w), [
        { sessionId: "s1" },
        { sessionId: null, userId: "u1" }
    ]);
    const staff = templateAccessWhere("u1", "STAFF", "s1", true);
    assert.equal(or(staff).some((c) => c.userId === null && c.sessionId === null), false);
});

test("templateAccessWhere keeps global templates writable for SUPERADMIN", () => {
    const w = templateAccessWhere("a1", "SUPERADMIN", "s1", true);
    assert.deepEqual(or(w), [
        { sessionId: "s1" },
        { sessionId: null, userId: "a1" },
        { sessionId: null, userId: null }
    ]);
});
