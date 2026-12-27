"use client";
// Gives a contact without an owner one: picking a member saves it at once.
import { useRef } from "react";
import { assignOwner } from "@/app/sales/contacts/actions";

export function OwnerSelect({ id, back, members, label }: { id: string; back: string; members: { email: string; name: string }[]; label: string }) {
  const form = useRef<HTMLFormElement>(null);
  return (
    <form action={assignOwner} ref={form} className="status-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="back" value={back} />
      <span className="select-wrap select-sm">
        <select name="owner" defaultValue="" aria-label={label} onChange={() => form.current?.requestSubmit()}>
          <option value="">{label}</option>
          {members.map((m) => <option key={m.email} value={m.email}>{m.name}</option>)}
        </select>
      </span>
    </form>
  );
}
