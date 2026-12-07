import { useFeatures } from "@/contexts/FeatureContext";
import { createContext, useContext, useState, useRef, useCallback, useEffect, ReactNode } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchContinuation, type ContinueMode } from "@/lib/autoContinue";
import { fetchAllRows } from "@/lib/fetchAll";
import { PREFERRED_LANGUAGE_EVENT, preferredAudioFor, type PreferredLanguage } from "@/lib/preferredLanguage";
import { LYRICS_UPDATED_EVENT, type LyricsUpdatedDetail } from "@/lib/lyricsUpdates";
import { runBreakGate } from "@/lib/playbackBreak";
import { DAILY_LIMIT_BLOCKED_EVENT, runStartGate } from "@/lib/dailyPlaybackLimit";
import { moveItem, removeItem, playNextItem, insertItem, shuffleAfter, restoreAfter, type QueueEdit } from "@/lib/queueOps";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface PlayerSong {
  id: string;
  title: string;
  artist: string;
  album?: string;
  coverUrl?: string;
  audioUrl?: string;
  instrumentalUrl?: string;
  lyricsLrc?: string;
  lyricsText?: string;
  durationSeconds?: number;
  /** Anyone may save this song for offline listening (not only Premium). */
  isFreeDownload?: boolean;
}

interface LrcLine {
  time: number;
  text: string;
}

export type RepeatMode = "off" | "all" | "one";
/** How a play was started, as logged in play_events.mode. */
type PlayMode = "song" | "karaoke" | "video";

interface PlayerContextType {
  currentSong: PlayerSong | null;
  isPlaying: boolean;
  isKaraoke: boolean;
  isExpanded: boolean;
  progress: number;
  duration: number;
  currentTime: number;
  lrcLines: LrcLine[];
  staticLyrics: string;
  activeLrcIndex: number;
  repeatMode: RepeatMode;
  shuffleOn: boolean;
  queue: PlayerSong[];
  queueIndex: number;
  volume: number;
  trackEndCount: number;
  playSong: (song: PlayerSong) => void;
  playQueue: (songs: PlayerSong[], startIndex?: number, opts?: { karaoke?: boolean }) => void;
  playVideo: (song: PlayerSong) => void;
  /** Play a queue that stays in Video mode, advancing when each video ends. */
  playVideoQueue: (songs: PlayerSong[], startIndex?: number) => void;
  /** Play a queue that stays in Karaoke mode, advancing to each next instrumental. */
  singQueue: (songs: PlayerSong[], startIndex?: number) => void;
  /** Jump to a queue position, keeping the current mode. */
  playQueueIndex: (index: number, opts?: { autoplay?: boolean }) => void;
  requestVideoMode: () => void;
  videoModeRequest: boolean;
  clearVideoModeRequest: () => void;
  singThis: (song: PlayerSong) => void;
  karaokeModeRequest: boolean;
  clearKaraokeModeRequest: () => void;
  togglePlay: () => void;
  toggleKaraoke: () => void;
  toggleExpanded: () => void;
  seekTo: (percent: number) => void;
  /** Pass { autoplay: false } to load the next track paused (e.g. before handing off to Video mode). */
  skipNext: (opts?: { autoplay?: boolean } | unknown) => void;
  /** True while the current track is waiting on the network. */
  isBuffering: boolean;
  /** True when the browser refused to start sound without a tap (e.g. opened from a QR scan). */
  autoplayBlocked: boolean;
  /** Pass { force: true } to always go back a song instead of restarting the current one. */
  skipPrev: (opts?: { autoplay?: boolean; force?: boolean } | unknown) => void;
  cycleRepeat: () => void;
  toggleShuffle: () => void;
  setVolume: (v: number) => void;
  applyLyrics: (lrc?: string | null, text?: string | null) => void;
  handoffPause: () => number;
  resumeAt: (seconds: number) => void;
  /** "video" while the listener is watching; stays until they switch to Song or Karaoke. */
  sessionMode: "song" | "video";
  setSessionMode: (mode: "song" | "video") => void;
  /** Adds more songs for the mode once the queue is done; resolves to the first new index or -1. */
  extendQueue: (mode: ContinueMode) => Promise<number>;
  /** Songs added automatically after the listener's own list ran out. */
  autoAddedIds: ReadonlySet<string>;
  /** Queue edits for Up Next; the song playing now keeps playing and stays current. */
  reorderQueue: (from: number, to: number) => void;
  removeFromQueue: (index: number) => void;
  playNextInQueue: (index: number) => void;
  insertIntoQueue: (song: PlayerSong, at: number) => void;
  /** Video-mode shuffle: reorders only the songs after the playing one. */
  shuffleUpcoming: () => void;
  restoreUpcoming: (originalOrder: string[]) => void;
}

// Keep one context instance across hot reloads so consumers and provider never mismatch.
const globalCtx = globalThis as unknown as { __loveworldPlayerContext?: import("react").Context<PlayerContextType | null> };
const PlayerContext =
  globalCtx.__loveworldPlayerContext ??
  (globalCtx.__loveworldPlayerContext = createContext<PlayerContextType | null>(null));

export const usePlayer = () => {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be inside PlayerProvider");
  return ctx;
};

function parseLrc(lrc: string): LrcLine[] {
  const lines: LrcLine[] = [];
  const regex = /\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)/;
  lrc.split("\n").forEach((line) => {
    const match = regex.exec(line);
    if (match) {
      const min = parseInt(match[1]);
      const sec = parseInt(match[2]);
      const ms = parseInt(match[3].padEnd(3, "0"));
      lines.push({ time: min * 60 + sec + ms / 1000, text: match[4].trim() });
    }
  });
  return lines.sort((a, b) => a.time - b.time);
}

function toDirectUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const match = url.match(/\/file\/d\/([^/]+)/);
  if (match) return `https://drive.google.com/uc?export=download&id=${match[1]}`;
  return url;
}

/** Playable source for a mode; Karaoke falls back to the full track when no instrumental exists. */
function sourceFor(song: PlayerSong, karaoke: boolean): string | undefined {
  return toDirectUrl((karaoke && song.instrumentalUrl) || song.audioUrl);
}

/** Next queue position with a playable source, honouring repeat-all wrap-around; -1 when the queue is done. */
function findNextIndex(q: PlayerSong[], from: number, repeat: RepeatMode, accept?: (s: PlayerSong) => boolean): number {
  for (let step = 1; step <= q.length; step++) {
    const raw = from + step;
    if (raw >= q.length && repeat !== "all") return -1;
    const i = raw % q.length;
    if (q[i] && (q[i].audioUrl || q[i].instrumentalUrl) && (!accept || accept(q[i]))) return i;
  }
  return -1;
}

