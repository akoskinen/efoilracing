////////////////////////////////////////////////////////////
// simBoard.js — signing in with the eFoil Racing app, and its Simulator board.
//
// A rider signs in with the app on their phone: the sim shows a code, the rider
// says yes to it in the app, and the sim gets a narrow key that can read their
// name and post simulator laps. It never sees a password. The key lasts 30 days
// and is kept in this browser only.
//
// The same server gives the real laps (realLaps.js), and the same rule holds for
// the Simulator board and the rider's own real laps read here: never store them, and
// never copy them to our own board.
////////////////////////////////////////////////////////////

import { REAL_LAPS_URL, askApp, findLayout, plainGhost, realLapRide, realLapRow } from './realLaps.js';
import { cleanCountry } from './countries.js';
import { PARTS, setupNames } from './foilSetup.js';

const KEY_STORE = 'efoil_app_key';
// Twenty frames a second are plenty for a ghost, and the server takes 6000.
const FRAME_S = 0.05;
const MOST_FRAMES = 5500;
const SEND_TRIES = 3;
const RETRY_MS = 1500;
const later = ms => new Promise(r => setTimeout(r, ms));

// ── The key ──

/** { token, expiresAt, rider, country, picked }, or null when nobody is signed in here. */
export function keptKey(now = Date.now()) {
  try {
    const key = JSON.parse(localStorage.getItem(KEY_STORE));
    if (!key?.token) return null;
    const ends = Date.parse(key.expiresAt);
    return Number.isFinite(ends) && ends <= now ? null : key;
  } catch {
    return null;
  }
}

export function keepKey({ token, expiresAt, rider, country, picked }) {
  localStorage.setItem(KEY_STORE, JSON.stringify({
    token, expiresAt, rider: String(rider || ''), country: cleanCountry(country), picked
  }));
}

/** The country the signed-in rider represents: their own pick here ("" for none), else the app's. Null when unknown. */
export function riderCountry() {
  const key = keptKey();
  return key?.picked ?? (key?.country || null);
}

/** The signed-in rider picked another country than the app's. It holds until they sign out. */
export function pickCountry(code) {
  const key = keptKey();
  if (key) keepKey({ ...key, picked: cleanCountry(code) });
}

export function forgetKey() {
  localStorage.removeItem(KEY_STORE);
}

// ── Asking the server ──

/** { status, body }. Throws only when there was no answer. */
async function call(path, { method = 'GET', body, token } = {}) {
  const res = await fetch(REAL_LAPS_URL + path, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const answer = await res.json().catch(() => null);
  // Out of time, or signed out from the app. A newer key may have come meanwhile.
  if (res.status === 401 && token && keptKey()?.token === token) forgetKey();
  return { status: res.status, body: answer };
}

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** The secret, and what the server is told of it. Pages without https have no SHA-256. */
export async function newSecret() {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(new Uint8Array(sum)) };
}

/** Whether this page may sign in at all: the server knows only the sim's own addresses. */
export const canSignIn = () => !!globalThis.crypto?.subtle;

/**
 * A new code to say yes to: { code, link, expiresIn, verifier }. Asked for twice before
 * giving up, so a short hiccup on the network doesn't show.
 */
export async function startSignIn({ wait = later } = {}) {
  try {
    return await askForCode();
  } catch {
    await wait(RETRY_MS);
    return askForCode();
  }
}

