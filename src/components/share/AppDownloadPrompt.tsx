import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { isMedianApp } from "@/lib/median";
import { logAppDownloadClick } from "@/lib/acquisitionAnalytics";

export const APP_DOWNLOAD_URL = "https://web.lwappstore.com/share/lW-APP-Y26-OO1356";

/** Visitors on the website (not inside the installed app) are invited to download the app. */
const AppDownloadPrompt = () => {
  const location = useLocation();
  const [dismissedPage, setDismissedPage] = useState<string | null>(null);
  // Dismiss only this visit to this page, never suppress future shared links for a week.
  const show = !isMedianApp()
    && !window.matchMedia?.("(display-mode: standalone)").matches
    && !location.pathname.startsWith("/admin")
    && dismissedPage !== location.key;
  const dismiss = () => setDismissedPage(location.key);

  // Lets pages with top-corner buttons (artist page) move them below the banner on phones.
  useEffect(() => {
    const root = document.documentElement;
    if (show) root.style.setProperty("--app-banner-h", "5rem"); else root.style.removeProperty("--app-banner-h");
    return () => { root.style.removeProperty("--app-banner-h"); };
  }, [show]);

  if (!show) return null;
  return (
    <div role="region" aria-label="Get the app"
      className="fixed left-3 right-3 top-[calc(env(safe-area-inset-top)+0.75rem)] md:top-3 z-[120] mx-auto max-w-md glass-card rounded-2xl p-3 flex items-center gap-2 sm:gap-3 shadow-lg">
      <div className="hidden sm:flex w-10 h-10 rounded-xl gradient-gold items-center justify-center shrink-0">
        <Download className="w-5 h-5 text-primary-foreground" aria-hidden="true" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-foreground">Loveworld Music+</p>
        <p className="text-xs text-muted-foreground">Get the app for the best experience.</p>
      </div>
      <a href={APP_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer" onClick={() => { logAppDownloadClick("download_banner"); dismiss(); }}
        className="min-h-11 px-3 flex items-center shrink-0 rounded-full gradient-gold text-primary-foreground text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">GET APP</a>
      <button onClick={dismiss} aria-label="Close app prompt" className="h-11 w-11 shrink-0 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"><X className="w-4 h-4" aria-hidden="true" /></button>
    </div>
  );
};

export default AppDownloadPrompt;
