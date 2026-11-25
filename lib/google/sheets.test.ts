// The service-account reader for Google Sheets, without network: the JWT is
// checked with a throwaway key pair, the grid conversion with a sample reply.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { gridToSheet, parseServiceAccount, sheetIdOf, signJwt } from "./sheets";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const pem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const saJson = JSON.stringify({ type: "service_account", client_email: "reader@proj.iam.gserviceaccount.com", private_key: pem });

test("the service account JSON: e-mail and key, or null when unusable", () => {
  assert.deepEqual(parseServiceAccount(saJson), { email: "reader@proj.iam.gserviceaccount.com", key: pem });
  // pasted into an env var, the key's newlines often arrive as \n
  assert.equal(parseServiceAccount(JSON.stringify({ client_email: "a@b", private_key: pem.replace(/\n/g, "\\n") }))?.key, pem);
  assert.equal(parseServiceAccount(""), null);
  assert.equal(parseServiceAccount("{not json"), null);
  assert.equal(parseServiceAccount(JSON.stringify({ client_email: "a@b" })), null);
});

test("the JWT for Google's token endpoint is signed RS256 and read-only in scope", () => {
  const sa = parseServiceAccount(saJson)!;
  const jwt = signJwt(sa, "https://www.googleapis.com/auth/spreadsheets.readonly", 1_800_000_000);
  const [h, p, s] = jwt.split(".");
  const dec = (x: string) => JSON.parse(Buffer.from(x, "base64url").toString());
  assert.deepEqual(dec(h), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(dec(p), { iss: sa.email, scope: "https://www.googleapis.com/auth/spreadsheets.readonly",
    aud: "https://oauth2.googleapis.com/token", iat: 1_800_000_000, exp: 1_800_003_600 });
  const v = createVerify("RSA-SHA256"); v.update(`${h}.${p}`);
  assert.equal(v.verify(publicKey, Buffer.from(s, "base64url")), true);
});

test("a sheet link or a bare id gives the id", () => {
  assert.equal(sheetIdOf("https://docs.google.com/spreadsheets/d/1AbC_d-9/edit#gid=0"), "1AbC_d-9");
  assert.equal(sheetIdOf(" 1AbC_d-9 "), "1AbC_d-9");
  assert.equal(sheetIdOf("https://example.com/x"), null);
});

test("the grid becomes rows of {text, link}: formatted values, hyperlinks kept, gaps filled", () => {
  const grid = { sheets: [{ properties: { title: "indonesia" }, data: [{ rowData: [
    { values: [{ formattedValue: "Creator Name" }, { formattedValue: "Client Company Name" }] },
    { values: [{ formattedValue: "Kusuma" }, {}, { formattedValue: "link", hyperlink: "https://x.slack.com/a" }] },
    {},
  ] }] }] };
  assert.deepEqual(gridToSheet(grid), { name: "indonesia", rows: [
    [{ text: "Creator Name" }, { text: "Client Company Name" }],
    [{ text: "Kusuma" }, { text: "" }, { text: "link", link: "https://x.slack.com/a" }],
    [],
  ] });
  assert.equal(gridToSheet({}), null);
});
