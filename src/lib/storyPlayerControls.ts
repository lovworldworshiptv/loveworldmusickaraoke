/** Rules for the SOH Stories movie player controls, kept here so they can be tested on their own. */

export const STORY_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;
export const STORY_SKIP_SECONDS = 10;
const PREFS_KEY = "soh-player-prefs-v1";

export interface StoryPlayerPrefs { volume: number; muted: boolean; speed: number; captions: boolean }
const DEFAULT_PREFS: StoryPlayerPrefs = { volume: 1, muted: false, speed: 1, captions: true };

export const clampVolume = (v: number) => Math.round(Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1)) * 100) / 100;

/** The viewer's remembered volume, speed and captions choice; anything unreadable falls back to normal. */
export function readStoryPlayerPrefs(): StoryPlayerPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
    return {
      volume: typeof raw.volume === "number" ? clampVolume(raw.volume) : DEFAULT_PREFS.volume,
      muted: raw.muted === true,
      speed: (STORY_SPEEDS as readonly number[]).includes(raw.speed) ? raw.speed : DEFAULT_PREFS.speed,
      captions: raw.captions !== false,
    };
  } catch { return { ...DEFAULT_PREFS }; }
}
export function saveStoryPlayerPrefs(p: StoryPlayerPrefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(p)); } catch { /* optional */ }
}

/** Double-tap zones: the outer thirds skip back / forward, the middle is left for full screen. */
export const tapZone = (x: number, width: number): "left" | "middle" | "right" =>
  width <= 0 ? "middle" : x < width / 3 ? "left" : x > (width * 2) / 3 ? "right" : "middle";

/** Skip intro shows only on the full film, before the intro's end, when the admin set one. */
export const showSkipIntro = (kind: "film" | "trailer", time: number, introEnd?: number | null) =>
  kind === "film" && !!introEnd && introEnd > 0 && time < introEnd - 1;

/** How much is loaded ahead of the current position, as a percent of the film. */
export function bufferedPercent(ranges: { length: number; start(i: number): number; end(i: number): number }, time: number, duration: number) {
  if (!duration || duration <= 0) return 0;
  for (let i = 0; i < ranges.length; i++) {
    if (time >= ranges.start(i) - 0.5 && time <= ranges.end(i) + 0.5) return Math.max(0, Math.min(100, (ranges.end(i) / duration) * 100));
  }
  return 0;
}

/** Browsers only read WebVTT; an uploaded .srt file is converted so it still shows. */
export function toVtt(text: string): string {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (/^WEBVTT/.test(clean.trimStart())) return clean;
  return "WEBVTT\n\n" + clean.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
}
