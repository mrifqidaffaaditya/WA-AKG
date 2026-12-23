import { test } from "node:test";
import assert from "node:assert/strict";
import {
    globalWebhookFanoutIds,
    isSessionWebhookAuthorized,
} from "../webhook";

const OWNER = "user-owner";
const COLLAB = "user-collab";
const REVOKED = "user-revoked";
const SUPER = "user-superadmin";
const OTHER_TENANT_OWNER = "user-other-tenant";

test("H-07: global fan-out excludes unrelated superadmins by default (opt-in flag off)", () => {
    const ids = globalWebhookFanoutIds(
        OWNER,
        [COLLAB],
        [SUPER],
        false // SUPERADMIN_GLOBAL_WEBHOOKS unset/false
    );

    assert.ok(ids.includes(OWNER), "session owner always receives");
    assert.ok(ids.includes(COLLAB), "current collaborator receives");
    assert.ok(!ids.includes(SUPER), "unrelated superadmin must NOT be added to cross-tenant fan-out");
    assert.ok(!ids.includes(OTHER_TENANT_OWNER));
});

test("H-07: superadmin global fan-out is restored only when explicitly opted in", () => {
    const ids = globalWebhookFanoutIds(
        OWNER,
        [COLLAB],
        [SUPER],
        true // SUPERADMIN_GLOBAL_WEBHOOKS=true
    );

    assert.ok(ids.includes(SUPER), "opt-in adds superadmin ids for legacy cross-tenant delivery");
    assert.ok(ids.includes(OWNER));
    assert.ok(ids.includes(COLLAB));
});

test("H-07: fan-out ids are de-duplicated (superadmin who is also owner/collaborator)", () => {
    const ids = globalWebhookFanoutIds(OWNER, [OWNER, COLLAB], [OWNER, SUPER], true);
    assert.equal(new Set(ids).size, ids.length, "no duplicate ids");
    assert.ok(ids.includes(OWNER));
    assert.ok(ids.includes(SUPER));
});

test("H-12: session webhook authorized for owner, current collaborator, or superadmin", () => {
    const collaboratorIds = [COLLAB];
    const superadminIds = [SUPER];

    assert.equal(
        isSessionWebhookAuthorized(OWNER, OWNER, collaboratorIds, superadminIds),
        true,
        "session owner"
    );
    assert.equal(
        isSessionWebhookAuthorized(COLLAB, OWNER, collaboratorIds, superadminIds),
        true,
        "current SessionAccess collaborator"
    );
    assert.equal(
        isSessionWebhookAuthorized(SUPER, OWNER, collaboratorIds, superadminIds),
        true,
        "superadmin owner"
    );
});

test("H-12: revoked/ex-collaborator webhook owner is denied delivery", () => {
    // REVOKED is neither the owner nor a current collaborator nor a superadmin.
    const authorized = isSessionWebhookAuthorized(
        REVOKED,
        OWNER,
        [COLLAB], // REVOKED's SessionAccess row was deleted
        [SUPER]
    );
    assert.equal(authorized, false, "revoked collaborator's session webhook must be skipped");

    // Sanity: the same id would be allowed while still an active collaborator.
    assert.equal(
        isSessionWebhookAuthorized(REVOKED, OWNER, [COLLAB, REVOKED], [SUPER]),
        true,
        "active collaborator is allowed before revocation"
    );
});

test("H-12: a different tenant's owner is not authorized for this session's webhook", () => {
    assert.equal(
        isSessionWebhookAuthorized(OTHER_TENANT_OWNER, OWNER, [COLLAB], [SUPER]),
        false
    );
});
