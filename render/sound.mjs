/**
 * Web Audio だけで鳴らす効果音。ファイルもライブラリも使わない。
 * エンジンは触らず、state の変化から鳴らす音を決める。
 */

export const MUTE_KEY = "manaita-slice:muted";

const MASTER_GAIN = 0.42;
const MIN_STROKE = 40;
const MAX_ANGLE_DEG = 35;

function readMuted(storage) {
  if (!storage) return false;
  try {
    const v = storage.getItem(MUTE_KEY);
    return v === "1" || v === "true";
  } catch {
    return false;
  }
}

function writeMuted(muted, storage) {
  if (!storage) return;
  try {
    storage.setItem(MUTE_KEY, muted ? "1" : "0");
  } catch {
    /* ignore quota / private mode */
  }
}

export function loadMuted(storage = globalThis.localStorage) {
  return readMuted(storage);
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

function gradeOf(value) {
  if (value === "perfect" || value === "good" || value === "messy") return value;
  return null;
}

function freshEffects(prev, state) {
  const now = (state?.effects || []).filter((e) => e && Number(e.life) > 0.4);
  const before = prev?.effectKeys || [];
  const used = new Set(before);
  const out = [];
  for (const e of now) {
    const key = `${e.type}|${e.grade || ""}|${e.x ?? ""}|${e.y ?? ""}|${e.points ?? ""}|${e.text || ""}`;
    if (used.has(key)) continue;
    out.push(e);
  }
  return out;
}

function isCutAttempt(stroke) {
  if (!stroke) return false;
  const dx = Number(stroke.x) - Number(stroke.x0);
  const dy = Number(stroke.y) - Number(stroke.y0);
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return false;
  const dist = Math.hypot(dx, dy);
  if (dist < MIN_STROKE) return false;
  const fromVert = (Math.atan2(Math.abs(dx), Math.abs(dy)) * 180) / Math.PI;
  return fromVert <= MAX_ANGLE_DEG;
}

/**
 * 直前の snapshot と新しい state から、鳴らすべき音を決める。純関数。
 * @returns {{ type: "perfect"|"good"|"messy"|"miss", combo: number, clear: boolean } | null}
 */
export function soundEvent(prev, state) {
  if (!prev || !state) return null;
  if (state.status !== "playing" && state.status !== "over") return null;

  const cur = statsOf(state);
  const last = prev.stats || { perfect: 0, good: 0, messy: 0, missed: 0, clears: 0 };
  const combo = Math.max(1, Math.floor(Number(state.combo) || 1));
  const clear = cur.clears > (last.clears || 0);
  const effects = freshEffects(prev, state);
  const slice = effects.find((e) => e.type === "slice" || e.type === "pop");
  const missFx = effects.find((e) => e.type === "miss");
  const clearFx = effects.find((e) => e.type === "clear");
  const gotClear = clear || !!clearFx;

  let grade = gradeOf(slice?.grade);
  if (!grade) {
    if (cur.perfect > (last.perfect || 0)) grade = "perfect";
    else if (cur.good > (last.good || 0)) grade = "good";
    else if (cur.messy > (last.messy || 0)) grade = "messy";
  }

  if (grade) {
    return { type: grade, combo, clear: gotClear };
  }
  if (gotClear) {
    return { type: "perfect", combo, clear: true };
  }

  if (missFx || cur.missed > (last.missed || 0)) {
    return { type: "miss", combo, clear: false };
  }

  const wasStroke = !!prev.strokeActive;
  const nowStroke = !!state.stroke?.active;
  const cutDone = !!(state.stroke?.cutDone || prev.strokeCutDone);
  if (wasStroke && !nowStroke && !cutDone && isCutAttempt(prev.stroke)) {
    return { type: "miss", combo, clear: false };
  }
  return null;
}

function snapshot(state) {
  const effects = state?.effects || [];
  return {
    score: state?.score ?? 0,
    combo: state?.combo ?? 1,
    stats: statsOf(state),
    held: !!state?.pointer?.held,
    strokeActive: !!state?.stroke?.active,
    strokeCutDone: !!state?.stroke?.cutDone,
    stroke: state?.stroke
      ? {
          x0: state.stroke.x0,
          y0: state.stroke.y0,
          x: state.stroke.x,
          y: state.stroke.y,
        }
      : null,
    effectKeys: effects
      .filter((e) => e && Number(e.life) > 0.4)
      .map((e) => `${e.type}|${e.grade || ""}|${e.x ?? ""}|${e.y ?? ""}|${e.points ?? ""}|${e.text || ""}`),
  };
}

export function createSfx() {
  return {
    prev: null,
    muted: loadMuted(),
    ctx: null,
    master: null,
    compressor: null,
    noiseBuf: null,
  };
}

export function resetSfx(sfx) {
  if (!sfx) return;
  sfx.prev = null;
}

function applyMuteGain(sfx, now) {
  if (!sfx?.master || !sfx.ctx) return;
  const g = sfx.master.gain;
  const t = now ?? sfx.ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(sfx.muted ? 0 : MASTER_GAIN, t + 0.03);
}

export function setMuted(sfx, muted, storage = globalThis.localStorage) {
  if (!sfx) return;
  sfx.muted = !!muted;
  writeMuted(sfx.muted, storage);
  applyMuteGain(sfx);
}

export function isMuted(sfx) {
  return !!sfx?.muted;
}

/** 最初の操作で AudioContext を作り、iOS 向けに resume する。 */
export function unlockSfx(sfx) {
  if (!sfx) return;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return;
  try {
    if (!sfx.ctx) {
      const ctx = new AC();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 10;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.14;
      const master = ctx.createGain();
      master.gain.value = sfx.muted ? 0 : MASTER_GAIN;
      master.connect(compressor);
      compressor.connect(ctx.destination);
      sfx.ctx = ctx;
      sfx.master = master;
      sfx.compressor = compressor;
    }
    if (sfx.ctx.state === "suspended") {
      const p = sfx.ctx.resume();
      if (p && typeof p.catch === "function") p.catch(() => {});
    }
  } catch {
    /* AudioContext unavailable */
  }
}

function noiseBuffer(sfx) {
  if (sfx.noiseBuf) return sfx.noiseBuf;
  const ctx = sfx.ctx;
  const len = Math.floor(ctx.sampleRate * 0.3);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  sfx.noiseBuf = buf;
  return buf;
}

function playTone(ctx, dest, { freq, type = "sine", t0, dur, peak, attack = 0.012, endFreq }) {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (endFreq && endFreq !== freq) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(1, endFreq), t0 + dur);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g);
  g.connect(dest);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
  osc.onended = () => {
    try {
      osc.disconnect();
      g.disconnect();
    } catch {
      /* already gone */
    }
  };
}

