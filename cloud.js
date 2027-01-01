////////////////////////////////////////////////////////////
// cloud.js — the leaderboard and track board on Cloudflare.
//
// Reads are public, and so is saving a lap. Removing laps and uploading a
// course send the token from localStorage `efoil_cloud_token`.
// The track library everyone sees is on the board too (see putTrackLibrary). `efoil_cloud_url`
// overrides CLOUD_URL. With no URL the sim keeps its own laps on this device.
////////////////////////////////////////////////////////////

import { cleanCountry } from './countries.js';
import { colourFrom } from './boards.js';
import { setupFrom } from './foilSetup.js';
import { guestId, inPeriod, periodStart } from './lapRules.js';

export const CLOUD_URL = 'https://efoil-racing.efoil-riders-workspace.workers.dev';
export const SIM_BRAND = 'Lift Foils';
export const SIM_BOARD = "Lift5 Laird 5'2";
// What the sim rode until 25 December 2026. Old laps may not say.
const OLD_SIM_BOARD = 'Lift X';

/** Fastest recorded frame of a ghost, in km/h; 0 without speeds. */
export function ghostTopKmh(frames) {
  let top = 0;
  for (const f of frames || []) {
    const v = Number(f && f.speedKmh);
    if (Number.isFinite(v) && v > top) top = v;
  }
  return top;
}

export function cloudBase() {
  let over = '';
  try { over = localStorage.getItem('efoil_cloud_url') || ''; } catch {}
  return (over || CLOUD_URL || '').replace(/\/$/, '');
}

/** The board's write token, or ''. A browser keeps it per address, so a new address starts without. */
export function writeToken() {
  try { return localStorage.getItem('efoil_cloud_token') || ''; } catch { return ''; }
}

/** Keeps a token in this browser, or forgets it with ''. */
export function keepWriteToken(token) {
  try {
    if (token) localStorage.setItem('efoil_cloud_token', token);
    else localStorage.removeItem('efoil_cloud_token');
  } catch {}
}

function authHeaders() {
  const token = writeToken();
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  return headers;
}

async function cloudFetch(path, options) {
  const base = cloudBase();
  if (!base) return null;
  const res = await fetch(base + path, {
    ...options,
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) {
    const err = new Error('cloud ' + res.status);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export function normalizeLap(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const time = Number(raw.time ?? raw.time_s);
  if (!Number.isFinite(time) || time <= 0) return null;
  const dateValue = raw.date || raw.riddenAt || raw.ridden_at || '';
  const date = dateValue instanceof Date ? dateValue.toISOString() : String(dateValue || '');
  const ghost = Array.isArray(raw.ghostData) ? raw.ghostData : null;
  const nickname = String(raw.nickname || 'RIDER').trim().slice(0, 24) || 'RIDER';
  const id = String(raw.id || `local:${date}:${time}:${nickname}`);
  return {
    id,
    nickname,
    time,
    distance: Number(raw.distance ?? raw.distance_m) || 0,
    date,
    kind: raw.kind === 'real' ? 'real' : 'sim',
    brand: String(raw.brand || SIM_BRAND).slice(0, 40),
    board: String(raw.board || OLD_SIM_BOARD).slice(0, 40),
    riderName: String(raw.riderName || raw.rider_name || ''),
    // Older laps carry no top speed; a stored ghost still knows it.
    topKmh: Number(raw.topKmh ?? raw.top_kmh) || ghostTopKmh(ghost),
    country: cleanCountry(raw.country),
    // Wings and propeller. Null for laps from before they could be chosen.
    setup: setupFrom(raw.setup),
    // The board's colour, for the replay. Null for older laps too.
    colour: colourFrom(raw.colour),
    // Ridden by a rider signed in with the app, under their name there.
    verified: raw.verified === true,
    ghostData: ghost,
    hasGhost: !!(raw.hasGhost || raw.has_ghost || (ghost && ghost.length > 1))
  };
}

export function lapMatches(lap, filters, now = new Date()) {
  if (filters.kind && filters.kind !== 'all' && lap.kind !== filters.kind) return false;
  if (filters.brand && filters.brand !== 'all' && lap.brand !== filters.brand) return false;
  if (filters.riders === 'signed' && !lap.verified) return false;
  return inPeriod(lap, filters.period, now);
}

// Of each rider, so that one who rides a lot leaves room for the others. All of the last 24 hours.
const MOST_EACH = 6;

/** `every` leaves none of a rider's laps out, for the editor. */
export async function fetchLaps(trackKey, filters = {}, { every = false } = {}) {
  const q = new URLSearchParams({ track: trackKey });
  if (filters.kind && filters.kind !== 'all') q.set('kind', filters.kind);
  if (filters.brand && filters.brand !== 'all') q.set('brand', filters.brand);
  const start = periodStart(filters.period);
  if (start) q.set('from', start.toISOString());
  if (filters.riders === 'signed') q.set('verified', '1');
  if (!every && filters.period !== 'day') q.set('most', String(MOST_EACH));
  const data = await cloudFetch('/laps?' + q.toString());
  if (!data) return { laps: [], brands: [] };
  return {
    laps: (data.laps || []).map(normalizeLap).filter(Boolean),
    brands: Array.isArray(data.brands) ? data.brands.map(b => String(b)) : []
  };
}

export async function fetchLap(id) {
  const data = await cloudFetch('/laps/' + encodeURIComponent(id));
  const raw = data && (data.lap || data);
  const lap = normalizeLap(raw);
  // The course it was ridden on, which a shared replay has to know.
  return lap && { ...lap, trackKey: raw.trackKey || null };
}

/** Sends a lap. `nickname` in the answer is the name it is on the board under: a guest's may have been taken. */
export async function postLap(lap) {
  const base = cloudBase();
  if (!base) return { ok: false, skipped: true };
  const res = await fetch(base + '/laps', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify(lap),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return { ok: false, status: res.status };
  const { nickname } = await res.json().catch(() => ({}));
  return { ok: true, nickname: nickname ? String(nickname) : '' };
}

/** The name a guest would get for this one: { name, taken }. Null when the board can't say. */
export async function askName(name) {
  const base = cloudBase();
  if (!base || !name) return null;
  try {
    const res = await fetch(base + '/names', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, guest: guestId() }),
      signal: AbortSignal.timeout(5000)
    });
    const body = res.ok ? await res.json() : null;
    return body?.name ? { name: String(body.name), taken: !!body.taken } : null;
  } catch {
    return null;
  }
}

/** Laps in a shared replay stay on the board, or the link would lose its riders. */
export async function keepLaps(ids) {
  const base = cloudBase();
  if (!base || !ids.length) return;
  await fetch(base + '/laps/keep', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids }),
    signal: AbortSignal.timeout(8000)
  }).catch(() => {});
}

