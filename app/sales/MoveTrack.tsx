// "Move to Sales" / "Move to Non-Sales": one press moves the whole company
// (lib/sales/track.ts); nothing has to be typed again. Members only.
import type { Key, translator } from "@/lib/i18n";
import { otherTrack, type Track } from "@/lib/sales/track";
import { convertTrack } from "./actions";

export function MoveTrack({ id, from, back, label, t, className = "btn btn-inline sx-ghost" }: {
  id: string; from: Track; back?: string; label?: string; t: ReturnType<typeof translator>; className?: string;
}) {
  const to = otherTrack(from);
  return (
    <form action={convertTrack} className="sx-move">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="track" value={to} />
      {back && <input type="hidden" name="back" value={back} />}
      <button className={className}>{label ?? t(`sales.move.${to}` as Key)}</button>
    </form>
  );
}
