////////////////////////////////////////////////////////////
// cloud.js — the leaderboard and track board on Cloudflare.
//
// Reads are public, and so is saving a lap. A signed-in rider sends
// `efoil_session`. This browser's id lives in the `efoil_browser` cookie and
// is sent with every request, so an anonymous lap can be claimed here.
// Removing laps and uploading a course send `efoil_cloud_token`.
// `efoil_cloud_url` overrides CLOUD_URL. With no URL the sim keeps its own
// laps on this device.
////////////////////////////////////////////////////////////

export const CLOUD_URL = 'https://efoil-racing.efoil-riders-workspace.workers.dev';
export const SIM_BRAND = 'Lift Foils';
export const SIM_BOARD = 'Lift X';

export function cloudBase() {
  let over = '';
  try { over = localStorage.getItem('efoil_cloud_url') || ''; } catch {}
  return (over || CLOUD_URL || '').replace(/\/$/, '');
}

const SESSION_KEY = 'efoil_session';

export function browserId() {
  if (typeof document === 'undefined') return '';
  const found = document.cookie.split('; ').find(part => part.startsWith('efoil_browser='));
  if (found) {
    const id = decodeURIComponent(found.slice('efoil_browser='.length));
    if (/^[a-f0-9]{32}$/.test(id)) return id;
  }
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const id = [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
  document.cookie = `efoil_browser=${id}; Max-Age=31536000; Path=/; SameSite=Lax`;
  return id;
}

export function sessionToken() {
  try { return localStorage.getItem(SESSION_KEY) || ''; } catch { return ''; }
}

export function setSession(token) {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

function authHeaders() {
  let token = '';
  try { token = localStorage.getItem('efoil_cloud_token') || ''; } catch {}
  const headers = { 'content-type': 'application/json' };
  if (token) headers.authorization = `Bearer ${token}`;
  const session = sessionToken();
  if (session) headers['x-efoil-session'] = session;
  const browser = browserId();
  if (browser) headers['x-efoil-browser'] = browser;
  return headers;
}

async function cloudSend(path, options = {}) {
  const base = cloudBase();
  if (!base) return { ok: false, skipped: true, status: 0, data: null };
  let res;
  try {
    res = await fetch(base + path, {
      ...options,
      headers: { ...authHeaders(), ...(options.headers || {}) },
      signal: AbortSignal.timeout(8000)
    });
  } catch {
    return { ok: false, status: 0, data: null };
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { ok: res.ok, status: res.status, data };
}

async function cloudFetch(path, options) {
  const sent = await cloudSend(path, options);
  if (sent.skipped) return null;
  if (!sent.ok) {
    const err = new Error('cloud ' + sent.status);
    err.status = sent.status;
    throw err;
  }
  return sent.data;
}

/** Monday 00:00 local, 1 January local, or local midnight. All time has no start. */
export function periodStart(period, now = new Date()) {
  if (period === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === 'week') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }
  if (period === 'season') return new Date(now.getFullYear(), 0, 1);
  return null;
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
    board: String(raw.board || SIM_BOARD).slice(0, 40),
    riderName: String(raw.riderName || raw.rider_name || ''),
    ghostData: ghost,
    hasGhost: !!(raw.hasGhost || raw.has_ghost || (ghost && ghost.length > 1))
  };
}

export function lapMatches(lap, filters, now = new Date()) {
  if (filters.kind && filters.kind !== 'all' && lap.kind !== filters.kind) return false;
  if (filters.brand && filters.brand !== 'all' && lap.brand !== filters.brand) return false;
  const start = periodStart(filters.period, now);
  if (!start) return true;
  const ridden = new Date(lap.date);
  return !Number.isNaN(ridden.getTime()) && ridden >= start;
}

export async function fetchLaps(trackKey, filters = {}) {
  const q = new URLSearchParams({ track: trackKey });
  if (filters.kind && filters.kind !== 'all') q.set('kind', filters.kind);
  if (filters.brand && filters.brand !== 'all') q.set('brand', filters.brand);
  const start = periodStart(filters.period);
  if (start) q.set('from', start.toISOString());
  const data = await cloudFetch('/laps?' + q.toString());
  if (!data) return { laps: [], brands: [] };
  return {
    laps: (data.laps || []).map(normalizeLap).filter(Boolean),
    brands: Array.isArray(data.brands) ? data.brands.map(b => String(b)) : []
  };
}

export async function fetchLap(id) {
  const data = await cloudFetch('/laps/' + encodeURIComponent(id));
  return data ? normalizeLap(data.lap || data) : null;
}

export async function postLap(lap) {
  const sent = await cloudSend('/laps', { method: 'POST', body: JSON.stringify(lap) });
  if (sent.skipped) return { ok: false, skipped: true };
  if (!sent.ok) return { ok: false, status: sent.status };
  return { ok: true, expiresAt: sent.data && sent.data.expiresAt };
}

export async function deleteLaps(ids) {
  const sent = await cloudSend('/laps', { method: 'DELETE', body: JSON.stringify({ ids }) });
  if (sent.skipped) return { ok: false, skipped: true };
  if (!sent.ok) return { ok: false, status: sent.status };
  return { ok: true };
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
  const sent = await cloudSend('/tracks/' + encodeURIComponent(key), {
    method: 'PUT',
    body: JSON.stringify(track)
  });
  if (sent.skipped) return { ok: false, skipped: true };
  if (!sent.ok) return { ok: false, status: sent.status };
  return { ok: true };
}

export async function fetchAuthConfig() {
  const data = await cloudFetch('/auth/config');
  return data || { dev: false, googleClientId: '', appleClientId: '' };
}

function riderFrom(data) {
  const rider = data && data.rider;
  if (!rider || !rider.nickname) return null;
  return {
    id: rider.id,
    nickname: String(rider.nickname),
    realName: String(rider.realName || ''),
    provider: String(rider.provider || '')
  };
}

export async function fetchMe() {
  if (!sessionToken()) return null;
  const sent = await cloudSend('/me');
  if (sent.status === 401) {
    setSession('');
    return null;
  }
  if (!sent.ok) return null;
  return { rider: riderFrom(sent.data), claimed: (sent.data && sent.data.claimed) || [] };
}

export async function signInDev(nickname) {
  const sent = await cloudSend('/auth/dev', {
    method: 'POST',
    body: JSON.stringify({ nickname })
  });
  if (!sent.ok) {
    const err = new Error((sent.data && sent.data.error) || 'sign-in failed');
    err.status = sent.status;
    throw err;
  }
  setSession(sent.data.token);
  return { rider: riderFrom(sent.data), claimed: sent.data.claimed || [] };
}

export async function signInGoogle(credential) {
  const sent = await cloudSend('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential })
  });
  if (!sent.ok) {
    const err = new Error((sent.data && sent.data.error) || 'google sign-in failed');
    err.status = sent.status;
    throw err;
  }
  setSession(sent.data.token);
  return { rider: riderFrom(sent.data), claimed: sent.data.claimed || [] };
}