async function askForCode() {
  const { verifier, challenge } = await newSecret();
  const { status, body } = await call('/auth/start', { method: 'POST', body: { challenge } });
  const { code, link, expiresIn } = body?.data || {};
  if (status >= 300 || !code || !/^https:\/\//.test(link)) throw new Error('sign-in ' + status);
  return { code, link, expiresIn: Number(expiresIn) || 300, verifier };
}

/** 'waiting', 'signed-in' (the key is kept then), or 'over' when the code ran out. */
export async function redeemSignIn({ code, verifier }) {
  const { status, body } = await call('/auth/redeem', { method: 'POST', body: { code, verifier } });
  if (status === 404) return 'over';
  if (status === 200 && body?.data?.token) {
    keepKey(body.data);
    return 'signed-in';
  }
  // Too many questions, or a hiccup: the code still stands.
  return 'waiting';
}

// The server doesn't say the rider's country by itself (31 December 2026), but each of their
// laps carries the one in their profile when it was sent. The newest lap knows best.
function countryIn(me) {
  const laps = [...Object.values(me.simBest || {}), ...Object.values(me.laps || {}).flat()]
    .filter(lap => cleanCountry(lap?.country))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  return cleanCountry(me.country) || cleanCountry(laps[0]?.country);
}

/** The rider and their best laps on the Simulator boards, or null when signed out. */
export async function fetchMe() {
  const key = keptKey();
  if (!key) return null;
  const { status, body } = await call('/me', { token: key.token });
  if (status === 401) return null;
  if (status !== 200 || !body?.data) throw new Error('me ' + status);
  const rider = String(body.data.rider || key.rider);
  const now = keptKey();
  if (now?.token === key.token) keepKey({ ...now, rider, country: countryIn(body.data) || now.country });
  const layouts = await askApp('/layouts').catch(() => []);
  const bests = Object.entries(body.data.simBest || {}).filter(([, row]) => row?.time_ms > 0).map(([code, row]) => ({
    code,
    name: layouts.find(l => l.code === code)?.name || code,
    time: row.time_ms / 1000,
    rank: Number(row.rank) || 0
  }));
  return { rider, bests };
}

/** With the rider's key. Throws with the status on anything but an answer. */
async function askMine(path) {
  const key = keptKey();
  const { status, body } = key ? await call(path, { token: key.token }) : { status: 401 };
  if (status === 200 && body?.data) return body.data;
  throw Object.assign(new Error('own laps ' + status), { status });
}

// Only the rider may see these, unless the app says they share them.
const mine = lap => lap && { ...lap, own: true };

/**
 * The signed-in rider's own real laps on this course, shared with others or not. Empty
 * when nobody is signed in or the app doesn't know the course.
 */
export async function fetchOwnLaps(track) {
  if (!keptKey()) return [];
  const layout = await findLayout(track);
  if (!layout) return [];
  const { laps } = await askMine('/me');
  return (laps?.[layout.code] || []).map(raw => mine(realLapRow(raw))).filter(Boolean);
}

/** One of those laps with its ride, in the course's own metres. */
export async function fetchOwnLap(ref, track) {
  const layout = await findLayout(track);
  return layout && mine(realLapRide(await askMine(`/me/laps/${encodeURIComponent(ref)}`), layout.place));
}

/**
 * The shared laps and the rider's own as one list. A lap in both is the shared one, marked
 * as the rider's. One that only the rider can see is `onlyYou`.
 */
export function withOwnLaps(shared, own) {
  const ids = new Set(own.map(lap => lap.id));
  const seen = new Set(shared.map(lap => lap.id));
  return [
    ...shared.map(lap => (ids.has(lap.id) ? { ...lap, own: true } : lap)),
    ...own.filter(lap => !seen.has(lap.id)).map(lap => ({ ...lap, onlyYou: true }))
  ];
}

/** Signed out here at once, and on the server when it can be reached. */
export async function signOut() {
  const key = keptKey();
  forgetKey();
  if (key) await call('/me/key', { method: 'DELETE', token: key.token }).catch(() => {});
}

// ── Sending a lap ──

const round = (v, digits) => Math.round(v * 10 ** digits) / 10 ** digits;

/**
 * A recorded lap as the feed's frames, [t, x, y, heading, speed_kmh], from 0 to exactly
 * the lap time. `toLayout` turns the course's metres into the layout's.
 */
export function lapFrames(ghost, timeMs, toLayout = p => p) {
  const end = timeMs / 1000;
  const all = (ghost || []).filter(f => f.time >= 0 && f.time <= end)
    .map(f => ({ ...toLayout({ x: f.x, y: f.y }), t: f.time, kmh: f.speedKmh || 0 }));
  if (all.length < 2) return [];
  // The board crosses the line between two frames, so both ends are run out to it.
  const runTo = (t, a, b) => {
    const k = (t - a.t) / ((b.t - a.t) || 1);
    return { t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, kmh: Math.abs(k) < 0.5 ? a.kmh : b.kmh };
  };
  const n = all.length;
  const step = Math.max(FRAME_S, end / MOST_FRAMES);
  const kept = [runTo(0, all[0], all[1])];
  for (const f of all) if (f.t - kept[kept.length - 1].t >= step - 0.004 && end - f.t > 0.01) kept.push(f);
  kept.push(runTo(end, all[n - 2], all[n - 1]));
  return kept.map((f, i) => {
    const a = kept[Math.max(0, i - 1)];
    const b = kept[Math.min(kept.length - 1, i + 1)];
    const heading = (Math.atan2(b.x - a.x, b.y - a.y) * 180 / Math.PI + 360) % 360;
    return [round(f.t, 3), round(f.x, 3), round(f.y, 3), round(heading, 1), round(f.kmh, 1)];
  });
}

/** Wings and propeller in one line, as the board shows them. */
export const setupText = setup => {
  const [front, back, prop] = setupNames(setup);
  return `${front} \u00b7 ${back} \u00b7 ${prop} propeller`;
};

/** The setup such a line names, or null when it isn't one of ours: never a guess. */
export function setupFromText(text) {
  const names = String(text || '').split(' \u00b7 ');
  const kinds = Object.keys(PARTS);
  if (names.length !== kinds.length) return null;
  const ids = kinds.map((kind, i) => PARTS[kind].find(p => p.name === names[i].replace(/ propeller$/, ''))?.id);
  return ids.every(Boolean) ? Object.fromEntries(kinds.map((kind, i) => [kind, ids[i]])) : null;
}

let unsent = null;   // the lap that waits for signing in again

/** Whether a lap waits to be sent until the rider has signed in again. */
export const lapWaits = () => !!unsent;

/**
 * Put a finished lap on the Simulator board. `lap` is { time, frames, board, setup }.
 * Null when there is nothing to do: signed out, or a course without such a board.
 * Otherwise { ok, text, signIn }.
 */
export async function sendLap(track, lap, { wait = later } = {}) {
  unsent = null;
  if (!keptKey()) return null;
  const run = crypto.randomUUID ? crypto.randomUUID() : `run-${Date.now()}-${Math.random()}`;
  // Only what the course is recognised by: a course in the game carries functions too.
  const { buoys, gate } = track;
  return send({ track: { buoys, gate }, lap, run }, wait);
}

/** The lap that waited, once the rider is signed in again. */
export async function sendWaiting({ wait = later } = {}) {
  const job = unsent;
  unsent = null;
  return job && keptKey() ? send(job, wait) : null;
}

async function send(job, wait) {
  const { track, lap, run } = job;
  const timeMs = Math.round(lap.time * 1000);
  // The same run_id each time, so a lap whose answer was lost is not there twice.
  for (let i = 0; i < SEND_TRIES; i++) {
    if (i) await wait(RETRY_MS * i);
    try {
      const layout = await findLayout(track);
      if (!layout || !layout.simBoard) return null;
      const token = keptKey()?.token;
      const { status, body } = token ? await call('/me/sim-laps', {
        method: 'POST',
        token,
        body: {
          layout: layout.code,
          layout_version: layout.version,
          time_ms: timeMs,
          frames: lapFrames(lap.frames, timeMs, layout.placeBack),
          board: lap.board,
          setup: lap.setup ? setupText(lap.setup) : undefined,
          run_id: run
        }
      }) : { status: 401 };
      if (status === 401) {
        unsent = job;
        return { ok: false, signIn: true, text: 'Sign in again to put this lap on the eFoil Racing board.' };
      }
      if (status === 422) {
        const why = String(body?.problems?.[0] || body?.message || 'The lap was refused.');
        return { ok: false, text: `Not on the eFoil Racing board: ${why}` };
      }
      if (status === 200 || status === 201) return { ok: true, text: await savedText(body?.data, layout.code) };
      // Anything else may pass: too many at once, or the server is busy.
    } catch (err) {
      console.warn('Simulator board: the lap did not arrive', err);
    }
  }
  return { ok: false, text: 'Couldn\u2019t reach the eFoil Racing board. This lap is not on it.' };
}

async function savedText(data, code) {
  const rank = Number(data?.rank) || 0;
  if (data?.best) return rank ? `Saved. You are number ${rank} on the eFoil Racing board.` : 'Saved on the eFoil Racing board.';
  const best = (await fetchMe().catch(() => null))?.bests.find(b => b.code === code);
  return best ? `Saved. Your best on the eFoil Racing board is still ${best.time.toFixed(3)}.` : 'Saved on the eFoil Racing board.';
}

// ── The Simulator board ──

/** A lap of the Simulator board, as a row of our leaderboard. */
export function simLapRow(raw) {
  const time = Number(raw?.time_ms) / 1000;
  if (!raw?.ref || !(time > 0)) return null;
  return {
    id: `appsim:${raw.ref}`,
    simRef: String(raw.ref),
    nickname: String(raw.rider || ''),
    time,
    distance: 0,
    topKmh: 0,
    date: raw.date ? `${raw.date}T12:00:00` : '',
    kind: 'sim',
    brand: '',
    board: String(raw.sim_board || ''),
    riderName: '',
    country: cleanCountry(raw.country),
    setup: setupFromText(raw.sim_setup),
    ghostData: null,
    hasGhost: true
  };
}

/** Everyone's best on this course's Simulator board, or null when it has none. */
export async function fetchSimBoard(track) {
  const layout = await findLayout(track);
  if (!layout?.simBoard) return null;
  const laps = await askApp(`/layouts/${encodeURIComponent(layout.code)}/sim-laps`);
  return (laps || []).map(simLapRow).filter(Boolean);
}

/** One of those laps with its ride, in the course's own metres. */
export async function fetchSimLap(ref, track) {
  const layout = await findLayout(track);
  if (!layout) return null;
  const raw = await askApp(`/sim-laps/${encodeURIComponent(ref)}`);
  const lap = simLapRow(raw);
  return lap && { ...lap, ghostData: plainGhost(raw.frames, lap.time, layout.place) };
}
