import { z } from "zod";

const track = z.object({ id: z.string(), title: z.string(), artist: z.string(), cover_url: z.string().nullable(), plays: z.number(), seconds: z.number() });
export const recapSchema = z.object({
  joined_at: z.string().nullable(), generated_at: z.string(), tracked_since: z.string().nullable(),
  period_start: z.string().nullable(), period_end: z.string().nullable(),
  total_plays: z.number(), listening_seconds: z.number(), song_plays: z.number(), karaoke_plays: z.number(), video_plays: z.number(), game_plays: z.number(),
  top_songs: z.array(track), top_karaoke: z.array(track), top_videos: z.array(track),
  top_categories: z.array(z.object({ id: z.string(), name: z.string(), cover_url: z.string().nullable(), plays: z.number() })),
  top_games: z.array(z.object({ mode: z.string(), plays: z.number(), best_score: z.number(), best_streak: z.number() })),
});
export type ListeningRecap = z.infer<typeof recapSchema>;
export type RecapSection = "summary" | "songs" | "category" | "karaoke" | "videos" | "games";
export type RecapFormat = "story" | "square";
export const recapSections: { id: RecapSection; label: string }[] = [
  { id: "summary", label: "Your wrap" }, { id: "songs", label: "Songs" }, { id: "category", label: "Category" },
  { id: "karaoke", label: "Karaoke" }, { id: "videos", label: "Videos" }, { id: "games", label: "Games" },
];
const gameNames: Record<string, string> = { lyrics: "Lyrics SongMatch", melody: "Melody SongMatch", category: "Category SongMatch", articles: "Articles Quiz" };
export const gameName = (mode: string) => gameNames[mode] ?? mode.replace(/_/g, " ");
export const recapTime = (seconds: number) => {
  const minutes = Math.floor(Math.max(0, seconds) / 60);
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes} min`;
};
export const recapDate = (date: string | null) => date ? new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(date)) : "Your first play";
const periodDate = (date: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date.slice(0, 10)}T00:00:00Z`));
export const recapPeriod = (period: { period_start?: string | null; period_end?: string | null }) => {
  if (period.period_start && period.period_end) return `${periodDate(period.period_start)} – ${periodDate(period.period_end)}`;
  if (period.period_start) return `From ${periodDate(period.period_start)}`;
  if (period.period_end) return `Until ${periodDate(period.period_end)}`;
  return `Current calendar year (${new Date().getUTCFullYear()})`;
};
export const wrapPeriodError = (start: string, end: string) => start && end && start > end ? "Start date must be on or before end date." : null;
export interface RecapCardData {
  heading: string; title: string; subtitle: string; cover: string | null;
  rows: { label: string; detail: string }[]; metric: string; metricLabel: string; empty: boolean;
}
const number = (n: number) => new Intl.NumberFormat("en").format(n);
export function recapCardData(recap: ListeningRecap, section: RecapSection): RecapCardData {
  if (section === "summary") return {
    heading: "My 2026 Wrap", title: recap.top_songs[0]?.title ?? "My worship journey",
    subtitle: recap.top_songs[0] ? "My most listened song" : "Loveworld Music+", cover: recap.top_songs[0]?.cover_url ?? null,
    rows: [
      { label: "Top category", detail: recap.top_categories[0]?.name ?? "No category plays yet" },
      { label: "Top karaoke", detail: recap.top_karaoke[0]?.title ?? "No karaoke plays yet" },
      { label: "Top video", detail: recap.top_videos[0]?.title ?? "No video plays yet" },
      { label: "Top game", detail: recap.top_games[0] ? gameName(recap.top_games[0].mode) : "No games yet" },
    ], metric: number(recap.total_plays), metricLabel: "plays across modes", empty: recap.total_plays + recap.game_plays === 0,
  };
  if (section === "games") {
    const first = recap.top_games[0];
    return { heading: "My most played games", title: first ? gameName(first.mode) : "Your next challenge awaits", subtitle: first ? `Best score ${number(first.best_score)} · Best streak ${number(first.best_streak)}` : "No recorded games yet", cover: null,
      rows: recap.top_games.map(g => ({ label: gameName(g.mode), detail: `${number(g.plays)} games` })), metric: number(recap.game_plays), metricLabel: "games played", empty: !first };
  }
  if (section === "category") {
    const first = recap.top_categories[0];
    return { heading: "My most listened category", title: first?.name ?? "Find your sound", subtitle: "From Full Song listening", cover: first?.cover_url ?? null,
      rows: recap.top_categories.map(c => ({ label: c.name, detail: `${number(c.plays)} plays` })), metric: number(first?.plays ?? 0), metricLabel: "plays in my top category", empty: !first };
  }
  const tracks = section === "songs" ? recap.top_songs : section === "karaoke" ? recap.top_karaoke : recap.top_videos;
  const first = tracks[0];
  return { heading: section === "songs" ? "My most listened songs" : section === "karaoke" ? "My karaoke favourites" : "My most watched videos",
    title: first?.title ?? "Your next favourite awaits", subtitle: first?.artist ?? "No recorded plays in this mode yet", cover: first?.cover_url ?? null,
    rows: tracks.map(t => ({ label: t.title, detail: `${number(t.plays)} plays` })), metric: number(first?.plays ?? 0), metricLabel: "plays of my number one", empty: !first };
}