export async function deleteLaps(ids) {
  const base = cloudBase();
  if (!base) return { ok: false, skipped: true };
  // The board takes at most 100 at a time.
  for (let i = 0; i < ids.length; i += 100) {
    let res;
    try {
      res = await fetch(base + '/laps', {
        method: 'DELETE',
        headers: authHeaders(),
        body: JSON.stringify({ ids: ids.slice(i, i + 100) }),
        signal: AbortSignal.timeout(8000)
      });
    } catch {
      return { ok: false, status: 0 };
    }
    if (!res.ok) return { ok: false, status: res.status };
  }
  return { ok: true };
}

/**
 * Removes laps from the shared board, asking for the write token (`ask(text)`, like
 * window.prompt) when this browser has none or the board refuses the one it has.
 * Resolves to 'ok', 'cancelled', or 'failed'.
 */
export async function deleteLapsAsking(ids, ask) {
  let why = 'This browser does not have the leaderboard\u2019s write token yet. Enter it to delete laps. It is kept for next time.';
  for (;;) {
    if (!writeToken()) {
      const token = (ask(why) || '').trim();
      if (!token) return 'cancelled';
      keepWriteToken(token);
    }
    const result = await deleteLaps(ids);
    if (result.ok) return 'ok';
    if (result.status !== 401) return 'failed';
    keepWriteToken('');
    why = 'The leaderboard did not accept that write token. Try again.';
  }
}

export async function fetchTracks() {
  const data = await cloudFetch('/tracks');
  return data ? data.tracks || [] : [];
}

export async function fetchTrack(key) {
  const data = await cloudFetch('/tracks/' + encodeURIComponent(key));
  return data ? data.track || null : null;
}

export async function putTrack(key, track) {
  const base = cloudBase();
  if (!base) return { ok: false, skipped: true };
  const res = await fetch(base + '/tracks/' + encodeURIComponent(key), {
    method: 'PUT',
    headers: authHeaders(),
    body: JSON.stringify(track),
    signal: AbortSignal.timeout(8000)
  });
  if (!res.ok) return { ok: false, status: res.status };
  return { ok: true };
}

// The shared track library. Every course is its own row on the track board
// (a library file is over the board's 500 KB limit for one upload), and
// LIBRARY_KEY holds the list of ids that make up the current library. The
// index is written last, so a reader never sees half an upload, and a
// course left out of a new file simply drops out of the index.
export const LIBRARY_KEY = '_library';
const TRACK_KEY_RE = /^[A-Za-z0-9_-]{1,80}$/;

