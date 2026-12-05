////////////////////////////////////////////////////////////
// auth.js — Google, Apple, and the local computer sign-in.
//
// The page keeps its own browser id in a first-party cookie and sends it
// as X-Efoil-Browser. The session token comes back as JSON and is sent as
// X-Efoil-Session. A cross-site cookie on the worker would be blocked.
////////////////////////////////////////////////////////////

import {
  anonymousExpiry, appleIssuerOk, audienceOk, claimable, cleanNickname, cleanText,
  devLoginAllowed, googleIssuerOk, sessionExpiry, tokenFresh, validBrowserId, validSessionToken
} from './accounts.js';

let schemaReady = null;

export function ensureSchema(env) {
  if (!schemaReady) {
    schemaReady = migrate(env).catch(err => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

async function migrate(env) {
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS tracks (
      key TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS laps (
      id TEXT PRIMARY KEY,
      track_key TEXT NOT NULL,
      nickname TEXT NOT NULL,
      time_s REAL NOT NULL,
      distance_m REAL,
      ridden_at TEXT NOT NULL,
      kind TEXT NOT NULL,
      brand TEXT NOT NULL,
      board TEXT NOT NULL,
      rider_name TEXT,
      ghost_json TEXT,
      rider_id TEXT,
      anon_id TEXT,
      expires_at TEXT
    )`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS riders (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      provider_sub TEXT NOT NULL,
      real_name TEXT NOT NULL DEFAULT '',
      nickname TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (provider, provider_sub)
    )`
  ).run();
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      rider_id TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`
  ).run();
  const info = await env.DB.prepare(`PRAGMA table_info(laps)`).all();
  const names = new Set((info.results || []).map(col => col.name));
  if (!names.has('rider_id')) await env.DB.prepare(`ALTER TABLE laps ADD COLUMN rider_id TEXT`).run();
  if (!names.has('anon_id')) await env.DB.prepare(`ALTER TABLE laps ADD COLUMN anon_id TEXT`).run();
  if (!names.has('expires_at')) await env.DB.prepare(`ALTER TABLE laps ADD COLUMN expires_at TEXT`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS laps_rider ON laps (rider_id)`).run();
  await env.DB.prepare(`CREATE INDEX IF NOT EXISTS laps_anon ON laps (anon_id)`).run();
}

export async function purgeExpired(env, now = new Date()) {
  const iso = now.toISOString();
  await env.DB.prepare(
    `DELETE FROM laps WHERE expires_at IS NOT NULL AND expires_at < ?`
  ).bind(iso).run();
  await env.DB.prepare(
    `DELETE FROM sessions WHERE expires_at < ?`
  ).bind(iso).run();
}

function browserId(request) {
  const id = request.headers.get('x-efoil-browser') || '';
  return validBrowserId(id) ? id : '';
}

function publicRider(row) {
  return {
    id: row.id,
    nickname: row.nickname,
    realName: row.real_name || '',
    provider: row.provider
  };
}

async function claimBrowser(env, rider, anonId) {
  if (!validBrowserId(anonId)) return [];
  const now = new Date().toISOString();
  const rows = await env.DB.prepare(
    `SELECT id, anon_id, rider_id, expires_at FROM laps
     WHERE anon_id = ? AND rider_id IS NULL AND expires_at IS NOT NULL AND expires_at >= ?`
  ).bind(anonId, now).all();
  const ids = (rows.results || []).filter(row => claimable(row, anonId, now)).map(row => row.id);
  if (!ids.length) return [];
  await env.DB.prepare(
    `UPDATE laps
     SET rider_id = ?, nickname = ?, rider_name = ?, expires_at = NULL
     WHERE anon_id = ? AND rider_id IS NULL AND expires_at IS NOT NULL AND expires_at >= ?`
  ).bind(rider.id, rider.nickname, rider.real_name || '', anonId, now).run();
  return ids;
}

async function signInResult(env, request, rider) {
  const token = hex(32);
  await env.DB.prepare(
    `INSERT INTO sessions (token, rider_id, expires_at) VALUES (?, ?, ?)`
  ).bind(token, rider.id, sessionExpiry()).run();
  const claimed = await claimBrowser(env, rider, browserId(request));
  return { token, rider: publicRider(rider), claimed };
}

async function findRider(env, provider, sub) {
  return env.DB.prepare(
    `SELECT id, provider, provider_sub, real_name, nickname FROM riders
     WHERE provider = ? AND provider_sub = ?`
  ).bind(provider, sub).first();
}

async function createRider(env, provider, sub, realName) {
  const id = crypto.randomUUID();
  const real = cleanText(realName, 80);
  const nickname = cleanNickname(real) || 'Rider';
  await env.DB.prepare(
    `INSERT INTO riders (id, provider, provider_sub, real_name, nickname, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).bind(id, provider, sub, real, nickname, new Date().toISOString()).run();
  return findRider(env, provider, sub);
}

export async function sessionRider(request, env) {
  const token = request.headers.get('x-efoil-session') || '';
  if (!validSessionToken(token)) return null;
  const now = new Date().toISOString();
  return env.DB.prepare(
    `SELECT riders.id, riders.provider, riders.real_name, riders.nickname
     FROM sessions JOIN riders ON riders.id = sessions.rider_id
     WHERE sessions.token = ? AND sessions.expires_at >= ?`
  ).bind(token, now).first();
}

export function authConfig(request, env) {
  const host = new URL(request.url).hostname;
  return {
    dev: devLoginAllowed(host),
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    appleClientId: env.APPLE_CLIENT_ID || ''
  };
}

export async function signInDev(request, env, body) {
  const host = new URL(request.url).hostname;
  if (!devLoginAllowed(host)) return { error: 'not found', status: 404 };
  const anon = browserId(request);
  if (!anon) return { error: 'browser required', status: 400 };
  const nickname = cleanNickname(body.nickname || body.name);
  if (!nickname) return { error: 'name required', status: 400 };
  let rider = await findRider(env, 'dev', anon);
  if (!rider) rider = await createRider(env, 'dev', anon, nickname);
  else if (rider.nickname !== nickname) {
    await env.DB.prepare(`UPDATE riders SET nickname = ? WHERE id = ?`).bind(nickname, rider.id).run();
    await env.DB.prepare(`UPDATE laps SET nickname = ? WHERE rider_id = ?`).bind(nickname, rider.id).run();
    rider = { ...rider, nickname };
  }
  return { result: await signInResult(env, request, rider) };
}

export async function signInGoogle(request, env, body) {
  const clientId = env.GOOGLE_CLIENT_ID || '';
  if (!clientId) return { error: 'google sign-in is not set up', status: 503 };
  const credential = String(body.credential || '');
  let payload;
  try {
    payload = await verifyJwt(credential, await fetchJwks('https://www.googleapis.com/oauth2/v3/certs'), {
      issuerOk: googleIssuerOk,
      audience: clientId
    });
  } catch {
    return { error: 'google sign-in failed', status: 401 };
  }
  if (!payload.sub) return { error: 'google sign-in failed', status: 401 };
  let rider = await findRider(env, 'google', payload.sub);
  if (!rider) rider = await createRider(env, 'google', payload.sub, payload.name || payload.given_name || '');
  return { result: await signInResult(env, request, rider) };
}

export async function signInApple(request, env, body) {
  const clientId = env.APPLE_CLIENT_ID || '';
  if (!clientId) return { error: 'apple sign-in is not set up', status: 503 };
  const idToken = String(body.idToken || body.id_token || '');
  let payload;
  try {
    payload = await verifyJwt(idToken, await fetchJwks('https://appleid.apple.com/auth/keys'), {
      issuerOk: appleIssuerOk,
      audience: clientId
    });
  } catch {
    return { error: 'apple sign-in failed', status: 401 };
  }
  if (!payload.sub) return { error: 'apple sign-in failed', status: 401 };
  let rider = await findRider(env, 'apple', payload.sub);
  if (!rider) {
    const user = body.user && typeof body.user === 'object' ? body.user : {};
    const person = user.name && typeof user.name === 'object' ? user.name : {};
    const fromToken = [person.firstName, person.lastName].filter(Boolean).join(' ');
    rider = await createRider(env, 'apple', payload.sub, fromToken);
  }
  return { result: await signInResult(env, request, rider) };
}

export async function logout(request, env) {
  const token = request.headers.get('x-efoil-session') || '';
  if (validSessionToken(token)) {
    await env.DB.prepare(`DELETE FROM sessions WHERE token = ?`).bind(token).run();
  }
  return { ok: true };
}

export async function currentRider(request, env) {
  const rider = await sessionRider(request, env);
  if (!rider) return { error: 'unauthorized', status: 401 };
  const claimed = await claimBrowser(env, rider, browserId(request));
  return { result: { rider: publicRider(rider), claimed } };
}

export async function renameRider(request, env, body) {
  const rider = await sessionRider(request, env);
  if (!rider) return { error: 'unauthorized', status: 401 };
  const nickname = cleanNickname(body.nickname);
  if (!nickname) return { error: 'name required', status: 400 };
  await env.DB.prepare(`UPDATE riders SET nickname = ? WHERE id = ?`).bind(nickname, rider.id).run();
  await env.DB.prepare(`UPDATE laps SET nickname = ? WHERE rider_id = ?`).bind(nickname, rider.id).run();
  const rows = await env.DB.prepare(`SELECT id FROM laps WHERE rider_id = ?`).bind(rider.id).all();
  return {
    result: {
      rider: { ...publicRider(rider), nickname },
      ids: (rows.results || []).map(row => row.id)
    }
  };
}

// A signed-in lap is kept. An anonymous lap belongs to this browser for a week.
export function ownedLap(lap, rider, anonId, now = new Date()) {
  if (rider) {
    return {
      ...lap,
      nickname: rider.nickname,
      riderName: rider.real_name || lap.riderName || '',
      riderId: rider.id,
      anonId: null,
      expiresAt: null
    };
  }
  const anon = validBrowserId(anonId) ? anonId : hex(16);
  return {
    ...lap,
    riderId: null,
    anonId: anon,
    expiresAt: anonymousExpiry(now)
  };
}

function hex(bytes) {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return [...buf].map(b => b.toString(16).padStart(2, '0')).join('');
}

const keyCache = new Map();

async function fetchJwks(url) {
  const hit = keyCache.get(url);
  if (hit && Date.now() - hit.at < 60 * 60 * 1000) return hit.keys;
  const res = await fetch(url);
  if (!res.ok) throw new Error('keys');
  const keys = await res.json();
  keyCache.set(url, { at: Date.now(), keys });
  return keys;
}

function b64url(part) {
  const pad = part.replace(/-/g, '+').replace(/_/g, '/');
  const text = atob(pad + '='.repeat((4 - pad.length % 4) % 4));
  return Uint8Array.from(text, ch => ch.charCodeAt(0));
}

async function verifyJwt(token, jwks, { issuerOk, audience }) {
  const parts = String(token).split('.');
  if (parts.length !== 3) throw new Error('shape');
  const header = JSON.parse(new TextDecoder().decode(b64url(parts[0])));
  const payload = JSON.parse(new TextDecoder().decode(b64url(parts[1])));
  if (header.alg !== 'RS256') throw new Error('alg');
  if (!issuerOk(payload.iss)) throw new Error('iss');
  if (!audienceOk(payload.aud, audience)) throw new Error('aud');
  if (!tokenFresh(payload, Date.now() / 1000)) throw new Error('exp');
  const jwk = (jwks.keys || []).find(key => key.kid === header.kid);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );
  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(parts[2]), data);
  if (!ok) throw new Error('sig');
  return payload;
}
