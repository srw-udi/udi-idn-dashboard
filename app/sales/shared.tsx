// Pieces the Sales pages share: status and pipeline names, the form's labels,
// and the data checks list (used by the import preview in /admin/sales).
import type { Key, translator } from "@/lib/i18n";
import { STATUSES, isStatusId } from "@/lib/sales/deals";
import { CHOICES, type ChoiceField } from "@/lib/sales/lead";
import { PIPELINES, type Issue, type PipelineKind } from "@/lib/sales/parse";

type T = ReturnType<typeof translator>;

export const statusName = (t: T, idOrLabel: string) => (isStatusId(idOrLabel) ? t(`sales.st.${idOrLabel}` as Key) : idOrLabel);
export const statusOptions = (t: T) => STATUSES.map((s) => ({ id: s.id, label: t(`sales.st.${s.id}` as Key) }));
export const pipelineNames = (t: T) =>
  Object.fromEntries(PIPELINES.map((p) => [p, t(`sales.p.${p}` as Key)])) as Record<PipelineKind, string>;

const FORM_KEYS = ["pipeline", "org", "statusId", "segment", "picName", "contactName", "contactRole", "contactEmail", "contactWa",
  "product", "description", "leadsOn", "potential", "participants", "outcomes", "nextSteps", "mou", "grant", "timeline", "links",
  "linksHint", "grantHint", "contacts", "save", "saving", "cancel", "conflict", "noDb", "fix",
  "err.org", "err.pipeline", "err.statusId", "err.contactEmail", "err.links",
  // Global Sales Dashboard (HQ) part
  "pic", "picNone", "picText", "err.pic",
  "globalSection", "globalHint", "projectName", "clientType", "budgetLocal", "budgetLocalHint", "budgetKrw", "budgetKrwHint", "winRate", "winRateHint",
  "followUpOn", "leadCreatedOn", "endOn", "creatorName", "creatorCell", "referralSource", "leadChannel", "country", "contactDept", "slackLink",
  "err.budgetLocal", "err.budgetKrw", "err.winRate", "err.followUpOn", "err.endOn", "err.leadCreatedOn", "err.slackLink",
  // the Indonesia Sales Dashboard brief (lib/sales/lead.ts)
  "briefSection", "needSection", "pillar", "program", "industry", "leadType", "closeOn", "closeOnHint", "dropReason", "budgetRange", "budgetRangeHint",
  "purpose", "audience", "duration", "payment", "paymentProof", "scope", "choose", "err.closeOn", "err.choice"] as const;
export const formLabels = (t: T) => ({
  ...Object.fromEntries(FORM_KEYS.map((k) => [k, t(`sales.f.${k}` as Key)])),
  ...Object.fromEntries((Object.keys(CHOICES) as ChoiceField[]).flatMap((f) => CHOICES[f].map((o) => [`o.${f}.${o}`, choiceName(t, f, o)]))),
});
/** The name of a dropdown value; "" stays "". */
export const choiceName = (t: T, f: ChoiceField, v: string) => (v && (CHOICES[f] as readonly string[]).includes(v) ? t(`sales.o.${f}.${v}` as Key) : v);

function rowList(rows: number[]) {
  return rows.length > 12 ? `${rows.slice(0, 12).join(", ")} … (+${rows.length - 12})` : rows.join(", ");
}

export function SalesChecks({ issues, t }: { issues: Issue[]; t: T }) {
  const text = (i: Issue) => t(`issue.${i.kind}` as Key, {
    sheet: i.sheet ?? "",
    rows: rowList(i.rows),
    value: i.kind === "missing_sheet" ? t(`sales.p.${i.value}` as Key)
      : i.kind === "missing_column" ? t(`sales.field.${i.value}` as Key)
      : i.value ?? "",
  });
  return issues.length === 0
    ? <p className="empty-ok">{t("sales.checksNone")}</p>
    : <ul className="insight-list">{issues.map((i, n) => <li key={n}>{text(i)}</li>)}</ul>;
}

/** Who may be PIC: the dashboard's members (editors and admins), by name. */
export async function picMembers() {
  const { listMembers } = await import("@/lib/session");
  const { memberName } = await import("@/lib/sales/week");
  return (await listMembers()).map((m) => ({ email: m.email, name: memberName(m.email) })).sort((a, b) => a.name.localeCompare(b.name));
}

/** The form's PIC value: a member's e-mail, or "text:<name>" for an old PIC that is none. */
export const picValue = (pic: { name: string; email: string } | null) => (pic?.email ? pic.email : pic?.name ? `text:${pic.name}` : "");
