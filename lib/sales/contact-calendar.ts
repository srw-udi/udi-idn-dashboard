// lib/sales/contact-calendar.ts — keeps a contact's follow-up event in Google
// Calendar in step with the directory (lib/google/calendar.ts). Runs after the
// contact is saved: a calendar that refuses never loses what was typed, the
// contact is marked instead and its page offers a retry.
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { listMembers } from "@/lib/session";
import { salesLeader } from "@/lib/settings";
import { calendarConfig, eventBody, eventIdFor, planEvent, pushEvent } from "@/lib/google/calendar";
import { todayJakarta } from "./week";

const contactUrl = (id: string) =>
  `${process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3200"}/sales/contacts/${id}`;

/** "failed" = the contact is saved, its event is not up to date. remove = the contact is about to be deleted. */
export async function syncContactEvent(id: string, remove = false): Promise<"ok" | "off" | "failed"> {
  const cfg = calendarConfig();
  if (!cfg) return "off";
  const [c, { email: leader }, list] = await Promise.all([
    prisma.salesContact.findUnique({ where: { id }, include: { notes: { where: { text: { not: "" } }, orderBy: { at: "desc" }, take: 1 } } }),
    salesLeader(), listMembers(),
  ]);
  if (!c) return "ok";
  const members = list.map((m) => m.email);   // someone who left the members list is not invited any more
  const today = todayJakarta();
  const want = !remove && !c.archivedAt && members.includes(c.ownerEmail) ? c.followUpOn : null;
  const action = planEvent({ want, eventId: c.calEventId, eventOn: c.calEventOn }, today);
  try {
    if (action === "delete") {
      await pushEvent(cfg, { action, eventId: c.calEventId });
      await prisma.salesContact.update({ where: { id }, data: { calEventId: "", calEventOn: null, calHash: "", calFailed: false } });
    } else if (action !== "none" && want) {
      const body = eventBody({ name: c.name, org: c.org, ownerEmail: c.ownerEmail, leaderEmail: members.includes(leader) ? leader : "", on: want, note: c.notes[0]?.text ?? "", url: contactUrl(id) });
      const calHash = createHash("sha256").update(JSON.stringify(body)).digest("hex");
      if (action === "update" && !c.calFailed && c.calHash === calHash) return "ok";   // nothing people would see: no new e-mail
      const eventId = action === "create" ? eventIdFor(id, want) : c.calEventId;
      await pushEvent(cfg, { action, eventId, body });
      await prisma.salesContact.update({ where: { id }, data: { calEventId: eventId, calEventOn: want, calHash, calFailed: false } });
    } else if (c.calFailed) {
      await prisma.salesContact.update({ where: { id }, data: { calFailed: false } });
    }
    return "ok";
  } catch (e) {
    console.error("sales contacts: calendar failed", e instanceof Error ? e.message : e);
    await prisma.salesContact.update({ where: { id }, data: { calFailed: true } });
    return "failed";
  }
}
