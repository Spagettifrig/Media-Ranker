/** The picture at the end of the recap, drawn at 1080 x 1350 so it fits a phone post. */
import { libraryConfig } from './media.js';
import { scoreBand } from './score.js';
import { formatHours } from './stats.js';

const W = 1080;
const H = 1350;
const PAD = 64;
const INK = '#f2f4f8';
const DIM = '#a7afbf';

async function cover(name) {
  const url = name ? await window.api.readImage(name) : null;
  if (!url) return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function fitted(ctx, text, max, size, font) {
  let px = size;
  do { ctx.font = font(px); px -= 2; } while (ctx.measureText(text).width > max && px > 14);
}

function clip(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > max) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

const display = (px, stretch = 'normal') => `850 ${stretch} ${px}px Anybody, Geist, sans-serif`;
const plain = (px, weight = 500) => `${weight} ${px}px Geist, "Segoe UI", sans-serif`;

export async function renderRecapPoster(recap) {
  await Promise.all([document.fonts.load('850 60px Anybody'), document.fonts.load('600 30px Geist')]);
  const config = libraryConfig(recap.main);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const top = recap.top.length ? recap.top : recap.items.slice(-5).reverse();
  const images = await Promise.all(top.map((item) => cover(item.mainImage)));

  ctx.fillStyle = '#0b0b0d';
  ctx.fillRect(0, 0, W, H);

  // The score badge, blown up: the one shape that says which app this is.
  const band = scoreBand(top[0]?.overallScore ?? 85);
  ctx.fillStyle = band.color;
  ctx.beginPath();
  ctx.arc(W - 190, 130, 236, 0, Math.PI * 2);
  ctx.fill();

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = INK;
  ctx.font = display(230, 'ultra-condensed');
  ctx.fillText(String(recap.year), PAD - 8, 238);
  ctx.font = plain(32, 600);
  ctx.fillText(`My year in ${config.items}`, PAD, 292);

  /* Number one, large. */
  const hero = { x: PAD, y: 340, w: 430, h: 430 };
  const draw = (img, x, y, w, h, radius) => {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.clip();
    ctx.fillStyle = '#232833';
    ctx.fillRect(x, y, w, h);
    if (img) {
      const scale = Math.max(w / img.width, h / img.height);
      ctx.drawImage(img, x + (w - img.width * scale) / 2, y + (h - img.height * scale) / 2, img.width * scale, img.height * scale);
    }
    ctx.restore();
  };
  const badge = (score, x, y, r) => {
    if (score === null || score === undefined) return;
    const tone = scoreBand(score);
    ctx.fillStyle = tone.color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = tone.ink;
    ctx.font = display(r * 0.95);
    ctx.textAlign = 'center';
    ctx.fillText(String(score), x, y + r * 0.34);
    ctx.textAlign = 'left';
  };
  draw(images[0], hero.x, hero.y, hero.w, hero.h, 26);
  badge(top[0]?.overallScore, hero.x + hero.w - 20, hero.y + hero.h - 20, 62);
  ctx.fillStyle = INK;
  if (top[0]) {
    fitted(ctx, top[0].title, W - PAD * 2, 54, (px) => display(px));
    ctx.fillText(top[0].title, PAD, hero.y + hero.h + 100);
  }

  /* The rest of the five, beside it. */
  top.slice(1).forEach((item, index) => {
    const y = hero.y + 70 + index * 96;
    const x = hero.x + hero.w + 86;
    draw(images[index + 1], x, y, 78, 78, 12);
    ctx.fillStyle = INK;
    ctx.font = plain(27, 650);
    ctx.fillText(clip(ctx, item.title, W - PAD - x - 100), x + 98, y + 36);
    ctx.fillStyle = DIM;
    ctx.font = plain(23, 600);
    ctx.fillText(item.overallScore === null ? `No. ${index + 2}` : `No. ${index + 2} · ${item.overallScore}`, x + 98, y + 68);
  });

  /* Three numbers and a name for the year. */
  const facts = [
    [String(recap.items.length), recap.items.length === 1 ? config.item : config.items],
    recap.hours > 0 ? [formatHours(recap.hours), 'of my life'] : null,
    recap.genres[0] ? [recap.genres[0].label, 'most of all'] : null,
  ].filter(Boolean);
  const column = (W - PAD * 2) / facts.length;
  facts.forEach(([value, label], index) => {
    const x = PAD + index * column;
    ctx.fillStyle = INK;
    fitted(ctx, value, column - 30, 76, (px) => display(px, 'semi-condensed'));
    ctx.fillText(value, x, 1010);
    ctx.fillStyle = DIM;
    ctx.font = plain(27);
    ctx.fillText(label, x, 1052);
  });

  ctx.fillStyle = band.color;
  ctx.beginPath();
  ctx.roundRect(PAD, 1104, W - PAD * 2, 150, 28);
  ctx.fill();
  ctx.fillStyle = band.ink;
  fitted(ctx, recap.type.name, W - PAD * 2 - 70, 78, (px) => display(px));
  ctx.fillText(recap.type.name, PAD + 34, 1204);

  ctx.fillStyle = DIM;
  ctx.font = plain(24);
  ctx.fillText('Made with Game Ranker', PAD, 1308);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be drawn.'))), 'image/png'));
}
