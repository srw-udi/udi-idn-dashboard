import { test } from "node:test";
import assert from "node:assert/strict";
import { allowDevLogin, can, checkMemberChange, devLoginEnabled, isAllowedGoogleProfile, publicPreviewEnabled, roleFor, type Member } from "./access";

const members: Member[] = [
  { email: "sandy@udimpact.ai", role: "admin" },
  { email: "dinda@udimpact.ai", role: "editor" },
  { email: "kusuma@udimpact.ai", role: "editor" },
];

test("Google sign-in: only verified accounts of the Workspace domain", () => {
  assert.equal(isAllowedGoogleProfile({ email: "a@udimpact.ai", email_verified: true, hd: "udimpact.ai" }), true);
  assert.equal(isAllowedGoogleProfile({ email: "A@UDIMPACT.AI", email_verified: true, hd: "udimpact.ai" }), true);
  // hd is missing on personal Gmail accounts, even if the address looks right
  assert.equal(isAllowedGoogleProfile({ email: "a@udimpact.ai", email_verified: true }), false);
  assert.equal(isAllowedGoogleProfile({ email: "a@udimpact.ai", email_verified: false, hd: "udimpact.ai" }), false);
  assert.equal(isAllowedGoogleProfile({ email: "a@gmail.com", email_verified: true, hd: "gmail.com" }), false);
  assert.equal(isAllowedGoogleProfile({ email: "a@evil-udimpact.ai", email_verified: true, hd: "udimpact.ai" }), false);
  assert.equal(isAllowedGoogleProfile({ email: "a@udimpact.ai.evil.com", email_verified: true, hd: "udimpact.ai" }), false);
  assert.equal(isAllowedGoogleProfile({ email: null, email_verified: true, hd: "udimpact.ai" }), false);
});

test("roles: listed members keep their role, the rest of the domain can only view", () => {
  assert.equal(roleFor("sandy@udimpact.ai", members), "admin");
  assert.equal(roleFor(" Dinda@UDIMPACT.ai ", members), "editor");
  assert.equal(roleFor("someone@udimpact.ai", members), "viewer");
  assert.equal(roleFor("someone@gmail.com", members), null);
});

test("can: viewer < editor < admin", () => {
  assert.equal(can("viewer", "view"), true);
  assert.equal(can("viewer", "edit"), false);
  assert.equal(can("editor", "edit"), true);
  assert.equal(can("editor", "admin"), false);
  assert.equal(can("admin", "admin"), true);
  assert.equal(can(null, "view"), false);
});

test("member changes: domain only, never your own role, never the last admin", () => {
  const actor = "sandy@udimpact.ai";
  assert.equal(checkMemberChange(members, { email: "new@udimpact.ai", role: "editor" }, actor), null);
  assert.equal(checkMemberChange(members, { email: "dinda@udimpact.ai", role: null }, actor), null);
  assert.equal(checkMemberChange(members, { email: "x@gmail.com", role: "editor" }, actor), "outside_domain");
  assert.equal(checkMemberChange(members, { email: "SANDY@udimpact.ai", role: "editor" }, actor), "own_role");
  const twoAdmins: Member[] = [...members, { email: "b@udimpact.ai", role: "admin" }];
  assert.equal(checkMemberChange(twoAdmins, { email: "b@udimpact.ai", role: null }, actor), null);
  assert.equal(checkMemberChange(members, { email: "sandy@udimpact.ai", role: null }, "b@udimpact.ai"), "last_admin");
  assert.equal(checkMemberChange(members, { email: "dinda@udimpact.ai", role: "editor" }, "dinda@udimpact.ai"), "own_role");
});

test("dev login: only in `next dev`, only when asked, never on Vercel", () => {
  assert.equal(devLoginEnabled({ NODE_ENV: "development", DEV_LOGIN: "1" }), true);
  assert.equal(devLoginEnabled({ NODE_ENV: "development" }), false);
  assert.equal(devLoginEnabled({ NODE_ENV: "production", DEV_LOGIN: "1" }), false);
  assert.equal(devLoginEnabled({ NODE_ENV: "development", DEV_LOGIN: "1", VERCEL: "1" }), false);
});

test("dev login still keeps the domain rule", () => {
  const env = { NODE_ENV: "development", DEV_LOGIN: "1" };
  assert.equal(allowDevLogin("dinda@udimpact.ai", env), true);
  assert.equal(allowDevLogin("x@gmail.com", env), false);
  assert.equal(allowDevLogin("dinda@udimpact.ai", { NODE_ENV: "production", DEV_LOGIN: "1" }), false);
});

test("open preview: only when PUBLIC_PREVIEW is exactly 1", () => {
  assert.equal(publicPreviewEnabled({ PUBLIC_PREVIEW: "1" }), true);
  assert.equal(publicPreviewEnabled({ PUBLIC_PREVIEW: "true" }), false);
  assert.equal(publicPreviewEnabled({}), false);
});
