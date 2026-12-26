import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Lock, Play } from "lucide-react";
import { useStoryPlayer } from "@/components/soh/StoryPlayer";
import { SOH_COPY, formatStoryDuration, storyAction, storyPoster, type SohStory } from "@/lib/sohStories";

const HOVER_DELAY_MS = 450;
const canHover = () => typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;
const calm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

interface RowProps { title: string; stories: SohStory[]; progress?: Record<string, { t: number; d: number }>; label?: string }

/** A streaming-style row: sideways scrolling with arrows, and cards that grow into a details panel on hover. */
const StoryRow = ({ title, stories, progress, label }: RowProps) => {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const measure = () => {
    const el = scroller.current;
    if (el) setEdges({ left: el.scrollLeft > 4, right: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
  };
  useEffect(() => { measure(); window.addEventListener("resize", measure); return () => window.removeEventListener("resize", measure); }, [stories.length]);
  const page = (dir: 1 | -1) => scroller.current?.scrollBy({ left: dir * scroller.current.clientWidth * 0.85, behavior: calm() ? "auto" : "smooth" });

  if (!stories.length) return null;
  const arrow = "hidden md:flex absolute top-8 bottom-36 z-40 w-10 items-center justify-center bg-background/70 text-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 transition-opacity hover:bg-background/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold";
  return (
    <section aria-label={label || title} className={`group/row relative ${active ? "z-30" : "z-0"}`}>
      <h2 className="text-foreground text-lg sm:text-xl font-bold mb-2 px-4 md:px-10">{title}</h2>
      <div className="relative">
        {edges.left && <button type="button" aria-label={`Scroll ${title} back`} onClick={() => page(-1)} className={`${arrow} left-0 rounded-r-md`}><ChevronLeft className="w-6 h-6" /></button>}
        {edges.right && <button type="button" aria-label={`Scroll ${title} forward`} onClick={() => page(1)} className={`${arrow} right-0 rounded-l-md`}><ChevronRight className="w-6 h-6" /></button>}
        {/* Extra padding (cancelled by negative margins) gives the enlarged card room inside the scroller. */}
        <div ref={scroller} onScroll={() => { measure(); setActive(null); }}
          className="flex gap-2 sm:gap-3 overflow-x-auto scrollbar-hide snap-x px-4 md:px-10 pt-8 pb-36 -mt-8 -mb-36 touch-pan-x overscroll-x-contain">
          {stories.map((s) => (
            <StoryTile key={s.id} story={s} list={stories} scroller={scroller}
              active={active === s.id} onActive={(on) => setActive((cur) => (on ? s.id : cur === s.id ? null : cur))}
              progress={progress?.[s.id] ? (progress[s.id].t / progress[s.id].d) * 100 : undefined} />
          ))}
        </div>
      </div>
    </section>
  );
};

interface TileProps {
  story: SohStory; list: SohStory[]; active: boolean; onActive: (on: boolean) => void; progress?: number;
  scroller: React.RefObject<HTMLDivElement>;
}

const StoryTile = ({ story, list, active, onActive, progress, scroller }: TileProps) => {
  const navigate = useNavigate();
  const { watch, watchTrailer, accessResolved, canWatch, activeStoryId, opening } = useStoryPlayer();
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const [origin, setOrigin] = useState<"left" | "center" | "right">("center");
  const poster = storyPoster(story);
  const action = storyAction(story);
  const soon = story.status !== "published";
  const locked = !soon && accessResolved && !canWatch;
  const duration = formatStoryDuration(story.duration_seconds);
  const play = () => (action === "film" ? watch(story, { list }) : action === "trailer" ? watchTrailer(story) : navigate(`/soh-stories/${story.id}`));
  const playLabel = action === "film" ? `${SOH_COPY.watchStory}: ${story.title}${locked ? ", Premium" : ""}` : action === "trailer" ? `${SOH_COPY.watchTrailer}: ${story.title}` : `Open ${story.title}`;
  const preview = active && story.trailer_url && !/youtu/.test(story.trailer_url) && !calm() ? story.trailer_url : null;

  const enter = () => {
    if (!canHover()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const card = ref.current?.getBoundingClientRect(), box = scroller.current?.getBoundingClientRect();
      if (card && box) setOrigin(card.left - box.left < 60 ? "left" : box.right - card.right < 60 ? "right" : "center");
      onActive(true);
    }, HOVER_DELAY_MS);
  };
  const leave = () => { clearTimeout(timer.current); onActive(false); };
  useEffect(() => () => clearTimeout(timer.current), []);

  const place = origin === "left" ? "left-0 origin-left" : origin === "right" ? "right-0 origin-right" : "left-1/2 -translate-x-1/2 origin-center";
  return (
    <div ref={ref} onMouseEnter={enter} onMouseLeave={leave}
      className="soh-story-tile relative snap-start flex-shrink-0 w-[32%] sm:w-[25%] md:w-[23.5%] lg:w-[19%]">
      <button type="button" onClick={play} aria-label={playLabel} disabled={opening === story.id}
        className="relative block w-full aspect-[2/3] md:aspect-video rounded-md overflow-hidden bg-card ring-1 ring-foreground/10 active:scale-[0.98] transition-transform touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
        {poster ? <>
          <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-60" />
          <img src={poster} alt="" loading="lazy" decoding="async" className="soh-tile-poster relative w-full h-full object-contain" />
        </> : <span className="w-full h-full flex items-center justify-center"><Clapperboard className="w-6 h-6 text-gold/50" aria-hidden /></span>}
        {soon && <span className="absolute top-1.5 left-1.5 rounded bg-background/70 px-1.5 py-0.5 text-[10px] font-semibold text-gold">{SOH_COPY.comingSoon}</span>}
        {locked && <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-background/70 flex items-center justify-center"><Lock className="w-3 h-3 text-gold" aria-hidden /></span>}
        {activeStoryId === story.id && <span className="absolute bottom-1.5 left-1.5 text-[10px] font-semibold bg-gold text-primary-foreground px-1.5 py-0.5 rounded">Playing</span>}
        {duration && <span className="absolute bottom-1.5 right-1.5 text-[10px] bg-background/70 text-foreground px-1 rounded">{duration}</span>}
        {progress != null && progress > 0 && <span aria-hidden className="absolute bottom-0 inset-x-0 h-1 bg-foreground/20"><span className="block h-full bg-gold" style={{ width: `${Math.min(100, progress)}%` }} /></span>}
      </button>
      <Link to={`/soh-stories/${story.id}`} className="block mt-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
        <p className="text-[13px] font-medium text-foreground line-clamp-2">{story.title}</p>
        {story.song && <p className="text-[11px] text-foreground/65 truncate">From {story.song.title}</p>}
      </Link>

      {/* Enlarged card (mouse only): preview, quick actions and details */}
      {active && (
        <div className={`absolute top-0 ${place} z-40 w-[145%] rounded-lg overflow-hidden bg-card ring-1 ring-foreground/15 shadow-[0_18px_50px_rgba(0,0,0,0.75)] soh-pop`}>
          <button type="button" onClick={play} aria-label={playLabel} tabIndex={-1} className="relative block w-full aspect-video bg-background">
            {poster && <img src={poster} alt="" className="absolute inset-0 w-full h-full object-contain" />}
            {preview && <video src={preview} muted autoPlay loop playsInline aria-hidden className="absolute inset-0 w-full h-full object-contain bg-background soh-fade-in" />}
            <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-card to-transparent" />
          </button>
          <div className="p-3">
            <div className="flex items-center gap-2">
              <button type="button" onClick={play} aria-label={playLabel} tabIndex={-1}
                className="w-9 h-9 rounded-full gradient-gold text-primary-foreground flex items-center justify-center hover:scale-105 transition-transform">
                {locked ? <Lock className="w-4 h-4" aria-hidden /> : <Play className="w-4 h-4 ml-0.5" fill="currentColor" aria-hidden />}
              </button>
              <span className="text-xs font-semibold text-foreground">{action === "film" ? SOH_COPY.watchStory : action === "trailer" ? SOH_COPY.watchTrailer : "Details"}</span>
              <Link to={`/soh-stories/${story.id}`} aria-label={`More about ${story.title}`} tabIndex={-1}
                className="ml-auto w-9 h-9 rounded-full border border-foreground/40 text-foreground flex items-center justify-center hover:border-foreground hover:bg-foreground/10 transition-colors">
                <ChevronDown className="w-4 h-4" aria-hidden />
              </Link>
            </div>
            <p className="mt-2.5 font-cinzel uppercase text-gold-light text-sm font-bold leading-tight">{story.title}</p>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-foreground/80">
              <span className="text-gold font-semibold">{soon ? SOH_COPY.comingSoon : SOH_COPY.badge}</span>
              {duration && <span>{duration}</span>}
              {story.content_note && <span className="border border-foreground/40 px-1 rounded-sm">{story.content_note}</span>}
            </p>
            {story.song && <p className="mt-1 text-[11px] text-foreground/70 truncate">From the song {story.song.title}</p>}
            {story.logline && <p className="mt-1 text-[11px] text-foreground/70 line-clamp-2">{story.logline}</p>}
          </div>
        </div>
      )}
    </div>
  );
};

export default StoryRow;
