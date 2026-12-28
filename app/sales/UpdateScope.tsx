// The "Add update" panel with its labels, around a Sales screen (members only).
import { UpdateProvider } from "@/components/UpdatePanel";
import type { Key, Lang, translator } from "@/lib/i18n";
import type { BoardLead } from "@/lib/sales/board";
import { CHANNELS } from "@/lib/sales/lead";
import { followUpQuick } from "./contacts/labels";

const LOCALE: Record<Lang, string> = { en: "en-GB", id: "id-ID", ko: "ko-KR" };
const KEYS = ["title", "close", "text", "channel", "next", "date", "noDate", "win", "save", "saving", "saved", "savedNone", "lost", "missing", "no_db", "errText", "errDate", "errWin"] as const;

export function UpdateScope({ editor, today, weekends, t, lang, children }: {
  editor: boolean; today: string; weekends: boolean; t: ReturnType<typeof translator>; lang: Lang; children: React.ReactNode;
}) {
  if (!editor) return <>{children}</>;
  return (
    <UpdateProvider today={today} weekends={weekends} locale={LOCALE[lang]} quick={followUpQuick(t, today, lang, weekends).slice(0, 4)}
      channels={CHANNELS.map((c) => ({ id: c, label: t(`sales.u.ch.${c}` as Key) }))} L={Object.fromEntries(KEYS.map((k) => [k, t(`sales.u.${k}` as Key)]))}>
      {children}
    </UpdateProvider>
  );
}

export const updateLead = (l: BoardLead) => ({ id: l.id, org: l.org, nextStep: l.nextStep, followUpOn: l.followUpOn, winRate: l.winRate });
