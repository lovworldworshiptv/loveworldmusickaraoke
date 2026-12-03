import { describe, expect, it } from "vitest";
import { recapCardData, recapTime, type ListeningRecap } from "./listeningRecap";

const track = (id: string, title: string, plays: number) => ({ id, title, plays, artist: "Loveworld Singers", cover_url: null, seconds: 60 });
const data: ListeningRecap = {
  joined_at: "2025-01-01T00:00:00Z", generated_at: "2026-12-03T00:00:00Z", tracked_since: "2025-01-02T00:00:00Z",
  total_plays: 15, song_plays: 8, karaoke_plays: 3, video_plays: 4, listening_seconds: 3660, game_plays: 7,
  top_songs: [track("s", "The Healing Christ", 8)], top_karaoke: [track("k", "Holy Spirit", 3)], top_videos: [track("v", "Glorious King", 4)],
  top_categories: [{ id: "c", name: "Worship", cover_url: null, plays: 8 }],
  top_games: [{ mode: "lyrics", plays: 7, best_score: 80, best_streak: 5 }],
};
describe("lifetime listening wrap", () => {
  it("keeps Full Song, Karaoke and Video winners separate", () => {
    expect(recapCardData(data, "songs").title).toBe("The Healing Christ");
    expect(recapCardData(data, "karaoke").title).toBe("Holy Spirit");
    expect(recapCardData(data, "videos").title).toBe("Glorious King");
  });
  it("includes the most listened category in the summary", () => {
    expect(recapCardData(data, "summary").rows[0].detail).toBe("Worship");
  });
  it("uses game sessions for the most played game", () => {
    expect(recapCardData(data, "games").title).toBe("Lyrics SongMatch");
    expect(recapCardData(data, "games").metric).toBe("7");
  });
  it("does not turn missing activity into fabricated winners", () => {
    expect(recapCardData({ ...data, top_karaoke: [] }, "karaoke").empty).toBe(true);
    expect(recapCardData({ ...data, top_karaoke: [] }, "karaoke").metric).toBe("0");
  });
  it("uses recorded seconds, not estimated track durations", () => {
    expect(recapTime(3660)).toBe("1h 1m");
    expect(recapTime(0)).toBe("0 min");
  });
});