/** The library from the board as { kind, tracks: [...] }, or null if it has none. */
export async function fetchTrackLibrary() {
  let index = null;
  try {
    index = await fetchTrack(LIBRARY_KEY);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
  const ids = index && Array.isArray(index.ids) ? index.ids.filter(id => TRACK_KEY_RE.test(id)) : [];
  if (!ids.length) return null;
  const tracks = await Promise.all(ids.map(id => fetchTrack(id)));
  if (tracks.some(t => !t)) throw new Error('track library incomplete');
  return {
    kind: 'efoil-track-library',
    schemaVersion: 1,
    exportedAt: index.exportedAt || null,
    uploadedAt: index.uploadedAt || null,
    tracks
  };
}

/**
 * Is the write token this browser keeps the right one? 'ok', 'refused' or
 * 'offline'. Asks to delete no laps at all: the board checks the token first,
 * then turns the empty list down.
 */
export async function checkWriteToken(token = writeToken()) {
  const base = cloudBase();
  if (!base) return 'offline';
  if (!token) return 'refused';
  try {
    const res = await fetch(base + '/laps', {
      method: 'DELETE',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
      body: JSON.stringify({ ids: [] }),
      signal: AbortSignal.timeout(8000)
    });
    if (res.status === 401) return 'refused';
    return res.status === 400 || res.ok ? 'ok' : 'offline';
  } catch {
    return 'offline';
  }
}

async function putTrackStrict(key, body) {
  const res = await putTrack(key, body);
  if (!res.ok) {
    const err = new Error(res.skipped ? 'no track board' : 'track board ' + res.status);
    err.status = res.status;
    throw err;
  }
}

/**
 * Publish library entries ({ id, name, track, ... }) as the library everyone
 * loads. Needs the write token. `onProgress(done, total)` after each course.
 */
export async function putTrackLibrary(entries, meta = {}, onProgress) {
  const list = entries.filter(e => e && TRACK_KEY_RE.test(String(e.id || '')));
  if (list.length !== entries.length) throw new Error('every course needs an id of letters, digits, - or _');
  let done = 0;
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const entry = list[next++];
      await putTrackStrict(entry.id, entry);
      done += 1;
      if (onProgress) onProgress(done, list.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  await putTrackStrict(LIBRARY_KEY, {
    name: 'Track library',
    kind: 'efoil-track-library-index',
    ids: list.map(e => e.id),
    exportedAt: meta.exportedAt || null,
    uploadedAt: new Date().toISOString()
  });
  return { ok: true, count: list.length };
}

// The ids the board lists right now, or null when it has no library of its own
// yet and everyone gets the file shipped with the sim.
async function libraryIds() {
  try {
    const index = await fetchTrack(LIBRARY_KEY);
    return index && Array.isArray(index.ids) && index.ids.length ? index.ids : null;
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
}

const putLibraryIds = ids => putTrackStrict(LIBRARY_KEY, {
  name: 'Track library',
  kind: 'efoil-track-library-index',
  ids,
  uploadedAt: new Date().toISOString()
});

/**
 * Adds one course to the shared catalogue, or updates the one with its id. The
 * others are not touched. `shipped` is the whole catalogue as it is now: the
 * first change ever made this way has to put all of it on the board.
 */
export async function putCatalogueTrack(entry, shipped, onProgress) {
  const ids = await libraryIds();
  if (!ids) {
    const rest = shipped.filter(e => e.id !== entry.id);
    const at = shipped.findIndex(e => e.id === entry.id);
    if (at >= 0) rest.splice(at, 0, entry);
    else rest.push(entry);
    return putTrackLibrary(rest, {}, onProgress);
  }
  if (!TRACK_KEY_RE.test(String(entry.id || ''))) throw new Error('the course needs an id');
  await putTrackStrict(entry.id, entry);
  // Read again right before writing, so a course added meanwhile stays.
  const now = (await libraryIds()) || ids;
  if (!now.includes(entry.id)) await putLibraryIds([...now, entry.id]);
  return { ok: true };
}

/** Takes one course out of the shared catalogue. Its laps stay on the board, unseen. */
export async function removeCatalogueTrack(id, shipped, onProgress) {
  const ids = await libraryIds();
  if (!ids) {
    const rest = shipped.filter(e => e.id !== id);
    if (!rest.length) throw new Error('the last course has to stay');
    return putTrackLibrary(rest, {}, onProgress);
  }
  const rest = ids.filter(k => k !== id);
  // With an empty list everyone would get the shipped file again.
  if (!rest.length) throw new Error('the last course has to stay');
  await putLibraryIds(rest);
  return { ok: true };
}
