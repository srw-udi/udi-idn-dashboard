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

/** Won in millions, one decimal, as the Indonesia Sales brief writes it: ₩22.9M. Small amounts in thousands. */
export const fmtWon = (n: number) =>
  Math.abs(n) >= 50_000 ? `₩${(n / 1e6).toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}M` : n === 0 ? "₩0" : `₩${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}K`;

const COMPACT = { en: "en-GB", id: "id-ID", ko: "ko-KR" } as const;
/** Rupiah, short, as the language writes it: Rp 180 jt, Rp 180M, Rp 1.8억. */
export const fmtIdr = (n: number, lang: keyof typeof COMPACT) =>
  `Rp\u00a0${new Intl.NumberFormat(COMPACT[lang], { notation: "compact", maximumFractionDigits: 1 }).format(n).toUpperCase().replace("JT", "jt").replace("RB", "rb")}`;

/** The figures' cutoff T: the start of the current hour, as the UTC literal the LMS stores. */
export function hourCutoff(now: Date): string {
  return now.toISOString().slice(0, 13).replace("T", " ") + ":00:00";
}
