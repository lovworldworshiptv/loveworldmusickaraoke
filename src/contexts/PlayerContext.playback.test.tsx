import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, act, waitFor } from "@testing-library/react";
import { StrictMode } from "react";

const featureState = vi.hoisted(() => ({ karaoke: true, video: true, translations: true }));
const lyricsState = vi.hoisted(() => ({ current: null as null | { lyrics_lrc: string | null; lyrics_text: string | null } }));
vi.mock("@/contexts/FeatureContext", () => ({
  useFeatures: () => ({ enabled: (id: keyof typeof featureState) => featureState[id] !== false }),
}));

// Backend mock: signed-out listener, every query resolves empty.
vi.mock("@/integrations/supabase/client", () => {
  return {
    supabase: {
      auth: {
        getUser: async () => ({ data: { user: null } }),
        getSession: async () => ({ data: { session: null } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      },
      from: (table: string) => {
        const tableQuery: any = new Proxy({}, {
          get: (_t, prop) => {
            if (prop === "then") return (res: any) => Promise.resolve({ data: table === "songs" ? lyricsState.current : null, error: null }).then(res);
            if (prop === "maybeSingle") return () => Promise.resolve({ data: table === "songs" ? lyricsState.current : null, error: null });
            return () => tableQuery;
          },
        });
        return tableQuery;
      },
      rpc: async () => ({ data: null, error: null }),
    },
  };
});

// Fake audio element that tracks which instances are actually sounding.
const created: FakeAudio[] = [];
class FakeAudio extends EventTarget {
  src: string; paused = true; currentTime = 0; duration = 200; volume = 1;
  onended: (() => void) | null = null;
  constructor(src = "") { super(); this.src = src; created.push(this); queueMicrotask(() => this.dispatchEvent(new Event("loadedmetadata"))); }
  play() { this.paused = false; this.dispatchEvent(new Event("play")); return Promise.resolve(); }
  pause() { if (!this.paused) { this.paused = true; this.dispatchEvent(new Event("pause")); } }
}
const playing = () => created.filter((a) => !a.paused);

const continuation = vi.hoisted(() => ({ songs: [] as any[], modes: [] as string[] }));
vi.mock("@/lib/autoContinue", () => ({
  fetchContinuation: async (mode: string) => { continuation.modes.push(mode); return continuation.songs; },
}));

import { PlayerProvider, usePlayer } from "./PlayerContext";
import { LYRICS_UPDATED_EVENT } from "@/lib/lyricsUpdates";

let api: ReturnType<typeof usePlayer>;
function Grab() { api = usePlayer(); return null; }

const songA = { id: "a", title: "A", artist: "Loveworld Singers", audioUrl: "https://x/a.mp3", instrumentalUrl: "https://x/a-inst.mp3" };
const songB = { id: "b", title: "B", artist: "Loveworld Singers", audioUrl: "https://x/b.mp3", instrumentalUrl: "https://x/b-inst.mp3" };
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

beforeEach(() => { lyricsState.current = null; });

describe("playback exclusivity", () => {
  beforeEach(() => {
    created.length = 0; localStorage.clear(); vi.stubGlobal("Audio", FakeAudio as any);
    featureState.karaoke = true; featureState.video = true; featureState.translations = true;
  });

  it("keeps only one audio source active across mode switches and track changes", async () => {
    render(<StrictMode><PlayerProvider><Grab /></PlayerProvider></StrictMode>);

    act(() => api.playSong(songA));
    await waitFor(() => expect(playing()).toHaveLength(1));
    expect(playing()[0].src).toContain("a.mp3");

    act(() => api.toggleKaraoke()); await flush();
    expect(playing()).toHaveLength(1);
    expect(playing()[0].src).toContain("a-inst.mp3");

    act(() => api.toggleKaraoke()); await flush();
    expect(playing()).toHaveLength(1);
    expect(playing()[0].src).toMatch(/a\.mp3$/);

    act(() => api.playSong(songB));
    await waitFor(() => expect(playing()[0]?.src).toContain("b.mp3"));
    expect(playing()).toHaveLength(1);
  });

  it("blocks disabled karaoke and video requests without interrupting the song", async () => {
    featureState.karaoke = false;
    featureState.video = false;
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playSong(songA));
    await waitFor(() => expect(playing()).toHaveLength(1));
    act(() => { api.toggleKaraoke(); api.singThis(songB); api.playVideo(songB); });
    await flush();
    expect(api.isKaraoke).toBe(false);
    expect(api.videoModeRequest).toBe(false);
    expect(api.karaokeModeRequest).toBe(false);
    expect(playing()).toHaveLength(1);
    expect(playing()[0].src).toMatch(/a\.mp3$/);
  });
});

describe("fresh synchronized lyrics", () => {
  beforeEach(() => {
    created.length = 0; localStorage.clear(); vi.stubGlobal("Audio", FakeAudio as any);
    featureState.karaoke = true; featureState.video = true; featureState.translations = true;
  });

  it("loads the latest default English timing even when the tapped song has an old copy", async () => {
    lyricsState.current = { lyrics_lrc: "[00:04.25]You are the Christ", lyrics_text: null };
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playSong({ ...songA, lyricsLrc: "[00:01.00]Old timing" }));
    await waitFor(() => expect(api.lrcLines).toEqual([{ time: 4.25, text: "You are the Christ" }]));
    expect(api.currentSong?.lyricsLrc).toBe("[00:04.25]You are the Christ");
    expect(playing()).toHaveLength(1);
  });

  it("applies an admin lyric save to the open song without restarting its audio", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playSong({ ...songA, lyricsLrc: "[00:01.00]Old timing" }));
    await waitFor(() => expect(playing()).toHaveLength(1));
    const sounding = playing()[0];
    const audioCount = created.length;

    act(() => window.dispatchEvent(new CustomEvent(LYRICS_UPDATED_EVENT, {
      detail: { songId: "a", languageCode: "en", lyricsLrc: "[00:04.25]You are the Christ", lyricsText: null },
    })));

    expect(api.lrcLines).toEqual([{ time: 4.25, text: "You are the Christ" }]);
    expect(api.currentSong?.lyricsLrc).toBe("[00:04.25]You are the Christ");
    expect(created).toHaveLength(audioCount);
    expect(sounding.paused).toBe(false);
  });
});

