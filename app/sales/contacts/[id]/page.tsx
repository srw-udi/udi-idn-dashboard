// One contact: log a follow-up and set the next date, see the earlier ones,
// edit the details and owner, archive or restore, delete for good (admins).
import { notFound } from "next/navigation";
import Link from "next/link";
import { hiddenTabs } from "@/lib/settings";
import { Header } from "@/components/Header";
import { SalesContactForm } from "@/components/SalesContactForm";
import { getLang, translator, type Key, type Lang } from "@/lib/i18n";
import { can } from "@/lib/access";
import { hasDashboardDb, requireRole } from "@/lib/session";
import { MAX_NOTE } from "@/lib/sales/contacts";
import { getContact } from "@/lib/sales/contact-store";
import { todayJakarta } from "@/lib/sales/week";
import { calendarConfig } from "@/lib/google/calendar";
import { salesLeader } from "@/lib/settings";
import { archiveContact, followUpContact, removeContact, retryContactEvent } from "../actions";
import { picMembers } from "../../shared";
import { contactLabels, kindOptions } from "../labels";

export const dynamic = "force-dynamic";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };

export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; err?: string }> }) {
  const user = await requireRole("edit");
  if ((await hiddenTabs()).includes("sales") || !hasDashboardDb()) notFound();
  const lang = await getLang();
  const t = translator(lang);
  const { id } = await params;
  const { ok, err } = await searchParams;
  const [c, members, leader] = await Promise.all([getContact(id), picMembers(), salesLeader()]);
  if (!c) notFound();
  const when = (at: Date) => at.toLocaleString(LOCALE[lang], { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" });
  const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString(LOCALE[lang], { timeZone: "UTC", dateStyle: "medium" });
  const today = todayJakarta();
  const nameOf = (email: string) => members.find((m) => m.email === email)?.name;
  // The follow-up on the calendars: only a date still ahead matters
  const cal = c.archivedAt || !c.followUpOn || c.followUpOn < today ? (c.calFailed ? "failed" : null)
    : !calendarConfig() ? "off" : !nameOf(c.ownerEmail) ? "noOwner"
    : c.calFailed || !c.calEventId || c.calEventOn !== c.followUpOn ? "failed" : "on";
  const values = { id: c.id, version: c.updatedAt.toISOString(), name: c.name, org: c.org, role: c.role, dept: c.dept, email: c.email, wa: c.wa, kind: c.kind, owner: c.ownerEmail };

  return (
    <>
      <Header lang={lang} user={user} />
      <main className="db-main">
        <div className="db-inner narrow-wide">
          <p className="card-note"><Link href="/sales?view=contacts">{t("sales.c.back")}</Link></p>
          <article className="db-card">
            <h2 className="card-title">{c.name}{c.org && ` · ${c.org}`}{c.archivedAt && <span className="chip plain sales-arch">{t("sales.archived")}</span>}</h2>
            <p className="card-sub">{t("sales.c.col.next")}: {c.followUpOn ? day(c.followUpOn) : t("sales.c.noDate")}</p>
            {cal && <p className="card-note">
              {cal === "on" ? t("sales.cal.on", { who: [...new Set([nameOf(c.ownerEmail), nameOf(leader.email)].filter(Boolean))].join(", ") }) : t(`sales.cal.${cal}` as Key)}
              {cal === "on" && !nameOf(leader.email) && <> {t("sales.cal.noLeader")} <Link href="/sales/settings#leader">{t("sales.set.link")}</Link></>}
            </p>}
            {cal === "failed" && <form action={retryContactEvent}><input type="hidden" name="id" value={c.id} /><button className="btn btn-inline btn-quiet">{t("sales.cal.retry")}</button></form>}
            {err === "calendar" && <p className="alert" role="alert">{t("sales.cal.deleteErr")}</p>}
            {ok && <p className="ok" role="status">{t("admin.saved")}</p>}
            {(err === "empty" || err === "date") && <p className="alert" role="alert">{t(`sales.c.err.${err}` as Key)}</p>}
            {!c.archivedAt && (
              <form action={followUpContact} className="deal-form">
                <input type="hidden" name="id" value={c.id} />
                <div className="deal-grid">
                  <label className="field field-wide">
                    <span className="filter-label">{t("sales.c.fu.text")}</span>
                    <textarea name="text" rows={3} maxLength={MAX_NOTE} placeholder={t("sales.c.fu.ph")} />
                  </label>
                  <label className="field">
                    <span className="filter-label">{t("sales.c.fu.next")}</span>
                    <input type="date" name="nextOn" min={today} defaultValue={c.followUpOn && c.followUpOn >= today ? c.followUpOn : ""} />
                    <span className="field-hint">{t("sales.c.fu.nextHint")}</span>
                  </label>
                </div>
                <div className="deal-actions"><button className="btn">{t("sales.c.fu.save")}</button></div>
              </form>
            )}
          </article>

          <article className="db-card">
            <h2 className="card-title">{t("sales.c.fu.title")}</h2>
            {c.notes.length === 0 ? <p className="card-sub">{t("sales.c.fu.none")}</p> : (
              <ul className="history">
                {c.notes.map((n) => (
                  <li key={n.id}>
                    <span className="muted">{when(n.at)} · {n.by}{n.nextOn && ` · ${t("sales.c.fu.set", { date: day(n.nextOn) })}`}</span>
                    {n.text && <span className="note-text">{n.text}</span>}
                  </li>
                ))}
              </ul>
            )}
          </article>

          <article className="db-card">
            <h2 className="card-title">{t("sales.c.details")}</h2>
            <p className="card-sub">{t("sales.f.editSub", { by: c.updatedBy, time: when(c.updatedAt) })}</p>
            <SalesContactForm key={values.version} values={values} kinds={kindOptions(t)} members={members} L={contactLabels(t)} cancel="/sales?view=contacts" />
          </article>

          <article className="db-card">
            <h2 className="card-title">{t(c.archivedAt ? "sales.restoreTitle" : "sales.archiveTitle")}</h2>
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
          </article>
        </div>
      </main>
    </>
  );
}
