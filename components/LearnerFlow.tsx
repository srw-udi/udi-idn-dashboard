// The way of the learners through the course as one stream on the deep panel:
// its height at a stage is the share of sign-ups still there, so every slope is
// people who stopped. Numbers are always written, nothing depends on the shape.
import type { FunnelStage, FunnelStep } from "./Charts";

export type FlowStage = FunnelStage & { foot?: string };

const H = 100, FLAT = 0.6;   // part of a column that is level before it slopes to the next

export function LearnerFlow({ title, note, stages, steps, bigLabel }: { title: React.ReactNode; note?: React.ReactNode; stages: FlowStage[]; steps: FunnelStep[]; bigLabel: string }) {
  const n = stages.length;
  const y = (i: number) => H - Math.max(stages[i].per100, 0.6) * H / 100;
  const top = stages.map((_, i) => `L${i},${y(i)}L${i === n - 1 ? n : i + FLAT},${y(i)}`).join("");
  return (
    <section className="flow">
      <h2>{title}</h2>
      {note && <p className="flow-note">{note}</p>}
      <div className="flow-body" style={{ "--n": n } as React.CSSProperties}>
        <svg viewBox={`0 0 ${n} ${H}`} preserveAspectRatio="none" aria-hidden="true"><path d={`M0,${H}${top}L${n},${H}Z`} /></svg>
        <ol>
          {stages.map((s, i) => {
            const step = steps[i];   // from this stage to the next
            return (
              <li key={s.name}>
                <div className="flow-head" title={s.tip}><span>{s.name}</span><b>{s.count}</b><small>{s.per100}%{s.foot && <em>{s.foot}</em>}</small></div>
                <div className="flow-bar" aria-hidden="true"><i style={{ width: `${Math.max(s.per100, 1)}%` }} /></div>
                {step && <p className={step.big ? "flow-loss is-big" : "flow-loss"}>{step.loss}{step.big && <span>{bigLabel}</span>}</p>}
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}
