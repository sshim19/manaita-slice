/** 背景・まな板・野菜・目印・切り口。state の読み取りのみ。Y は下向き。ワールド＝画面。 */

import { shakeOffset, drawFx, drawFlash } from "./fx.mjs";

export const VIEW_W = 360;
export const VIEW_H = 640;
export const FIELD_PAD_X = 20;
export const FIELD_PAD_TOP = 56;
export const FIELD_PAD_BOTTOM = 24;

const WALL_A = "#f0e6d2";
const WALL_B = "#e7d8c1";
const BOARD_A = "#c99562";
const BOARD_B = "#a7743f";
const BOARD_C = "#d4a574";
const INK = "#2a1c12";
const CREAM = "#fff8e6";
const TICK_EXTENT = 16;

const VEG_VISUAL = {
  kyuuri: { fill: "#7cb342", dark: "#558b2f", light: "#9ccc65", shape: "kyuuri" },
  ninjin: { fill: "#ef6c00", dark: "#e65100", light: "#ff9800", shape: "ninjin" },
  negi: { fill: "#f5f0e6", dark: "#d7d0c2", light: "#fffcf5", leaf: "#7cb342", shape: "negi" },
  daikon: { fill: "#f4efe6", dark: "#d9d0c3", light: "#fffdf8", shape: "daikon" },
  nasu: { fill: "#6a1b9a", dark: "#4a148c", light: "#8e24aa", shape: "nasu" },
  gobo: { fill: "#8d6e4c", dark: "#6d4c32", light: "#a1887f", shape: "gobo" },
};

function visualOf(type) {
  return VEG_VISUAL[type] || VEG_VISUAL.kyuuri;
}

