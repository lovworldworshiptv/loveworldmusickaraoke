// Daily premium playback limit for free listeners: max 3 premium songs per day.
// Free songs never count toward the limit and remain playable at any time.

export const DAILY_PREMIUM_LIMIT = 3;

const STORAGE_PREFIX = "lmk_daily_premium_plays:";

export function todayKey(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function storageKey(userId: string | null | undefined): string {
  return `${STORAGE_PREFIX}${userId || "guest"}`;
}

function readRecord(userId: string | null | undefined, now = new Date()): { date: string; count: number } {
  const today = todayKey(now);
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return { date: today, count: 0 };
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date !== today || typeof parsed.count !== "number" || parsed.count < 0) {
      return { date: today, count: 0 };
    }
    return { date: today, count: parsed.count };
  } catch {
    return { date: today, count: 0 };
  }
}

function writeRecord(userId: string | null | undefined, date: string, count: number) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify({ date, count }));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

export function getDailyPremiumCount(userId: string | null | undefined, now = new Date()): number {
  return readRecord(userId, now).count;
}

/** Record a completed song for a free listener. Free songs never count. */
export function recordDailyPremiumPlay(
  userId: string | null | undefined,
  songIsFree: boolean,
  now = new Date(),
): { count: number; limitReached: boolean } {
  const rec = readRecord(userId, now);
  if (songIsFree) return { count: rec.count, limitReached: false };
  const next = rec.count + 1;
  writeRecord(userId, rec.date, next);
  return { count: next, limitReached: next >= DAILY_PREMIUM_LIMIT };
}

/** Returns true when a free listener is blocked from starting this song today. */
export function isDailyLimitReached(
  userId: string | null | undefined,
  songIsFree: boolean,
  now = new Date(),
): boolean {
  if (songIsFree) return false;
  return readRecord(userId, now).count >= DAILY_PREMIUM_LIMIT;
}

type Song = { id?: string; isFreeDownload?: boolean | null };
/** Synchronous gate called before starting playback. Returns false to block playback. */
type StartGate = (song: Song) => boolean;
let startGate: StartGate | null = null;

export function setStartGate(g: StartGate | null) {
  startGate = g;
}

export function runStartGate(song: Song): boolean {
  return startGate ? startGate(song) : true;
}