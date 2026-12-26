import SohStoriesSearchGroup from "@/components/search/SohStoriesSearchGroup";
import ArtistLinks from "@/components/artist/ArtistLinks";
import { useState, useEffect } from "react";
import DownloadButton from "@/components/offline/DownloadButton";
import { useSaveSong } from "@/hooks/useSaveSong";
import DownloadAllButton from "@/components/offline/DownloadAllButton";
import AlbumSaveButton from "@/components/offline/AlbumSaveButton";
import AppLayout from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { usePlayer, type PlayerSong } from "@/contexts/PlayerContext";
import { useQuery } from "@tanstack/react-query";
import { Disc3, Play, Shuffle, ChevronLeft, Music, Search } from "lucide-react";
import { SongRowSkeleton, EmptyState } from "@/components/ui/loading-skeleton";
import { useSearchParams } from "react-router-dom";
import ShareMenu, { buildShareUrl } from "@/components/share/ShareMenu";
import { useAlbums } from "@/hooks/useAlbums";
import { PRAISE_NIGHT_TITLE, praiseNightAlbums } from "@/lib/praiseNight";

const Albums = () => {
  const { playSong, playQueue, currentSong, isPlaying, toggleShuffle, shuffleOn } = usePlayer();
  const { save, canSave } = useSaveSong();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(searchParams.get("id"));
  const [search, setSearch] = useState("");

  const { data: albums = [], isLoading } = useAlbums();
  const isPraiseNight = searchParams.get("collection") === "praise-night";
  const collectionAlbums = isPraiseNight ? praiseNightAlbums(albums) : albums;

  const { data: albumSongs = [], isLoading: loadingSongs } = useQuery({
    queryKey: ["album-songs", selectedAlbumId],
    enabled: !!selectedAlbumId,
    queryFn: async () => {
      if (!selectedAlbumId) return [];
      const { data, error } = await supabase
        .from("songs")
        .select("id, title, artist, cover_url, audio_url, instrumental_url, lyrics_lrc, duration_seconds, album, is_free_download")
        .eq("album_id", selectedAlbumId);
      if (error) throw error;
      const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
      return [...(data || [])].sort((a, b) => collator.compare(a.title, b.title));
    },
  });

  const toPlayerSong = (s: any): PlayerSong => ({
    id: s.id, title: s.title, artist: s.artist, album: s.album || undefined,
    coverUrl: s.cover_url || undefined, audioUrl: s.audio_url || undefined,
    instrumentalUrl: s.instrumental_url || undefined, lyricsLrc: s.lyrics_lrc || undefined,
    durationSeconds: s.duration_seconds, isFreeDownload: !!s.is_free_download,
  });

  const formatDuration = (sec: number) => `${Math.floor(sec / 60)}:${(sec % 60).toString().padStart(2, "0")}`;

  const selectedAlbum = albums.find(a => a.id === selectedAlbumId);

  // Sync URL param with state
  useEffect(() => {
    const urlId = searchParams.get("id");
    if (urlId && urlId !== selectedAlbumId) setSelectedAlbumId(urlId);
  }, [searchParams]);

  useEffect(() => {
    if (!selectedAlbumId) return;
    const album = albums.find(a => a.id === selectedAlbumId);
    if (!album) return;
    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.text = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "MusicAlbum",
      name: album.title,
      byArtist: { "@type": "MusicGroup", name: album.artist },
      image: album.cover_url || undefined,
      url: `https://loveworldmusickaraoke.com/albums?id=${album.id}`,
      numTracks: albumSongs.length,
      track: albumSongs.map(s => ({
        "@type": "MusicRecording",
        name: s.title,
        byArtist: { "@type": "MusicGroup", name: s.artist },
        duration: `PT${Math.floor((s.duration_seconds || 0) / 60)}M${(s.duration_seconds || 0) % 60}S`,
      })),
    });
    document.head.appendChild(script);
    return () => { document.head.removeChild(script); };
  }, [selectedAlbumId, albums, albumSongs]);

  const playerSongs = albumSongs.map(toPlayerSong);

  const filteredAlbums = collectionAlbums.filter(a =>
    a.title.toLowerCase().includes(search.toLowerCase()) ||
    a.artist.toLowerCase().includes(search.toLowerCase())
  );

  // Album detail view
  if (selectedAlbum) {
    return (
      <AppLayout>
        <div className="px-4 lg:px-6 pt-4 lg:pt-6">
          <button onClick={() => { setSelectedAlbumId(null); setSearchParams(isPraiseNight ? { collection: "praise-night" } : {}); }} className="flex items-center gap-1 text-sm text-gold mb-4 hover:underline">
            <ChevronLeft className="w-4 h-4" /> {isPraiseNight ? PRAISE_NIGHT_TITLE : "All Albums"}
          </button>
          <div className="flex items-end gap-4 mb-6">
            <div className="w-32 h-32 rounded-xl overflow-hidden flex-shrink-0 glow-gold">
              {selectedAlbum.cover_url ? (
                <img src={selectedAlbum.cover_url} alt={selectedAlbum.title} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full gradient-purple flex items-center justify-center"><Disc3 className="w-10 h-10 text-gold/30" /></div>
              )}
            </div>
            <div>
              <h2 className="text-xl font-serif font-bold text-foreground">{selectedAlbum.title}</h2>
              <p className="text-sm text-foreground">{selectedAlbum.artist} • {albumSongs.length} songs</p>
              <div className="flex flex-wrap items-center gap-2 mt-3">
                <button onClick={() => playQueue(playerSongs)} className="px-4 py-2 rounded-full bg-gradient-to-br from-gold via-gold-light to-gold text-white text-xs font-semibold flex items-center gap-1.5 shadow-[0_2px_12px_hsl(43_70%_53%/0.4)] hover:shadow-[0_4px_20px_hsl(43_70%_53%/0.5)] transition-shadow">
                  <Play className="w-3.5 h-3.5 drop-shadow-sm" fill="currentColor" /> Play All
                </button>
                <button onClick={() => { if (!shuffleOn) toggleShuffle(); playQueue(playerSongs); }}
                  className="px-4 py-2 rounded-full border border-border text-foreground text-xs font-semibold flex items-center gap-1.5 hover:bg-muted transition-colors">
                  <Shuffle className="w-3.5 h-3.5" /> Shuffle
                </button>
                <DownloadAllButton songs={playerSongs} what="album" />
                <ShareMenu
                  url={buildShareUrl(`/albums?id=${selectedAlbum.id}`)}
                  title={selectedAlbum.title}
                  text={`Listen to "${selectedAlbum.title}" by ${selectedAlbum.artist}`}
                  imageUrl={selectedAlbum.cover_url || undefined}
                  card={{ kind: "album", id: selectedAlbum.id, title: selectedAlbum.title, subtitle: selectedAlbum.artist, coverUrl: selectedAlbum.cover_url }}
                />
              </div>
            </div>
          </div>

          {loadingSongs ? (
            <div className="space-y-1">{Array.from({ length: 5 }).map((_, i) => <SongRowSkeleton key={i} />)}</div>
          ) : albumSongs.length === 0 ? (
            <EmptyState icon={Music} title="No songs yet" description="This album has no songs" />
          ) : (
            <div className="space-y-1">
              {albumSongs.map((song, i) => {
                const isActive = currentSong?.id === song.id;
                const ps = playerSongs[i];
                return (
                  <div key={song.id} className={`flex items-center gap-1 pr-1 rounded-lg transition-colors ${isActive ? "bg-gold/10" : "hover:bg-muted/40"}`}>
                  <button onClick={() => playQueue(playerSongs, i)}
                    className="flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 rounded-lg active:scale-[0.98]">
                    <span className="w-6 text-xs text-muted-foreground text-right">
                      {isActive && isPlaying ? (
                        <span className="flex gap-0.5 justify-end">
                          <span className="w-0.5 h-3 bg-gold rounded-full animate-pulse" />
                          <span className="w-0.5 h-3 bg-gold rounded-full animate-pulse" style={{ animationDelay: "0.15s" }} />
                          <span className="w-0.5 h-3 bg-gold rounded-full animate-pulse" style={{ animationDelay: "0.3s" }} />
                        </span>
                      ) : i + 1}
                    </span>
                    {song.cover_url ? (
                      <img src={song.cover_url} alt="" className="w-10 h-10 rounded object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded bg-primary/20 flex items-center justify-center"><Music className="w-4 h-4 text-primary" /></div>
                    )}
                    <div className="flex-1 text-left min-w-0">
                      <p className={`text-sm truncate ${isActive ? "text-gold font-medium" : "text-foreground"}`}>{song.title}</p>
                      <p className="text-xs text-foreground truncate"><ArtistLinks artist={song.artist} /></p>
                    </div>
                    <span className="text-xs text-muted-foreground">{formatDuration(song.duration_seconds)}</span>
                  </button>
                  {ps.audioUrl && <DownloadButton songId={ps.id} title={ps.title} onDownload={() => save(ps)} needsPremium={!canSave(ps)} />}
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <div className="h-8" />
      </AppLayout>
    );
  }

  // Album grid
  return (
    <AppLayout>
      <div className="px-4 lg:px-6 pt-4 lg:pt-6">
        <h2 className="text-2xl font-serif font-bold text-foreground mb-4">{isPraiseNight ? PRAISE_NIGHT_TITLE : "Albums"}</h2>

        <div className="relative mb-6">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <input type="text" placeholder="Search albums..." value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-muted border border-border text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary" />
        </div>

        <SohStoriesSearchGroup query={search} />

        {isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="aspect-square rounded-xl bg-muted mb-2" />
                <div className="h-3 bg-muted rounded w-3/4 mb-1" />
                <div className="h-2 bg-muted rounded w-1/2" />
              </div>
            ))}
          </div>
        ) : filteredAlbums.length === 0 ? (
          <EmptyState icon={Disc3} title="No albums found" description={search ? "Try a different search" : "No albums available"} />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {filteredAlbums.map((album) => (
              <div key={album.id} className="relative">
              <button onClick={() => { setSelectedAlbumId(album.id); setSearchParams(isPraiseNight ? { collection: "praise-night", id: album.id } : { id: album.id }); }}
                className="group w-full text-left animate-fade-in-up">
                <div className="relative aspect-square rounded-xl overflow-hidden mb-2 glass-card transition-all duration-300 group-hover:shadow-[0_8px_32px_hsl(43_70%_53%/0.12)]">
                  {album.cover_url ? (
                    <img src={album.cover_url} alt={album.title} className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" loading="lazy" />
                  ) : (
                    <div className="w-full h-full gradient-purple flex items-center justify-center"><Disc3 className="w-10 h-10 text-gold/30" /></div>
                  )}
                  <div className="absolute bottom-2 right-2 opacity-0 group-hover:opacity-100 transition-all duration-300 transform translate-y-2 group-hover:translate-y-0">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-gold via-gold-light to-gold flex items-center justify-center shadow-[0_4px_20px_hsl(43_70%_53%/0.5)] ring-2 ring-white/20 hover:scale-110 transition-transform duration-200">
                      <Play className="w-4 h-4 text-white ml-0.5 drop-shadow-sm" fill="currentColor" />
                    </div>
                  </div>
                </div>
                <p className="text-sm font-medium text-foreground truncate group-hover:text-gold transition-colors">{album.title}</p>
                <p className="text-xs text-foreground truncate">{album.artist}</p>
              </button>
              <AlbumSaveButton albumId={album.id} title={album.title} className="absolute top-2 right-2" />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="h-8" />
    </AppLayout>
  );
};

export default Albums;
