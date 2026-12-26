import { useNavigate, useLocation } from "react-router-dom";
import { ChevronLeft, Search, Crown } from "lucide-react";
import logo from "@/assets/logo.png";
import NotificationCenter from "@/components/notifications/NotificationCenter";
import ProfileMenu from "@/components/layout/ProfileMenu";
import AppDownloadPrompt from "@/components/share/AppDownloadPrompt";
import GlobalSearch from "@/components/search/GlobalSearch";
import { useAuth } from "@/contexts/AuthContext";
import { useIsFreeUser } from "@/hooks/useIsFreeUser";
import { useState } from "react";

interface TopNavbarProps {
  desktopSidebarCollapsed?: boolean;
}

const TopNavbar = ({ desktopSidebarCollapsed = false }: TopNavbarProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const isHome = location.pathname === "/";
  const { username } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);
  // Free listeners only: Premium and trial accounts never see the stripe.
  const isFreeUser = useIsFreeUser();

  return (
    <>
    <header className={`sticky top-0 z-40 glass border-b border-border px-3 sm:px-4 py-2 flex items-center justify-between gap-2 transition-[margin] duration-300 ${desktopSidebarCollapsed ? "lg:ml-20" : "lg:ml-64"}`}>
      <div className="flex items-center gap-2 min-w-0">
        {!isHome && (
          <button
            onClick={() => navigate(-1)}
            className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 hover:scale-105 hover:shadow-[0_0_14px_hsl(43_70%_53%/0.25)] transition-all duration-200 ease-out active:scale-90"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}
        {isHome ? (
          <div className="min-w-0">
            <p className="text-sm text-white tracking-wide">Welcome Esteemed</p>
            <h1 className="text-base sm:text-lg font-serif font-bold gradient-gold-text leading-tight truncate">{username}</h1>
          </div>
        ) : (
          <img src={logo} alt="Loveworld Music+" className="h-9 w-9 rounded-[10px] shadow-[0_0_14px_hsl(43_70%_53%/0.35)] lg:hidden" />
        )}
      </div>
      <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
        <AppDownloadPrompt />
        <button aria-label="Search the platform" onClick={() => setSearchOpen(true)} className="w-9 h-9 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/70 hover:scale-105 hover:shadow-[0_0_14px_hsl(43_70%_53%/0.25)] transition-all duration-200 ease-out active:scale-90">
          <Search className="w-5 h-5" />
        </button>
        <NotificationCenter />
        {isHome && <ProfileMenu />}
      </div>
    </header>
    <GlobalSearch open={searchOpen} onOpenChange={setSearchOpen} />
    {isFreeUser && (
      <button
        onClick={() => navigate("/subscription")}
        className={`sticky top-[57px] z-30 w-full flex items-center justify-center gap-2 px-4 py-2 gradient-gold text-primary-foreground text-xs font-semibold hover:opacity-90 transition-[margin,opacity] duration-300 ${desktopSidebarCollapsed ? "lg:ml-20" : "lg:ml-64"}`}
      >
        <Crown className="w-3.5 h-3.5" /> Upgrade to Premium — Unlock downloads, karaoke & more
      </button>
    )}
    </>
  );
};

export default TopNavbar;
