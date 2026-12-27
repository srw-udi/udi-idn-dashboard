// lib/google/calendar.ts — follow-up events for the contact directory. One
// Google account (the sender) organizes every event and invites the contact's
// owner and the leader, so the event is on both their calendars. No SDK.
//
//   GOOGLE_CALENDAR_REFRESH_TOKEN  the sender's token, scope calendar.events
//                                  (scripts/calendar-token.ts makes it)
//   AUTH_GOOGLE_ID, AUTH_GOOGLE_SECRET  the sign-in's OAuth client
// Server-only: the token never reaches the browser.
import { createHash } from "node:crypto";

export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar.events";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const ZONE = "Asia/Jakarta";
const TIMEOUT = 8_000;

export type CalendarConfig = { clientId: string; clientSecret: string; refreshToken: string };

export function calendarConfig(env: Record<string, string | undefined> = process.env): CalendarConfig | null {
  const clientId = env.AUTH_GOOGLE_ID?.trim(), clientSecret = env.AUTH_GOOGLE_SECRET?.trim(), refreshToken = env.GOOGLE_CALENDAR_REFRESH_TOKEN?.trim();
  return clientId && clientSecret && refreshToken ? { clientId, clientSecret, refreshToken } : null;
}

export type EventAction = "create" | "update" | "delete" | "none";

/**
 * want = the follow-up date when someone should be reminded (an owner, not
 * archived), else null. An event still ahead moves or goes; a past one stays
 * on the calendar as history. Nothing is made for a date already past.
 */
export function planEvent(c: { want: string | null; eventId: string; eventOn: string | null }, today: string): EventAction {
  const ahead = !!c.eventId && !!c.eventOn && c.eventOn >= today;
  if (!c.want) return ahead ? "delete" : "none";
  if (c.want < today) return "none";
  return ahead ? "update" : "create";
}

export type EventInput = { name: string; org: string; ownerEmail: string; leaderEmail: string; on: string; note: string; url: string };

/** The invitation. The client's e-mail and number stay in the dashboard, behind its link. */
export function eventBody(i: EventInput) {
  return {
    status: "confirmed",   // brings back an event deleted by hand
    summary: `Follow-up: ${i.name}${i.org ? ` (${i.org})` : ""}`,
    description: [i.note, i.url].filter(Boolean).join("\n\n"),
    start: { dateTime: `${i.on}T09:00:00`, timeZone: ZONE },
    end: { dateTime: `${i.on}T09:15:00`, timeZone: ZONE },
    attendees: [...new Set([i.ownerEmail, i.leaderEmail].filter(Boolean))].map((email) => ({ email })),
  };
}

/** The same contact and day give the same id, so a retry after a timeout cannot invite twice. */
export const eventIdFor = (contactId: string, on: string) => createHash("sha256").update(`${contactId}|${on}`).digest("hex").slice(0, 40);

async function accessToken(cfg: CalendarConfig, f: typeof fetch): Promise<string> {
  const res = await f(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", client_id: cfg.clientId, client_secret: cfg.clientSecret, refresh_token: cfg.refreshToken }),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  if (!res.ok) throw new Error(`Google token request answered ${res.status}`);
  const token = ((await res.json()) as { access_token?: string }).access_token;
  if (!token) throw new Error("Google token reply had no access_token");
  return token;
}

export type EventChange =
  | { action: "create" | "update"; eventId: string; body: ReturnType<typeof eventBody> }
  | { action: "delete"; eventId: string };

/** Applies one change and returns the event's id ("" once deleted). Google e-mails the people invited. */
export async function pushEvent(cfg: CalendarConfig, c: EventChange, f: typeof fetch = fetch): Promise<string> {
  const token = await accessToken(cfg, f);
  const call = (method: string, path: string, body?: unknown) => f(`${EVENTS_URL}${path}?sendUpdates=all`, {
    method, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(TIMEOUT),
  });
  const one = `/${encodeURIComponent(c.eventId)}`;
  if (c.action === "delete") {
    const res = await call("DELETE", one);
    if (!res.ok && res.status !== 404 && res.status !== 410) throw new Error(`Calendar delete answered ${res.status}`);
    return "";
  }
  const create = () => call("POST", "", { id: c.eventId, ...c.body });
  const update = () => call("PATCH", one, c.body);
  let res = await (c.action === "create" ? create() : update());
  if (c.action === "create" && res.status === 409) res = await update();
  else if (c.action === "update" && (res.status === 404 || res.status === 410)) res = await create();
  if (!res.ok) throw new Error(`Calendar ${c.action} answered ${res.status}`);
  return c.eventId;
}
