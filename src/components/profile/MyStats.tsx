import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Headphones, Heart, Download, Mic, Gamepad2, ListMusic, Sparkles, ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useFeatures } from "@/contexts/FeatureContext";
const ListeningRecap = lazy(() => import("./ListeningRecap"));

/** Personal listening statistics, stored on the account so they follow the user to any device. */
const MyStats = ({ userId }: { userId: string }) => {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  const [params, setParams] = useSearchParams();
  const { enabled, loading: featuresLoading } = useFeatures();
  const wrapEnabled = !featuresLoading && enabled("wrap");
  const openWrap = () => { const next = new URLSearchParams(params); next.set("wrap", "summary"); setParams(next); };
  const closeWrap = () => { const next = new URLSearchParams(params); next.delete("wrap"); next.delete("wrapShape"); setParams(next, { replace: true }); };

  useEffect(() => {
    const count = (table: "recently_played" | "favorites" | "downloads" | "karaoke_recordings" | "game_sessions" | "playlists") =>
      supabase.from(table).select("id", { count: "exact", head: true }).eq("user_id", userId).then((r) => r.count ?? 0);
    Promise.all([count("recently_played"), count("favorites"), count("downloads"), count("karaoke_recordings"), count("game_sessions"), count("playlists")])
      .then(([plays, favs, dls, karaoke, games, playlists]) => setStats({ plays, favs, dls, karaoke, games, playlists }))
      .catch(() => setStats(null));
  }, [userId]);

  const items = [
    { label: "Plays", value: stats?.plays, icon: Headphones },
    { label: "Favorites", value: stats?.favs, icon: Heart },
    { label: "Downloads", value: stats?.dls, icon: Download },
    { label: "Karaoke", value: stats?.karaoke, icon: Mic },
    { label: "Games", value: stats?.games, icon: Gamepad2 },
    { label: "Playlists", value: stats?.playlists, icon: ListMusic },
  ];
  return (
    <div className="glass-card p-4 mb-6">
      <h3 className="text-sm font-semibold text-foreground mb-3">My Stats & Activity</h3>
      <div className="grid grid-cols-3 gap-2">
        {items.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-xl bg-muted/40 p-3 text-center">
            <Icon className="w-4 h-4 mx-auto text-gold mb-1" />
            <p className="text-lg font-bold text-foreground">{value ?? "—"}</p>
            <p className="text-[11px] text-muted-foreground">{label}</p>
          </div>
        ))}
      </div>
      {wrapEnabled && <Button variant="ghost" onClick={openWrap} className="mt-4 h-auto min-h-20 w-full justify-between gap-4 rounded-xl bg-[image:var(--recap-wash)] text-recap-pearl border border-recap-teal/30 p-4 hover:bg-recap-ink hover:text-recap-pearl whitespace-normal text-left">
        <span className="flex items-center gap-3 min-w-0"><Sparkles className="text-recap-gold shrink-0" aria-hidden="true" /><span><span className="block text-lg font-extrabold">My 2026 Wrap</span><span className="block text-xs text-recap-teal mt-1">Your songs. Your moments. Your year.</span></span></span><ArrowUpRight aria-hidden="true" />
      </Button>}
      {wrapEnabled && params.has("wrap") && <Suspense fallback={<p role="status" className="mt-3 text-sm">Opening your wrap…</p>}><ListeningRecap key={userId} userId={userId} onClose={closeWrap} /></Suspense>}
    </div>
  );
};

export default MyStats;
