"use client";
// Log a follow-up: what happened, and when next (one tap, or a picked date).
// Saving needs a comment or a date; what is chosen is said in words below.
import { useId, useState } from "react";
import { followUpContact } from "@/app/sales/contacts/actions";
import { planDay } from "@/lib/sales/week";
import { PendingButton } from "./PendingButton";

type Props = {
  id: string;
  back?: string;                                          // the list to return to; the contact's page without it
  today: string;
  weekends: boolean;                                      // off: a picked Saturday or Sunday becomes the Monday after
  current: string;                                        // the date already set, when still ahead
  quick: { day: string; label: string; hint: string }[];
  L: Record<string, string>;
};

export function FollowUpForm({ id, back, today, weekends, current, quick, L }: Props) {
  const [text, setText] = useState("");
  const [day, setDay] = useState(current);
  const uid = useId();
  const picked = !!day && !quick.some((k) => k.day === day);
  return (
    <form action={followUpContact} className="fu">
      <input type="hidden" name="id" value={id} />
      {back && <input type="hidden" name="back" value={back} />}
      <label className="fu-text">
        <span>{L.text}</span>
        <textarea name="text" rows={2} maxLength={2000} placeholder={L.ph} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <fieldset>
        <legend>{L.next}</legend>
        <div className="fu-days">
          {quick.map((k) => (
            <button key={k.day} type="button" aria-pressed={day === k.day} onClick={() => setDay(k.day)}>{k.label}<small>{k.hint}</small></button>
          ))}
          <label className={picked ? "fu-pick is-on" : "fu-pick"} htmlFor={uid}>{L.pick}
            <input id={uid} type="date" name="nextOn" min={today} value={day} onChange={(e) => setDay(e.target.value && planDay(e.target.value, weekends))} />
          </label>
          <button type="button" aria-pressed={!day} onClick={() => setDay("")}>{L.none}<small>{L.noneHint}</small></button>
        </div>
      </fieldset>
      <div className="fu-save">
        {text.trim() || day ? <PendingButton label={L.save} pendingLabel={L.saving} className="btn btn-inline" /> : <button className="btn btn-inline" disabled>{L.save}</button>}
        {current && !day && <span className="fu-warn">{L.cancels}</span>}
      </div>
    </form>
  );
}
