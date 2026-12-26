import { describe, expect, it, beforeEach } from "vitest";
import { bufferedPercent, clampVolume, readStoryPlayerPrefs, saveStoryPlayerPrefs, showSkipIntro, tapZone, toVtt } from "./storyPlayerControls";

const ranges = (...r: [number, number][]) => ({ length: r.length, start: (i: number) => r[i][0], end: (i: number) => r[i][1] });

describe("story player controls", () => {
  beforeEach(() => localStorage.clear());

  it("double-tap skips back on the left third and forward on the right third", () => {
    expect(tapZone(50, 300)).toBe("left");
    expect(tapZone(150, 300)).toBe("middle");
    expect(tapZone(250, 300)).toBe("right");
  });

  it("offers Skip intro only on the full film before the intro ends", () => {
    expect(showSkipIntro("film", 5, 30)).toBe(true);
    expect(showSkipIntro("film", 30, 30)).toBe(false);
    expect(showSkipIntro("trailer", 5, 30)).toBe(false);
    expect(showSkipIntro("film", 5, null)).toBe(false);
  });

  it("remembers volume, mute, speed and captions, and ignores a speed that is not offered", () => {
    expect(readStoryPlayerPrefs()).toEqual({ volume: 1, muted: false, speed: 1, captions: true });
    saveStoryPlayerPrefs({ volume: 0.4, muted: true, speed: 1.5, captions: false });
    expect(readStoryPlayerPrefs()).toEqual({ volume: 0.4, muted: true, speed: 1.5, captions: false });
    saveStoryPlayerPrefs({ volume: 7, muted: false, speed: 3, captions: true });
    expect(readStoryPlayerPrefs()).toMatchObject({ volume: 1, speed: 1 });
    expect(clampVolume(-2)).toBe(0);
  });

  it("reports what is loaded ahead of the current position", () => {
    expect(bufferedPercent(ranges([0, 30], [60, 90]), 10, 120)).toBe(25);
    expect(bufferedPercent(ranges([0, 30], [60, 90]), 70, 120)).toBe(75);
    expect(bufferedPercent(ranges([0, 30]), 50, 120)).toBe(0);
    expect(bufferedPercent(ranges([0, 30]), 10, 0)).toBe(0);
  });

  it("converts .srt captions to the format browsers read and leaves WebVTT alone", () => {
    expect(toVtt("1\n00:00:01,500 --> 00:00:03,000\nHello")).toBe("WEBVTT\n\n1\n00:00:01.500 --> 00:00:03.000\nHello");
    expect(toVtt("WEBVTT\n\n00:01.000 --> 00:02.000\nHi")).toBe("WEBVTT\n\n00:01.000 --> 00:02.000\nHi");
  });
});
