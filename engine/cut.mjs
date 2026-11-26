/** Segment hits, grades, left-of-cut misses, and 完切り. No DOM. */

import {
  GOOD_ERR,
  MAX_ANGLE_FROM_VERTICAL,
  MIN_STROKE_LEN,
  PERFECT_ERR,
  gradeForAbsError,
} from "./constants.mjs";

export { gradeForAbsError };

export function strokeLength(x0, y0, x1, y1) {
  return Math.hypot((x1 - x0) || 0, (y1 - y0) || 0);
}

/** Smallest angle between the stroke and the vertical axis, in degrees. */
export function strokeAngleFromVertical(x0, y0, x1, y1) {
  const dx = (x1 - x0) || 0;
  const dy = (y1 - y0) || 0;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) return 90;
  const cos = Math.abs(dy) / len;
  return (Math.acos(Math.min(1, Math.max(0, cos))) * 180) / Math.PI;
}

export function isValidStroke(x0, y0, x1, y1) {
  if (strokeLength(x0, y0, x1, y1) + 1e-9 < MIN_STROKE_LEN) return false;
  return strokeAngleFromVertical(x0, y0, x1, y1) <= MAX_ANGLE_FROM_VERTICAL + 1e-9;
}

export function markWorldX(veg, mark) {
  return (Number(veg?.x) || 0) + (Number(mark?.offset) || 0);
}

function pointInVeg(px, py, veg) {
  const left = veg.x;
  const right = veg.x + veg.length;
  const top = veg.y - veg.height / 2;
  const bot = veg.y + veg.height / 2;
  return px >= left && px <= right && py >= top && py <= bot;
}

/**
 * Smallest t in [0, 1] where the segment hits the vegetable's AABB, or null.
 */
export function segmentHitT(ax, ay, bx, by, veg) {
  if (pointInVeg(ax, ay, veg)) return 0;
  const left = veg.x;
  const right = veg.x + veg.length;
  const top = veg.y - veg.height / 2;
  const bot = veg.y + veg.height / 2;
  const dx = bx - ax;
  const dy = by - ay;
  let best = null;
  const consider = (t, x, y) => {
    if (t < 0 || t > 1) return;
    if (x < left - 1e-9 || x > right + 1e-9 || y < top - 1e-9 || y > bot + 1e-9) return;
    if (best == null || t < best) best = t;
  };
  if (Math.abs(dx) > 1e-12) {
    consider((left - ax) / dx, left, ay + ((left - ax) / dx) * dy);
    consider((right - ax) / dx, right, ay + ((right - ax) / dx) * dy);
  }
  if (Math.abs(dy) > 1e-12) {
    consider((top - ay) / dy, ax + ((top - ay) / dy) * dx, top);
    consider((bot - ay) / dy, ax + ((bot - ay) / dy) * dx, bot);
  }
  return best;
}

function isCuttable(veg) {
  return veg && veg.phase !== "exit";
}

/**
 * First vegetable the segment hits, walking from (ax, ay) toward (bx, by).
 * @returns {{ veg: object, t: number } | null}
 */
export function firstVegHit(veggies, ax, ay, bx, by) {
  let best = null;
  for (const veg of veggies || []) {
    if (!isCuttable(veg)) continue;
    const t = segmentHitT(ax, ay, bx, by, veg);
    if (t == null) continue;
    if (
      !best ||
      t < best.t - 1e-12 ||
      (Math.abs(t - best.t) <= 1e-12 && veg.id < best.veg.id)
    ) {
      best = { veg, t };
    }
  }
  return best;
}

/** World x where the stroke's line meets the vegetable's centerline y. */
export function cutXAtCenterline(ax, ay, bx, by, veg) {
  const dy = by - ay;
  if (Math.abs(dy) < 1e-12) return (ax + bx) / 2;
  const t = (veg.y - ay) / dy;
  return ax + t * (bx - ax);
}

export function nearestOpenMark(veg, worldX) {
  let best = null;
  let bestD = Infinity;
  for (const mark of veg.marks || []) {
    if (mark.status !== "open") continue;
    const d = Math.abs(markWorldX(veg, mark) - worldX);
    if (
      d < bestD - 1e-12 ||
      (Math.abs(d - bestD) <= 1e-12 && (!best || mark.offset < best.offset))
    ) {
      best = mark;
      bestD = d;
    }
  }
  return best ? { mark: best, error: bestD } : null;
}

/**
 * Grade the nearest open mark, miss any other open marks to the left of cutX,
 * and shrink the remaining body so x is the new left edge.
 * Mutates veg. Returns null if there is no open mark.
 *
 * After a shrink, mark.offset is still relative to the current veg.x.
 */
export function applyCutToVeg(veg, cutX) {
  const found = nearestOpenMark(veg, cutX);
  if (!found) return null;
  const { mark, error } = found;
  const grade = gradeForAbsError(error);
  mark.status = "cut";
  mark.grade = grade;

  const missed = [];
  for (const m of veg.marks) {
    if (m.status !== "open") continue;
    if (markWorldX(veg, m) < cutX) {
      m.status = "missed";
      m.grade = null;
      missed.push(m);
    }
  }

  const oldX = veg.x;
  const clampX = Math.min(Math.max(cutX, veg.x), veg.x + veg.length);
  const dropW = clampX - oldX;
  if (dropW > 1e-9) {
    veg.x = clampX;
    veg.length = Math.max(0, veg.length - dropW);
    for (const m of veg.marks) m.offset -= dropW;
  }

  return { grade, mark, missed, error, cutX, dropW };
}

export function vegIsClear(veg) {
  const marks = veg?.marks || [];
  if (!marks.length) return false;
  return marks.every(
    (m) => m.status === "cut" && (m.grade === "perfect" || m.grade === "good"),
  );
}

export function missOpenMarks(veg) {
  const missed = [];
  for (const m of veg.marks || []) {
    if (m.status !== "open") continue;
    m.status = "missed";
    m.grade = null;
    missed.push(m);
  }
  return missed;
}

export function allMarksSettled(veg) {
  return (veg?.marks || []).every((m) => m.status !== "open");
}

export { PERFECT_ERR, GOOD_ERR };
