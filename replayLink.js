////////////////////////////////////////////////////////////
// replayLink.js — a replay as a link, and back.
//
//   ?track=<course>&replay=<lap>.<lap>…&on=<n>&cam=<view>&eye=<behind>,<height>,<round>&path=1
//
// `replay` names the laps on the leaderboard. They are fetched again when the link
// is opened, so a lap that was deleted or withdrawn is simply not in it. `on` is
// the rider in focus, counted from 1, `cam` the view (left out for chase), `eye`
// a chase camera moved by hand: metres behind and up, and degrees round the board.
// `path` is there when the racing line on the water was shown.
//
// Lap ids are packed, so the QR code stays coarse enough to scan off a phone.
////////////////////////////////////////////////////////////

import { CAST_MAX } from './replayCast.js';

export const SIM_ADDRESS = 'https://sim.efoil.racing/';
export const LINK_VIEWS = ['chase', 'padlock', 'buoy', 'race', 'km1', 'km5'];
const PARAMS = ['replay', 'on', 'cam', 'eye', 'path'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const hexToText = hex => btoa(String.fromCharCode(...hex.match(/../g).map(h => parseInt(h, 16))))
  .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const textToHex = text => Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')),
  c => c.charCodeAt(0).toString(16).padStart(2, '0')).join('');

/** A lap's id in the link, or null for a lap that isn't on the leaderboard. */
export function packLap(id) {
  const s = String(id || '');
  if (UUID.test(s)) return 'u' + hexToText(s.replace(/-/g, ''));
  // A lap ridden on the water, from the app.
  const ref = s.startsWith('app:') ? s.slice(4) : '';
  if (/^([0-9a-f]{2})+$/.test(ref)) return 'a' + hexToText(ref);
  if (/^[\w-]+$/.test(ref)) return 'r' + ref;
  // Saved where the browser makes no such ids, on a page without https.
  if (/^[\w-]+$/.test(s)) return 's' + s;
  return null;
}

export function unpackLap(text) {
  const body = String(text || '').slice(1);
  if (!/^[\w-]+$/.test(body)) return null;
  try {
    if (text[0] === 'r') return 'app:' + body;
    if (text[0] === 's') return body;
    const hex = textToHex(body);
    if (text[0] === 'a') return 'app:' + hex;
    if (text[0] === 'u' && hex.length === 32) return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  } catch { /* not one of ours */ }
  return null;
}

const round = (v, by) => String(Math.round(v * by) / by);

/**
 * The link for a replay: `track` is the course's key, `laps` their ids, `on` the id of
 * the one in focus, `view` one of LINK_VIEWS, `eye` { behindM, heightM, orbit } or
 * null, `path` whether the racing line shows. Null when no lap in it can be found again.
 */
export function replayLink({ base = SIM_ADDRESS, track, laps, on, view = 'chase', eye = null, path = false }) {
  const ids = laps.filter(id => packLap(id)).slice(0, CAST_MAX);
  if (!track || !ids.length) return null;
  const parts = [`track=${encodeURIComponent(track)}`, `replay=${ids.map(packLap).join('.')}`];
  if (ids.length > 1 && ids.includes(on)) parts.push(`on=${ids.indexOf(on) + 1}`);
  if (view !== 'chase' && LINK_VIEWS.includes(view)) parts.push(`cam=${view}`);
  if (view === 'chase' && eye) {
    parts.push(`eye=${round(eye.behindM, 10)},${round(eye.heightM, 10)},${round(eye.orbit * 180 / Math.PI, 1)}`);
  }
  if (path) parts.push('path=1');
  return `${base}?${parts.join('&')}`;
}

/** What a link asks for: { track, laps, on, view, eye, path }, or null when it is no replay. */
export function readReplayLink(search) {
  const params = new URLSearchParams(search);
  const track = params.get('track');
  const laps = [...new Set((params.get('replay') || '').split('.').map(unpackLap).filter(Boolean))].slice(0, CAST_MAX);
  if (!track || !laps.length) return null;
  const view = LINK_VIEWS.includes(params.get('cam')) ? params.get('cam') : 'chase';
  const eye = (params.get('eye') || '').split(',').map(v => (v.trim() ? Number(v) : NaN));
  return {
    track, laps, view,
    path: params.get('path') === '1',
    on: laps[Number(params.get('on')) - 1] || null,
    eye: view === 'chase' && eye.length === 3 && eye.every(Number.isFinite)
      ? { behindM: eye[0], heightM: eye[1], orbit: eye[2] * Math.PI / 180 } : null
  };
}

/** The same address without the replay, for when it is left. */
export function withoutReplay(href) {
  const url = new URL(href);
  for (const p of PARAMS) url.searchParams.delete(p);
  return url;
}
