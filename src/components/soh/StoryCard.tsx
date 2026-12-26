import { Link } from "react-router-dom";
import { Clapperboard, Lock, Play } from "lucide-react";
import { useStoryPlayer } from "@/components/soh/StoryPlayer";
import { SOH_COPY, formatStoryDuration, storyAction, storyPoster, type SohStory } from "@/lib/sohStories";
import Highlight from "@/components/search/Highlight";

interface Props {
  story: SohStory;
  /** Stories that play on after this one (the list the card sits in). */
  list?: SohStory[];
  /** Fixed rail widths (home) or fluid (grids). */
  className?: string;
  /** 16:10.8 on the home rail to match Music Videos For You; true 16:9 elsewhere. */
  frame?: "rail" | "wide";
  eager?: boolean;
  query?: string;
  progress?: number;
}

/** Poster starts playback; the text below opens the story's details. */
const StoryCard = ({ story, list, className = "", frame = "wide", eager, query = "", progress }: Props) => {
  const { watch, watchTrailer, accessResolved, canWatch, activeStoryId, opening } = useStoryPlayer();
  const poster = storyPoster(story);
  const action = storyAction(story);
  const soon = story.status !== "published";
  const locked = !soon && accessResolved && !canWatch;
  const duration = formatStoryDuration(story.duration_seconds);
  const play = () => (action === "film" ? watch(story, { list }) : watchTrailer(story));
  const playLabel = action === "film" ? `${SOH_COPY.watchStory}: ${story.title}${locked ? ", Premium" : ""}` : action === "trailer" ? `${SOH_COPY.watchTrailer}: ${story.title}` : `Open ${story.title}`;

  return (
    <div className={`group text-left ${className}`}>
      <button type="button" onClick={play} aria-label={playLabel} disabled={opening === story.id}
        className={`relative block w-full rounded-2xl overflow-hidden bg-[#050d1f] ring-1 ring-white/10 transition-[transform,box-shadow] duration-300 active:scale-[0.98] touch-manipulation hover:ring-[#E4D5B3]/50 hover:shadow-[0_0_28px_rgba(228,213,179,0.18)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${frame === "rail" ? "aspect-[16/10.8]" : "aspect-video"}`}>
        {poster ? <>
          <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-60" />
          <img src={poster} alt="" loading={eager ? "eager" : "lazy"} decoding="async" className="relative w-full h-full object-contain" />
        </> : <div className="w-full h-full flex items-center justify-center"><Clapperboard className="w-7 h-7 text-gold/50" aria-hidden /></div>}
        <div className="absolute inset-0 bg-gradient-to-t from-[#02091B]/85 via-transparent to-transparent" />
        <span className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
          <span className="w-12 h-12 rounded-full gradient-gold text-primary-foreground flex items-center justify-center shadow-[0_0_24px_hsl(43_70%_53%/0.5)]"><Play className="w-5 h-5 ml-0.5" fill="currentColor" aria-hidden /></span>
        </span>
        <span className="absolute bottom-2 left-2 flex items-center gap-1 rounded-full bg-black/65 backdrop-blur px-2 py-0.5 text-[10px] font-semibold text-gold">
          <Clapperboard className="w-3 h-3" aria-hidden /> {soon ? SOH_COPY.comingSoon : "SOH Story"}
        </span>
        {duration && <span className="absolute bottom-2 right-2 text-[10px] font-medium bg-black/65 backdrop-blur px-1.5 py-0.5 rounded text-white">{duration}</span>}
        {locked && <span className="absolute top-2 right-2 w-6 h-6 rounded-full bg-black/65 flex items-center justify-center"><Lock className="w-3 h-3 text-gold" aria-hidden /></span>}
        {activeStoryId === story.id && <span className="absolute top-2 left-2 text-[10px] font-semibold bg-gold text-primary-foreground px-2 py-0.5 rounded-full">Playing</span>}
        {progress != null && progress > 0 && (
          <span aria-hidden className="absolute bottom-0 inset-x-0 h-1 bg-white/15"><span className="block h-full bg-gold" style={{ width: `${Math.min(100, progress)}%` }} /></span>
        )}
      </button>
      <Link to={`/soh-stories/${story.id}`} className="block mt-2 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
        <p className="text-sm font-medium text-foreground line-clamp-2 sm:truncate"><Highlight text={story.title} query={query} /></p>
        {story.song && <p className="text-xs text-foreground/80 truncate">From <Highlight text={story.song.title} query={query} /></p>}
      </Link>
    </div>
  );
};

export default StoryCard;
