import VideoComments from "@/components/player/VideoComments";
import ArtistLinks from "@/components/artist/ArtistLinks";
import { useFeatures } from "@/contexts/FeatureContext";
import { useDominantColor as useSharedDominantColor, playerTone } from "@/lib/dominantColor";
import { usePlayer, RepeatMode } from "@/contexts/PlayerContext";
import { ChevronDown, Play, Pause, SkipBack, SkipForward, Shuffle, Repeat, Repeat1, Mic2, Music, Heart, Download, Check, Lock, Disc3, Square, Volume2, VolumeX, ListMusic, MoreVertical, Maximize2, Type, Image as ImageIcon, Film, Presentation } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { useRef, useEffect, useState, useMemo, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { useIsPremium } from "@/hooks/useIsPremium";
import LyricsShareButton from "@/components/player/LyricsShareButton";
import { canUseSong, isFreeSong, useFreeSongIds } from "@/lib/freeSongs";
import { useIsMobile } from "@/hooks/use-mobile";
import { isDownloaded as checkDownloaded, saveDownload, getDownloadedTrack, getDownloadedVideoUrl } from "@/lib/downloadManager";
import DownloadButton from "@/components/offline/DownloadButton";
import { useSongDownload } from "@/hooks/useSecureDownloads";
import { pauseItem, retry as retryDownload } from "@/lib/secureDownloads/engine";
import { downloadUiState } from "@/lib/secureDownloads/policy";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Crown } from "lucide-react";
import KaraokeRecorder from "@/components/karaoke/KaraokeRecorder";
import AddToPlaylistModal from "@/components/playlist/AddToPlaylistModal";
import { ListPlus, Share2 } from "lucide-react";
import ShareTrackButton from "@/components/share/ShareTrackButton";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Video, Clapperboard } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useStoryPlayer } from "@/components/soh/StoryPlayer";
import { SOH_COPY, SOH_QUERY_KEY, fetchSohStories, songStories as storiesForSong } from "@/lib/sohStories";
import SongStoriesSheet from "@/components/soh/SongStoriesSheet";
import VideoMode, { SongVideo } from "@/components/player/VideoMode";
import { nextVideoIndex, prevVideoIndex, upcomingIndices, upNextOrder } from "@/lib/videoQueue";
import UpNextSheet, { PEEK_HEIGHT, UpNextCountdown, useIsDesktop, useIsFullscreen, useQueueVideos, useVideoAutoplay } from "@/components/player/UpNextSheet";
import { createVideoStatus } from "@/lib/videoProgress";
import LyricsLanguageSheet from "@/components/player/LyricsLanguageSheet";
import PlaybackProgress from "@/components/player/PlaybackProgress";
import { KaraokeUpNextPanel, KaraokeUpNextSheet } from "@/components/player/KaraokeUpNext";

type PlayerMode = "song" | "karaoke" | "video";

