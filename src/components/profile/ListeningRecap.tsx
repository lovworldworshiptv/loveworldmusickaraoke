import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Download, Instagram, Loader2, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { recapSchema, recapSections, recapCardData, recapPeriod, type RecapSection, type RecapFormat } from "@/lib/listeningRecap";
import { socialShareUrl } from "@/lib/socialShare";
import { WhatsAppIcon, XIcon } from "@/components/share/SocialIcons";
import kingschatLogo from "@/assets/kingschat_logo.png";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { createWrapGenerationTracker } from "@/lib/wrapGeneration";

const ListeningRecap = ({ userId, onClose }: { userId: string; onClose: () => void }) => {
  const { username, avatarUrl } = useAuth();
  const [params, setParams] = useSearchParams();
  const selected = params.get("wrap");
  const section: RecapSection = recapSections.find(s => s.id === selected)?.id ?? "summary";
  const format: RecapFormat = params.get("wrapShape") === "square" ? "square" : "story";
  const [blob, setBlob] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [imageError, setImageError] = useState(false);
  const [renderAttempt, setRenderAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const cache = useRef(new Map<string, Blob>());
  const [generationTracker] = useState(() => createWrapGenerationTracker(async id => {
    const { error } = await supabase.rpc("record_wrap_generation", { p_generation_id: id });
    if (error) throw error;
  }));
  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["my-listening-recap", userId],
    queryFn: async () => {
      const response = await supabase.rpc("get_my_listening_recap");
      if (response.error) throw response.error;
      return recapSchema.parse(response.data);
    }, staleTime: 0, retry: 1,
  });
  const pick = (id: RecapSection) => { const next = new URLSearchParams(params); next.set("wrap", id); setParams(next, { replace: true }); };
  const shape = (f: RecapFormat) => { const next = new URLSearchParams(params); next.set("wrapShape", f); setParams(next, { replace: true }); };
  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    let objectUrl: string | undefined;
    setBlob(null); setPreview(null); setImageError(false);
    const key = `${userId}:${data.generated_at}:${username}:${avatarUrl ?? ""}:${section}:${format}`;
    const cached = cache.current.get(key);
    const task = cached ? Promise.resolve(cached) : import("@/lib/listeningRecapRender")
      .then(m => m.renderListeningRecap(data, section, format, username || "My music journey", avatarUrl));
    task.then(result => {
      if (cancelled) return;
      if (cache.current.size > 12) cache.current.clear();
      cache.current.set(key, result);
      objectUrl = URL.createObjectURL(result); setBlob(result); setPreview(objectUrl);
      if (data.total_plays + data.game_plays > 0) void generationTracker.record().catch(() => {
        // A failed write can retry on the next rendered card using the same ID.
      });
    }).catch(() => { if (!cancelled) setImageError(true); });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [data, section, format, username, avatarUrl, userId, renderAttempt, generationTracker]);

  const filename = `loveworld-music-2026-wrap-${section}-${format}.png`;
  const save = () => {
    if (!preview) return;
    const link = document.createElement("a"); link.href = preview; link.download = filename;
    document.body.appendChild(link); link.click(); link.remove();
  };
  const share = async (destination?: string) => {
    if (!blob || sharing) return;
    const file = new File([blob], filename, { type: "image/png" });
    if (navigator.canShare?.({ files: [file] })) {
      setSharing(true);
      try {
        await navigator.share({ files: [file], title: "My Loveworld Music+ 2026 Wrap" });
        toast.success("Wrap shared");
      } catch (err) {
        if (!(err instanceof Error && err.name === "AbortError")) toast.error("Sharing failed. Save the image and share it from your photos.");
      } finally { setSharing(false); }
    } else {
      save(); toast.success(destination ? `Image downloaded. Add it to ${destination} from your photos.` : "Image downloaded. Share it from your photos.", { duration: 6000 });
    }
  };
  const index = recapSections.findIndex(s => s.id === section);
  const empty = data ? data.total_plays + data.game_plays === 0 : false;
  const card = data ? recapCardData(data, section) : null;

  return <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
    <DialogContent className="z-[140] w-[calc(100%-1rem)] max-w-4xl max-h-[95dvh] overflow-y-auto overscroll-contain p-4 sm:p-6 rounded-2xl motion-reduce:animate-none [&>button:last-child]:h-11 [&>button:last-child]:w-11 [&>button:last-child]:flex [&>button:last-child]:items-center [&>button:last-child]:justify-center">
      <DialogHeader className="text-left pr-8">
        <DialogTitle className="font-sans font-extrabold text-2xl">My 2026 Wrap</DialogTitle>
        <DialogDescription>{data ? recapPeriod(data) : "Your recorded activity"}</DialogDescription>
      </DialogHeader>
      {isPending ? <div className="min-h-64 flex items-center justify-center gap-2" role="status"><Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none w-5 h-5" /> Gathering your activity…</div> :
        error ? <div className="py-12 text-center space-y-4" role="alert"><p>Your wrap couldn’t load. Check your connection and try again.</p><Button onClick={() => refetch()}>Try again</Button></div> :
        empty ? <div className="py-12 text-center space-y-4"><p>Your first favourites are waiting.</p><p className="text-sm text-muted-foreground">Listen to a song, sing karaoke, watch a video or play a game, then return for your wrap.</p><Button onClick={onClose}>Back to profile</Button></div> : <>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2" aria-label="Wrap sections">
            {recapSections.map(s => <Button key={s.id} variant={s.id === section ? "default" : "secondary"} className="min-h-11 text-xs px-2 rounded-lg" aria-pressed={s.id === section} onClick={() => pick(s.id)}>{s.label}</Button>)}
          </div>
          <div className="grid md:grid-cols-[minmax(0,1fr)_280px] gap-6 items-start">
            <div className="min-w-0">
              <div className={cn("mx-auto bg-recap-ink rounded-2xl overflow-hidden flex items-center justify-center", format === "story" ? "aspect-[9/16] w-full max-w-[330px]" : "aspect-square w-full max-w-[460px]")} aria-busy={!preview && !imageError}>
                {preview ? <img src={preview} width={1080} height={format === "story" ? 1920 : 1080} alt={`${card?.heading}: ${card?.title}. ${card?.metric} ${card?.metricLabel}. ${card?.rows.map(r => `${r.label}: ${r.detail}`).join(". ")}`} className="w-full h-full object-contain" /> : imageError ?
                  <div className="p-6 text-center text-recap-pearl space-y-4" role="alert"><p>The image couldn’t be created.</p><Button onClick={() => setRenderAttempt(n => n + 1)}>Try again</Button></div> : <p role="status" className="flex items-center gap-2 text-recap-pearl text-sm"><Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Creating your card…</p>}
              </div>
              <div className="flex items-center justify-between mt-3 gap-3">
                <Button variant="ghost" size="icon" className="w-11 h-11" aria-label="Previous wrap card" disabled={index === 0} onClick={() => pick(recapSections[index - 1].id)}><ArrowLeft aria-hidden="true" /></Button>
                <p className="text-sm text-muted-foreground" aria-live="polite" aria-atomic="true">{recapSections[index].label} · {index + 1} / {recapSections.length}</p>
                <Button variant="ghost" size="icon" className="w-11 h-11" aria-label="Next wrap card" disabled={index === recapSections.length - 1} onClick={() => pick(recapSections[index + 1].id)}><ArrowRight aria-hidden="true" /></Button>
              </div>
            </div>
            <div className="space-y-5 min-w-0">
              <div className="grid grid-cols-2 gap-2" aria-label="Image format">
                {(["story", "square"] as const).map(f => <Button key={f} variant={format === f ? "default" : "outline"} aria-pressed={format === f} className="min-h-11 rounded-lg" onClick={() => shape(f)}>{f === "story" ? "Story" : "Square"}</Button>)}
              </div>
              <div className="space-y-2">
                <Button onClick={() => share()} disabled={!blob || sharing} className="w-full min-h-11 rounded-xl"><Share2 aria-hidden="true" />{sharing ? "Sharing…" : "Share my wrap"}</Button>
                <Button variant="outline" onClick={save} disabled={!preview} className="w-full min-h-11 rounded-xl"><Download aria-hidden="true" />Save image</Button>
              </div>
              <div className="space-y-2">
                {[{ name: "KingsChat", icon: <img src={kingschatLogo} width={20} height={20} alt="" /> }, { name: "WhatsApp Status", icon: <WhatsAppIcon /> }, { name: "Instagram Story", icon: <Instagram aria-hidden="true" /> }].map(target =>
                  <Button key={target.name} variant="secondary" onClick={() => share(target.name)} disabled={!blob || sharing} className="w-full min-h-11 justify-start rounded-xl">{target.icon}{target.name}</Button>)}
              </div>
              <Button variant="ghost" className="w-full min-h-11 rounded-xl" disabled={!data} onClick={() => {
                if (!data) return;
                const message = `My Loveworld Music+ 2026 Wrap: ${data.total_plays} plays. My top song: ${data.top_songs[0]?.title ?? "My worship journey"}.`;
                window.open(socialShareUrl("x", "https://loveworldmusickaraoke.com", message), "_blank", "noopener,noreferrer");
              }}><XIcon />Post my highlights on X</Button>
            </div>
          </div>
        </>}
    </DialogContent>
  </Dialog>;
};
export default ListeningRecap;