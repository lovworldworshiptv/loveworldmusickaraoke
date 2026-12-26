import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clapperboard } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useFeatures } from "@/contexts/FeatureContext";
import { SEARCH_DEBOUNCE_MS } from "@/lib/contentSearch";
import Highlight from "@/components/search/Highlight";
import { SOH_COPY, formatStoryDuration, searchSohStories } from "@/lib/sohStories";

interface Props { query: string; onOpen?: (path: string) => void; onCount?: (n: number) => void }

/** "SOH Stories" group in app search (typed and voice): matches a story title or its song title. */
const SohStoriesSearchGroup = ({ query, onOpen, onCount }: Props) => {
  const navigate = useNavigate();
  const { enabled } = useFeatures();
  const visible = enabled("sohStories");
  const [q, setQ] = useState(query.trim());
  useEffect(() => { const t = setTimeout(() => setQ(query.trim()), SEARCH_DEBOUNCE_MS); return () => clearTimeout(t); }, [query]);
  const { data = [] } = useQuery({
    queryKey: ["soh-search", q], enabled: visible && navigator.onLine !== false && q.length >= 2, staleTime: 60_000,
    queryFn: () => searchSohStories(q, 6).catch(() => []),
  });
  const hits = visible && query.trim() === q && q.length >= 2 ? data : [];
  useEffect(() => { onCount?.(hits.length); }, [hits.length, onCount]);
  if (!hits.length) return null;
  return (
    <section aria-label="SOH Stories results">
      <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground font-semibold px-3 pt-4 pb-1.5" aria-label={SOH_COPY.featureSpoken}>{SOH_COPY.feature}</p>
      {hits.map((h) => {
        const poster = h.poster_url || h.song_cover_url;
        return (
          <button key={h.id} type="button" onClick={() => (onOpen || navigate)(`/soh-stories/${h.id}`)}
            className="group flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 w-full px-3 py-2.5 rounded-xl text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold">
            <div className="relative w-full sm:w-28 aspect-video rounded-xl bg-muted overflow-hidden flex-shrink-0 flex items-center justify-center">
              {poster ? <img src={poster} alt="" className="w-full h-full object-cover" /> : <Clapperboard className="w-4 h-4 text-muted-foreground" aria-hidden />}
              {formatStoryDuration(h.duration_seconds) && <span className="absolute bottom-1 right-1 text-[10px] bg-background/65 text-foreground px-1 rounded">{formatStoryDuration(h.duration_seconds)}</span>}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground line-clamp-2"><Highlight text={h.title} query={query} /></p>
              <p className="text-xs text-foreground line-clamp-1">From <Highlight text={h.song_title} query={query} /> · {h.song_artist}</p>
              <p className="text-[11px] text-gold">{h.status === "published" ? SOH_COPY.badge : SOH_COPY.comingSoon}</p>
            </div>
          </button>
        );
      })}
    </section>
  );
};

export default SohStoriesSearchGroup;
