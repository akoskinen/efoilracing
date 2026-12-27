////////////////////////////////////////////////////////////
// replayCast.js — several laps replayed together, as if ridden at the same time.
//
// Every lap starts at the line at the same moment. One of them has the camera.
// A lap ends at the line, so past it the board glides on and settles on the
// water, and is gone a moment later. The drawing is in engine.js.
////////////////////////////////////////////////////////////

/** The most laps at once. */
export const CAST_MAX = 20;
// How quickly a board loses its speed past the line, and when it fades out.
const GLIDE_TAU_S = 2;
const FADE_FROM_S = 3;
export const GONE_S = 4.5;
/** The countdown before a race replay: the boards run in to the line while it counts. */
export const COUNT_S = 3;

const clamp01 = v => Math.max(0, Math.min(1, v));

const endOf = ghost => ghost.frames[ghost.frames.length - 1].time;

/**
 * The laps as a cast, the fastest first. Names used twice get their lap time.
 * The camera starts on the second: it sees the fastest ahead and is in a race.
 */
export function makeCast(ghosts, nameOf, timeText) {
  const laps = ghosts.filter(g => g?.frames?.length > 1)
    .sort((a, b) => a.time - b.time).slice(0, CAST_MAX);
  if (!laps.length) return null;
  const names = laps.map(nameOf);
  const mates = laps.map((ghost, i) => ({
    ghost,
    endS: endOf(ghost),
    name: names[i],
    tag: names.filter(n => n === names[i]).length > 1 ? `${names[i]} ${timeText(ghost.time)}` : names[i]
  }));
  return { mates, on: mates[Math.min(1, mates.length - 1)], endS: Math.max(...mates.map(m => m.endS)) };
}

/**
 * A board `afterS` seconds past the line it crossed at `kmh`: how far ahead it
 * has glided, its speed, how much of its lean is left, and how solid it still is.
 */
export function pastFinish(afterS, kmh) {
  const t = Math.max(0, afterS);
  const left = Math.exp(-t / GLIDE_TAU_S);
  return {
    aheadM: kmh / 3.6 * GLIDE_TAU_S * (1 - left),
    kmh: kmh * left,
    lean: 1 - clamp01(t / 0.8),
    alpha: 1 - clamp01((t - FADE_FROM_S) / (GONE_S - FADE_FROM_S))
  };
}

/** What the countdown shows at `t`, where the race starts at 0: '3', '2', '1', then ''. */
export function countText(t) {
  return t < 0 ? String(Math.min(COUNT_S, Math.ceil(-t))) : '';
}

/** How far short of the line a board is at `t` < 0, crossing it at `kmh` at 0. */
export function runInM(t, kmh) {
  return Math.max(0, -t) * Math.max(0, kmh) / 3.6;
}

/** Who has the camera at `t`: the same board until it is gone, then the next one still riding. */
export function castWatched(cast, t) {
  if (t < cast.on.endS + GONE_S) return cast.on;
  return cast.mates.find(m => m.endS > t) || cast.on;
}

/** The mate `dir` places down the list, round and round. */
export function mateAfter(cast, dir) {
  const n = cast.mates.length;
  return cast.mates[(((cast.mates.indexOf(cast.on) + dir) % n) + n) % n];
}

/** Lift name tags [{ x, y, w }] off each other, the nearest (last) kept lowest. */
export function stackTags(tags, h) {
  const set = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const tag = tags[i];
    for (let again = true; again;) {
      again = false;
      for (const o of set) {
        if (tag.x < o.x + o.w && o.x < tag.x + tag.w && tag.y < o.y + h && o.y < tag.y + h) {
          tag.y = o.y - h;
          again = true;
        }
      }
    }
    set.push(tag);
  }
  return tags;
}
