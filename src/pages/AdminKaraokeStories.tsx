import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useNavigate } from "react-router-dom";
import AppLayout from "@/components/layout/AppLayout";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { FEATURES, type FeatureId } from "@/lib/featureFlags";
import { useFeatures } from "@/contexts/FeatureContext";
import { recapPeriod, wrapPeriodError } from "@/lib/listeningRecap";

const AdminKaraokeStories = () => {
  const { isAdmin, loading: adminLoading } = useIsAdmin();
  const navigate = useNavigate();
  const { values, loading, refresh } = useFeatures();
  const [saving, setSaving] = useState<FeatureId | null>(null);
  const [period, setPeriod] = useState({ start: "", end: "" });
  const [periodLoading, setPeriodLoading] = useState(true);
  const [periodSaving, setPeriodSaving] = useState(false);

  useEffect(() => { if (!adminLoading && !isAdmin) navigate("/"); }, [adminLoading, isAdmin, navigate]);

  useEffect(() => {
    if (adminLoading || !isAdmin) return;
    let active = true;
    supabase.from("app_settings").select("key,value").in("key", ["my_wrap_start_date", "my_wrap_end_date"])
      .then(({ data, error }) => {
        if (!active) return;
        if (error) toast.error("Could not load the Wrap period");
        else setPeriod({
          start: String(data?.find(row => row.key === "my_wrap_start_date")?.value ?? ""),
          end: String(data?.find(row => row.key === "my_wrap_end_date")?.value ?? ""),
        });
        setPeriodLoading(false);
      });
    return () => { active = false; };
  }, [adminLoading, isAdmin]);

  const toggle = async (id: FeatureId, key: string, value: boolean) => {
    if (!isAdmin || saving) return;
    setSaving(id);
    const { error } = await supabase.from("app_settings").upsert({ key, value, updated_at: new Date().toISOString() });
    if (error) toast.error("Could not update setting");
    else { await refresh(); toast.success("Setting updated"); }
    setSaving(null);
  };

  const savePeriod = async () => {
    const validation = wrapPeriodError(period.start, period.end);
    if (validation) { toast.error(validation); return; }
    setPeriodSaving(true);
    const updated_at = new Date().toISOString();
    const { error } = await supabase.from("app_settings").upsert([
      { key: "my_wrap_start_date", value: period.start, updated_at },
      { key: "my_wrap_end_date", value: period.end, updated_at },
    ]);
    if (error) toast.error("Could not save the Wrap period");
    else toast.success("Wrap period saved");
    setPeriodSaving(false);
  };

  if (adminLoading || !isAdmin) return null;
  return <AppLayout>
    <div className="px-4 lg:px-6 pt-6 pb-24 max-w-2xl mx-auto space-y-6 animate-fade-in-up">
      <div>
        <h1 className="text-2xl font-serif font-bold text-foreground">Feature Toggles</h1>
        <p className="text-sm text-muted-foreground mt-1">Switch listener features off without deleting their content or admin controls.</p>
      </div>
      {loading ? <p role="status">Loading…</p> : ["Playback", "Experiences", "Explore"].map((group) => <section key={group}>
        <h2 className="text-lg font-semibold text-foreground mb-2">{group}</h2>
        <div className="divide-y divide-border">
          {FEATURES.filter((f) => f.group === group).map((f) => <div key={f.id} className="flex items-center justify-between gap-4 py-4">
            <Label htmlFor={`feature-${f.id}`} className="text-sm text-foreground">{f.label}</Label>
            <Switch id={`feature-${f.id}`} checked={values[f.id] !== false} disabled={saving !== null} onCheckedChange={(value) => toggle(f.id, f.key, value)} />
          </div>)}
        </div>
      </section>)}

      <section className="glass-card rounded-2xl p-4 sm:p-5 space-y-4" aria-labelledby="wrap-period-title">
        <div>
          <h2 id="wrap-period-title" className="text-lg font-serif font-bold text-foreground">My 2026 Wrap period</h2>
          <p className="text-sm text-muted-foreground mt-1">Choose which plays and games count. Leave both dates blank for the current calendar year.</p>
        </div>
        {periodLoading ? <p role="status" className="text-sm text-muted-foreground">Loading Wrap dates…</p> : <>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="wrap-start-date">Start date</Label>
              <Input id="wrap-start-date" type="date" value={period.start} max={period.end || undefined} onChange={event => setPeriod(previous => ({ ...previous, start: event.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="wrap-end-date">End date</Label>
              <Input id="wrap-end-date" type="date" value={period.end} min={period.start || undefined} onChange={event => setPeriod(previous => ({ ...previous, end: event.target.value }))} />
            </div>
          </div>
          <p className="text-sm text-recap-teal" aria-live="polite">{recapPeriod({ period_start: period.start || null, period_end: period.end || null })}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={savePeriod} disabled={periodSaving || Boolean(wrapPeriodError(period.start, period.end))}>{periodSaving ? "Saving…" : "Save Wrap period"}</Button>
            <Button variant="outline" onClick={() => setPeriod({ start: "", end: "" })} disabled={periodSaving || (!period.start && !period.end)}>Use current year</Button>
          </div>
        </>}
      </section>
    </div>
  </AppLayout>;
};
export default AdminKaraokeStories;
