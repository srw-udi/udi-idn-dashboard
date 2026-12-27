// Makes GOOGLE_CALENDAR_REFRESH_TOKEN (lib/google/calendar.ts). Run it once:
//   npx tsx scripts/calendar-token.ts
// and sign in as the account that should send the follow-up invitations.
// Before that, in Google Cloud, on the sign-in's project: enable the Google
// Calendar API, add the scope calendar.events to the consent screen, and add
// http://localhost:3399 to the OAuth client's authorised redirect URIs.
// The token is printed here only: put it in Vercel's environment variables.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { config } from "dotenv";
import { CALENDAR_SCOPE } from "../lib/google/calendar";

config({ path: [".env.local", ".env"], quiet: true });
const { AUTH_GOOGLE_ID: id, AUTH_GOOGLE_SECRET: secret } = process.env;
if (!id || !secret) { console.error("AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are needed (.env.local)."); process.exit(1); }

const redirect = "http://localhost:3399";
const state = randomBytes(16).toString("hex");
const ask = new URL("https://accounts.google.com/o/oauth2/v2/auth");
ask.search = new URLSearchParams({ client_id: id, redirect_uri: redirect, response_type: "code", scope: CALENDAR_SCOPE,
  access_type: "offline", prompt: "consent select_account", state }).toString();

const server = createServer(async (req, res) => {
  const q = new URL(req.url ?? "/", redirect).searchParams;
  if (q.get("state") !== state || !q.get("code")) { res.writeHead(400).end("Not the expected reply."); return; }
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({
    code: q.get("code")!, client_id: id, client_secret: secret, redirect_uri: redirect, grant_type: "authorization_code" }) });
  const j = (await r.json()) as { refresh_token?: string; error?: string };
  res.end(j.refresh_token ? "Done. You can close this tab." : "Google gave no token; see the terminal.");
  console.log(j.refresh_token ? `\nGOOGLE_CALENDAR_REFRESH_TOKEN=${j.refresh_token}\n` : `Failed: ${j.error ?? r.status}`);
  server.close();
  process.exit(j.refresh_token ? 0 : 1);
});
server.listen(3399, "127.0.0.1", () => console.log(`Open this link and sign in as the sender:\n\n${ask}\n`));
