import { describe, expect, it } from "vitest";
import { shouldShowUpdate } from "./appUpdate";

describe("shouldShowUpdate", () => {
  const release = { enabled: true, version: "release", latestVersionCode: 120 };
  it("shows to older installed Android builds", () => {
    expect(shouldShowUpdate(release, null, 119)).toBe(true);
  });
  it("hides on the newest build immediately", () => {
    expect(shouldShowUpdate(release, null, 120)).toBe(false);
  });
  it("hides on newer builds", () => {
    expect(shouldShowUpdate(release, null, 121)).toBe(false);
  });
  it("waits for a real installed build instead of targeting unknown versions", () => {
    expect(shouldShowUpdate(release, null, null)).toBe(false);
    expect(shouldShowUpdate(release, null, 0)).toBe(false);
  });
  it("does not trust an earlier update-button dismissal for native releases", () => {
    expect(shouldShowUpdate(release, "release", 119)).toBe(true);
  });
  it("shows an enabled update to users who have not updated", () => {
    expect(shouldShowUpdate({ enabled: true, version: "v2" }, null)).toBe(true);
  });
  it("never shows again once the user updated to that version", () => {
    expect(shouldShowUpdate({ enabled: true, version: "v2" }, "v2")).toBe(false);
  });
  it("shows again when the admin sends a newer update", () => {
    expect(shouldShowUpdate({ enabled: true, version: "v3" }, "v2")).toBe(true);
  });
  it("stays hidden when the admin turns it off", () => {
    expect(shouldShowUpdate({ enabled: false, version: "v3" }, null)).toBe(false);
  });
});
