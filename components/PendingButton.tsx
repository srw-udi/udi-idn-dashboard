"use client";
// A submit button that shows its form is working: disabled, a spinner and a
// status line while the server action runs (useFormStatus). For actions that
// take a while, like asking the AI (up to a minute).
import { useFormStatus } from "react-dom";

export function PendingButton({ label, pendingLabel, title, className = "btn btn-inline btn-quiet" }: { label: string; pendingLabel: string; title?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <span className="pending-wrap">
      <button type="submit" className={className} disabled={pending} aria-busy={pending} title={title}>
        {pending && <span className="spinner" aria-hidden="true" />}
        {pending ? pendingLabel : label}
      </button>
      <span className="pending-note" role="status" aria-live="polite">{pending ? title : ""}</span>
    </span>
  );
}
