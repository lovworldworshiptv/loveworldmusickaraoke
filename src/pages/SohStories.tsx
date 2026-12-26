import { useEffect, useMemo, useState } from "react";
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
const heading = "font-cinzel uppercase text-gold-light";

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
  const ghost = "rounded-md px-4 h-11 bg-foreground/15 text-foreground hover:bg-foreground/25 font-semibold backdrop-blur-md";
  const solid = "rounded-md px-4 h-11 bg-foreground text-background hover:bg-foreground/85 font-bold";

  return (
    <AppLayout>
      <div className="soh-backdrop soh-browse min-h-full text-foreground pb-12 overflow-x-hidden">
        <header className="px-4 md:px-10 pt-5 pb-4">
          <h1 className={`${heading} text-xl sm:text-2xl font-bold`} aria-label={SOH_COPY.featureSpoken}>{SOH_COPY.feature}</h1>
          <p className="text-xs sm:text-sm text-foreground/70">Short films that bring every song to life</p>
        </header>

        {isLoading ? (
          <div aria-busy="true" aria-label="Loading stories" className="px-4 md:px-10">
            <div className="w-full aspect-video md:aspect-[21/9] rounded-lg bg-foreground/5 animate-pulse" />
            <div className="mt-8 flex gap-3">{[0, 1, 2, 3].map((i) => <div key={i} className="w-[46%] md:w-[23.5%] aspect-video rounded-md bg-foreground/5 animate-pulse" />)}</div>
          </div>
        ) : isError ? (
          <div className="py-20 text-center px-4">
            <p className="text-sm text-foreground/80 mb-4">{navigator.onLine === false ? SOH_COPY.offline : "SOH Stories couldn't be loaded. Check your connection and try again."}</p>
            <Button className="gradient-gold text-primary-foreground" onClick={() => refetch()}>Retry</Button>
          </div>
        ) : !stories.length ? (
          <div className="py-20 text-center flex flex-col items-center gap-4 px-4">
            <Clapperboard className="w-10 h-10 text-gold-light/60" aria-hidden />
            <p className={`${heading} text-lg`}>{SOH_COPY.empty}</p>
            <Button asChild className="gradient-gold text-primary-foreground"><Link to="/videos">Watch videos</Link></Button>
          </div>
        ) : (
          <>
            <div className="soh-browse-controls px-4 md:px-10 mb-5">
              <div className="relative md:max-w-sm md:ml-auto">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-foreground/60" aria-hidden />
                <input value={search} onChange={(e) => setParam("q", e.target.value)} placeholder="Search by story or song title…" aria-label="Search SOH Stories"
                  className="w-full bg-foreground/5 backdrop-blur-xl border border-foreground/15 rounded-md pl-10 pr-4 py-2.5 text-sm text-foreground placeholder:text-foreground/50 focus:outline-none focus:ring-2 focus:ring-gold-light/50" />
              </div>
              {!searchActive && (
                <div className="flex gap-2 overflow-x-auto scrollbar-hide -mx-4 px-4 md:mx-0 md:px-0 mt-3 md:mt-0 pb-1" role="group" aria-label="Filter stories">
                  {CHIPS.map((f) => (
                    <button key={f} onClick={() => setParam("filter", f)} aria-pressed={filter === f}
                      className={`flex-shrink-0 min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold border transition-colors touch-manipulation focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold ${
                        filter === f ? "gradient-gold text-primary-foreground border-transparent" : "bg-foreground/5 text-foreground border-foreground/15 hover:border-gold-light/50"}`}>
                      {f}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {hero && !searchActive && !chipActive && (
              <section aria-label="Featured story" aria-roledescription="carousel" className="soh-feature relative group/hero mx-4 md:mx-0"
                onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)} onFocusCapture={() => setHeld(true)} onBlurCapture={() => setHeld(false)}>
                <div className="soh-feature-art absolute inset-0 overflow-hidden">
                  {heroPoster && <img key={`b-${hero.id}`} src={heroPoster} alt="" aria-hidden className="absolute inset-0 w-full h-full object-cover opacity-45" />}
                  {heroPoster && <img key={hero.id} src={heroPoster} alt={`${hero.title} poster`} className="soh-feature-poster absolute inset-0 w-full h-full object-contain md:object-right soh-fade-in" />}
                  {heroVideo && hero.trailer_url && (
                    <video key={`v-${hero.id}`} src={hero.trailer_url} muted autoPlay loop playsInline aria-hidden
                      className="absolute inset-0 w-full h-full object-contain md:object-right bg-background soh-fade-in" />
                  )}
                  <div className="soh-feature-shade absolute inset-0" />
                  <div className="soh-feature-side absolute inset-0 hidden md:block" />
                </div>
                <div key={`t-${hero.id}`} className="soh-feature-copy relative md:max-w-[58%] lg:max-w-[52%] px-4 md:px-10 soh-fade-in">
                  <p className="text-[11px] tracking-[0.22em] uppercase text-gold">{hero.status === "published" ? SOH_COPY.badge : SOH_COPY.comingSoon}</p>
                  <h2 className={`${heading} text-3xl sm:text-4xl lg:text-6xl font-black mt-1 text-balance`}>{hero.title}</h2>
                  {hero.logline && <p className="mt-3 text-sm sm:text-base lg:text-lg text-foreground/90 line-clamp-3">{hero.logline}</p>}
                  <p className="mt-2 text-xs sm:text-sm text-foreground/70">
                    {[formatStoryDuration(hero.duration_seconds), hero.song && `From the song ${hero.song.title}`].filter(Boolean).join(" · ")}
                  </p>
                  <div className="soh-feature-actions mt-4 grid grid-cols-2 gap-2 md:flex md:flex-wrap">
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
                    <Button onClick={() => playStorySong(hero)} className={`${ghost} col-span-2 soh-song-action`}><Music className="w-5 h-5 mr-1.5" aria-hidden />{SOH_COPY.playSong}</Button>
                  </div>
                </div>
                {hero.content_note && (
                  <p className="hidden md:block absolute right-0 bottom-[14%] border-l-2 border-foreground/70 bg-background/50 pl-3 pr-10 py-1.5 text-sm text-foreground/90">{hero.content_note}</p>
                )}
                {slides.length > 1 && (
                  <>
                    <button type="button" aria-label="Previous story" onClick={() => setSlide((index - 1 + slides.length) % slides.length)}
                      className="hidden md:flex absolute left-0 top-0 bottom-0 w-10 items-center justify-center text-foreground opacity-0 group-hover/hero:opacity-100 focus-visible:opacity-100 hover:bg-background/40 transition-opacity"><ChevronLeft className="w-7 h-7" /></button>
                    <button type="button" aria-label="Next story" onClick={() => setSlide((index + 1) % slides.length)}
                      className="hidden md:flex absolute right-0 top-0 bottom-0 w-10 items-center justify-center text-foreground opacity-0 group-hover/hero:opacity-100 focus-visible:opacity-100 hover:bg-background/40 transition-opacity"><ChevronRight className="w-7 h-7" /></button>
                    <div className="flex justify-center md:justify-end gap-1.5 px-4 md:px-10 mt-4 md:mt-0 md:absolute md:right-0 md:bottom-5">
                      {slides.map((s, i) => (
                        <button key={s.id} type="button" aria-label={`Show ${s.title}`} aria-current={i === index} onClick={() => setSlide(i)}
                          className="h-6 flex items-center"><span className={`block h-0.5 rounded-full transition-all ${i === index ? "w-6 bg-gold-light" : "w-3 bg-foreground/40"}`} /></button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}


            {searchActive ? (
              <section aria-live="polite" className="px-4 md:px-10 mt-6">
                <h2 className={`${heading} text-lg font-bold mb-4`}>Results</h2>
                {matched && matched.length ? (
                  <div className={grid}>{matched.map((s) => <StoryCard key={s.id} story={s} list={matched} query={q} />)}</div>
                ) : searching || debounced !== q ? (
                  <div className={grid}>{[0, 1].map((i) => <div key={i} className="aspect-video rounded-2xl bg-foreground/5 animate-pulse" />)}</div>
                ) : <p className="py-10 text-center text-sm text-foreground/80">{SOH_COPY.noMatch}</p>}
              </section>
            ) : chipActive ? (
              <section className="px-4 md:px-10 mt-6" aria-label={filter}>
                <h2 className={`${heading} text-lg font-bold mb-4`}>{filter}</h2>
                {chipList.length ? <div className={grid}>{chipList.map((s) => <StoryCard key={s.id} story={s} list={chipList} />)}</div>
                  : <p className="py-8 text-sm text-foreground/70">No stories in {filter} yet.</p>}
              </section>
            ) : (
              <div className="mt-7 space-y-7 md:space-y-9">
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
