"use client";
// Shows at once that a press was taken while the next page is on its way.
import { useLinkStatus } from "next/link";

export function LinkWait() {
  const { pending } = useLinkStatus();
  return <span className={pending ? "link-wait is-on" : "link-wait"} aria-hidden="true" />;
}
