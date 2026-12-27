import { useEffect, useRef } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, Clapperboard, Copy, Lock, Music, Play, Share2 } from "lucide-react";
import { toast } from "sonner";
import AppLayout from "@/components/layout/AppLayout";
import ArtistLinks from "@/components/artist/ArtistLinks";
import StoryCard from "@/components/soh/StoryCard";
import StoryComments from "@/components/soh/StoryComments";
import { useStoryPlayer } from "@/components/soh/StoryPlayer";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { buildShareUrl } from "@/components/share/ShareMenu";
import { socialShareUrl, type SocialTarget } from "@/lib/socialShare";
import {
  SOH_COPY, SOH_QUERY_KEY, fetchSohStories, fetchSohStory, formatStoryDuration, listedStories, storyPoster,
} from "@/lib/sohStories";

const isUuid = (v?: string) => !!v && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const SHARE: { id: SocialTarget; label: string }[] = [
  { id: "kingschat", label: "KingsChat" }, { id: "whatsapp", label: "WhatsApp" }, { id: "x", label: "X" },
  { id: "telegram", label: "Telegram" }, { id: "email", label: "Email" },
];

const SohStoryDetail = () => {
  const { storyId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const autoOpenedRef = useRef<string | null>(null);
  const { watch, watchTrailer, playStorySong, accessResolved, canWatch } = useStoryPlayer();
  const { data: story, isLoading } = useQuery({
    queryKey: ["soh-story", storyId], enabled: isUuid(storyId), queryFn: () => fetchSohStory(storyId!),
  });

  useEffect(() => {
    if (!story?.trailer_url || searchParams.get("watch") !== "trailer" || autoOpenedRef.current === story.id) return;
    autoOpenedRef.current = story.id;
    watchTrailer(story);
    const next = new URLSearchParams(searchParams);
    next.delete("watch");
    setSearchParams(next, { replace: true });
  }, [story, searchParams, setSearchParams, watchTrailer]);
  const { data: all } = useQuery({ queryKey: SOH_QUERY_KEY, queryFn: fetchSohStories, staleTime: 5 * 60_000 });
  const { data: category } = useQuery({
    queryKey: ["soh-story-category", story?.song?.category_id], enabled: !!story?.song?.category_id,
    queryFn: async () => (await supabase.from("categories").select("id,name").eq("id", story!.song!.category_id!).maybeSingle()).data,
  });

  const back = (
    <Link to="/soh-stories" className="inline-flex items-center gap-1 text-sm text-white/80 hover:text-white min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded">
      <ChevronLeft className="w-4 h-4" aria-hidden /> All {SOH_COPY.feature}
    </Link>
  );

  if (isLoading) {
    return <AppLayout><div className="soh-backdrop min-h-full px-4 md:px-8 py-6" aria-busy="true"><div className="max-w-5xl mx-auto"><div className="aspect-video rounded-3xl bg-white/5 animate-pulse" /><div className="h-8 w-1/2 mt-6 rounded bg-white/5 animate-pulse" /></div></div></AppLayout>;
  }
  // Drafts, hidden and deleted stories all look the same to listeners.
  if (!story || (story.status === "draft" && !canWatch)) {
    return (
      <AppLayout>
        <div className="soh-backdrop min-h-full px-4 py-24 text-center text-white flex flex-col items-center gap-4">
          <Clapperboard className="w-10 h-10 text-[#E4D5B3]/60" aria-hidden />
          <h1 className="font-cinzel uppercase text-xl text-[#E4D5B3]">{SOH_COPY.unavailable}</h1>
          <Button asChild className="gradient-gold text-primary-foreground"><Link to="/soh-stories">See all SOH Stories</Link></Button>
        </div>
      </AppLayout>
    );
  }

  const poster = storyPoster(story);
  const published = story.status === "published";
  const locked = published && accessResolved && !canWatch;
  const others = listedStories(all || []).filter((s) => s.song_id === story.song_id && s.id !== story.id);
  const link = buildShareUrl(`/soh-stories/${story.id}`);
  const shareText = `${story.title}, an SOH Story${story.song ? ` from the song ${story.song.title}` : ""}`;
  const nativeShare = async () => {
    if (navigator.share) { try { await navigator.share({ title: story.title, text: shareText, url: link }); } catch { /* cancelled */ } }
    else { await navigator.clipboard?.writeText(link); toast.success("Link copied"); }
  };
  const facts = [
    ["Duration", formatStoryDuration(story.duration_seconds)],
    ["Language", story.language_code && story.language_code !== "en" ? story.language_code.toUpperCase() : story.language_code === "en" ? "English" : ""],
    ["Studio", story.studio],
    ["Released", story.published_at ? new Date(story.published_at).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }) : ""],
    ["Views", published && story.play_count > 0 ? story.play_count.toLocaleString() : ""],
    ["Content note", story.content_note],
  ].filter(([, v]) => !!v) as [string, string][];

  return (
    <AppLayout>
      <div className="soh-backdrop min-h-full text-white">
        <div className="px-4 md:px-8 py-4 pb-32 max-w-5xl mx-auto">
          {back}
          <div className="relative mt-2 overflow-hidden rounded-3xl ring-1 ring-white/10 bg-black aspect-video soh-fade-in">
            {poster ? <>
              <img src={poster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-50" />
              <img src={poster} alt={`${story.title} poster`} className="absolute inset-0 w-full h-full object-contain" />
            </> : <div className="absolute inset-0 flex items-center justify-center"><Clapperboard className="w-12 h-12 text-gold/40" aria-hidden /></div>}
          </div>

          <p className="mt-5 text-[11px] tracking-[0.22em] uppercase text-gold">{published ? SOH_COPY.badge : story.status === "draft" ? "Draft (staff only)" : SOH_COPY.comingSoon}</p>
          <h1 className="font-cinzel uppercase text-[#E4D5B3] text-3xl sm:text-5xl font-black mt-1 text-balance">{story.title}</h1>
          {story.logline && <p className="mt-2 text-base text-white/85 max-w-2xl">{story.logline}</p>}

          <div className="mt-5 flex flex-wrap gap-2">
            {published && (
              <Button className="gradient-gold text-primary-foreground rounded-full px-6" disabled={!accessResolved} onClick={() => watch(story, { list: listedStories(all || []) })}>
                {locked ? <Lock className="w-4 h-4 mr-1.5" aria-hidden /> : <Play className="w-4 h-4 mr-1.5" fill="currentColor" aria-hidden />}{SOH_COPY.watchStory}
                {locked && <span className="sr-only">, Premium</span>}
              </Button>
            )}
            {story.trailer_url && (
              <Button onClick={() => watchTrailer(story)} className={published ? "rounded-full px-6 bg-white/10 text-white hover:bg-white/20 border border-white/25" : "gradient-gold text-primary-foreground rounded-full px-6"}>
                <Play className="w-4 h-4 mr-1.5" fill="currentColor" aria-hidden />{SOH_COPY.watchTrailer}
              </Button>
            )}
            <Button onClick={() => playStorySong(story)} className="rounded-full px-6 bg-white/10 text-white hover:bg-white/20 border border-white/25">
              <Music className="w-4 h-4 mr-1.5" aria-hidden />{SOH_COPY.playSong}
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button className="rounded-full px-5 bg-white/10 text-white hover:bg-white/20 border border-white/25"><Share2 className="w-4 h-4 mr-1.5" aria-hidden />Share</Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                {SHARE.map((t) => <DropdownMenuItem key={t.id} onClick={() => window.open(socialShareUrl(t.id, link, shareText), "_blank", "noopener")}>{t.label}</DropdownMenuItem>)}
                <DropdownMenuItem onClick={async () => { await navigator.clipboard?.writeText(link); toast.success("Link copied"); }}><Copy className="w-4 h-4 mr-2" aria-hidden />Copy link</DropdownMenuItem>
                {typeof navigator.share === "function" && <DropdownMenuItem onClick={nativeShare}>More apps…</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {locked && <p className="mt-3 text-sm text-white/75">{SOH_COPY.upgrade}</p>}

          <div className="mt-8 grid gap-8 md:grid-cols-[1fr_300px]">
            <div className="min-w-0">
              {story.synopsis && <><h2 className="font-cinzel uppercase text-[#E4D5B3] text-sm font-bold mb-2">The story</h2><p className="text-sm sm:text-base leading-7 text-white/85 whitespace-pre-line max-w-[68ch]">{story.synopsis}</p></>}
              {story.scripture_reference && <p className="mt-5 border-l-2 border-gold pl-3 text-sm text-[#E4D5B3]">{story.scripture_reference}</p>}
              {facts.length > 0 && (
                <dl className="mt-6 grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
                  {facts.map(([k, v]) => <div key={k}><dt className="text-[11px] uppercase tracking-wider text-white/55">{k}</dt><dd className="text-sm text-white">{v}</dd></div>)}
                </dl>
              )}
              {published && <div className="mt-6 -mx-4"><StoryComments videoId={story.id} /></div>}
            </div>

            {story.song && (
              <aside aria-label="The song" className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-4 h-fit">
                <p className="text-[11px] uppercase tracking-wider text-white/55 mb-3">From the song</p>
                <div className="flex gap-3">
                  {story.song.cover_url ? <img src={story.song.cover_url} alt="" className="w-16 h-16 rounded-xl object-cover shrink-0" /> : <div className="w-16 h-16 rounded-xl bg-white/10 flex items-center justify-center shrink-0"><Music className="w-6 h-6 text-white/50" aria-hidden /></div>}
                  <div className="min-w-0">
                    <p className="font-semibold text-white line-clamp-2">{story.song.title}</p>
                    <p className="text-sm text-white/80 truncate"><ArtistLinks artist={story.song.artist} /></p>
                  </div>
                </div>
                <dl className="mt-4 space-y-2 text-sm">
                  {story.song.album && <div className="flex justify-between gap-3"><dt className="text-white/55">Album</dt><dd className="text-right text-white truncate">{story.song.album_id ? <Link className="underline underline-offset-4 hover:text-[#E4D5B3]" to={`/albums?id=${story.song.album_id}`}>{story.song.album}</Link> : story.song.album}</dd></div>}
                  {category?.name && <div className="flex justify-between gap-3"><dt className="text-white/55">Category</dt><dd className="text-right text-white"><Link className="underline underline-offset-4 hover:text-[#E4D5B3]" to={`/category/${category.id}`}>{category.name}</Link></dd></div>}
                  {!!story.song.duration_seconds && <div className="flex justify-between gap-3"><dt className="text-white/55">Song length</dt><dd className="text-white tabular-nums">{formatStoryDuration(story.song.duration_seconds)}</dd></div>}
                </dl>
                <Button onClick={() => playStorySong(story)} className="mt-4 w-full gradient-gold text-primary-foreground rounded-full">{SOH_COPY.playSong}</Button>
              </aside>
            )}
          </div>

          {others.length > 0 && (
            <section className="mt-10" aria-label="More stories from this song">
              <h2 className="font-cinzel uppercase text-[#E4D5B3] text-lg font-bold mb-4">More from this song</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">{others.map((s) => <StoryCard key={s.id} story={s} />)}</div>
            </section>
          )}
        </div>
      </div>
    </AppLayout>
  );
};

export default SohStoryDetail;
