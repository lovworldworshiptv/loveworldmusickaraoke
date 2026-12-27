import { Clapperboard, Lock, Play } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { SOH_COPY, formatStoryDuration, storyAction, storyPoster, type SohStory } from "@/lib/sohStories";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stories: SohStory[];
  songTitle?: string;
  /** Full films need Premium for this listener. */
  locked: boolean;
  /** The story being opened right now (its row shows as busy). */
  opening?: string | null;
  onPick: (story: SohStory) => void;
}

/** The full player's chooser for a song with more than one story. */
const SongStoriesSheet = ({ open, onOpenChange, stories, songTitle, locked, opening, onPick }: Props) => (
  <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetContent side="bottom" className="soh-backdrop rounded-t-3xl border-t border-[#E4D5B3]/25 max-h-[80dvh] overflow-y-auto px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_-16px_60px_rgba(0,0,0,0.55)] sm:max-w-xl sm:mx-auto sm:bottom-6 sm:rounded-3xl sm:border sm:px-6 sm:pt-5">
      <span aria-hidden className="mx-auto mb-3 block h-1 w-10 rounded-full bg-white/25 sm:hidden" />
      <SheetHeader className="text-left space-y-1 pr-8">
        <SheetTitle className="flex items-center gap-2 font-cinzel uppercase text-base text-[#E4D5B3]">
          {SOH_COPY.pickerTitle}
          <span className="rounded-full bg-[#E4D5B3]/15 px-2 py-0.5 font-sans text-[11px] font-semibold normal-case tracking-normal text-[#E4D5B3] tabular-nums">{stories.length}</span>
        </SheetTitle>
        <SheetDescription className="text-xs text-white/75">{songTitle ? `${songTitle}. ${SOH_COPY.pickerHint}` : SOH_COPY.pickerHint}</SheetDescription>
      </SheetHeader>
      <ul className="mt-4 space-y-2" data-testid="song-stories">
        {stories.map((s, i) => {
          const poster = storyPoster(s);
          const action = storyAction(s);
          const film = action === "film";
          const duration = formatStoryDuration(s.duration_seconds);
          const label = film ? SOH_COPY.watchStory : action === "trailer" ? SOH_COPY.watchTrailer : SOH_COPY.comingSoon;
          return (
            <li key={s.id} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-300 fill-mode-both" style={{ animationDelay: `${80 + i * 60}ms` }}>
              <button type="button" disabled={opening === s.id} onClick={() => onPick(s)}
                aria-label={`${label}: ${s.title}${film && locked ? ", Premium" : ""}`}
                className="group flex w-full items-center gap-3 rounded-2xl p-2 text-left ring-1 ring-white/10 bg-white/[0.04] backdrop-blur-sm transition-[background-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:bg-white/[0.08] hover:ring-[#E4D5B3]/50 hover:shadow-[0_8px_28px_rgba(228,213,179,0.14)] motion-reduce:hover:translate-y-0 active:scale-[0.99] touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold disabled:opacity-60">
                <span className="relative w-28 sm:w-36 aspect-video shrink-0 overflow-hidden rounded-xl bg-[#050d1f]">
                  {poster ? <img src={poster} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    : <span className="flex h-full w-full items-center justify-center"><Clapperboard className="w-5 h-5 text-gold/50" aria-hidden /></span>}
                  {!film && <span className="absolute left-1 top-1 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-gold">{SOH_COPY.comingSoon}</span>}
                  {film && duration && <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 py-0.5 text-[10px] font-medium text-white">{duration}</span>}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-white line-clamp-2">{s.title}</span>
                  {s.logline && <span className="mt-0.5 block text-xs text-white/70 line-clamp-2">{s.logline}</span>}
                  <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-gold">
                    {film && locked ? <Lock className="w-3 h-3" aria-hidden /> : <Clapperboard className="w-3 h-3" aria-hidden />}
                    {film && locked ? "Premium" : label}
                  </span>
                </span>
                <span aria-hidden className={`mr-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-transform duration-200 group-hover:scale-110 motion-reduce:transition-none ${film ? "gradient-gold text-primary-foreground shadow-[0_0_18px_hsl(43_70%_53%/0.35)]" : "border border-[#E4D5B3]/50 text-[#E4D5B3]"}`}>
                  <Play className="w-4 h-4 ml-0.5" fill="currentColor" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </SheetContent>
  </Sheet>
);

export default SongStoriesSheet;
