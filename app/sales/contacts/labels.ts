// The contact form's labels, translated on the server.
import type { Key, translator } from "@/lib/i18n";
import { CONTACT_KINDS } from "@/lib/sales/contacts";

type T = ReturnType<typeof translator>;

export const contactLabels = (t: T): Record<string, string> => ({
  name: t("sales.c.name"), org: t("sales.f.org"), kind: t("sales.c.kind"), owner: t("sales.c.col.owner"), noOwner: t("sales.c.noOwner"),
  role: t("sales.f.contactRole"), dept: t("sales.f.contactDept"), email: t("sales.f.contactEmail"), wa: t("sales.f.contactWa"),
  save: t("sales.f.save"), saving: t("sales.f.saving"), cancel: t("sales.f.cancel"), fix: t("sales.f.fix"), noDb: t("sales.f.noDb"), conflict: t("sales.c.conflict"),
  "err.name": t("sales.c.err.name"), "err.kind": t("sales.c.err.kind"), "err.owner": t("sales.c.err.owner"), "err.email": t("sales.f.err.contactEmail"),
});
export const kindOptions = (t: T) => CONTACT_KINDS.map((k) => ({ id: k, label: t(`sales.c.kind.${k}` as Key) }));
