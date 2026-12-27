import { describe, expect, it } from "vitest";
import { heroSlides, canWatchStory, nextProgress, playCountThreshold, railOrder, songStories, sortStoriesByTitle, storyCountBySong, storyAction, type SohStory } from "./sohStories";

const story = (id: string, title: string, extra: Partial<SohStory> = {}) => ({ id, title, sort_order: 0, status: "published", trailer_url: null, ...extra }) as SohStory;

describe("SOH Stories rules", () => {
  it("lets only Premium, trial (isPremium), admins and editors watch the full film", () => {
    expect(canWatchStory({ isPremium: false, isAdmin: false, isEditor: false })).toBe(false);
    expect(canWatchStory({ isPremium: true, isAdmin: false, isEditor: false })).toBe(true);
    expect(canWatchStory({ isPremium: false, isAdmin: true, isEditor: false })).toBe(true);
    expect(canWatchStory({ isPremium: false, isAdmin: false, isEditor: true })).toBe(true);
  });

  it("counts a view after 30 seconds, or half of a film shorter than a minute", () => {
    expect(playCountThreshold(600)).toBe(30);
    expect(playCountThreshold(60)).toBe(30);
    expect(playCountThreshold(40)).toBe(20);
  });

  it("lists stories A-Z by story title by default and Z-A on request", () => {
    const list = [story("1", "The Miracle"), story("2", "A New Song"), story("3", "Zion")];
    expect(sortStoriesByTitle(list).map((s) => s.id)).toEqual(sortStoriesByTitle(list, true).map((s) => s.id).reverse());
    expect(sortStoriesByTitle(list)[2].title).toBe("Zion");
  });

  it("puts the admin's curated stories first on the home rail", () => {
    const list = [story("a", "Alpha"), story("b", "Beta"), story("c", "Gamma")];
    expect(railOrder(list, ["c"]).map((s) => s.id)).toEqual(["c", "a", "b"]);
  });

  it("offers every story connected to a song in the player: films first, then coming soon, never drafts", () => {
    const list = [
      story("soon", "Coming", { song_id: "s1", status: "coming_soon" }),
      story("b", "Second film", { song_id: "s1", sort_order: 2 }),
      story("draft", "Unfinished", { song_id: "s1", status: "draft" }),
      story("a", "First film", { song_id: "s1", sort_order: 1 }),
      story("other", "Another song's film", { song_id: "s2" }),
    ];
    expect(songStories(list, "s1").map((s) => s.id)).toEqual(["a", "b", "soon"]);
    expect(songStories(list, "s2").map((s) => s.id)).toEqual(["other"]);
    expect(storyCountBySong(list)).toEqual({ s1: 4, s2: 1 });
  });

  it("shows no Story capsule for a song without a published film", () => {
    const list = [story("soon", "Coming", { song_id: "s1", status: "coming_soon" }), story("draft", "Unfinished", { song_id: "s1", status: "draft" })];
    expect(songStories(list, "s1")).toEqual([]);
    expect(songStories(list, "missing")).toEqual([]);
    expect(songStories(list, null)).toEqual([]);
  });

  it("never offers the full film for a coming-soon story", () => {
    expect(storyAction({ status: "coming_soon", trailer_url: "https://x/t.mp4" })).toBe("trailer");
    expect(storyAction({ status: "coming_soon", trailer_url: null })).toBe("details");
    expect(storyAction({ status: "published", trailer_url: null })).toBe("film");
  });

  it("keeps a resume point only while a film is in progress", () => {
    expect(nextProgress({}, "s", 3, 100)).toEqual({});
    expect(nextProgress({}, "s", 40, 100, 1).s).toEqual({ t: 40, d: 100, at: 1 });
    expect(nextProgress({ s: { t: 40, d: 100, at: 1 } }, "s", 97, 100)).toEqual({});
  });

  it("shows the admin's hero slides in the admin's order, never drafts, with a featured fallback", () => {
    const list = [story("a", "Alpha"), story("b", "Beta", { status: "coming_soon" }), story("d", "Draft", { status: "draft" })];
    expect(heroSlides(list, ["b", "d", "a"], "a").map((s) => s.id)).toEqual(["b", "a"]);
    expect(heroSlides(list, [], "b").map((s) => s.id)).toEqual(["b"]);
    expect(heroSlides(list, null, null).map((s) => s.id)).toEqual(["a"]);
  });
});
