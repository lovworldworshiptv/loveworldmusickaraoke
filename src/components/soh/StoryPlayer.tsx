import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Captions, Check, Crown, Gauge, ListVideo, Loader2, Lock, LockOpen, Maximize2, Minimize2, Pause, PictureInPicture2, Play, RotateCcw, RotateCw, Volume1, Volume2, VolumeX, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useIsEditor } from "@/hooks/useIsEditor";
import { useIsPremium } from "@/hooks/useIsPremium";
import { planFromSubscriptionRow } from "@/lib/premiumAccess";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import PlaybackProgress from "@/components/player/PlaybackProgress";
import { Slider } from "@/components/ui/slider";
import { STORY_SKIP_SECONDS, STORY_SPEEDS, bufferedPercent, clampVolume, readStoryPlayerPrefs, saveStoryPlayerPrefs, showSkipIntro, tapZone, toVtt } from "@/lib/storyPlayerControls";
import { ytId } from "@/components/player/VideoMode";
import { useVideoAutoplay } from "@/components/player/UpNextSheet";
import { SONG_COLUMNS, toPlayerSong, type SongRow } from "@/lib/homeSongs";
import lockup from "@/assets/soh-stories-lockup.webp.asset.json";
import {
  SOH_COPY, canWatchStory, formatStoryDuration, logSohEvent, playCountThreshold, readStoryProgress, saveStoryProgress,
  storyPoster, type SohStory,
} from "@/lib/sohStories";

type Kind = "film" | "trailer";
interface WatchOptions { list?: SohStory[]; fromTab?: boolean }
interface Session { story: SohStory; kind: Kind; url: string; list: SohStory[]; fromTab: boolean; startAt: number; key: number }

interface Ctx {
  /** Full film: Premium, trial, admins and editors. Everyone else gets the upgrade offer. */
  watch: (story: SohStory, opts?: WatchOptions) => void;
  /** Trailer: free for everyone. */
  watchTrailer: (story: SohStory) => void;
  /** Starts the song this story belongs to. */
  playStorySong: (story: SohStory) => void;
  /** False until the plan is known, so a Premium listener never sees a lock flash. */
  accessResolved: boolean;
  canWatch: boolean;
  activeStoryId: string | null;
  opening: string | null;
}

const StoryPlayerContext = createContext<Ctx>({
  watch: () => {}, watchTrailer: () => {}, playStorySong: () => {}, accessResolved: false, canWatch: false, activeStoryId: null, opening: null,
});
export const useStoryPlayer = () => useContext(StoryPlayerContext);

