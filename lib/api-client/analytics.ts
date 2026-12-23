import { CSRF_HEADER, CSRF_VALUE } from "@/shared/contracts/common";
import type { AnalyticsEvent } from "@/shared/contracts/analytics";

/** Fire and forget, to our own server. Not api(): a failed count must never sign anyone out or show an error. */
export function countEvent(event: AnalyticsEvent): void {
  void fetch("/api/v1/events", {
    method: "POST",
    headers: { "content-type": "application/json", [CSRF_HEADER]: CSRF_VALUE },
    body: JSON.stringify(event),
    credentials: "same-origin",
    keepalive: true,
  }).catch(() => undefined);
}