export async function signInApple(idToken, user) {
  const sent = await cloudSend('/auth/apple', {
    method: 'POST',
    body: JSON.stringify({ idToken, user })
  });
  if (!sent.ok) {
    const err = new Error((sent.data && sent.data.error) || 'apple sign-in failed');
    err.status = sent.status;
    throw err;
  }
  setSession(sent.data.token);
  return { rider: riderFrom(sent.data), claimed: sent.data.claimed || [] };
}

export async function fetchProfile() {
  const sent = await cloudSend('/me/profile');
  if (sent.status === 401) {
    setSession('');
    return null;
  }
  if (!sent.ok) {
    const err = new Error((sent.data && sent.data.error) || 'could not open the profile');
    err.status = sent.status;
    throw err;
  }
  return sent.data;
}

export async function saveNickname(nickname) {
  const sent = await cloudSend('/me', {
    method: 'PATCH',
    body: JSON.stringify({ nickname })
  });
  if (!sent.ok) {
    const err = new Error((sent.data && sent.data.error) || 'could not save the name');
    err.status = sent.status;
    throw err;
  }
  return { rider: riderFrom(sent.data), ids: (sent.data && sent.data.ids) || [] };
}

export async function signOut() {
  await cloudSend('/auth/logout', { method: 'POST' });
  setSession('');
}
