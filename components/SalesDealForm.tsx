"use client";
// Add or edit one sales deal. The fields follow the chosen pipeline (the columns
// its sheet tab had). On an error the form comes back with what was typed.
import { useActionState, useState } from "react";
import { saveDeal, type DealFormState } from "@/app/sales/actions";
import { FORM_FIELDS } from "@/lib/sales/deals";
import { CHOICES, type ChoiceField } from "@/lib/sales/lead";
import { PIPELINES, type PipelineKind } from "@/lib/sales/parse";

type Props = {
  cancel: string;                          // where "Cancel" leads
  values: Record<string, string>;          // id, version, pipeline, org, … (empty for a new deal)
  statuses: { id: string; label: string }[];
  pipelines: Record<PipelineKind, string>;
  suggest: { segments: string[] };
  members: { email: string; name: string }[];   // who may be PIC
  L: Record<string, string>;               // labels, already translated
};

const LONG = new Set(["description", "potential", "outcomes", "nextSteps"]);

export function SalesDealForm({ cancel, values, statuses, pipelines, suggest, members, L }: Props) {
  const [state, action, pending] = useActionState<DealFormState, FormData>(saveDeal, { errors: [] });
  const v = state.values ?? values;
  const [pipeline, setPipeline] = useState<PipelineKind>((v.pipeline as PipelineKind) || "clients");
  const err = (f: string) => state.errors.includes(f as never);
  const fieldErr = (f: string) => (err(f) ? <span className="field-err">{L[`err.${f}`]}</span> : null);

  const text = (name: string, opts: { list?: string; type?: string; required?: boolean } = {}) => (
    <label className={err(name) ? "field is-bad" : "field"}>
      <span className="filter-label">{L[name]}{opts.required && " *"}</span>
      <input name={name} defaultValue={v[name] ?? ""} list={opts.list} type={opts.type ?? "text"} required={opts.required} aria-invalid={err(name) || undefined} />
      {fieldErr(name)}
    </label>
  );
  const area = (name: string, hint?: string) => (
    <label className={err(name) ? "field field-wide is-bad" : "field field-wide"}>
      <span className="filter-label">{L[name]}</span>
      <textarea name={name} defaultValue={v[name] ?? ""} rows={name === "links" ? 2 : 3} aria-invalid={err(name) || undefined} />
      {hint && <span className="field-hint">{hint}</span>}
      {fieldErr(name)}
    </label>
  );

  const choice = (name: ChoiceField, hint?: string) => (
    <label className={err(name) ? "field is-bad" : "field"}>
      <span className="filter-label">{L[name]}</span>
      <span className="select-wrap">
        <select name={name} defaultValue={v[name] ?? ""}>
          <option value="">{L.choose}</option>
          {CHOICES[name].map((o) => <option key={o} value={o}>{L[`o.${name}.${o}`]}</option>)}
        </select>
      </span>
      {hint && <span className="field-hint">{hint}</span>}
      {err(name) && <span className="field-err">{L["err.choice"]}</span>}
    </label>
  );

  return (
    // key: after an error the form remounts with the typed values (React resets forms after an action).
    <form action={action} className="deal-form" key={JSON.stringify(state)}>
      {state.conflict && <p className="alert" role="alert">{L.conflict}</p>}
      {state.noDb && <p className="alert" role="alert">{L.noDb}</p>}
      {state.errors.length > 0 && <p className="alert" role="alert">{L.fix}</p>}
      <input type="hidden" name="id" value={v.id ?? ""} />
      {v.track && <input type="hidden" name="track" value={v.track} />}
      <input type="hidden" name="version" value={v.version ?? ""} />

      <div className="deal-grid">
        <label className={err("pipeline") ? "field is-bad" : "field"}>
          <span className="filter-label">{L.pipeline}</span>
          <span className="select-wrap">
            <select name="pipeline" value={pipeline} onChange={(e) => setPipeline(e.target.value as PipelineKind)}>
              {PIPELINES.map((p) => <option key={p} value={p}>{pipelines[p]}</option>)}
            </select>
          </span>
        </label>
        <label className={err("statusId") ? "field is-bad" : "field"}>
          <span className="filter-label">{L.statusId} *</span>
          <span className="select-wrap">
            <select name="statusId" defaultValue={v.statusId || "prospect"}>
              {statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </span>
          {fieldErr("statusId")}
        </label>
        {text("org", { required: true })}
        {text("segment", { list: "sales-segments" })}
        <label className={err("pic") ? "field is-bad" : "field"}>
          <span className="filter-label">{L.pic}</span>
          <span className="select-wrap">
            <select name="pic" defaultValue={v.pic ?? ""}>
              <option value="">{L.picNone}</option>
              {members.map((m) => <option key={m.email} value={m.email}>{m.name} ({m.email})</option>)}
              {v.pic?.startsWith("text:") && <option value={v.pic}>{v.pic.slice(5)} · {L.picText}</option>}
            </select>
          </span>
          {fieldErr("pic")}
        </label>
        {FORM_FIELDS[pipeline].filter((f) => !LONG.has(f)).map((f) => (
          <div key={f}>{f === "grant" ? <>{text(f)}<span className="field-hint">{L.grantHint}</span></> : text(f)}</div>
        ))}
      </div>

      <div className="deal-grid">
        {FORM_FIELDS[pipeline].filter((f) => LONG.has(f)).map((f) => <div key={f} className="field-wide">{area(f)}</div>)}
        <div className="field-wide">{area("links", L.linksHint)}</div>
      </div>

      <h3 className="panel-title deal-sub">{L.briefSection}</h3>
      <div className="deal-grid">
        {choice("pillar")}
        {choice("program")}
        {choice("industry")}
        {choice("leadType")}
        <div>{text("closeOn", { type: "date" })}<span className="field-hint">{L.closeOnHint}</span></div>
        {choice("budgetRange", L.budgetRangeHint)}
        {v.dropReason || v.statusId === "drop" ? choice("dropReason") : null}
      </div>

      <h3 className="panel-title deal-sub">{L.needSection}</h3>
      <div className="deal-grid">
        {text("purpose")}
        {text("audience")}
        {!FORM_FIELDS[pipeline].includes("participants") && text("participants")}
        {text("duration")}
        {text("scope")}
        {text("payment")}
        {text("paymentProof")}
      </div>

      <h3 className="panel-title deal-sub">{L.contacts}</h3>
      <div className="deal-grid">
        {text("contactDept")}
        {text("contactName")}
        {text("contactRole")}
        {text("contactEmail", { type: "email" })}
        {text("contactWa")}
      </div>

      <h3 className="panel-title deal-sub">{L.globalSection}</h3>
      <p className="field-hint deal-note">{L.globalHint}</p>
      <div className="deal-grid">
        {text("projectName")}
        {text("clientType", { list: "sales-client-types" })}
        <div>{text("budgetLocal")}<span className="field-hint">{L.budgetLocalHint}</span></div>
        <div>{text("budgetKrw")}<span className="field-hint">{L.budgetKrwHint}</span></div>
        <div>{text("winRate")}<span className="field-hint">{L.winRateHint}</span></div>
        {text("followUpOn", { type: "date" })}
        {text("leadCreatedOn", { type: "date" })}
        {text("endOn", { type: "date" })}
        {text("creatorName", { list: "sales-members" })}
        {text("creatorCell")}
        {text("referralSource")}
        {text("leadChannel")}
        {text("country")}
        {text("slackLink", { type: "url" })}
      </div>

      <datalist id="sales-client-types">{["Enterprise", "Government", "University", "School", "Foundation", "NGO", "Startup", "Other"].map((s) => <option key={s} value={s} />)}</datalist>
      <datalist id="sales-members">{members.map((m) => <option key={m.email} value={m.name} />)}</datalist>
      <datalist id="sales-segments">{suggest.segments.map((s) => <option key={s} value={s} />)}</datalist>

      <div className="deal-actions">
        <button className="btn" disabled={pending}>{pending ? L.saving : L.save}</button>
        <a className="chip-link" href={cancel}>{L.cancel}</a>
      </div>
    </form>
  );
}
