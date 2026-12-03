import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DAILY_PREMIUM_LIMIT,
  clearDailyPremiumLimitCache,
  getDailyPremiumCount,
  isDailyLimitReached,
  recordDailyPremiumPlay,
  refreshDailyPremiumLimit,
  todayKey,
} from "./dailyPlaybackLimit";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

const row = (count: number, enforced = true) => ({
  play_count: count,
  daily_limit: 3,
  limit_reached: enforced && count >= 3,
  enforced,
  resets_at: "2026-12-04T00:00:00+00:00",
});

describe("dailyPlaybackLimit", () => {
  beforeEach(() => {
    localStorage.clear();
    clearDailyPremiumLimitCache();
    rpc.mockReset();
  });

  it("uses the server's third completed premium song to trigger the limit", async () => {
    let count = 0;
    rpc.mockImplementation(async (name: string) => {
      expect(name).toBe("record_completed_premium_song");
      count = Math.min(3, count + 1);
      return { data: [row(count)], error: null };
    });

    expect(DAILY_PREMIUM_LIMIT).toBe(3);
    expect(await recordDailyPremiumPlay("u1", "song-1", false)).toEqual({ count: 1, limitReached: false });
    expect(await recordDailyPremiumPlay("u1", "song-2", false)).toEqual({ count: 2, limitReached: false });
    expect(await recordDailyPremiumPlay("u1", "song-3", false)).toEqual({ count: 3, limitReached: true });
    expect(isDailyLimitReached("u1", false)).toBe(true);
  });

  it("never calls the counter or blocks playback for a free song", async () => {
    rpc.mockResolvedValue({ data: [row(3)], error: null });
    await refreshDailyPremiumLimit("u1", true);

    expect(await recordDailyPremiumPlay("u1", "free-song", true)).toEqual({ count: 3, limitReached: false });
    expect(isDailyLimitReached("u1", true)).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("get_daily_premium_limit_status");
  });

  it("restores the same account count after browser data is cleared or the device changes", async () => {
    rpc.mockResolvedValue({ data: [row(3)], error: null });
    await refreshDailyPremiumLimit("u1", true);
    expect(getDailyPremiumCount("u1")).toBe(3);

    localStorage.clear();
    clearDailyPremiumLimitCache(); // a fresh browser/device has no in-memory copy
    await refreshDailyPremiumLimit("u1", true);

    expect(getDailyPremiumCount("u1")).toBe(3);
    expect(isDailyLimitReached("u1", false)).toBe(true);
    expect(localStorage.length).toBe(0);
  });

  it("does not block paid or otherwise exempt accounts when the server disables enforcement", async () => {
    rpc.mockResolvedValue({ data: [row(3, false)], error: null });
    await refreshDailyPremiumLimit("u1", true);

    expect(isDailyLimitReached("u1", false)).toBe(false);
  });

  it("uses UTC calendar dates for the guest fallback reset", () => {
    expect(todayKey(new Date("2026-12-03T23:59:59-05:00"))).toBe("2026-12-04");
    expect(todayKey(new Date("2026-12-04T00:00:00Z"))).toBe("2026-12-04");
  });
});