describe("continuous play in each mode", () => {
  beforeEach(() => {
    continuation.songs = []; continuation.modes.length = 0;
    created.length = 0; localStorage.clear(); vi.stubGlobal("Audio", FakeAudio as any);
    featureState.karaoke = true; featureState.video = true; featureState.translations = true;
  });

  it("a karaoke rail keeps singing: the next song plays its instrumental when one ends", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.singQueue([songA, songB], 0));
    await waitFor(() => expect(playing()[0]?.src).toContain("a-inst.mp3"));
    act(() => { playing()[0].onended?.(); });
    await waitFor(() => expect(playing()[0]?.src).toContain("b-inst.mp3"));
    expect(api.isKaraoke).toBe(true);
    expect(api.queueIndex).toBe(1);
  });

  it("a video rail queues every song so the next video can follow", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playVideoQueue([songA, songB], 1));
    await waitFor(() => expect(api.currentSong?.id).toBe("b"));
    expect(api.queue.map((s) => s.id)).toEqual(["a", "b"]);
    expect(api.videoModeRequest).toBe(true);
  });

  it("watching a song already in the queue keeps the rest of the queue", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playQueue([songA, songB], 0));
    await waitFor(() => expect(api.currentSong?.id).toBe("a"));
    act(() => api.playVideo(songB));
    await waitFor(() => expect(api.currentSong?.id).toBe("b"));
    expect(api.queue).toHaveLength(2);
  });

  it("skipping back in Video mode goes to the previous song, even mid-track", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playVideoQueue([songA, songB], 1));
    await waitFor(() => expect(api.currentSong?.id).toBe("b"));
    playing()[0].currentTime = 50;
    act(() => api.skipPrev({ autoplay: false, force: true }));
    await waitFor(() => expect(api.currentSong?.id).toBe("a"));
  });

  it("a single sung song starts on its backing track and continues with more karaoke", async () => {
    const songC = { id: "c", title: "C", artist: "Loveworld Singers", audioUrl: "https://x/c.mp3", instrumentalUrl: "https://x/c-inst.mp3" };
    continuation.songs = [songC];
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.singThis(songA));
    await waitFor(() => expect(playing()[0]?.src).toContain("a-inst.mp3"));
    act(() => { playing()[0].onended?.(); });
    await waitFor(() => expect(playing()[0]?.src).toContain("c-inst.mp3"));
    expect(continuation.modes).toEqual(["karaoke"]);
    expect(api.isKaraoke).toBe(true);
  });

  it("karaoke skips queued songs without a backing track", async () => {
    const noInst = { id: "n", title: "N", artist: "Loveworld Singers", audioUrl: "https://x/n.mp3" };
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.singQueue([songA, noInst, songB], 0));
    await waitFor(() => expect(playing()[0]?.src).toContain("a-inst.mp3"));
    act(() => { playing()[0].onended?.(); });
    await waitFor(() => expect(playing()[0]?.src).toContain("b-inst.mp3"));
    expect(api.queueIndex).toBe(2);
  });

  it("a single song keeps playing songs after it ends", async () => {
    continuation.songs = [songB];
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playSong(songA));
    await waitFor(() => expect(playing()[0]?.src).toMatch(/a\.mp3$/));
    act(() => { playing()[0].onended?.(); });
    await waitFor(() => expect(playing()[0]?.src).toMatch(/b\.mp3$/));
    expect(continuation.modes).toEqual(["song"]);
    expect(api.isKaraoke).toBe(false);
  });

  it("video sessions ask for more videos when the list is done", async () => {
    continuation.songs = [songB];
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playVideo(songA));
    await waitFor(() => expect(api.currentSong?.id).toBe("a"));
    expect(api.sessionMode).toBe("video");
    let idx = -1;
    await act(async () => { idx = await api.extendQueue("video"); });
    expect(idx).toBe(1);
    expect(continuation.modes).toEqual(["video"]);
    expect(api.queue.map((s) => s.id)).toEqual(["a", "b"]);
  });

  it("repeat-all loops the list instead of adding new songs", async () => {
    continuation.songs = [{ id: "z", title: "Z", artist: "x", audioUrl: "https://x/z.mp3" }];
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playQueue([songA, songB], 1));
    await waitFor(() => expect(api.currentSong?.id).toBe("b"));
    act(() => api.cycleRepeat());
    await flush();
    act(() => { playing()[0].onended?.(); });
    await waitFor(() => expect(api.currentSong?.id).toBe("a"));
    expect(continuation.modes).toEqual([]);
  });
});

