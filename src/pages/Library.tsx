import SohStoriesSearchGroup from "@/components/search/SohStoriesSearchGroup";
import ArtistLinks from "@/components/artist/ArtistLinks";
import { useState, useEffect, memo, useCallback, useRef } from "react";
import ShareTrackButton from "@/components/share/ShareTrackButton";
import SharedSongTapToPlay from "@/components/share/SharedSongTapToPlay";
import AppLayout from "@/components/layout/AppLayout";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Search, Play, Heart, Plus, Music, ListMusic, Trash2, Shuffle, Download, Lock, Crown, WifiOff, ListPlus, ListMinus, Disc3, MoreVertical, Share2, CloudDownload } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { usePlayer, type PlayerSong } from "@/contexts/PlayerContext";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAll";
import { loadPlaylists } from "@/lib/playlistData";
import { playlistArtwork } from "@/lib/playlistArtwork";
import { PlaylistHero, PlaylistPreviewCard } from "@/components/playlist/PlaylistViews";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { toast } from "sonner";
import { SongRowSkeleton, EmptyState } from "@/components/ui/loading-skeleton";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useIsPremium } from "@/hooks/useIsPremium";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import DownloadButton from "@/components/offline/DownloadButton";
import { getDownloadedMeta, getDownloadedAudioUrl, getDownloadedInstrumentalUrl, saveDownload, removeDownload, getCloudOnlyDownloads, syncLocalDownloadsToCloud, type DownloadedTrack } from "@/lib/downloadManager";
import { checkPlaybackAllowed, revalidateLicense } from "@/lib/offlineLicense";
import DownloadQueuePanel from "@/components/offline/DownloadQueuePanel";
import { useSecureDownloads } from "@/hooks/useSecureDownloads";
import { useSearchParams, useNavigate } from "react-router-dom";
import AddToPlaylistModal from "@/components/playlist/AddToPlaylistModal";
import { sortSongsByTitle, compareTitles } from "@/lib/utils";
import { fuzzyMatch, lyricsSnippet } from "@/lib/fuzzySearch";
import Highlight from "@/components/search/Highlight";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";


type SongRow = {
  id: string;
  title: string;
  artist: string;
  cover_url: string | null;
  audio_url: string | null;
  instrumental_url: string | null;
  lyrics_lrc: string | null;
  lyrics_text?: string | null;
  duration_seconds: number;
  album: string | null;
  is_free_download?: boolean;
};

