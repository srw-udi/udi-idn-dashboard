// Values offered while typing a segment or a PIC: the ones already in use.
import type { SalesDealView } from "@/lib/sales/store";

const distinct = (xs: string[]) => [...new Set(xs.filter(Boolean))].sort((a, b) => a.localeCompare(b));

export const suggestions = (deals: SalesDealView[]) => ({
  segments: distinct(deals.map((d) => d.segment)),
  pics: distinct(deals.map((d) => d.pic?.name ?? "")),
});