function hexRgb(hex) {
  const n = parseInt(String(hex).replace("#", ""), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

function rgba(hex, a) {
  const { r, g, b } = hexRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function u32(n) {
  return n >>> 0;
}

function mix(a, b) {
  let h = u32(a);
  h = Math.imul(h ^ u32(b), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return u32(h ^ (h >>> 16));
}

function rand01(h) {
  return u32(h) / 4294967296;
}

/**
 * キャンバスを CSS サイズ × DPR に合わせ、描画は CSS ピクセル座標で行う。
 * @returns {{ cssW: number, cssH: number, dpr: number }}
 */
export function syncCanvasSize(canvas) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cssW = Math.max(1, canvas.clientWidth || VIEW_W);
  const cssH = Math.max(1, canvas.clientHeight || VIEW_H);
  const w = Math.round(cssW * dpr);
  const h = Math.round(cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { cssW, cssH, dpr };
}

/**
 * 幅に合わせて 360×640 を置く。縦に余れば同じ壁色で埋める。
 * 高さが足りないときは contain して欠けるのを防ぐ。Y は下向き（反転しない）。
 */
export function makeView(cssW, cssH) {
  let scale = cssW / VIEW_W;
  if (VIEW_H * scale > cssH + 0.5) scale = cssH / VIEW_H;
  const drawW = VIEW_W * scale;
  const drawH = VIEW_H * scale;
  const ox = (cssW - drawW) / 2;
  const oy = 0;
  return {
    scale,
    ox,
    oy,
    drawW,
    drawH,
    cssW,
    cssH,
    sx(x) {
      return ox + x * scale;
    },
    sy(y) {
      return oy + y * scale;
    },
    px(wu) {
      return wu * scale;
    },
    worldX(cssX) {
      return (cssX - ox) / scale;
    },
    worldY(cssY) {
      return (cssY - oy) / scale;
    },
  };
}

/**
 * クライアント座標をキャンバス論理座標（0..360, 0..640, Y 下向き）へ。
 * @returns {{ x: number, y: number }}
 */
export function clientToLogical(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const cssW = canvas.clientWidth || rect.width || VIEW_W;
  const cssH = canvas.clientHeight || rect.height || VIEW_H;
  const view = makeView(cssW, cssH);
  const cssX = ((clientX - rect.left) / (rect.width || 1)) * cssW;
  const cssY = ((clientY - rect.top) / (rect.height || 1)) * cssH;
  return { x: view.worldX(cssX), y: view.worldY(cssY) };
}

function fillWall(ctx, cssW, cssH) {
  const g = ctx.createLinearGradient(0, 0, 0, cssH);
  g.addColorStop(0, WALL_A);
  g.addColorStop(1, WALL_B);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cssW, cssH);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, rad);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawBoard(ctx, view, seed) {
  const x = view.sx(FIELD_PAD_X);
  const y = view.sy(FIELD_PAD_TOP + 36);
  const w = view.px(VIEW_W - FIELD_PAD_X * 2);
  const h = view.px(VIEW_H - FIELD_PAD_TOP - FIELD_PAD_BOTTOM - 52);
  const r = view.px(14);

  ctx.save();
  ctx.fillStyle = "rgba(42, 28, 18, 0.12)";
  roundRectPath(ctx, x + view.px(3), y + view.px(5), w, h, r);
  ctx.fill();

  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, BOARD_C);
  g.addColorStop(0.18, BOARD_A);
  g.addColorStop(0.72, BOARD_A);
  g.addColorStop(1, BOARD_B);
  ctx.fillStyle = g;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fill();

  ctx.save();
  ctx.clip();
  const grain = 16;
  for (let i = 0; i < grain; i++) {
    const hsh = mix(seed || 1, 40 + i * 13);
    const yy = y + ((i + 0.5) / grain) * h + (rand01(hsh) - 0.5) * view.px(6);
    ctx.strokeStyle = rgba(i % 2 ? BOARD_B : BOARD_C, 0.18 + rand01(mix(hsh, 3)) * 0.12);
    ctx.lineWidth = Math.max(1, view.px(0.8 + rand01(mix(hsh, 7)) * 1.4));
    ctx.beginPath();
    const wobble = view.px(4 + rand01(mix(hsh, 9)) * 6);
    ctx.moveTo(x - view.px(4), yy);
    ctx.bezierCurveTo(
      x + w * 0.33,
      yy + wobble,
      x + w * 0.66,
      yy - wobble,
      x + w + view.px(4),
      yy + (rand01(mix(hsh, 11)) - 0.5) * view.px(4),
    );
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = rgba(BOARD_B, 0.7);
  ctx.lineWidth = Math.max(1.5, view.px(2));
  roundRectPath(ctx, x + view.px(5), y + view.px(5), w - view.px(10), h - view.px(10), Math.max(4, r - view.px(5)));
  ctx.stroke();
  ctx.restore();
}

function vegAlpha(veg) {
  const phase = veg?.phase;
  const life = Number(veg?.life);
  if (!Number.isFinite(life)) return 1;
  if (phase === "enter" || phase === "exit") {
    if (life <= 1) return Math.max(0, Math.min(1, life));
    return 1;
  }
  if (life >= 0 && life <= 1 && phase !== "live") return life;
  return 1;
}

function markWorldX(veg, mark) {
  if (Number.isFinite(Number(mark?.x))) return Number(mark.x);
  const origin = Number.isFinite(Number(veg.originX))
    ? Number(veg.originX)
    : Number.isFinite(Number(veg.baseX))
      ? Number(veg.baseX)
      : Number(veg.x) || 0;
  const offset = Number(mark?.offset);
  if (!Number.isFinite(offset)) return origin;
  if (Number.isFinite(Number(veg.originX)) || Number.isFinite(Number(veg.baseX))) {
    return origin + offset;
  }
  return (Number(veg.x) || 0) + offset;
}

function nextOpenMark(veg) {
  const marks = veg?.marks || [];
  let best = null;
  let bestX = Infinity;
  for (const m of marks) {
    if (!m || m.status !== "open") continue;
    const x = markWorldX(veg, m);
    if (x < bestX) {
      bestX = x;
      best = m;
    }
  }
  return best;
}

function bodyPath(ctx, left, right, cy, hl, hr) {
  ctx.beginPath();
  ctx.moveTo(left, cy - hl);
  ctx.lineTo(right, cy - hr);
  ctx.quadraticCurveTo(right + hr * 0.85, cy, right, cy + hr);
  ctx.lineTo(left, cy + hl);
  ctx.quadraticCurveTo(left - hl * 0.85, cy, left, cy - hl);
  ctx.closePath();
}

function drawVegBody(ctx, view, veg) {
  const vis = visualOf(veg.type);
  const fill = veg.color || vis.fill;
  const left = view.sx(Number(veg.x) || 0);
  const length = view.px(Math.max(4, Number(veg.length) || 0));
  const right = left + length;
  const cy = view.sy(Number(veg.y) || 0);
  const h = view.px(Math.max(8, Number(veg.height) || 32));
  const shape = vis.shape;
  const cutLeft = (veg.marks || []).some((m) => m && m.status === "cut");

  let leftScale = 1;
  let rightScale = 1;
  if (shape === "ninjin") {
    leftScale = 0.42;
    rightScale = 1.05;
  } else if (shape === "nasu") {
    leftScale = 1.12;
    rightScale = 0.55;
  } else if (shape === "daikon") {
    leftScale = 0.85;
    rightScale = 1.05;
  } else if (shape === "gobo") {
    leftScale = 0.7;
    rightScale = 0.95;
  } else if (shape === "negi") {
    leftScale = 0.9;
    rightScale = 0.7;
  }

  const hl = (h / 2) * leftScale;
  const hr = (h / 2) * rightScale;
  const alpha = vegAlpha(veg);

  ctx.save();
  ctx.globalAlpha = alpha;

  ctx.fillStyle = "rgba(42, 28, 18, 0.12)";
  bodyPath(ctx, left, right, cy + view.px(3), hl, hr);
  ctx.fill();

  const grad = ctx.createLinearGradient(left, cy - h, left, cy + h);
  grad.addColorStop(0, vis.light);
  grad.addColorStop(0.45, fill);
  grad.addColorStop(1, vis.dark);
  ctx.fillStyle = grad;
  bodyPath(ctx, left, right, cy, hl, hr);
  ctx.fill();

  if (shape === "kyuuri") {
    ctx.strokeStyle = rgba(vis.dark, 0.28);
    ctx.lineWidth = Math.max(1, view.px(1.2));
    const stripes = 5;
    for (let i = 1; i < stripes; i++) {
      const xx = left + (length * i) / stripes;
      const t = i / stripes;
      const hh = hl * (1 - t) + hr * t;
      ctx.beginPath();
      ctx.moveTo(xx, cy - hh * 0.7);
      ctx.lineTo(xx, cy + hh * 0.7);
      ctx.stroke();
    }
  } else if (shape === "negi") {
    const leafW = Math.min(view.px(48), length * 0.32);
    ctx.fillStyle = vis.leaf || "#7cb342";
    ctx.beginPath();
    ctx.moveTo(right - leafW, cy - hr * 0.7);
    ctx.quadraticCurveTo(right + view.px(8), cy - hr * 1.6, right + view.px(6), cy - hr * 0.1);
    ctx.lineTo(right - view.px(2), cy);
    ctx.quadraticCurveTo(right + view.px(10), cy + hr * 1.5, right - leafW, cy + hr * 0.7);
    ctx.closePath();
    ctx.fill();
  } else if (shape === "nasu") {
    ctx.fillStyle = "#4a7c2c";
    const stem = view.px(10);
    ctx.beginPath();
    ctx.ellipse(right + view.px(2), cy, stem * 0.55, hr * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#3d5c24";
    ctx.fillRect(right + view.px(2), cy - view.px(3), view.px(8), view.px(6));
  }

  if (cutLeft) {
    ctx.fillStyle = rgba(vis.light, 0.95);
    ctx.beginPath();
    ctx.ellipse(left, cy, Math.max(2, view.px(3)), hl, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(vis.dark, 0.45);
    ctx.lineWidth = Math.max(1, view.px(1));
    ctx.stroke();
  }

  ctx.restore();
}

function mmLabel(veg, mark) {
  const w = Number(mark?.targetW ?? veg?.targetW);
  if (!Number.isFinite(w) || w <= 0) return null;
  const mm = Math.round(w / 2);
  if (mm <= 0) return null;
  return `${mm}ミリ`;
}

function drawMarks(ctx, view, veg) {
  const marks = veg?.marks || [];
  if (!marks.length) return;
  const next = nextOpenMark(veg);
  const cy = Number(veg.y) || 0;
  const half = Math.max(4, (Number(veg.height) || 32) / 2);
  const alpha = vegAlpha(veg);
  const font = `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif`;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = "round";

  for (const mark of marks) {
    if (!mark) continue;
    const x = markWorldX(veg, mark);
    const left = Number(veg.x) || 0;
    const right = left + Math.max(0, Number(veg.length) || 0);
    if (x < left - 0.5 || x > right + 0.5) continue;
    const sx = view.sx(x);
    const isNext = mark === next;
    if (mark.status === "open") {
      ctx.strokeStyle = rgba(INK, isNext ? 0.35 : 0.55);
      ctx.lineWidth = Math.max(1, view.px(1.4));
      ctx.beginPath();
      ctx.moveTo(sx, view.sy(cy - half + 2));
      ctx.lineTo(sx, view.sy(cy + half - 2));
      ctx.stroke();
    } else if (mark.status === "missed") {
      ctx.strokeStyle = rgba("#8a3d12", 0.45);
      ctx.lineWidth = Math.max(1, view.px(1.2));
      ctx.setLineDash([view.px(3), view.px(3)]);
      ctx.beginPath();
      ctx.moveTo(sx, view.sy(cy - half + 3));
      ctx.lineTo(sx, view.sy(cy + half - 3));
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (mark.status === "cut") {
      ctx.strokeStyle = rgba(CREAM, 0.35);
      ctx.lineWidth = Math.max(1, view.px(1));
      ctx.beginPath();
      ctx.moveTo(sx, view.sy(cy - half + 4));
      ctx.lineTo(sx, view.sy(cy + half - 4));
      ctx.stroke();
    }
  }

  if (next) {
    const x = markWorldX(veg, next);
    const sx = view.sx(x);
    const top = view.sy(cy - half - TICK_EXTENT);
    const bot = view.sy(cy + half + TICK_EXTENT);
    ctx.strokeStyle = CREAM;
    ctx.lineWidth = Math.max(2, view.px(2.6));
    ctx.beginPath();
    ctx.moveTo(sx, top);
    ctx.lineTo(sx, bot);
    ctx.stroke();
    ctx.strokeStyle = rgba(INK, 0.85);
    ctx.lineWidth = Math.max(1, view.px(1.1));
    ctx.beginPath();
    ctx.moveTo(sx, top);
    ctx.lineTo(sx, bot);
    ctx.stroke();

    ctx.strokeStyle = CREAM;
    ctx.lineWidth = Math.max(2, view.px(2.2));
    const tick = view.px(7);
    ctx.beginPath();
    ctx.moveTo(sx - tick, top);
    ctx.lineTo(sx + tick, top);
    ctx.moveTo(sx - tick, bot);
    ctx.lineTo(sx + tick, bot);
    ctx.stroke();

    const label = mmLabel(veg, next);
    if (label) {
      ctx.font = `700 ${Math.max(12, view.px(13))}px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.lineWidth = Math.max(3, view.px(4));
      ctx.strokeStyle = rgba(CREAM, 0.95);
      ctx.fillStyle = INK;
      const ly = top - view.px(4);
      ctx.strokeText(label, sx, ly);
      ctx.fillText(label, sx, ly);
    }
  }

  ctx.restore();
}

function drawStroke(ctx, view, state) {
  const stroke = state?.stroke;
  if (!stroke || !stroke.active) return;
  const x0 = Number(stroke.x0);
  const y0 = Number(stroke.y0);
  const x = Number(stroke.x);
  const y = Number(stroke.y);
  if (![x0, y0, x, y].every(Number.isFinite)) return;
  ctx.save();
  ctx.strokeStyle = rgba(INK, 0.45);
  ctx.lineWidth = Math.max(2, view.px(2.2));
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(view.sx(x0), view.sy(y0));
  ctx.lineTo(view.sx(x), view.sy(y));
  ctx.stroke();
  ctx.strokeStyle = rgba(CREAM, 0.55);
  ctx.lineWidth = Math.max(1, view.px(1));
  ctx.stroke();
  ctx.restore();
}

function hashSeed(seed) {
  if (typeof seed === "number" && Number.isFinite(seed)) return u32(seed);
  const s = String(seed ?? 1);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return u32(h);
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} state
 * @param {{ reducedMotion?: boolean, fx?: object }} [opts]
 */
export function drawScene(ctx, state, opts = {}) {
  const canvas = ctx.canvas;
  const { cssW, cssH, dpr } = syncCanvasSize(canvas);
  const fx = opts.fx;
  const shake = opts.reducedMotion ? { x: 0, y: 0 } : shakeOffset(fx);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.save();
  ctx.translate(shake.x, shake.y);
  ctx.clearRect(-8, -8, cssW + 16, cssH + 16);
  ctx.save();
  ctx.translate(-8, -8);
  fillWall(ctx, cssW + 16, cssH + 16);
  ctx.restore();

  const view = makeView(cssW, cssH);
  const reducedMotion = !!opts.reducedMotion;
  drawBoard(ctx, view, hashSeed(state?.seed || state?.dateJst || 1));

  const veggies = state?.veggies || [];
  for (const veg of veggies) {
    if (!veg) continue;
    drawVegBody(ctx, view, veg);
    drawMarks(ctx, view, veg);
  }

  drawStroke(ctx, view, state || {});
  drawFx(ctx, view, fx, reducedMotion);
  ctx.restore();
  drawFlash(ctx, cssW, cssH, fx);
}
