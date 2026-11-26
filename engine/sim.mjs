/** tick(state, input, dt) → state. Move, spawn, cut, score, time. No DOM. */

import {
  CALLOUTS,
  CLEAR_BONUS,
  COMBO_MAX,
  EFFECT_LIFE,
  ENTER_TIME,
  EXIT_TIME,
  FIELD_LEFT,
  FIELD_RIGHT,
  FIXED_DT,
  MAX_DT,
  RUN_TIME,
  VEG_LIVE_MAX,
  bandAtT,
  pointsForGrade,
} from "./constants.mjs";
import { hashSeed } from "./rng.mjs";
import { nextVeg } from "./spawn.mjs";
import {
  allMarksSettled,
  applyCutToVeg,
  cutXAtCenterline,
  firstVegHit,
  isValidStroke,
  missOpenMarks,
  vegIsClear,
} from "./cut.mjs";

function cloneState(s) {
  return {
    ...s,
    pointer: { ...s.pointer },
    stroke: { ...s.stroke },
    veggies: s.veggies.map((v) => ({
      ...v,
      marks: v.marks.map((m) => ({ ...m })),
    })),
    effects: s.effects.map((e) => ({ ...e })),
    stats: { ...s.stats },
    pendingVeg: s.pendingVeg
      ? { ...s.pendingVeg, marks: s.pendingVeg.marks.map((m) => ({ ...m })) }
      : null,
  };
}

function liveVeggies(veggies) {
  const out = [];
  for (const v of veggies) if (v.phase !== "exit") out.push(v);
  return out;
}

function emptyStroke() {
  return { active: false, x0: 0, y0: 0, x: 0, y: 0, cutDone: false };
}

function addEffect(state, effect) {
  state.effects.push({ color: null, grade: null, points: 0, text: null, life: 1, ...effect });
}

function updateBests(state) {
  if (state.score <= 0) return;
  if (state.score > state.bestScore) state.bestScore = state.score;
  if (state.score > state.todayBestScore) state.todayBestScore = state.score;
}

function resetCombo(state) {
  state.combo = 1;
  state.perfectStreak = 0;
}

function bumpCombo(state) {
  state.combo = Math.min(COMBO_MAX, state.combo + 1);
}

function calloutForStreak(streak) {
  for (let i = CALLOUTS.length - 1; i >= 0; i--) {
    if (streak === CALLOUTS[i].streak) return CALLOUTS[i].text;
  }
  return null;
}

function scoreCut(state, veg, result) {
  const usedCombo = state.combo;
  const base = pointsForGrade(result.grade);
  const gained = base * usedCombo;
  state.score += gained;
  state.stats[result.grade] += 1;
  state.hint = false;

  const missedN = result.missed.length;
  if (missedN > 0) state.stats.missed += missedN;

  const success = (result.grade === "perfect" || result.grade === "good") && missedN === 0;
  if (result.grade === "perfect" && missedN === 0) state.perfectStreak += 1;
  else state.perfectStreak = 0;

  if (success) bumpCombo(state);
  else resetCombo(state);

  addEffect(state, {
    type: "slice",
    x: result.cutX,
    y: veg.y,
    color: veg.color,
    grade: result.grade,
    points: gained,
    w: result.dropW,
    h: veg.height,
  });

  if (missedN > 0) {
    for (const m of result.missed) {
      addEffect(state, {
        type: "miss",
        x: veg.x + m.offset,
        y: veg.y,
        color: veg.color,
      });
    }
  }

  if (success && state.combo >= 2) {
    addEffect(state, {
      type: "callout",
      x: result.cutX,
      y: veg.y,
      color: veg.color,
      text: `×${state.combo} コンボ`,
    });
  }

  const shout = calloutForStreak(state.perfectStreak);
  if (shout) {
    addEffect(state, {
      type: "callout",
      x: result.cutX,
      y: veg.y,
      color: veg.color,
      text: shout,
    });
  }

  if (vegIsClear(veg)) {
    const bonus = CLEAR_BONUS * state.combo;
    state.score += bonus;
    state.stats.clears += 1;
    addEffect(state, {
      type: "clear",
      x: result.cutX,
      y: veg.y,
      color: veg.color,
      points: bonus,
      text: "完切り！",
    });
  }

  updateBests(state);
}

function tryCut(state, ax, ay, bx, by) {
  const hit = firstVegHit(state.veggies, ax, ay, bx, by);
  if (!hit) return false;
  const veg = hit.veg;
  if (allMarksSettled(veg)) return true;
  const cutX = cutXAtCenterline(ax, ay, bx, by, veg);
  const result = applyCutToVeg(veg, cutX);
  if (!result) return true;
  scoreCut(state, veg, result);
  return true;
}

function applyPointer(state, input) {
  const held = !!input?.held;
  const x = Number(input?.x) || 0;
  const y = Number(input?.y) || 0;
  const wasHeld = !!state.pointer.held;
  const stroke = state.stroke;

  if (held && !wasHeld) {
    state.stroke = { active: true, x0: x, y0: y, x, y, cutDone: false };
  } else if (held && wasHeld) {
    if (!stroke.active) {
      state.stroke = { active: true, x0: x, y0: y, x, y, cutDone: false };
    } else {
      stroke.x = x;
      stroke.y = y;
      if (!stroke.cutDone && isValidStroke(stroke.x0, stroke.y0, stroke.x, stroke.y)) {
        if (tryCut(state, stroke.x0, stroke.y0, stroke.x, stroke.y)) stroke.cutDone = true;
      }
    }
  } else if (!held && wasHeld) {
    if (stroke.active) {
      stroke.x = x;
      stroke.y = y;
      if (!stroke.cutDone && isValidStroke(stroke.x0, stroke.y0, stroke.x, stroke.y)) {
        if (!tryCut(state, stroke.x0, stroke.y0, stroke.x, stroke.y)) {
          addEffect(state, { type: "miss", x, y });
        } else {
          stroke.cutDone = true;
        }
      }
    }
    state.stroke = emptyStroke();
  }

  state.pointer = { x, y, held };
}

