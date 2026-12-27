import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import artwork from "@/assets/music-app-update.asset.json";
import { isMedianApp, openExternal } from "@/lib/median";
import { supabase } from "@/integrations/supabase/client";
import { APP_UPDATE_KEY, UPDATED_STORAGE_KEY, shouldShowUpdate, type AppUpdateNotice } from "@/lib/appUpdate";

const readUpdated = () => { try { return localStorage.getItem(UPDATED_STORAGE_KEY); } catch { return null; } };

/** Native releases are dismissed only when the installed build reaches the target. */
const AppUpdatePrompt = () => {
  const [notice, setNotice] = useState<AppUpdateNotice | null>(null);
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [installedBuild, setInstalledBuild] = useState<number | null>(null);

  useEffect(() => {
    const readBuild = async () => {
      const bridge = (window as unknown as { median?: { deviceInfo?: () => Promise<{ platform?: string; appBuild?: string | number }> }; gonative?: { deviceInfo?: () => Promise<{ platform?: string; appBuild?: string | number }> } });
      try {
        const info = await (bridge.median ?? bridge.gonative)?.deviceInfo?.();
        const code = Number(info?.appBuild);
        setInstalledBuild(info?.platform === "android" && Number.isInteger(code) && code > 0 ? code : null);
      } catch { setInstalledBuild(null); }
    };
    const onVisible = () => { if (document.visibilityState === "visible") { setLater(false); void readBuild(); } };
    void readBuild();
    document.addEventListener("median_ready", readBuild);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", readBuild);
    return () => {
      document.removeEventListener("median_ready", readBuild);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", readBuild);
    };
  }, []);

  useEffect(() => {
    if (window.location.pathname.startsWith("/admin")) return;
    const load = async () => {
      const { data } = await supabase.from("app_settings").select("value").eq("key", APP_UPDATE_KEY).maybeSingle();
      setNotice((data?.value as AppUpdateNotice) ?? null);
    };
    load();
    const id = setInterval(load, 10 * 60 * 1000);
    const onVis = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, []);

  if (later || !shouldShowUpdate(notice, readUpdated(), installedBuild) || !notice) return null;

  const update = async () => {
    if (updating) return;
    const url = notice.url?.trim();
    if (url && /^https?:\/\//i.test(url)) {
      if (isMedianApp()) openExternal(url);
      else window.open(url, "_blank", "noopener,noreferrer");
      setLater(true);
      return;
    }
    // Store clicks never prove a native installation was updated.
    if (notice.latestVersionCode != null) return;
    try { localStorage.setItem(UPDATED_STORAGE_KEY, notice.version!.trim()); } catch { /* ignore */ }
    setUpdating(true);
    try {
      const regs = await navigator.serviceWorker?.getRegistrations?.();
      await Promise.all((regs || []).map((r) => r.update().catch(() => undefined)));
      const keys = await caches?.keys?.();
      await Promise.all((keys || []).map((k) => caches.delete(k)));
    } catch { /* ignore */ }
    window.location.reload();
  };

  return (
    <div className="fixed inset-0 z-[130] flex items-center justify-center bg-background/80 backdrop-blur-sm p-4 motion-safe:animate-in motion-safe:fade-in">
      <div role="alertdialog" aria-modal="true" aria-labelledby="update-title" aria-describedby="update-msg"
        className="glass-card w-full max-w-sm max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-3xl text-center shadow-2xl border border-primary/20">
        <img src={notice.imageUrl || artwork.url} alt="" className="w-full aspect-video object-cover rounded-t-3xl" />
        <div className="p-6">
        <h2 id="update-title" className="text-2xl font-serif font-bold text-foreground">{notice.title || "A new update is available"}</h2>
        <p id="update-msg" className="mt-2 text-sm text-muted-foreground whitespace-pre-line">
          {notice.message || "Update Loveworld Music+ to get the latest features and fixes."}
        </p>
        <button onClick={update} autoFocus disabled={updating} aria-busy={updating}
          className="mt-5 w-full rounded-full gradient-gold py-3 text-sm font-semibold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-80">
          {updating ? "Updating…" : notice.buttonLabel || "Update now"}
          <RefreshCw aria-hidden="true" className="inline-block ml-2 h-4 w-4" />
        </button>
        <button onClick={() => setLater(true)} className="mt-2 min-h-[44px] w-full py-2 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring rounded-full">
          Later
        </button>
        </div>
      </div>
    </div>
  );
};

export default AppUpdatePrompt;