function playNoise(sfx, dest, { t0, dur, peak, attack = 0.008, freq = 2400, type = "highpass", q = 0.7, endFreq }) {
  const ctx = sfx.ctx;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(sfx);
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.setValueAtTime(freq, t0);
  if (endFreq) filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + dur);
  filter.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter);
  filter.connect(g);
  g.connect(dest);
  src.start(t0);
  src.stop(t0 + dur + 0.02);
  src.onended = () => {
    try {
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    } catch {
      /* already gone */
    }
  };
}

function playCut(sfx, ev) {
  const ctx = sfx.ctx;
  const dest = sfx.master;
  const t0 = ctx.currentTime + 0.004;
  const combo = Math.max(1, ev.combo || 1);
  const rise = Math.min(7, combo - 1);

  if (ev.type === "messy") {
    playTone(ctx, dest, {
      freq: 168,
      endFreq: 96,
      type: "triangle",
      t0,
      dur: 0.14,
      peak: 0.12,
      attack: 0.008,
    });
    playNoise(sfx, dest, {
      t0,
      dur: 0.12,
      peak: 0.07,
      freq: 420,
      type: "lowpass",
      q: 0.8,
      endFreq: 180,
    });
    return;
  }

  const good = ev.type === "good";
  const base = good ? 620 : 880;
  const freq = base * Math.pow(2, rise * 0.08);
  const peak = good ? 0.09 : 0.13;
  playTone(ctx, dest, {
    freq,
    endFreq: freq * 1.12,
    type: "sine",
    t0,
    dur: good ? 0.09 : 0.08,
    peak,
    attack: 0.006,
  });
  playNoise(sfx, dest, {
    t0,
    dur: good ? 0.09 : 0.08,
    peak: good ? 0.06 : 0.1,
    freq: good ? 1800 : 2600,
    type: "highpass",
    q: 0.7,
  });
}

function playClear(sfx, ev) {
  const ctx = sfx.ctx;
  const dest = sfx.master;
  const t0 = ctx.currentTime + 0.03;
  const combo = Math.max(1, ev.combo || 1);
  const root = 659.25 * Math.pow(2, Math.min(5, combo - 1) * 0.06);
  const notes = [root, root * 1.25, root * 1.5];
  notes.forEach((freq, i) => {
    playTone(ctx, dest, {
      freq,
      type: "sine",
      t0: t0 + i * 0.055,
      dur: 0.16,
      peak: 0.1 - i * 0.015,
      attack: 0.01,
    });
  });
}

function playMiss(sfx) {
  const ctx = sfx.ctx;
  const dest = sfx.master;
  const t0 = ctx.currentTime + 0.005;
  playNoise(sfx, dest, {
    t0,
    dur: 0.18,
    peak: 0.1,
    freq: 640,
    type: "bandpass",
    q: 0.85,
    endFreq: 240,
  });
  playTone(ctx, dest, {
    freq: 196,
    endFreq: 92,
    type: "sine",
    t0,
    dur: 0.18,
    peak: 0.07,
    attack: 0.01,
  });
}

/**
 * state の差分を見て効果音を鳴らす。
 * @param {object} sfx
 * @param {object} state
 */
export function syncSound(sfx, state) {
  if (!sfx) return null;
  const ev = soundEvent(sfx.prev, state);
  sfx.prev = snapshot(state);
  if (!ev || sfx.muted || !sfx.ctx) return ev;
  try {
    if (ev.type === "miss") playMiss(sfx);
    else {
      playCut(sfx, ev);
      if (ev.clear) playClear(sfx, ev);
    }
  } catch {
    /* audio graph failed; ignore */
  }
  return ev;
}
