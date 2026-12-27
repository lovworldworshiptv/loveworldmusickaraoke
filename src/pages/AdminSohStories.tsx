import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, X, CheckCircle, Clapperboard, Loader2, MessageSquareText, Pencil, Plus, Search, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import AppLayout from "@/components/layout/AppLayout";
import ImageUploadPicker from "@/components/admin/ImageUploadPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { ytId } from "@/components/player/VideoMode";
import { resolveVideoLink } from "@/lib/videoLinks";
import { getSetting, saveSetting } from "@/lib/siteSettings";
import { fetchAllRows } from "@/lib/fetchAll";
import { relativeTime } from "@/lib/videoComments";
import {
  SOH_COPY, SOH_QUERY_KEY, SOH_SETTING_KEYS, fetchSohStories, formatStoryDuration, storyCountBySong, storyPoster, type SohStatus, type SohStory,
} from "@/lib/sohStories";

const STATUS_LABEL: Record<SohStatus, string> = { draft: "Draft", coming_soon: "Coming soon", published: "Published" };
const STATUS_STYLE: Record<SohStatus, string> = {
  draft: "bg-muted text-muted-foreground", coming_soon: "bg-amber-500/15 text-amber-500", published: "bg-green-500/15 text-green-500",
};
type SongLite = { id: string; title: string; artist: string; album: string | null; cover_url: string | null };
interface Form {
  id: string | null; song: SongLite | null; title: string; logline: string; synopsis: string; scripture_reference: string;
  film_url: string; trailer_url: string; poster_url: string; portrait_url: string; feature_artwork: string; duration: string; language_code: string; studio: string;
  content_note: string; captions_url: string; intro_end: string; sort_order: string; status: SohStatus;
}
const EMPTY: Form = {
  id: null, song: null, title: "", logline: "", synopsis: "", scripture_reference: "", film_url: "", trailer_url: "", poster_url: "", portrait_url: "", feature_artwork: "",
  duration: "", language_code: "en", studio: "Loveworld Animation Academy", content_note: "", captions_url: "", intro_end: "", sort_order: "0", status: "draft",
};
const field = "text-xs font-medium text-muted-foreground";

/** Reads a video file's length in the browser (MP4 links); YouTube needs it typed in. */
const probeDuration = (url: string) => new Promise<number | null>((resolve) => {
  if (!url || ytId(url)) { resolve(null); return; }
  const v = document.createElement("video");
  const done = (n: number | null) => { v.removeAttribute("src"); v.load(); resolve(n); };
  v.preload = "metadata";
  v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? Math.round(v.duration) : null);
  v.onerror = () => done(null);
  setTimeout(() => done(null), 12000);
  v.src = url;
});

