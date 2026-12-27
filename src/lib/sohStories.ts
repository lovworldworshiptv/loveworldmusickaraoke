import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetchAll";
import { compareTitles } from "@/lib/utils";

/** All SOH Stories wording lives here so every screen says the same thing. */
export const SOH_COPY = {
  tab: "Story",
  tabLocked: "Story, Premium",
  feature: "SOH Stories",
  featureSpoken: "Songs of Heaven Stories",
  brand: "Songs of Heaven with Pastor Chris: Stories",
  homeTitle: "Experience SOH Stories",
  homeEyebrow: "Songs of Heaven",
  watchStory: "Watch story",
  watchTrailer: "Watch trailer",
  playSong: "Play the song",
  badge: "An SOH Story",
  comingSoon: "Coming soon",
  upgrade: "Watch the story behind this song with Premium.",
  empty: "The first SOH Stories are on their way.",
  noMatch: "No stories match your search. Try a story title or a song title.",
  loadError: "This story couldn't be played. Check your connection and try again.",
  offline: "You're offline. SOH Stories need an internet connection.",
  unavailable: "This story isn't available",
  pickerTitle: "Stories from this song",
  pickerHint: "Choose a story to watch.",
} as const;

export const SOH_PROGRESS_KEY = "soh-story-progress-v1";
export const SOH_SETTING_KEYS = { featured: "featured_soh_story", curated: "curated_soh_stories", heroSlides: "soh_hero_slides", portraitPosters: "soh_portrait_posters", featureArtwork: "soh_feature_artwork" } as const;

/**
 * Hero slides on the SOH Stories page: the admin's chosen stories in the admin's order;
 * with none chosen, the featured story, else the newest published, else the first coming soon.
 */
export const heroSlides = (stories: SohStory[], chosen?: string[] | null, featuredId?: string | null): SohStory[] => {
  const listed = stories.filter((s) => s.status !== "draft");
  const byId = new Map(listed.map((s) => [s.id, s]));
  const picked = (chosen || []).map((id) => byId.get(id)).filter(Boolean) as SohStory[];
  if (picked.length) return picked;
  const featured = featuredId ? byId.get(featuredId) : undefined;
  if (featured) return [featured];
  const newest = listed.filter((s) => s.status === "published").sort((a, b) => (b.published_at || "").localeCompare(a.published_at || ""))[0];
  const fallback = newest || listed[0];
  return fallback ? [fallback] : [];
};
export const SOH_QUERY_KEY = ["soh-stories"] as const;

export type SohStatus = "draft" | "coming_soon" | "published";

export interface SohStorySong {
  id: string; title: string; artist: string; album: string | null; album_id: string | null;
  cover_url: string | null; category_id: string | null; duration_seconds: number | null;
}

export interface SohStory {
  id: string; song_id: string; title: string; logline: string | null; synopsis: string | null;
  scripture_reference: string | null; trailer_url: string | null; poster_url: string | null;
  duration_seconds: number | null; language_code: string; studio: string | null; content_note: string | null;
  status: SohStatus; sort_order: number; play_count: number; published_at: string | null;
  created_at: string; updated_at: string; song: SohStorySong | null;
  /** Optional subtitles file (.vtt or .srt) and the second the opening ends (for Skip intro). */
  captions_url?: string | null; intro_end_seconds?: number | null;
}

export const SOH_STORY_COLUMNS =
  "id,song_id,title,logline,synopsis,scripture_reference,trailer_url,poster_url,duration_seconds,language_code,studio,content_note,captions_url,intro_end_seconds,status,sort_order,play_count,published_at,created_at,updated_at,song:songs(id,title,artist,album,album_id,cover_url,category_id,duration_seconds)";

/** Every story the signed-in person may see (listeners: published + coming soon; staff: drafts too). */
export async function fetchSohStories(): Promise<SohStory[]> {
  return fetchAllRows<SohStory>((from, to) => supabase.from("soh_stories").select(SOH_STORY_COLUMNS)
    .order("id").range(from, to) as unknown as PromiseLike<{ data: SohStory[] | null; error: unknown }>);
}

export async function fetchSohStory(id: string): Promise<SohStory | null> {
  const { data } = await supabase.from("soh_stories").select(SOH_STORY_COLUMNS).eq("id", id).maybeSingle();
  return (data as unknown as SohStory | null) ?? null;
}

/** Listener-facing stories only (staff also receive drafts from the backend). */
export const listedStories = (stories: SohStory[]) => stories.filter((s) => s.status !== "draft");
export const publishedStories = (stories: SohStory[]) => stories.filter((s) => s.status === "published");

/**
 * The stories the full player offers for one song: none until the song has a film to watch,
 * then films first and coming-soon stories after, each group in the admin's sort order.
 * Drafts are never offered.
 */
