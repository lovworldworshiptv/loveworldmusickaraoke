import { recapCardData, recapDate, recapTime, type ListeningRecap, type RecapSection, type RecapFormat } from "./listeningRecap";
import logoUrl from "@/assets/logo.png";
import quizUrl from "@/assets/music-quiz-card.jpg";
import articlesUrl from "@/assets/articles-game-card.jpg";

async function image(url: string): Promise<HTMLImageElement | null> {
  return new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timer = window.setTimeout(() => resolve(null), 8000);
    img.onload = () => { clearTimeout(timer); resolve(img); };
    img.onerror = () => { clearTimeout(timer); resolve(null); };
    img.src = url;
  });
}
function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const result: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (ctx.measureText(`${line} ${word}`.trim()).width > width && line) { result.push(line); line = ""; }
    for (const char of word) {
      if (ctx.measureText(line + char).width > width) { result.push(line); line = ""; }
      line += char;
    }
    line += " ";
  }
  if (line.trim()) result.push(line.trim());
  return result;
}
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size: number, maxLines = 2, weight = 800) {
  let wrapped: string[] = [];
  do {
    ctx.font = `${weight} ${size}px Inter, sans-serif`;
    wrapped = lines(ctx, value, width);
    if (wrapped.length <= maxLines || size <= 20) break;
    size -= 2;
  } while (true);
  const shown = wrapped.slice(0, maxLines);
  if (wrapped.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1].trim().slice(0, -3)}…`;
  shown.forEach((line, i) => ctx.fillText(line.trim(), x, y + i * size * 1.15));
}
function contain(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const ratio = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * ratio, dh = img.naturalHeight * ratio;
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
}

/** Preview and exported image are the same canvas; colours come from global design tokens. */
export async function renderListeningRecap(recap: ListeningRecap, section: RecapSection, format: RecapFormat, username: string): Promise<Blob> {
  await document.fonts.ready;
  const data = recapCardData(recap, section);
  const [cover, logo] = await Promise.all([
    image(data.cover ?? (section === "games" ? recap.top_games[0]?.mode === "articles" ? articlesUrl : quizUrl : logoUrl)),
    image(logoUrl),
  ]);
  const c = document.createElement("canvas");
  c.width = 1080; c.height = format === "story" ? 1920 : 1080;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Image export is unavailable");
  const tokens = getComputedStyle(document.documentElement);
  const colour = (key: string) => `hsl(${tokens.getPropertyValue(`--recap-${key}`).trim()})`;
  const ink = colour("ink"), pearl = colour("pearl"), gold = colour("gold"), teal = colour("teal"), coral = colour("coral");
  const story = format === "story", H = c.height;
  const base = ctx.createLinearGradient(0, 0, 1080, H);
  base.addColorStop(0, ink); base.addColorStop(.7, colour("blue")); base.addColorStop(1, ink);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 1080, H);
  // Two continuous ribbon folds evoke a concert ticket, not a template of floating cards.
  ctx.fillStyle = teal; ctx.beginPath(); ctx.moveTo(1080, H * .18); ctx.bezierCurveTo(750, H * .35, 1150, H * .6, 890, H); ctx.lineTo(1080, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = coral; ctx.beginPath(); ctx.moveTo(1080, H * .48); ctx.bezierCurveTo(920, H * .7, 1150, H * .8, 1030, H); ctx.lineTo(1080, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = gold; ctx.fillRect(985, 0, 95, H);
  ctx.save(); ctx.translate(1040, 85); ctx.rotate(Math.PI / 2); ctx.fillStyle = ink;
  text(ctx, "LIFETIME / MY MUSIC, MY STORY", 0, 0, H - 170, 27, 1, 800); ctx.restore();
  ctx.textBaseline = "top";
  ctx.fillStyle = pearl; text(ctx, data.heading, 65, story ? 150 : 65, 855, story ? 65 : 48);
  ctx.fillStyle = gold; text(ctx, username, 65, story ? 235 : 137, 850, 27, 1, 600);
  const ax = 65, ay = story ? 320 : 220, aw = story ? 855 : 355, ah = story ? 480 : 345;
  ctx.fillStyle = gold;
  ctx.beginPath(); ctx.roundRect(ax, ay, aw, ah, [Math.min(aw / 2, 190), Math.min(aw / 2, 190), 24, 24]); ctx.fill();
  ctx.fillStyle = ink;
  ctx.beginPath(); ctx.roundRect(ax + 8, ay + 8, aw - 16, ah - 16, [180, 180, 18, 18]); ctx.fill();
  if (cover) contain(ctx, cover, ax + 26, ay + 26, aw - 52, ah - 52);
  const titleX = story ? 65 : 465, titleY = story ? 835 : 240, titleW = story ? 840 : 450;
  ctx.fillStyle = pearl; text(ctx, data.title, titleX, titleY, titleW, story ? 72 : 54, story ? 3 : 4);
  ctx.fillStyle = gold; text(ctx, data.subtitle, titleX, story ? 1035 : 505, titleW, 27, 2, 500);
  const rowY = story ? 1180 : 610, rowH = story ? 88 : 58;
  data.rows.forEach((row, i) => {
    const y = rowY + i * rowH;
    ctx.fillStyle = section === "summary" ? teal : gold;
    text(ctx, section === "summary" ? row.label : `${i + 1}`, 65, y, section === "summary" ? 190 : 45, 24, 1);
    ctx.fillStyle = pearl;
    text(ctx, section === "summary" ? row.detail : row.label, section === "summary" ? 275 : 115, y, section === "summary" ? 620 : 565, story ? 28 : 24, 2, 650);
    if (section !== "summary") { ctx.fillStyle = gold; text(ctx, row.detail, 730, y, 195, 23, 1, 600); }
  });
  ctx.fillStyle = gold; text(ctx, data.metric, 65, story ? 1665 : 930, 350, story ? 80 : 48);
  ctx.fillStyle = pearl; text(ctx, data.metricLabel, story ? 65 : 270, story ? 1750 : 940, 540, 25, 1, 500);
  ctx.fillStyle = teal;
  text(ctx, `${recapTime(recap.listening_seconds)} recorded listening`, story ? 480 : 65, story ? 1700 : 1010, story ? 440 : 600, 25, 1, 600);
  text(ctx, `Since ${recapDate(recap.joined_at)}`, 65, story ? 1810 : 185, 650, 24, 1, 500);
  ctx.fillStyle = pearl;
  text(ctx, "Loveworld Music+", story ? 590 : 650, story ? 1870 : 955, 280, 22, 1, 700);
  if (logo) contain(ctx, logo, 715, story ? 1790 : 982, 205, 75);
  return new Promise((resolve, reject) => c.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image export failed")), "image/png"));
}