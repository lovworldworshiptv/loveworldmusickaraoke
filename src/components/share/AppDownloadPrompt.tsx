import { useLocation } from "react-router-dom";
import { isMedianApp } from "@/lib/median";
import { logAppDownloadClick } from "@/lib/acquisitionAnalytics";

export const APP_DOWNLOAD_URL = "https://web.lwappstore.com/share/lW-APP-Y26-OO1356";

/** Inline header capsule for website visitors; never covers page content. */
const AppDownloadPrompt = () => {
  const location = useLocation();
  const show = !isMedianApp()
    && !window.matchMedia?.("(display-mode: standalone)").matches
    && !location.pathname.startsWith("/admin");

  if (!show) return null;
  return (
    <a href={APP_DOWNLOAD_URL} target="_blank" rel="noopener noreferrer"
      onClick={() => logAppDownloadClick("header_capsule")}
      className="min-h-11 px-3 flex items-center shrink-0 rounded-full gradient-gold text-primary-foreground text-[11px] sm:text-xs font-bold whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      title="Get the app for the best experience">GET APP</a>
  );
};

export default AppDownloadPrompt;
