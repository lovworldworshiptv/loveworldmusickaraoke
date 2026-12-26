import { useQuery } from "@tanstack/react-query";
import SeeAll from "./SeeAll";
import StoryCard from "@/components/soh/StoryCard";
import { useHomeState } from "@/lib/homeMemory";
import { useSetting } from "@/lib/siteSettings";
import { useEffect } from "react";
import { SOH_COPY, SOH_QUERY_KEY, SOH_SETTING_KEYS, fetchSohStories, listedStories, railOrder, type SohStory } from "@/lib/sohStories";

/** Home rail above "Music Videos For You": same card sizes on phone, tablet and desktop. */
const SohStoriesRail = () => {
  const [remembered, setRemembered] = useHomeState<SohStory[]>("rail:soh_stories", []);
  const curated = useSetting<string[]>(SOH_SETTING_KEYS.curated);
  const { data } = useQuery({ queryKey: SOH_QUERY_KEY, queryFn: fetchSohStories, staleTime: 5 * 60_000 });
  useEffect(() => { if (data) setRemembered(railOrder(listedStories(data), curated).slice(0, 12)); }, [data, curated]); // eslint-disable-line react-hooks/exhaustive-deps
  const stories = remembered;
  if (!stories.length) return null;

  return (
    <section className="px-4 lg:px-6 mt-8" aria-label={SOH_COPY.featureSpoken}>
      <div className="flex items-end justify-between gap-3 mb-4"><div>
        <p className="text-[11px] uppercase tracking-[0.2em] text-gold/80">{SOH_COPY.homeEyebrow}</p>
        <h3 className="text-xl font-serif font-bold text-foreground">{SOH_COPY.homeTitle}</h3>
      </div><SeeAll to="/soh-stories" /></div>
      <div className="flex gap-3 overflow-x-auto scrollbar-hide snap-x snap-mandatory pb-2 touch-pan-x overscroll-x-contain">
        {stories.map((s, i) => (
          <StoryCard key={s.id} story={s} list={stories} frame="rail" eager={i < 3}
            className="snap-start flex-shrink-0 w-[calc(80%-0.6rem)] md:w-[calc(44.4%_-_0.4rem)] lg:w-[29.6%]" />
        ))}
      </div>
    </section>
  );
};

export default SohStoriesRail;
