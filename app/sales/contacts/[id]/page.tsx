// One contact: log the next follow-up on top, what happened before under it;
// beside them how to reach the person, who owns the contact and who is reminded.
import { notFound } from "next/navigation";
import Link from "next/link";
import { hiddenTabs, salesLeader, salesWeekends } from "@/lib/settings";
import { Header } from "@/components/Header";
import { Hero } from "@/components/Hero";
import { FollowUpForm } from "@/components/FollowUpForm";
import { SalesContactForm } from "@/components/SalesContactForm";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { calendarConfig } from "@/lib/google/calendar";
import { TRACK_TAB, trackHref } from "@/lib/sales/track";
import { contactTrack, getContact } from "@/lib/sales/contact-store";
import { waLink } from "@/lib/sales/parse";
import { memberName, todayJakarta } from "@/lib/sales/week";
import { archiveContact, removeContact, retryContactEvent } from "../actions";
import { picMembers } from "../../shared";
import { contactLabels, followUpLabels, followUpQuick, kindOptions } from "../labels";

export const dynamic = "force-dynamic";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("edit");
  if (!hasDashboardDb()) notFound();
  const lang = await getLang();
  const t = translator(lang);
  const { id } = await params;
  const { ok, err } = await searchParams;
  const [track, hidden, c, members, leader, { on: weekends }] = await Promise.all([contactTrack(id), hiddenTabs(), getContact(id), picMembers(), salesLeader(), salesWeekends()]);
  if (!c || hidden.includes(TRACK_TAB[track])) notFound();   // no such contact, or its menu is hidden in /admin
  const when = (at: Date) => at.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const today = todayJakarta();
  const late = !!c.followUpOn && c.followUpOn < today;
  const nameOf = (email: string) => members.find((m) => m.email === email)?.name;
  // The follow-up on the calendars: only a date still ahead matters
  const cal = c.archivedAt || !c.followUpOn || late ? (c.calFailed ? "failed" : null)
    : !calendarConfig() ? "off" : !nameOf(c.ownerEmail) ? "noOwner"
    : c.calFailed || !c.calEventId || c.calEventOn !== c.followUpOn ? "failed" : "on";
  const wl = c.wa ? waLink(c.wa) : null;
  const values = { id: c.id, version: c.updatedAt.toISOString(), name: c.name, org: c.org, role: c.role, dept: c.dept, email: c.email, wa: c.wa, kind: c.kind, owner: c.ownerEmail };

  return (
    <>
      <Header lang={lang} user={user} at={trackHref(track)} />
      <main className="db-main fresh sx">
        <div className="db-inner person">
          <Hero title={<>{c.name}{c.archivedAt && <span className="chip plain sales-arch">{t("sales.archived")}</span>}</>} back={{ href: `${trackHref(track)}?view=contacts`, label: t("sales.c.back") }}
            sub={<p className="mast-lead">{[c.role, c.dept, c.org].filter(Boolean).join(", ")}</p>} />
          {ok && <p className="ok" role="status">{t("admin.saved")}</p>}
          {(err === "empty" || err === "date") && <p className="alert" role="alert">{t(`sales.c.err.${err}` as Key)}</p>}
          {err === "calendar" && <p className="alert" role="alert">{t("sales.cal.deleteErr")}</p>}

          <div className="person-grid">
            <div>
              {!c.archivedAt && (
                <article className="db-card">
                  <h2 className="card-title">{t("sales.c.fu.new")}</h2>
                  <FollowUpForm weekends={weekends} key={values.version} id={c.id} today={today} current={c.followUpOn && !late ? c.followUpOn : ""} quick={followUpQuick(t, today, lang, weekends)} L={followUpLabels(t)} />
                </article>
              )}
              <section className="person-log">
                <h2 className="card-title">{t("sales.c.fu.title")}</h2>
                {c.notes.length === 0 ? <p className="card-sub">{t("sales.c.fu.none")}</p> : (
                  <ol>
                    {c.notes.map((n) => (
                      <li key={n.id}>
                        <span className="log-by">{memberName(n.by)}, {when(n.at)}</span>
                        {n.text && <p>{n.text}</p>}
                        {n.nextOn && <span className="log-next">{t("sales.c.fu.set", { date: day(n.nextOn) })}</span>}
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>

            <aside>
              <article className="db-card person-facts">
                <dl>
                  <div><dt>{t("sales.c.fu.next")}</dt><dd className={late ? "is-late" : undefined}>{c.followUpOn ? day(c.followUpOn) : t("sales.c.noDateYet")}{late && ` (${t("sales.w.late").toLowerCase()})`}</dd></div>
                  <div><dt>{t("sales.c.col.owner")}</dt><dd>{c.ownerEmail ? memberName(c.ownerEmail) : t("sales.c.noOwner")}</dd></div>
                  <div><dt>{t("sales.c.kind")}</dt><dd>{t(`sales.c.kind.${c.kind}` as Key)}</dd></div>
                  {c.wa && <div><dt>{t("sales.f.contactWa")}</dt><dd>{wl ? <a href={wl} target="_blank" rel="noopener noreferrer">{c.wa}</a> : c.wa}</dd></div>}
                  {c.email && <div><dt>{t("sales.f.contactEmail")}</dt><dd><a href={`mailto:${c.email}`}>{c.email}</a></dd></div>}
                </dl>
                {cal && <p className="card-note">
                  {cal === "on" ? t("sales.cal.on", { who: [...new Set([nameOf(c.ownerEmail), nameOf(leader.email)].filter(Boolean))].join(", ") }) : t(`sales.cal.${cal}` as Key)}
                  {cal === "on" && !nameOf(leader.email) && <> {t("sales.cal.noLeader")} <Link href="/sales/settings#leader">{t("sales.set.link")}</Link></>}
                </p>}
                {cal === "failed" && <form action={retryContactEvent} className="card-note"><input type="hidden" name="id" value={c.id} /><button className="btn btn-inline btn-quiet">{t("sales.cal.retry")}</button></form>}
              </article>

              <details className="db-card person-more">
                <summary>{t("sales.c.edit")}</summary>
                <p className="card-sub">{t("sales.f.editSub", { by: c.updatedBy, time: when(c.updatedAt) })}</p>
                <SalesContactForm key={values.version} values={values} kinds={kindOptions(t)} members={members} L={contactLabels(t)} cancel={`/sales/contacts/${c.id}`} />
              </details>

              <details className="db-card person-more" open={err === "confirm" || !!c.archivedAt}>
                <summary>{t(c.archivedAt ? "sales.c.restore" : "sales.c.archive")}</summary>
                <p className="card-sub">{t("sales.c.archiveSub")}</p>
                <form action={archiveContact}>
                  <input type="hidden" name="id" value={c.id} />
                  {c.archivedAt && <input type="hidden" name="restore" value="1" />}
                  <button className="btn btn-quiet">{t(c.archivedAt ? "sales.c.restore" : "sales.c.archive")}</button>
                </form>
                {can(user.role, "admin") && (
                  <form action={removeContact} className="danger-zone">
                    <input type="hidden" name="id" value={c.id} />
                    {err === "confirm" && <p className="alert" role="alert">{t("sales.deleteConfirmNeeded")}</p>}
                    <label className="check"><input type="checkbox" name="confirm" value="1" /> {t("sales.deleteConfirm", { org: c.name })}</label>
                    <button className="link-btn">{t("sales.delete")}</button>
                  </form>
                )}
              </details>
            </aside>
          </div>
        </div>
      </main>
    </>
  );
}