const AdminSohStories = () => {
  const qc = useQueryClient();
  const { isAdmin } = useIsAdmin();
  const [params, setParams] = useSearchParams();
  const songParam = params.get("song");
  const q = params.get("q") || "";
  const statusFilter = params.get("status") || "all";
  const sort = params.get("sort") || "updated";
  const setParam = (key: string, value: string, fallback: string) => setParams((prev) => {
    const next = new URLSearchParams(prev);
    if (value && value !== fallback) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });

  const { data: stories = [], isLoading } = useQuery({ queryKey: [...SOH_QUERY_KEY, "admin"], queryFn: fetchSohStories });
  const { data: featured } = useQuery({ queryKey: ["soh-featured"], queryFn: () => getSetting<string>(SOH_SETTING_KEYS.featured) });
  const { data: savedSlides } = useQuery({ queryKey: ["soh-hero-slides"], queryFn: () => getSetting<string[]>(SOH_SETTING_KEYS.heroSlides) });
  const { data: portraitPosters } = useQuery({ queryKey: [SOH_SETTING_KEYS.portraitPosters], queryFn: () => getSetting<Record<string, string>>(SOH_SETTING_KEYS.portraitPosters) });
  const { data: featureArtwork } = useQuery({ queryKey: [SOH_SETTING_KEYS.featureArtwork], queryFn: () => getSetting<Record<string, string>>(SOH_SETTING_KEYS.featureArtwork) });
  // Hero slides on the SOH Stories page, in this order. Until some are chosen, the featured story leads.
  const slideIds = (savedSlides && savedSlides.length ? savedSlides : featured ? [featured] : []).filter((id) => stories.some((s) => s.id === id && s.status !== "draft"));
  const { data: commentCounts = {} } = useQuery({
    queryKey: ["soh-admin-comment-counts"],
    queryFn: async () => {
      const rows = await fetchAllRows<{ story_id: string }>((from, to) => supabase.from("soh_story_comments").select("story_id,id").eq("is_deleted", false).order("id").range(from, to) as unknown as PromiseLike<{ data: { story_id: string }[] | null; error: unknown }>);
      return rows.reduce<Record<string, number>>((m, r) => { m[r.story_id] = (m[r.story_id] || 0) + 1; return m; }, {});
    },
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: SOH_QUERY_KEY }); qc.invalidateQueries({ queryKey: ["soh-admin-comment-counts"] }); qc.invalidateQueries({ queryKey: ["soh-story"] }); };

  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [linkError, setLinkError] = useState<{ film?: string; trailer?: string }>({});
  const [preview, setPreview] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<SohStory | null>(null);
  const [confirmName, setConfirmName] = useState("");
  const [songSearch, setSongSearch] = useState("");
  const [songHits, setSongHits] = useState<SongLite[]>([]);
  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));

  useEffect(() => {
    const term = songSearch.trim();
    if (term.length < 2) { setSongHits([]); return; }
    const t = setTimeout(async () => {
      const { data } = await supabase.from("songs").select("id,title,artist,album,cover_url").ilike("title", `%${term.replace(/[%_,]/g, " ")}%`).order("title").order("id").limit(12);
      setSongHits((data as SongLite[]) || []);
    }, 250);
    return () => clearTimeout(t);
  }, [songSearch]);

  const openNew = async (songId?: string | null) => {
    let song: SongLite | null = null;
    if (songId) song = ((await supabase.from("songs").select("id,title,artist,album,cover_url").eq("id", songId).maybeSingle()).data as SongLite | null) ?? null;
    setLinkError({}); setPreview(null); setSongSearch(""); setForm({ ...EMPTY, song });
  };
  const openEdit = async (s: SohStory) => {
    const { data: src } = await supabase.from("soh_story_sources").select("video_url").eq("story_id", s.id).maybeSingle();
    setLinkError({}); setPreview(null); setSongSearch("");
    setForm({
      id: s.id, song: s.song ? { id: s.song.id, title: s.song.title, artist: s.song.artist, album: s.song.album, cover_url: s.song.cover_url } : null,
      title: s.title, logline: s.logline || "", synopsis: s.synopsis || "", scripture_reference: s.scripture_reference || "",
      film_url: src?.video_url || "", trailer_url: s.trailer_url || "", poster_url: s.poster_url || "", portrait_url: portraitPosters?.[s.id] || "", feature_artwork: featureArtwork?.[s.id] || "",
      duration: s.duration_seconds ? String(s.duration_seconds) : "", language_code: s.language_code || "en", studio: s.studio || "",
      content_note: s.content_note || "", captions_url: s.captions_url || "", intro_end: s.intro_end_seconds ? String(s.intro_end_seconds) : "", sort_order: String(s.sort_order ?? 0), status: s.status,
    });
  };

  /** What still blocks publishing, in plain words. */
  const missing = (f: Form) => [
    !f.song && "a song", !f.title.trim() && "a story title", !f.film_url.trim() && "the film link",
    !(f.poster_url || f.song?.cover_url) && "a poster", !f.duration && "the duration",
  ].filter(Boolean) as string[];

  const save = async (status: SohStatus) => {
    if (!form) return;
    if (!form.song) { toast.error("Pick the song this story belongs to."); return; }
    if (!form.title.trim()) { toast.error("Add a story title."); return; }
    if (form.logline.length > 140) { toast.error("The logline must be 140 characters or fewer."); return; }
    if (status === "published" && missing(form).length) { toast.error(`Before publishing, add ${missing(form).join(", ")}.`); return; }
    setSaving(true); setLinkError({});
    try {
      // Every pasted link is checked on the backend before it is saved.
      let film = form.film_url.trim(), trailer = form.trailer_url.trim(), poster = form.poster_url.trim();
      const errs: { film?: string; trailer?: string } = {};
      if (film) { try { const r = await resolveVideoLink(film); film = r.url; if (!poster && r.thumbnail) poster = r.thumbnail; } catch (e) { errs.film = e instanceof Error ? e.message : "Couldn't check this link"; } }
      if (trailer) { try { trailer = (await resolveVideoLink(trailer)).url; } catch (e) { errs.trailer = e instanceof Error ? e.message : "Couldn't check this link"; } }
      if (errs.film || errs.trailer) { setLinkError(errs); return; }
      if (!poster && film && ytId(film)) poster = `https://i.ytimg.com/vi/${ytId(film)}/hqdefault.jpg`;
      let duration = form.duration ? Math.max(0, Math.round(Number(form.duration))) : null;
      if (!duration && (film || trailer)) duration = await probeDuration(film || trailer);

      const row = {
        song_id: form.song.id, title: form.title.trim(), logline: form.logline.trim() || null, synopsis: form.synopsis.trim() || null,
        scripture_reference: form.scripture_reference.trim() || null, trailer_url: trailer || null, poster_url: poster || null,
        duration_seconds: duration, language_code: form.language_code.trim() || "en", studio: form.studio.trim() || null,
        content_note: form.content_note.trim() || null, sort_order: Number(form.sort_order) || 0,
        captions_url: form.captions_url.trim() || null, intro_end_seconds: Math.min(600, Number(form.intro_end)) || null,
      };
      // Order matters: details first (never published without a film), then the film link, then the status.
      let id = form.id;
      if (id) {
        const { error } = await supabase.from("soh_stories").update({ ...row, ...(status !== "published" ? { status } : {}) }).eq("id", id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from("soh_stories").insert({ ...row, status: status === "published" ? "draft" : status }).select("id").single();
        if (error) throw error;
        id = data.id;
      }
      if (film) {
        const { error } = await supabase.from("soh_story_sources").upsert({ story_id: id!, video_url: film, updated_at: new Date().toISOString() });
        if (error) throw error;
      } else if (form.id) {
        const { error } = await supabase.from("soh_story_sources").delete().eq("story_id", id!);
        if (error) throw error;
      }
      if (status === "published") {
        const { error } = await supabase.from("soh_stories").update({ status }).eq("id", id!);
        if (error) throw error;
      }
      const posters = { ...(await getSetting<Record<string, string>>(SOH_SETTING_KEYS.portraitPosters) || {}) };
      if (form.portrait_url.trim()) posters[id!] = form.portrait_url.trim(); else delete posters[id!];
      const { error: posterError } = await saveSetting(SOH_SETTING_KEYS.portraitPosters, posters);
      if (posterError) throw posterError;
      qc.setQueryData([SOH_SETTING_KEYS.portraitPosters], posters);
      const artwork = { ...(await getSetting<Record<string, string>>(SOH_SETTING_KEYS.featureArtwork) || {}) };
      if (form.feature_artwork.trim()) artwork[id!] = form.feature_artwork.trim(); else delete artwork[id!];
      const { error: artworkError } = await saveSetting(SOH_SETTING_KEYS.featureArtwork, artwork);
      if (artworkError) throw artworkError;
      qc.setQueryData([SOH_SETTING_KEYS.featureArtwork], artwork);
      toast.success(status === "published" ? "Story published" : "Story saved");
      setForm(null); refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : (e as { message?: string })?.message || "Couldn't save this story");
    } finally { setSaving(false); }
  };

  const saveSlides = async (ids: string[], message?: string) => {
    qc.setQueryData(["soh-hero-slides"], ids);
    await saveSetting(SOH_SETTING_KEYS.heroSlides, ids);
    if (ids[0]) { await saveSetting(SOH_SETTING_KEYS.featured, ids[0]); qc.setQueryData(["soh-featured"], ids[0]); }
    if (message) toast.success(message);
  };
  const toggleSlide = (s: SohStory) => {
    if (s.status === "draft") { toast.error("Publish this story or mark it Coming soon before adding it to the hero."); return; }
    return slideIds.includes(s.id)
      ? saveSlides(slideIds.filter((id) => id !== s.id), "Removed from the hero slides")
      : saveSlides([...slideIds, s.id], "Added to the hero slides");
  };
  const moveSlide = (i: number, by: number) => {
    const next = [...slideIds]; const j = i + by;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    void saveSlides(next);
  };

  const remove = async () => {
    if (!toDelete) return;
    // Removes the story's records only; the hosted film file is left untouched.
    const { error } = await supabase.from("soh_stories").delete().eq("id", toDelete.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Story deleted"); setToDelete(null); setConfirmName(""); refresh();
  };

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    let list = stories.filter((s) => (!songParam || s.song_id === songParam)
      && (statusFilter === "all" || s.status === statusFilter)
      && (!term || s.title.toLowerCase().includes(term) || (s.song?.title || "").toLowerCase().includes(term)));
    list = [...list].sort((a, b) => sort === "title" ? a.title.localeCompare(b.title) : sort === "plays" ? b.play_count - a.play_count : (b.updated_at || "").localeCompare(a.updated_at || ""));
    return list;
  }, [stories, q, statusFilter, sort, songParam]);
  const songName = songParam ? stories.find((s) => s.song_id === songParam)?.song?.title : null;
  // A song can carry several stories; listeners choose between them in the full player.
  const perSong = useMemo(() => storyCountBySong(stories), [stories]);
  const siblings = (songId?: string | null, exceptId?: string | null) => (songId ? stories.filter((s) => s.song_id === songId && s.id !== exceptId) : []);
  const songCell = (s: SohStory) => (
    <>
      <span className="block truncate">{s.song?.title}</span>
      {perSong[s.song_id] > 1 && !songParam && (
        <button type="button" onClick={() => setParam("song", s.song_id, "")} aria-label={`Show all ${perSong[s.song_id]} stories for ${s.song?.title}`}
          className="mt-0.5 text-[11px] font-semibold text-gold underline-offset-2 hover:underline">{perSong[s.song_id]} stories on this song</button>
      )}
    </>
  );

  const actions = (s: SohStory) => (
    <div className="flex items-center gap-1">
      <button onClick={() => toggleSlide(s)} title={slideIds.includes(s.id) ? "Remove from hero slides" : "Add to hero slides"} aria-label={slideIds.includes(s.id) ? `Remove ${s.title} from hero slides` : `Add ${s.title} to hero slides`} aria-pressed={slideIds.includes(s.id)}
        className="p-2 rounded-lg hover:bg-muted"><Star className={`w-4 h-4 ${slideIds.includes(s.id) ? "text-gold fill-current" : "text-muted-foreground"}`} /></button>
      <button onClick={() => openNew(s.song_id)} aria-label={`Add another story to ${s.song?.title || "this song"}`} title="Add another story to this song" className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-gold"><Plus className="w-4 h-4" /></button>
      <button onClick={() => openEdit(s)} aria-label={`Edit ${s.title}`} title="Edit" className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-gold"><Pencil className="w-4 h-4" /></button>
      {isAdmin && <button onClick={() => { setToDelete(s); setConfirmName(""); }} aria-label={`Delete ${s.title}`} title="Delete" className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-destructive"><Trash2 className="w-4 h-4" /></button>}
    </div>
  );
  const posterThumb = (s: SohStory) => storyPoster(s)
    ? <img src={storyPoster(s)!} alt="" className="w-24 aspect-video rounded-lg object-cover bg-muted shrink-0" />
    : <div className="w-24 aspect-video rounded-lg bg-muted flex items-center justify-center shrink-0"><Clapperboard className="w-4 h-4 text-muted-foreground" /></div>;

  return (
    <AppLayout>
      <div className="px-4 md:px-8 py-6 pb-32 max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-xl font-serif font-bold text-foreground">{SOH_COPY.feature}</h1>
            <p className="text-xs text-muted-foreground">Short films attached to songs. The full film is for Premium; trailers are free for everyone.</p>
          </div>
          <Button className="gradient-gold text-primary-foreground" onClick={() => openNew(songParam)}><Plus className="w-4 h-4 mr-1.5" />Add story</Button>
        </div>

        <Tabs defaultValue="stories">
          <TabsList><TabsTrigger value="stories">Stories</TabsTrigger>{isAdmin && <TabsTrigger value="comments">Comments</TabsTrigger>}</TabsList>
          <TabsContent value="stories">
            <section aria-label="Hero slides" className="mt-4 rounded-2xl border border-border bg-card p-4">
              <h2 className="font-semibold text-foreground">Hero slides</h2>
              <p className="text-xs text-muted-foreground mb-3">The large slides at the top of the SOH Stories page, in this order. Tap the star on any published or coming-soon story to add it.</p>
              {slideIds.length ? (
                <ol className="space-y-2">
                  {slideIds.map((id, i) => {
                    const s = stories.find((x) => x.id === id)!;
                    return (
                      <li key={id} className="flex items-center gap-3 rounded-xl bg-muted/40 p-2">
                        <span className="w-6 text-center text-sm tabular-nums text-muted-foreground">{i + 1}</span>
                        {posterThumb(s)}
                        <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-foreground truncate">{s.title}</p><p className="text-xs text-muted-foreground truncate">{STATUS_LABEL[s.status]} · {s.song?.title}</p></div>
                        <button onClick={() => moveSlide(i, -1)} disabled={i === 0} aria-label={`Move ${s.title} up`} className="p-2 rounded-lg hover:bg-muted disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                        <button onClick={() => moveSlide(i, 1)} disabled={i === slideIds.length - 1} aria-label={`Move ${s.title} down`} className="p-2 rounded-lg hover:bg-muted disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                        <button onClick={() => toggleSlide(s)} aria-label={`Remove ${s.title} from hero slides`} className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-destructive"><X className="w-4 h-4" /></button>
                      </li>
                    );
                  })}
                </ol>
              ) : <p className="text-sm text-muted-foreground">No slides chosen yet — the newest story is shown.</p>}
            </section>
            <div className="flex flex-wrap gap-2 my-4">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                <Input value={q} onChange={(e) => setParam("q", e.target.value, "")} placeholder="Search by story or song title…" aria-label="Search stories" className="pl-9" />
              </div>
              <Select value={statusFilter} onValueChange={(v) => setParam("status", v, "all")}>
                <SelectTrigger className="w-[150px]" aria-label="Status"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">All statuses</SelectItem><SelectItem value="published">Published</SelectItem><SelectItem value="coming_soon">Coming soon</SelectItem><SelectItem value="draft">Draft</SelectItem></SelectContent>
              </Select>
              <Select value={sort} onValueChange={(v) => setParam("sort", v, "updated")}>
                <SelectTrigger className="w-[160px]" aria-label="Sort"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="updated">Last updated</SelectItem><SelectItem value="title">Title A–Z</SelectItem><SelectItem value="plays">Most played</SelectItem></SelectContent>
              </Select>
            </div>
            {songParam && <p className="mb-3 text-sm text-foreground">Showing stories for <strong>{songName || "this song"}</strong>. <button className="underline text-gold" onClick={() => setParam("song", "", "")}>Show all</button><span className="block text-xs text-muted-foreground mt-1">A song can have several stories. In the full player, listeners pick from them: published films first, then by sort order.</span></p>}

            {isLoading ? <p role="status" className="py-10 text-sm text-muted-foreground">Loading…</p> : !visible.length ? (
              <p className="py-10 text-sm text-muted-foreground">{stories.length ? "No stories match these filters." : "No stories yet. Add the first one."}</p>
            ) : (
              <>
                {/* Phones: cards */}
                <ul className="md:hidden space-y-3">
                  {visible.map((s) => (
                    <li key={s.id} className="rounded-2xl border border-border bg-card p-3">
                      <div className="flex gap-3">{posterThumb(s)}
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-foreground line-clamp-2">{s.title}</p>
                          <div className="text-xs text-muted-foreground">{songCell(s)}</div>
                          <span className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${STATUS_STYLE[s.status]}`}>{STATUS_LABEL[s.status]}</span>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center justify-between">
                        <p className="text-xs text-muted-foreground">{[formatStoryDuration(s.duration_seconds), `${s.play_count} plays`, `${commentCounts[s.id] || 0} comments`].filter(Boolean).join(" · ")}</p>
                        {actions(s)}
                      </div>
                    </li>
                  ))}
                </ul>
                {/* Larger screens: table */}
                <div className="hidden md:block rounded-2xl border border-border overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/40 text-left text-xs text-muted-foreground"><tr>
                      <th className="px-4 py-3">Story</th><th className="px-3 py-3">Song</th><th className="px-3 py-3">Status</th><th className="px-3 py-3 text-right">Length</th>
                      <th className="px-3 py-3 text-right">Plays</th><th className="px-3 py-3 text-right">Comments</th><th className="px-3 py-3">Updated</th><th className="px-3 py-3" /></tr></thead>
                    <tbody>{visible.map((s) => (
                      <tr key={s.id} className="border-t border-border/70">
                        <td className="px-4 py-3"><div className="flex items-center gap-3">{posterThumb(s)}<span className="font-medium text-foreground">{s.title}</span></div></td>
                        <td className="px-3 py-3 text-foreground max-w-[220px]">{songCell(s)}</td>
                        <td className="px-3 py-3"><span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS_STYLE[s.status]}`}>{STATUS_LABEL[s.status]}</span></td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatStoryDuration(s.duration_seconds)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{s.play_count.toLocaleString()}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{commentCounts[s.id] || 0}</td>
                        <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">{relativeTime(s.updated_at)}</td>
                        <td className="px-3 py-3">{actions(s)}</td>
                      </tr>))}</tbody>
                  </table>
                </div>
              </>
            )}
          </TabsContent>
          {isAdmin && <TabsContent value="comments"><CommentModeration stories={stories} onChange={refresh} /></TabsContent>}
        </Tabs>
      </div>

      {/* Add / edit */}
      <Dialog open={!!form} onOpenChange={(o) => { if (!o && !saving) setForm(null); }}>
        <DialogContent className="max-w-2xl max-h-[90dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Edit story" : "Add story"}</DialogTitle><DialogDescription>Stories are kept separate from song videos.</DialogDescription></DialogHeader>
          {form && (
            <div className="space-y-4">
              <div>
                <label className={field}>Song</label>
                {form.song ? (
                  <div className="mt-1 flex items-center gap-3 rounded-xl border border-border p-2">
                    {form.song.cover_url ? <img src={form.song.cover_url} alt="" className="w-12 h-12 rounded-lg object-cover" /> : <div className="w-12 h-12 rounded-lg bg-muted" />}
                    <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-foreground truncate">{form.song.title}</p><p className="text-xs text-muted-foreground truncate">{[form.song.artist, form.song.album].filter(Boolean).join(" · ")}</p></div>
                    <Button variant="ghost" size="sm" onClick={() => set({ song: null })}>Change</Button>
                  </div>
                ) : (
                  <div className="mt-1">
                    <Input value={songSearch} onChange={(e) => setSongSearch(e.target.value)} placeholder="Type a song title…" aria-label="Find a song" />
                    {songHits.length > 0 && <ul className="mt-1 max-h-52 overflow-y-auto rounded-xl border border-border divide-y divide-border">
                      {songHits.map((s) => <li key={s.id}><button className="w-full text-left px-3 py-2 hover:bg-muted" onClick={() => { set({ song: s }); setSongSearch(""); setSongHits([]); }}>
                        <span className="block text-sm text-foreground">{s.title}</span><span className="block text-xs text-muted-foreground">{[s.artist, s.album].filter(Boolean).join(" · ")}</span></button></li>)}
                    </ul>}
                  </div>
                )}
              </div>
              {siblings(form.song?.id, form.id).length > 0 && (
                <p className="text-xs text-muted-foreground" data-testid="soh-siblings">
                  This song already has {siblings(form.song?.id, form.id).length === 1 ? "another story" : `${siblings(form.song?.id, form.id).length} other stories`}: {siblings(form.song?.id, form.id).map((x) => x.title).join(", ")}. Listeners will choose between them from the Story button in the full player; use Sort order to set which comes first.
                </p>
              )}
              <div><label className={field} htmlFor="soh-title">Story title</label><Input id="soh-title" value={form.title} onChange={(e) => set({ title: e.target.value })} /></div>
              <div><label className={field} htmlFor="soh-logline">Logline ({form.logline.length}/140)</label><Input id="soh-logline" value={form.logline} maxLength={140} onChange={(e) => set({ logline: e.target.value })} /></div>
              <div><label className={field} htmlFor="soh-synopsis">Synopsis</label><Textarea id="soh-synopsis" rows={4} value={form.synopsis} onChange={(e) => set({ synopsis: e.target.value })} /></div>
              <div><label className={field} htmlFor="soh-scripture">Scripture reference</label><Input id="soh-scripture" value={form.scripture_reference} onChange={(e) => set({ scripture_reference: e.target.value })} placeholder="e.g. Isaiah 53:5" /></div>
              <div>
                <label className={field} htmlFor="soh-film">Film link — Premium members only</label>
                <div className="flex gap-2"><Input id="soh-film" value={form.film_url} onChange={(e) => { set({ film_url: e.target.value }); setLinkError((x) => ({ ...x, film: undefined })); }} placeholder="https://… (MP4, KingsSpace or YouTube)" aria-invalid={!!linkError.film} />
                  <Button variant="outline" disabled={!form.film_url.trim()} onClick={() => setPreview(form.film_url.trim())}>Preview</Button></div>
                {linkError.film && <p role="alert" className="mt-1 text-xs text-destructive">{linkError.film}</p>}
              </div>
              <div>
                <label className={field} htmlFor="soh-trailer">Trailer link — Free for everyone</label>
                <div className="flex gap-2"><Input id="soh-trailer" value={form.trailer_url} onChange={(e) => { set({ trailer_url: e.target.value }); setLinkError((x) => ({ ...x, trailer: undefined })); }} placeholder="https://…" aria-invalid={!!linkError.trailer} />
                  <Button variant="outline" disabled={!form.trailer_url.trim()} onClick={() => setPreview(form.trailer_url.trim())}>Preview</Button></div>
                {linkError.trailer && <p role="alert" className="mt-1 text-xs text-destructive">{linkError.trailer}</p>}
              </div>
              {preview && (
                <div className="rounded-xl overflow-hidden bg-black aspect-video">
                  {ytId(preview) ? <iframe title="Preview" className="w-full h-full" src={`https://www.youtube-nocookie.com/embed/${ytId(preview)}`} allowFullScreen />
                    : <video key={preview} src={preview} controls playsInline className="w-full h-full object-contain"
                        onLoadedMetadata={(e) => { if (!form.duration && Number.isFinite(e.currentTarget.duration)) set({ duration: String(Math.round(e.currentTarget.duration)) }); }} />}
                </div>
              )}
              <ImageUploadPicker bucket="song-covers" label="Poster (16:9). Leave empty to use the YouTube thumbnail or the song artwork." value={form.poster_url} onChange={(url) => set({ poster_url: url })} />
              <ImageUploadPicker bucket="song-covers" label="Portrait poster (2:3) for tall movie cards. Optional." value={form.portrait_url} onChange={(url) => set({ portrait_url: url })} />
              <ImageUploadPicker bucket="song-covers" label="Featured cast artwork (16:9, no text). Place cast on the right; the app displays the title and buttons." value={form.feature_artwork} onChange={(url) => set({ feature_artwork: url })} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div><label className={field} htmlFor="soh-duration">Length (seconds)</label><Input id="soh-duration" inputMode="numeric" value={form.duration} onChange={(e) => set({ duration: e.target.value.replace(/\D/g, "") })} placeholder="Auto for MP4" /></div>
                <div><label className={field} htmlFor="soh-lang">Language</label><Input id="soh-lang" value={form.language_code} onChange={(e) => set({ language_code: e.target.value })} /></div>
                <div><label className={field} htmlFor="soh-order">Sort order</label><Input id="soh-order" inputMode="numeric" value={form.sort_order} onChange={(e) => set({ sort_order: e.target.value.replace(/[^\d-]/g, "") })} /></div>
                <div><label className={field}>Status</label><p className={`mt-2 inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS_STYLE[form.status]}`}>{STATUS_LABEL[form.status]}</p></div>
              </div>
              <div><label className={field} htmlFor="soh-studio">Studio</label><Input id="soh-studio" value={form.studio} onChange={(e) => set({ studio: e.target.value })} /></div>
              <div><label className={field} htmlFor="soh-note">Content note</label><Input id="soh-note" value={form.content_note} onChange={(e) => set({ content_note: e.target.value })} placeholder="e.g. Contains an accident scene" /></div>
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3">
                <div><label className={field} htmlFor="soh-captions">Captions file link (.vtt or .srt). Optional.</label><Input id="soh-captions" value={form.captions_url} onChange={(e) => set({ captions_url: e.target.value })} placeholder="https://…" /></div>
                <div><label className={field} htmlFor="soh-intro-end">Intro ends at (seconds)</label><Input id="soh-intro-end" inputMode="numeric" value={form.intro_end} onChange={(e) => set({ intro_end: e.target.value.replace(/\D/g, "") })} placeholder="No Skip intro" /></div>
              </div>

              {missing(form).length > 0 && <p className="text-xs text-muted-foreground">To publish, still needed: {missing(form).join(", ")}.</p>}
              <div className="flex flex-wrap gap-2 justify-end pt-2">
                <Button variant="ghost" disabled={saving} onClick={() => setForm(null)}>Cancel</Button>
                <Button variant="outline" disabled={saving} onClick={() => save("draft")}>Save as draft</Button>
                <Button variant="outline" disabled={saving} onClick={() => save("coming_soon")}>Save as coming soon</Button>
                <Button className="gradient-gold text-primary-foreground" disabled={saving || missing(form).length > 0} onClick={() => save("published")}>
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><CheckCircle className="w-4 h-4 mr-1.5" />Publish</>}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <Dialog open={!!toDelete} onOpenChange={(o) => { if (!o) setToDelete(null); }}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Delete this story?</DialogTitle>
            <DialogDescription>This removes “{toDelete?.title}”, its comments and play history from the app. The film file itself is not deleted. Type the story title to confirm.</DialogDescription></DialogHeader>
          <Input value={confirmName} onChange={(e) => setConfirmName(e.target.value)} aria-label="Story title" placeholder={toDelete?.title} />
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setToDelete(null)}>Cancel</Button>
            <Button variant="destructive" disabled={confirmName.trim().toLowerCase() !== (toDelete?.title || "").trim().toLowerCase()} onClick={remove}>Delete story</Button></div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

