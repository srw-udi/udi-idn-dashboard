// lib/sales/parse.ts — reads the "IDN-Sales Status" workbook as the sales team
// keeps it, without asking them to change it. Pure: the sheets come in as rows
// of {text, link} cells (lib/sales/xlsx.ts makes them from an .xlsx file).
//
//   Tabs:    "Paid & Strategic Client", "Partners" and "RFPs" are the three
//            pipelines; found by name, or by their columns when renamed.
//            "Lists" holds the dropdown values. Dashboard, Weekly Update,
//            Detail… (pivot copies) and Project Template… are ignored: this
//            page computes what they show.
//   Columns: matched by header name (case, ▼ and spacing do not matter), on
//            whichever of the first rows holds them. Unknown ones are reported.
//   Rows:    every row under the header with a name is one deal; it keeps its
//            sheet row number so a data check can say where to fix it.

export type Cell = { text: string; link?: string };
export type Sheet = { name: string; rows: Cell[][] };

export const PIPELINES = ["clients", "partners", "rfps"] as const;
export type PipelineKind = (typeof PIPELINES)[number];

export type Outcome = "open" | "won" | "dropped" | "none";
export type Status = { label: string; key: string; order: number | null; outcome: Outcome };
export type Money = { currency: "USD" | "IDR" | "KRW" | "EUR" | ""; amount: number };
export type Link = { text: string; url: string };
export type Contact = { name: string; role: string; email: string; wa: string };

const TEXT_FIELDS = ["product", "description", "leadsOn", "potential", "participants", "outcomes", "nextSteps", "mou", "grant", "timeline"] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export type Deal = {
  row: number;
  org: string;
  segment: string;
  pic: { name: string; email: string } | null;
  status: Status;
  contact: Contact;            // only shown to editors and admins
  fields: Partial<Record<TextField, string>>;
  links: Link[];
  money: Money | null;         // RFPs: Total Grant Value
};

export type Pipeline = { kind: PipelineKind; sheet: string | null; columns: Field[]; deals: Deal[] };

export type IssueKind =
  | "missing_sheet" | "missing_column" | "unknown_column" | "no_org" | "no_status" | "no_pic"
  | "duplicate_org" | "status_not_in_list" | "segment_not_in_list" | "money_unreadable";
export type Issue = { kind: IssueKind; sheet: string | null; value?: string; rows: number[] };

export type Lists = { status: string[]; segment: string[]; mou: string[] };
export type SalesData = { pipelines: Pipeline[]; lists: Lists; issues: Issue[] };

// ---- headers ---------------------------------------------------------------

type Field = "org" | "contact" | "role" | "segment" | "pic" | "email" | "wa" | "status" | "proposal" | TextField;

const ALIASES: Record<Field, string[]> = {
  org: ["organization name", "organisation name", "company name", "organization", "organisation", "company", "client name", "nama organisasi"],
  contact: ["contact", "contact name", "contact person"],
  role: ["role", "position", "jabatan"],
  segment: ["segment", "client type", "type"],
  pic: ["pic", "sales pic", "person in charge"],
  email: ["email", "e-mail"],
  wa: ["whatsapp", "wa", "phone", "no wa", "no. wa"],
  status: ["status", "deal status", "sales status"],
  product: ["product offered", "products offered"],
  description: ["descriptions", "description", "requirement/description", "requirement", "requirements"],
  leadsOn: ["leads on", "lead on", "leads date"],
  potential: ["potential products/services to offer", "potential products", "potential services"],
  participants: ["target participants"],
  outcomes: ["target outcomes"],
  nextSteps: ["next steps & requirements", "next steps", "next step"],
  proposal: ["proposal link", "call for proposal link", "proposal"],
  mou: ["partnership binding (mou)", "partnership binding", "mou"],
  grant: ["total grant value", "grant value"],
  timeline: ["target implementation timeline", "implementation timeline", "timeline"],
};
const FIELD_OF = new Map(Object.entries(ALIASES).flatMap(([f, names]) => names.map((n) => [n, f as Field])));

