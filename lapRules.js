////////////////////////////////////////////////////////////
// lapRules.js — which laps the leaderboard shows, and whose they are.
//
// Riding the sim a hundred laps a day is easy, so a rider gets a few rows, not
// a hundred (Antti, 1 January 2027):
//
//              signed in            guest
//   24 hours   every lap            the fastest
//   7 days     the 5 fastest        the fastest
//   season     the fastest          the fastest
//   all time   the fastest          the fastest
//
// A name is a rider. Guests get theirs from the board, which gives it to the
// first who uses it and "Superman 2" to the next. Signed in with the app, a
// rider has their name there, and a badge.
//
// cloudflare/worker.js goes by the same rules when it sends and keeps laps.
////////////////////////////////////////////////////////////

const HOUR_MS = 3600 * 1000;
export const WEEK_MOST = 5;

/** What makes two names the same one. cloudflare/worker.js has a copy. */
export function nameKey(name) {
  return String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** When a period began, or null for all time. Days count back from now. The season is the calendar year, the same for everyone. */
export function periodStart(period, now = new Date()) {
  if (period === 'day') return new Date(now.getTime() - 24 * HOUR_MS);
  if (period === 'week') return new Date(now.getTime() - 7 * 24 * HOUR_MS);
  if (period === 'season') return new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
  return null;
}

/** Whether a lap was ridden in the period. The app gives its laps a day without a time, so that whole day counts. */
export function inPeriod(lap, period, now = new Date()) {
  const start = periodStart(period, now);
  if (!start) return true;
  const ridden = new Date(lap.date).getTime();
  return Number.isFinite(ridden) && ridden + (lap.dayOnly ? 12 * HOUR_MS : 0) >= start.getTime();
}

/** How many rows of a period a rider gets for laps like this one. */
export function rowsFor(lap, period) {
  if (!lap.verified) return 1;
  return period === 'day' ? Infinity : period === 'week' ? WEEK_MOST : 1;
}

// A real lap and a simulator lap by the same rider don't push each other out.
const riderKey = lap => `${lap.kind}:${nameKey(lap.nickname)}`;

/**
 * The laps that get a row, and with each rider's first one the laps that didn't, for when
 * their row is opened: [{ lap, more }]. `laps` are those of the period, fastest first.
 */
export function leaderRows(laps, period) {
  const riders = new Map();
  const rows = [];
  for (const lap of laps) {
    const key = riderKey(lap);
    let rider = riders.get(key);
    if (!rider) riders.set(key, rider = { shown: 0, more: [] });
    if (rider.shown < rowsFor(lap, period)) {
      rows.push({ lap, more: rider.shown ? [] : rider.more });
      rider.shown++;
    } else {
      rider.more.push(lap);
    }
  }
  return rows;
}

// Two boards round the same lap differently.
const SAME_LAP_S = 0.002;
const isOurs = lap => !lap.realRef && !lap.simRef;

/**
 * A rider's own laps that can be raced, fastest first, from the water and the simulator
 * alike. Theirs are those marked `own`, and those under one of `names`. The same lap on our
 * board and the app's counts once: ours, which knows the lean and the board.
 */
export function ownLaps(laps, names) {
  const keys = new Set(names.map(nameKey).filter(Boolean));
  const own = laps.filter(lap => lap.hasGhost && (lap.own || keys.has(nameKey(lap.nickname))));
  return own
    .filter(lap => !lap.simRef || !own.some(other => isOurs(other) && Math.abs(other.time - lap.time) < SAME_LAP_S))
    .sort((a, b) => a.time - b.time);
}

// ── Guests ──

const GUEST_KEY = 'efoil_guest';
let unkept = '';

/**
 * A random number this browser shows the board, so that a guest's name stays theirs. It
 * says nothing about the rider, and the board never shows it to anyone.
 */
export function guestId() {
  try {
    const kept = localStorage.getItem(GUEST_KEY);
    if (/^[a-f0-9-]{32,36}$/.test(kept || '')) return kept;
  } catch {}
  unkept = unkept || (crypto.randomUUID ? crypto.randomUUID()
    : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));
  try { localStorage.setItem(GUEST_KEY, unkept); } catch {}
  return unkept;
}
