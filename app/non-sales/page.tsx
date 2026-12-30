// /non-sales — every other account: the same pages as Sales, about who has to
// follow up instead of the potential revenue.
import { SalesTrack, type ListParams } from "../sales/SalesTrack";

export const dynamic = "force-dynamic";

export default function NonSalesPage({ searchParams }: { searchParams: ListParams }) {
  return <SalesTrack track="non_sales" searchParams={searchParams} />;
}
