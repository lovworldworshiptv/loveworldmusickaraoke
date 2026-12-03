import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Crown, Music2, Sparkles, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer, type PlayerSong } from "@/contexts/PlayerContext";
import { useIsPremium } from "@/hooks/useIsPremium";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useIsEditor } from "@/hooks/useIsEditor";
import { useFreeSongIds, isFreeSong } from "@/lib/freeSongs";
import { BREAK_SECONDS, countFinishedSong, isBreakExempt, isVideoUrl, setBreakGate } from "@/lib/playbackBreak";
import { DAILY_LIMIT_BLOCKED_EVENT, DAILY_PREMIUM_LIMIT, isDailyLimitReached, recordDailyPremiumPlay, refreshDailyPremiumLimit, setStartGate } from "@/lib/dailyPlaybackLimit";
import { DEFAULT_FREE_TRACK_END_BEHAVIOR, SETTING_KEYS, useSetting, type FreeTrackEndBehavior } from "@/lib/siteSettings";
import logo from "@/assets/logo.png";

// Survives page changes (each page mounts its own layout).
const finishedCount = { n: 0 };

interface BreakCard { id: string; title: string; subtitle: string | null; description: string | null; image_url: string | null; cta_text: string | null; link_url: string | null }

/** Full-screen 10-second break for free listeners; admin cards come from Premium Ads ("Playback Break"). */
const PlaybackBreak = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { currentSong, isPlaying } = usePlayer();
  const { isPremium, isTrial, resolved } = useIsPremium();
  const { isAdmin, loading: aL } = useIsAdmin();
  const { isEditor, loading: eL } = useIsEditor();
  const freeIds = useFreeSongIds();
  const behavior = useSetting<FreeTrackEndBehavior>(SETTING_KEYS.freeTrackEndBehavior) ?? DEFAULT_FREE_TRACK_END_BEHAVIOR;
  const [cards, setCards] = useState<BreakCard[]>([]);
  const [active, setActive] = useState<BreakCard | null | undefined>(undefined); // undefined = no break
  const [limitPromptOpen, setLimitPromptOpen] = useState(false);
  const [left, setLeft] = useState(BREAK_SECONDS);
  const doneRef = useRef<((go: boolean) => void) | null>(null);
  const playbackRef = useRef<{ song: PlayerSong | null; playing: boolean }>({ song: null, playing: false });
  playbackRef.current = { song: currentSong, playing: isPlaying };
  const state = useRef({ exempt: true, freeIds, cards, behavior, userId: user?.id });
  state.current = {
    exempt: !resolved || aL || eL || isBreakExempt({ isPremium, isTrial, isEditor, isAdmin }),
    freeIds,
    cards,
    behavior,
    userId: user?.id,
  };

  useEffect(() => {
    supabase.from("premium_ads").select("id,title,subtitle,description,image_url,cta_text,link_url")
      .eq("is_active", true).eq("placement", "playback_break").order("sort_order")
      .then(({ data }) => setCards((data as BreakCard[]) ?? []));
  }, []);

  useEffect(() => {
    setStartGate((song) => {
      const s = state.current;
      if (s.exempt || s.behavior !== "daily_limit") return true;
      if (isDailyLimitReached(s.userId, isFreeSong(song, s.freeIds))) {
        setLimitPromptOpen(true);
        return false;
      }
      // Start audio inside the tap, while the authoritative count is checked alongside it.
      // A stale/new device that is already over the limit is paused as soon as the server answers.
      if (s.userId && !isFreeSong(song, s.freeIds)) {
        void refreshDailyPremiumLimit(s.userId, true).then((status) => {
          if (!status.limitReached) return;
          setLimitPromptOpen(true);
          window.dispatchEvent(new Event(DAILY_LIMIT_BLOCKED_EVENT));
        }).catch(() => undefined);
      }
      return true;
    });

    setBreakGate(async (song) => {
      const s = state.current;
      if (s.exempt) return true;
      if (s.behavior === "daily_limit") {
        const res = await recordDailyPremiumPlay(s.userId, song.id || "", isFreeSong(song, s.freeIds));
        if (res.limitReached) {
          setLimitPromptOpen(true);
          return false;
        }
        return true;
      }
      if (s.behavior !== "playback_break") return true;
      const r = countFinishedSong(finishedCount.n, isFreeSong(song, s.freeIds));
      finishedCount.n = r.count;
      if (!r.breakNow) return true;
      const pick = s.cards.length ? s.cards[Math.floor(Math.random() * s.cards.length)] : null;
      return new Promise<boolean>((resolve) => {
        const end = Date.now() + BREAK_SECONDS * 1000;
        setLeft(BREAK_SECONDS);
        setActive(pick);
        const tick = window.setInterval(() => {
          const sec = Math.max(0, Math.ceil((end - Date.now()) / 1000));
          setLeft(sec);
          if (sec <= 0) finish(true);
        }, 250);
        const finish = (go: boolean) => {
          window.clearInterval(tick);
          doneRef.current = null;
          setActive(undefined);
          resolve(go);
        };
        doneRef.current = finish;
      });
    });
    return () => {
      setStartGate(null);
      setBreakGate(null);
    };
  }, []);

  useEffect(() => {
    if (!user?.id || behavior !== "daily_limit") return;
    const refresh = () => {
      void refreshDailyPremiumLimit(user.id, true).then((status) => {
        const playback = playbackRef.current;
        if (!status.limitReached || !playback.playing || !playback.song) return;
        if (isFreeSong(playback.song, state.current.freeIds)) return;
        setLimitPromptOpen(true);
        window.dispatchEvent(new Event(DAILY_LIMIT_BLOCKED_EVENT));
      }).catch(() => undefined);
    };
    refresh();
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user?.id, behavior]);

  if (limitPromptOpen) {
    return (
      <div role="dialog" aria-modal="true" aria-label="Daily listening limit reached" className="fixed inset-0 z-[200] flex items-center justify-center bg-background/95 backdrop-blur-md p-4">
        <div className="relative w-full max-w-md overflow-hidden rounded-3xl border border-primary/40 bg-card shadow-2xl">
          <button
            type="button"
            onClick={() => setLimitPromptOpen(false)}
            aria-label="Close"
            className="absolute right-4 top-4 z-10 rounded-full bg-background/70 p-2 text-muted-foreground hover:text-foreground transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="bg-[hsl(40_33%_95%)] px-6 pt-12 pb-8 text-center">
            <div className="flex items-center justify-center gap-2">
              <img src={logo} alt="" className="h-9 w-9 rounded-lg" />
              <span className="font-bold text-[hsl(225_55%_15%)]">
                Loveworld Music<sup>+</sup> <span className="font-normal text-[hsl(225_15%_40%)]">Premium</span>
              </span>
            </div>
            <h2 className="mt-5 text-2xl sm:text-3xl font-extrabold leading-tight text-[hsl(225_55%_15%)]">
              Daily limit reached
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[hsl(225_15%_28%)]">
              You have reached your daily limit of {DAILY_PREMIUM_LIMIT} premium songs. Free songs are still available for you to listen to right now.
            </p>
            <p className="mt-2 text-sm font-semibold text-[hsl(225_55%_20%)]">
              Go Premium for unlimited access and no adverts.
            </p>
          </div>
          <div className="bg-[hsl(225_55%_12%)] px-6 py-6 space-y-3 text-center">
            <button
              type="button"
              onClick={() => {
                setLimitPromptOpen(false);
                navigate("/subscription");
              }}
              className="w-full rounded-full py-3.5 text-base font-bold gradient-gold text-primary-foreground shadow-lg flex items-center justify-center gap-2"
            >
              <Crown className="h-5 w-5" /> Go Premium
            </button>
            <button
              type="button"
              onClick={() => {
                setLimitPromptOpen(false);
                navigate("/library?tab=downloads");
              }}
              className="w-full rounded-full border border-primary/30 bg-background/10 py-3 text-sm font-semibold text-foreground hover:bg-background/20 transition-colors flex items-center justify-center gap-2"
            >
              <Sparkles className="h-4 w-4 text-primary" /> Listen to Free Songs
            </button>
            <p className="pt-1 text-xs text-foreground/70">
              Premium from 2 Espees a month · Unlimited songs, karaoke, videos &amp; no adverts
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (active === undefined) return null;

  const goPremium = () => {
    const link = active?.link_url || "/subscription";
    doneRef.current?.(false);
    if (/^https?:\/\//.test(link)) window.open(link, "_blank", "noopener"); else navigate(link);
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Short break" className="fixed inset-0 z-[200] flex items-center justify-center bg-background/95 backdrop-blur-md p-4">
      {active ? (
        <div className="relative w-full max-w-md max-h-full flex flex-col items-center gap-4">
          {isVideoUrl(active.image_url) ? (
            <video src={active.image_url!} autoPlay muted playsInline loop className="w-full max-h-[70dvh] object-contain rounded-2xl" />
          ) : active.image_url ? (
            <img src={active.image_url} alt={active.title} className="w-full max-h-[70dvh] object-contain rounded-2xl" />
          ) : (
            <div className="text-center"><h2 className="text-2xl font-bold text-foreground">{active.title}</h2>{active.description && <p className="text-muted-foreground mt-2">{active.description}</p>}</div>
          )}
          <button onClick={goPremium} className="w-full rounded-full py-3.5 font-bold gradient-gold text-primary-foreground shadow-lg">{active.cta_text || "Go Premium"}</button>
          <p className="text-sm font-semibold text-foreground">Music resumes in {left}s</p>
        </div>
      ) : (
        <div className="relative w-full max-w-sm overflow-hidden rounded-t-[999px] rounded-b-2xl border-4 border-primary bg-card shadow-2xl">
          <div className="bg-[hsl(40_33%_95%)] px-6 pt-20 pb-10 text-center">
            <div className="flex items-center justify-center gap-2">
              <img src={logo} alt="" className="h-9 w-9 rounded-lg" />
              <span className="font-bold text-[hsl(225_55%_15%)]">Loveworld Music<sup>+</sup> <span className="font-normal text-[hsl(225_15%_40%)]">Premium</span></span>
            </div>
            <h2 className="mt-6 text-3xl font-extrabold leading-tight text-[hsl(225_55%_15%)]">Worship without interruptions</h2>
            <p className="mt-3 text-[hsl(225_15%_30%)]">Go Premium for non-stop listening, karaoke, video, Stage Mode and offline downloads.</p>
          </div>
          <div className="relative gradient-gold px-6 pb-6 pt-10 text-center">
            <button onClick={goPremium} className="absolute -top-7 left-6 right-6 rounded-full bg-[hsl(225_55%_20%)] py-4 text-lg font-bold text-primary shadow-xl">Go Premium</button>
            <Music2 className="absolute -top-6 -right-1 h-12 w-12 rounded-full bg-primary p-2.5 text-[hsl(225_55%_15%)] ring-4 ring-[hsl(40_33%_95%)]" />
            <p className="text-lg font-bold text-[hsl(225_55%_15%)]">Music resumes in {left}s</p>
          </div>
          <div className="bg-[hsl(225_55%_12%)] px-6 py-5 text-center">
            <p className="flex items-center justify-center gap-2 font-semibold text-foreground"><Crown className="h-5 w-5 text-primary" /> Premium from 2 Espees a month</p>
            <p className="mt-1 text-sm text-foreground/80">3-day free trial available. Espees or bank transfer.</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default PlaybackBreak;
