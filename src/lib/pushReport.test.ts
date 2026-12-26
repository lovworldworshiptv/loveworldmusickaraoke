import { describe, expect, it } from "vitest";
import { pushReport } from "./pushReport";

describe("push report shown to the admin", () => {
  it("says sent only when every app accepted the push", () => {
    const r = pushReport({ in_app_recipients: 4381, delivery: [{ platform: "web", ok: true }, { platform: "android", ok: true }] }, false);
    expect(r.tone).toBe("ok");
    expect(r.headline).toBe("Notification sent!");
  });

  it("names Android when Android refuses it, instead of reporting success", () => {
    const r = pushReport({ in_app_recipients: 4381, delivery: [{ platform: "web", ok: true }, { platform: "android", ok: false, reason: "The push key for this app was refused and needs replacing." }] }, false);
    expect(r.tone).toBe("partial");
    expect(r.headline).toBe("Sent, but Android app push was refused.");
    expect(r.lines.find((l) => l.label === "Android app push")).toMatchObject({ ok: false, text: "The push key for this app was refused and needs replacing." });
    expect(r.lines[0].text).toBe("saved for 4,381 people");
  });

  it("reports a failure when no app accepted the push", () => {
    expect(pushReport({ in_app_recipients: 10, delivery: [{ platform: "web", ok: false }, { platform: "android", ok: false }] }, false).tone).toBe("failed");
    expect(pushReport({ in_app_recipients: 10, delivery: [] }, false).tone).toBe("failed");
  });
});
