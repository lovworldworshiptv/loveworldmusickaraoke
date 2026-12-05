import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, Sparkles, Users, Repeat2, ChevronLeft, ChevronRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmt, rangeLabel, type RangeDays } from "@/lib/commandCentre";

type Insights = {
  generations: number; users: number; repeat_users: number; registered_users: number;
  tracked_since: string | null; matched_users: number;
  people: { user_id: string; username: string | null; avatar_url: string | null; generations: number; first_generated_at: string; last_generated_at: string }[];
};
const PAGE_SIZE = 25;
const date = (value: string) => new Date(value).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function WrapInsights({ days }: { days: RangeDays }) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search.trim()); setPage(0); }, 250);
    return () => clearTimeout(timer);
  }, [search]);
  const insights = useQuery({
    queryKey: ["admin-wrap-insights", days, query, page],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_wrap_insights", { p_days: days, p_search: query, p_offset: page * PAGE_SIZE, p_limit: PAGE_SIZE });
      if (error) throw error;
      return data as unknown as Insights;
    },
  });
  const data = insights.data;
  const metrics = data ? [
    { label: "Users who generated", value: fmt(data.users), icon: Users },
    { label: "Wraps generated", value: fmt(data.generations), icon: Sparkles },
    { label: "Returning generators", value: fmt(data.repeat_users), icon: Repeat2 },
    { label: "User participation", value: `${data.registered_users ? (data.users / data.registered_users * 100).toFixed(1) : 0}%`, icon: Users },
  ] : [];
  return <section className="space-y-5" aria-label="Wrap generation insights">
    <div className="flex items-start justify-between gap-3">
      <div><h2 className="text-xl font-semibold text-foreground">My 2026 Wrap insights</h2><p className="mt-1 text-sm text-muted-foreground">Generated Wraps · {rangeLabel(days)}</p></div>
      <Button variant="outline" size="icon" aria-label="Refresh Wrap insights" onClick={() => insights.refetch()} disabled={insights.isFetching}><RefreshCw className={insights.isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"} /></Button>
    </div>
    <p className="text-xs text-muted-foreground">{data?.tracked_since ? `Recorded since ${date(data.tracked_since)}.` : "Tracking starts with newly generated Wraps."} Previous untracked generations are unavailable. One generation per opening; switching cards or sizes does not add another.</p>
    {insights.error ? <div role="alert" className="py-8 text-center text-destructive">Wrap insights could not load. Please try refreshing.</div> : !data ? <p role="status" className="py-10 text-center text-muted-foreground">Loading Wrap insights…</p> : <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{metrics.map(({ label, value, icon: Icon }) => <div key={label} className="rounded-lg border border-border bg-card p-4"><p className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 shrink-0 text-gold" />{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-foreground">{value}</p></div>)}</div>
    </>}
    <Input value={search} onChange={e => setSearch(e.target.value)} aria-label="Search Wrap users" placeholder="Search by username" className="max-w-sm" />
    {data && !insights.error && <>
      <div className="overflow-x-auto border-y border-border"><table className="w-full min-w-[660px] text-sm"><thead className="bg-muted/30 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-3">Listener</th><th className="px-3 py-3 text-right">Generations</th><th className="px-3 py-3">First in period</th><th className="px-3 py-3">Latest generation</th></tr></thead><tbody>{data.people.map(person => <tr key={person.user_id} className="border-t border-border"><td className="px-3 py-3"><div className="flex items-center gap-3"><span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-gold">{person.avatar_url ? <img src={person.avatar_url} alt="" className="h-full w-full object-cover" /> : <Users className="h-4 w-4" />}</span><span className="break-words font-medium text-foreground">{person.username || "Listener"}</span></div></td><td className="px-3 py-3 text-right tabular-nums">{fmt(person.generations)}</td><td className="px-3 py-3 text-muted-foreground">{date(person.first_generated_at)}</td><td className="px-3 py-3 text-muted-foreground">{date(person.last_generated_at)}</td></tr>)}</tbody></table>{!data.people.length && <p className="py-10 text-center text-sm text-muted-foreground">{query ? "No matching listeners." : "No Wraps generated in this period yet."}</p>}</div>
      <div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{fmt(data.matched_users)} listeners · Page {page + 1} of {Math.max(1, Math.ceil(data.matched_users / PAGE_SIZE))}</p><div className="flex gap-2"><Button variant="outline" size="icon" aria-label="Previous Wrap users" disabled={page === 0 || insights.isFetching} onClick={() => setPage(p => p - 1)}><ChevronLeft className="h-4 w-4" /></Button><Button variant="outline" size="icon" aria-label="Next Wrap users" disabled={(page + 1) * PAGE_SIZE >= data.matched_users || insights.isFetching} onClick={() => setPage(p => p + 1)}><ChevronRight className="h-4 w-4" /></Button></div></div>
    </>}
  </section>;
}