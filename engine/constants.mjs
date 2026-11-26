/** Dimensions, bands, vegetable table, scoring, and storage keys. Y is down. */

export const VIEW_W = 360;
export const VIEW_H = 640;

export const FIELD_PAD_X = 20;
export const FIELD_PAD_TOP = 56;
export const FIELD_PAD_BOTTOM = 24;
export const FIELD_LEFT = FIELD_PAD_X;
export const FIELD_RIGHT = VIEW_W - FIELD_PAD_X;
export const FIELD_TOP = FIELD_PAD_TOP;
export const FIELD_BOTTOM = VIEW_H - FIELD_PAD_BOTTOM;
export const FIELD_W = FIELD_RIGHT - FIELD_LEFT;
export const FIELD_H = FIELD_BOTTOM - FIELD_TOP;

/** Spawn with the vegetable's left edge at the field's right (body starts just outside). */
export const SPAWN_X = FIELD_RIGHT;

export const LANE_Y_SINGLE = 360;
export const LANE_Y_DUAL = [280, 440];
/** lane 0 = single-band center; lane 1 = dual top; lane 2 = dual bottom. */
export const LANE_Y = { 0: 360, 1: 280, 2: 440 };

export const VEG_LIVE_MAX = 4;

export const RUN_TIME = 60;
export const FIXED_DT = 1 / 60;
export const MAX_DT = 0.05;

export const MIN_STROKE_LEN = 40;
/** Max angle from vertical, in degrees. Wider is ignored as a sideways move. */
export const MAX_ANGLE_FROM_VERTICAL = 35;

export const PERFECT_ERR = 2.5;
export const GOOD_ERR = 14;
export const SCORE_PERFECT = 100;
export const SCORE_GOOD = 50;
export const SCORE_MESSY = 10;
export const CLEAR_BONUS = 80;
export const COMBO_MAX = 8;

export const TIP_MIN_ABS = 12;
export const TIP_MIN_FRAC = 0.4;

/** Display: 2 wu = 1 mm. */
export const WU_PER_MM = 2;

export const MARK_OVERHANG = 16;
export const JUDGE_BALLOON_OFFSET = 70;

export const ENTER_TIME = 0.2;
export const EXIT_TIME = 0.25;
export const EFFECT_LIFE = 0.45;

export const STORAGE_BEST = "manaita-slice:bestScore";
export const STORAGE_DAILY_PREFIX = "manaita-slice:daily:";
export const STORAGE_MUTED = "manaita-slice:muted";
export const SEED_PREFIX = "manaita-slice:";

export const PALETTE = {
  wall: ["#f0e6d2", "#e7d8c1"],
  board: ["#c99562", "#a7743f", "#d4a574"],
  ink: "#2a1c12",
  cream: "#fff8e6",
};

export const CALLOUTS = [
  { streak: 5, text: "きれい！" },
  { streak: 8, text: "職人技！" },
  { streak: 12, text: "名人切り！" },
];

/**
 * Difficulty bands by elapsed run time t (seconds).
 * types accumulate; goboSpeed is used only in the last band.
 */
export const BANDS = [
  { upTo: 12, lanes: 1, speed: 36, gap: 80, types: ["kyuuri", "ninjin"] },
  {
    upTo: 28,
    lanes: 1,
    speed: 60,
    gap: 48,
    types: ["kyuuri", "ninjin", "negi", "daikon"],
  },
  {
    upTo: 44,
    lanes: 2,
    speed: 80,
    gap: 36,
    types: ["kyuuri", "ninjin", "negi", "daikon", "nasu"],
  },
  {
    upTo: Infinity,
    lanes: 2,
    speed: 100,
    gap: 24,
    types: ["kyuuri", "ninjin", "negi", "daikon", "nasu", "gobo"],
    goboSpeed: 106,
  },
];

export const VEGETABLES = {
  kyuuri: { id: "kyuuri", name: "きゅうり", length: 192, height: 52, targetW: 24, color: "#7cb342" },
  ninjin: { id: "ninjin", name: "にんじん", length: 176, height: 44, targetW: 20, color: "#ef6c00" },
  negi: {
    id: "negi",
    name: "ねぎ",
    length: 220,
    height: 32,
    targetW: 24,
    color: "#f5f0e6",
    leaf: "#7cb342",
  },
  daikon: { id: "daikon", name: "だいこん", length: 200, height: 64, targetW: 32, color: "#f4efe6" },
  nasu: { id: "nasu", name: "なす", length: 152, height: 56, targetW: 20, color: "#6a1b9a" },
  gobo: { id: "gobo", name: "ごぼう", length: 144, height: 28, targetW: 16, color: "#8d6e4c" },
};

export function bandAtT(t) {
  const x = Number(t) || 0;
  for (const b of BANDS) if (x < b.upTo) return b;
  return BANDS[BANDS.length - 1];
}

/** Minimum unscored stub at the right end of a vegetable. */
export function minTip(targetW) {
  const w = Number(targetW) || 0;
  return Math.max(TIP_MIN_ABS, w * TIP_MIN_FRAC);
}

/** Lane center y. Unknown ids fall back to the single-lane center. */
export function laneY(lane) {
  const y = LANE_Y[lane];
  return y == null ? LANE_Y_SINGLE : y;
}

export function gradeForAbsError(absErr) {
  const e = Math.abs(Number(absErr) || 0);
  if (e <= PERFECT_ERR) return "perfect";
  if (e <= GOOD_ERR) return "good";
  return "messy";
}

export function pointsForGrade(grade) {
  if (grade === "perfect") return SCORE_PERFECT;
  if (grade === "good") return SCORE_GOOD;
  if (grade === "messy") return SCORE_MESSY;
  return 0;
}

export function seedString(dateJst) {
  return SEED_PREFIX + dateJst;
}

export function dailyKey(dateJst) {
  return STORAGE_DAILY_PREFIX + dateJst;
}

/** Mark offsets from the current left edge, while offset <= length − min tip. */
export function markOffsets(length, targetW) {
  const w = Number(targetW) || 0;
  const len = Number(length) || 0;
  if (w <= 0 || len <= 0) return [];
  const limit = len - minTip(w);
  const out = [];
  for (let o = w; o <= limit + 1e-9; o += w) out.push(o);
  return out;
}
