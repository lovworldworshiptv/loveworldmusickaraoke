import { describe, expect, it } from "vitest";
import { audienceSubscriptions, audiencePushFilters } from "../../supabase/functions/send-notification/audience.ts";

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
});