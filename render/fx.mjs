/**
 * 判定・コンボに応じた演出。エンジンは触らず、state の変化から起こす。
 * 粒子は最大 PARTICLE_CAP。画面揺れは 6px / 0.22s 以内。
 */

import { formatScore } from "./share.mjs";

export const PARTICLE_CAP = 220;
export const SHAKE_MAX_PX = 6;
export const SHAKE_MAX_S = 0.22;
export const JUDGE_OFFSET = 70;

export const GRADE_LABEL = {
  perfect: "ぴったり！",
  good: "おしい",
  messy: "ざつ",
};

/** ぴったりの連続に対する掛け声。大きいほうを優先。 */
export const CALLOUTS = [
  { min: 12, text: "名人切り！" },
  { min: 8, text: "職人技！" },
  { min: 5, text: "きれい！" },
];

export function calloutForStreak(n) {
  const x = Math.floor(Number(n) || 0);
  for (const c of CALLOUTS) if (x >= c.min) return c.text;
  return null;
}

export function comboLabel(combo) {
  const x = Math.floor(Number(combo) || 0);
  return x >= 2 ? `×${x} コンボ` : null;
}

export function gradeLabel(grade) {
  return GRADE_LABEL[grade] || null;
}

function rgba(hex, a) {
  const n = parseInt(String(hex || "#7cb342").replace("#", ""), 16);
  if (!Number.isFinite(n)) return `rgba(124, 179, 66, ${a})`;
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function statsOf(s) {
  const st = s?.stats || {};
  return {
    perfect: Math.max(0, Math.floor(Number(st.perfect) || 0)),
    good: Math.max(0, Math.floor(Number(st.good) || 0)),
    messy: Math.max(0, Math.floor(Number(st.messy) || 0)),
    missed: Math.max(0, Math.floor(Number(st.missed) || 0)),
    clears: Math.max(0, Math.floor(Number(st.clears) || 0)),
  };
}

export function createFx() {
  return {
    particles: [],
    floats: [],
    flashes: [],
    drops: [],
    shake: null,
    flash: null,
    prev: null,
  };
}

export function resetFx(fx) {
  if (!fx) return;
  fx.particles.length = 0;
  fx.floats.length = 0;
  fx.flashes.length = 0;
  fx.drops.length = 0;
  fx.shake = null;
  fx.flash = null;
  fx.prev = null;
}

function capParticles(fx) {
  const extra = fx.particles.length - PARTICLE_CAP;
  if (extra > 0) fx.particles.splice(0, extra);
}

function addParticle(fx, p) {
  if (fx.particles.length >= PARTICLE_CAP) fx.particles.shift();
  fx.particles.push(p);
}

function vegColor(state, fallback) {
  if (fallback) return fallback;
  const vegs = state?.veggies || [];
  for (const v of vegs) {
    if (v?.color) return v.color;
  }
  return "#7cb342";
}

function spawnSparks(fx, x, y, color, amount, reduced) {
  const count = reduced ? Math.min(3, amount) : amount;
  for (let i = 0; i < count; i++) {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.8;
    const sp = 70 + Math.random() * 90;
    addParticle(fx, {
      x,
      y,
      vx: Math.cos(ang) * sp,
      vy: Math.sin(ang) * sp - 30,
      color,
      r: 1.4 + Math.random() * 1.6,
      life: 0.32 + Math.random() * 0.28,
    });
  }
}

function spawnDrop(fx, { x, y, w, h, color, reduced }) {
  if (reduced) return;
  fx.drops.push({
    x,
    y,
    w: w || 20,
    h: h || 36,
    color: color || "#7cb342",
    vx: -18 - Math.random() * 16,
    vy: 30 + Math.random() * 40,
    rot: (Math.random() - 0.5) * 0.4,
    vr: (Math.random() - 0.5) * 6,
    life: 0.7,
    max: 0.7,
  });
}

function addFloat(fx, f) {
  fx.floats.push({
    life: 1.05,
    scale: 1,
    color: "#2a1c12",
    ...f,
  });
}

function triggerShake(fx, reduced, amp = SHAKE_MAX_PX) {
  if (reduced) return;
  fx.shake = { t: 0, dur: SHAKE_MAX_S, amp: Math.min(SHAKE_MAX_PX, amp) };
  fx.flash = { t: 0, dur: 0.14, alpha: 0.14, color: "#fff8e6" };
}

function eventFromDiff(prev, state) {
  if (!prev || !state) return null;
  if (state.status !== "playing" && state.status !== "over") return null;

  const cur = statsOf(state);
  const last = prev.stats || { perfect: 0, good: 0, messy: 0, missed: 0, clears: 0 };
  const combo = Math.max(1, Math.floor(Number(state.combo) || 1));
  const streak = Math.max(0, Math.floor(Number(state.perfectStreak) || 0));
  const prevStreak = Math.max(0, Math.floor(Number(prev.perfectStreak) || 0));
  const clear = cur.clears > (last.clears || 0);
  const score = Math.max(0, Number(state.score) || 0);
  const prevScore = Math.max(0, Number(prev.score) || 0);
  const gained = Math.max(0, score - prevScore);

  let grade = null;
  if (cur.perfect > (last.perfect || 0)) grade = "perfect";
  else if (cur.good > (last.good || 0)) grade = "good";
  else if (cur.messy > (last.messy || 0)) grade = "messy";

  const seen = new Set(prev.effectKeys || []);
  const fresh = (state.effects || []).filter((e) => {
    if (!e || Number(e.life) <= 0.4) return false;
    const key = `${e.type}|${e.grade || ""}|${e.x ?? ""}|${e.y ?? ""}|${e.points ?? ""}|${e.text || ""}`;
    return !seen.has(key);
  });
  const slice = fresh.find((e) => e.type === "slice" || e.type === "pop");
  const missFx = fresh.find((e) => e.type === "miss");
  const clearFx = fresh.find((e) => e.type === "clear");
  const callouts = [];
  const seenText = new Set();
  for (const e of fresh) {
    if (e.type !== "callout" && e.type !== "clear") continue;
    const text = e.text && String(e.text);
    if (!text || seenText.has(text)) continue;
    seenText.add(text);
    callouts.push(text);
  }
  if (!grade && slice?.grade) grade = slice.grade;

  const x = Number(slice?.x ?? clearFx?.x ?? missFx?.x ?? fresh.find((e) => e.type === "callout")?.x);
  const y = Number(slice?.y ?? clearFx?.y ?? missFx?.y ?? fresh.find((e) => e.type === "callout")?.y);
  const color = slice?.color || clearFx?.color || vegColor(state, null);

  if (grade || clear || clearFx || callouts.length || missFx || cur.missed > (last.missed || 0)) {
    return {
      grade,
      combo,
      streak,
      prevStreak,
      clear: clear || !!clearFx,
      gained,
      points: Number(slice?.points) || 0,
      clearPoints: Number(clearFx?.points) || 0,
      x: Number.isFinite(x) ? x : 180,
      y: Number.isFinite(y) ? y : 360,
      color,
      callouts,
      missed: !grade && (!!missFx || cur.missed > (last.missed || 0)),
      dropW: slice?.w || slice?.width,
      dropH: slice?.h || slice?.height,
    };
  }
  return null;
}

function spawnJudge(fx, ev, reduced) {
  const x = ev.x;
  const y = ev.y - JUDGE_OFFSET;
  const color = ev.color || "#7cb342";

  if (ev.grade) {
    const label = gradeLabel(ev.grade);
    if (label) {
      addFloat(fx, {
        kind: "grade",
        text: label,
        x,
        y,
        color: ev.grade === "messy" ? "#6b3a1a" : "#2a1c12",
        scale: ev.grade === "perfect" ? 1.08 : 1,
      });
    }
    if (ev.points > 0) {
      addFloat(fx, {
        kind: "score",
        text: `+${formatScore(ev.points)}点`,
        x,
        y: y + 22,
        color: ev.grade === "perfect" ? "#8a3d12" : "#2a1c12",
        scale: ev.grade === "perfect" ? 1.05 : 1,
      });
    }
    if (ev.grade === "perfect") {
      fx.flashes.push({ x: ev.x, y: ev.y, life: 0.18, max: 0.18, color: "#fff8e6" });
      spawnSparks(fx, ev.x, ev.y, color, reduced ? 3 : 12, reduced);
    } else if (ev.grade === "good") {
      spawnSparks(fx, ev.x, ev.y, color, reduced ? 2 : 7, reduced);
    } else {
      spawnSparks(fx, ev.x, ev.y, color, reduced ? 1 : 4, reduced);
    }
    spawnDrop(fx, {
      x: ev.x - (ev.dropW || 16) * 0.5,
      y: ev.y,
      w: ev.dropW || 18,
      h: ev.dropH || 36,
      color,
      reduced,
    });
  }

  const texts = [];
  const seen = new Set();
  const pushText = (text) => {
    if (!text || seen.has(text)) return;
    seen.add(text);
    texts.push(text);
  };
  // Engine already emits combo / streak / 完切り callouts. Do not synthesize them here,
  // or the same text would be queued twice (seen[] only masks the bug).
  for (const t of ev.callouts || []) pushText(t);

  let rise = 26;
  for (const text of texts) {
    const big = text === "名人切り！" || ev.streak >= 12;
    const mid = text === "職人技！" || ev.streak >= 8;
    addFloat(fx, {
      kind: text.includes("コンボ") ? "combo" : "callout",
      text,
      x,
      y: y - rise,
      color: "#8a3d12",
      scale: big ? 1.2 : mid || text === "完切り！" ? 1.08 : 1,
    });
    rise += text.includes("コンボ") ? 22 : 26;
  }

  if (texts.some((t) => t === "職人技！" || t === "名人切り！")) {
    const big = texts.includes("名人切り！");
    triggerShake(fx, reduced, big ? SHAKE_MAX_PX : 4.5);
    spawnSparks(fx, ev.x, ev.y, color, reduced ? 4 : 16, reduced);
  }
  if (ev.clear) spawnSparks(fx, ev.x, ev.y, color, reduced ? 3 : 10, reduced);
}

/**
 * state の差分を見て演出を起こし、既存の粒子を進める。
 * @param {object} fx
 * @param {object} state
 * @param {number} dt
 * @param {{ reducedMotion?: boolean }} [opts]
 */
export function syncFx(fx, state, dt, opts = {}) {
  if (!fx) return;
  const reduced = !!opts.reducedMotion;
  const t = Math.min(Math.max(Number(dt) || 0, 0), 0.05);
  const prev = fx.prev;

  if (state?.status === "playing" || state?.status === "over") {
    const ev = eventFromDiff(prev, state);
    if (ev) spawnJudge(fx, ev, reduced);
  }

  if (t > 0) {
    const g = 260;
    for (const p of fx.particles) {
      p.life -= t;
      p.x += p.vx * t;
      p.y += p.vy * t;
      p.vy += g * t;
      p.vx *= 1 - Math.min(1, 2.4 * t);
    }
    fx.particles = fx.particles.filter((p) => p.life > 0);

    for (const f of fx.floats) f.life -= t;
    fx.floats = fx.floats.filter((f) => f.life > 0);

    for (const c of fx.flashes) c.life -= t;
    fx.flashes = fx.flashes.filter((c) => c.life > 0);

    for (const d of fx.drops) {
      d.life -= t;
      d.x += d.vx * t;
      d.y += d.vy * t;
      d.vy += 420 * t;
      d.rot += d.vr * t;
    }
    fx.drops = fx.drops.filter((d) => d.life > 0);

    if (fx.shake) {
      fx.shake.t += t;
      if (fx.shake.t >= fx.shake.dur) fx.shake = null;
    }
    if (fx.flash) {
      fx.flash.t += t;
      if (fx.flash.t >= fx.flash.dur) fx.flash = null;
    }
  }

  capParticles(fx);
  fx.prev = {
    score: state?.score ?? 0,
    combo: state?.combo ?? 1,
    perfectStreak: state?.perfectStreak ?? 0,
    stats: statsOf(state),
    effectKeys: (state?.effects || [])
      .filter((e) => e && Number(e.life) > 0.4)
      .map((e) => `${e.type}|${e.grade || ""}|${e.x ?? ""}|${e.y ?? ""}|${e.points ?? ""}|${e.text || ""}`),
  };
}

export function shakeOffset(fx) {
  const s = fx?.shake;
  if (!s || s.dur <= 0) return { x: 0, y: 0 };
  const u = Math.max(0, 1 - s.t / s.dur);
  const amp = Math.min(SHAKE_MAX_PX, s.amp) * u * u;
  return {
    x: Math.sin(s.t * 92) * amp,
    y: Math.cos(s.t * 80) * amp * 0.7,
  };
}

export function drawFx(ctx, view, fx, reducedMotion) {
  if (!fx) return;
  const font = `"Hiragino Sans", "Hiragino Kaku Gothic ProN", "Noto Sans JP", sans-serif`;

  for (const d of fx.drops) {
    const u = Math.max(0, Math.min(1, d.life / (d.max || 0.7)));
    ctx.save();
    ctx.translate(view.sx(d.x), view.sy(d.y));
    ctx.rotate(d.rot);
    ctx.globalAlpha = 0.85 * u;
    ctx.fillStyle = d.color || "#7cb342";
    const w = view.px(d.w);
    const h = view.px(d.h);
    const r = Math.min(w, h) * 0.35;
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(-w / 2, -h / 2, w, h, r);
    else {
      const x = -w / 2;
      const y = -h / 2;
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
    ctx.fill();
    ctx.restore();
  }

  for (const c of fx.flashes) {
    const u = Math.max(0, Math.min(1, c.life / (c.max || 0.18)));
    const x = view.sx(c.x);
    const y = view.sy(c.y);
    ctx.save();
    ctx.strokeStyle = rgba("#fff8e6", 0.95 * u);
    ctx.lineWidth = Math.max(2, view.px(3) * u);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y - view.px(36));
    ctx.lineTo(x, y + view.px(36));
    ctx.stroke();
    ctx.restore();
  }

  for (const p of fx.particles) {
    const u = Math.max(0, Math.min(1, p.life / 0.5));
    const x = view.sx(p.x);
    const y = view.sy(p.y);
    const rad = Math.max(0.8, view.px(p.r) * (0.6 + 0.4 * u));
    ctx.fillStyle = rgba(p.color || "#7cb342", 0.2 + 0.8 * u);
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgba("#fff8e6", 0.5 * u);
    ctx.beginPath();
    ctx.arc(x, y, rad * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const f of fx.floats) {
    const dur = 1.05;
    const u = Math.max(0, Math.min(1, f.life / dur));
    const age = 1 - u;
    let pop = 1;
    if (!reducedMotion) {
      if (age < 0.12) pop = 0.7 + 0.55 * (age / 0.12);
      else if (age < 0.22) pop = 1.25 - 0.25 * ((age - 0.12) / 0.1);
      else pop = 1;
    }
    const fade = u < 0.25 ? u / 0.25 : 1;
    const lift = age * (f.kind === "score" ? 36 : 22);
    const x = view.sx(f.x);
    const y = view.sy(f.y) - view.px(lift);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pop * (f.scale || 1), pop * (f.scale || 1));
    ctx.globalAlpha = fade;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const size =
      f.kind === "callout"
        ? Math.max(24, view.px(28) * (f.scale || 1))
        : f.kind === "grade"
          ? Math.max(20, view.px(24) * (f.scale || 1))
          : Math.max(16, view.px(18) * (f.scale || 1));
    ctx.font = `700 ${size}px ${font}`;
    ctx.fillStyle = f.color || "#2a1c12";
    ctx.shadowColor = "rgba(255, 248, 230, 0.9)";
    ctx.shadowBlur = 6;
    ctx.fillText(f.text, 0, 0);
    ctx.restore();
  }
}

export function drawFlash(ctx, cssW, cssH, fx) {
  const f = fx?.flash;
  if (!f || f.dur <= 0) return;
  const u = Math.max(0, 1 - f.t / f.dur);
  ctx.fillStyle = rgba(f.color || "#fff8e6", f.alpha * u * u);
  ctx.fillRect(0, 0, cssW, cssH);
}