const INTRO_SEEN = "soh-story-intro-seen";
const introSeen = (id: string) => { try { return (sessionStorage.getItem(INTRO_SEEN) || "").split(",").includes(id); } catch { return false; } };
const markIntro = (id: string) => { try { sessionStorage.setItem(INTRO_SEEN, [...new Set([...(sessionStorage.getItem(INTRO_SEEN) || "").split(",").filter(Boolean), id])].join(",")); } catch { /* optional */ } };
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function StoryPlayerProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { isPlaying, togglePlay, playSong } = usePlayer();
  const { isAdmin } = useIsAdmin();
  const { isEditor } = useIsEditor();
  const { isPremium, resolved, refresh } = useIsPremium();
  const [session, setSession] = useState<Session | null>(null);
  const [locked, setLocked] = useState<SohStory | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const keyRef = useRef(0);
  const playingRef = useRef(isPlaying); playingRef.current = isPlaying;

  const canWatch = canWatchStory({ isPremium, isAdmin, isEditor });

  /** The song and the film must never sound together. */
  const pauseSong = useCallback(() => { if (playingRef.current) togglePlay(); }, [togglePlay]);

  const open = useCallback((story: SohStory, kind: Kind, url: string, opts?: WatchOptions) => {
    pauseSong();
    const saved = kind === "film" ? readStoryProgress()[story.id]?.t || 0 : 0;
    setSession({ story, kind, url, list: opts?.list || [], fromTab: !!opts?.fromTab, startAt: saved, key: ++keyRef.current });
  }, [pauseSong]);

  const watchTrailer = useCallback((story: SohStory) => {
    if (!story.trailer_url) { navigate(`/soh-stories/${story.id}`); return; }
    logSohEvent("soh_story_trailer_play", story.id, user?.id);
    open(story, "trailer", story.trailer_url);
  }, [navigate, open, user?.id]);

  const watch = useCallback(async (story: SohStory, opts?: WatchOptions) => {
    if (story.status !== "published") { watchTrailer(story); return; }
    if (!user) {
      // Come back to this same story after signing in.
      toast.message("Sign in to watch this story.");
      navigate(`/auth?next=${encodeURIComponent(`/soh-stories/${story.id}`)}`);
      return;
    }
    if (opening) return;
    setOpening(story.id);
    try {
      let allowed = canWatch;
      if (!allowed) {
        // Re-check the plan right now, so a fresh upgrade or trial unlocks without a reload.
        const { data, error } = await supabase.from("user_subscriptions")
          .select("subscription, subscription_expiry_date, trial_used_at").eq("user_id", user.id).maybeSingle();
        if (!error && planFromSubscriptionRow(data).isPremium) { allowed = true; refresh(); }
      }
      if (!allowed) {
        logSohEvent("soh_story_locked_tap", story.id, user.id);
        setLocked(story);
        return;
      }
      // The film link is read only now, for an allowed viewer who pressed play.
      const { data, error } = await supabase.from("soh_story_sources").select("video_url").eq("story_id", story.id).maybeSingle();
      if (error || !data?.video_url) { toast.error(SOH_COPY.loadError); return; }
      open(story, "film", data.video_url, opts);
    } finally { setOpening(null); }
  }, [user, opening, canWatch, refresh, open, watchTrailer, navigate]);

  const playStorySong = useCallback(async (story: SohStory) => {
    setSession(null);
    const { data } = await supabase.from("songs").select(SONG_COLUMNS).eq("id", story.song_id).maybeSingle();
    if (!data) { toast.error("This song isn't available right now."); return; }
    playSong(toPlayerSong(data as unknown as SongRow));
  }, [playSong]);

  const value = useMemo<Ctx>(() => ({
    watch, watchTrailer, playStorySong, accessResolved: !user || resolved, canWatch,
    activeStoryId: session?.story.id ?? null, opening,
  }), [watch, watchTrailer, playStorySong, user, resolved, canWatch, session, opening]);

  return (
    <StoryPlayerContext.Provider value={value}>
      {children}
      {session && (
        <StoryTheatre
          key={session.key}
          session={session}
          onClose={() => setSession(null)}
          onPlaySong={() => playStorySong(session.story)}
          onNext={(next) => { setSession(null); void watch(next, { list: session.list }); }}
        />
      )}
      <Dialog open={!!locked} onOpenChange={(o) => { if (!o) setLocked(null); }}>
        <DialogContent className="max-w-sm text-center">
          <div className="flex flex-col items-center gap-4 py-4">
            <div className="w-16 h-16 rounded-full bg-gold/20 flex items-center justify-center"><Crown className="w-8 h-8 text-gold" aria-hidden /></div>
            <DialogTitle className="text-xl font-serif font-bold text-foreground">{locked?.title}</DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">{SOH_COPY.upgrade}</DialogDescription>
            <Button className="gradient-gold text-primary-foreground w-full" onClick={() => { setLocked(null); navigate("/subscription"); }}>View Plans</Button>
            {locked?.trailer_url && (
              <Button variant="outline" className="w-full" onClick={() => { const s = locked; setLocked(null); watchTrailer(s); }}>{SOH_COPY.watchTrailer}</Button>
            )}
            <Button variant="ghost" className="w-full" onClick={() => setLocked(null)}>Maybe Later</Button>
          </div>
        </DialogContent>
      </Dialog>
    </StoryPlayerContext.Provider>
  );
}

interface TheatreProps { session: Session; onClose: () => void; onPlaySong: () => void; onNext: (story: SohStory) => void }

const toolBtn = "w-10 h-10 sm:w-11 sm:h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold";

