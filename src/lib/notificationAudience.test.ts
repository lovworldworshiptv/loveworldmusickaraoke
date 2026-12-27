import { describe, expect, it } from "vitest";
import { audienceSubscriptions, audiencePushFilters, includesFreeAudience, audiencePushTarget } from "../../supabase/functions/send-notification/audience.ts";

describe("targeted notification audiences", () => {
  it("includes both Free and every Trial account in Free inbox and push targeting", () => {
    expect(audienceSubscriptions("free")).toEqual(["free", "trial"]);
    expect(audiencePushFilters("free")).toEqual([
      { field: "tag", key: "subscription", relation: "=", value: "free" },
      { operator: "OR" },
      { field: "tag", key: "subscription", relation: "=", value: "trial" },
    ]);
  });

  it("keeps Premium targeting limited to Premium accounts", () => {
    expect(audienceSubscriptions("premium")).toEqual(["premium"]);
    expect(audiencePushFilters("premium")).toEqual([
      { field: "tag", key: "subscription", relation: "=", value: "premium" },
    ]);
  });

  const now = Date.parse("2026-12-27T09:00:00Z");
  const account = (subscription: string, expiry: string | null) => ({ subscription, subscription_expiry_date: expiry });

  it("includes Free accounts regardless of their expiry field", () => {
    expect(includesFreeAudience(account("free", null), now)).toBe(true);
    expect(includesFreeAudience(account("free", "2027-01-01T00:00:00Z"), now)).toBe(true);
  });

  it("includes every trial, whether active, expired or without an expiry", () => {
    for (const expiry of [null, "2027-01-01T00:00:00Z", "2026-12-26T00:00:00Z"]) {
      expect(includesFreeAudience(account("trial", expiry), now)).toBe(true);
    }
  });

  it("includes expired paid plans that still have a Premium label", () => {
    expect(includesFreeAudience(account("premium", "2026-12-27T08:59:59Z"), now)).toBe(true);
  });

  it("includes a plan at its exact expiry boundary but not one still active", () => {
    expect(includesFreeAudience(account("premium", "2026-12-27T09:00:00Z"), now)).toBe(true);
    expect(includesFreeAudience(account("premium", "2026-12-27T09:00:01Z"), now)).toBe(false);
  });

  it("does not infer expiry from a missing or invalid paid-plan date", () => {
    expect(includesFreeAudience(account("premium", null), now)).toBe(false);
    expect(includesFreeAudience(account("premium", "invalid"), now)).toBe(false);
  });

  it("targets Free push with exactly the resolved inbox accounts, ignoring stale tags", () => {
    const ids = ["free-account", "trial-account", "expired-premium-account"];
    expect(audiencePushTarget("free", ids)).toEqual({ external_user_ids: ids });
  });

  it("never turns an empty Free or direct audience into an All broadcast", () => {
    expect(audiencePushTarget("free", [])).toBeNull();
    expect(audiencePushTarget("direct", [])).toBeNull();
  });

  it("preserves All and Premium push targeting", () => {
    expect(audiencePushTarget("all", [])).toEqual({ included_segments: ["All"] });
    expect(audiencePushTarget("premium", [])).toEqual({ filters: audiencePushFilters("premium") });
  });
});