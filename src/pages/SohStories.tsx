import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clapperboard, Music, Play, Search } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import StoryCard from "@/components/soh/StoryCard";
import { useStoryPlayer } from "@/components/soh/StoryPlayer";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getSetting } from "@/lib/siteSettings";
import { SEARCH_DEBOUNCE_MS } from "@/lib/contentSearch";
import lockup from "@/assets/soh-stories-lockup.webp.asset.json";
import {
  SOH_COPY, SOH_QUERY_KEY, SOH_SETTING_KEYS, fetchSohStories, formatStoryDuration, listedStories, readStoryProgress,
  searchSohStories, sortStoriesByTitle, storyAction, storyPoster, type SohStory,
} from "@/lib/sohStories";

const CHIPS = ["All", "Praise & Worship", "Healing", "Salvation", "Christmas", "Orchestra", "Medleys", "Communion", "A-Z", "Z-A"];
const norm = (n: string) => n.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
const heading = "font-cinzel uppercase text-[#E4D5B3]";

const SohStories = () => {
  const [params, setParams] = useSearchParams();
  const search = params.get("q") || "";
  const filter = params.get("filter") || "All";
  const setParam = (key: string, value: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value && value !== "All") next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  const { watch, watchTrailer, playStorySong, accessResolved } = useStoryPlayer();

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: SOH_QUERY_KEY, queryFn: fetchSohStories, staleTime: 5 * 60_000 });
  const { data: featuredId } = useQuery({ queryKey: ["soh-featured"], queryFn: () => getSetting<string>(SOH_SETTING_KEYS.featured) });
  const { data: categories = [] } = useQuery({
    queryKey: ["video-filter-categories"],
    queryFn: async () => (await supabase.from("categories").select("id,name")).data || [],
  });

  const stories = useMemo(() => listedStories(data || []), [data]);
  const published = useMemo(() => sortStoriesByTitle(stories.filter((s) => s.status === "published")), [stories]);
  const comingSoon = useMemo(() => sortStoriesByTitle(stories.filter((s) => s.status === "coming_soon")), [stories]);
  const featured = stories.find((s) => s.id === featuredId)
    || [...published].sort((a, b) => (b.published_at || "").localeCompare(a.published_at || ""))[0]
    || comingSoon[0];

  // Ranked server search (story title, song title or artist), debounced like the rest of the app.
  const q = search.trim();
  const [debounced, setDebounced] = useState(q);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), SEARCH_DEBOUNCE_MS); return () => clearTimeout(t); }, [q]);
  const { data: hits, isFetching: searching } = useQuery({
    queryKey: ["soh-search", debounced], enabled: debounced.length >= 2,
    queryFn: () => searchSohStories(debounced, 50), staleTime: 60_000,
  });
  const searchActive = q.length >= 2;
  const matched = useMemo(() => {
    if (!searchActive) return null;
    const byId = new Map(stories.map((s) => [s.id, s]));
    return (hits || []).map((h) => byId.get(h.id)).filter(Boolean) as SohStory[];
  }, [searchActive, hits, stories]);

  const catId = categories.find((c) => norm(c.name) === norm(filter))?.id;
  const applyChip = (list: SohStory[]) => {
    if (filter === "Z-A") return sortStoriesByTitle(list, true);
    if (filter === "A-Z" || filter === "All") return list;
    return list.filter((s) => s.song?.category_id === catId);
  };
  const all = applyChip(published);
  const soon = applyChip(comingSoon);

  const [progress, setProgress] = useState(readStoryProgress);
  useEffect(() => {
    const sync = () => setProgress(readStoryProgress());
    window.addEventListener("soh-story-progress", sync);
    return () => window.removeEventListener("soh-story-progress", sync);
  }, []);
  const continueWatching = published.filter((s) => progress[s.id]).sort((a, b) => progress[b.id].at - progress[a.id].at);

  // Desktop only: the trailer fades in, muted, behind the hero after two seconds.
  const [heroVideo, setHeroVideo] = useState(false);
  const heroRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    setHeroVideo(false);
    if (!featured?.trailer_url || /youtu/.test(featured.trailer_url)) return;
    if (!window.matchMedia("(min-width: 1024px)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setHeroVideo(true), 2000);
    return () => clearTimeout(t);
  }, [featured?.id, featured?.trailer_url]);

  const grid = (count: number) => count < 4 ? "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5" : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4";
  const heroAction = featured ? storyAction(featured) : "details";
  const heroPoster = featured ? storyPoster(featured) : null;

  return (
    <AppLayout>
      <div className="soh-backdrop min-h-full text-white">
        <div className="px-4 md:px-8 py-6 pb-32 max-w-6xl mx-auto">
          <header className="flex items-center gap-3 mb-5">
            <img src={lockup.url} alt={SOH_COPY.brand} className="w-[120px] sm:w-[136px] shrink-0" width={136} height={124} />
            <div className="min-w-0">
              <h1 className={`${heading} text-xl sm:text-2xl font-bold`} aria-label={SOH_COPY.featureSpoken}>{SOH_COPY.feature}</h1>
              <p className="text-xs sm:text-sm text-white/70">Short films that bring every song to life</p>
            </div>
          </header>

          {isLoading ? (
            <div aria-busy="true" aria-label="Loading stories">
              <div className="w-full aspect-video md:aspect-[21/9] rounded-3xl bg-white/5 animate-pulse" />
              <div className="mt-8 grid grid-cols-2 md:grid-cols-3 gap-4">{[0, 1, 2].map((i) => <div key={i} className="aspect-video rounded-2xl bg-white/5 animate-pulse" />)}</div>
            </div>
          ) : isError ? (
            <div className="py-20 text-center">
              <p className="text-sm text-white/80 mb-4">{navigator.onLine === false ? SOH_COPY.offline : "SOH Stories couldn't be loaded. Check your connection and try again."}</p>
              <Button className="gradient-gold text-primary-foreground" onClick={() => refetch()}>Retry</Button>
            </div>
          ) : !stories.length ? (
            <div className="py-20 text-center flex flex-col items-center gap-4">
              <Clapperboard className="w-10 h-10 text-[#E4D5B3]/60" aria-hidden />
              <p className={`${heading} text-lg`}>{SOH_COPY.empty}</p>
              <Button asChild className="gradient-gold text-primary-foreground"><Link to="/videos">Watch videos</Link></Button>
            </div>
          ) : (
            <>
              {featured && (
                <section aria-label="Featured story" className="relative overflow-hidden rounded-3xl ring-1 ring-white/10 bg-black soh-fade-in">
                  <div className="relative aspect-video md:aspect-[21/9]">
                    {heroPoster && <img src={heroPoster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-50" />}
                    {heroPoster && <img src={heroPoster} alt={`${featured.title} poster`} className="absolute inset-0 w-full h-full object-contain" />}
                    {heroVideo && featured.trailer_url && (
                      <video ref={heroRef} src={featured.trailer_url} muted autoPlay loop playsInline aria-hidden
                        className="absolute inset-0 w-full h-full object-contain bg-black soh-fade-in" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#02091B] via-[#02091B]/40 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#02091B]/80 via-transparent to-transparent hidden md:block" />
                  </div>
                  <div className="relative md:absolute md:inset-x-0 md:bottom-0 p-4 sm:p-6 md:p-8 -mt-10 md:mt-0">
                    <p className="text-[11px] tracking-[0.22em] uppercase text-gold">{featured.status === "published" ? SOH_COPY.badge : SOH_COPY.comingSoon}</p>
                    <h2 className={`${heading} text-3xl sm:text-4xl md:text-5xl font-black mt-1`}>
                      <Link to={`/soh-stories/${featured.id}`} className="hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold rounded">{featured.title}</Link>
                    </h2>
                    {featured.logline && <p className="mt-2 max-w-xl text-sm sm:text-base text-white/85">{featured.logline}</p>}
                    <p className="mt-2 text-xs sm:text-sm text-white/70">
                      {[formatStoryDuration(featured.duration_seconds), featured.song && `From the song ${featured.song.title}`].filter(Boolean).join(" · ")}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {heroAction === "film" && (
                        <Button className="gradient-gold text-primary-foreground rounded-full px-6" disabled={!accessResolved} onClick={() => watch(featured, { list: published })}>
                          <Play className="w-4 h-4 mr-1.5" fill="currentColor" aria-hidden />{SOH_COPY.watchStory}
                        </Button>
                      )}
                      {featured.trailer_url && (
                        <Button onClick={() => watchTrailer(featured)}
                          className={heroAction === "film" ? "rounded-full px-6 bg-white/10 text-white hover:bg-white/20 border border-white/25" : "gradient-gold text-primary-foreground rounded-full px-6"}>
                          <Play className="w-4 h-4 mr-1.5" fill="currentColor" aria-hidden />{SOH_COPY.watchTrailer}
                        </Button>
                      )}
                      <Button onClick={() => playStorySong(featured)} className="rounded-full px-6 bg-white/10 text-white hover:bg-white/20 border border-white/25">
                        <Music className="w-4 h-4 mr-1.5" aria-hidden />{SOH_COPY.playSong}
                      </Button>
                    </div>
                  </div>
                </section>
              )}

              <div className="relative mt-8 mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/60" aria-hidden />
                <input value={search} onChange={(e) => setParam("q", e.target.value)} placeholder="Search by story or song title…" aria-label="Search SOH Stories"
                  className="w-full bg-white/5 backdrop-blur-xl border border-white/15 rounded-2xl pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-[#E4D5B3]/50" />
              </div>

              {searchActive ? (
                <section aria-live="polite" className="mt-4">
                  <h2 className={`${heading} text-lg font-bold mb-4`}>Results</h2>
                  {matched && matched.length ? (
                    <div className={grid(matched.length)}>{matched.map((s) => <StoryCard key={s.id} story={s} list={matched} query={q} />)}</div>
                  ) : searching || debounced !== q ? (
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">{[0, 1].map((i) => <div key={i} className="aspect-video rounded-2xl bg-white/5 animate-pulse" />)}</div>
                  ) : <p className="py-10 text-center text-sm text-white/80">{SOH_COPY.noMatch}</p>}
                </section>
              ) : (
                <>
                  <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 mb-6 pb-1" role="group" aria-label="Filter stories">
                    {CHIPS.map((f) => (
                      <button key={f} onClick={() => setParam("filter", f)} aria-pressed={filter === f}
                        className={`flex-shrink-0 min-h-[36px] px-4 py-2 rounded-full text-xs font-semibold border backdrop-blur-xl transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                          filter === f ? "gradient-gold text-primary-foreground border-transparent" : "bg-white/5 text-white border-white/15 hover:border-[#E4D5B3]/50"}`}>
                        {f}
                      </button>
                    ))}
                  </div>

                  {continueWatching.length > 0 && filter === "All" && (
                    <section className="mb-10" aria-label="Continue watching">
                      <h2 className={`${heading} text-lg font-bold mb-4`}>Continue watching</h2>
                      <div className={grid(continueWatching.length)}>
                        {continueWatching.map((s) => <StoryCard key={s.id} story={s} list={published} progress={(progress[s.id].t / progress[s.id].d) * 100} />)}
                      </div>
                    </section>
                  )}

                  {published.length > 0 && (
                    <section className="mb-10" aria-label="All stories">
                      <h2 className={`${heading} text-lg font-bold mb-4`}>All stories</h2>
                      {all.length ? <div className={grid(all.length)}>{all.map((s) => <StoryCard key={s.id} story={s} list={all} />)}</div>
                        : <p className="py-8 text-sm text-white/70">No stories in {filter} yet.</p>}
                    </section>
                  )}

                  {soon.length > 0 && (
                    <section aria-label={SOH_COPY.comingSoon}>
                      <h2 className={`${heading} text-lg font-bold mb-4`}>{SOH_COPY.comingSoon}</h2>
                      <div className={grid(soon.length)}>{soon.map((s) => <StoryCard key={s.id} story={s} />)}</div>
                    </section>
                  )}
                  {!all.length && !soon.length && published.length === 0 && <p className="py-8 text-sm text-white/70">No stories in {filter} yet.</p>}
                </>
              )}
            </>
          )}
        </div>
      </div>
    </AppLayout>
  );
};

export default SohStories;
