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
function drawAvatar(ctx: CanvasRenderingContext2D, img: HTMLImageElement, cx: number, cy: number, r: number, ring: string, bg: string) {
  const size = r * 2;
  const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
  const dw = img.naturalWidth * scale, dh = img.naturalHeight * scale;
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.closePath();
  ctx.fillStyle = bg; ctx.fill();
  ctx.clip();
  ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
  ctx.restore();
  ctx.save();
  ctx.strokeStyle = ring; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

/** Preview and exported image are the same canvas; colours come from global design tokens. */
export async function renderListeningRecap(recap: ListeningRecap, section: RecapSection, format: RecapFormat, username: string, avatarUrl?: string | null): Promise<Blob> {
  await document.fonts.ready;
  const data = recapCardData(recap, section);
  const [loadedCover, logo, avatar] = await Promise.all([
    image(data.cover ?? (section === "games" ? recap.top_games[0]?.mode === "articles" ? articlesUrl : quizUrl : logoUrl)),
    image(logoUrl),
    avatarUrl ? image(avatarUrl) : Promise.resolve(null),
  ]);
  // A remote cover may be temporarily unavailable; never export an empty artwork frame.
  const cover = loadedCover ?? logo;
  const c = document.createElement("canvas");
  c.width = 1080; c.height = format === "story" ? 1920 : 1080;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Image export is unavailable");
  const tokens = getComputedStyle(document.documentElement);
  const colour = (key: string) => `hsl(${tokens.getPropertyValue(`--recap-${key}`).trim()})`;
  const ink = colour("ink"), pearl = colour("pearl"), gold = colour("gold"), teal = colour("teal"), coral = colour("coral");
  const story = format === "story", H = c.height;
  if (!story) {
    // A square-specific editorial grid, rather than a compressed story layout.
    const background = ctx.createLinearGradient(0, 0, 1080, 1080);
    background.addColorStop(0, ink);
    background.addColorStop(1, colour("blue"));
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, 1080, 1080);
    ctx.textBaseline = "top";

    // Slim ticket edge keeps the whole content area generous and uninterrupted.
    ctx.fillStyle = gold;
    ctx.fillRect(1028, 0, 52, 1080);
    ctx.save();
    ctx.translate(1064, 64); ctx.rotate(Math.PI / 2); ctx.fillStyle = ink;
    text(ctx, "LIFETIME / MY MUSIC, MY STORY", 0, 0, 850, 20, 1);
    ctx.restore();
    ctx.fillStyle = teal;
    ctx.fillRect(64, 58, 42, 5);
    ctx.fillStyle = gold;
    text(ctx, "MY LISTENING RECAP", 122, 47, 565, 21, 1, 700);
    ctx.fillStyle = pearl;
    text(ctx, data.heading, 60, 94, 895, 58, 1, 900);
    if (avatar) drawAvatar(ctx, avatar, 92, 186, 28, gold, ink);
    ctx.fillStyle = gold;
    text(ctx, username, avatar ? 136 : 64, 172, avatar ? 508 : 580, 26, 1, 600);
    ctx.fillStyle = teal;
    ctx.textAlign = "right";
    text(ctx, `Since ${recapDate(recap.joined_at)}`, 960, 177, 310, 22, 1, 500);
    ctx.textAlign = "left";

    // Full, uncropped artwork with small concert-poster registration accents.
    const artX = 64, artY = 250, artSize = 316;
    ctx.fillStyle = teal; ctx.fillRect(artX - 10, artY + 22, 5, artSize - 12);
    ctx.fillStyle = coral; ctx.fillRect(artX + 24, artY + artSize + 8, artSize - 12, 5);
    ctx.fillStyle = ink;
    ctx.beginPath(); ctx.roundRect(artX, artY, artSize, artSize, 8); ctx.fill();
    if (cover) contain(ctx, cover, artX + 5, artY + 5, artSize - 10, artSize - 10);
    ctx.strokeStyle = gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(artX, artY, artSize, artSize, 8); ctx.stroke();

    ctx.fillStyle = teal;
    text(ctx, section === "summary" ? "MY NUMBER ONE SONG" : "MY NUMBER ONE", 424, 255, 530, 22, 1, 700);
    ctx.fillStyle = pearl;
    text(ctx, data.title, 420, 301, 540, 64, 3, 900);
    ctx.fillStyle = gold;
    text(ctx, data.subtitle, 424, 525, 530, 25, 2, 500);

    const rule = (x: number, y: number, w: number) => {
      ctx.save(); ctx.globalAlpha = .25; ctx.strokeStyle = pearl; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke(); ctx.restore();
    };
    if (section === "summary") {
      data.rows.forEach((row, i) => {
        const x = i % 2 === 0 ? 64 : 540;
        const y = 625 + Math.floor(i / 2) * 132;
        rule(x, y - 14, 420);
        ctx.fillStyle = i % 2 === 0 ? teal : coral;
        text(ctx, row.label.toUpperCase(), x, y, 420, 21, 1, 700);
        ctx.fillStyle = pearl;
        text(ctx, row.detail, x, y + 35, 420, 32, 2, 750);
      });
    } else {
      data.rows.slice(0, 5).forEach((row, i) => {
        const y = 619 + i * 54;
        rule(64, y - 10, 896);
        ctx.fillStyle = i === 0 ? gold : teal;
        text(ctx, String(i + 1).padStart(2, "0"), 64, y, 48, 23, 1, 700);
        ctx.fillStyle = pearl;
        text(ctx, row.label, 128, y, 640, 27, 1, 650);
        ctx.fillStyle = gold; ctx.textAlign = "right";
        text(ctx, row.detail, 960, y + 2, 172, 23, 1, 600);
        ctx.textAlign = "left";
      });
    }

    rule(64, 908, 896);
    ctx.fillStyle = gold;
    text(ctx, data.metric, 64, 935, 360, 48, 1, 900);
    ctx.fillStyle = pearl;
    text(ctx, data.metricLabel, 64, 993, 380, 20, 1, 500);
    ctx.fillStyle = teal;
    text(ctx, recapTime(recap.listening_seconds), 465, 944, 260, 34, 1, 750);
    ctx.fillStyle = pearl;
    text(ctx, "recorded listening", 465, 993, 260, 20, 1, 500);
    if (logo) contain(ctx, logo, 803, 943, 157, 76);
    return new Promise((resolve, reject) => c.toBlob(blob => blob ? resolve(blob) : reject(new Error("Image export failed")), "image/png"));
  }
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
  if (avatar) drawAvatar(ctx, avatar, 97, 251, 32, gold, ink);
  ctx.fillStyle = gold; text(ctx, username, avatar ? 146 : 65, story ? 236 : 137, avatar ? 770 : 850, 27, 1, 600);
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