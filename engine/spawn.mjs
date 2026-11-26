/** nextVeg: fixed-draw spawn stream. Type / lane / speed interpret t. */

import { BANDS, FIELD_RIGHT, VEGETABLES, bandAtT, laneY, markOffsets } from "./constants.mjs";
import { rngStep } from "./rng.mjs";

function pickIndexed(roll, list) {
  if (!list.length) return list[0];
  const i = Math.min(list.length - 1, Math.floor(roll * list.length));
  return list[i];
}

function laneIdsForBand(band) {
  if (!band || band.lanes <= 1) return [0];
  return [1, 2];
}

function speedFor(type, band) {
  if (type === "gobo" && Number.isFinite(band.goboSpeed)) return band.goboSpeed;
  return band.speed;
}

/**
 * Build a vegetable record (not yet given a board id).
 * marks[].offset is measured from the current left edge x.
 */
export function makeVeg({ type, lane, x, speed }) {
  const spec = VEGETABLES[type] || VEGETABLES.kyuuri;
  const marks = markOffsets(spec.length, spec.targetW).map((offset) => ({
    offset,
    status: "open",
    grade: null,
  }));
  return {
    id: -1,
    type: spec.id,
    lane,
    x,
    y: laneY(lane),
    vx: -speed,
    length: spec.length,
    height: spec.height,
    targetW: spec.targetW,
    color: spec.color,
    marks,
    phase: "enter",
    life: 0,
  };
}

/**
 * Next vegetable in the deterministic stream.
 * Always consumes two RNG draws (type, lane) so the stream stays aligned.
 * Type pool, lane count, and speed follow the band at t.
 * The `lanes` argument is the available lane ids; the rolled lane is chosen
 * from the band's full set (not occupancy). Tick holds the result until that
 * lane has gap.
 *
 * @param {number} rngState uint32
 * @param {number} t elapsed run seconds
 * @param {number[]} [lanes] unused for the roll; accepted to match the design signature
 * @returns {{ veg: object, rngState: number }}
 */
export function nextVeg(rngState, t, lanes = []) {
  void lanes;
  const band = bandAtT(t);
  let a = rngState >>> 0;

  const typeRoll = rngStep(a);
  a = typeRoll.a;
  const laneRoll = rngStep(a);
  a = laneRoll.a;

  const types = band.types && band.types.length ? band.types : BANDS[0].types;
  const type = pickIndexed(typeRoll.value, types);
  const lane = pickIndexed(laneRoll.value, laneIdsForBand(band));
  const speed = speedFor(type, band);
  const veg = makeVeg({ type, lane, x: FIELD_RIGHT, speed });
  return { veg, rngState: a >>> 0 };
}