const Library = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const defaultTab = searchParams.get("tab") || "all";
  const [tab, setTab] = useState(defaultTab);
  useEffect(() => { setTab(defaultTab); }, [defaultTab]);
  const [search, setSearch] = useState("");
  const [dlKind, setDlKind] = useState<"songs" | "videos" | "lyrics">("songs");
  const [dlSort, setDlSort] = useState<"recent" | "title" | "size">("recent");
  const searchPlaceholder =
    tab === "albums" ? "Search album titles..."
    : tab === "playlists" ? "Search playlists, songs, lyrics, artists..."
    : tab === "downloads" ? "Search downloaded songs & lyrics..."
    : "Search songs, lyrics, artists...";

  const [newPlaylistName, setNewPlaylistName] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const navigate = useNavigate();
  const { playSong, playQueue, currentSong, isPlaying, isExpanded, toggleExpanded } = usePlayer();
  const isExpandedRef = useRef(isExpanded);
  isExpandedRef.current = isExpanded;
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isPremium } = useIsPremium();
  const isOnline = useOnlineStatus();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();

  const canDownload = isPremium;

  // Downloads state
  const [downloads, setDownloads] = useState<DownloadedTrack[]>([]);
  const [downloadingIds, setDownloadingIds] = useState<Set<string>>(new Set());
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [addToPlaylistSong, setAddToPlaylistSong] = useState<{ id: string; title: string } | null>(null);

  const [cloudOnly, setCloudOnly] = useState<SongRow[]>([]);
  const loadDownloads = useCallback(async () => {
    const dl = await getDownloadedMeta();
    setDownloads(dl);
    if (user && navigator.onLine) {
      await syncLocalDownloadsToCloud(user.id).catch(() => {});
      setCloudOnly(await getCloudOnlyDownloads(user.id).catch(() => []));
    }
  }, [user]);

  const secure = useSecureDownloads();
  const secureReady = secure.items.filter((i) => i.status === "ready").length;
  useEffect(() => { loadDownloads(); }, [loadDownloads, isOnline, secureReady]);

  // Free download songs
  const { data: freeDownloadSongs = [] } = useQuery({
    queryKey: ["free-download-songs"],
    enabled: isOnline,
    queryFn: async () => {
      const { data } = await supabase.from("songs").select("id, title, artist, cover_url, audio_url, instrumental_url, lyrics_lrc, lyrics_text, duration_seconds, album, is_free_download").eq("is_free_download", true);
      return sortSongsByTitle((data || []) as SongRow[]);
    },
  });

  // Fetch all songs
  const { data: songs = [], isLoading: loadingSongs } = useQuery({
    queryKey: ["library-songs"],
    enabled: isOnline,
    queryFn: async () => {
      const data = await fetchAllRows((from, to) => supabase.from("songs").select("id, title, artist, cover_url, audio_url, instrumental_url, lyrics_lrc, lyrics_text, duration_seconds, album, is_free_download").order("title").order("id").range(from, to));
      return sortSongsByTitle(data as SongRow[]);
    },
  });

  // Deep link (share link / QR card): /library?song=<id> opens that song in the full
  // player and starts it straight away — fetched on its own so it never waits for the
  // whole catalogue. More songs follow automatically when it ends.
  const sharedSongId = searchParams.get("song");
  const handledSharedRef = useRef<string | null>(null);
  const [tapToPlayId, setTapToPlayId] = useState<string | null>(null);
  useEffect(() => {
    if (!sharedSongId || !isOnline || handledSharedRef.current === sharedSongId) return;
    handledSharedRef.current = sharedSongId;
    const id = sharedSongId;
    (async () => {
      const { data, error } = await supabase
        .from("songs")
        .select("id, title, artist, cover_url, audio_url, instrumental_url, lyrics_lrc, lyrics_text, duration_seconds, album, is_free_download")
        .eq("id", id)
        .maybeSingle();
      // Drop the link's song params so going back or refreshing doesn't restart it.
      setSearchParams((prev) => { const next = new URLSearchParams(prev); next.delete("song"); next.delete("title"); return next; }, { replace: true });
      if (error || !data) { toast.error("This shared song is no longer available"); return; }
      const s = data as SongRow;
      setTapToPlayId(s.id);
      playSong({
        id: s.id, title: s.title, artist: s.artist, album: s.album || undefined,
        coverUrl: s.cover_url || undefined, audioUrl: s.audio_url || undefined,
        instrumentalUrl: s.instrumental_url || undefined, lyricsLrc: s.lyrics_lrc || undefined,
        lyricsText: s.lyrics_text || undefined, durationSeconds: s.duration_seconds,
        isFreeDownload: s.is_free_download,
      });
      if (!isExpandedRef.current) toggleExpanded();
    })();
  }, [sharedSongId, isOnline, playSong, toggleExpanded, setSearchParams]);

  // Fetch favorites
  const { data: favorites = [], isLoading: loadingFavs } = useQuery({
    queryKey: ["library-favorites", user?.id],
    enabled: !!user && isOnline,
    queryFn: async () => {
      const { data, error } = await supabase.from("favorites").select("id, song_id, songs(id, title, artist, cover_url, audio_url, instrumental_url, lyrics_lrc, lyrics_text, duration_seconds, album)").eq("user_id", user!.id);
      if (error) throw error;
      return (data as any[]).sort((a, b) => compareTitles(a.songs?.title, b.songs?.title));
    },
  });

  const [openPlaylistId, setOpenPlaylistId] = useState<string | null>(null);
  // Fetch playlists
  const { data: playlists = [], isLoading: loadingPlaylists } = useQuery({
    queryKey: ["library-playlists", user?.id],
    enabled: !!user && isOnline,
    queryFn: async () => {
      if (!user) return [];
      return loadPlaylists(user.id);
    },
  });

  // Fetch albums
  const { data: albums = [], isLoading: loadingAlbums } = useQuery({
    queryKey: ["library-albums"],
    enabled: isOnline,
    queryFn: async () => {
      const { data, error } = await supabase.from("albums").select("*").order("title");
      if (error) throw error;
      return sortSongsByTitle((data as any[]) || []) as any[];
    },
  });

  // Toggle favorite (optimistic so the Favorites tab updates instantly)
  const favKey = ["library-favorites", user?.id];
  const toggleFav = useMutation({
    mutationFn: async (songId: string) => {
      const existing = favorites.find((f: any) => f.song_id === songId);
      if (existing && !String(existing.id).startsWith("optimistic-")) {
        const { error } = await supabase.from("favorites").delete().eq("id", existing.id);
        if (error) throw error;
      } else if (existing) {
        const { error } = await supabase.from("favorites").delete().eq("song_id", songId).eq("user_id", user!.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("favorites").insert({ song_id: songId, user_id: user!.id });
        if (error) throw error;
      }
    },
    onMutate: async (songId: string) => {
      await queryClient.cancelQueries({ queryKey: favKey });
      const previous = queryClient.getQueryData<any[]>(favKey);
      const songRow = (songs as SongRow[]).find(s => s.id === songId);
      queryClient.setQueryData<any[]>(favKey, (old = []) => {
        const exists = old.some((f: any) => f.song_id === songId);
        if (exists) return old.filter((f: any) => f.song_id !== songId);
        return [...old, { id: `optimistic-${songId}`, song_id: songId, songs: songRow ?? null }]
          .sort((a: any, b: any) => compareTitles(a.songs?.title, b.songs?.title));
      });
      return { previous };
    },
    onError: (_err, _songId, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(favKey, ctx.previous);
      toast.error("Couldn't update favorites");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: favKey }),
  });


  // Create playlist
  const createPlaylist = useMutation({
    mutationFn: async (name: string) => {
      const { error } = await supabase.from("playlists").insert({ name, user_id: user!.id });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["library-playlists"] });
      setNewPlaylistName("");
      setDialogOpen(false);
      toast.success("Playlist created!");
    },
    onError: () => toast.error("Failed to create playlist"),
  });

  // Delete playlist
  const deletePlaylist = useMutation({
    mutationFn: async (playlistId: string) => {
      await supabase.from("playlist_songs").delete().eq("playlist_id", playlistId);
      await supabase.from("playlists").delete().eq("id", playlistId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["library-playlists"] });
      toast.success("Playlist deleted");
    },
  });

  // Remove one song from one of the listener's own playlists (optimistic, with Undo)
  const playlistsKey = ["library-playlists", user?.id];
  const removeFromPlaylist = async (playlistId: string, entry: { id: string; song_id: string; sort_order?: number; songs?: { title?: string } }) => {
    const previous = queryClient.getQueryData<any[]>(playlistsKey);
    const setEntries = (fn: (rows: any[]) => any[]) =>
      queryClient.setQueryData<any[]>(playlistsKey, (old = []) =>
        old.map((pl) => (pl.id === playlistId ? { ...pl, playlist_songs: fn(pl.playlist_songs || []) } : pl)));
    setEntries((rows) => rows.filter((r) => r.id !== entry.id));
    const { data, error } = await supabase.from("playlist_songs").delete().eq("id", entry.id).eq("playlist_id", playlistId).select("id");
    if (error || !data?.length) {
      if (previous) queryClient.setQueryData(playlistsKey, previous);
      toast.error("Couldn't remove the song from this playlist");
      return;
    }
    toast(`Removed "${entry.songs?.title ?? "song"}" from playlist`, {
      action: {
        label: "Undo",
        onClick: async () => {
          const { error: undoError } = await supabase.from("playlist_songs").insert({
            playlist_id: playlistId, song_id: entry.song_id, sort_order: entry.sort_order ?? 0,
          });
          if (undoError) toast.error("Couldn't put the song back");
          queryClient.invalidateQueries({ queryKey: playlistsKey });
        },
      },
    });
    queryClient.invalidateQueries({ queryKey: playlistsKey });
    queryClient.invalidateQueries({ queryKey: ["playlists-page"] });
    queryClient.invalidateQueries({ queryKey: ["user-playlists-for-add"] });
  };



  const formatDuration = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const toPlayerSong = (song: SongRow): PlayerSong => ({
    id: song.id,
    title: song.title,
    artist: song.artist,
    coverUrl: song.cover_url ?? undefined,
    audioUrl: song.audio_url ?? undefined,
    instrumentalUrl: song.instrumental_url ?? undefined,
    lyricsLrc: song.lyrics_lrc ?? undefined,
    durationSeconds: song.duration_seconds,
  });

  const isFavorited = (songId: string) => favorites.some((f: any) => f.song_id === songId);
  const isDownloadedTrack = (songId: string) => downloads.some(d => d.id === songId);

  const handleDownload = async (song: SongRow) => {
    if (!song.audio_url) { toast.error("No audio available"); return; }
    if (!canDownload && !song.is_free_download) {
      setShowUpgradeModal(true);
      return;
    }
    setDownloadingIds(prev => new Set(prev).add(song.id));
    try {
      await saveDownload(song.id, song.audio_url, {
        id: song.id,
        title: song.title,
        artist: song.artist,
        coverUrl: song.cover_url ?? undefined,
        lyricsLrc: song.lyrics_lrc ?? undefined,
        durationSeconds: song.duration_seconds,
        album: song.album ?? undefined,
        isFreeDownload: song.is_free_download,
        downloadedAt: Date.now(),
      }, song.instrumental_url ?? undefined);

      await loadDownloads();
      toast.success(`"${song.title}" saved for offline listening`);
    } catch (err: any) {
      if (err?.message !== "Download cancelled") toast.error(err?.message?.startsWith("Sign in") ? err.message : `Couldn't save “${song.title}” — tap to try again`);
    } finally {
      setDownloadingIds(prev => { const n = new Set(prev); n.delete(song.id); return n; });
    }
  };

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [hiddenIds, setHiddenIds] = useState<Set<string>>(new Set());
  const handleRemoveDownload = (songId: string) => {
    setConfirmDeleteId(null);
    setHiddenIds((prev) => new Set(prev).add(songId));
    let undone = false;
    const unhide = () => setHiddenIds((prev) => { const n = new Set(prev); n.delete(songId); return n; });
    toast("Removed from your downloads", {
      duration: 5000,
      action: { label: "Undo", onClick: () => { undone = true; unhide(); } },
    });
    setTimeout(async () => {
      if (undone) return;
      await removeDownload(songId).catch(() => undefined);
      await loadDownloads();
      unhide();
    }, 5000);
  };

  const playOfflineTrack = async (track: DownloadedTrack) => {
    // Check offline license
    const check = checkPlaybackAllowed(track.id);
    if (check.allowed === false) {
      if (check.reason === "needs_validation" && isOnline && user) {
        const recheck = await revalidateLicense(track.id, user.id);
        if (recheck.allowed === false) {
          toast.error(recheck.message);
          return;
        }
      } else {
        toast.error(check.message);
        if (check.reason === "expired") navigate("/subscription");
        return;
      }
    }

    const url = await getDownloadedAudioUrl(track.id);
    if (!url) { toast.error("Audio not found in downloads"); return; }
    const instrumentalUrl = await getDownloadedInstrumentalUrl(track.id);
    playSong({
      id: track.id,
      title: track.title,
      artist: track.artist,
      coverUrl: track.coverUrl,
      audioUrl: url,
      instrumentalUrl: instrumentalUrl || undefined,
      lyricsLrc: track.lyricsLrc,
      durationSeconds: track.durationSeconds,
    });
  };

  const q = search.trim();

  const matchesSong = (s: any) =>
    !q || fuzzyMatch(q, [s.title, s.artist, s.album, s.lyrics_text, s.lyrics_lrc]);

  const filtered = songs.filter(matchesSong);

  const filteredAlbums = albums.filter((a: any) => !q || fuzzyMatch(q, [a.title]));

  const filteredPlaylists = playlists.filter((pl: any) =>
    !q ||
    fuzzyMatch(q, [pl.name]) ||
    (pl.playlist_songs || []).some((ps: any) => ps.songs && matchesSong(ps.songs))
  );

  const sizeOf = (id: string) => {
    const it = secure.items.find((i) => i.songId === id);
    return it ? it.packages.reduce((n, p) => n + p.byteLength, 0) : 0;
  };
  const filteredDownloads = downloads.filter((t) => !hiddenIds.has(t.id))
    .filter((t) => dlKind === "songs" || (dlKind === "videos" ? !!t.video : !!t.lyricsLrc))
    .filter((t) => !q || fuzzyMatch(q, [t.title, t.artist, t.album, t.lyricsLrc]))
    .sort((a, b) => dlSort === "title" ? a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: "base" })
      : dlSort === "size" ? sizeOf(b.id) - sizeOf(a.id)
      : (b.downloadedAt || 0) - (a.downloadedAt || 0));



  const SongRowItem = memo(({ song, index, songList, showDownload = true, compactActions = false, onRemove, removeLabel }: { song: SongRow; index: number; songList: PlayerSong[]; showDownload?: boolean; compactActions?: boolean; onRemove?: () => void; removeLabel?: string }) => {
    const favorited = isFavorited(song.id);
    const downloaded = isDownloadedTrack(song.id);
    const showCompact = isMobile && compactActions;

    const actionButtons = (
      <>
        {showDownload && song.audio_url && (
          <DownloadButton
            songId={song.id}
            title={song.title}
            onDownload={() => handleDownload(song)}
            saved={downloaded}
            needsPremium={!(canDownload || song.is_free_download)}
          />
        )}
        {user && (
          <button
            onClick={(e) => { e.stopPropagation(); setAddToPlaylistSong({ id: song.id, title: song.title }); }}
            className="p-2 touch-target"
          >
            <ListPlus className="w-4 h-4 text-muted-foreground" />
          </button>
        )}
        <ShareTrackButton
          track={{ id: song.id, title: song.title, artist: song.artist, coverUrl: song.cover_url }}
          className="p-2 touch-target text-muted-foreground hover:text-gold transition-colors"
        />
        {user && (
          <button
            onClick={(e) => { e.stopPropagation(); toggleFav.mutate(song.id); }}
            className="p-2 touch-target"
          >
            <Heart className={`w-4 h-4 transition-colors ${favorited ? "fill-red-500 text-red-500" : "text-muted-foreground"}`} />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onRemove(); }}
            aria-label={removeLabel || "Remove from playlist"}
            title="Remove from playlist"
            className="p-2 touch-target text-muted-foreground hover:text-destructive transition-colors"
          >
            <ListMinus className="w-4 h-4" />
          </button>
        )}
      </>
    );

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => playQueue(songList, index)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); playQueue(songList, index); } }}
        className={`flex items-center gap-3 w-full p-3 rounded-xl transition-all duration-200 active:scale-[0.98] hover:bg-muted/60 touch-target cursor-pointer ${
          currentSong?.id === song.id ? "bg-muted/80 ring-1 ring-primary" : ""
        }`}
      >
        {song.cover_url ? (
          <img src={song.cover_url} alt={song.title} className="w-12 h-12 rounded-lg object-cover flex-shrink-0" loading="lazy" />
        ) : (
          <div className="w-12 h-12 rounded-lg bg-primary/20 flex items-center justify-center flex-shrink-0">
            <Music className="w-5 h-5 text-primary" />
          </div>
        )}
        <div className="flex-1 min-w-0 text-left">
          <p className="text-sm font-medium text-foreground truncate"><Highlight text={song.title} query={q} /></p>
          <p className="text-xs text-foreground truncate"><ArtistLinks artist={song.artist} /> • {formatDuration(song.duration_seconds)}</p>
          {(() => {
            const snippet = q ? lyricsSnippet(song.lyrics_text || song.lyrics_lrc, q) : null;
            return snippet ? (
              <p className="text-[11px] text-muted-foreground/80 line-clamp-2 mt-0.5 italic">
                <Highlight text={snippet} query={q} />
              </p>
            ) : null;
          })()}
        </div>

        <div className="flex items-center gap-1">
          {showCompact ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`More actions for ${song.title}`}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="p-2 min-h-11 min-w-11 flex items-center justify-center rounded-full text-muted-foreground hover:text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MoreVertical className="w-4 h-4" aria-hidden="true" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56" aria-label={`Actions for ${song.title}`} onClick={(e) => e.stopPropagation()}>
                {showDownload && song.audio_url && (
                  downloaded ? (
                    <DropdownMenuItem disabled className="gap-2">
                      <Download className="w-4 h-4 text-green-500" aria-hidden="true" /> Saved offline
                    </DropdownMenuItem>
                  ) : canDownload || song.is_free_download ? (
                    <DropdownMenuItem
                      onSelect={() => handleDownload(song)}
                      disabled={downloadingIds.has(song.id)}
                      className="gap-2"
                    >
                      <Download className={`w-4 h-4 ${downloadingIds.has(song.id) ? "animate-pulse text-gold" : "text-muted-foreground"}`} aria-hidden="true" />
                      {downloadingIds.has(song.id) ? "Downloading…" : song.is_free_download && !canDownload ? "Download (Free)" : "Download"}
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem onSelect={() => handleDownload(song)} className="gap-2">
                      <Lock className="w-4 h-4 text-gold" aria-hidden="true" />
                      <span className="flex-1">Download</span>
                      <span className="text-[10px] font-semibold text-gold">Premium</span>
                    </DropdownMenuItem>
                  )
                )}
                {user && (
                  <DropdownMenuItem onSelect={() => setAddToPlaylistSong({ id: song.id, title: song.title })} className="gap-2">
                    <ListPlus className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Add to Playlist
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2 p-0">
                  <ShareTrackButton
                    track={{ id: song.id, title: song.title, artist: song.artist, coverUrl: song.cover_url }}
                    className="w-full px-2 py-1.5 text-sm flex items-center gap-2 text-foreground hover:text-gold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
                    ariaLabel={`Share ${song.title}`}
                    trigger={
                      <span className="flex items-center gap-2 w-full">
                        <Share2 className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Share
                      </span>
                    }
                  />
                </DropdownMenuItem>
                {user && (
                  <DropdownMenuItem onSelect={() => toggleFav.mutate(song.id)} className="gap-2">
                    <Heart className={`w-4 h-4 ${favorited ? "fill-red-500 text-red-500" : "text-muted-foreground"}`} aria-hidden="true" />
                    {favorited ? "Remove from Favorites" : "Add to Favorites"}
                  </DropdownMenuItem>
                )}
                {onRemove && (
                  <DropdownMenuItem onSelect={onRemove} className="gap-2 text-destructive focus:text-destructive">
                    <ListMinus className="w-4 h-4" aria-hidden="true" /> Remove from Playlist
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            actionButtons
          )}
          {currentSong?.id === song.id && isPlaying ? (
            <div className="flex gap-0.5 items-end h-4">
              <div className="w-0.5 h-2 bg-gold rounded-full animate-pulse" />
              <div className="w-0.5 h-3 bg-gold rounded-full animate-pulse" style={{ animationDelay: "0.15s" }} />
              <div className="w-0.5 h-4 bg-gold rounded-full animate-pulse" style={{ animationDelay: "0.3s" }} />
            </div>
          ) : (
            <div className="w-8 h-8 rounded-full bg-gradient-to-br from-gold via-gold-light to-gold flex items-center justify-center shadow-[0_2px_12px_hsl(43_70%_53%/0.4)] ring-1 ring-white/20">
              <Play className="w-3.5 h-3.5 text-white ml-0.5 drop-shadow-sm" fill="currentColor" />
            </div>
          )}
        </div>
      </div>
    );
  });


  return (
    <AppLayout>
      {tapToPlayId && <SharedSongTapToPlay songId={tapToPlayId} onDone={() => setTapToPlayId(null)} />}
      <div className="px-4 lg:px-6 pt-4 lg:pt-6">
        <h2 className="text-2xl font-serif font-bold text-foreground mb-4">My Library</h2>

        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <input
            type="text" placeholder={searchPlaceholder}
            value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-muted border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        {isOnline && tab !== "downloads" && <SohStoriesSearchGroup query={search} />}

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="w-full bg-muted/50 mb-4 overflow-x-auto flex-nowrap justify-start lg:justify-center">
            <TabsTrigger value="all" className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">All Songs</TabsTrigger>
            <TabsTrigger value="albums" className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <Disc3 className="w-3.5 h-3.5" /> Albums
            </TabsTrigger>
            <TabsTrigger value="favorites" className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Favorites</TabsTrigger>
            <TabsTrigger value="playlists" className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">Playlists</TabsTrigger>
            <TabsTrigger value="downloads" className="flex-1 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground gap-1">
              <Download className="w-3.5 h-3.5" /> Downloads
            </TabsTrigger>
          </TabsList>

          {/* All Songs */}
          <TabsContent value="all">
            {!isOnline ? (
              <EmptyState icon={WifiOff} title="You're offline" description="Go to Downloads to play your saved tracks" />
            ) : loadingSongs ? (
              <div className="space-y-1">{Array.from({ length: 6 }).map((_, i) => <SongRowSkeleton key={i} />)}</div>
            ) : filtered.length === 0 ? (
              <EmptyState icon={Music} title="No songs found" description="Try a different search term" />
            ) : (
              <>
                {songs.length > 1 && (
                  <Button
                    variant="outline"
                    className="mb-4 w-full gap-2 touch-target border-gold/30 text-gold hover:bg-gold/10"
                    onClick={() => {
                      const shuffled = [...songs].sort(() => Math.random() - 0.5);
                      playQueue(shuffled.map(toPlayerSong));
                    }}
                  >
                    <Shuffle className="w-4 h-4" /> Shuffle All ({songs.length} songs)
                  </Button>
                )}
                <div className="space-y-1">{filtered.map((song, i) => <SongRowItem key={song.id} song={song} index={i} songList={filtered.map(toPlayerSong)} compactActions />)}</div>
              </>
            )}
          </TabsContent>

          {/* Albums */}
          <TabsContent value="albums">
            {!isOnline ? (
              <EmptyState icon={WifiOff} title="You're offline" description="Connect to browse albums" />
            ) : loadingAlbums ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="animate-pulse">
                    <div className="aspect-square rounded-xl bg-muted mb-2" />
                    <div className="h-3 bg-muted rounded w-3/4 mb-1" />
                    <div className="h-2 bg-muted rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : filteredAlbums.length === 0 ? (
              <EmptyState icon={Disc3} title="No albums found" description={search ? "Try a different search" : "No albums available yet"} />
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                {filteredAlbums
                  .map((album: any) => (
                    <button
                      key={album.id}
                      onClick={() => navigate(`/albums?id=${album.id}`)}
                      className="group text-left animate-fade-in-up touch-target"
                    >
                      <div className="relative aspect-square rounded-xl overflow-hidden mb-2 glass-card transition-all duration-300 group-hover:shadow-[0_8px_32px_hsl(43_70%_53%/0.12)]">
                        {album.cover_url ? (
                          <img src={album.cover_url} alt={album.title} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                        ) : (
                          <div className="w-full h-full gradient-purple flex items-center justify-center"><Disc3 className="w-10 h-10 text-gold/30" /></div>
                        )}
                        <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-all duration-300">
                          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-gold via-gold-light to-gold flex items-center justify-center shadow-[0_4px_20px_hsl(43_70%_53%/0.5)] ring-2 ring-white/20">
                            <Play className="w-4 h-4 text-white ml-0.5 drop-shadow-sm" fill="currentColor" />
                          </div>
                        </div>
                      </div>
                      <p className="text-sm font-medium text-foreground truncate group-hover:text-gold transition-colors"><Highlight text={album.title} query={q} /></p>
                      <p className="text-xs text-foreground truncate"><Highlight text={album.artist} query={q} /></p>

                    </button>
                  ))}
              </div>
            )}
          </TabsContent>


          {/* Favorites */}
          <TabsContent value="favorites">
            {!user ? (
              <EmptyState icon={Heart} title="Sign in to see your favorites" description="Create an account to save your favorite songs" />
            ) : !isOnline ? (
              <EmptyState icon={WifiOff} title="You're offline" description="Go to Downloads to play your saved tracks" />
            ) : loadingFavs ? (
              <div className="space-y-1">{Array.from({ length: 4 }).map((_, i) => <SongRowSkeleton key={i} />)}</div>
            ) : favorites.length === 0 ? (
              <EmptyState icon={Heart} title="No favorites yet" description="Tap the heart on any song to save it here" />
            ) : (
              <div className="space-y-1">
                {(() => { const favSongList = favorites.filter((f: any) => f.songs).map((f: any) => toPlayerSong(f.songs)); return favorites.map((fav: any, i: number) => fav.songs && <SongRowItem key={fav.id} song={fav.songs} index={i} songList={favSongList} compactActions />); })()}
              </div>
            )}
          </TabsContent>

          {/* Playlists */}
          <TabsContent value="playlists">
            {!user ? (
              <EmptyState icon={ListMusic} title="Sign in to create playlists" description="Create an account to organize your music" />
            ) : !isOnline ? (
              <EmptyState icon={WifiOff} title="You're offline" description="Go to Downloads to play your saved tracks" />
            ) : (
              <div>
                <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                  <DialogTrigger asChild>
                    <Button variant="outline" className="mb-4 w-full gap-2 touch-target">
                      <Plus className="w-4 h-4" /> New Playlist
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader><DialogTitle>Create Playlist</DialogTitle></DialogHeader>
                    <form onSubmit={(e) => { e.preventDefault(); if (newPlaylistName.trim()) createPlaylist.mutate(newPlaylistName.trim()); }} className="flex gap-2">
                      <Input placeholder="Playlist name" value={newPlaylistName} onChange={(e) => setNewPlaylistName(e.target.value)} />
                      <Button type="submit" disabled={!newPlaylistName.trim() || createPlaylist.isPending}>Create</Button>
                    </form>
                  </DialogContent>
                </Dialog>

                {loadingPlaylists ? (
                  <div className="space-y-1">{Array.from({ length: 3 }).map((_, i) => <SongRowSkeleton key={i} />)}</div>
                ) : filteredPlaylists.length === 0 ? (
                  <EmptyState icon={ListMusic} title={playlists.length === 0 ? "No playlists yet" : "No playlists found"} description={playlists.length === 0 ? "Create your first playlist above" : "Try a different search term"} />

                ) : (
                  <div className="space-y-4">
                    {(openPlaylistId ? filteredPlaylists.filter((p: any) => p.id === openPlaylistId) : filteredPlaylists).map((pl: any) => {
                      const plMatchesName = q ? fuzzyMatch(q, [pl.name]) : false;
                      const visibleSongs = (pl.playlist_songs || []).filter((ps: any) => ps.songs && (!q || plMatchesName || matchesSong(ps.songs)));
                      const total = pl.playlist_songs?.length ?? 0;
                      const plSongs = visibleSongs.map((ps: any) => toPlayerSong(ps.songs));
                      const del = (
                        <button onClick={() => { deletePlaylist.mutate(pl.id); setOpenPlaylistId(null); }} aria-label={`Delete ${pl.name}`} className="p-2 text-muted-foreground hover:text-destructive transition-colors touch-target">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      );
                      if (openPlaylistId !== pl.id) {
                        return <PlaylistPreviewCard key={pl.id} cover={playlistArtwork(pl)} name={<Highlight text={pl.name} query={q} />} count={total} songs={visibleSongs.map((ps: any) => ps.songs)} onOpen={() => { setOpenPlaylistId(pl.id); window.scrollTo({ top: 0 }); }} actions={del} />;
                      }
                      return (
                      <div key={pl.id}>
                        <PlaylistHero cover={playlistArtwork(pl)} name={pl.name} count={total} onBack={() => setOpenPlaylistId(null)} actions={<>
                          {plSongs.length > 0 && <Button size="sm" className="gradient-gold text-primary-foreground gap-1" onClick={() => playQueue(plSongs)}><Play className="w-3.5 h-3.5" fill="currentColor" /> Play</Button>}
                          {del}
                        </>} />
                        {visibleSongs.length > 0 ? (
                          <div className="space-y-1">
                            {visibleSongs.map((ps: any, i: number) => <SongRowItem key={ps.id} song={ps.songs} index={i} songList={plSongs} compactActions onRemove={() => removeFromPlaylist(pl.id, ps)} removeLabel={`Remove ${ps.songs.title} from ${pl.name}`} />)}
                          </div>
                        ) : (
                          <p className="text-xs text-muted-foreground">{q ? "No matching songs in this playlist" : "No songs in this playlist"}</p>
                        )}
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* Downloads */}
          <TabsContent value="downloads">
            {user && <DownloadQueuePanel />}
            {/* Free download songs section (when online) */}
            {isOnline && freeDownloadSongs.length > 0 && (
              <div className="mb-6">
                <h3 className="text-sm font-semibold text-foreground mb-2 flex items-center gap-2">
                  <Download className="w-4 h-4 text-green-500" /> Free Downloads
                </h3>
                <div className="space-y-1">
                  {freeDownloadSongs.filter(s => !isDownloadedTrack(s.id)).map((song, i) => (
                    <div key={song.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-muted/60">
                      {song.cover_url ? (
                        <img src={song.cover_url} alt={song.title} className="w-10 h-10 rounded-lg object-cover" />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center">
                          <Music className="w-4 h-4 text-primary" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate"><Highlight text={song.title} query={q} /></p>
                        <p className="text-xs text-foreground truncate"><ArtistLinks artist={song.artist} /></p>

                      </div>
                      <span className="text-[10px] bg-green-500/20 text-green-600 px-1.5 py-0.5 rounded-full font-semibold">FREE</span>
                      <DownloadButton songId={song.id} title={song.title} onDownload={() => handleDownload(song)} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Saved on the account from another device */}
            {isOnline && cloudOnly.length > 0 && (
              <div className="mb-6">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                    <Download className="w-4 h-4 text-primary" /> From your other devices
                  </h3>
                  <span className="text-xs text-muted-foreground">Choose songs to save here</span>
                </div>
                <div className="space-y-1">
                  {cloudOnly.map((song) => (
                    <div key={song.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-muted/60">
                      {song.cover_url ? (
                        <img src={song.cover_url} alt={song.title} className="w-10 h-10 rounded-lg object-cover" />
                      ) : (
                        <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center"><Music className="w-4 h-4 text-primary" /></div>
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{song.title}</p>
                        <p className="text-xs text-muted-foreground truncate flex items-center gap-1"><CloudDownload className="w-3 h-3 text-offline-accent" aria-hidden="true" /> Ready to download on this device</p>
                      </div>
                      <DownloadButton songId={song.id} title={song.title} onDownload={() => handleDownload(song)} />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Downloaded tracks: type tabs + sort */}
            {downloads.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div role="tablist" aria-label="Show downloads" className="inline-flex rounded-full border border-border p-0.5">
                  {(["songs", "videos", "lyrics"] as const).map((k) => (
                    <button
                      key={k}
                      role="tab"
                      aria-selected={dlKind === k}
                      onClick={() => setDlKind(k)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${dlKind === k ? "bg-offline-accent text-background" : "text-muted-foreground hover:text-foreground"}`}
                    >
                      {k}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  Sort by
                  <select
                    value={dlSort}
                    onChange={(e) => setDlSort(e.target.value as typeof dlSort)}
                    className="rounded-full border border-border bg-card text-foreground text-xs px-2.5 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Sort downloads"
                  >
                    <option value="recent">Recent</option>
                    <option value="title">Title</option>
                    <option value="size">Size</option>
                  </select>
                </label>
              </div>
            )}
            {filteredDownloads.length === 0 ? (
              <EmptyState icon={Download} title={downloads.length === 0 ? "No downloads yet" : "No downloads found"} description={downloads.length === 0 ? (canDownload ? "Download songs to play them offline" : "Upgrade to Premium to download songs for offline playback") : dlKind !== "songs" && !q ? `No saved songs with ${dlKind} yet` : "Try a different search term"} />
            ) : (
              <div className="space-y-1">
                {filteredDownloads.map((track) => (
                  <div key={track.id} className="flex items-center gap-3 p-3 rounded-xl hover:bg-muted/60">
                    {track.coverUrl ? (
                      <img src={track.coverUrl} alt={track.title} className="w-12 h-12 rounded-lg object-cover" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-primary/20 flex items-center justify-center">
                        <Music className="w-5 h-5 text-primary" />
                      </div>
                    )}
                    <button onClick={() => playOfflineTrack(track)} className="flex-1 min-w-0 text-left">
                      <p className="text-sm font-medium text-foreground truncate"><Highlight text={track.title} query={q} /></p>
                      <div className="flex items-center gap-2">
                        <p className="text-xs text-foreground truncate"><ArtistLinks artist={track.artist} /> • {formatDuration(track.durationSeconds)}</p>
                        {track.isFreeDownload && <span className="text-[9px] bg-green-500/20 text-green-600 px-1 py-0.5 rounded font-semibold">FREE</span>}
                      </div>
                      {(() => {
                        const snippet = q ? lyricsSnippet(track.lyricsLrc, q) : null;
                        return snippet ? (
                          <p className="text-[11px] text-muted-foreground/80 line-clamp-2 mt-0.5 italic"><Highlight text={snippet} query={q} /></p>
                        ) : null;
                      })()}

                    </button>
                    <button
                      onClick={() => setConfirmDeleteId(track.id)}
                      aria-label={`Remove ${track.title} from downloads`}
                      className="p-2 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button onClick={() => playOfflineTrack(track)} aria-label={`Play ${track.title}`} className="w-8 h-8 rounded-full bg-gradient-to-br from-gold via-gold-light to-gold flex items-center justify-center shadow-[0_2px_12px_hsl(43_70%_53%/0.4)]">
                      <Play className="w-3.5 h-3.5 text-white ml-0.5" fill="currentColor" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Upgrade modal */}
      {showUpgradeModal && (
        <Dialog open={showUpgradeModal} onOpenChange={setShowUpgradeModal}>
          <DialogContent className="max-w-sm text-center">
            <div className="flex flex-col items-center gap-4 py-4">
              <div className="w-16 h-16 rounded-full bg-gold/20 flex items-center justify-center">
                <Crown className="w-8 h-8 text-gold" />
              </div>
              <h3 className="text-xl font-serif font-bold text-foreground">Upgrade to Premium</h3>
              <p className="text-sm text-muted-foreground">Download songs for offline playback, access karaoke mode, and more — starting at just 2 Espees/month!</p>
              <Button className="gradient-gold text-primary-foreground w-full" onClick={() => { setShowUpgradeModal(false); navigate("/subscription"); }}>
                View Plans
              </Button>
              <Button variant="ghost" className="w-full" onClick={() => setShowUpgradeModal(false)}>
                Maybe Later
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Confirm delete download */}
      <AlertDialog open={!!confirmDeleteId} onOpenChange={(open) => { if (!open) setConfirmDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Download?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the track from your device. You can download it again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDeleteId && handleRemoveDownload(confirmDeleteId)} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {addToPlaylistSong && (
        <AddToPlaylistModal
          open={!!addToPlaylistSong}
          onOpenChange={(open) => { if (!open) setAddToPlaylistSong(null); }}
          songId={addToPlaylistSong.id}
          songTitle={addToPlaylistSong.title}
        />
      )}

      <div className="h-8" />
    </AppLayout>
  );
};

export default Library;
