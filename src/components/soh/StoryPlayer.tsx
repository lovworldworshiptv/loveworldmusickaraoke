import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Crown, Loader2, Maximize2, Minimize2, Pause, Play, RotateCcw, RotateCw, X } from "lucide-react";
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
  const [autoplay] = useVideoAutoplay();
  const counted = useRef(false);
  const watched = useRef(0);
  const lastTick = useRef<number | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;

  const next = useMemo(() => {
    if (fromTab || kind !== "film") return null;
    const playable = list.filter((s) => s.status === "published");
    const i = playable.findIndex((s) => s.id === story.id);
    return i >= 0 && playable.length > 1 ? playable[(i + 1) % playable.length] : null;
  }, [fromTab, kind, list, story.id]);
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
    hideTimer.current = setTimeout(() => { if (videoRef.current && !videoRef.current.paused) setControls(false); }, 3000);
  }, []);
  useEffect(() => { showControls(); return () => clearTimeout(hideTimer.current); }, [showControls]);
  useEffect(() => { if (!story.content_note) return; const t = setTimeout(() => setNoteVisible(false), 5000 + (intro ? 2200 : 0)); return () => clearTimeout(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.fullscreenElement) onClose();
      if (e.key === " " && (e.target as HTMLElement)?.tagName !== "BUTTON") { e.preventDefault(); toggle(); }
    };
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.removeEventListener("fullscreenchange", onFs); document.body.style.overflow = prevOverflow; };
  }); // eslint-disable-line react-hooks/exhaustive-deps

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
  const skip = (by: number) => { const v = videoRef.current; if (v) { v.currentTime = Math.max(0, Math.min(v.duration || 0, v.currentTime + by)); showControls(); } };
  const replay = () => { const v = videoRef.current; setEnded(false); setCountdown(null); if (v) { v.currentTime = 0; tryPlay(); } };
  const retry = () => { setFailed(false); setBuffering(true); setAttempt((a) => a + 1); videoRef.current?.load(); };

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

  const onTime = () => {
    const v = videoRef.current;
    if (!v) return;
    setTime(v.currentTime);
    const now = v.currentTime;
    if (lastTick.current != null && now > lastTick.current && now - lastTick.current < 2) watched.current += now - lastTick.current;
    lastTick.current = now;
    if (kind === "film" && !counted.current && watched.current >= playCountThreshold(v.duration || duration)) {
      counted.current = true;
      void supabase.rpc("record_soh_story_play", { p_story_id: story.id });
    }
    if (kind === "film" && Math.floor(now) % 5 === 0) persist();
  };

  const label = kind === "trailer" ? "Trailer" : SOH_COPY.badge;

  return (
    <div ref={rootRef} role="dialog" aria-modal="true" aria-label={`${story.title}, ${kind === "trailer" ? "trailer" : SOH_COPY.featureSpoken}`}
      className="fixed inset-0 z-[130] bg-[#01040c] flex flex-col items-center justify-center overflow-hidden select-none"
      onMouseMove={showControls} onTouchStart={showControls} onFocusCapture={showControls}>
      {poster && <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-3xl scale-125 opacity-20" />}

      <div className="relative w-full max-w-[min(100vw,calc(100dvh*16/9))] aspect-video bg-black shadow-[0_0_120px_rgba(0,0,0,0.9)]" onClick={youtube ? undefined : toggle}>
        {youtube ? (
          <iframe title={story.title} className="absolute inset-0 w-full h-full" allow="autoplay; encrypted-media; fullscreen" allowFullScreen
            src={`https://www.youtube-nocookie.com/embed/${youtube}?autoplay=1&rel=0&modestbranding=1&playsinline=1`} />
        ) : (
          <video ref={videoRef} key={attempt} src={url} poster={poster || undefined} playsInline preload="auto"
            className="absolute inset-0 w-full h-full object-contain"
            onLoadedMetadata={(e) => { const v = e.currentTarget; setDuration(v.duration || 0); if (startAt > 0 && startAt < v.duration - 3) v.currentTime = startAt; }}
            onPlay={() => { setPlaying(true); setEnded(false); showControls(); }}
            onPause={() => { setPlaying(false); setControls(true); persist(); }}
            onWaiting={() => setBuffering(true)} onPlaying={() => setBuffering(false)} onCanPlay={() => setBuffering(false)}
            onTimeUpdate={onTime}
            onEnded={() => { setEnded(true); setControls(false); if (kind === "film") saveStoryProgress(story.id, 0, 0); if (document.fullscreenElement) void document.exitFullscreen(); }}
            onError={() => { setFailed(true); setBuffering(false); }} />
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
      </div>

      {/* Top bar */}
      <div className={`absolute top-0 inset-x-0 z-20 flex items-start gap-3 p-3 sm:p-5 pt-[max(0.75rem,env(safe-area-inset-top))] bg-gradient-to-b from-black/80 to-transparent transition-opacity duration-300 ${controls || ended || failed ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] tracking-[0.22em] uppercase text-gold/90">{label}</p>
          <p className="font-cinzel text-base sm:text-xl font-bold text-[#E4D5B3] truncate">{story.title}</p>
          {story.song && <p className="text-xs text-white/70 truncate">From the song {story.song.title}</p>}
        </div>
        <button onClick={onClose} aria-label="Close story" className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"><X className="w-5 h-5" /></button>
      </div>

      {story.content_note && noteVisible && !intro && !ended && !failed && (
        <p className="absolute left-3 sm:left-5 top-[calc(env(safe-area-inset-top)+5.25rem)] rounded-md bg-black/70 px-2.5 py-1 text-[11px] text-white/90 border border-white/15">{story.content_note}</p>
      )}

      {/* Bottom controls */}
      {!youtube && !ended && !failed && (
        <div className={`absolute bottom-0 inset-x-0 px-4 sm:px-8 pb-[max(1rem,env(safe-area-inset-bottom))] pt-10 bg-gradient-to-t from-black/85 to-transparent transition-opacity duration-300 ${controls ? "opacity-100" : "opacity-0 pointer-events-none"}`}>
          <PlaybackProgress value={duration ? (time / duration) * 100 : 0} ariaLabel="Story position"
            onValueChange={(p) => { const v = videoRef.current; if (v && v.duration) { v.currentTime = (p / 100) * v.duration; setTime(v.currentTime); showControls(); } }} />
          <div className="mt-2 flex items-center gap-2 text-white">
            <span className="text-xs tabular-nums w-12">{formatStoryDuration(time) || "0:00"}</span>
            <div className="flex-1 flex items-center justify-center gap-4">
              <button onClick={() => skip(-10)} aria-label="Back 10 seconds" className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center"><RotateCcw className="w-5 h-5" /></button>
              <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="w-14 h-14 rounded-full gradient-gold text-primary-foreground flex items-center justify-center shadow-lg">
                {playing ? <Pause className="w-6 h-6" fill="currentColor" /> : <Play className="w-6 h-6 ml-0.5" fill="currentColor" />}
              </button>
              <button onClick={() => skip(10)} aria-label="Forward 10 seconds" className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center"><RotateCw className="w-5 h-5" /></button>
            </div>
            <span className="text-xs tabular-nums w-12 text-right">{formatStoryDuration(duration)}</span>
            <button onClick={toggleFullscreen} aria-label={fullscreen ? "Exit full screen" : "Full screen"} className="w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center">
              {fullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
          </div>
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