/** Full-screen watching view: true 16:9 frame on near-black, never cropped. */
function StoryTheatre({ session, onClose, onPlaySong, onNext }: TheatreProps) {
  const { story, kind, url, startAt, list, fromTab } = session;
  const youtube = ytId(url);
  const poster = storyPoster(story);
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [intro, setIntro] = useState(() => kind === "film" && startAt < 1 && !introSeen(story.id));
  const [playing, setPlaying] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(story.duration_seconds || 0);
  const [controls, setControls] = useState(true);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [noteVisible, setNoteVisible] = useState(!!story.content_note);
  const [fullscreen, setFullscreen] = useState(false);
  const [autoplay, setAutoplay] = useVideoAutoplay();
  const [prefs, setPrefs] = useState(readStoryPlayerPrefs);
  const [menu, setMenu] = useState<null | "speed" | "stories">(null);
  const [locked, setLocked] = useState(false);
  const [unlockHint, setUnlockHint] = useState(false);
  const [buffered, setBuffered] = useState(0);
  const [scrub, setScrub] = useState<number | null>(null);
  const [flash, setFlash] = useState<{ dir: -1 | 1; key: number } | null>(null);
  const [captionSrc, setCaptionSrc] = useState<string | null>(null);
  const [inPip, setInPip] = useState(false);
  const counted = useRef(false);
  const watched = useRef(0);
  const lastTick = useRef<number | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const menuRef = useRef(menu);
  menuRef.current = menu;
  const lastTap = useRef(0);
  const touchVisible = useRef(true);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const coarse = useMemo(() => typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches, []);
  const pipOk = !youtube && typeof document !== "undefined" && !!(document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled;

  const next = useMemo(() => {
    if (fromTab || kind !== "film") return null;
    const playable = list.filter((s) => s.status === "published");
    const i = playable.findIndex((s) => s.id === story.id);
    return i >= 0 && playable.length > 1 ? playable[(i + 1) % playable.length] : null;
  }, [fromTab, kind, list, story.id]);
  /** Other stories the viewer can jump to without leaving the player. */
  const others = useMemo(() => (fromTab ? [] : list.filter((s) => s.status === "published" && s.id !== story.id)), [fromTab, list, story.id]);
  const [countdown, setCountdown] = useState<number | null>(null);

  // Opening: gold line sweeps to reveal the emblem while the film buffers behind it.
  useEffect(() => {
    if (!intro) return;
    markIntro(story.id);
    const t = setTimeout(() => setIntro(false), reducedMotion() ? 300 : 2200);
    return () => clearTimeout(t);
  }, [intro, story.id]);

  const tryPlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
  }, []);

  useEffect(() => { if (!intro && !youtube && !ended && !failed) tryPlay(); }, [intro, youtube, tryPlay, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  const showControls = useCallback(() => {
    setControls(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => { if (videoRef.current && !videoRef.current.paused && !menuRef.current) setControls(false); }, 3000);
  }, []);
  useEffect(() => { showControls(); return () => clearTimeout(hideTimer.current); }, [showControls]);
  useEffect(() => { if (!story.content_note) return; const t = setTimeout(() => setNoteVisible(false), 5000 + (intro ? 2200 : 0)); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Volume, mute and speed follow the viewer's last choice and are remembered for next time.
  useEffect(() => {
    const v = videoRef.current;
    if (v) { v.volume = prefs.volume; v.muted = prefs.muted; v.playbackRate = prefs.speed; }
    saveStoryPlayerPrefs(prefs);
  }, [prefs, attempt]);

  // Captions: read once and handed to the player from this page, so they show wherever the file is stored.
  useEffect(() => {
    if (!story.captions_url || youtube) return;
    let alive = true, made: string | null = null;
    fetch(story.captions_url).then((r) => (r.ok ? r.text() : Promise.reject(new Error("captions")))).then((text) => {
      if (!alive) return;
      made = URL.createObjectURL(new Blob([toVtt(text)], { type: "text/vtt" }));
      setCaptionSrc(made);
    }).catch(() => { /* the story still plays without captions */ });
    return () => { alive = false; if (made) URL.revokeObjectURL(made); };
  }, [story.captions_url, youtube]);
  const applyCaptions = useCallback(() => {
    const t = videoRef.current?.textTracks?.[0];
    if (t) t.mode = prefs.captions ? "showing" : "hidden";
  }, [prefs.captions]);
  useEffect(() => { applyCaptions(); }, [applyCaptions, captionSrc, attempt]);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const enter = () => setInPip(true), leave = () => setInPip(false);
    v.addEventListener("enterpictureinpicture", enter);
    v.addEventListener("leavepictureinpicture", leave);
    return () => { v.removeEventListener("enterpictureinpicture", enter); v.removeEventListener("leavepictureinpicture", leave); };
  }, [attempt]);
  useEffect(() => { if (!flash) return; const t = setTimeout(() => setFlash(null), 600); return () => clearTimeout(t); }, [flash]);
  useEffect(() => { if (scrub == null) return; const t = setTimeout(() => setScrub(null), 900); return () => clearTimeout(t); }, [scrub]);
  useEffect(() => { if (!unlockHint) return; const t = setTimeout(() => setUnlockHint(false), 3000); return () => clearTimeout(t); }, [unlockHint]);

  const persist = useCallback(() => {
    const v = videoRef.current;
    if (kind === "film" && v && v.duration) saveStoryProgress(story.id, v.currentTime, v.duration);
  }, [kind, story.id]);

  useEffect(() => {
    const onHide = () => { if (document.visibilityState === "hidden") persist(); };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", persist);
    return () => { persist(); document.removeEventListener("visibilitychange", onHide); window.removeEventListener("pagehide", persist); };
  }, [persist]);

  // Lock screen / headphones show the story, not the paused song.
  useEffect(() => {
    if (!("mediaSession" in navigator) || youtube) return;
    const ms = navigator.mediaSession;
    ms.metadata = new MediaMetadata({ title: story.title, artist: SOH_COPY.feature, album: story.song?.title || "", artwork: poster ? [{ src: poster }] : [] });
    ms.setActionHandler("play", () => { void videoRef.current?.play(); });
    ms.setActionHandler("pause", () => videoRef.current?.pause());
    ms.setActionHandler("previoustrack", null);
    ms.setActionHandler("nexttrack", null);
  }, [story, poster, youtube]);

  // End card countdown to the next story (only from the stories page or rail, and only with Autoplay on).
  useEffect(() => {
    if (!ended || !next || !autoplay) { setCountdown(null); return; }
    setCountdown(8);
  }, [ended, next, autoplay]);
  useEffect(() => {
    if (countdown == null) return;
    if (countdown <= 0) { if (next) onNext(next); return; }
    const t = setTimeout(() => setCountdown((c) => (c == null ? null : c - 1)), 1000);
    return () => clearTimeout(t);
  }, [countdown]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) tryPlay(); else v.pause();
    showControls();
  };
  const skip = (by: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + by));
    setTime(v.currentTime);
    setFlash({ dir: by < 0 ? -1 : 1, key: Date.now() });
    showControls();
  };
  const replay = () => { const v = videoRef.current; setEnded(false); setCountdown(null); if (v) { v.currentTime = 0; tryPlay(); } };
  const retry = () => { setFailed(false); setBuffering(true); setAttempt((a) => a + 1); videoRef.current?.load(); };
  const setVolume = (volume: number) => { const v = clampVolume(volume); setPrefs((p) => ({ ...p, volume: v, muted: v === 0 })); showControls(); };
  const toggleMute = () => { setPrefs((p) => ({ ...p, muted: !p.muted, volume: p.muted && p.volume === 0 ? 0.5 : p.volume })); showControls(); };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) { await document.exitFullscreen(); return; }
      const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      if (rootRef.current?.requestFullscreen) {
        await rootRef.current.requestFullscreen();
        await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> })?.lock?.("landscape").catch(() => {});
      } else v?.webkitEnterFullscreen?.();
    } catch { /* full screen is optional */ }
  };
  const togglePip = async () => {
    try {
      const doc = document as Document & { pictureInPictureElement?: Element | null; exitPictureInPicture?: () => Promise<void> };
      if (doc.pictureInPictureElement) await doc.exitPictureInPicture?.();
      else await (videoRef.current as (HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }) | null)?.requestPictureInPicture?.();
    } catch { toast.message("Picture-in-picture isn't available on this device."); }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.getAttribute("role") === "slider")) return;
      if (e.key === "Escape") { if (menuRef.current) setMenu(null); else if (!document.fullscreenElement) onClose(); return; }
      if (locked || youtube || ended || failed || e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (key === " " || key === "k") { if (key === " " && target?.tagName === "BUTTON") return; e.preventDefault(); toggle(); }
      else if (key === "ArrowLeft") { e.preventDefault(); skip(-STORY_SKIP_SECONDS); }
      else if (key === "ArrowRight") { e.preventDefault(); skip(STORY_SKIP_SECONDS); }
      else if (key === "ArrowUp") { e.preventDefault(); setVolume(prefs.volume + 0.1); }
      else if (key === "ArrowDown") { e.preventDefault(); setVolume(prefs.volume - 0.1); }
      else if (key === "m") toggleMute();
      else if (key === "f") void toggleFullscreen();
      else if (key === "c" && captionSrc) setPrefs((p) => ({ ...p, captions: !p.captions }));
    };
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFs); document.body.style.overflow = prevOverflow; };
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /** Phones: tap shows or hides the controls, double-tap a side skips 10 seconds. Mouse: click plays or pauses, double-click a side skips, the middle goes full screen. */
  const onFrameClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (menu) { setMenu(null); return; }
    const rect = e.currentTarget.getBoundingClientRect();
    const zone = tapZone(e.clientX - rect.left, rect.width);
    const now = Date.now();
    const double = now - lastTap.current < 300;
    lastTap.current = double ? 0 : now;
    if (double) {
      if (!coarse) toggle(); // undo the first click's play/pause
      if (zone === "left") skip(-STORY_SKIP_SECONDS);
      else if (zone === "right") skip(STORY_SKIP_SECONDS);
      else void toggleFullscreen();
      return;
    }
    if (!coarse) toggle();
    else if (touchVisible.current && playing) { clearTimeout(hideTimer.current); setControls(false); }
    else showControls();
  };

  const onTime = () => {
    const v = videoRef.current;
    if (!v) return;
    setTime(v.currentTime);
    setBuffered(bufferedPercent(v.buffered, v.currentTime, v.duration || duration));
    const now = v.currentTime;
    if (lastTick.current != null && now > lastTick.current && now - lastTick.current < 2 * Math.max(1, v.playbackRate)) watched.current += now - lastTick.current;
    lastTick.current = now;
    if (kind === "film" && !counted.current && watched.current >= playCountThreshold(v.duration || duration)) {
      counted.current = true;
      void supabase.rpc("record_soh_story_play", { p_story_id: story.id });
    }
    if (kind === "film" && Math.floor(now) % 5 === 0) persist();
  };

  const label = kind === "trailer" ? "Trailer" : SOH_COPY.badge;
  const ui = controls && !locked;
  const live = !youtube && !ended && !failed;
  const VolumeIcon = prefs.muted || prefs.volume === 0 ? VolumeX : prefs.volume < 0.5 ? Volume1 : Volume2;

  return (
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label={`${story.title}, ${kind === "trailer" ? "trailer" : SOH_COPY.featureSpoken}`}
      className="fixed inset-0 z-[130] bg-[#01040c] flex flex-col items-center justify-center overflow-hidden select-none"
      onMouseMove={locked ? undefined : showControls} onTouchStart={locked ? undefined : () => { touchVisible.current = controls; showControls(); }} onFocusCapture={locked ? undefined : showControls}>
      {poster && <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-20" />}

      <div className="relative w-full max-w-[min(100vw,calc(100dvh*16/9))] aspect-video bg-black shadow-[0_0_120px_rgba(0,0,0,0.9)]" data-testid="story-frame" onClick={youtube ? undefined : onFrameClick}>
        {youtube ? (
          <iframe title={story.title} className="absolute inset-0 w-full h-full" allow="autoplay; encrypted-media; fullscreen" allowFullScreen
            src={`https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&rel=0&modestbranding=1&playsinline=1`} />
        ) : (
          <video ref={videoRef} key={attempt} src={url} poster={poster || undefined} playsInline preload="auto"
            className="absolute inset-0 w-full h-full object-contain"
            onLoadedMetadata={(e) => { const v = e.currentTarget; setDuration(v.duration || 0); v.playbackRate = prefs.speed; if (startAt > 0 && startAt < v.duration - 3) v.currentTime = startAt; }}
            onPlay={() => { setPlaying(true); setEnded(false); showControls(); }}
            onPause={() => { setPlaying(false); setControls(true); persist(); }}
            onWaiting={() => setBuffering(true)} onPlaying={() => setBuffering(false)} onCanPlay={() => setBuffering(false)}
            onTimeUpdate={onTime} onProgress={(e) => { const v = e.currentTarget; setBuffered(bufferedPercent(v.buffered, v.currentTime, v.duration || duration)); }}
            onEnded={() => { setEnded(true); setControls(false); setMenu(null); setLocked(false); if (kind === "film") saveStoryProgress(story.id, 0, 0); if (document.fullscreenElement) void document.exitFullscreen(); }}
            onError={() => { setFailed(true); setBuffering(false); }}>
            {captionSrc && <track kind="subtitles" srcLang={story.language_code || "en"} label="Captions" src={captionSrc} default={prefs.captions} onLoad={applyCaptions} />}
          </video>
        )}

        {!youtube && buffering && !intro && !failed && !ended && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none"><Loader2 className="w-10 h-10 text-gold animate-spin" aria-label="Loading" /></div>
        )}
        {!youtube && needsTap && !intro && !failed && !ended && (
          <button onClick={(e) => { e.stopPropagation(); tryPlay(); }} aria-label="Play"
            className="absolute inset-0 m-auto w-20 h-20 rounded-full gradient-gold text-primary-foreground flex items-center justify-center shadow-[0_0_40px_hsl(43_70%_53%/0.5)]">
            <Play className="w-8 h-8 ml-1" fill="currentColor" />
          </button>
        )}

        {/* Skip feedback: which side, and by how much */}
        {flash && (
          <div key={flash.key} aria-hidden className={`absolute inset-y-0 ${flash.dir < 0 ? "left-0 rounded-r-[50%]" : "right-0 rounded-l-[50%]"} w-1/3 bg-white/10 flex flex-col items-center justify-center gap-1 text-white pointer-events-none motion-safe:animate-in motion-safe:fade-in`}>
            {flash.dir < 0 ? <RotateCcw className="w-7 h-7" /> : <RotateCw className="w-7 h-7" />}
            <span className="text-xs font-semibold">{flash.dir < 0 ? "−" : "+"}{STORY_SKIP_SECONDS} seconds</span>
          </div>
        )}
        <span className="sr-only" aria-live="polite">{flash ? `${flash.dir < 0 ? "Back" : "Forward"} ${STORY_SKIP_SECONDS} seconds` : ""}</span>

        {/* Centre controls */}
        {live && !needsTap && !intro && (
          <div className={`absolute inset-0 flex items-center justify-center gap-6 sm:gap-12 pointer-events-none transition-opacity duration-300 ${ui ? "opacity-100" : "opacity-0"}`}>
            <button onClick={(e) => { e.stopPropagation(); skip(-STORY_SKIP_SECONDS); }} aria-label="Back 10 seconds" tabIndex={ui ? 0 : -1}
              className={`w-12 h-12 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${ui ? "pointer-events-auto" : ""}`}><RotateCcw className="w-5 h-5" /></button>
            <button onClick={(e) => { e.stopPropagation(); toggle(); }} aria-label={playing ? "Pause" : "Play"} tabIndex={ui ? 0 : -1}
              className={`w-16 h-16 rounded-full gradient-gold text-primary-foreground flex items-center justify-center shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${buffering ? "opacity-0" : ""} ${ui ? "pointer-events-auto" : ""}`}>
              {playing ? <Pause className="w-7 h-7" fill="currentColor" /> : <Play className="w-7 h-7 ml-0.5" fill="currentColor" />}
            </button>
            <button onClick={(e) => { e.stopPropagation(); skip(STORY_SKIP_SECONDS); }} aria-label="Forward 10 seconds" tabIndex={ui ? 0 : -1}
              className={`w-12 h-12 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${ui ? "pointer-events-auto" : ""}`}><RotateCw className="w-5 h-5" /></button>
          </div>
        )}
      </div>

      {/* Top bar */}
      <div className={`absolute top-0 inset-x-0 z-20 flex items-start gap-3 p-3 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] bg-gradient-to-b from-black/80 to-transparent pointer-events-none transition-opacity duration-300 ${ui || ended || failed ? "opacity-100" : "opacity-0"}`}>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] tracking-[0.22em] uppercase text-gold/90">{label}</p>
          <p className="font-cinzel text-base sm:text-xl font-bold text-[#E4D5B3] truncate">{story.title}</p>
          {story.song && <p className="text-xs text-white/70 truncate">From the song {story.song.title}</p>}
        </div>
        <button onClick={onClose} aria-label="Close story" tabIndex={ui || ended || failed ? 0 : -1} className={`${ui || ended || failed ? "pointer-events-auto" : ""} w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold`}><X className="w-5 h-5" /></button>
      </div>

      {story.content_note && noteVisible && !intro && !ended && !failed && (
        <p className="absolute left-3 sm:left-5 top-[calc(env(safe-area-inset-top)+5.25rem)] rounded-md bg-black/70 px-2.5 py-1 text-[11px] text-white/90 border border-white/15">{story.content_note}</p>
      )}

      {/* Skip intro */}
      {live && !intro && !locked && showSkipIntro(kind, time, story.intro_end_seconds) && (
        <button onClick={() => { const v = videoRef.current; if (v && story.intro_end_seconds) { v.currentTime = story.intro_end_seconds; setTime(v.currentTime); showControls(); } }}
          className="absolute z-20 right-4 sm:right-8 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+6.5rem)] min-h-[44px] rounded-md border border-white/40 bg-black/70 px-4 text-sm font-semibold text-white hover:bg-white hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
          Skip intro
        </button>
      )}

      {/* Bottom controls */}
      {live && (
        <div data-testid="story-controls" className={`absolute z-20 bottom-0 inset-x-0 px-3 sm:px-8 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-10 bg-gradient-to-t from-black/85 to-transparent transition-opacity duration-300 ${ui ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
          <div className="relative px-1">
            {/* What's already loaded sits behind the played part */}
            <div aria-hidden data-testid="story-buffered" className="absolute left-1 top-1/2 -translate-y-1/2 h-[1.8px] rounded-full bg-white/40 max-w-[calc(100%-0.5rem)]" style={{ width: `calc(${buffered}% - 0.5rem)` }} />
            {scrub != null && (
              <span className="absolute -top-8 -translate-x-1/2 rounded bg-black/85 border border-white/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-white pointer-events-none" style={{ left: `${Math.max(6, Math.min(94, scrub))}%` }}>
                {formatStoryDuration((scrub / 100) * duration) || "0:00"}
              </span>
            )}
            <PlaybackProgress value={duration ? (time / duration) * 100 : 0} ariaLabel="Story position" className="relative"
              onValueChange={(p) => { const v = videoRef.current; if (v && v.duration) { v.currentTime = (p / 100) * v.duration; setTime(v.currentTime); setScrub(p); showControls(); } }} />
          </div>
          <div className="mt-1.5 flex items-center gap-0.5 sm:gap-1 text-white">
            <span className="text-xs tabular-nums whitespace-nowrap pl-1 pr-1 sm:pr-3">{formatStoryDuration(time) || "0:00"} <span className="text-white/55">/ {formatStoryDuration(duration) || "0:00"}</span></span>
            {/* Volume: desktop only, phones use their own volume keys */}
            <div className="hidden md:flex items-center gap-1 group/vol">
              <button onClick={toggleMute} aria-label={prefs.muted || prefs.volume === 0 ? "Unmute" : "Mute"} className={toolBtn}><VolumeIcon className="w-5 h-5" /></button>
              <Slider value={[prefs.muted ? 0 : prefs.volume * 100]} max={100} step={5} aria-label="Volume" onValueChange={([v]) => setVolume(v / 100)}
                className="w-24 [&_.slider-track]:h-[3px] [&_.slider-track]:bg-white/25 [&_.slider-range]:bg-white [&_.slider-thumb]:h-3 [&_.slider-thumb]:w-3 [&_.slider-thumb]:border-0 [&_.slider-thumb]:bg-white" />
            </div>
            <div className="flex-1" />
            <div className="relative">
              <button onClick={() => setMenu(menu === "speed" ? null : "speed")} aria-label={`Playback speed, ${prefs.speed}×`} aria-haspopup="menu" aria-expanded={menu === "speed"}
                className="h-10 sm:h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white px-2 gap-1 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"><Gauge className="w-5 h-5" /><span className="tabular-nums">{prefs.speed}×</span></button>
              {menu === "speed" && (
                <div role="menu" aria-label="Playback speed" className="absolute bottom-full right-0 mb-2 w-36 rounded-xl border border-white/15 bg-[#0b1220]/95 backdrop-blur p-1 shadow-2xl">
                  {STORY_SPEEDS.map((s) => (
                    <button key={s} role="menuitemradio" aria-checked={prefs.speed === s} onClick={() => { setPrefs((p) => ({ ...p, speed: s })); setMenu(null); showControls(); }}
                      className={`w-full min-h-[40px] flex items-center justify-between rounded-lg px-3 text-sm hover:bg-white/10 ${prefs.speed === s ? "text-gold font-semibold" : "text-white"}`}>
                      <span>{s === 1 ? "Normal" : `${s}×`}</span>{prefs.speed === s && <Check className="w-4 h-4" aria-hidden />}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {captionSrc && (
              <button onClick={() => { setPrefs((p) => ({ ...p, captions: !p.captions })); showControls(); }} aria-label="Captions" aria-pressed={prefs.captions}
                className={`${toolBtn} ${prefs.captions ? "text-gold" : ""}`}><Captions className="w-5 h-5" /></button>
            )}
            {others.length > 0 && (
              <button onClick={() => setMenu(menu === "stories" ? null : "stories")} aria-label="More stories" aria-haspopup="dialog" aria-expanded={menu === "stories"} className={toolBtn}><ListVideo className="w-5 h-5" /></button>
            )}
            {coarse && <button onClick={() => { setLocked(true); setMenu(null); setUnlockHint(true); }} aria-label="Lock screen" className={toolBtn}><Lock className="w-5 h-5" /></button>}
            {pipOk && <button onClick={togglePip} aria-label={inPip ? "Leave picture-in-picture" : "Picture-in-picture"} aria-pressed={inPip} className={`${toolBtn} hidden sm:flex`}><PictureInPicture2 className="w-5 h-5" /></button>}
            <button onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} className={toolBtn}>
              {fullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
          </div>
        </div>
      )}

      {/* More stories: jump to another one without leaving the player */}
      {live && menu === "stories" && !locked && (
        <div role="dialog" aria-label="More stories" className="absolute z-30 right-2 sm:right-6 bottom-[calc(max(0.75rem,env(safe-area-inset-bottom))+5rem)] w-[min(22rem,calc(100vw-1rem))] max-h-[60dvh] flex flex-col rounded-2xl border border-white/15 bg-[#0b1220]/95 backdrop-blur shadow-2xl">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10">
            <p className="text-sm font-semibold text-white">More stories</p>
            <button role="switch" aria-checked={autoplay} onClick={() => setAutoplay(!autoplay)} className="flex items-center gap-2 text-xs text-white/80 min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded">
              Autoplay
              <span aria-hidden className={`relative w-9 h-5 rounded-full transition-colors ${autoplay ? "bg-gold" : "bg-white/25"}`}><span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-all ${autoplay ? "left-[18px]" : "left-0.5"}`} /></span>
            </button>
          </div>
          <ul className="overflow-y-auto p-2 space-y-1">
            {others.map((s) => (
              <li key={s.id}>
                <button onClick={() => { persist(); onNext(s); }} className="w-full flex items-center gap-3 rounded-xl p-2 text-left hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
                  <span className="relative w-24 aspect-video shrink-0 rounded-lg overflow-hidden bg-white/10">{storyPoster(s) && <img src={storyPoster(s)!} alt="" className="w-full h-full object-cover" loading="lazy" />}</span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-white truncate">{s.title}</span>
                    <span className="block text-xs text-white/60 truncate">{[formatStoryDuration(s.duration_seconds || 0), s.song?.title].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Screen lock: taps do nothing until the viewer unlocks */}
      {locked && live && (
        <div className="absolute inset-0 z-40 flex items-end justify-center pb-[max(2rem,env(safe-area-inset-bottom))]" onClick={() => setUnlockHint(true)} onTouchStart={(e) => e.stopPropagation()}>
          <button onClick={(e) => { e.stopPropagation(); setLocked(false); setUnlockHint(false); showControls(); }} aria-label="Unlock screen"
            className={`min-h-[48px] flex items-center gap-2 rounded-full bg-white text-black px-5 text-sm font-semibold shadow-xl transition-opacity duration-300 ${unlockHint ? "opacity-100" : "opacity-0"}`}>
            <LockOpen className="w-4 h-4" aria-hidden /> Screen locked · Tap to unlock
          </button>
        </div>
      )}

      {/* Opening */}
      {intro && (
        <button onClick={() => setIntro(false)} aria-label="Skip opening" className="absolute inset-0 z-10 bg-black flex flex-col items-center justify-center gap-5 soh-intro">
          <span aria-hidden className="soh-intro-line block h-px w-[min(70vw,520px)] bg-gradient-to-r from-transparent via-[#E4D5B3] to-transparent" />
          <img src={lockup.url} alt={SOH_COPY.brand} className="soh-intro-logo w-[min(46vw,260px)] min-w-[120px]" />
          {story.song && <span className="soh-intro-logo text-xs sm:text-sm tracking-[0.2em] uppercase text-[#E4D5B3]/80">From the song {story.song.title}</span>}
        </button>
      )}

      {/* End card */}
      {ended && (
        <div className="absolute inset-0 z-10 flex items-center justify-center p-6 text-center">
          {poster && <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover opacity-25" />}
          <div className="absolute inset-0 bg-black/70" />
          <div className="relative max-w-md flex flex-col items-center gap-3">
            <p className="text-[10px] tracking-[0.22em] uppercase text-gold/90">{kind === "trailer" ? (story.status === "published" ? "Trailer" : SOH_COPY.comingSoon) : SOH_COPY.badge}</p>
            <h2 className="font-cinzel text-2xl sm:text-4xl font-bold text-[#E4D5B3]">{story.title}</h2>
            {story.scripture_reference && <p className="text-sm text-white/80">{story.scripture_reference}</p>}
            <Button className="gradient-gold text-primary-foreground w-full max-w-xs mt-2" onClick={onPlaySong}>{SOH_COPY.playSong}</Button>
            <Button variant="outline" className="w-full max-w-xs border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={replay}>Watch again</Button>
            {next && countdown != null && (
              <div className="mt-2 text-sm text-white/80 flex flex-col items-center gap-2">
                <p>Next: <span className="text-[#E4D5B3] font-semibold">{next.title}</span> in {countdown}s</p>
                <button onClick={() => setCountdown(null)} className="underline underline-offset-4 text-white/70 hover:text-white">Cancel</button>
              </div>
            )}
            {next && countdown == null && <Button variant="ghost" className="text-white/80 hover:text-white hover:bg-white/10" onClick={() => onNext(next)}>Next story: {next.title}</Button>}
          </div>
        </div>
      )}

      {/* Couldn't play */}
      {failed && (
        <div className="absolute inset-0 z-10 bg-black/85 flex items-center justify-center p-6 text-center">
          <div className="max-w-sm flex flex-col items-center gap-3">
            <p className="text-sm text-white">{offline ? SOH_COPY.offline : SOH_COPY.loadError}</p>
            <Button className="gradient-gold text-primary-foreground w-full" onClick={retry}>Retry</Button>
            <Button variant="ghost" className="w-full text-white hover:text-white hover:bg-white/10" onClick={onClose}>Back to song</Button>
          </div>
        </div>
      )}
    </div>
  );
}
