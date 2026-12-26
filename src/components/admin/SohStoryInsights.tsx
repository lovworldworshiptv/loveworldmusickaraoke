import { useQuery } from "@tanstack/react-query";
import { Clapperboard } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface Stats { total_plays: number; viewers: number; stories: number; coming_soon: number; locked_taps: number; trailer_plays: number; top: { id: string; title: string; song_title: string; plays: number }[] }

/** SOH Stories figures, kept apart from song, karaoke and video totals. */
const SohStoryInsights = ({ days }: { days: number | null }) => {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin-soh-stats", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_soh_story_stats", { p_days: days as number });
      if (error) throw error;
      return data as unknown as Stats;
    },
  });
  const n = (v?: number) => (v ?? 0).toLocaleString();
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 mb-3"><Clapperboard className="w-4 h-4 text-gold" aria-hidden /><h2 className="font-semibold text-foreground">SOH Stories</h2></div>
      {isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading…</p> : isError || !data ? <p className="text-sm text-muted-foreground">SOH Stories figures couldn't be loaded.</p> : (
        <>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[["Story plays", data.total_plays], ["Viewers", data.viewers], ["Trailer plays", data.trailer_plays], ["Locked taps (free members)", data.locked_taps]].map(([label, value]) => (
              <div key={label as string} className="rounded-xl bg-muted/40 p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-xl font-bold text-foreground tabular-nums">{n(value as number)}</dd></div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">{n(data.stories)} published · {n(data.coming_soon)} coming soon</p>
          <h3 className="mt-4 mb-2 text-sm font-semibold text-foreground">Top stories</h3>
          {data.top.length ? <ol className="space-y-1.5">{data.top.map((t, i) => (
            <li key={t.id} className="flex items-center justify-between gap-3 text-sm"><span className="min-w-0 truncate text-foreground">{i + 1}. {t.title} <span className="text-muted-foreground">· {t.song_title}</span></span><span className="tabular-nums text-foreground">{n(t.plays)}</span></li>
          ))}</ol> : <p className="text-sm text-muted-foreground">No story plays in this period yet.</p>}
        </>
      )}
    </div>
  );
};

export default SohStoryInsights;