export const songStories = (stories: SohStory[], songId?: string | null): SohStory[] => {
  if (!songId) return [];
  const mine = listedStories(stories).filter((s) => s.song_id === songId);
  if (!mine.some((s) => s.status === "published")) return [];
  const rank = (s: SohStory) => (s.status === "published" ? 0 : 1);
  return mine.sort((x, y) => rank(x) - rank(y) || x.sort_order - y.sort_order || compareTitles(x.title, y.title) || x.id.localeCompare(y.id));
};

/** How many stories each song has, drafts included (admin lists). */
export const storyCountBySong = (stories: SohStory[]) =>
  stories.reduce<Record<string, number>>((m, s) => { m[s.song_id] = (m[s.song_id] || 0) + 1; return m; }, {});

/** A–Z by story title, the same title ordering the Videos list uses. */
export const sortStoriesByTitle = (stories: SohStory[], descending = false) => {
  const sorted = [...stories].sort((a, b) => compareTitles(a.title, b.title) || a.id.localeCompare(b.id));
  return descending ? sorted.reverse() : sorted;
};

/** Home rail order: admin's curated ids first (in that order), then sort order, then title. */
export const railOrder = (stories: SohStory[], curated?: string[] | null) => {
  const rank = new Map((curated || []).map((id, i) => [id, i]));
  return [...stories].sort((a, b) =>
    (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || a.sort_order - b.sort_order || compareTitles(a.title, b.title));
};

/** Who may watch the full film: Premium, trial, admins and editors. */
export const canWatchStory = (v: { isPremium: boolean; isAdmin: boolean; isEditor: boolean }) =>
  v.isPremium || v.isAdmin || v.isEditor;

/** A view counts after 30 seconds, or half the film when it is shorter than a minute. */
export const playCountThreshold = (durationSeconds: number) =>
  durationSeconds > 0 && durationSeconds < 60 ? durationSeconds / 2 : 30;

export const formatStoryDuration = (seconds?: number | null) => {
  if (!seconds || seconds <= 0) return "";
  const m = Math.floor(seconds / 60), s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
};

export const storyPoster = (s: Pick<SohStory, "poster_url" | "song">) => s.poster_url || s.song?.cover_url || null;

/** What the primary button on a story does. */
export const storyAction = (s: Pick<SohStory, "status" | "trailer_url">): "film" | "trailer" | "details" =>
  s.status === "published" ? "film" : s.trailer_url ? "trailer" : "details";

// ---- Resume progress (per story, never shared with video progress) ----
export interface StoryProgress { t: number; d: number; at: number }
type ProgressMap = Record<string, StoryProgress>;

export const readStoryProgress = (): ProgressMap => {
  try { return JSON.parse(localStorage.getItem(SOH_PROGRESS_KEY) || "{}") as ProgressMap; } catch { return {}; }
};

/** Keeps a resume point only while the film is meaningfully in progress (past 5s, before the last 5%). */
export const nextProgress = (map: ProgressMap, storyId: string, t: number, d: number, now = Date.now()): ProgressMap => {
  const next = { ...map };
  if (!d || t < 5 || t >= d * 0.95) delete next[storyId];
  else next[storyId] = { t: Math.floor(t), d: Math.floor(d), at: now };
  return next;
};

export const saveStoryProgress = (storyId: string, t: number, d: number) => {
  try {
    localStorage.setItem(SOH_PROGRESS_KEY, JSON.stringify(nextProgress(readStoryProgress(), storyId, t, d)));
    window.dispatchEvent(new Event("soh-story-progress"));
  } catch { /* storage full or blocked: resume is optional */ }
};

export interface SohSearchHit {
  id: string; title: string; logline: string | null; poster_url: string | null; trailer_url: string | null;
  duration_seconds: number | null; status: SohStatus; song_id: string; song_title: string; song_artist: string;
  song_cover_url: string | null; song_album: string | null; tier: number;
}

/** Ranked server search: matches the story title, the song title or the artist; each story once. */
export async function searchSohStories(query: string, limit = 20, offset = 0): Promise<SohSearchHit[]> {
  const { data, error } = await supabase.rpc("search_soh_stories", { query, page_limit: limit, page_offset: offset });
  if (error) throw error;
  return (data || []) as SohSearchHit[];
}

/** Private counters for Admin → Analytics; never mixed into song, karaoke or video totals. */
export const logSohEvent = (type: "soh_story_locked_tap" | "soh_story_trailer_play", storyId: string, userId?: string | null) => {
  if (!userId) return;
  void supabase.from("analytics_events").insert({ event_type: type, event_data: { story_id: storyId }, user_id: userId });
};