type AdminComment = { id: string; story_id: string; user_id: string; body: string; is_deleted: boolean; created_at: string; parent_id: string | null };

const CommentModeration = ({ stories, onChange }: { stories: SohStory[]; onChange: () => void }) => {
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["soh-admin-comments"],
    queryFn: async () => ((await supabase.from("soh_story_comments").select("id,story_id,user_id,body,is_deleted,created_at,parent_id").eq("is_deleted", false).order("created_at", { ascending: false }).order("id").limit(100)).data || []) as AdminComment[],
  });
  const titles = new Map(stories.map((s) => [s.id, s.title]));
  const remove = async (c: AdminComment) => {
    const { error } = await supabase.rpc("delete_soh_story_comment", { p_id: c.id });
    if (error) { toast.error("Couldn't delete comment."); return; }
    toast.success("Comment deleted"); qc.invalidateQueries({ queryKey: ["soh-admin-comments"] }); onChange();
  };
  if (isLoading) return <p role="status" className="py-10 text-sm text-muted-foreground">Loading…</p>;
  if (!rows.length) return <div className="py-12 text-center text-sm text-muted-foreground flex flex-col items-center gap-2"><MessageSquareText className="w-6 h-6" />No comments on stories yet.</div>;
  return (
    <ul className="mt-4 divide-y divide-border rounded-2xl border border-border">
      {rows.map((c) => (
        <li key={c.id} className="flex items-start gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">{titles.get(c.story_id) || "Story"} · {relativeTime(c.created_at)}{c.parent_id ? " · reply" : ""}</p>
            <p className="text-sm text-foreground break-words">{c.body}</p>
          </div>
          <button onClick={() => remove(c)} aria-label="Delete comment" className="p-2 rounded-lg hover:bg-muted text-muted-foreground hover:text-destructive"><Trash2 className="w-4 h-4" /></button>
        </li>
      ))}
    </ul>
  );
};

export default AdminSohStories;
