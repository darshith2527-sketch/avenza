/**
 * Everything with lettering or markings is drawn onto a canvas at runtime, so
 * the demo needs no image assets and every word is editable here.
 */
import * as THREE from 'three';

const WIDE_FONT = '"Arial Black", "Helvetica Neue", Helvetica, Arial, sans-serif';

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return { c, ctx };
}

function finish(c: HTMLCanvasElement, repeat = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.ClampToEdgeWrapping;
  }
  return t;
}

/**
 * One repeat unit of a ribbon board: segments of text separated by diamonds.
 * Each segment is [bold, light] — e.g. ['LOWER BOWL', 'FROM $240'].
 */
export function ribbonTexture(
  segments: Array<[string, string?]>,
  opts: { bg?: string; fg?: string; height?: number } = {},
) {
  const h = opts.height ?? 128;
  const measureCtx = canvas(10, 10).ctx;
  const boldFont = `900 ${Math.round(h * 0.42)}px ${WIDE_FONT}`;
  const lightFont = `600 ${Math.round(h * 0.34)}px ${WIDE_FONT}`;
  const gap = h * 0.9;

  // Measure first so the canvas is exactly one repeat long.
  let width = 0;
  const parts = segments.map(([bold, light]) => {
    measureCtx.font = boldFont;
    measureCtx.letterSpacing = `${h * 0.04}px`;
    const bw = measureCtx.measureText(bold).width;
    measureCtx.font = lightFont;
    const lw = light ? measureCtx.measureText(light).width : 0;
    const w = bw + (light ? h * 0.3 + lw : 0);
    width += w + gap * 2;
    return { bold, light, bw, w };
  });

  const { c, ctx } = canvas(Math.ceil(width), h);
  ctx.fillStyle = opts.bg ?? '#26272c';
  ctx.fillRect(0, 0, c.width, h);
  ctx.fillStyle = opts.fg ?? '#f1ede4';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = `${h * 0.04}px`;
  let x = gap;
  for (const p of parts) {
    ctx.font = boldFont;
    ctx.fillText(p.bold, x, h / 2 + 2);
    if (p.light) {
      ctx.font = lightFont;
      ctx.fillText(p.light, x + p.bw + h * 0.3, h / 2 + 2);
    }
    x += p.w + gap;
    // diamond separator
    ctx.save();
    ctx.translate(x, h / 2);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-h * 0.035, -h * 0.035, h * 0.07, h * 0.07);
    ctx.restore();
    x += gap;
  }
  return { texture: finish(c, true), aspect: c.width / h };
}

/** The court: maple floor, navy keys, lines, centre logo. Long axis = canvas x. */
export function courtTexture() {
  const W = 2048;
  const H = 1100;
  const { c, ctx } = canvas(W, H);
  const sx = W / 28; // 28 m court
  const m = (v: number) => v * sx;

  // maple planks
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#d9a271');
  g.addColorStop(1, '#c88b5a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.08;
  for (let y = 0; y < H; y += 14) {
    ctx.fillStyle = y % 28 ? '#7a4a25' : '#fff3e0';
    ctx.fillRect(0, y, W, 1);
  }
  ctx.globalAlpha = 1;

  const cy = H / 2;
  // keys (painted areas)
  ctx.fillStyle = '#2d3b57';
  ctx.fillRect(0, cy - m(2.45), m(5.8), m(4.9));
  ctx.fillRect(W - m(5.8), cy - m(2.45), m(5.8), m(4.9));

  ctx.strokeStyle = '#f7efe3';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, W - 6, H - 6);
  ctx.beginPath();
  ctx.moveTo(W / 2, 0);
  ctx.lineTo(W / 2, H);
  ctx.stroke();
  // centre circle
  ctx.fillStyle = '#2d3b57';
  ctx.beginPath();
  ctx.arc(W / 2, cy, m(1.8), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // three-point arcs and free-throw circles
  for (const side of [0, 1]) {
    const hoopX = side ? W - m(1.575) : m(1.575);
    ctx.beginPath();
    const r = m(6.75);
    const start = side ? Math.PI / 2 + 0.2 : -Math.PI / 2 + 0.2;
    ctx.arc(hoopX, cy, r, side ? Math.PI / 2 + 0.22 : -Math.PI / 2 + 0.22, side ? (3 * Math.PI) / 2 - 0.22 : Math.PI / 2 - 0.22, false);
    void start;
    ctx.stroke();
    const ftX = side ? W - m(5.8) : m(5.8);
    ctx.beginPath();
    ctx.arc(ftX, cy, m(1.8), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeRect(side ? W - m(5.8) : 0, cy - m(2.45), m(5.8), m(4.9));
  }
  // centre logo
  ctx.fillStyle = '#f7efe3';
  ctx.font = `900 ${m(0.62)}px ${WIDE_FONT}`;
  ctx.letterSpacing = `${m(0.08)}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HALDEN', W / 2, cy);
  return finish(c);
}

/** Dark apron around the court with the arena name along both sidelines. */
export function apronTexture() {
  const W = 2048;
  const H = 1400;
  const { c, ctx } = canvas(W, H);
  ctx.fillStyle = '#2b3850';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e8c88f';
  ctx.font = `900 64px ${WIDE_FONT}`;
  ctx.letterSpacing = '22px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('HALDEN  ARENA', W / 2, 150);
  ctx.save();
  ctx.translate(W / 2, H - 150);
  ctx.rotate(Math.PI);
  ctx.fillText('HALDEN  ARENA', 0, 0);
  ctx.restore();
  return finish(c);
}

/** One face of the centre-hung scoreboard. */
export function scoreboardTexture() {
  const { c, ctx } = canvas(1024, 576);
  ctx.fillStyle = '#0b0d14';
  ctx.fillRect(0, 0, 1024, 576);
  ctx.strokeStyle = '#2a2f3d';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, 1014, 566);
  ctx.fillStyle = '#f1ede4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 92px ${WIDE_FONT}`;
  ctx.letterSpacing = '10px';
  ctx.fillText('HALDEN RAVENS', 512, 210);
  ctx.font = `900 58px ${WIDE_FONT}`;
  ctx.fillText('VS ATLAS', 512, 320);
  ctx.font = `600 36px ${WIDE_FONT}`;
  ctx.letterSpacing = '8px';
  ctx.fillStyle = '#e0a447';
  ctx.fillText('TONIGHT 7:30 PM', 512, 420);
  return finish(c);
}

/** Small flat lettering ring for the outer rim of the overview ("UPPER LEVEL  FROM $112"). */
export function rimLabelTexture(text: string) {
  const h = 64;
  const { c: m, ctx: mctx } = canvas(10, 10);
  void m;
  mctx.font = `700 26px ${WIDE_FONT}`;
  mctx.letterSpacing = '8px';
  const w = Math.ceil(mctx.measureText(text).width + 260);
  const { c, ctx } = canvas(w, h);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(236,232,222,0.55)';
  ctx.font = `700 26px ${WIDE_FONT}`;
  ctx.letterSpacing = '8px';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 130, h / 2);
  return { texture: finish(c, true), aspect: w / h };
}
