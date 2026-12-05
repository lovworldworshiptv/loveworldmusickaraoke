import { describe, expect, it, vi } from "vitest";
import { createWrapGenerationTracker } from "./wrapGeneration";

describe("Wrap generation insights", () => {
  it("counts one generation across cards, format switches and concurrent renders", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    const tracker = createWrapGenerationTracker(record, "opening-1");
    await Promise.all([tracker.record(), tracker.record()]);
    await tracker.record();
    expect(record).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledWith("opening-1");
  });
  it("does not count an opening before a card has been generated", () => {
    const record = vi.fn();
    createWrapGenerationTracker(record, "opening-1");
    expect(record).not.toHaveBeenCalled();
  });
  it("retries with the same ID so a lost response cannot double-count", async () => {
    const record = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(undefined);
    const tracker = createWrapGenerationTracker(record, "opening-1");
    await expect(tracker.record()).rejects.toThrow("Offline");
    await tracker.record();
    expect(record.mock.calls).toEqual([["opening-1"], ["opening-1"]]);
  });
  it("counts a newly opened Wrap separately", async () => {
    const record = vi.fn().mockResolvedValue(undefined);
    await createWrapGenerationTracker(record, "opening-1").record();
    await createWrapGenerationTracker(record, "opening-2").record();
    expect(record.mock.calls).toEqual([["opening-1"], ["opening-2"]]);
  });
});