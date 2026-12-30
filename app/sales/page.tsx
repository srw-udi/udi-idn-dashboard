// /sales — the accounts on the Sales track (lib/sales/track.ts).
import { SalesTrack, type ListParams } from "./SalesTrack";

export const dynamic = "force-dynamic";

export default function SalesPage({ searchParams }: { searchParams: ListParams }) {
  return <SalesTrack track="sales" searchParams={searchParams} />;
}
