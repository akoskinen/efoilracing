////////////////////////////////////////////////////////////
// eFoil Racing board: laps and tracks on Cloudflare D1.
//
// GET  /tracks
// GET  /tracks/:key
// PUT  /tracks/:key          Authorization: Bearer $WRITE_TOKEN
// GET  /laps?track=&kind=&brand=&from=&verified=&most=
// GET  /laps/:id             includes the ghost, when one was stored
// POST /laps                 public. A repeat of the same id is ignored.
// POST /laps/keep            { ids: [] } laps in a shared replay, never cleared away
// POST /names                { name, guest } the name this guest would get
// DELETE /laps               Authorization: Bearer $WRITE_TOKEN  { ids: [] }
//
// A guest keeps their fastest lap of each course and season, and slower ones for
// a week (tidyGuest). Nobody else's laps are ever cleared away. What the
// leaderboard shows of them is in lapRules.js.
////////////////////////////////////////////////////////////

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-allow-methods': 'GET, POST, PUT, DELETE, OPTIONS'
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS }
  });
}

function canWrite(request, env) {
  const token = env.WRITE_TOKEN || '';
  if (!token) return false;
  return request.headers.get('authorization') === `Bearer ${token}`;
}

function validKey(key) {
  return typeof key === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(key);
}

function validId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_.:-]{8,80}$/.test(id);
}

