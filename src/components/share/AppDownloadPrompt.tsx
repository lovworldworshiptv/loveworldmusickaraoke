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
      className="min-h-11 flex items-center shrink-0 rounded-full group focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
      title="Get the app for the best experience">
      <span className="inline-flex items-center rounded-full border border-gold/45 bg-gold/10 px-2.5 py-1.5 text-[10px] font-semibold tracking-wide text-gold transition-colors duration-200 group-hover:bg-gold/20 group-hover:border-gold/70 group-active:bg-gold/25">GET APP</span>
    </a>
  );
};

export default AppDownloadPrompt;
