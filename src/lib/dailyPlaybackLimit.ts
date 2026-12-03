// Daily premium playback limit for free listeners: max 3 premium songs per UTC day.
// Signed-in counts are authoritative on the backend and shared across browsers/devices.
// The small in-memory cache only keeps playback controls responsive between server checks.

import { supabase } from "@/integrations/supabase/client";

export const DAILY_PREMIUM_LIMIT = 3;
export const DAILY_LIMIT_BLOCKED_EVENT = "loveworld:daily-premium-limit-blocked";

const GUEST_STORAGE_KEY = "lmk_daily_premium_plays:guest";

type Song = { id?: string; isFreeDownload?: boolean | null };
type StartGate = (song: Song) => boolean;

export type DailyPremiumLimitStatus = {
  count: number;
  limitReached: boolean;
  enforced: boolean;
  resetsAt: string | null;
};

type StatusRow = {
  play_count: number;
  daily_limit: number;
  limit_reached: boolean;
  enforced: boolean;
  resets_at: string;
};

const serverStatus = new Map<string, DailyPremiumLimitStatus>();
const inflight = new Map<string, Promise<DailyPremiumLimitStatus>>();
let startGate: StartGate | null = null;

export function todayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10);
}

function statusFromRow(row: StatusRow): DailyPremiumLimitStatus {
  return {
    count: Math.max(0, Math.min(DAILY_PREMIUM_LIMIT, row.play_count)),
    limitReached: row.enforced && row.limit_reached,
    enforced: row.enforced,
    resetsAt: row.resets_at,
  };
}

function cachedStatus(userId: string): DailyPremiumLimitStatus {
  return serverStatus.get(userId) ?? { count: 0, limitReached: false, enforced: true, resetsAt: null };
}

/** Guests have no account to attach a backend count to; their existing device-only allowance remains. */
function readGuestCount(now = new Date()): number {
  try {
    const raw = localStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date !== todayKey(now) || typeof parsed.count !== "number" || parsed.count < 0) return 0;
    return Math.min(DAILY_PREMIUM_LIMIT, parsed.count);
  } catch {
    return 0;
  }
}

function writeGuestCount(count: number, now = new Date()) {
  try {
    localStorage.setItem(GUEST_STORAGE_KEY, JSON.stringify({ date: todayKey(now), count }));
  } catch {
    // Private mode can reject storage; the in-memory server path is unaffected.
  }
}

/** Fetch the account's authoritative count. No browser storage is used for signed-in users. */
export function refreshDailyPremiumLimit(userId: string, force = false): Promise<DailyPremiumLimitStatus> {
  if (!force && serverStatus.has(userId)) return Promise.resolve(cachedStatus(userId));
  const running = inflight.get(userId);
  if (running) return running;

  const request = Promise.resolve(supabase.rpc("get_daily_premium_limit_status")).then(({ data, error }) => {
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error("Daily playback status unavailable");
    const status = statusFromRow(row as StatusRow);
    serverStatus.set(userId, status);
    return status;
  }).finally(() => inflight.delete(userId));

  inflight.set(userId, request);
  return request;
}

export function getDailyPremiumCount(userId: string | null | undefined, now = new Date()): number {
  return userId ? cachedStatus(userId).count : readGuestCount(now);
}

/** Record a completed song. The backend re-checks free status, plan, roles and admin behavior. */
export async function recordDailyPremiumPlay(
  userId: string | null | undefined,
  songId: string,
  songIsFree: boolean,
  now = new Date(),
): Promise<{ count: number; limitReached: boolean }> {
  if (songIsFree) return { count: getDailyPremiumCount(userId, now), limitReached: false };

  if (!userId) {
    const count = Math.min(DAILY_PREMIUM_LIMIT, readGuestCount(now) + 1);
    writeGuestCount(count, now);
    return { count, limitReached: count >= DAILY_PREMIUM_LIMIT };
  }

  try {
    const { data, error } = await supabase.rpc("record_completed_premium_song", { p_song_id: songId });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) throw new Error("Daily playback status unavailable");
    const status = statusFromRow(row as StatusRow);
    serverStatus.set(userId, status);
    return { count: status.count, limitReached: status.limitReached };
  } catch {
    // A network failure must not silently grant unlimited listening in this open tab.
    // Keep the last server count in memory and fail closed at the third completion;
    // the next successful server read reconciles it.
    const previous = cachedStatus(userId);
    const count = Math.min(DAILY_PREMIUM_LIMIT, previous.count + 1);
    const limitReached = count >= DAILY_PREMIUM_LIMIT;
    serverStatus.set(userId, { ...previous, count, limitReached });
    return { count, limitReached };
  }
}

/** Synchronous gate called before starting playback; server refreshes happen alongside it. */
export function isDailyLimitReached(
  userId: string | null | undefined,
  songIsFree: boolean,
  now = new Date(),
): boolean {
  if (songIsFree) return false;
  if (userId) return cachedStatus(userId).limitReached;
  return readGuestCount(now) >= DAILY_PREMIUM_LIMIT;
}

export function setStartGate(gate: StartGate | null) {
  startGate = gate;
}

export function runStartGate(song: Song): boolean {
  return startGate ? startGate(song) : true;
}

export function clearDailyPremiumLimitCache(userId?: string) {
  if (userId) serverStatus.delete(userId);
  else serverStatus.clear();
}