const formatTime = (s: number) => {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, "0")}`;
};

function useDominantColor(imageUrl?: string) {
  const [color, setColor] = useState<string | null>(null);
  useEffect(() => {
    if (!imageUrl) { setColor(null); return; }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 50; canvas.height = 50;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, 50, 50);
        const data = ctx.getImageData(0, 0, 50, 50).data;
        let r = 0, g = 0, b = 0, count = 0;
        for (let i = 0; i < data.length; i += 16) { r += data[i]; g += data[i + 1]; b += data[i + 2]; count++; }
        r = Math.round(r / count); g = Math.round(g / count); b = Math.round(b / count);
        setColor(`${r}, ${g}, ${b}`);
      } catch { setColor(null); }
    };
    img.onerror = () => setColor(null);
    img.src = imageUrl;
  }, [imageUrl]);
  return color;
}

const ExpandedPlayer = () => {
  const { enabled } = useFeatures();
  // SOH Stories: a "Story" tab appears only for songs with a published story; the film plays in its own view.
  const storyPlayer = useStoryPlayer();
  const { data: sohStories } = useQuery({ queryKey: SOH_QUERY_KEY, queryFn: fetchSohStories, staleTime: 5 * 60_000, enabled: enabled("sohStories") });
  const {
    currentSong, isPlaying, isKaraoke, progress, duration, currentTime,
    lrcLines, staticLyrics, activeLrcIndex, togglePlay, toggleKaraoke, toggleExpanded, seekTo,
    skipNext, skipPrev, repeatMode, cycleRepeat, shuffleOn, toggleShuffle,
    volume, setVolume, queue, queueIndex,
  } = usePlayer();
  const lyricsContainerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<(HTMLParagraphElement | null)[]>([]);
  const [showLyrics, setShowLyrics] = useState(true);
  const [motionArtworkUrl, setMotionArtworkUrl] = useState<string | null>(null);
  const [motionArtworkReady, setMotionArtworkReady] = useState(false);
  const [motionArtworkFailed, setMotionArtworkFailed] = useState(false);
  const [useMotionArtwork, setUseMotionArtwork] = useState(() => localStorage.getItem("player-artwork-style") !== "image");
  const [showRecorder, setShowRecorder] = useState(false);
  const [isRecordingActive, setIsRecordingActive] = useState(false);
  const [recorderMinimized, setRecorderMinimized] = useState(false);
  const recorderStopRef = useRef<(() => void) | null>(null);
  const recordFeatureEnabled = enabled("recording");
  const [showMobileMenu, setShowMobileMenu] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const isMobile = useIsMobile();
  const { handoffPause, resumeAt, requestVideoMode, videoModeRequest, clearVideoModeRequest, karaokeModeRequest, clearKaraokeModeRequest, playQueueIndex, sessionMode, setSessionMode, extendQueue } = usePlayer();

  // --- 3-mode player (Song | Karaoke | Video) with seamless position transfer ---
  const [videos, setVideos] = useState<SongVideo[]>([]);
  const [videoMode, setVideoMode] = useState(false);
  const [videosLoadedFor, setVideosLoadedFor] = useState<string | null>(null);
  // A newly tapped song is queued before it starts: until it does, the previous song's videos
  // don't count, so a "watch video" request isn't spent (or dropped) on the old song.
  const queuedId = queue[queueIndex]?.id;
  const videosLoaded = !!currentSong && videosLoadedFor === currentSong.id && (!queuedId || queuedId === currentSong.id);
  const [videoStart, setVideoStart] = useState(0);
  const videoPosRef = useRef<() => number>(() => 0);
  const mode: PlayerMode = videoMode ? "video" : isKaraoke ? "karaoke" : "song";

  // --- Up Next (Video mode only) ---
  const isDesktop = useIsDesktop();
  const isFullscreen = useIsFullscreen();
  const videoSession = enabled("video") && (videoMode || (sessionMode === "video" && !isKaraoke && !videosLoaded));
  const queueVideos = useQueueVideos(queue, videoSession);
  const upNext = useMemo(
    () => (videoSession ? upNextOrder(queue, queueIndex, repeatMode, queueVideos.has) : []),
    [videoSession, queue, queueIndex, repeatMode, queueVideos],
  );
  const [autoplay, setAutoplay] = useVideoAutoplay();
  const [cancelledFor, setCancelledFor] = useState<string | null>(null);
  const videoStatus = useMemo(() => createVideoStatus(), []);
  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  const [slotEl, setSlotEl] = useState<HTMLDivElement | null>(null);
  const [regionEl, setRegionEl] = useState<HTMLDivElement | null>(null);
  const [upNextOpen, setUpNextOpen] = useState(false);
  const showUpNext = videoSession && !isFullscreen;
  const karaokePanel = mode === "karaoke" && !isRecordingActive;
  useEffect(() => { if ((!showUpNext && !karaokePanel) || isDesktop) setUpNextOpen(false); }, [showUpNext, karaokePanel, isDesktop]);
  // Back closes the open list first instead of leaving the player.
  useEffect(() => {
    if (!upNextOpen || isDesktop) return;
    window.history.pushState({ ...((window.history.state as object | null) || {}), lwUpNext: true }, "");
    const onPop = () => setUpNextOpen(false);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if ((window.history.state as { lwUpNext?: boolean } | null)?.lwUpNext) window.history.back();
    };
  }, [upNextOpen, isDesktop]);

  // Moving to the next video keeps the same video player on screen (so full screen and the
  // pinned Up Next video stay put); only a song change outside Video mode resets it.
  const videoModeNowRef = useRef(videoMode);
  videoModeNowRef.current = videoMode;
  const videoRequestNowRef = useRef(videoModeRequest);
  videoRequestNowRef.current = videoModeRequest;
  const [swappingVideo, setSwappingVideo] = useState(false);
  useEffect(() => {
    const continuing = videoModeNowRef.current && videoRequestNowRef.current && enabled("video") && !!currentSong;
    let stale = false;
    if (!continuing) { setVideoMode(false); setVideos([]); }
    setSwappingVideo(continuing);
    setCancelledFor(null);
    setMotionArtworkUrl(null);
    setMotionArtworkReady(false);
    setMotionArtworkFailed(false);
    if (!currentSong) return;
    const songId = currentSong.id;
    const useList = (list: SongVideo[]) => {
      if (stale) return;
      if (continuing) {
        if (list.length) {
          setVideoStart(handoffPause());
          setVideos(list);
          clearVideoModeRequest();
        } else {
          // No video for this song: leave Video mode so its audio carries the session.
          setVideoMode(false);
          setVideos([]);
        }
        setSwappingVideo(false);
      } else setVideos(list);
      setVideosLoadedFor(songId);
    };
    // Downloaded video plays from the device when there is no connection.
    const loadOfflineVideo = async () => {
      const [track, url] = await Promise.all([getDownloadedTrack(songId).catch(() => null), getDownloadedVideoUrl(songId).catch(() => null)]);
      useList(track?.video && url ? [{ ...track.video, video_url: url }] : []);
    };
    if (!navigator.onLine) { loadOfflineVideo(); }
    else supabase.from("song_videos").select("id, video_url, video_type, language_code, offset_ms, thumbnail_url")
      .eq("song_id", currentSong.id).eq("is_active", true)
      .then(({ data, error }) => {
        if (error) { loadOfflineVideo(); return; }
        const list = (data as SongVideo[]) || [];
        const order = ["official", "lyric", "live", "karaoke"];
        list.sort((a, b) => order.indexOf(a.video_type) - order.indexOf(b.video_type));
        useList(list);
      }, () => loadOfflineVideo());
    supabase.from("song_motion_artwork").select("video_url").eq("song_id", currentSong.id).eq("is_active", true).maybeSingle()
      .then(({ data }) => { if (!stale) setMotionArtworkUrl(data?.video_url || null); });
    return () => { stale = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentSong?.id]);

  const selectArtworkStyle = (motion: boolean) => {
    setUseMotionArtwork(motion);
    localStorage.setItem("player-artwork-style", motion ? "motion" : "image");
  };

  // Karaoke → Video: the backing track is switched off once the song has paused, so the
  // session becomes a proper Video session (Up Next and video continuity depend on it).
  const [dropKaraoke, setDropKaraoke] = useState(false);
  useEffect(() => {
    if (!dropKaraoke) return;
    setDropKaraoke(false);
    if (videoMode && isKaraoke) toggleKaraoke();
  }, [dropKaraoke, videoMode, isKaraoke, toggleKaraoke]);

  const switchMode = useCallback((next: PlayerMode) => {
    if (next === "video" && !enabled("video")) return;
    if (next === "karaoke" && !enabled("karaoke")) return;
    if (next === mode) return;
    // The chosen mode carries on through the rest of the session until the listener changes it.
    setSessionMode(next === "video" ? "video" : "song");
    if (next === "video") {
      setVideoStart(handoffPause());
      setVideoMode(true);
      if (isKaraoke) setDropKaraoke(true);
      return;
    }

    if (videoMode) {
      const pos = videoPosRef.current();
      setVideoMode(false);
      if ((next === "karaoke") !== isKaraoke) toggleKaraoke();
      // allow a karaoke source swap to load before seeking
      setTimeout(() => resumeAt(pos), (next === "karaoke") !== isKaraoke ? 400 : 0);
      return;
    }
    toggleKaraoke();
  }, [mode, videoMode, isKaraoke, toggleKaraoke, handoffPause, resumeAt, enabled, setSessionMode]);

  // Minimising during a video keeps the song going as sound in the mini player;
  // reopening the player returns to the video.
  const videoPlayingRef = useRef<() => boolean>(() => false);
  const leaveRef = useRef<() => void>(() => {});
  leaveRef.current = () => {
    if (videoMode && videoPlayingRef.current()) resumeAt(videoPosRef.current());
  };
  const restoreVideoRef = useRef(sessionMode === "video" && !isKaraoke && isPlaying);
  useEffect(() => () => leaveRef.current(), []);
  useEffect(() => {
    if (!restoreVideoRef.current || !videosLoaded) return;
    restoreVideoRef.current = false;
    if (videos.length > 0 && !videoMode) switchMode("video");
  }, [videosLoaded, videos, videoMode, switchMode]);

  useEffect(() => {
    if (videoMode && !enabled("video")) {
      const position = videoPosRef.current();
      setVideoMode(false);
      resumeAt(position);
    }
    if (!enabled("recording")) setShowRecorder(false);
  }, [enabled, videoMode, resumeAt]);

  // Honor a "watch video" request from the Videos hub: switch to Video mode once videos load.
  useEffect(() => {
    if (videoModeRequest && videosLoaded && videos.length > 0 && !videoMode) {
      switchMode("video");
      clearVideoModeRequest();
    }
  }, [videoModeRequest, videosLoaded, videos, videoMode, switchMode, clearVideoModeRequest]);

  // Next song in a video queue has no video: keep the session going with its audio.
  useEffect(() => {
    if (videoModeRequest && videosLoaded && videos.length === 0 && !videoMode) {
      clearVideoModeRequest();
      resumeAt(0);
    }
  }, [videoModeRequest, videosLoaded, videos, videoMode, clearVideoModeRequest, resumeAt]);

  // Continuous Video mode: when a video ends, jump to the next queued song that has a video
  // (skipping songs without one) and stay in Video mode. The next track loads paused so its
  // audio never overlaps the video hand-off. When the list is done, more songs with videos are
  // added; only with no video anywhere does it fall back to the next song's audio.
  const advancingRef = useRef(false);
  const advanceVideo = useCallback(async () => {
    if (advancingRef.current) return;
    advancingRef.current = true;
    try {
      const order = upcomingIndices(queue.length, queueIndex, repeatMode);
      const ids = order.map((i) => queue[i].id);
      const withVideo = new Set<string>();
      // Up Next already knows which songs have videos: follow exactly what it lists.
      const known = ids.length > 0 && ids.every((id) => queueVideos.known(id));
      if (known) ids.forEach((id) => { if (queueVideos.has(id)) withVideo.add(id); });
      else if (ids.length && navigator.onLine) {
        const { data, error } = await supabase.from("song_videos").select("song_id").in("song_id", ids).eq("is_active", true);
        if (!error) (data || []).forEach((r) => withVideo.add(r.song_id));
      }
      if (!known && ids.length && !withVideo.size) {
        // Offline: saved downloads that include their video.
        const saved = await Promise.all(ids.slice(0, 20).map((id) => getDownloadedTrack(id).then((t) => (t?.video ? id : null)).catch(() => null)));
        saved.forEach((id) => id && withVideo.add(id));
      }
      let target = known
        ? upNextOrder(queue, queueIndex, repeatMode, queueVideos.has)[0] ?? -1
        : nextVideoIndex(queue, queueIndex, repeatMode, (id) => withVideo.has(id));
      // Repeat-all with no other video to go to: play this one again.
      if (target < 0 && repeatMode === "all" && videos.length) { videoStatus.controls.restart(); return; }
      if (target < 0) target = await extendQueue("video");
      if (target >= 0) { requestVideoMode(); playQueueIndex(target, { autoplay: false }); }
      else if (order.length) { requestVideoMode(); skipNext({ autoplay: false }); }
    } finally {
      advancingRef.current = false;
    }
  }, [queue, queueIndex, repeatMode, requestVideoMode, playQueueIndex, skipNext, extendQueue, queueVideos, videos.length, videoStatus]);

  // A video finished: Autoplay decides whether to carry on (repeat-one loops inside the video).
  const handleVideoEnded = useCallback(() => {
    if (repeatMode === "one") return;
    if (!autoplay || (currentSong && cancelledFor === currentSong.id)) return;
    advanceVideo();
  }, [repeatMode, autoplay, cancelledFor, currentSong, advanceVideo]);

  // Video-mode shuffle reorders what's left of the queue (and puts it back when turned off).
  const { shuffleUpcoming, restoreUpcoming } = usePlayer();
  const preShuffleRef = useRef<string[] | null>(null);
  const toggleVideoShuffle = useCallback(() => {
    if (!shuffleOn) {
      preShuffleRef.current = queue.map((s) => s.id);
      shuffleUpcoming();
    } else if (preShuffleRef.current) {
      restoreUpcoming(preShuffleRef.current);
      preShuffleRef.current = null;
    }
    toggleShuffle();
  }, [shuffleOn, queue, shuffleUpcoming, restoreUpcoming, toggleShuffle]);

  const playUpNextIndex = useCallback((index: number) => {
    requestVideoMode();
    playQueueIndex(index, { autoplay: false });
  }, [requestVideoMode, playQueueIndex]);

  // Manual skips while watching stay in Video mode.
  const handleNext = useCallback(() => {
    if (videoMode) advanceVideo();
    else skipNext();
  }, [videoMode, advanceVideo, skipNext]);
  // Previous in Video mode goes to the closest earlier song that has a video (unknown ones count).
  const prevVideoTarget = useMemo(
    () => (videoMode ? prevVideoIndex(queue, queueIndex, repeatMode, (id) => !queueVideos.known(id) || queueVideos.has(id)) : -1),
    [videoMode, queue, queueIndex, repeatMode, queueVideos],
  );
  const handlePrev = useCallback(() => {
    if (videoMode) {
      if (prevVideoTarget >= 0) { requestVideoMode(); playQueueIndex(prevVideoTarget, { autoplay: false }); }
    } else skipPrev();
  }, [videoMode, prevVideoTarget, requestVideoMode, playQueueIndex, skipPrev]);

  // Lock screen, headphones and car buttons control the video while it's on screen.
  const advanceVideoRef = useRef(advanceVideo);
  advanceVideoRef.current = advanceVideo;
  const handlePrevRef = useRef(handlePrev);
  handlePrevRef.current = handlePrev;
  useEffect(() => {
    if (!videoMode || !("mediaSession" in navigator)) return;
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* unsupported action */ }
    };
    set("nexttrack", () => advanceVideoRef.current());
    set("previoustrack", () => handlePrevRef.current());
    set("play", () => { if (!videoStatus.get().playing) videoStatus.controls.toggle(); });
    set("pause", () => { if (videoStatus.get().playing) videoStatus.controls.toggle(); });
    set("seekforward", () => videoStatus.controls.seekBy(30));
    set("seekbackward", () => videoStatus.controls.seekBy(-30));
    return () => {
      set("nexttrack", () => skipNext());
      set("previoustrack", () => skipPrev());
      set("play", null);
      set("pause", null);
      set("seekforward", null);
      set("seekbackward", null);
    };
  }, [videoMode, currentSong?.id, videoStatus, skipNext, skipPrev]);

  // Honor a "sing this" request from the Moments feed: switch to Karaoke mode.
  useEffect(() => {
    if (!karaokeModeRequest) return;
    if (mode !== "karaoke") switchMode("karaoke");
    clearKaraokeModeRequest();
  }, [karaokeModeRequest, mode, switchMode, clearKaraokeModeRequest]);

  // Auto-expand recorder when recording stops while minimized
  useEffect(() => {
    if (recorderMinimized && !isRecordingActive) setRecorderMinimized(false);
  }, [isRecordingActive, recorderMinimized]);

  const dominantColor = playerTone(useSharedDominantColor(currentSong?.coverUrl), 130);
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { isPremium } = useIsPremium();
  // Every story connected to this song (films first); the capsule shows once one can be watched.
  const songStoryList = useMemo(
    () => (currentSong && enabled("sohStories") ? storiesForSong(sohStories || [], currentSong.id) : []),
    [currentSong, enabled, sohStories],
  );
  const songStory = songStoryList[0];
  const [showStories, setShowStories] = useState(false);
  useEffect(() => { setShowStories(false); }, [currentSong?.id]);
  // One story opens straight away; several open the chooser, and the song's other films follow on.
  const openStory = (story = songStory) => {
    if (!story) return;
    setShowStories(false);
    void storyPlayer.watch(story, songStoryList.length > 1 ? { list: songStoryList } : { fromTab: true });
  };
  // Neutral until the plan is known, so Premium listeners never see the lock flash.
  const storyLocked = !!songStory && storyPlayer.accessResolved && !storyPlayer.canWatch;
  const lyricsText = useMemo(
    () => (lrcLines.length ? lrcLines.map((l) => l.text).filter(Boolean).join("\n") : staticLyrics || ""),
    [lrcLines, staticLyrics],
  );
  const navigate = useNavigate();
  const [isFav, setIsFav] = useState(false);
  const [legacySaved, setLegacySaved] = useState(false);
  const dl = useSongDownload(currentSong?.id ?? "");
  const dlUi = legacySaved && !dl.status ? "done" : downloadUiState(dl.status, dl.active);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const [showAddToPlaylist, setShowAddToPlaylist] = useState(false);
  const freeIds = useFreeSongIds();
  /** Free songs are fully open (save, karaoke recording) to every listener. */
  const canDl = canUseSong(isPremium, currentSong, freeIds);
  const canRecord = canDl;
  const VolumeIcon = volume === 0 ? VolumeX : Volume2;

  useEffect(() => {
    if (!currentSong || dl.status) { setLegacySaved(false); return; }
    checkDownloaded(currentSong.id).then(setLegacySaved).catch(() => setLegacySaved(false));
  }, [currentSong?.id, dl.status]);

  const handleDl = useCallback(async () => {
    if (!currentSong?.audioUrl) return;
    if (!canDl) { setShowUpgrade(true); return; }
    try {
      await saveDownload(currentSong.id, currentSong.audioUrl, {
        id: currentSong.id, title: currentSong.title, artist: currentSong.artist,
        coverUrl: currentSong.coverUrl, lyricsLrc: currentSong.lyricsLrc,
        durationSeconds: currentSong.durationSeconds || 0, album: currentSong.album,
        isFreeDownload: isFreeSong(currentSong, freeIds), downloadedAt: Date.now(),
      }, currentSong.instrumentalUrl);
      toast.success(`Saved “${currentSong.title}” for offline listening`);
    } catch (e) {
      const msg = (e as Error)?.message || "";
      if (msg !== "Download cancelled") toast.error(msg.startsWith("Sign in") ? msg : "Couldn't save this song — tap to try again");
    }
  }, [currentSong, canDl, freeIds]);
  const dlMenuAction = () => {
    if (!currentSong?.audioUrl) return;
    if (dlUi === "downloading" || dlUi === "queued") pauseItem(currentSong.id);
    else if (dlUi === "paused" || dlUi === "error") retryDownload(currentSong.id);
    else if (dlUi !== "done") handleDl();
  };
  const dlMenuLabel = dlUi === "done" ? "Saved for offline" : dlUi === "downloading" ? `Saving… ${dl.pct}% · tap to pause`
    : dlUi === "queued" ? (dl.waitingWifi ? "Waiting for Wi-Fi · tap to pause" : "Waiting to save · tap to pause")
    : dlUi === "paused" ? "Paused · tap to continue" : dlUi === "error" ? "Couldn't save · try again" : "Download";

  useEffect(() => {
    if (!user || !currentSong) { setIsFav(false); return; }
    supabase.from("favorites").select("id").eq("user_id", user.id).eq("song_id", currentSong.id).maybeSingle()
      .then(({ data }) => setIsFav(!!data));
  }, [user, currentSong?.id]);

  // The heart fills on the first tap; the save happens in the background and undoes itself if it fails.
  const favBusy = useRef(false);
  const toggleFavorite = async () => {
    if (!user || !currentSong) { toast.error("Sign in to add favorites"); return; }
    if (favBusy.current) return;
    favBusy.current = true;
    const next = !isFav;
    setIsFav(next);
    const { error } = next
      ? await supabase.from("favorites").insert({ user_id: user.id, song_id: currentSong.id })
      : await supabase.from("favorites").delete().eq("user_id", user.id).eq("song_id", currentSong.id);
    favBusy.current = false;
    if (error && !(next && (error as { code?: string }).code === "23505")) {
      setIsFav(!next);
      toast.error("Couldn't update your favourites — please try again");
    }
  };

  useEffect(() => {
    if (!lyricsContainerRef.current || activeLrcIndex < 0) return;
    const el = lineRefs.current[activeLrcIndex];
    if (!el) return;
    const container = lyricsContainerRef.current;
    const containerHeight = container.clientHeight;
    const elTop = el.offsetTop;
    const elHeight = el.clientHeight;
    const scrollTarget = elTop - containerHeight / 2 + elHeight / 2;
    container.scrollTo({ top: scrollTarget, behavior: "smooth" });
  }, [activeLrcIndex]);

  if (!currentSong) return null;

  const getLineStyle = (index: number) => {
    // In recording mode, all lines stay gold-highlighted
    if (isRecordingActive) {
      if (activeLrcIndex < 0) return "text-base text-gold/70";
      if (index === activeLrcIndex) return "text-2xl font-bold text-gold scale-[1.02] opacity-100";
      const distance = Math.abs(index - activeLrcIndex);
      if (distance === 1) return "text-base text-gold/70 opacity-80";
      if (distance === 2) return "text-sm text-gold/60 opacity-60";
      return "text-sm text-gold/50 opacity-50";
    }
    const distance = Math.abs(index - activeLrcIndex);
    if (activeLrcIndex < 0) return "text-base text-white";
    if (index === activeLrcIndex) return "text-2xl font-bold text-gold scale-[1.02] opacity-100";
    if (distance === 1) return "text-base text-white opacity-80";
    if (distance === 2) return "text-sm text-white opacity-60";
    return "text-sm text-white opacity-40 blur-[0.5px]";
  };

  const RepeatIcon = repeatMode === "one" ? Repeat1 : Repeat;

  return (
    <>
    <div className="fixed inset-0 z-50 flex flex-col overflow-hidden">
      <div className="absolute inset-0 bg-background" />
      <div className="absolute inset-0 transition-all duration-700" style={dominantColor ? { background: `linear-gradient(180deg, rgb(${dominantColor}) 0%, rgba(${dominantColor}, 0.75) 40%, hsl(var(--background)) 100%)`, transition: 'background 700ms ease' } : undefined}>
        {!dominantColor && <div className="absolute inset-0 gradient-purple opacity-30" />}
      </div>

      <div className="relative flex flex-col h-full">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 flex-shrink-0 safe-top">
          <button onClick={toggleExpanded} aria-label="Minimize player" className="text-white hover:text-white/80 transition-colors p-1">
            <ChevronDown className="w-7 h-7" />
          </button>
          <div className="text-center">
            <p className="text-[10px] text-foreground uppercase tracking-[0.2em] font-medium">Now Playing</p>
          </div>
          <div className="flex items-center gap-3">
            {/* Desktop: show all action buttons inline */}
            {!isMobile && (
              <>
                {user && enabled("playlists") && (
                  <button onClick={() => setShowAddToPlaylist(true)} className="text-muted-foreground hover:text-foreground p-1" title="Add to Playlist">
                    <ListPlus className="w-5 h-5" />
                  </button>
                )}
                {currentSong?.audioUrl && (
                  <DownloadButton
                    songId={currentSong.id}
                    title={currentSong.title}
                    onDownload={handleDl}
                    saved={legacySaved}
                    needsPremium={!canDl}
                    size="md"
                    className="-my-2"
                  />
                )}
                {recordFeatureEnabled && (canRecord ? (
                  <button onClick={() => { if (!isKaraoke) toggleKaraoke(); setShowRecorder(true); }} className="text-destructive/70 hover:text-destructive p-1" title="Record Karaoke">
                    <Disc3 className={`w-5 h-5 ${isRecordingActive ? "animate-spin" : ""}`} />
                  </button>
                ) : (
                  <button onClick={() => setShowUpgrade(true)} className="text-gold/50 p-1" title="Record (Premium)">
                    <Crown className="w-4 h-4" />
                  </button>
                ))}
                <button onClick={() => setShowQueue(q => !q)} className={`p-1 transition-colors ${showQueue ? "text-gold" : "text-muted-foreground hover:text-foreground"}`} title="Queue">
                  <ListMusic className="w-5 h-5" />
                </button>
                <div className="flex items-center gap-1.5">
                  <button onClick={() => setVolume(volume === 0 ? 0.7 : 0)} className="p-1 text-muted-foreground hover:text-foreground">
                    <VolumeIcon className="w-5 h-5" />
                  </button>
                  <Slider value={[volume * 100]} onValueChange={([v]) => setVolume(v / 100)} max={100} step={1} className="w-20" />
                </div>
              </>
            )}
            {currentSong && (
              <ShareTrackButton
                track={{ id: currentSong.id, title: currentSong.title, artist: currentSong.artist, coverUrl: currentSong.coverUrl }}
                className="text-white hover:text-white/80 transition-colors p-1"
                iconClassName="w-5 h-5"
              />
            )}
            <button onClick={toggleFavorite} className={`transition-colors p-1 ${isFav ? "text-gold" : "text-white hover:text-white/80"}`}>
              <Heart className="w-5 h-5" fill={isFav ? "currentColor" : "none"} />
            </button>
            {/* Mobile: 3-dot menu */}
            {isMobile && (
              <button onClick={() => setShowMobileMenu(true)} aria-label="More options" className="text-white hover:text-white/80 p-1">
                <MoreVertical className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Song header (always visible) */}
        <div className="px-6 pb-3 flex-shrink-0 flex items-center gap-3">
          <button onClick={() => setShowLyrics(prev => !prev)} className="flex items-center gap-3 flex-1 min-w-0">
            <div className="w-12 h-12 rounded-xl gradient-purple flex-shrink-0 flex items-center justify-center glow-gold overflow-hidden">
              {currentSong.coverUrl ? (
                <img src={currentSong.coverUrl} alt="" className="w-full h-full object-cover" />
              ) : (
                <Music className="w-6 h-6 text-gold/40" />
              )}
            </div>
            <div className="text-left min-w-0">
              <h2 className="text-base font-serif font-bold text-foreground truncate">{currentSong.title}</h2>
              <p className="text-xs font-semibold text-foreground"><ArtistLinks artist={currentSong.artist} /></p>
            </div>
          </button>
          {/* Artwork / Lyrics toggle — always visible in every view */}
          <button
            onClick={() => setShowLyrics(prev => !prev)}
            className={`flex-shrink-0 flex items-center justify-center w-9 h-9 rounded-full transition-all duration-300 ${
              showLyrics ? "bg-secondary/80 text-foreground hover:bg-secondary" : "bg-gold/15 text-gold border border-gold/30"
            }`}
            title={showLyrics ? "Show artwork" : "Show lyrics"}
            aria-label={showLyrics ? "Show artwork" : "Show lyrics"}
          >
            {showLyrics ? <Disc3 className="w-4 h-4" /> : <Type className="w-4 h-4" />}
          </button>
          {lyricsText && mode !== "video" && (
            <LyricsShareButton song={currentSong} lyrics={lyricsText} isPremium={isPremium} onUpgrade={() => setShowUpgrade(true)} />
          )}
        </div>


        {/* 3-mode segmented pill: Song | Karaoke | Video */}
        <div className="flex justify-center items-center gap-1.5 mb-3 px-6 flex-shrink-0 flex-wrap">
          {/* Under 420px: equal-width columns, labels only, so up to four tabs stay on one line. */}
          <div className="flex items-center p-1 rounded-full bg-secondary/60 glass-card w-full min-[420px]:w-auto" role="tablist" aria-label="Player mode">
            {([
              { id: "song", label: "Song", Icon: Music },
              ...(enabled("karaoke") ? [{ id: "karaoke", label: "Karaoke", Icon: Mic2 }] : []),
              ...(enabled("video") && videos.length ? [{ id: "video", label: "Video", Icon: Video }] : []),
              ...(songStory ? [{ id: "story", label: SOH_COPY.tab, Icon: Clapperboard }] : []),
            ] as const).map(({ id, label, Icon }) => (
              <button
                key={id}
                role="tab"
                aria-selected={mode === id}
                aria-label={id === "story" ? [storyLocked ? SOH_COPY.tabLocked : SOH_COPY.tab, songStoryList.length > 1 ? `${songStoryList.length} stories` : ""].filter(Boolean).join(", ") : undefined}
                aria-haspopup={id === "story" && songStoryList.length > 1 ? "dialog" : undefined}
                onClick={() => (id === "story" ? (songStoryList.length > 1 ? setShowStories(true) : openStory()) : switchMode(id as PlayerMode))}
                className={`relative flex flex-1 min-[420px]:flex-none items-center justify-center gap-1.5 min-h-[44px] min-[420px]:min-h-0 px-0 min-[420px]:px-4 py-1.5 rounded-full text-xs leading-none whitespace-nowrap font-semibold transition-all duration-300 ${
                  mode === id ? "gradient-gold text-primary-foreground shadow-lg" : "text-foreground hover:text-gold"
                }`}
              >
                <Icon className="w-3.5 h-3.5 hidden min-[420px]:block" aria-hidden /> {label}
                {id === "story" && songStoryList.length > 1 && (
                  <span aria-hidden className="min-w-[16px] h-4 px-1 rounded-full bg-gold/20 text-gold text-[10px] leading-4 text-center tabular-nums">{songStoryList.length}</span>
                )}
                {id === "story" && storyLocked && (
                  <span aria-hidden className="absolute -top-1 right-0.5 w-4 h-4 rounded-full bg-background border border-gold/60 flex items-center justify-center"><Lock className="w-2.5 h-2.5 text-gold" /></span>
                )}
              </button>
            ))}
          </div>
          {mode !== "video" && enabled("translations") && <LyricsLanguageSheet />}
          {recordFeatureEnabled && (canRecord ? (
            <button
              onClick={() => { if (!isKaraoke) toggleKaraoke(); setShowRecorder(true); setShowLyrics(true); }}
              className={`flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold transition-all duration-300 ${
                isRecordingActive
                  ? "bg-destructive text-destructive-foreground shadow-[0_0_12px_hsl(var(--destructive)/0.5)] animate-pulse border border-destructive/40"
                  : "bg-destructive/10 text-destructive hover:bg-destructive/20 border border-destructive/30"
              }`}
            >
              <Disc3 className={`w-3.5 h-3.5 ${isRecordingActive ? "animate-spin" : ""}`} /> Record
            </button>
          ) : (
            <button
              onClick={() => setShowUpgrade(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-gold/10 text-gold/70 border border-gold/20"
            >
              <Crown className="w-3.5 h-3.5" /> Record
            </button>
          ))}
        </div>


        {/* Karaoke Recorder Panel - minimizable */}
        {showRecorder && canRecord && currentSong && (
          <div className={`px-6 mb-3 flex-shrink-0 ${recorderMinimized ? 'hidden' : ''}`}>
            <KaraokeRecorder
              songId={currentSong.id}
              allowed={canRecord}
              songTitle={currentSong.title}
              instrumentalUrl={currentSong.instrumentalUrl}
              isKaraokeMode={isKaraoke}
              onClose={() => { setShowRecorder(false); setIsRecordingActive(false); setRecorderMinimized(false); }}
              onRecordingStateChange={(active) => setIsRecordingActive(active)}
              onMinimize={() => setRecorderMinimized(true)}
              externalStopRef={recorderStopRef}
            />
          </div>
        )}

        {/* Main view: video, artwork or synced lyrics (desktop Video mode adds the Up Next panel beside it) */}
        <div className={(showUpNext || karaokePanel) && isDesktop ? "flex-1 min-h-0 flex gap-[11px] px-4 pb-4" : "contents"}>
        <div className={(showUpNext || karaokePanel) && isDesktop ? "flex-1 min-w-0 min-h-0 flex flex-col" : "contents"}>
        {mode === "video" && videos[0] ? (
          <div ref={setRegionEl} className="flex-1 min-h-0 flex flex-col" style={showUpNext && !isDesktop ? { touchAction: "pan-x pinch-zoom" } : undefined}>
            <VideoMode
              video={videos[0]}
              startAt={videoStart}
              positionRef={videoPosRef}
              onEnded={handleVideoEnded}
              onPrev={prevVideoTarget >= 0 ? handlePrev : undefined}
              onNext={advanceVideo}
              playingRef={videoPlayingRef}
              frameRef={setFrameEl}
              slotRef={setSlotEl}
              status={videoStatus}
              repeatOne={repeatMode === "one"}
              progressKey={currentSong.id}
              shuffleOn={shuffleOn}
              onShuffle={toggleVideoShuffle}
              repeatMode={repeatMode}
              onRepeat={cycleRepeat}
              tightBottom={showUpNext && !isDesktop}
              pending={swappingVideo}
              overlay={
                <UpNextCountdown
                  status={videoStatus}
                  show={autoplay && !swappingVideo && repeatMode !== "one" && cancelledFor !== currentSong.id && !upNextOpen && (!isFullscreen || window.innerWidth >= 640)}
                  song={upNext.length ? queue[upNext[0]] : undefined}
                  thumb={upNext.length ? queueVideos.info(queue[upNext[0]].id)?.thumb : null}
                  onPlayNow={advanceVideo}
                  onCancel={() => setCancelledFor(currentSong.id)}
                />
              }
            />
            {!isFullscreen && <VideoComments videoId={videos[0].id} />}
            {showUpNext && !isDesktop && (
              <div aria-hidden="true" className="flex-shrink-0" style={{ height: `calc(${PEEK_HEIGHT}px + env(safe-area-inset-bottom, 0px))` }} />
            )}
          </div>
        ) : !showLyrics ? (
          <div className="flex-1 flex flex-col items-center justify-center px-8 min-h-0">
            <div className="relative w-full max-w-[280px] aspect-square">
            <button onClick={() => setShowLyrics(true)} className="w-full h-full">
              <div className="w-full h-full rounded-3xl gradient-purple flex items-center justify-center glow-gold shadow-2xl overflow-hidden">
                {enabled("motion") && motionArtworkUrl && useMotionArtwork && !motionArtworkFailed ? (
                  <div className="relative w-full h-full">
                    {currentSong.coverUrl ? <img src={currentSong.coverUrl} alt={currentSong.title} className="absolute inset-0 w-full h-full rounded-3xl object-cover" /> : <Music className="absolute inset-0 m-auto w-24 h-24 text-gold/30" />}
                    <video
                      src={motionArtworkUrl}
                      poster={currentSong.coverUrl}
                      autoPlay muted loop playsInline preload="metadata"
                      onCanPlay={(event) => { setMotionArtworkReady(true); event.currentTarget.play().catch(() => {}); }}
                      onError={() => { setMotionArtworkFailed(true); setMotionArtworkReady(false); }}
                      aria-label={`${currentSong.title} motion artwork`}
                      className={`absolute inset-0 w-full h-full rounded-3xl object-cover transition-opacity duration-500 ${motionArtworkReady ? "opacity-100" : "opacity-0"}`}
                    />
                  </div>
                ) : currentSong.coverUrl ? (
                  <img src={currentSong.coverUrl} alt={currentSong.title} className="w-full h-full rounded-3xl object-cover" />
                ) : (
                  <Music className="w-24 h-24 text-gold/30" />
                )}
              </div>
            </button>
            {enabled("motion") && motionArtworkUrl && (
              <div className="absolute bottom-3 right-3 flex items-center p-1 rounded-full bg-background/80 border border-border backdrop-blur-md" aria-label="Artwork style">
                <Button type="button" variant="ghost" size="icon" onClick={() => selectArtworkStyle(false)} className={`w-8 h-8 rounded-full ${!useMotionArtwork ? "bg-gold/20 text-gold" : "text-muted-foreground"}`} aria-label="Use image artwork"><ImageIcon className="w-4 h-4" /></Button>
                <Button type="button" variant="ghost" size="icon" onClick={() => selectArtworkStyle(true)} className={`w-8 h-8 rounded-full ${useMotionArtwork ? "bg-gold/20 text-gold" : "text-muted-foreground"}`} aria-label="Use motion artwork"><Film className="w-4 h-4" /></Button>
              </div>
            )}
            </div>
            <div className="mt-6 text-center w-full px-4">
              {currentSong.album && <p className="text-xs text-muted-foreground/60 mt-0.5">{currentSong.album}</p>}
            </div>
          </div>
        ) : (
          <div
            ref={lyricsContainerRef}
            // Copying lyrics is a Premium feature: others can read but not select or copy them.
            onCopy={isPremium ? undefined : (e) => { e.preventDefault(); setShowUpgrade(true); }}
            className={`flex-1 overflow-y-auto scrollbar-hide px-6 relative min-h-0 ${isPremium ? "selectable" : "select-none"}`}
          >
            {lrcLines.length > 0 ? (
              <div className="py-[40vh] space-y-5">
                {lrcLines.map((line, i) => (
                  <p
                    key={i}
                    ref={(el) => { lineRefs.current[i] = el; }}
                    onClick={() => { if (duration > 0) seekTo((line.time / duration) * 100); }}
                    className={`text-center font-serif leading-relaxed transition-all duration-500 ease-out cursor-pointer hover:opacity-100 ${getLineStyle(i)}`}
                  >
                    {line.text || "♪"}
                  </p>
                ))}
              </div>
            ) : staticLyrics ? (
              <div className="py-12 px-2 whitespace-pre-line text-center font-serif text-lg sm:text-xl leading-relaxed text-foreground/90">
                {staticLyrics}
              </div>
            ) : (
              <div className="flex items-center justify-center h-full">
                <div className="text-center">
                  <Music className="w-12 h-12 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-muted-foreground text-sm">No lyrics available</p>
                </div>
              </div>
            )}
          </div>
        )}
        </div>
        {karaokePanel && isDesktop && <KaraokeUpNextPanel />}
        {showUpNext && isDesktop && (
          <UpNextSheet
            variant="panel" open onOpenChange={() => {}} upNext={upNext} videos={queueVideos} status={videoStatus}
            autoplay={autoplay} setAutoplay={setAutoplay} onPlayIndex={playUpNextIndex} onNext={advanceVideo} onUpgrade={() => setShowUpgrade(true)}
          />
        )}
        </div>

        {/* Floating minimized recorder bar - shows stop button over lyrics */}
        {showRecorder && recorderMinimized && isRecordingActive && (
          <div className="flex-shrink-0 px-6 py-2">
            <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-destructive/10 border border-destructive/30 animate-pulse">
              <div className="flex items-center gap-2">
                <Mic2 className="w-4 h-4 text-destructive" />
                <span className="text-xs font-semibold text-destructive">Recording…</span>
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setRecorderMinimized(false)} className="w-7 h-7 rounded-full bg-muted/60 flex items-center justify-center">
                  <Maximize2 className="w-3.5 h-3.5 text-muted-foreground" />
                </button>
                <button
                  onClick={() => {
                    recorderStopRef.current?.();
                    setRecorderMinimized(false);
                  }}
                  className="w-9 h-9 rounded-full bg-destructive flex items-center justify-center shadow-lg"
                >
                  <Square className="w-4 h-4 text-white" fill="currentColor" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Bottom Controls - hidden during active recording */}
        {!isRecordingActive && mode !== "video" && (
        <div className="flex-shrink-0 px-6 pt-2 safe-bottom" style={{ paddingBottom: karaokePanel && !isDesktop ? '0.75rem' : 'max(1.5rem, env(safe-area-inset-bottom))' }}>
          <div className="mb-4 group/progress">
            <PlaybackProgress value={progress} onValueChange={seekTo} ariaLabel="Song position" className="mb-1.5" />
            <div className="flex justify-between text-[11px] text-muted-foreground font-medium">
              <span>{formatTime(currentTime)}</span>
              <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
            </div>
          </div>

          <div className="flex items-center justify-center gap-8">
            <button onClick={toggleShuffle} className={`transition-all duration-200 hover:scale-110 ${shuffleOn ? "text-gold" : "text-muted-foreground hover:text-foreground"}`}>
              <Shuffle className="w-5 h-5" />
            </button>
            <button onClick={handlePrev} aria-label="Previous song" className="text-foreground hover:text-gold hover:scale-110 transition-all duration-200 active:scale-95">
              <SkipBack className="w-7 h-7" fill="currentColor" />
            </button>
            <button onClick={togglePlay}
              className="w-[72px] h-[72px] rounded-full bg-gradient-to-br from-gold via-gold-light to-gold flex items-center justify-center shadow-[0_6px_30px_hsl(43_70%_53%/0.6)] ring-2 ring-white/20 hover:scale-105 active:scale-95 transition-all duration-200"
            >
              {isPlaying ? <Pause className="w-8 h-8 text-white drop-shadow-sm" fill="currentColor" /> : <Play className="w-8 h-8 text-white ml-1 drop-shadow-sm" fill="currentColor" />}
            </button>
            <button onClick={handleNext} aria-label="Next song" className="text-foreground hover:text-gold hover:scale-110 transition-all duration-200 active:scale-95">
              <SkipForward className="w-7 h-7" fill="currentColor" />
            </button>
            <button onClick={cycleRepeat} className={`relative transition-all duration-200 hover:scale-110 ${repeatMode !== "off" ? "text-gold" : "text-muted-foreground hover:text-foreground"}`}>
              <RepeatIcon className="w-5 h-5" />
              {repeatMode === "one" && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-gold shadow-[0_0_6px_hsl(43_70%_53%/0.8)]" />
              )}
            </button>
          </div>
        </div>
        )}

        {showUpNext && !isDesktop && (
          <UpNextSheet
            variant="sheet" open={upNextOpen} onOpenChange={setUpNextOpen} upNext={upNext} videos={queueVideos} status={videoStatus}
            autoplay={autoplay} setAutoplay={setAutoplay} onPlayIndex={playUpNextIndex} onNext={advanceVideo} onUpgrade={() => setShowUpgrade(true)}
            frameEl={frameEl} slotEl={slotEl} regionEl={regionEl}
          />
        )}
        {karaokePanel && !isDesktop && (
          <>
            <div aria-hidden="true" className="flex-shrink-0" style={{ height: `calc(${PEEK_HEIGHT}px + env(safe-area-inset-bottom, 0px))` }} />
            <KaraokeUpNextSheet open={upNextOpen} onOpenChange={setUpNextOpen} onNext={handleNext} />
          </>
        )}
      </div>
    </div>

    {/* Premium Upgrade Modal */}
    <Dialog open={showUpgrade} onOpenChange={setShowUpgrade}>
      <DialogContent className="max-w-sm text-center">
        <div className="flex flex-col items-center gap-4 py-4">
          <div className="w-16 h-16 rounded-full bg-gold/20 flex items-center justify-center">
            <Crown className="w-8 h-8 text-gold" />
          </div>
          <h3 className="text-xl font-serif font-bold text-foreground">Upgrade to Premium</h3>
          <p className="text-sm text-muted-foreground">Download songs for offline playback, access karaoke mode, and more — starting at just 2 Espees/month!</p>
          <Button className="gradient-gold text-primary-foreground w-full" onClick={() => { setShowUpgrade(false); navigate("/subscription"); }}>
            View Plans
          </Button>
          <Button variant="ghost" className="w-full" onClick={() => setShowUpgrade(false)}>
            Maybe Later
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    {currentSong && (
      <AddToPlaylistModal open={showAddToPlaylist} onOpenChange={setShowAddToPlaylist} songId={currentSong.id} songTitle={currentSong.title} />
    )}

    {/* Mobile 3-dot Menu Sheet */}
    <SongStoriesSheet open={showStories && songStoryList.length > 1} onOpenChange={setShowStories} stories={songStoryList}
      songTitle={currentSong?.title} locked={storyLocked} opening={storyPlayer.opening} onPick={openStory} />
    <Sheet open={showMobileMenu} onOpenChange={setShowMobileMenu}>
      <SheetContent side="bottom" className="rounded-t-2xl">
        <SheetHeader>
          <SheetTitle className="text-sm">Player Options</SheetTitle>
        </SheetHeader>
        <nav className="py-2 space-y-1">
          {/* Download */}
          <button
            onClick={() => { setShowMobileMenu(false); dlMenuAction(); }}
            aria-label={currentSong ? `${dlMenuLabel} — ${currentSong.title}` : dlMenuLabel}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground"
          >
            {dlUi === "done" ? <Check className="w-5 h-5 text-offline-accent" aria-hidden="true" />
              : !canDl && dlUi === "idle" ? <Lock className="w-5 h-5 text-offline-accent" aria-hidden="true" />
              : <Download className={`w-5 h-5 ${dlUi === "queued" || dlUi === "downloading" ? "motion-safe:animate-pulse text-offline-accent" : ""}`} aria-hidden="true" />}
            <span className="flex-1 text-left">{dlMenuLabel}</span>
            {!canDl && dlUi === "idle" && <span className="text-[10px] font-semibold text-offline-accent">Premium</span>}
          </button>
          {/* Record */}
          {recordFeatureEnabled && (
            <button
              onClick={() => { setShowMobileMenu(false); if (canRecord) { if (!isKaraoke) toggleKaraoke(); setShowRecorder(true); } else setShowUpgrade(true); }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground"
            >
              <Disc3 className={`w-5 h-5 ${isRecordingActive ? "animate-spin text-destructive" : "text-destructive/70"}`} />
              Record Karaoke
              {!canRecord && <Crown className="w-3.5 h-3.5 text-gold ml-auto" />}
            </button>
          )}
          {/* Karaoke Toggle */}
          {enabled("karaoke") && <button
            onClick={() => { setShowMobileMenu(false); toggleKaraoke(); }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground"
          >
            <Mic2 className={`w-5 h-5 ${isKaraoke ? "text-gold" : ""}`} />
            {isKaraoke ? "Switch to Full Song" : "Switch to Karaoke"}
          </button>}
          {enabled("stage") && <button
            onClick={() => { setShowMobileMenu(false); navigate("/stage"); }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground"
          >
            <Presentation className="w-5 h-5 text-gold" />
            Open Stage Mode
          </button>}
          {/* Queue */}
          <button
            onClick={() => { setShowMobileMenu(false); setShowQueue(q => !q); }}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground"
          >
            <ListMusic className="w-5 h-5" />
            Queue ({queue.length})
          </button>
          {/* Volume */}
          <div className="flex items-center gap-3 px-4 py-3">
            <button onClick={() => setVolume(volume === 0 ? 0.7 : 0)} className="text-muted-foreground">
              <VolumeIcon className="w-5 h-5" />
            </button>
            <Slider value={[volume * 100]} onValueChange={([v]) => setVolume(v / 100)} max={100} step={1} className="flex-1" />
          </div>
          {/* Add to Playlist */}
          {user && enabled("playlists") && (
            <button
              onClick={() => { setShowMobileMenu(false); setShowAddToPlaylist(true); }}
              className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground"
            >
              <ListPlus className="w-5 h-5" />
              Add to Playlist
            </button>
          )}
          {/* Share */}
          {currentSong && (
            <ShareTrackButton
              track={{ id: currentSong.id, title: currentSong.title, artist: currentSong.artist, coverUrl: currentSong.coverUrl }}
              trigger={
                <button className="w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm hover:bg-muted transition-colors text-foreground">
                  <Share2 className="w-5 h-5" />
                  Share Track
                </button>
              }
            />
          )}
        </nav>
      </SheetContent>
    </Sheet>

    {/* Queue Panel */}
    {showQueue && (
      <div className="fixed bottom-0 left-0 right-0 z-[60] h-[50vh] rounded-t-xl border-t border-border bg-card shadow-2xl overflow-hidden animate-fade-in-up">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between">
          <h4 className="text-sm font-semibold text-foreground">Queue</h4>
          <button onClick={() => setShowQueue(false)} className="text-muted-foreground hover:text-foreground"><MoreVertical className="w-4 h-4 rotate-90" /></button>
        </div>
        <div className="overflow-y-auto h-[calc(50vh-48px)] scrollbar-hide">
          {queue.map((song, i) => (
            <div key={`${song.id}-${i}`} className={`flex items-center gap-3 px-4 py-2.5 text-sm ${i === queueIndex ? "bg-gold/10 text-gold" : "text-foreground hover:bg-muted/40"}`}>
              <span className="w-5 text-xs text-muted-foreground text-right">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{song.title}</p>
                <p className="truncate text-xs text-foreground"><ArtistLinks artist={song.artist} /></p>
              </div>
            </div>
          ))}
          {queue.length === 0 && <p className="text-xs text-muted-foreground text-center py-6">Queue is empty</p>}
        </div>
      </div>
    )}
    </>
  );
};

export default ExpandedPlayer;
