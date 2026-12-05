////////////////////////////////////////////////////////////
// accounts.js — rider names, anonymous laps, and sign-in checks.
//
// A signed-in rider has one nickname. Every lap under that rider uses it.
// A lap with no rider is kept for a week and can be claimed by the browser
// that recorded it. These helpers have no database and no network.
////////////////////////////////////////////////////////////

export const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
export const NICK_MAX = 24;

export function cleanText(value, max) {
  return String(value || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, max);
}

export function cleanNickname(value) {
  return cleanText(value, NICK_MAX);
}

// Compared without regard to case, so "Ada" and "ada" are one name.
export function nicknameKey(value) {
  return cleanNickname(value).toLocaleLowerCase('en');
}

export function ridingFrom(rows) {
  const dates = [];
  let sim = 0;
  let real = 0;
  for (const row of rows || []) {
    if (row.kind === 'real') real += 1;
    else sim += 1;
    const day = String(row.ridden_at || row.date || '').slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) dates.push(day);
  }
  dates.sort();
  return {
    laps: (rows || []).length,
    days: new Set(dates).size,
    sim,
    real,
    firstAt: dates[0] || '',
    lastAt: dates[dates.length - 1] || ''
  };
}

// One standing per course: how many other riders have a strictly faster best time.
// A tie shares the place. `field` is everyone on that course, including this rider.
export function standings(mine, competitors) {
  return (mine || []).map(row => {
    const times = (competitors || [])
      .filter(item => item.trackKey === row.trackKey)
      .map(item => Number(item.best));
    const faster = times.filter(time => Number.isFinite(time) && time < Number(row.best)).length;
    return {
      trackKey: row.trackKey,
      trackName: row.trackName || '',
      country: row.country || '',
      best: Number(row.best),
      laps: row.laps || 0,
      rank: faster + 1,
      field: times.length
    };
  });
}

export function anonymousExpiry(now = new Date()) {
  return new Date(now.getTime() + WEEK_MS).toISOString();
}

export function sessionExpiry(now = new Date()) {
  return new Date(now.getTime() + SESSION_MS).toISOString();
}

export function validBrowserId(id) {
  return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id);
}

export function validSessionToken(token) {
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
}

// The computer sign-in exists only on a worker that is running on this
// machine. The published worker's hostname is not one of these.
export function devLoginAllowed(hostname) {
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]';
}

export function googleIssuerOk(iss) {
  return iss === 'https://accounts.google.com' || iss === 'accounts.google.com';
}

export function appleIssuerOk(iss) {
  return iss === 'https://appleid.apple.com';
}

export function audienceOk(aud, expected) {
  if (!expected) return false;
  return Array.isArray(aud) ? aud.includes(expected) : aud === expected;
}

export function tokenFresh(payload, nowSec, skew = 60) {
  const exp = Number(payload && payload.exp);
  return Number.isFinite(exp) && exp + skew >= nowSec;
}

// Claiming attaches this browser's unexpired anonymous laps to the rider.
// Older laps that were saved before accounts have no anon id and no expiry,
// so they stay as they are.
export function claimable(lap, browserId, nowIso) {
  return !!(
    lap
    && validBrowserId(browserId)
    && lap.anon_id === browserId
    && !lap.rider_id
    && lap.expires_at
    && lap.expires_at >= nowIso
  );
}
