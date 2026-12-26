import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clapperboard, Info, Music, Play, Search } from "lucide-react";
import AppLayout from "@/components/layout/AppLayout";
import StoryCard from "@/components/soh/StoryCard";
import StoryRow from "@/components/soh/StoryRow";
import { useStoryPlayer } from "@/components/soh/StoryPlayer";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getSetting } from "@/lib/siteSettings";
import { SEARCH_DEBOUNCE_MS } from "@/lib/contentSearch";
import {
  SOH_COPY, SOH_QUERY_KEY, SOH_SETTING_KEYS, fetchSohStories, formatStoryDuration, heroSlides, listedStories, readStoryProgress,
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
  const { data: slideIds } = useQuery({ queryKey: ["soh-hero-slides"], queryFn: () => getSetting<string[]>(SOH_SETTING_KEYS.heroSlides) });
  const { data: categories = [] } = useQuery({
    queryKey: ["video-filter-categories"],
    queryFn: async () => (await supabase.from("categories").select("id,name")).data || [],
  });

  const stories = useMemo(() => listedStories(data || []), [data]);
  const published = useMemo(() => sortStoriesByTitle(stories.filter((s) => s.status === "published")), [stories]);
  const comingSoon = useMemo(() => sortStoriesByTitle(stories.filter((s) => s.status === "coming_soon")), [stories]);
  const slides = useMemo(() => heroSlides(stories, slideIds, featuredId), [stories, slideIds, featuredId]);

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
  const chipActive = filter !== "All";
  const chipList = filter === "Z-A" ? sortStoriesByTitle(stories, true) : filter === "A-Z" ? sortStoriesByTitle(stories) : sortStoriesByTitle(stories.filter((s) => s.song?.category_id === catId));
  const categoryRows = categories
    .map((c) => ({ ...c, list: published.filter((s) => s.song?.category_id === c.id) }))
    .filter((c) => c.list.length > 0).sort((a, b) => a.name.localeCompare(b.name));

  const [progress, setProgress] = useState(readStoryProgress);
  useEffect(() => {
    const sync = () => setProgress(readStoryProgress());
    window.addEventListener("soh-story-progress", sync);
    return () => window.removeEventListener("soh-story-progress", sync);
  }, []);
  const continueWatching = published.filter((s) => progress[s.id]).sort((a, b) => progress[b.id].at - progress[a.id].at);

  // Hero slides: the admin's stories, advancing on their own unless hovered, focused or motion is reduced.
  const [slide, setSlide] = useState(0);
  const [held, setHeld] = useState(false);
  const index = slides.length ? slide % slides.length : 0;
  const hero = slides[index];
  useEffect(() => {
    if (slides.length < 2 || held || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => setSlide((n) => (n + 1) % slides.length), 9000);
    return () => clearInterval(t);
  }, [slides.length, held]);
  // Desktop only: the trailer fades in, muted, behind the hero after two seconds.
  const [heroVideo, setHeroVideo] = useState(false);
  useEffect(() => {
    setHeroVideo(false);
    if (!hero?.trailer_url || /youtu/.test(hero.trailer_url)) return;
    if (!window.matchMedia("(min-width: 1024px)").matches || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setTimeout(() => setHeroVideo(true), 2000);
    return () => clearTimeout(t);
  }, [hero?.id, hero?.trailer_url]);

  const grid = "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4";
  const heroAction = hero ? storyAction(hero) : "details";
  const heroPoster = hero ? storyPoster(hero) : null;
  const ghost = "rounded-md px-5 h-11 bg-white/20 text-white hover:bg-white/30 font-semibold";
  const solid = "rounded-md px-6 h-11 gradient-gold text-primary-foreground font-semibold";

  return (
    <AppLayout>
      <div className="soh-backdrop min-h-full text-white pb-32 overflow-x-hidden">
        <header className="px-4 md:px-10 pt-5 pb-3">
          <h1 className={`${heading} text-xl sm:text-2xl font-bold`} aria-label={SOH_COPY.featureSpoken}>{SOH_COPY.feature}</h1>
          <p className="text-xs sm:text-sm text-white/70">Short films that bring every song to life</p>
        </header>

        {isLoading ? (
          <div aria-busy="true" aria-label="Loading stories" className="px-4 md:px-10">
            <div className="w-full aspect-video md:aspect-[21/9] rounded-lg bg-white/5 animate-pulse" />
            <div className="mt-8 flex gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="w-[46%] md:w-[23.5%] aspect-video rounded-md bg-white/5 animate-pulse" />)}</div>
          </div>
        ) : isError ? (
          <div className="py-20 text-center px-4">
            <p className="text-sm text-white/80 mb-4">{navigator.onLine === false ? SOH_COPY.offline : "SOH Stories couldn't be loaded. Check your connection and try again."}</p>
            <Button className="gradient-gold text-primary-foreground" onClick={() => refetch()}>Retry</Button>
          </div>
        ) : !stories.length ? (
          <div className="py-20 text-center flex flex-col items-center gap-4 px-4">
            <Clapperboard className="w-10 h-10 text-[#E4D5B3]/60" aria-hidden />
            <p className={`${heading} text-lg`}>{SOH_COPY.empty}</p>
            <Button asChild className="gradient-gold text-primary-foreground"><Link to="/videos">Watch videos</Link></Button>
          </div>
        ) : (
          <>
            {hero && (
              <section aria-label="Featured story" aria-roledescription="carousel" className="relative group/hero"
                onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocusCapture={() => setHeld(true)} onBlurCapture={() => setHeld(false)}>
                <div className="relative aspect-video md:aspect-auto md:h-[min(72vh,640px)] overflow-hidden">
                  {heroPoster && <img key={`b-${hero.id}`} src={heroPoster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover blur-2xl scale-110 opacity-60" />}
                  {heroPoster && <img key={hero.id} src={heroPoster} alt={`${hero.title} poster`} className="absolute inset-0 w-full h-full object-contain md:object-right soh-fade-in" />}
                  {heroVideo && hero.trailer_url && (
                    <video key={`v-${hero.id}`} src={hero.trailer_url} muted autoPlay loop playsInline aria-hidden
                      className="absolute inset-0 w-full h-full object-contain md:object-right bg-black soh-fade-in" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#02091B] via-[#02091B]/25 to-transparent" />
                  <div className="absolute inset-0 hidden md:block bg-gradient-to-r from-[#02091B] via-[#02091B]/70 to-transparent" />
                </div>
                <div key={`t-${hero.id}`} className="relative md:absolute md:left-0 md:bottom-[12%] md:max-w-[46%] px-4 md:px-10 -mt-12 md:mt-0 soh-fade-in">
                  <p className="text-[11px] tracking-[0.22em] uppercase text-gold">{hero.status === "published" ? SOH_COPY.badge : SOH_COPY.comingSoon}</p>
                  <h2 className={`${heading} text-3xl sm:text-4xl lg:text-6xl font-black mt-1 text-balance`}>{hero.title}</h2>
                  {hero.logline && <p className="mt-3 text-sm sm:text-base lg:text-lg text-white/90">{hero.logline}</p>}
                  <p className="mt-2 text-xs sm:text-sm text-white/70">
                    {[formatStoryDuration(hero.duration_seconds), hero.song && `From the song ${hero.song.title}`].filter(Boolean).join(" · ")}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {heroAction === "film" && (
                      <Button className={solid} disabled={!accessResolved} onClick={() => watch(hero, { list: published })}>
                        <Play className="w-5 h-5 mr-1.5" fill="currentColor" aria-hidden />{SOH_COPY.watchStory}
                      </Button>
                    )}
                    {hero.trailer_url && (
                      <Button onClick={() => watchTrailer(hero)} className={heroAction === "film" ? ghost : solid}>
                        <Play className="w-5 h-5 mr-1.5" fill="currentColor" aria-hidden />{SOH_COPY.watchTrailer}
                      </Button>
                    )}
                    <Button asChild className={ghost}><Link to={`/soh-stories/${hero.id}`}><Info className="w-5 h-5 mr-1.5" aria-hidden />More info</Link></Button>
                    <Button onClick={() => playStorySong(hero)} className={ghost}><Music className="w-5 h-5 mr-1.5" aria-hidden />{SOH_COPY.playSong}</Button>
                  </div>
                </div>
                {hero.content_note && (
                  <p className="hidden md:block absolute right-0 bottom-[14%] border-l-2 border-white/70 bg-black/50 pl-3 pr-10 py-1.5 text-sm text-white/90">{hero.content_note}</p>
                )}
                {slides.length > 1 && (
                  <>
                    <button type="button" aria-label="Previous story" onClick={() => setSlide((index - 1 + slides.length) % slides.length)}
                      className="hidden md:flex absolute left-0 top-0 bottom-0 w-10 items-center justify-center text-white opacity-0 group-hover/hero:opacity-100 focus-visible:opacity-100 hover:bg-black/40 transition-opacity"><ChevronLeft className="w-7 h-7" /></button>
                    <button type="button" aria-label="Next story" onClick={() => setSlide((index + 1) % slides.length)}
                      className="hidden md:flex absolute right-0 top-0 bottom-0 w-10 items-center justify-center text-white opacity-0 group-hover/hero:opacity-100 focus-visible:opacity-100 hover:bg-black/40 transition-opacity"><ChevronRight className="w-7 h-7" /></button>
                    <div className="flex justify-center md:justify-end gap-1.5 px-4 md:px-10 mt-4 md:mt-0 md:absolute md:right-0 md:bottom-5">
                      {slides.map((s, i) => (
                        <button key={s.id} type="button" aria-label={`Show ${s.title}`} aria-current={i === index} onClick={() => setSlide(i)}
                          className="h-6 flex items-center"><span className={`block h-0.5 rounded-full transition-all ${i === index ? "w-6 bg-[#E4D5B3]" : "w-3 bg-white/40"}`} /></button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}

            <div className="px-4 md:px-10 mt-6">
              <div className="relative max-w-xl">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/60" aria-hidden />
                <input value={search} onChange={(e) => setParam("q", e.target.value)} placeholder="Search by story or song title…" aria-label="Search SOH Stories"
                  className="w-full bg-white/5 backdrop-blur-xl border border-white/15 rounded-md pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-[#E4D5B3]/50" />
              </div>
              {!searchActive && (
                <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 mt-3 pb-1" role="group" aria-label="Filter stories">
                  {CHIPS.map((f) => (
                    <button key={f} onClick={() => setParam("filter", f)} aria-pressed={filter === f}
                      className={`flex-shrink-0 min-h-[36px] px-4 py-2 rounded-full text-xs font-semibold border transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        filter === f ? "gradient-gold text-primary-foreground border-transparent" : "bg-white/5 text-white border-white/15 hover:border-[#E4D5B3]/50"}`}>
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {searchActive ? (
              <section aria-live="polite" className="px-4 md:px-10 mt-6">
                <h2 className={`${heading} text-lg font-bold mb-4`}>Results</h2>
                {matched && matched.length ? (
                  <div className={grid}>{matched.map((s) => <StoryCard key={s.id} story={s} list={matched} query={q} />)}</div>
                ) : searching || debounced !== q ? (
                  <div className={grid}>{[0, 1].map((i) => <div key={i} className="aspect-video rounded-2xl bg-white/5 animate-pulse" />)}</div>
                ) : <p className="py-10 text-center text-sm text-white/80">{SOH_COPY.noMatch}</p>}
              </section>
            ) : chipActive ? (
              <section className="px-4 md:px-10 mt-6" aria-label={filter}>
                <h2 className={`${heading} text-lg font-bold mb-4`}>{filter}</h2>
                {chipList.length ? <div className={grid}>{chipList.map((s) => <StoryCard key={s.id} story={s} list={chipList} />)}</div>
                  : <p className="py-8 text-sm text-white/70">No stories in {filter} yet.</p>}
              </section>
            ) : (
              <div className="mt-8 space-y-9">
                <StoryRow title="Continue watching" stories={continueWatching} progress={progress} />
                <StoryRow title="All stories" stories={published} />
                <StoryRow title={SOH_COPY.comingSoon} stories={comingSoon} />
                {categoryRows.length > 1 && categoryRows.map((c) => <StoryRow key={c.id} title={c.name} stories={c.list} />)}
              </div>
            )}
          </>
        )}
      </div>
    </AppLayout>
  );
};

export default SohStories;
