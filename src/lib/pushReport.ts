/** Turns the send-notification answer into what the admin reads: one line per place it was sent. */

export interface PushReportLine { label: string; ok: boolean; text: string }
export interface PushReport { tone: "ok" | "partial" | "failed"; headline: string; lines: PushReportLine[] }

interface Delivery { platform: string; ok: boolean; reason?: string | null }
interface SendAnswer { in_app_recipients?: number; delivery?: Delivery[] }

const LABEL: Record<string, string> = { web: "Website push", android: "Android app push" };

export function pushReport(answer: SendAnswer | null | undefined, scheduled: boolean): PushReport {
  const delivery = answer?.delivery ?? [];
  const verb = scheduled ? "Scheduled" : "Sent";
  const lines: PushReportLine[] = [];
  if (typeof answer?.in_app_recipients === "number") {
    lines.push({ label: "In-app inbox", ok: true, text: `saved for ${answer.in_app_recipients.toLocaleString()} ${answer.in_app_recipients === 1 ? "person" : "people"}` });
  }
  for (const d of delivery) {
    lines.push({ label: LABEL[d.platform] || d.platform, ok: d.ok, text: d.ok ? verb.toLowerCase() : (d.reason || "refused by the push service") });
  }
  if (!delivery.length) lines.push({ label: "Push", ok: false, text: "no push service is set up, so no phone or browser alert went out" });

  const refused = delivery.filter((d) => !d.ok).map((d) => LABEL[d.platform] || d.platform);
  const accepted = delivery.filter((d) => d.ok);
  if (delivery.length && !refused.length) return { tone: "ok", headline: scheduled ? "Notification scheduled!" : "Notification sent!", lines };
  if (accepted.length) return { tone: "partial", headline: `${verb}, but ${refused.join(" and ")} was refused.`, lines };
  return { tone: "failed", headline: "Saved to the in-app inbox only — no push alert went out.", lines };
}
