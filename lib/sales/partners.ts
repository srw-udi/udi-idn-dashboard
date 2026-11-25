// lib/sales/partners.ts — the Partners pipeline counts signed MoUs (the
// "Partnership binding (MoU)" column) instead of won deals. Pure.

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, " ").replace(/\s+/g, " ").trim();

// "not / not yet / un- / belum / to be / waiting / need / pending …" before the word: not signed yet
const NOT_YET = /\b(not|un|belum|to be|waiting( to)?|need( to)?|needs( to)?|pending|will|akan)\s*-?\s*(yet\s+)?(be\s+)?(sign|signed|signature|ttd|tanda tangan|ditandatangani)\b/;
const SIGNED = /\b(signed|ditandatangani|sudah (sign|ttd|tanda tangan|ditandatangani)|done sign)\b|^sign$/;

/** The MoU cell says it is signed ("Signed", "Sudah ttd", …); "Not signed", "Belum sign", "Draft" … are not. */
export function isMouSigned(cell: string): boolean {
  const s = norm(cell);
  if (!s || NOT_YET.test(s) || /\bunsigned\b/.test(s)) return false;
  return SIGNED.test(s);
}

/** Signed partners from MoU values grouped with their counts. */
export const countSigned = (groups: { mou: string; n: number }[]) =>
  groups.reduce((a, g) => a + (isMouSigned(g.mou) ? g.n : 0), 0);