/** Karaoke sessions move on to songs that have a backing track. */
const hasBackingTrack = (s: PlayerSong) => !!s.instrumentalUrl;

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const AUTO_PAUSE_MS = 60 * 60 * 1000; // 1 hour
const PLAYER_STATE_KEY = "loveworld-player-state-v1";
const PLAYER_STATE_MAX_AGE = 30 * 24 * 60 * 60 * 1000;

type PersistedPlayerState = {
  song: PlayerSong;
  queue: PlayerSong[];
  queueIndex: number;
  currentTime: number;
  isKaraoke: boolean;
  repeatMode: RepeatMode;
  shuffleOn: boolean;
  volume: number;
  savedAt: number;
};

// Only one player audio may ever sound at once: any audio starting playback pauses all others.
const playerAudios: Set<HTMLAudioElement> = ((globalThis as any).__lwPlayerAudios ??= new Set<HTMLAudioElement>());
/** Saved songs streamed chunk by chunk use blob: media sources; iPhone's managed streaming needs remote playback off. */
const prepareLocalSource = (audio: HTMLAudioElement, url: string) => {
  if (url.startsWith("blob:")) (audio as any).disableRemotePlayback = true;
};
/** Let go of a saved-song media source so the same song can be attached again later. */
const releaseLocalSource = (audio: HTMLAudioElement) => {
  if (!audio.src.startsWith("blob:")) return;
  audio.removeAttribute("src");
  try { audio.load(); } catch { /* detached */ }
};
function createExclusiveAudio(url: string): HTMLAudioElement {
  const audio = new Audio();
  prepareLocalSource(audio, url);
  audio.src = url;
  playerAudios.add(audio);
  audio.addEventListener("play", () => {
    playerAudios.forEach((other) => { if (other !== audio && !other.paused) other.pause(); });
    // drop stale references so they can be garbage collected
    playerAudios.forEach((other) => { if (other !== audio && other.paused) playerAudios.delete(other); });
    playerAudios.add(audio);
  });
  return audio;
}

