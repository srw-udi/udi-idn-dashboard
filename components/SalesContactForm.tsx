"use client";
// Add or edit one contact. On an error the form comes back with what was typed.
import { useActionState } from "react";
import { saveContact, type ContactFormState } from "@/app/sales/contacts/actions";

type Props = {
  values: Record<string, string>;                 // id, version, name, … (empty for a new contact)
  kinds: { id: string; label: string }[];
  members: { email: string; name: string }[];     // who may own a contact
  L: Record<string, string>;                      // labels, already translated
  cancel: string;
};

export function SalesContactForm({ values, kinds, members, L, cancel }: Props) {
  const [state, action, pending] = useActionState<ContactFormState, FormData>(saveContact, { errors: [] });
  const v = state.values ?? values;
  const err = (f: string) => state.errors.includes(f as never);
  const cls = (f: string) => (err(f) ? "field is-bad" : "field");
  const fieldErr = (f: string) => (err(f) ? <span className="field-err">{L[`err.${f}`]}</span> : null);
  const text = (name: string, opts: { type?: string; required?: boolean } = {}) => (
    <label className={cls(name)}>
      <span className="filter-label">{L[name]}{opts.required && " *"}</span>
      <input name={name} defaultValue={v[name] ?? ""} type={opts.type ?? "text"} required={opts.required} aria-invalid={err(name) || undefined} />
      {fieldErr(name)}
    </label>
  );

  return (
    <form action={action} className="deal-form" key={JSON.stringify(state)}>
      {state.conflict && <p className="alert" role="alert">{L.conflict}</p>}
      {state.noDb && <p className="alert" role="alert">{L.noDb}</p>}
      {state.errors.length > 0 && <p className="alert" role="alert">{L.fix}</p>}
      <input type="hidden" name="id" value={v.id ?? ""} />
      <input type="hidden" name="version" value={v.version ?? ""} />
      <div className="deal-grid">
        {text("name", { required: true })}
        {text("org")}
        <label className={cls("kind")}>
          <span className="filter-label">{L.kind} *</span>
          <span className="select-wrap">
            <select name="kind" defaultValue={v.kind || "revenue"}>{kinds.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select>
          </span>
          <span className="field-hint">{L.kindHint}</span>
          {fieldErr("kind")}
        </label>
        <label className={cls("owner")}>
          <span className="filter-label">{L.owner}</span>
          <span className="select-wrap">
            <select name="owner" defaultValue={v.owner ?? ""}>
              <option value="">{L.noOwner}</option>
              {members.map((m) => <option key={m.email} value={m.email}>{m.name} ({m.email})</option>)}
            </select>
          </span>
          {fieldErr("owner")}
        </label>
        {text("role")}
        {text("dept")}
        {text("email", { type: "email" })}
        {text("wa")}
      </div>
      <div className="deal-actions">
        <button className="btn" disabled={pending}>{pending ? L.saving : L.save}</button>
        <a className="chip-link" href={cancel}>{L.cancel}</a>
      </div>
    </form>
  );
}