/** "  Status ▼ " → "status". */
export const normalizeHeader = (s: string) => s.replace(/[▼▲▾▴]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const keyOf = (s: string) => squash(s).toLowerCase();

type Header = { row: number; cols: Map<Field, number[]>; unknown: string[] };

/** The header is the first of the top rows with an organization/company name column. */
function findHeader(rows: Cell[][]): Header | null {
  for (let r = 0; r < Math.min(rows.length, 10); r++) {
    const cols = new Map<Field, number[]>();
    const unknown: string[] = [];
    rows[r].forEach((cell, i) => {
      const h = normalizeHeader(cell.text);
      if (!h) return;
      const f = FIELD_OF.get(h);
      if (f) cols.set(f, [...(cols.get(f) ?? []), i]);
      else unknown.push(squash(cell.text));
    });
    if (cols.has("org")) return { row: r, cols, unknown };
  }
  return null;
}

// ---- values ----------------------------------------------------------------

/** "02_SQL (meeting)" → open, order 2. Drop/lost → dropped; Won/paid → won. */
export function parseStatus(text: string): Status {
  const label = squash(text);
  const key = label.toLowerCase();
  const m = label.match(/^(\d+)\s*[_.)\-]/);
  const words = key.replace(/[_()\-.]/g, " ");
  const outcome: Outcome = !label ? "none"
    : /\b(drop|dropped|lost|lose|reject|rejected|cancel|cancelled|canceled|gagal|batal)\b/.test(words) ? "dropped"
    : /\b(won|win|paid|closed won|contract signed)\b/.test(words) ? "won"
    : "open";
  return { label, key, order: m ? Number(m[1]) : null, outcome };
}

const CURRENCY: [RegExp, Money["currency"]][] = [
  [/^(us\$|usd|\$)/i, "USD"], [/^(rp\.?|idr)/i, "IDR"], [/^(₩|krw)/i, "KRW"], [/^(€|eur)/i, "EUR"],
];

/** "$75,000", "Rp 1.500.000.000", "USD 12,500.50" → amount + currency; anything else → null. */
export function parseMoney(text: string): Money | null {
  let s = text.trim();
  let currency: Money["currency"] = "";
  for (const [re, c] of CURRENCY) {
    if (re.test(s)) { currency = c; s = s.replace(re, "").trim(); break; }
  }
  s = s.replace(/[,.]-$/, "").replace(/\s/g, "");
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const seps = s.replace(/\d/g, "");
  let n = s;
  if (seps.includes(".") && seps.includes(",")) {
    const dec = s[Math.max(s.lastIndexOf("."), s.lastIndexOf(","))];
    n = s.split(dec === "." ? "," : ".").join("").replace(",", ".");
  } else if (seps.length > 0) {
    const sep = seps[0];
    const after = s.length - s.lastIndexOf(sep) - 1;
    n = seps.length > 1 || after === 3 ? s.split(sep).join("") : s.replace(sep, ".");
  }
  const amount = Number(n);
  return Number.isFinite(amount) ? { currency, amount } : null;
}

/** "0812-3456-7890" → https://wa.me/6281234567890; null when it is not a phone number. */
export function waLink(text: string): string | null {
  if (/[a-z]/i.test(text)) return null;
  let d = text.replace(/\D/g, "");
  if (d.startsWith("0")) d = "62" + d.slice(1);
  return d.length >= 9 && d.length <= 15 ? `https://wa.me/${d}` : null;
}

// Template placeholders the sheet ships with ("Nama", "email") are not contacts.
const PLACEHOLDER = new Set(["nama", "name", "email", "e-mail", "wa", "whatsapp", "-", "–", "n/a", "na", "tbd"]);
const contactText = (s: string) => (PLACEHOLDER.has(s.trim().toLowerCase()) ? "" : squash(s));

const URL_RE = /https?:\/\/[^\s)]+/g;

// ---- tabs ------------------------------------------------------------------

const IGNORED_TAB = /^(detail|dashboard|weekly|lists?$)|template/;

function kindByName(name: string): PipelineKind | null {
  const n = name.toLowerCase();
  if (IGNORED_TAB.test(n)) return null;
  if (n.includes("client")) return "clients";
  if (n.includes("partner")) return "partners";
  if (n.includes("rfp")) return "rfps";
  return null;
}

function kindByColumns(h: Header): PipelineKind | null {
  if (h.cols.has("grant")) return "rfps";
  if (h.cols.has("mou")) return "partners";
  return h.cols.has("status") ? "clients" : null;
}

function readLists(sheet: Sheet | undefined): Lists {
  const out: Lists = { status: [], segment: [], mou: [] };
  if (!sheet || sheet.rows.length === 0) return out;
  sheet.rows[0].forEach((cell, i) => {
    const f = FIELD_OF.get(normalizeHeader(cell.text));
    const list = f === "status" ? out.status : f === "segment" ? out.segment : f === "mou" ? out.mou : null;
    if (!list) return;
    for (const r of sheet.rows.slice(1)) {
      const v = squash(r[i]?.text ?? "");
      if (v) list.push(v);
    }
  });
  return out;
}

// ---- the workbook ----------------------------------------------------------

