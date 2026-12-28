// lib/sales/merge.ts — an uploaded sheet updates the leads, it never replaces
// them: history, updates and follow-ups stay. Pure.
//
//   A value changes only when the sheet changed it since the last upload
//   (base = the row as last uploaded). Otherwise what is here stays, edited or not.
//   No base yet: fields someone edited here stay (cleared ones too), the others follow the sheet.
//   An empty cell never erases anything.

type Row = Record<string, unknown>;
const empty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** The values to write: only the ones that differ from what is stored. */
export function mergeRow(current: Row, incoming: Row, base: Row | null, edited: readonly string[]): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(incoming)) {
    if (empty(v) || same(v, current[k])) continue;
    if (base ? !same(v, base[k]) : !edited.includes(k)) out[k] = v;
  }
  return out;
}

const key = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Each row takes one lead of the same company: its own pipeline first, then one moved to another pipeline here. */
export function matchPool<R extends { org: string; pipeline: string }>(rows: R[], pool: { id: string; org: string; pipeline: string }[]) {
  const taken = new Set<string>();
  const ids = new Map<R, string>();
  for (const strict of [true, false]) {
    for (const r of rows) {
      if (ids.has(r)) continue;
      const p = pool.find((x) => !taken.has(x.id) && key(x.org) === key(r.org) && (!strict || x.pipeline === r.pipeline));
      if (p) { taken.add(p.id); ids.set(r, p.id); }
    }
  }
  return {
    matched: rows.filter((r) => ids.has(r)).map((row) => ({ id: ids.get(row)!, row })),
    added: rows.filter((r) => !ids.has(r)),
    absent: pool.filter((p) => !taken.has(p.id)).map((p) => p.id),
  };
}