// What makes two names the same one. A copy of the one in lapRules.js.
function nameKey(name) {
  return String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

// A browser's own random number, kept only as a hash, so that nobody can take a
// guest's name with what is in the database.
async function guestHash(guest) {
  if (typeof guest !== 'string' || !/^[a-f0-9-]{32,36}$/.test(guest)) return null;
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(guest));
  return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const MAX_NAME = 24;
// The owner of a name that belongs to a rider of the eFoil Racing app.
const APP = 'app';
const WEEK_MS = 7 * 24 * 3600 * 1000;

/** `name` if it is this guest's or nobody's yet, else the first of "name 2", "name 3" that is. */
async function freeName(name, owner, env) {
  const numbered = /^(.*\S) ([1-9]\d{0,3})$/.exec(name);
  const stem = numbered ? numbered[1] : name;
  const rows = await env.DB.prepare('SELECT key, owner FROM names WHERE key = ? OR (key >= ? AND key < ?)')
    // Every "stem " followed by something: "!" comes right after the space.
    .bind(nameKey(name), nameKey(stem) + ' ', nameKey(stem) + '!').all();
  const owners = new Map((rows.results || []).map(row => [row.key, row.owner]));
  const mine = text => !owners.has(nameKey(text)) || owners.get(nameKey(text)) === owner;
  if (mine(name)) return name;
  for (let n = numbered ? Number(numbered[2]) + 1 : 2; ; n++) {
    const text = `${stem.slice(0, MAX_NAME - 1 - String(n).length).trimEnd()} ${n}`;
    // A long stem is cut, and its key is then outside the list above.
    if (stem.length + 1 + String(n).length > MAX_NAME) {
      const row = await env.DB.prepare('SELECT owner FROM names WHERE key = ?').bind(nameKey(text)).first();
      if (row) owners.set(nameKey(text), row.owner);
    }
    if (mine(text)) return text;
  }
}

/** Gives the guest the name, or the next one free, and says which. */
async function claimName(name, owner, env) {
  for (let tries = 0; tries < 5; tries++) {
    const text = await freeName(name, owner, env);
    await env.DB.prepare('INSERT INTO names (key, owner) VALUES (?, ?) ON CONFLICT(key) DO NOTHING').bind(nameKey(text), owner).run();
    const row = await env.DB.prepare('SELECT owner FROM names WHERE key = ?').bind(nameKey(text)).first();
    // Somebody else may have been quicker by a moment.
    if (row && row.owner === owner) return text;
  }
  throw new Error('no name');
}

/**
 * Clears away the laps a guest no longer needs on a course: those with a faster one of the
 * same season that is newer, and after a week every one but the season's fastest.
 */
async function tidyGuest(lap, owner, env) {
  await env.DB.prepare(
    `DELETE FROM laps
     WHERE track_key = ? AND rider_id = ? AND name_key = ? AND kind = 'sim' AND verified = 0 AND shared = 0
       AND EXISTS (
         SELECT 1 FROM laps AS b
         WHERE b.track_key = laps.track_key AND b.rider_id = laps.rider_id AND b.name_key = laps.name_key
           AND b.kind = 'sim' AND b.verified = 0
           AND substr(b.ridden_at, 1, 4) = substr(laps.ridden_at, 1, 4)
           AND (b.time_s < laps.time_s OR (b.time_s = laps.time_s AND b.id < laps.id))
           AND (b.ridden_at >= laps.ridden_at OR laps.ridden_at < ?)
       )`
  ).bind(lap.trackKey, owner, nameKey(lap.nickname), new Date(Date.now() - WEEK_MS).toISOString()).run();
}

function lapRow(row, withGhost) {
  const lap = {
    id: row.id,
    trackKey: row.track_key,
    nickname: row.nickname,
    time: row.time_s,
    distance: row.distance_m || 0,
    date: row.ridden_at,
    kind: row.kind,
    brand: row.brand,
    board: row.board,
    riderName: row.rider_name || '',
    topKmh: row.top_kmh || 0,
    country: row.country || '',
    setup: row.setup || '',
    colour: row.colour || '',
    // Ridden by someone signed in with the eFoil Racing app, as the page says.
    verified: !!row.verified,
    hasGhost: !!(row.ghost_json || row.has_ghost)
  };
  if (withGhost && row.ghost_json) {
    try { lap.ghostData = JSON.parse(row.ghost_json); } catch { lap.ghostData = null; }
  }
  return lap;
}

function cleanLap(body) {
  const time = Number(body.time);
  const nickname = String(body.nickname || '').trim().replace(/\s+/g, ' ').slice(0, MAX_NAME).trim();
  const kind = body.kind === 'real' ? 'real' : body.kind === 'sim' ? 'sim' : '';
  const date = new Date(body.date || Date.now());
  if (!validId(body.id)) return { error: 'bad id' };
  if (!validKey(body.trackKey)) return { error: 'bad track' };
  if (!nickname) return { error: 'name required' };
  if (!kind) return { error: 'kind must be real or sim' };
  if (!Number.isFinite(time) || time <= 0 || time > 6 * 3600) return { error: 'bad time' };
  if (Number.isNaN(date.getTime())) return { error: 'bad date' };
  // A clock that runs ahead would keep a lap new for ever.
  if (date.getTime() > Date.now()) date.setTime(Date.now());
  const brand = String(body.brand || '').trim().slice(0, 40);
  const board = String(body.board || '').trim().slice(0, 40);
  if (!brand || !board) return { error: 'brand and board required' };
  let ghost = null;
  if (Array.isArray(body.ghostData) && body.ghostData.length > 1) {
    const text = JSON.stringify(body.ghostData);
    if (text.length > 500000) return { error: 'ghost too large' };
    ghost = text;
  }
  const topKmh = Number(body.topKmh);
  const country = String(body.country || '').trim().toUpperCase();
  const setup = String(body.setup || '');
  const colour = String(body.colour || '');
  return {
    lap: {
      id: body.id,
      trackKey: body.trackKey,
      nickname,
      time,
      distance: Number(body.distance) || 0,
      date: date.toISOString(),
      kind,
      brand,
      board,
      riderName: String(body.riderName || '').slice(0, 40),
      topKmh: Number.isFinite(topKmh) && topKmh > 0 && topKmh < 200 ? topKmh : null,
      country: /^[A-Z]{2}$/.test(country) ? country : null,
      // The ids of its front wing, back wing and propeller.
      setup: /^[a-z0-9]{1,20}(\/[a-z0-9]{1,20}){2}$/.test(setup) ? setup : null,
      colour: /^[a-z0-9]{1,20}$/.test(colour) ? colour : null,
      verified: body.verified === true && kind === 'sim',
      ghost
    }
  };
}

async function getLaps(url, env) {
  const track = url.searchParams.get('track') || '';
  if (!validKey(track)) return json({ error: 'bad track' }, 400);
  const kind = url.searchParams.get('kind') || '';
  const brand = url.searchParams.get('brand') || '';
  const from = url.searchParams.get('from') || '';
  if (kind && kind !== 'real' && kind !== 'sim') return json({ error: 'bad kind' }, 400);
  if (from && Number.isNaN(new Date(from).getTime())) return json({ error: 'bad from' }, 400);

  const verified = url.searchParams.get('verified') === '1' ? 1 : 0;
  // At most this many of each rider, or one who rides a lot leaves no room for the others.
  const most = Number(url.searchParams.get('most')) || 0;

  const rows = await env.DB.prepare(
    `SELECT * FROM (
       SELECT id, track_key, nickname, time_s, distance_m, ridden_at, kind, brand, board, rider_name,
              top_kmh, country, setup, colour, verified,
              (ghost_json IS NOT NULL AND ghost_json != '') AS has_ghost,
              ROW_NUMBER() OVER (PARTITION BY kind, COALESCE(name_key, id) ORDER BY time_s, id) AS nth
       FROM laps
       WHERE track_key = ?
         AND (? = '' OR kind = ?)
         AND (? = '' OR brand = ?)
         AND (? = '' OR ridden_at >= ?)
         AND verified >= ?
     )
     WHERE ? = 0 OR nth <= ?
     ORDER BY time_s ASC
     LIMIT 500`
  ).bind(track, kind, kind, brand, brand, from, from, verified, most, most).all();

  const brands = await env.DB.prepare(
    `SELECT DISTINCT brand FROM laps WHERE track_key = ? ORDER BY brand`
  ).bind(track).all();

  return json({
    laps: (rows.results || []).map(row => lapRow(row, false)),
    brands: (brands.results || []).map(row => row.brand)
  });
}

async function getLap(id, env) {
  if (!validId(id)) return json({ error: 'bad id' }, 400);
  const row = await env.DB.prepare(
    `SELECT id, track_key, nickname, time_s, distance_m, ridden_at, kind, brand, board, rider_name,
            top_kmh, country, setup, colour, verified, ghost_json
     FROM laps WHERE id = ?`
  ).bind(id).first();
  if (!row) return json({ error: 'not found' }, 404);
  return json({ lap: lapRow(row, true) });
}

async function postLap(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const cleaned = cleanLap(body || {});
  if (cleaned.error) return json({ error: cleaned.error }, 400);
  const lap = cleaned.lap;
  // A page from before guests had names sends neither. Its laps are kept as they come.
  const owner = lap.verified ? APP : lap.kind === 'sim' ? await guestHash(body.guest) : null;
  const known = owner && await env.DB.prepare('SELECT nickname FROM laps WHERE id = ?').bind(lap.id).first();
  // Sent again because the answer was lost.
  if (known) return json({ ok: true, id: lap.id, nickname: known.nickname });
  if (owner === APP) {
    await env.DB.prepare('INSERT INTO names (key, owner) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET owner = excluded.owner')
      .bind(nameKey(lap.nickname), APP).run();
  } else if (owner) {
    lap.nickname = await claimName(lap.nickname, owner, env);
  }
  await env.DB.prepare(
    `INSERT INTO laps (id, track_key, nickname, time_s, distance_m, ridden_at, kind, brand, board, rider_name,
                       top_kmh, country, setup, colour, ghost_json, name_key, rider_id, verified)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO NOTHING`
  ).bind(
    lap.id, lap.trackKey, lap.nickname, lap.time, lap.distance, lap.date,
    lap.kind, lap.brand, lap.board, lap.riderName, lap.topKmh, lap.country, lap.setup, lap.colour, lap.ghost,
    nameKey(lap.nickname), owner, lap.verified ? 1 : 0
  ).run();
  if (owner && owner !== APP) await tidyGuest(lap, owner, env);
  return json({ ok: true, id: lap.id, nickname: lap.nickname });
}

async function postName(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const name = String(body?.name || '').trim().replace(/\s+/g, ' ').slice(0, MAX_NAME).trim();
  const owner = await guestHash(body?.guest);
  if (!name || !owner) return json({ error: 'name and guest required' }, 400);
  const free = await freeName(name, owner, env);
  return json({ name: free, taken: free !== name });
}

async function keepLaps(request, env) {
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const ids = [...new Set((Array.isArray(body?.ids) ? body.ids : []).filter(validId))].slice(0, 20);
  if (!ids.length) return json({ error: 'no ids' }, 400);
  await env.DB.prepare(`UPDATE laps SET shared = 1 WHERE id IN (${ids.map(() => '?').join(', ')})`).bind(...ids).run();
  return json({ ok: true });
}

async function deleteLaps(request, env) {
  if (!canWrite(request, env)) return json({ error: 'unauthorized' }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const ids = [...new Set((Array.isArray(body.ids) ? body.ids : []).filter(validId))];
  if (!ids.length) return json({ error: 'no ids' }, 400);
  if (ids.length > 100) return json({ error: 'too many' }, 400);
  const result = await env.DB.prepare(
    `DELETE FROM laps WHERE id IN (${ids.map(() => '?').join(', ')})`
  ).bind(...ids).run();
  return json({ ok: true, deleted: result.meta?.changes ?? ids.length });
}

async function getTracks(env) {
  const rows = await env.DB.prepare(
    `SELECT key, name, updated_at FROM tracks ORDER BY name`
  ).all();
  return json({
    tracks: (rows.results || []).map(row => ({
      key: row.key,
      name: row.name,
      updatedAt: row.updated_at
    }))
  });
}

async function getTrack(key, env) {
  if (!validKey(key)) return json({ error: 'bad track' }, 400);
  const row = await env.DB.prepare(
    `SELECT key, name, json, updated_at FROM tracks WHERE key = ?`
  ).bind(key).first();
  if (!row) return json({ error: 'not found' }, 404);
  let track = null;
  try { track = JSON.parse(row.json); } catch { track = null; }
  return json({ key: row.key, name: row.name, updatedAt: row.updated_at, track });
}

async function putTrack(key, request, env) {
  if (!canWrite(request, env)) return json({ error: 'unauthorized' }, 401);
  if (!validKey(key)) return json({ error: 'bad track' }, 400);
  let body;
  try { body = await request.json(); } catch { return json({ error: 'bad json' }, 400); }
  const text = JSON.stringify(body || {});
  if (text.length > 500000) return json({ error: 'too large' }, 413);
  const name = String((body && body.name) || key).trim().slice(0, 80) || key;
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO tracks (key, name, json, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET name = excluded.name, json = excluded.json, updated_at = excluded.updated_at`
  ).bind(key, name, text, now).run();
  return json({ ok: true, key });
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';
    try {
      if (path === '/tracks' && request.method === 'GET') return await getTracks(env);
      if (path.startsWith('/tracks/') && request.method === 'GET') {
        return await getTrack(decodeURIComponent(path.slice('/tracks/'.length)), env);
      }
      if (path.startsWith('/tracks/') && request.method === 'PUT') {
        return await putTrack(decodeURIComponent(path.slice('/tracks/'.length)), request, env);
      }
      if (path === '/laps' && request.method === 'GET') return await getLaps(url, env);
      if (path === '/laps' && request.method === 'POST') return await postLap(request, env);
      if (path === '/laps/keep' && request.method === 'POST') return await keepLaps(request, env);
      if (path === '/names' && request.method === 'POST') return await postName(request, env);
      if (path === '/laps' && request.method === 'DELETE') return await deleteLaps(request, env);
      if (path.startsWith('/laps/') && request.method === 'GET') {
        return await getLap(decodeURIComponent(path.slice('/laps/'.length)), env);
      }
      return json({ error: 'not found' }, 404);
    } catch (err) {
      return json({ error: 'board unavailable' }, 500);
    }
  }
};