export const PlayerProvider = ({ children }: { children: ReactNode }) => {
  const { enabled } = useFeatures();
  const featuresRef = useRef(enabled);
  featuresRef.current = enabled;
  const [currentSong, setCurrentSong] = useState<PlayerSong | null>(null);
  const currentSongIdRef = useRef<string | null>(null);
  useEffect(() => { currentSongIdRef.current = currentSong?.id ?? null; }, [currentSong?.id]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isKaraoke, setIsKaraoke] = useState(false);
  const isKaraokeRef = useRef(false);
  useEffect(() => { isKaraokeRef.current = isKaraoke; }, [isKaraoke]);
  /** Whether the session is watching videos; karaoke is read from isKaraokeRef. */
  const sessionModeRef = useRef<"song" | "video">("song");
  const [sessionMode, setSessionModeState] = useState<"song" | "video">("song");
  const setSessionMode = useCallback((m: "song" | "video") => {
    sessionModeRef.current = m;
    setSessionModeState(m);
  }, []);
  const [isExpanded, setIsExpanded] = useState(false);
  const [videoModeRequest, setVideoModeRequest] = useState(false);
  const [karaokeModeRequest, setKaraokeModeRequest] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [lrcLines, setLrcLines] = useState<LrcLine[]>([]);
  const [staticLyrics, setStaticLyrics] = useState<string>("");
  const [activeLrcIndex, setActiveLrcIndex] = useState(-1);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const [shuffleOn, setShuffleOn] = useState(false);
  const [queue, setQueue] = useState<PlayerSong[]>([]);
  const [queueIndex, setQueueIndex] = useState(-1);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const intervalRef = useRef<number | null>(null);
  const [volume, setVolumeState] = useState(0.7);
  const [trackEndCount, setTrackEndCount] = useState(0);
  const [showStillThere, setShowStillThere] = useState(false);
  const autoPauseTimerRef = useRef<number | null>(null);
  const playStartTimeRef = useRef<number>(Date.now());

  // Refs for latest state (used in ended handler)
  const repeatModeRef = useRef(repeatMode);
  repeatModeRef.current = repeatMode;
  const shuffleOnRef = useRef(shuffleOn);
  shuffleOnRef.current = shuffleOn;
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const queueIndexRef = useRef(queueIndex);
  queueIndexRef.current = queueIndex;
  const volumeRef = useRef(volume);
  volumeRef.current = volume;
  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const internalPlayRef = useRef<(song: PlayerSong, karaokeMode: boolean, startAt?: number, autoplay?: boolean) => void>(() => {});
  const restoredRef = useRef(false);
  const lastPersistRef = useRef(0);

  const stopInterval = useCallback(() => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const startInterval = useCallback(() => {
    stopInterval();
    intervalRef.current = window.setInterval(() => {
      if (audioRef.current) {
        const ct = audioRef.current.currentTime;
        const dur = audioRef.current.duration || 1;
        setCurrentTime(ct);
        setProgress((ct / dur) * 100);
        setLrcLines((lines) => {
          let idx = -1;
          for (let i = lines.length - 1; i >= 0; i--) {
            if (ct >= lines[i].time) { idx = i; break; }
          }
          setActiveLrcIndex(idx);
          return lines;
        });
      }
    }, 200);
  }, [stopInterval]);

  // Auto-pause timer management
  const resetAutoPauseTimer = useCallback(() => {
    if (autoPauseTimerRef.current) clearTimeout(autoPauseTimerRef.current);
    playStartTimeRef.current = Date.now();
    autoPauseTimerRef.current = window.setTimeout(() => {
      // Only pause if repeat is on (continuous playback)
      if (repeatModeRef.current === "all" && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
        stopInterval();
        setShowStillThere(true);
      }
    }, AUTO_PAUSE_MS);
  }, [stopInterval]);

  const clearAutoPauseTimer = useCallback(() => {
    if (autoPauseTimerRef.current) {
      clearTimeout(autoPauseTimerRef.current);
      autoPauseTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const blockPlayback = () => {
      wantPlayingRef.current = false;
      audioRef.current?.pause();
      setIsPlaying(false);
      setIsBuffering(false);
      stopInterval();
      clearAutoPauseTimer();
    };
    window.addEventListener(DAILY_LIMIT_BLOCKED_EVENT, blockPlayback);
    return () => window.removeEventListener(DAILY_LIMIT_BLOCKED_EVENT, blockPlayback);
  }, [stopInterval, clearAutoPauseTimer]);

  // --- Slow-network resilience: next-track preloading, stall recovery, resolved-song cache ---
  const preloadRef = useRef<{ url: string; audio: HTMLAudioElement } | null>(null);
  const resolvedCacheRef = useRef<Map<string, PlayerSong>>(new Map());
  const resolvePreferredRef = useRef<(song: PlayerSong) => Promise<PlayerSong>>(async (s) => s);
  /** Instant (no network) language swap and the follow-up lyrics swap, used when moving through the queue. */
  const preferredAudioRef = useRef<(song: PlayerSong) => PlayerSong>((s) => s);
  const swapInLyricsRef = useRef<(song: PlayerSong) => void>(() => {});
  const advanceToRef = useRef<(idx: number, karaoke: boolean, autoplay?: boolean) => void>(() => {});
  const wantPlayingRef = useRef(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);

  const discardPreload = useCallback((keepUrl?: string) => {
    const p = preloadRef.current;
    if (!p || p.url === keepUrl) return;
    p.audio.removeAttribute("src");
    try { p.audio.load(); } catch {}
    playerAudios.delete(p.audio);
    preloadRef.current = null;
  }, []);

  const [autoAddedIds, setAutoAddedIds] = useState<ReadonlySet<string>>(() => new Set());

  /** Appends more songs for the same mode when the queue runs out; returns the first new index or -1. */
  const extendQueue = useCallback(async (mode: ContinueMode): Promise<number> => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return -1;
    const before = queueRef.current;
    if (!before.length) return -1;
    let more: PlayerSong[] = [];
    try { more = await fetchContinuation(mode, before.map((s) => s.id)); } catch { return -1; }
    if (!more.length || queueRef.current !== before) return -1;
    const next = [...before, ...more];
    queueRef.current = next;
    setQueue(next);
    setAutoAddedIds((prev) => new Set([...prev, ...more.map((s) => s.id)]));
    return before.length;
  }, []);

  /** Applies an Up Next edit without touching the audio, keeping the playing song current. */
  const applyQueueEdit = useCallback((edit: QueueEdit<PlayerSong> | null) => {
    if (!edit) return;
    queueRef.current = edit.queue;
    queueIndexRef.current = edit.index;
    setQueue(edit.queue);
    setQueueIndex(edit.index);
  }, []);
  const reorderQueue = useCallback((from: number, to: number) => applyQueueEdit(moveItem(queueRef.current, queueIndexRef.current, from, to)), [applyQueueEdit]);
  const removeFromQueue = useCallback((index: number) => applyQueueEdit(removeItem(queueRef.current, queueIndexRef.current, index)), [applyQueueEdit]);
  const playNextInQueue = useCallback((index: number) => applyQueueEdit(playNextItem(queueRef.current, queueIndexRef.current, index)), [applyQueueEdit]);
  const insertIntoQueue = useCallback((song: PlayerSong, at: number) => applyQueueEdit(insertItem(queueRef.current, queueIndexRef.current, song, at)), [applyQueueEdit]);
  const shuffleUpcoming = useCallback(() => applyQueueEdit(shuffleAfter(queueRef.current, queueIndexRef.current)), [applyQueueEdit]);
  const restoreUpcoming = useCallback((order: string[]) => applyQueueEdit(restoreAfter(queueRef.current, queueIndexRef.current, order, (s) => s.id)), [applyQueueEdit]);

  /** Next position for the current mode, extending the queue in that same mode when it is done. */
  const resolveNext = useCallback(async (karaokeMode: boolean): Promise<number> => {
    const q = queueRef.current;
    const idx = findNextIndex(q, queueIndexRef.current, repeatModeRef.current, karaokeMode ? hasBackingTrack : undefined);
    if (idx >= 0) return idx;
    const added = await extendQueue(karaokeMode ? "karaoke" : sessionModeRef.current);
    if (added >= 0) return added;
    // No more karaoke tracks anywhere: keep going with the next song as it is.
    return karaokeMode ? findNextIndex(queueRef.current, queueIndexRef.current, repeatModeRef.current) : -1;
  }, [extendQueue]);

  /** Warm the next queued track (resolved language + audio bytes) so the hand-off is instant. */
  const prefetchNext = useCallback((karaokeMode: boolean) => {
    const q = queueRef.current;
    const idx = findNextIndex(q, queueIndexRef.current, repeatModeRef.current, karaokeMode ? hasBackingTrack : undefined);
    if (idx < 0 || idx === queueIndexRef.current) return;
    const base = q[idx];
    const cached = resolvedCacheRef.current.get(base.id);
    const run = (song: PlayerSong) => {
      const url = sourceFor(song, karaokeMode);
      if (!url || preloadRef.current?.url === url || audioRef.current?.src === url) return;
      discardPreload();
      const audio = new Audio();
      audio.preload = "auto";
      prepareLocalSource(audio, url);
      audio.src = url;
      try { audio.load(); } catch {}
      preloadRef.current = { url, audio };
    };
    if (cached) run(cached);
    else resolvePreferredRef.current(base).then((s) => { resolvedCacheRef.current.set(base.id, s); run(s); });
  }, [discardPreload]);

  // The core function that creates an audio, plays it, and attaches ended handler
  const internalPlay = useCallback((song: PlayerSong, karaokeMode: boolean, startAt = 0, autoplay = true) => {
    if (autoplay && !runStartGate(song)) {
      stopInterval();
      if (audioRef.current) {
        const old = audioRef.current;
        old.pause();
        old.onended = null;
        old.onerror = null;
        releaseLocalSource(old);
        audioRef.current = null;
      }
      wantPlayingRef.current = false;
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }
    karaokeMode = karaokeMode && featuresRef.current("karaoke");
    stopInterval();
    if (audioRef.current) {
      const old = audioRef.current;
      old.pause();
      old.onended = null;
      old.onerror = null;
      releaseLocalSource(old);
      audioRef.current = null;
    }
    wantPlayingRef.current = autoplay;
    setIsBuffering(false);
    setAutoplayBlocked(false);
    setCurrentSong(song);
    setIsKaraoke(karaokeMode);
    setProgress(song.durationSeconds ? (startAt / song.durationSeconds) * 100 : 0);
    setCurrentTime(startAt);
    setActiveLrcIndex(-1);

    if (song.lyricsLrc) {
      const parsed = parseLrc(song.lyricsLrc);
      setLrcLines(parsed);
      // If LRC text has no timestamps, treat its raw content as static fallback
      if (parsed.length === 0) {
        setStaticLyrics(song.lyricsText || song.lyricsLrc);
      } else {
        setStaticLyrics(song.lyricsText || "");
      }
    } else {
      setLrcLines([]);
      setStaticLyrics(song.lyricsText || "");
    }

    // Fetch static lyrics fallback from DB if missing
    if (!song.lyricsText) {
      supabase.from("songs").select("lyrics_text").eq("id", song.id).maybeSingle().then(({ data }: any) => {
        if (data?.lyrics_text) {
          setStaticLyrics((prev) => prev || data.lyrics_text);
        }
      });
    }

    const url = sourceFor(song, karaokeMode);
    if (url) {
      // Reuse the warmed-up element for this track when available (already buffered).
      let audio: HTMLAudioElement;
      if (preloadRef.current?.url === url) {
        audio = preloadRef.current.audio;
        preloadRef.current = null;
        playerAudios.add(audio);
        audio.addEventListener("play", () => {
          playerAudios.forEach((other) => { if (other !== audio && !other.paused) other.pause(); });
        });
      } else {
        discardPreload();
        audio = createExclusiveAudio(url);
        audio.preload = "auto";
      }
      audio.volume = volumeRef.current;
      audioRef.current = audio;
      const isCurrent = () => audioRef.current === audio;
      let seekOnLoad = startAt;
      let retries = 0;
      let stallTimer: number | null = null;
      let prefetched = false;
      const clearStall = () => { if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; } };

      const goNext = () => {
        resolveNext(karaokeMode).then((idx) => {
          if (!isCurrent()) return;
          if (idx >= 0 && idx !== queueIndexRef.current) advanceToRef.current(idx, karaokeMode, true);
          else { setIsPlaying(false); stopInterval(); clearAutoPauseTimer(); }
        });
      };

      // Re-request the stream from where it stopped (network drop / long stall).
      const reconnect = () => {
        if (!isCurrent()) return;
        seekOnLoad = audio.currentTime || seekOnLoad;
        try { audio.load(); } catch {}
        if (wantPlayingRef.current) audio.play().catch(() => {});
      };

      audio.onended = () => {
        clearStall();
        if (!isCurrent()) return;
        setTrackEndCount(c => c + 1);
        if (repeatModeRef.current === "one") {
          audio.currentTime = 0;
          audio.play().catch(() => {});
          return;
        }
        // Free listeners may get a short break first; then continue in the same mode.
        runBreakGate(song).then((go) => {
          if (!isCurrent()) return;
          if (!go) { wantPlayingRef.current = false; setIsPlaying(false); stopInterval(); clearAutoPauseTimer(); return; }
          return resolveNext(karaokeMode);
        }).then((idx) => {
          if (idx === undefined) return;
          if (!isCurrent()) return;
          if (idx < 0) {
            wantPlayingRef.current = false;
            setIsPlaying(false);
            stopInterval();
            clearAutoPauseTimer();
            return;
          }
          advanceToRef.current(idx, karaokeMode, true);
        });
      };

      audio.onerror = () => {
        clearStall();
        if (!isCurrent()) return;
        if (retries < 4) {
          retries += 1;
          setIsBuffering(true);
          window.setTimeout(reconnect, 800 * 2 ** (retries - 1));
        } else {
          goNext(); // unplayable after retries — keep the session moving
        }
      };

      audio.addEventListener("waiting", () => {
        if (!isCurrent()) return;
        setIsBuffering(true);
        clearStall();
        stallTimer = window.setTimeout(reconnect, 12000);
      });
      audio.addEventListener("stalled", () => {
        if (!isCurrent() || stallTimer) return;
        stallTimer = window.setTimeout(reconnect, 12000);
      });
      audio.addEventListener("playing", () => { clearStall(); retries = 0; if (isCurrent()) { setIsBuffering(false); setAutoplayBlocked(false); } });
      audio.addEventListener("canplay", () => { if (isCurrent()) setIsBuffering(false); });

      // Start warming the next track once this one is safely buffered or nearing its end.
      const maybePrefetch = () => {
        if (prefetched || !isCurrent()) return;
        const dur = audio.duration;
        if (!dur || !isFinite(dur)) return;
        const buffered = audio.buffered.length ? audio.buffered.end(audio.buffered.length - 1) : 0;
        if (buffered >= dur - 1 || dur - audio.currentTime < 60) {
          prefetched = true;
          prefetchNext(karaokeMode);
        }
      };
      audio.addEventListener("progress", maybePrefetch);
      audio.addEventListener("timeupdate", maybePrefetch);

      audio.addEventListener("loadedmetadata", () => {
        if (!isCurrent()) return;
        setDuration(audio.duration);
        if (seekOnLoad > 0 && seekOnLoad < audio.duration) audio.currentTime = seekOnLoad;
      });
      // Preloaded element may already have metadata.
      if (audio.readyState >= 1) {
        setDuration(audio.duration);
        if (startAt > 0 && startAt < audio.duration) audio.currentTime = startAt;
      }
      if (autoplay) {
        if (audio.readyState < 3) setIsBuffering(true);
        audio.play().then(() => { if (isCurrent()) { setIsPlaying(true); startInterval(); resetAutoPauseTimer(); } }).catch((err: unknown) => {
          // Phones refuse sound that wasn't started by a tap; let the screen ask for one.
          if (isCurrent() && (err as { name?: string } | null)?.name === "NotAllowedError") {
            setIsBuffering(false);
            setAutoplayBlocked(true);
          }
        });
      } else {
        setIsPlaying(false);
      }
    } else {
      // Nothing playable for this track — skip ahead instead of stalling the queue.
      setDuration(song.durationSeconds || 0);
      setIsPlaying(false);
      const idx = findNextIndex(queueRef.current, queueIndexRef.current, repeatModeRef.current);
      if (autoplay && idx >= 0 && idx !== queueIndexRef.current) {
        window.setTimeout(() => advanceToRef.current(idx, karaokeMode, true), 0);
      }
    }

    // MediaSession API
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.title,
        artist: song.artist,
        album: song.album || "",
        artwork: song.coverUrl ? [{ src: song.coverUrl, sizes: "512x512", type: "image/jpeg" }] : [],
      });
      navigator.mediaSession.setActionHandler("play", () => {
        if (!runStartGate(song)) {
          wantPlayingRef.current = false;
          setIsPlaying(false);
          return;
        }
        wantPlayingRef.current = true;
        audioRef.current?.play();
        setIsPlaying(true);
        startInterval();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        wantPlayingRef.current = false;
        audioRef.current?.pause();
        setIsPlaying(false);
        stopInterval();
      });
      navigator.mediaSession.setActionHandler("previoustrack", () => skipPrevRef.current());
      navigator.mediaSession.setActionHandler("nexttrack", () => skipNextRef.current());
    }
  }, [startInterval, stopInterval, resetAutoPauseTimer, clearAutoPauseTimer, discardPreload, prefetchNext, resolveNext]);

  internalPlayRef.current = internalPlay;

  // Move to a queue position, using the cached language-resolved song when prefetched.
  advanceToRef.current = (idx: number, karaoke: boolean, autoplay = true) => {
    const base = queueRef.current[idx];
    if (!base) return;
    queueIndexRef.current = idx;
    setQueueIndex(idx);
    const cached = resolvedCacheRef.current.get(base.id);
    const song = cached || preferredAudioRef.current(base);
    internalPlayRef.current(song, karaoke, 0, autoplay);
    // A prefetched song gets instant audio, then a fresh lyrics read in case an admin edited it.
    swapInLyricsRef.current(song);
    recordPlayFn(base.id, karaoke ? "karaoke" : sessionModeRef.current);
  };

  // Resume immediately when the connection comes back.
  useEffect(() => {
    const onOnline = () => {
      const a = audioRef.current;
      if (a && wantPlayingRef.current && a.readyState < 3) {
        const t = a.currentTime;
        try { a.load(); } catch {}
        a.addEventListener("loadedmetadata", () => { try { a.currentTime = t; } catch {} }, { once: true });
        a.play().catch(() => {});
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Restore the last listening session once. Browsers require a user gesture before
  // audio can resume, so the track returns paused at the saved position.
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    try {
      const raw = localStorage.getItem(PLAYER_STATE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as PersistedPlayerState;
      const isExpired = !saved.savedAt || Date.now() - saved.savedAt > PLAYER_STATE_MAX_AGE;
      const isComplete = !!saved.song?.durationSeconds && saved.currentTime >= saved.song.durationSeconds - 2;
      if (!saved.song?.id || !saved.song.audioUrl || isExpired || isComplete) {
        localStorage.removeItem(PLAYER_STATE_KEY);
        return;
      }
      const restoredQueue = Array.isArray(saved.queue) && saved.queue.length ? saved.queue : [saved.song];
      const restoredIndex = Math.max(0, Math.min(saved.queueIndex ?? 0, restoredQueue.length - 1));
      setQueue(restoredQueue);
      setQueueIndex(restoredIndex);
      setRepeatMode(saved.repeatMode || "off");
      setShuffleOn(!!saved.shuffleOn);
      setVolumeState(Math.max(0, Math.min(saved.volume ?? 0.7, 1)));
      volumeRef.current = Math.max(0, Math.min(saved.volume ?? 0.7, 1));
      const resume = restoredQueue[restoredIndex] || saved.song;
      const at = Math.max(0, saved.currentTime || 0);
      // Saved songs play from per-session local sources; open fresh ones after a reload.
      if (resume.audioUrl?.startsWith("blob:") || resume.instrumentalUrl?.startsWith("blob:")) {
        import("@/lib/downloadManager").then(async (dm) => {
          const [audioUrl, instrumentalUrl] = await Promise.all([
            dm.getDownloadedAudioUrl(resume.id).catch(() => null),
            dm.getDownloadedInstrumentalUrl(resume.id).catch(() => null),
          ]);
          // Something else (e.g. a scanned song) already started — don't replace it.
          if (!audioUrl || wantPlayingRef.current) return;
          const restored = { ...resume, audioUrl, instrumentalUrl: instrumentalUrl || undefined };
          internalPlay(restored, !!saved.isKaraoke, at, false);
          swapInLyricsRef.current(restored);
        }).catch(() => undefined);
      } else {
        internalPlay(resume, !!saved.isKaraoke, at, false);
        swapInLyricsRef.current(resume);
      }
    } catch {
      localStorage.removeItem(PLAYER_STATE_KEY);
    }
  }, [internalPlay]);

  const persistPlayerState = useCallback(() => {
    const song = currentSong;
    if (!song) return;
    const exactTime = audioRef.current?.currentTime ?? currentTime;
    const state: PersistedPlayerState = {
      song, queue: queue.length ? queue : [song], queueIndex: Math.max(0, queueIndex),
      currentTime: exactTime, isKaraoke, repeatMode, shuffleOn, volume, savedAt: Date.now(),
    };
    localStorage.setItem(PLAYER_STATE_KEY, JSON.stringify(state));
  }, [currentSong, currentTime, isKaraoke, queue, queueIndex, repeatMode, shuffleOn, volume]);

  useEffect(() => {
    if (!currentSong) return;
    const now = Date.now();
    if (now - lastPersistRef.current >= 2000 || !isPlaying) {
      lastPersistRef.current = now;
      persistPlayerState();
    }
  }, [currentSong, currentTime, isPlaying, isKaraoke, queue, queueIndex, repeatMode, shuffleOn, volume, persistPlayerState]);

  useEffect(() => {
    const save = () => persistPlayerState();
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [persistPlayerState]);

  const skipNextRef = useRef(() => {});
  const skipPrevRef = useRef(() => {});

  // Plays made without a connection are queued locally and sent once back online,
  // so listening history and statistics stay complete across devices.
  const PENDING_PLAYS_KEY = "lmk-pending-plays";
  const sendPlay = useCallback(async (userId: string, songId: string, playedAt?: string, mode: PlayMode = "song") => {
    const { error } = await supabase.from("recently_played").insert({ user_id: userId, song_id: songId, ...(playedAt ? { played_at: playedAt } : {}) });
    if (error) throw error;
    await supabase.rpc("record_play", { p_song_id: songId, p_mode: mode });
  }, []);

  const flushPendingPlays = useCallback(async () => {
    if (!navigator.onLine) return;
    let pending: { songId: string; userId: string; at: string; mode?: PlayMode }[] = [];
    try { pending = JSON.parse(localStorage.getItem(PENDING_PLAYS_KEY) || "[]"); } catch {}
    if (!pending.length) return;
    const left: typeof pending = [];
    for (const p of pending) {
      try { await sendPlay(p.userId, p.songId, p.at, p.mode); } catch { left.push(p); }
    }
    localStorage.setItem(PENDING_PLAYS_KEY, JSON.stringify(left));
    window.dispatchEvent(new CustomEvent("recently-played-updated"));
  }, [sendPlay]);

  useEffect(() => {
    flushPendingPlays();
    window.addEventListener("online", flushPendingPlays);
    return () => window.removeEventListener("online", flushPendingPlays);
  }, [flushPendingPlays]);

  // Listening time: while something plays, add the real seconds to that song's latest play.
  const listenRef = useRef<{ songId: string; since: number } | null>(null);
  useEffect(() => {
    const flush = () => {
      const l = listenRef.current;
      if (!l) return;
      const secs = Math.round((Date.now() - l.since) / 1000);
      l.since = Date.now();
      if (secs >= 1) supabase.rpc("add_play_seconds", { p_song_id: l.songId, p_seconds: secs }).then(() => {}, () => {});
    };
    if (isPlaying && currentSong?.id) listenRef.current = { songId: currentSong.id, since: Date.now() };
    const t = window.setInterval(flush, 30000);
    window.addEventListener("pagehide", flush);
    return () => { flush(); listenRef.current = null; window.clearInterval(t); window.removeEventListener("pagehide", flush); };
  }, [isPlaying, currentSong?.id]);

  /** Logs a play with the way it was started: listening, singing (karaoke) or watching (video). */
  const recordPlayFn = useCallback(async (songId: string, mode?: PlayMode) => {
    const playMode: PlayMode = mode ?? (isKaraokeRef.current ? "karaoke" : sessionModeRef.current);
    let userId: string | undefined;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      userId = session?.user?.id;
      if (!userId) return;
      if (!navigator.onLine) throw new Error("offline");
      await sendPlay(userId, songId, undefined, playMode);
      window.dispatchEvent(new CustomEvent("recently-played-updated"));
    } catch {
      if (!userId) return;
      try {
        const pending = JSON.parse(localStorage.getItem(PENDING_PLAYS_KEY) || "[]");
        pending.push({ songId, userId, at: new Date().toISOString(), mode: playMode });
        localStorage.setItem(PENDING_PLAYS_KEY, JSON.stringify(pending.slice(-200)));
      } catch {}
    }
  }, [sendPlay]);

  /** Phase 10: the listener's preferred lyrics language and the ready recordings in it are
   *  loaded ahead of time, so tapping Play starts sound straight away — inside the tap itself,
   *  which phones (iPhone especially) require — instead of waiting on network lookups. */
  const prefRef = useRef<PreferredLanguage>({ lang: null, audio: new Map() });
  const prefUserRef = useRef<string | null | undefined>(undefined);
  const loadPreferredLanguage = useCallback(async (force = false) => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const uid = session?.user?.id ?? null;
      if (!force && uid === prefUserRef.current) return;
      prefUserRef.current = uid;
      if (!uid) { prefRef.current = { lang: null, audio: new Map() }; return; }
      const { data: prefs } = await supabase.from("user_preferences").select("preferred_languages").eq("user_id", uid).maybeSingle();
      const lang = (prefs as { preferred_languages?: string[] } | null)?.preferred_languages?.[0] || null;
      if (!lang || lang === "en") { prefRef.current = { lang, audio: new Map() }; return; }
      const rows = await fetchAllRows<{ id: string; song_id: string; audio_url: string | null }>((from, to) =>
        supabase.from("song_audio_versions").select("id, song_id, audio_url")
          .eq("kind", "full").eq("status", "ready").eq("language_code", lang)
          .order("id").range(from, to));
      const audio = new Map<string, string>();
      rows.forEach((r) => { if (r.audio_url) audio.set(r.song_id, r.audio_url); });
      prefRef.current = { lang, audio };
    } catch {
      prefUserRef.current = undefined; // try again next time
    }
  }, []);

  useEffect(() => {
    loadPreferredLanguage();
    // Deferred so backend calls never run inside the sign-in callback itself.
    const { data: sub } = supabase.auth.onAuthStateChange(() => { window.setTimeout(() => loadPreferredLanguage(), 0); });
    const onChange = () => loadPreferredLanguage(true);
    window.addEventListener(PREFERRED_LANGUAGE_EVENT, onChange);
    return () => { sub.subscription.unsubscribe(); window.removeEventListener(PREFERRED_LANGUAGE_EVENT, onChange); };
  }, [loadPreferredLanguage]);

  const preferredAudio = useCallback((song: PlayerSong): PlayerSong => {
    if (!featuresRef.current("translations")) return song;
    return preferredAudioFor(song, prefRef.current, typeof navigator === "undefined" || navigator.onLine);
  }, []);
  preferredAudioRef.current = preferredAudio;

  const preferredLyrics = useCallback(async (song: PlayerSong) => {
    const lang = featuresRef.current("translations") ? prefRef.current.lang || "en" : "en";
    if (lang === "en") {
      // Always read the default lyrics afresh: list rows and restored playback can be stale.
      const { data } = await supabase.from("songs").select("lyrics_lrc, lyrics_text").eq("id", song.id).maybeSingle();
      return data ? { ...(data as { lyrics_lrc: string | null; lyrics_text: string | null }), exact: true } : null;
    }
    const { data } = await supabase.from("song_lyrics").select("lyrics_lrc, lyrics_text").eq("song_id", song.id).eq("language_code", lang).maybeSingle();
    return data ? { ...(data as { lyrics_lrc: string | null; lyrics_text: string | null }), exact: false } : null;
  }, []);

  const withPreferredLyrics = useCallback((song: PlayerSong, lyrics: { lyrics_lrc: string | null; lyrics_text: string | null; exact: boolean }): PlayerSong => ({
    ...song,
    lyricsLrc: lyrics.exact ? lyrics.lyrics_lrc ?? undefined : lyrics.lyrics_lrc ?? song.lyricsLrc,
    lyricsText: lyrics.exact ? lyrics.lyrics_text ?? undefined : lyrics.lyrics_text ?? song.lyricsText,
  }), []);

  /** Language-resolved song for warming up the next track in the background. */
  const resolvePreferred = useCallback(async (song: PlayerSong): Promise<PlayerSong> => {
    const s = preferredAudio(song);
    try {
      const l = await preferredLyrics(s);
      return l ? withPreferredLyrics(s, l) : s;
    } catch {
      return s;
    }
  }, [preferredAudio, preferredLyrics, withPreferredLyrics]);

  resolvePreferredRef.current = resolvePreferred;

  // Fresh lyrics arrive a moment after the song starts; swap them in without restarting audio.
  swapInLyricsRef.current = (song: PlayerSong) => {
    preferredLyrics(song).then((l) => {
      if (!l) return;
      const next = withPreferredLyrics(song, l);
      resolvedCacheRef.current.set(song.id, next);
      if (currentSongIdRef.current !== song.id) return;
      setCurrentSong((cur) => (cur?.id === song.id ? { ...cur, lyricsLrc: next.lyricsLrc, lyricsText: next.lyricsText } : cur));
      const parsed = next.lyricsLrc ? parseLrc(next.lyricsLrc) : [];
      setLrcLines(parsed);
      setStaticLyrics(next.lyricsText || (parsed.length ? "" : next.lyricsLrc || ""));
    }).catch(() => undefined);
  };

  // Saving in the admin lyrics screens updates an open song immediately, even before replay.
  useEffect(() => {
    const onLyricsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<LyricsUpdatedDetail>).detail;
      if (!detail?.songId || currentSongIdRef.current !== detail.songId) return;
      const activeLanguage = featuresRef.current("translations") ? prefRef.current.lang || "en" : "en";
      if (detail.languageCode !== activeLanguage) return;

      const mergeLyrics = <T extends PlayerSong>(song: T): T => song.id !== detail.songId ? song : {
        ...song,
        lyricsLrc: detail.lyricsLrc === undefined ? song.lyricsLrc : detail.lyricsLrc ?? undefined,
        lyricsText: detail.lyricsText === undefined ? song.lyricsText : detail.lyricsText ?? undefined,
      };
      resolvedCacheRef.current.delete(detail.songId);
      queueRef.current = queueRef.current.map(mergeLyrics);
      setQueue(queueRef.current);
      setCurrentSong((current) => current ? mergeLyrics(current) : current);

      const parsed = detail.lyricsLrc ? parseLrc(detail.lyricsLrc) : [];
      setLrcLines(parsed);
      setActiveLrcIndex(-1);
      setStaticLyrics((previous) => detail.lyricsText !== undefined
        ? detail.lyricsText || (parsed.length ? "" : detail.lyricsLrc || "")
        : parsed.length ? "" : detail.lyricsLrc || previous);
    };
    window.addEventListener(LYRICS_UPDATED_EVENT, onLyricsUpdated);
    return () => window.removeEventListener(LYRICS_UPDATED_EVENT, onLyricsUpdated);
  }, []);

  /** Starts a song right away (same tap), then logs the play and fetches translated lyrics. */
  const startNow = useCallback((base: PlayerSong, karaoke: boolean, mode: PlayMode) => {
    const s = preferredAudio(base);
    internalPlay(s, karaoke);
    recordPlayFn(s.id, mode);
    swapInLyricsRef.current(s);
  }, [internalPlay, preferredAudio, recordPlayFn]);

  const startSong = useCallback((song: PlayerSong, mode: PlayMode) => {
    resolvedCacheRef.current.clear();
    setAutoAddedIds(new Set());
    setSessionMode(mode === "video" ? "video" : "song");
    queueRef.current = [song];
    queueIndexRef.current = 0;
    setQueue([song]);
    setQueueIndex(0);
    // Sing starts straight on the backing track, so the whole session stays karaoke.
    startNow(song, mode === "karaoke", mode);
  }, [startNow, setSessionMode]);

  const playSong = useCallback((song: PlayerSong) => startSong(song, "song"), [startSong]);

  const playVideo = useCallback((song: PlayerSong) => {
    if (!featuresRef.current("video")) return;
    // Tapping a song that is already in the queue keeps the queue, so videos keep flowing after it.
    const existing = queueRef.current.findIndex((s) => s.id === song.id);
    if (queueRef.current.length > 1 && existing >= 0) {
      setSessionMode("video");
      isKaraokeRef.current = false;
      advanceToRef.current(existing, false, true);
    } else {
      startSong(song, "video");
    }
    setIsExpanded(true);
    setVideoModeRequest(true);
  }, [startSong, setSessionMode]);

  const clearVideoModeRequest = useCallback(() => setVideoModeRequest(false), []);
  const requestVideoMode = useCallback(() => setVideoModeRequest(true), []);

  const singThis = useCallback((song: PlayerSong) => {
    if (!featuresRef.current("karaoke")) return;
    startSong(song, "karaoke");
    setIsExpanded(true);
    setKaraokeModeRequest(true);
  }, [startSong]);

  const clearKaraokeModeRequest = useCallback(() => setKaraokeModeRequest(false), []);

  const startQueue = useCallback((songs: PlayerSong[], startIndex: number, karaoke: boolean, video: boolean) => {
    // With shuffle on, the tapped song still plays first; the rest follow in shuffled order.
    const chosen = songs[startIndex];
    const shuffled = shuffleOnRef.current && chosen;
    const q = shuffled ? [chosen, ...shuffleArray(songs.filter((_, i) => i !== startIndex))] : songs;
    const idx = shuffled ? 0 : startIndex;
    resolvedCacheRef.current.clear();
    setAutoAddedIds(new Set());
    setSessionMode(video ? "video" : "song");
    queueRef.current = q;
    queueIndexRef.current = idx;
    setQueue(q);
    setQueueIndex(idx);
    if (q[idx]) startNow(q[idx], karaoke, karaoke ? "karaoke" : video ? "video" : "song");
  }, [startNow, setSessionMode]);

  const playQueue = useCallback((songs: PlayerSong[], startIndex = 0, opts?: { karaoke?: boolean }) => {
    startQueue(songs, startIndex, !!opts?.karaoke, false);
  }, [startQueue]);

  const singQueue = useCallback((songs: PlayerSong[], startIndex = 0) => {
    if (!featuresRef.current("karaoke")) return;
    startQueue(songs, startIndex, true, false);
    setIsExpanded(true);
    setKaraokeModeRequest(true);
  }, [startQueue]);

  const playVideoQueue = useCallback((songs: PlayerSong[], startIndex = 0) => {
    if (!featuresRef.current("video")) return;
    startQueue(songs, startIndex, false, true);
    setIsExpanded(true);
    setVideoModeRequest(true);
  }, [startQueue]);

  const playQueueIndex = useCallback((index: number, opts?: { autoplay?: boolean }) => {
    if (!queueRef.current[index]) return;
    advanceToRef.current(index, isKaraokeRef.current, opts?.autoplay ?? true);
  }, []);

  const skipNext = useCallback((opts?: { autoplay?: boolean } | unknown) => {
    const flag = (opts as { autoplay?: unknown } | undefined)?.autoplay;
    const autoplay = typeof flag === "boolean" ? flag : true;
    const karaoke = isKaraokeRef.current;
    const nextIdx = findNextIndex(queueRef.current, queueIndexRef.current, repeatModeRef.current, karaoke ? hasBackingTrack : undefined);
    if (nextIdx >= 0) { advanceToRef.current(nextIdx, karaoke, autoplay); return; }
    // End of the list: keep going with more songs in the same mode.
    const from = audioRef.current;
    resolveNext(karaoke).then((idx) => {
      if (idx < 0 || audioRef.current !== from || idx === queueIndexRef.current) return;
      advanceToRef.current(idx, isKaraokeRef.current, autoplay);
    });
  }, [resolveNext]);

  const skipPrev = useCallback((opts?: { autoplay?: boolean; force?: boolean } | unknown) => {
    const o = (opts ?? {}) as { autoplay?: unknown; force?: unknown };
    const autoplay = typeof o.autoplay === "boolean" ? o.autoplay : true;
    const force = o.force === true; // Video mode: always go to the previous song
    const q = queueRef.current;
    if (q.length === 0) return;
    if (!force && audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    let prevIdx = queueIndexRef.current - 1;
    if (prevIdx < 0) {
      if (repeatModeRef.current === "all") prevIdx = q.length - 1;
      else { if (!force && audioRef.current) audioRef.current.currentTime = 0; return; }
    }
    advanceToRef.current(prevIdx, isKaraokeRef.current, autoplay);
  }, []);

  skipNextRef.current = skipNext;
  skipPrevRef.current = skipPrev;

  const togglePlay = useCallback(() => {
    if (audioRef.current) {
      if (isPlaying) { wantPlayingRef.current = false; audioRef.current.pause(); stopInterval(); clearAutoPauseTimer(); }
      else {
        if (currentSong && !runStartGate(currentSong)) { wantPlayingRef.current = false; setIsPlaying(false); return; }
        wantPlayingRef.current = true;
        setAutoplayBlocked(false);
        audioRef.current.play().catch(() => {});
        startInterval();
        resetAutoPauseTimer();
      }
    }
    setIsPlaying((p) => !p);
  }, [isPlaying, currentSong, startInterval, stopInterval, resetAutoPauseTimer, clearAutoPauseTimer]);

  const toggleKaraoke = useCallback(() => {
    const next = !isKaraokeRef.current;
    if (next && !featuresRef.current("karaoke")) return;
    isKaraokeRef.current = next;
    if (audioRef.current && currentSong) {
      // Reuse the shared playback pipeline so retries, preloading and auto-advance stay consistent.
      internalPlay(currentSong, next, audioRef.current.currentTime, isPlayingRef.current);
    } else {
      setIsKaraoke(next);
    }
  }, [currentSong, internalPlay]);

  useEffect(() => {
    if (!enabled("karaoke") && isKaraoke) toggleKaraoke();
  }, [enabled, isKaraoke, toggleKaraoke]);

  const toggleExpanded = useCallback(() => setIsExpanded((e) => !e), []);

  const seekTo = useCallback((percent: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = (percent / 100) * (audioRef.current.duration || 1);
    }
    setProgress(percent);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((m) => m === "off" ? "all" : m === "all" ? "one" : "off");
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffleOn((s) => !s);
  }, []);

  const setVolume = useCallback((v: number) => {
    setVolumeState(v);
    if (audioRef.current) audioRef.current.volume = v;
  }, []);

  const handleContinuePlaying = useCallback(() => {
    setShowStillThere(false);
    if (audioRef.current) {
      if (currentSong && !runStartGate(currentSong)) { setIsPlaying(false); return; }
      audioRef.current.play().then(() => {
        setIsPlaying(true);
        startInterval();
        resetAutoPauseTimer();
      }).catch(() => {});
    }
  }, [currentSong, startInterval, resetAutoPauseTimer]);

  const applyLyrics = useCallback((lrc?: string | null, text?: string | null) => {
    const parsed = lrc ? parseLrc(lrc) : [];
    setLrcLines(parsed);
    setStaticLyrics(text || (parsed.length ? "" : lrc || ""));
    setActiveLrcIndex(-1);
  }, []);

  const handoffPause = useCallback((): number => {
    const a = audioRef.current;
    if (!a) return 0;
    wantPlayingRef.current = false;
    a.pause();
    stopInterval();
    setIsPlaying(false);
    return a.currentTime;
  }, [stopInterval]);

  const resumeAt = useCallback((seconds: number) => {
    const a = audioRef.current;
    if (!a) return;
    if (currentSong && !runStartGate(currentSong)) { wantPlayingRef.current = false; setIsPlaying(false); return; }
    try { a.currentTime = Math.max(0, seconds); } catch {}
    wantPlayingRef.current = true;
    a.play().then(() => { setIsPlaying(true); startInterval(); resetAutoPauseTimer(); }).catch(() => {});
  }, [currentSong, startInterval, resetAutoPauseTimer]);

  return (
    <PlayerContext.Provider value={{
      currentSong, isPlaying, isKaraoke, isExpanded, progress, duration,
      currentTime, lrcLines, staticLyrics, activeLrcIndex, repeatMode, shuffleOn,
      queue, queueIndex, volume, trackEndCount, playSong, playQueue, togglePlay,
      playVideo, playVideoQueue, singQueue, playQueueIndex, requestVideoMode, videoModeRequest, clearVideoModeRequest,
      singThis, karaokeModeRequest, clearKaraokeModeRequest,
      toggleKaraoke, toggleExpanded, seekTo, skipNext, skipPrev, isBuffering, autoplayBlocked,
      cycleRepeat, toggleShuffle, setVolume, applyLyrics, handoffPause, resumeAt,
      sessionMode, setSessionMode, extendQueue,
      autoAddedIds, reorderQueue, removeFromQueue, playNextInQueue, insertIntoQueue, shuffleUpcoming, restoreUpcoming,
    }}>
      {children}
      {/* "Are you still there?" dialog */}
      {showStillThere && (
        <Dialog open={showStillThere} onOpenChange={(open) => { if (!open) setShowStillThere(false); }}>
          <DialogContent className="max-w-sm text-center">
            <div className="flex flex-col items-center gap-4 py-4">
              <h3 className="text-xl font-serif font-bold text-foreground">Are you still listening?</h3>
              <p className="text-sm text-muted-foreground">Playback was paused after 1 hour of continuous play.</p>
              <Button className="gradient-gold text-primary-foreground w-full" onClick={handleContinuePlaying}>
                Continue Playing
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </PlayerContext.Provider>
  );
};