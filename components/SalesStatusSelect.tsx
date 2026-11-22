"use client";
// The status menu in the deals table: picking a status saves it at once.
import { useRef } from "react";
import { changeStatus } from "@/app/sales/actions";

export function SalesStatusSelect({ id, value, statuses, label }: { id: string; value: string; statuses: { id: string; label: string }[]; label: string }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form action={changeStatus} ref={form} className="status-form">
      <input type="hidden" name="id" value={id} />
      <span className="select-wrap select-sm">
        <select name="statusId" defaultValue={value} aria-label={label} onChange={() => form.current?.requestSubmit()}>
          {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </span>
    </form>
  );
}