describe("Up Next queue editing", () => {
  const mk = (id: string) => ({ id, title: id.toUpperCase(), artist: "Loveworld Singers", audioUrl: `https://x/${id}.mp3` });
  const five = ["a", "b", "c", "d", "e"].map(mk);
  const ids = () => api.queue.map((s) => s.id);
  beforeEach(() => {
    continuation.songs = []; continuation.modes.length = 0;
    created.length = 0; localStorage.clear(); vi.stubGlobal("Audio", FakeAudio as any);
    featureState.karaoke = true; featureState.video = true; featureState.translations = true;
  });

  it("reorderQueue, removeFromQueue and playNextInQueue keep the playing video current without restarting it", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playVideoQueue(five, 2));
    await waitFor(() => expect(playing()[0]?.src).toContain("c.mp3"));
    const sounding = playing()[0];
    const audiosBefore = created.length;

    act(() => api.reorderQueue(0, 4));
    expect(ids()).toEqual(["b", "c", "d", "e", "a"]);
    expect(api.queueIndex).toBe(1);

    act(() => api.removeFromQueue(0));
    expect(ids()).toEqual(["c", "d", "e", "a"]);
    expect(api.queueIndex).toBe(0);

    act(() => api.playNextInQueue(3));
    expect(ids()).toEqual(["c", "a", "d", "e"]);
    expect(api.queueIndex).toBe(0);

    act(() => api.removeFromQueue(0)); // the playing song can't be removed
    expect(ids()).toEqual(["c", "a", "d", "e"]);

    expect(api.currentSong?.id).toBe("c");
    expect(created.length).toBe(audiosBefore);
    expect(sounding.paused).toBe(false);
  });

  it("after playNextInQueue the chosen song is the one that actually plays next", async () => {
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.playVideoQueue(five, 0));
    await waitFor(() => expect(api.currentSong?.id).toBe("a"));
    act(() => api.playNextInQueue(4));
    act(() => api.skipNext());
    await waitFor(() => expect(api.currentSong?.id).toBe("e"));
  });

  it("with shuffle on, the Up Next order is exactly the order the player follows", async () => {
    const { upNextOrder } = await import("@/lib/videoQueue");
    render(<PlayerProvider><Grab /></PlayerProvider>);
    act(() => api.toggleShuffle());
    await flush();
    act(() => api.playVideoQueue(five, 2));
    await waitFor(() => expect(api.currentSong?.id).toBe("c"));
    const listed = upNextOrder(api.queue, api.queueIndex, api.repeatMode, () => true).map((i) => api.queue[i].id);
    expect(listed).toHaveLength(4);
    const played: string[] = [];
    for (let n = 0; n < 4; n++) {
      act(() => api.skipNext());
      await flush();
      played.push(api.currentSong!.id);
    }
    expect(played).toEqual(listed);
  });
});
