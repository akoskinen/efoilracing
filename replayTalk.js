////////////////////////////////////////////////////////////
// replayTalk.js — what the commentator says, and when a replay's music plays.
//
// A turn is judged in one place for a ride and for a replay: `stepApex` finds the
// moment a board has rounded a buoy and `turnLine` picks the line for it. A replay
// has its lap's lines worked out beforehand (`lapLines`), and `createReplayTalk`
// says which are due as its clock goes by.
////////////////////////////////////////////////////////////

export const THROTTLE_WINDOW_S = 0.5;   // the throttle counts over this long before the mark
const TIGHT_LINE_M = 8;
const OPTIMAL_WINDOW_KMH = 8;
// The board has come closer to the mark, or left its closest point, by this
// much. Metres in all, not a step a frame, so a fast screen counts the same.
const APEX_STEP_M = 0.5;

/** The line for a lap started at this speed. */
export function startLine(kmh) {
  return kmh > 50 ? 'start_over50' : kmh > 30 ? 'start_30_50' : 'start_under30';
}

/** The line for a turn: the speed at the mark, how close it was, the share of time on the throttle. */
export function turnLine({ kmh, closestM, throttle, optimalKmh = 30 }) {
  if (Math.abs(kmh - optimalKmh) > OPTIMAL_WINDOW_KMH) return 'turn_generic';
  return `turn_optimalspeed_${closestM < TIGHT_LINE_M ? 'tightline' : 'wideline'}_${throttle > 0.6 ? 'goodthrottle' : 'latethrottle'}`;
}

/** A buoy not rounded yet. */
export function freshApex() {
  return { enteredAt: null, approached: false, closestM: Infinity, queue: [], queueS: 0, done: false };
}

/** Move `st` on by a frame at `distM` from the buoy. True once, when the board has rounded it. */
export function stepApex(st, distM, zoneM, throttleOn, dt) {
  if (st.done) return false;
  if (distM > zoneM) {
    Object.assign(st, freshApex());
    return false;
  }
  st.closestM = Math.min(st.closestM, distM);
  st.queue.push({ on: throttleOn, dt });
  st.queueS += dt;
  while (st.queueS > THROTTLE_WINDOW_S && st.queue.length) st.queueS -= st.queue.shift().dt;
  if (st.enteredAt == null) st.enteredAt = distM;
  if (distM < st.enteredAt - APEX_STEP_M) st.approached = true;
  if (!st.approached || distM < st.closestM + APEX_STEP_M) return false;
  st.done = true;
  return true;
}

export function throttleShare(st) {
  return st.queueS > 0 ? st.queue.reduce((s, q) => s + (q.on ? q.dt : 0), 0) / st.queueS : 0;
}

/**
 * Every line of a recorded lap, [{ t, key }]. `path` is [{ t, x, y, kmh, power }] in metres,
 * `marks` [{ x, y, zoneM, optimalKmh }]. A lap from the water has no power: there
 * the motor is taken to pull while the board isn't slowing down.
 */
export function lapLines(path, marks) {
  if (path.length < 2) return [];
  const lines = [{ t: 0, key: startLine(path[0].kmh) }];
  const states = marks.map(freshApex);
  for (let i = 1; i < path.length; i++) {
    const p = path[i];
    const dt = p.t - path[i - 1].t;
    const on = Number.isFinite(p.power) ? p.power > 0 : (p.kmh - path[i - 1].kmh) / dt > -1.8;
    marks.forEach((m, k) => {
      if (!stepApex(states[k], Math.hypot(m.x - p.x, m.y - p.y), m.zoneM, on, dt)) return;
      lines.push({ t: p.t, key: turnLine({ kmh: p.kmh, closestM: states[k].closestM, throttle: throttleShare(states[k]), optimalKmh: m.optimalKmh }) });
    });
  }
  return lines;
}

// A clock that moves on by more than this between two frames was moved by hand.
const JUMP_S = 0.5;

/**
 * A replay's music and lines as its clock goes by. The music starts as the boards
 * cross the line, waits while the replay does and ends with the last board. After the
 * clock has been moved the lines passed over are left out.
 */
export function createReplayTalk() {
  let was = null;
  let music = false;
  return {
    /** `lines` are the lap's in focus. Gives { music: 'start' | 'end' | null, say }. */
    step({ t, playing, endS, lines }) {
      const out = { music: null, say: null };
      const moved = was === null || t < was || t - was > JUMP_S;
      // Back at the line it is a new start, with its music and its line.
      if (moved) was = t > 0.05 ? t : -1;
      if (t <= 0.05 && moved) music = false;
      if (playing && t >= 0 && t < endS) {
        if (!music) out.music = 'start';
        music = true;
        for (const line of lines) if (line.t > was && line.t <= t) out.say = line.key;
      }
      if (t >= endS && music) {
        music = false;
        out.music = 'end';
      }
      was = moved && t <= 0.05 && !(playing && t >= 0) ? -1 : t;
      return out;
    }
  };
}
