// lib/format.ts — display helpers. The LMS stores UTC without a time zone; the
// Slack post and Data Labs speak KST, so cutoffs are shown in KST.

/** "2026-11-08 08:00:54" (UTC) -> "2026-11-08 17:00" (KST). */
export function utcToKst(utc: string): string {
  const d = new Date(utc.replace(" ", "T") + "Z");
  return new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
}

export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("en-US"));
export const fmtPct = (x: number | null | undefined, digits = 1) =>
  x === null || x === undefined ? "–" : (x * 100).toFixed(digits) + "%";