export function parseWorkbook(sheets: Sheet[]): SalesData {
  const issues: Issue[] = [];
  const lists = readLists(sheets.find((s) => /^lists?$/i.test(s.name.trim())));

  const found = new Map<PipelineKind, { sheet: Sheet; header: Header | null }>();
  for (const s of sheets) {
    const k = kindByName(s.name);
    if (k && !found.has(k)) found.set(k, { sheet: s, header: findHeader(s.rows) });
  }
  for (const s of sheets) {
    if (IGNORED_TAB.test(s.name.toLowerCase()) || [...found.values()].some((f) => f.sheet === s)) continue;
    const header = findHeader(s.rows);
    const k = header && kindByColumns(header);
    if (k && !found.has(k)) found.set(k, { sheet: s, header });
  }

  const pipelines = PIPELINES.map((kind): Pipeline => {
    const f = found.get(kind);
    if (!f) {
      issues.push({ kind: "missing_sheet", sheet: null, value: kind, rows: [] });
      return { kind, sheet: null, columns: [], deals: [] };
    }
    const { sheet, header } = f;
    if (!header || !header.cols.has("status")) {
      issues.push({ kind: "missing_column", sheet: sheet.name, value: header ? "status" : "org", rows: [] });
    }
    if (!header) return { kind, sheet: sheet.name, columns: [], deals: [] };
    if (header.unknown.length) issues.push({ kind: "unknown_column", sheet: sheet.name, value: header.unknown.join(", "), rows: [] });
    return { kind, sheet: sheet.name, columns: [...header.cols.keys()], deals: readDeals(sheet, header, lists, issues) };
  });

  return { pipelines, lists, issues };
}

function readDeals(sheet: Sheet, h: Header, lists: Lists, issues: Issue[]): Deal[] {
  const flag = (kind: IssueKind, row: number, value?: string) => {
    const hit = issues.find((i) => i.kind === kind && i.sheet === sheet.name && i.value === value);
    if (hit) hit.rows.push(row);
    else issues.push({ kind, sheet: sheet.name, value, rows: [row] });
  };
  const statusKeys = new Set(lists.status.map(keyOf));
  const segmentKeys = new Set(lists.segment.map(keyOf));
  const seen = new Map<string, Deal>();
  const deals: Deal[] = [];

  sheet.rows.slice(h.row + 1).forEach((cells, i) => {
    const rowNo = h.row + i + 2;             // 1-based, as the sheet shows it
    const at = (f: Field) => (h.cols.get(f) ?? []).map((c) => cells[c]).filter((c): c is Cell => !!c);
    const text = (f: Field) => at(f).map((c) => c.text.trim()).filter(Boolean).join("\n");
    if (![...h.cols.keys()].some((f) => text(f))) return;          // a blank row

    const org = squash(text("org"));
    if (!org) return flag("no_org", rowNo);

    const picCell = at("pic").find((c) => c.text.trim());
    const picMail = picCell?.link?.match(/^mailto:(.+)$/i)?.[1] ?? "";
    const fields: Deal["fields"] = {};
    for (const f of TEXT_FIELDS) {
      const v = text(f);
      if (v) fields[f] = v;
    }
    const links: Link[] = [];
    for (const c of at("proposal")) {
      if (c.link && /^https?:/i.test(c.link)) links.push({ text: squash(c.text) || c.link, url: c.link });
      else for (const url of c.text.match(URL_RE) ?? []) links.push({ text: url, url });
    }
    const deal: Deal = {
      row: rowNo,
      org,
      segment: squash(text("segment")),
      pic: picCell ? { name: squash(picCell.text), email: picMail.toLowerCase() } : null,
      status: parseStatus(text("status")),
      contact: {
        name: contactText(text("contact")),
        role: contactText(text("role")),
        email: text("email").includes("@") ? text("email") : "",
        wa: contactText(text("wa")),
      },
      fields,
      links,
      money: fields.grant ? parseMoney(fields.grant) : null,
    };
    deals.push(deal);

    if (deal.status.outcome === "none") flag("no_status", rowNo);
    else if (statusKeys.size && !statusKeys.has(deal.status.key)) flag("status_not_in_list", rowNo, deal.status.label);
    if (h.cols.has("pic") && !deal.pic) flag("no_pic", rowNo);
    if (deal.segment && segmentKeys.size && !segmentKeys.has(keyOf(deal.segment))) flag("segment_not_in_list", rowNo, deal.segment);
    if (fields.grant && !deal.money) flag("money_unreadable", rowNo, fields.grant);

    const dup = seen.get(org.toLowerCase());
    if (dup) {
      const hit = issues.find((x) => x.kind === "duplicate_org" && x.sheet === sheet.name && x.value === dup.org);
      if (hit) hit.rows.push(rowNo);
      else issues.push({ kind: "duplicate_org", sheet: sheet.name, value: dup.org, rows: [dup.row, rowNo] });
    } else seen.set(org.toLowerCase(), deal);
  });
  return deals;
}
