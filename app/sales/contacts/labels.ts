// The contact form's labels, translated on the server.
import type { Key, Lang, translator } from "@/lib/i18n";
import { CONTACT_KINDS, quickDates } from "@/lib/sales/contacts";

type T = ReturnType<typeof translator>;

export const contactLabels = (t: T): Record<string, string> => ({
  name: t("sales.c.name"), org: t("sales.f.org"), kind: t("sales.c.kind"), kindHint: t("sales.c.kindHint"), owner: t("sales.c.col.owner"), noOwner: t("sales.c.noOwner"),
  role: t("sales.f.contactRole"), dept: t("sales.f.contactDept"), email: t("sales.f.contactEmail"), wa: t("sales.f.contactWa"),
  save: t("sales.f.save"), saving: t("sales.f.saving"), cancel: t("sales.f.cancel"), fix: t("sales.f.fix"), noDb: t("sales.f.noDb"), conflict: t("sales.c.conflict"),
  "err.name": t("sales.c.err.name"), "err.kind": t("sales.c.err.kind"), "err.owner": t("sales.c.err.owner"), "err.email": t("sales.f.err.contactEmail"),
});
export const kindOptions = (t: T) => CONTACT_KINDS.map((k) => ({ id: k, label: t(`sales.c.kind.${k}` as Key) }));

export const followUpLabels = (t: T): Record<string, string> => ({
  text: t("sales.c.fu.text"), ph: t("sales.c.fu.ph"), next: t("sales.c.fu.next"), pick: t("sales.c.fu.pick"), none: t("sales.c.fu.noNext"),
  noneHint: t("sales.c.fu.noNextHint"), save: t("sales.c.fu.save"), saving: t("sales.f.saving"), cancels: t("sales.c.fu.cancels"),
});
/** The one-tap dates, named and with the day they mean. */
export const followUpQuick = (t: T, today: string, lang: Lang, weekends: boolean) => quickDates(today, weekends).map(([k, day]) => ({
  day, label: t(`sales.c.q.${k}` as Key),
  hint: new Date(day + "T00:00:00Z").toLocaleDateString({ en: "en-GB", id: "id-ID", ko: "ko-KR" }[lang], { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" }),
}));