function laneHasGap(state, lane, gap) {
  let rightEnd = -Infinity;
  for (const v of state.veggies) {
    if (v.phase === "exit") continue;
    if (v.lane !== lane) continue;
    const end = v.x + v.length;
    if (end > rightEnd) rightEnd = end;
  }
  if (rightEnd === -Infinity) return true;
  return rightEnd <= FIELD_RIGHT - gap + 1e-9;
}

function placePending(state) {
  const pending = state.pendingVeg;
  if (!pending) return false;
  if (liveVeggies(state.veggies).length >= VEG_LIVE_MAX) return false;
  const gap = bandAtT(state.t).gap;
  if (!laneHasGap(state, pending.lane, gap)) return false;
  pending.id = state.spawnSeq;
  state.spawnSeq += 1;
  state.veggies.push(pending);
  state.pendingVeg = null;
  return true;
}

function fillLanes(state) {
  while (state.status === "playing" && liveVeggies(state.veggies).length < VEG_LIVE_MAX) {
    if (!state.pendingVeg) {
      const { veg, rngState } = nextVeg(state.rngState, state.t, []);
      state.rngState = rngState;
      state.pendingVeg = veg;
    }
    if (!placePending(state)) break;
  }
}

function beginExit(state, veg) {
  if (veg.phase === "exit") return;
  const missed = missOpenMarks(veg);
  if (missed.length > 0) {
    state.stats.missed += missed.length;
    resetCombo(state);
    const last = missed[missed.length - 1];
    addEffect(state, {
      type: "miss",
      x: veg.x + last.offset,
      y: veg.y,
      color: veg.color,
    });
  }
  veg.phase = "exit";
  veg.life = 1;
}

function stepPhysics(state, dt) {
  for (const v of state.veggies) {
    if (v.phase === "exit") continue;
    v.x += v.vx * dt;
  }
  for (const v of state.veggies) {
    if (v.phase !== "exit" && v.x + v.length < FIELD_LEFT) beginExit(state, v);
  }
  for (const v of state.veggies) {
    if (v.phase === "enter") {
      v.life = Math.min(1, v.life + dt / ENTER_TIME);
      if (v.life >= 1) {
        v.phase = "live";
        v.life = 1;
      }
    } else if (v.phase === "exit") {
      v.life = Math.max(0, v.life - dt / EXIT_TIME);
    }
  }
  state.veggies = state.veggies.filter((v) => v.phase !== "exit" || v.life > 0);
  for (const e of state.effects) {
    e.life = Math.max(0, e.life - dt / EFFECT_LIFE);
  }
  state.effects = state.effects.filter((e) => e.life > 0);

  state.t += dt;
  state.timeLeft = Math.max(0, RUN_TIME - state.t);
  if (state.timeLeft < 1e-9) state.timeLeft = 0;
}

/** True when elapsed time has reached 60s, allowing for IEEE rounding. */
function timeIsUp(t) {
  return t + 1e-9 >= RUN_TIME;
}

function endRun(state) {
  if (state.t < RUN_TIME) state.t = RUN_TIME;
  state.timeLeft = 0;
  state.status = "over";
  state.stroke = emptyStroke();
  updateBests(state);
}

/**
 * Near-pure: same state+input+dt → same result. Does not mutate state or input.
 * Clamps dt to 50ms and steps physics at 1/60 + remainder.
 */
export function tick(state, input, dt) {
  if (state.status !== "playing") return cloneState(state);
  const s = cloneState(state);
  // Hit against the last rendered positions first, then move, so a finger
  // aims at what it just saw.
  applyPointer(s, input);
  let left = Math.min(Math.max(Number(dt) || 0, 0), MAX_DT);
  while (left > 0 && s.status === "playing") {
    const stepDt = Math.min(FIXED_DT, left);
    stepPhysics(s, stepDt);
    left -= stepDt;
    if (timeIsUp(s.t)) {
      endRun(s);
      break;
    }
  }
  if (s.status === "playing") {
    if (timeIsUp(s.t)) endRun(s);
    else fillLanes(s);
  }
  updateBests(s);
  return s;
}

/** End a run early (「やめる」). Best scores update only when score > 0. */
export function quitRun(state) {
  const s = cloneState(state);
  if (s.status === "playing") endRun(s);
  return s;
}

/** Fresh playing state for a run. bestScore / todayBestScore are in-memory; persist elsewhere. */
export function createInitialState({ seed, dateJst, bestScore = 0, todayBestScore = 0 } = {}) {
  return {
    status: "playing",
    seed,
    dateJst: dateJst ?? null,
    t: 0,
    timeLeft: RUN_TIME,
    score: 0,
    combo: 1,
    perfectStreak: 0,
    rngState: hashSeed(seed),
    spawnSeq: 0,
    pointer: { x: 0, y: 0, held: false },
    stroke: emptyStroke(),
    veggies: [],
    effects: [],
    pendingVeg: null,
    bestScore: bestScore || 0,
    todayBestScore: todayBestScore || 0,
    hint: true,
    stats: { perfect: 0, good: 0, messy: 0, missed: 0, clears: 0 },
  };
}
