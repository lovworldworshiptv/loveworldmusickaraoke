import { describe, it, expect, beforeEach } from "vitest";
import {
  DAILY_PREMIUM_LIMIT,
  getDailyPremiumCount,
  isDailyLimitReached,
  recordDailyPremiumPlay,
} from "./dailyPlaybackLimit";

describe("dailyPlaybackLimit", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("allows up to 3 premium songs and triggers limitReached on the 3rd", () => {
    const day = new Date(2026, 11, 3, 12, 0, 0);
    expect(DAILY_PREMIUM_LIMIT).toBe(3);

    expect(recordDailyPremiumPlay("u1", false, day)).toEqual({ count: 1, limitReached: false });
    expect(isDailyLimitReached("u1", false, day)).toBe(false);

    expect(recordDailyPremiumPlay("u1", false, day)).toEqual({ count: 2, limitReached: false });
    expect(isDailyLimitReached("u1", false, day)).toBe(false);

    expect(recordDailyPremiumPlay("u1", false, day)).toEqual({ count: 3, limitReached: true });
    expect(isDailyLimitReached("u1", false, day)).toBe(true);
  });

  it("never counts or blocks free songs even after the daily limit is reached", () => {
    const day = new Date(2026, 11, 3, 12, 0, 0);
    recordDailyPremiumPlay("u1", false, day);
    recordDailyPremiumPlay("u1", false, day);
    recordDailyPremiumPlay("u1", false, day);

    expect(isDailyLimitReached("u1", true, day)).toBe(false);
    expect(recordDailyPremiumPlay("u1", true, day)).toEqual({ count: 3, limitReached: false });
  });

  it("resets the count on the next calendar day", () => {
    const day1 = new Date(2026, 11, 3, 23, 59, 0);
    const day2 = new Date(2026, 11, 4, 0, 1, 0);
    recordDailyPremiumPlay("u1", false, day1);
    recordDailyPremiumPlay("u1", false, day1);
    recordDailyPremiumPlay("u1", false, day1);

    expect(getDailyPremiumCount("u1", day1)).toBe(3);
    expect(getDailyPremiumCount("u1", day2)).toBe(0);
    expect(isDailyLimitReached("u1", false, day2)).toBe(false);
  });
});