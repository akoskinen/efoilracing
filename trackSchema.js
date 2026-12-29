////////////////////////////////////////////////////////////
// trackSchema.js
////////////////////////////////////////////////////////////
// Declarative track format shared by the simulator (engine.js)
// and the Track Designer (designer.js).
//
// All coordinates are in TRACK METERS (y grows "up" on screen).
//
// Declarative track shape:
// {
//   schemaVersion: 3,
//   name, author, notes,
//   startTechnique: { timetrial, elimination, notes },  // optional briefing copy
//   scale: 4,                          // meters -> pixels in the simulator
//   buoyColorScheme: 'nautical'|'league',  // turn-buoy paint by pass side
//   buoys: [{ x, y, type: 'turn'|'marker', rounding: 'left'|'right'|'neutral',
//             apexRadius, optimalSpeed }],
//   visits: [{ buoy: 0, side: 'left'|'right'|'neutral'|'360-left'|'360-right' }],
//             buoy = index into buoys; side = path on that side, either side, or 360 wrap.
//   gate: {
//     sameStartFinish: true,
//     directional: false,              // ALL crossings must match `direction`
//     directionalFinish: false,        // only finish crossings must match
//     direction: { x: 1, y: 0 },       // required crossing direction (meters)
//     start:  { x1, y1, x2, y2 },      // meters
//     finish: { x1, y1, x2, y2 }       // meters, used when !sameStartFinish
//   },
//   startPosition: { x, y, headingDeg }, // headingDeg: 0 = +x, 90 = +y (up)
//   geo: {                               // optional real-world anchor
//     origin: { lat, lng },              // lat/lng of track meters (0,0)
//     rotationDeg: 0                     // CCW rotation of the +x axis from East
//   }
// }
// Share URLs omit racingLines, notes, and startTechnique so the link
// fits a QR code and WhatsApp. Drafts and JSON export keep the full track.
////////////////////////////////////////////////////////////

import { fetchTrackLibrary } from './cloud.js';

export const TRACK_SCHEMA_VERSION = 3;
export const DRAFT_STORAGE_KEY = 'efoil_track_draft';
// A draft with unsaved work that something else was opened over.
export const DRAFT_ASIDE_KEY = 'efoil_track_draft_aside';
export const LINE_CAPTURE_KEY = 'efoil_line_capture';
export const LINE_RECORD_META_KEY = 'efoil_line_record_meta';

// Palette for multiple circuits on one venue (Munich-style heat formats).
export const RACING_LINE_COLORS = ['#00e5ff', '#ff6bcb', '#ffd54a', '#7cfc00', '#ff7043'];

function lz() {
  const g = (typeof window !== 'undefined') ? window.LZString : null;
  if (!g) throw new Error('lz-string library not loaded (lib/lz-string.min.js)');
  return g;
}

export function isDeclarativeTrack(track) {
  return !!(track && track.gate);
}

/**
 * Which side of the buoy the rider passes.
 * Right = path on the buoy's right; Left = path on the buoy's left.
 * Neutral = either side. Legacy port = path on the right; starboard = left.
 */
export function normalizeRounding(rounding) {
  if (rounding === 'right' || rounding === 'port') return 'right';
  if (rounding === 'left' || rounding === 'starboard') return 'left';
  if (rounding === 'neutral') return 'neutral';
  return 'left';
}

export function normalizePassSide(side) {
  if (side === '360-left') return '360-left';
  if (side === '360-right' || side === '360' || side === 'full') return '360-right';
  if (side === 'neutral' || side === 'either') return 'neutral';
  return normalizeRounding(side);
}

export function is360Pass(side) {
  const s = normalizePassSide(side);
  return s === '360-left' || s === '360-right';
}

export function passSideLabel(side) {
  const s = normalizePassSide(side);
  if (s === '360-left') return '360° Left';
  if (s === '360-right') return '360° Right';
  if (s === 'neutral') return 'Neutral';
  return s === 'right' ? 'Right' : 'Left';
}

export function flipPassSide(side) {
  const s = normalizePassSide(side);
  if (s === 'neutral') return 'neutral';
  if (s === '360-right') return '360-left';
  if (s === '360-left') return '360-right';
  return s === 'right' ? 'left' : 'right';
}

/** Persist left/right/neutral; 360 visits keep a left/right rounding fallback. */
export function storedRounding(side) {
  const s = normalizePassSide(side);
  return is360Pass(s) ? 'right' : s;
}

export const BUOY_COLOR_SCHEMES = {
  nautical: {
    left: '#2e7d32',
    right: '#c62828',
    neutral: '#ffd54a',
    '360': '#1565c0'
  },
  league: {
    left: '#ff8c00',
    right: '#ffffff',
    neutral: '#ffd54a',
    '360': '#1565c0'
  }
};
export const MARKER_BUOY_FILL = '#FF8800';

export function normalizeBuoyColorScheme(scheme) {
  return scheme === 'league' ? 'league' : 'nautical';
}

export function passSideColorKey(side) {
  const s = normalizePassSide(side);
  if (is360Pass(s)) return '360';
  if (s === 'neutral') return 'neutral';
  return s === 'right' ? 'right' : 'left';
}

/** Color role for a physical turn buoy: any 360 visit wins, else the first visit. */
export function buoyColorSide(track, buoyIndex) {
  const visits = (track?.visits || []).filter(v => v.buoy === buoyIndex);
  const spin = visits.find(v => is360Pass(v.side));
  if (spin) return normalizePassSide(spin.side);
  if (visits.length) return normalizePassSide(visits[0].side);
  const rounding = track?.buoys?.[buoyIndex]?.rounding;
  return rounding ? normalizePassSide(rounding) : 'left';
}

export function turnBuoyPaint(scheme, side) {
  const name = normalizeBuoyColorScheme(scheme);
  const key = passSideColorKey(side);
  const fill = BUOY_COLOR_SCHEMES[name][key];
  const light = key === 'neutral' || (name === 'league' && key === 'right');
  return {
    fill,
    stroke: light ? '#222' : '#fff',
    label: light ? '#222' : '#fff'
  };
}

/** 1-based number among turn buoys (markers skipped). Placement order, not course order. */
export function physicalBuoyNumber(track, buoyIndex) {
  let n = 0;
  for (let i = 0; i <= buoyIndex; i++) {
    if (track.buoys[i] && track.buoys[i].type !== 'marker') n += 1;
  }
  return n;
}

/** 1-based course-order visits that use this physical buoy. */
export function visitNumbersForBuoy(track, buoyIndex) {
  return (track?.visits || [])
    .map((v, i) => v.buoy === buoyIndex ? i + 1 : null)
    .filter(n => n != null);
}

/** Number painted on the mark: first visit in course order. Extra visits keep this id. */
export function firstVisitNumber(track, buoyIndex) {
  const nums = visitNumbersForBuoy(track, buoyIndex);
  return nums[0] ?? physicalBuoyNumber(track, buoyIndex);
}

export function ensureVisits(track) {
  if (!track || !Array.isArray(track.buoys)) return track;
  const valid = v =>
    v && Number.isInteger(v.buoy) && track.buoys[v.buoy] &&
    track.buoys[v.buoy].type !== 'marker';
  if (!Array.isArray(track.visits)) {
    track.visits = [];
    track.buoys.forEach((b, i) => {
      if (b.type === 'marker') return;
      track.visits.push({ buoy: i, side: normalizePassSide(b.rounding) });
    });
  } else {
    track.visits = track.visits.filter(valid).map(v => ({
      buoy: v.buoy,
      side: normalizePassSide(v.side || track.buoys[v.buoy].rounding)
    }));
  }
  return track;
}

/** v1 stored leave-to-port/starboard as left/right; invert those to path-side. */
export function migrateTrackSchema(track) {
  if (!track || typeof track !== 'object') return track;
  const v = Number(track.schemaVersion) || 1;
  if (v < 2) {
    (track.buoys || []).forEach(b => {
      if (b.type === 'marker') return;
      if (b.rounding === 'port') b.rounding = 'right';
      else if (b.rounding === 'starboard') b.rounding = 'left';
      else b.rounding = b.rounding === 'right' ? 'left' : 'right';
    });
  }
  ensureVisits(track);
  track.schemaVersion = TRACK_SCHEMA_VERSION;
  ensureStartTechnique(track);
  return track;
}

// --- Geo anchoring (WGS84 / Web Mercator, matching Leaflet & Esri tiles) ---
export const WGS84_RADIUS = 6378137.0;
const WGS84_CIRCUMFERENCE = 2 * Math.PI * WGS84_RADIUS;
const M_PER_DEG_LAT = WGS84_CIRCUMFERENCE / 360; // ~111319.49 m

export function hasGeo(track) {
  return !!(track && track.geo && track.geo.origin &&
    Number.isFinite(track.geo.origin.lat) && Number.isFinite(track.geo.origin.lng));
}

export function metersToLatLng(geo, x, y) {
  const r = ((geo.rotationDeg || 0) * Math.PI) / 180;
  const east = x * Math.cos(r) - y * Math.sin(r);
  const north = x * Math.sin(r) + y * Math.cos(r);
  const lat = geo.origin.lat + north / M_PER_DEG_LAT;
  const lng = geo.origin.lng + east / (M_PER_DEG_LAT * Math.cos(geo.origin.lat * Math.PI / 180));
  return { lat, lng };
}

export function latLngToMeters(geo, lat, lng) {
  const north = (lat - geo.origin.lat) * M_PER_DEG_LAT;
  const east = (lng - geo.origin.lng) * M_PER_DEG_LAT * Math.cos(geo.origin.lat * Math.PI / 180);
  const r = (-(geo.rotationDeg || 0) * Math.PI) / 180;
  return {
    x: east * Math.cos(r) - north * Math.sin(r),
    y: east * Math.sin(r) + north * Math.cos(r)
  };
}

// Web-mercator world pixel coordinates at a given tile zoom (256px tiles).
export function latLngToWorldPx(lat, lng, zoom) {
  const scale = 256 * Math.pow(2, zoom);
  const sinLat = Math.sin(lat * Math.PI / 180);
  return {
    x: (lng + 180) / 360 * scale,
    y: (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale
  };
}

/**
 * World pixels to a real metre, on every course and in every window. Riding,
 * the board, the waves, the hills and the camera all measure by this one.
 */
export const WORLD_PX_PER_M = 4;

/**
 * Mercator pixels to the game's world, with `at` (course metres) as its zero.
 * The window has no say in it. It only changes what the camera shows.
 */
export function courseTransform(geo, at = { x: 0, y: 0 }) {
  // Photos of about a quarter metre a pixel.
  const mpp = Math.cos(geo.origin.lat * Math.PI / 180) * 156543.03392;
  const zoom = Math.max(12, Math.min(19, Math.round(Math.log2(mpp * WORLD_PX_PER_M))));
  const merc = (x, y) => {
    const ll = metersToLatLng(geo, x, y);
    return latLngToWorldPx(ll.lat, ll.lng, zoom);
  };
  const a = merc(0, 0);
  const b = merc(100, 0);
  const scale = WORLD_PX_PER_M * 100 / Math.hypot(b.x - a.x, b.y - a.y);
  const zero = merc(at.x, at.y);
  return { zoom, scale, offsetX: -zero.x * scale, offsetY: -zero.y * scale };
}

export function worldPxToLatLng(wx, wy, zoom) {
  const scale = 256 * Math.pow(2, zoom);
  const lng = wx / scale * 360 - 180;
  const n = Math.PI - 2 * Math.PI * wy / scale;
  const lat = 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

export function metersPerPixel(lat, zoom) {
  return Math.cos(lat * Math.PI / 180) * WGS84_CIRCUMFERENCE / (256 * Math.pow(2, zoom));
}

export function haversineMeters(a, b) {
  const toR = d => d * Math.PI / 180;
  const dLat = toR(b.lat - a.lat);
  const dLng = toR(b.lng - a.lng);
  const s = Math.sin(dLat / 2) ** 2 +
    Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * WGS84_RADIUS * Math.asin(Math.sqrt(s));
}

// Ground distance between two track-meter points on a geo-anchored track.
export function groundDistanceMeters(geo, ax, ay, bx, by) {
  return haversineMeters(
    metersToLatLng(geo, ax, ay),
    metersToLatLng(geo, bx, by)
  );
}

export function createDefaultTrack(name = 'New Track') {
  return {
    schemaVersion: TRACK_SCHEMA_VERSION,
    name,
    author: '',
    notes: '',
    scale: 4,
    buoyColorScheme: 'nautical',
    buoys: [
      { x: 150, y: 30,  type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 },
      { x: 150, y: 110, type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 },
      { x: 10,  y: 110, type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 },
      { x: 10,  y: 30,  type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 }
    ],
    visits: [
      { buoy: 0, side: 'right' },
      { buoy: 1, side: 'right' },
      { buoy: 2, side: 'right' },
      { buoy: 3, side: 'right' }
    ],
    gate: {
      sameStartFinish: true,
      directional: false,
      directionalFinish: false,
      direction: { x: 1, y: 0 },
      start: { x1: 80, y1: 10, x2: 80, y2: 50 },
      finish: null
    },
    startPosition: { x: 50, y: 30, headingDeg: 0 }
  };
}

/**
 * Official Speedtrack triangle in track meters.
 * Legs: #1→#2 70 m, #2→#3 55 m, #3→#1 105 m.
 * Pass side: #1 right, #2 left, #3 right, then #2 right and #1 right on the return.
 * Timing line sits at buoy #1, parallel to #2→#3.
 */
export function createOfficialSpeedtrack() {
  const d12 = 70;
  const d23 = 55;
  const d31 = 105;
  const cosA = (d31 * d31 + d12 * d12 - d23 * d23) / (2 * d31 * d12);
  const angleA = Math.acos(Math.min(1, Math.max(-1, cosA)));

  // #1 at origin, #2 along +y, #3 to the right (+x) of the 1→2 heading.
  const b1 = { x: 0, y: 0 };
  const b2 = { x: 0, y: d12 };
  const b3 = { x: d31 * Math.sin(angleA), y: d31 * Math.cos(angleA) };

  // Gate: one end on buoy #1, other end along the #2→#3 heading (same angle).
  const v23x = b3.x - b2.x;
  const v23y = b3.y - b2.y;
  const len23 = Math.hypot(v23x, v23y) || 1;
  const ux = v23x / len23;
  const uy = v23y / len23;
  const gateLen = 47;

  const ox = 80;
  const oy = 50;
  const r2 = v => Math.round(v * 100) / 100;
  const move = p => ({ x: r2(p.x + ox), y: r2(p.y + oy) });
  const p1 = move(b1);
  const p2 = move(b2);
  const p3 = move(b3);

  return {
    schemaVersion: TRACK_SCHEMA_VERSION,
    name: 'Official Speedtrack',
    author: '',
    notes:
      'Official Speedtrack — 70 / 55 / 105 m triangle. ' +
      'Pass #1 on the right, #2 on the left, #3 on the right, then #2 and #1 on the right returning. ' +
      'Timing line at #1, parallel to #2–#3. ' +
      'Theoretical line ~325 m, target lap ~30 s @ ~39 km/h.',
    scale: 4,
    buoyColorScheme: 'nautical',
    buoys: [
      { x: p1.x, y: p1.y, type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 },
      { x: p2.x, y: p2.y, type: 'turn', rounding: 'left', apexRadius: 40, optimalSpeed: 30 },
      { x: p3.x, y: p3.y, type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 }
    ],
    visits: [
      { buoy: 0, side: 'right' },
      { buoy: 1, side: 'left' },
      { buoy: 2, side: 'right' },
      { buoy: 1, side: 'right' },
      { buoy: 0, side: 'right' }
    ],
    gate: {
      sameStartFinish: true,
      directional: false,
      directionalFinish: false,
      // Cross heading along #1→#2 into the course
      direction: { x: 0, y: 1 },
      start: {
        x1: p1.x,
        y1: p1.y,
        x2: r2(b1.x + ux * gateLen + ox),
        y2: r2(b1.y + uy * gateLen + oy)
      },
      finish: null
    },
    startPosition: {
      x: r2(b1.x + ox),
      y: r2(b1.y - 45 + oy),
      headingDeg: 90
    }
  };
}

/** Mirror layout across a vertical axis through the bbox center; swap left/right pass side. */
export function flipTrackLayout(track) {
  const b = trackBBox(track);
  const cx = b ? (b.minX + b.maxX) / 2 : 0;
  const fx = x => 2 * cx - x;
  const flipPt = p => p && Number.isFinite(p.x) ? { ...p, x: fx(p.x) } : p;
  const flipSeg = s => isSegment(s)
    ? { ...s, x1: fx(s.x1), x2: fx(s.x2) }
    : s;

  (track.buoys || []).forEach(buoy => {
    buoy.x = fx(buoy.x);
    if (buoy.type !== 'marker') {
      buoy.rounding = storedRounding(flipPassSide(buoy.rounding));
    }
  });
  (track.visits || []).forEach(v => {
    v.side = flipPassSide(v.side);
  });
  if (track.gate) {
    track.gate.start = flipSeg(track.gate.start);
    track.gate.finish = flipSeg(track.gate.finish);
    if (track.gate.direction && Number.isFinite(track.gate.direction.x)) {
      track.gate.direction = { x: -track.gate.direction.x, y: track.gate.direction.y };
    }
  }
  if (track.startPosition && Number.isFinite(track.startPosition.x)) {
    track.startPosition.x = fx(track.startPosition.x);
    if (Number.isFinite(track.startPosition.headingDeg)) {
      track.startPosition.headingDeg = ((180 - track.startPosition.headingDeg + 540) % 360) - 180;
    }
  }
  (track.racingLines || []).forEach(line => {
    if (Array.isArray(line.points)) {
      line.points = line.points.map(p => flipPt(p));
    }
    if (line.ghost?.frames) {
      line.ghost.frames = line.ghost.frames.map(f => ({ ...f, x: fx(f.x) }));
    }
  });
  return track;
}

export const BUILTIN_TRACK_PRESETS = [
  {
    id: 'official-speedtrack',
    name: 'Official Speedtrack',
    builtin: true,
    meta: '70·55·105 m',
    create: createOfficialSpeedtrack
  }
];

export const TRACK_PRESETS_STORAGE_KEY = 'efoil_track_presets_v1';

function newPresetId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** ISO 3166-1 alpha-2 → regional-indicator flag emoji (FI → 🇫🇮). */
export function countryFlagEmoji(iso2) {
  const cc = String(iso2 || '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return '';
  return String.fromCodePoint(
    0x1F1E6 + cc.charCodeAt(0) - 65,
    0x1F1E6 + cc.charCodeAt(1) - 65
  );
}

/** Venue used to group saved tracks by country. */
export function placeFromTrack(track) {
  if (!hasGeo(track)) return null;
  const lat = track.geo.origin.lat;
  const lng = track.geo.origin.lng;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return {
    lat,
    lng,
    rotationDeg: Number(track.geo.rotationDeg) || 0
  };
}

/** Layout-only clone for templates (no geo / racing lines) so it can be placed anywhere. */
export function trackAsPresetTemplate(track, name) {
  const s = serializeTrack(track);
  delete s.geo;
  delete s.racingLines;
  s.name = (name && String(name).trim()) || s.name || 'Saved preset';
  s.notes = s.notes || '';
  return s;
}

/** Full track clone for the saved-tracks list, including map location. */
export function trackAsSavedTrack(track, name) {
  const s = serializeTrack(track);
  s.name = (name && String(name).trim()) || s.name || 'Saved track';
  return s;
}

export function loadUserTrackPresets() {
  try {
    const raw = localStorage.getItem(TRACK_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(p => p && p.id && p.track && Array.isArray(p.track.buoys));
  } catch (e) {
    return [];
  }
}

// False when the browser has no room left, and then nothing has changed.
function saveUserTrackPresets(list) {
  try {
    localStorage.setItem(TRACK_PRESETS_STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch (e) {
    return false;
  }
}

export function saveUserTrackPreset(track, name) {
  const list = loadUserTrackPresets();
  const preset = {
    id: newPresetId(),
    name: (name && String(name).trim()) || track.name || 'Saved track',
    savedAt: new Date().toISOString(),
    kind: 'track',
    track: trackAsSavedTrack(track, name)
  };
  const place = placeFromTrack(track);
  if (place) preset.place = place;
  list.unshift(preset);
  return saveUserTrackPresets(list) ? preset : null;
}

/** `place` for a track that was at `old`. Moved far, it may be in another country. */
export function movedPlace(old, place) {
  const near = old && Number.isFinite(old.lat) && Number.isFinite(old.lng) && haversineMeters(old, place) < 5000;
  return near ? { ...old, ...place } : place;
}

export function replaceUserTrackPreset(id, track, name) {
  const list = loadUserTrackPresets();
  const i = list.findIndex(p => p.id === id);
  if (i < 0) return null;
  const nm = (name && String(name).trim()) || track.name || list[i].name;
  const next = {
    ...list[i],
    name: nm,
    savedAt: new Date().toISOString(),
    kind: 'track',
    track: trackAsSavedTrack(track, nm)
  };
  const place = placeFromTrack(track);
  if (place) next.place = movedPlace(list[i].place, place);
  // Its place on the map was taken away. One that never had one keeps the country found by its name.
  else if (hasGeo(list[i].track)) delete next.place;
  list[i] = next;
  return saveUserTrackPresets(list) ? next : null;
}

export function patchUserTrackPreset(id, patch) {
  const list = loadUserTrackPresets();
  const i = list.findIndex(p => p.id === id);
  if (i < 0) return null;
  const next = { ...list[i], ...patch, id: list[i].id, track: list[i].track };
  if (patch.place) next.place = { ...(list[i].place || {}), ...patch.place };
  list[i] = next;
  saveUserTrackPresets(list);
  return next;
}

export function deleteUserTrackPreset(id) {
  const list = loadUserTrackPresets().filter(p => p.id !== id);
  saveUserTrackPresets(list);
  return list;
}

/** A shared course by id, whatever the rider has saved under the same one. */
export function sharedTrackById(id) {
  const shipped = globalTrackList.find(p => p.id === id);
  return shipped ? { ...shipped, builtin: false, kind: 'track' } : null;
}

export function getTrackPresetById(id) {
  const builtin = BUILTIN_TRACK_PRESETS.find(p => p.id === id);
  if (builtin) {
    return {
      id: builtin.id,
      name: builtin.name,
      builtin: true,
      kind: 'preset',
      track: builtin.create()
    };
  }
  const saved = loadUserTrackPresets().find(p => p.id === id);
  if (saved) return { ...saved, builtin: false, kind: saved.kind || 'track' };
  return sharedTrackById(id);
}

export const TRACK_LIBRARY_KIND = 'efoil-track-library';
// One track, sent in for the shared catalogue.
export const TRACK_SUBMISSION_KIND = 'efoil-track-submission';
export const LAST_RIDE_STORAGE_KEY = 'efoil_last_ride_id';

export function countryGroupForPlace(place) {
  const code = String(place?.countryCode || '').toUpperCase();
  const name = String(place?.countryName || '').trim();
  if (!code) return { code: '', name: 'No location', sort: '\uffff' };
  return { code, name: name || code, sort: (name || code).toLocaleUpperCase('en') };
}

/** Lat/lng for a saved track: geo origin first, then stored place. */
export function presetGeoLatLng(preset) {
  if (hasGeo(preset?.track)) {
    return { lat: preset.track.geo.origin.lat, lng: preset.track.geo.origin.lng };
  }
  const lat = Number(preset?.place?.lat);
  const lng = Number(preset?.place?.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  return null;
}

export function groupPresetsByCountry(presets) {
  const groups = new Map();
  (presets || []).forEach(p => {
    const g = countryGroupForPlace(p.place);
    const key = g.code || '__none__';
    if (!groups.has(key)) groups.set(key, { ...g, presets: [] });
    groups.get(key).presets.push(p);
  });
  const ordered = [...groups.values()].sort((a, b) => {
    if (a.code === '' && b.code !== '') return 1;
    if (b.code === '' && a.code !== '') return -1;
    return a.sort.localeCompare(b.sort, 'en');
  });
  ordered.forEach(g => {
    g.presets.sort((a, b) =>
      String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' })
    );
  });
  return ordered;
}

export function exportTrackLibrary(presets) {
  return {
    kind: TRACK_LIBRARY_KIND,
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    tracks: (presets || []).map(p => ({
      id: p.id,
      name: p.name,
      savedAt: p.savedAt || null,
      kind: 'track',
      place: p.place || placeFromTrack(p.track) || null,
      track: p.track
    }))
  };
}

function asLibraryEntry(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.track && Array.isArray(obj.track.buoys)) {
    return {
      id: obj.id,
      name: obj.name,
      savedAt: obj.savedAt || null,
      place: obj.place || null,
      track: obj.track
    };
  }
  if (Array.isArray(obj.buoys)) {
    return { name: obj.name, place: null, track: obj };
  }
  return null;
}

const textOf = (v, most) => (typeof v === 'string' ? v.trim().slice(0, most) : '');

/** The file a designer sends in for approval. */
export function trackSubmission(track, { by = '', message = '' } = {}) {
  return {
    kind: TRACK_SUBMISSION_KIND,
    schemaVersion: 1,
    sentAt: new Date().toISOString(),
    by: textOf(by, 60),
    message: textOf(message, 1000),
    name: track.name || '',
    track: serializeTrack(track)
  };
}

/** Parse a single-track file or a multi-track library backup. */
export function parseTrackImport(parsed) {
  if (parsed && (parsed.kind === TRACK_LIBRARY_KIND || Array.isArray(parsed.tracks))) {
    const entries = (parsed.tracks || []).map(asLibraryEntry).filter(Boolean);
    return {
      type: 'library',
      entries,
      errors: entries.length ? [] : ['No tracks found in this file']
    };
  }
  if (Array.isArray(parsed)) {
    const entries = parsed.map(asLibraryEntry).filter(Boolean);
    return {
      type: 'library',
      entries,
      errors: entries.length ? [] : ['No tracks found in this file']
    };
  }
  const one = asLibraryEntry(parsed);
  if (one) {
    const result = { type: 'track', track: one.track, entry: one, errors: [] };
    if (parsed.kind === TRACK_SUBMISSION_KIND) {
      result.submission = { by: textOf(parsed.by, 60), message: textOf(parsed.message, 1000), sentAt: textOf(parsed.sentAt, 40) };
    }
    return result;
  }
  return { type: null, errors: ['Unrecognized JSON — expected a track or an efoil track library'] };
}

/**
 * Adds a library's tracks to the saved ones. A track that is already there, or
 * already shared, is left alone. One saved under the same id that differs is
 * named in `changed`, and replaced when `replace` is set.
 */
export function mergeImportedTrackPresets(entries, { replace = false } = {}) {
  const list = loadUserTrackPresets();
  const print = p => p.name + JSON.stringify(serializeTrack(structuredClone(p.track)));
  const have = new Set([...globalTrackList, ...list].map(print));
  let imported = 0;
  let skipped = 0;
  const names = [];
  const changed = [];
  const invalid = [];
  for (const raw of entries || []) {
    const src = raw.track || raw;
    const name = (raw.name && String(raw.name).trim().slice(0, 80)) || src.name || 'Imported track';
    if (validateTrack(src).errors.length) {
      skipped += 1;
      invalid.push(String(name));
      continue;
    }
    const id = /^[A-Za-z0-9_-]{1,80}$/.test(raw.id) ? raw.id : null;
    const preset = {
      id,
      name,
      savedAt: raw.savedAt || new Date().toISOString(),
      kind: 'track',
      track: trackAsSavedTrack(src, name)
    };
    const place = raw.place || placeFromTrack(preset.track);
    if (place) preset.place = place;
    if (have.has(print(preset))) {
      skipped += 1;
      continue;
    }
    const at = id ? list.findIndex(p => p.id === id) : -1;
    if (at >= 0) {
      changed.push(name);
      if (!replace) continue;
      list[at] = preset;
    } else {
      // Under a shared course's id it would hide that course on the map.
      if (!id || globalTrackList.some(p => p.id === id)) preset.id = newPresetId();
      list.unshift(preset);
    }
    have.add(print(preset));
    imported += 1;
    names.push(name);
  }
  if (imported && !saveUserTrackPresets(list)) return { imported: 0, skipped, names: [], changed: [], invalid, full: true };
  return { imported, skipped, names, changed, invalid };
}

/** Restore a saved track's map anchor from geo, or from stored/looked-up place. */
export function geoFromSavedEntry(entry) {
  if (hasGeo(entry?.track)) {
    return {
      origin: { ...entry.track.geo.origin },
      rotationDeg: Number(entry.track.geo.rotationDeg) || 0
    };
  }
  const p = entry?.place;
  if (p && Number.isFinite(p.lat) && Number.isFinite(p.lng)) {
    return {
      origin: { lat: p.lat, lng: p.lng },
      rotationDeg: Number(p.rotationDeg) || 0
    };
  }
  return null;
}

function isSegment(s) {
  return !!s && [s.x1, s.y1, s.x2, s.y2].every(v => Number.isFinite(v));
}

function segLength(s) {
  return Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
}

export function trackBBox(track) {
  const pts = [];
  (track.buoys || []).forEach(b => {
    if (Number.isFinite(b?.x) && Number.isFinite(b?.y)) pts.push({ x: b.x, y: b.y });
  });
  const addSeg = s => {
    if (isSegment(s)) pts.push({ x: s.x1, y: s.y1 }, { x: s.x2, y: s.y2 });
  };
  if (track.gate) { addSeg(track.gate.start); addSeg(track.gate.finish); }
  if (track.startPosition && Number.isFinite(track.startPosition.x)) {
    pts.push({ x: track.startPosition.x, y: track.startPosition.y });
  }
  if (pts.length === 0) return null;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  return { minX, maxX, minY, maxY, w: maxX - minX, h: maxY - minY };
}

// Files come from strangers too, so a track has limits: far past any course, but
// near enough that one bad number can't freeze the page or the map.
const FAR_M = 20000;
const MOST_BUOYS = 300;
const MOST_LINES = 40;
const MOST_POINTS = 20000;

const onChart = (...v) => v.every(n => Number.isFinite(n) && Math.abs(n) <= FAR_M);

/** What makes the data unreadable, as opposed to a course that isn't finished yet. */
export function trackFaults(track) {
  if (!track || typeof track !== 'object' || Array.isArray(track)) return ['Track data is not an object'];
  const faults = [];
  if (track.name != null && typeof track.name !== 'string') faults.push('The track name is not text');
  if (!Array.isArray(track.buoys)) return [...faults, 'Track has no buoy list'];
  if (track.buoys.length > MOST_BUOYS) return [...faults, `Track has more than ${MOST_BUOYS} buoys`];
  track.buoys.forEach((b, i) => {
    if (!b || !onChart(b.x, b.y)) faults.push(`Buoy ${i + 1} has invalid coordinates`);
  });
  if (track.visits != null && (!Array.isArray(track.visits) || track.visits.length > MOST_BUOYS * 4)) {
    faults.push('The course order is not valid');
  }
  const gate = track.gate;
  if (gate != null && typeof gate !== 'object') faults.push('The gate is not valid');
  for (const s of [gate?.start, gate?.finish]) {
    if (s && !(isSegment(s) && onChart(s.x1, s.y1, s.x2, s.y2))) faults.push('A gate has invalid coordinates');
  }
  const sp = track.startPosition;
  if (sp && !onChart(sp.x, sp.y)) faults.push('The start position has invalid coordinates');
  const origin = track.geo?.origin;
  if (origin && !(Math.abs(origin.lat) <= 85 && Math.abs(origin.lng) <= 180)) faults.push('The place on the map is not valid');
  const lines = track.racingLines;
  if (lines != null && (!Array.isArray(lines) || lines.length > MOST_LINES)) faults.push('The racing lines are not valid');
  else for (const l of lines || []) {
    const pts = l?.points || [];
    const frames = l?.ghost?.frames || [];
    if (!Array.isArray(pts) || !Array.isArray(frames) || pts.length > MOST_POINTS || frames.length > MOST_POINTS
      || !pts.every(p => p && onChart(p.x, p.y))) {
      faults.push('A racing line has invalid points');
      break;
    }
  }
  return faults;
}

export function validateTrack(track) {
  const errors = trackFaults(track);
  const warnings = [];
  if (errors.length) return { errors, warnings };

  const turns = track.buoys.filter(b => b.type !== 'marker');
  if (turns.length < 2) warnings.push('Fewer than 2 turn buoys — the course has no real lap shape yet');
  if (Array.isArray(track.visits)) {
    const used = new Set(track.visits.map(v => v?.buoy));
    const idle = track.buoys.filter((b, i) => b.type !== 'marker' && !used.has(i)).length;
    if (idle) {
      warnings.push(`${idle === 1 ? 'A turn buoy is' : `${idle} turn buoys are`} not in the course order (marked “?”). `
        + 'Delete it, make it a marker, or use + Add a turn.');
    }
  }

  if (!track.gate || !isSegment(track.gate.start)) {
    errors.push('Track needs a start/finish gate');
  } else {
    const checkGate = (seg, name) => {
      if (segLength(seg) < 1) errors.push(`The ${name} gate has no width — drag its ends apart`);
      else if (segLength(seg) < 5) warnings.push(`${name === 'start' ? 'Start' : 'Finish'} gate is narrower than 5 m`);
    };
    checkGate(track.gate.start, 'start');
    if (track.gate.sameStartFinish === false) {
      if (!isSegment(track.gate.finish)) errors.push('Separate finish gate is enabled but has not been placed');
      else checkGate(track.gate.finish, 'finish');
    }
  }

  if (!track.name || !track.name.trim()) warnings.push('Track has no name');
  if (!track.startPosition || !Number.isFinite(track.startPosition.x)) {
    warnings.push('No start position set — the rider will start at a default spot');
  }

  return { errors, warnings };
}

let globalTrackList = [];
let globalTrackLoad = null;

function asGlobalPreset(entry) {
  const src = entry.track;
  const { errors } = validateTrack(src);
  if (errors.length) return null;
  const name = (entry.name && String(entry.name).trim()) || src.name || 'Track';
  const preset = {
    id: entry.id || newPresetId(),
    name,
    savedAt: entry.savedAt || null,
    kind: 'track',
    global: true,
    track: trackAsSavedTrack(src, name)
  };
  if (entry.place) preset.place = entry.place;
  else {
    const place = placeFromTrack(preset.track);
    if (place) preset.place = place;
  }
  return preset;
}

let globalTrackSource = null;

/** 'cloud' or 'bundled': where the shared courses came from. */
export function globalTrackLibrarySource() {
  return globalTrackSource;
}

/** Courses shipped with the sim. Empty until loadGlobalTrackLibrary resolves. */
export function globalTrackPresets() {
  return globalTrackList;
}

/** Replace the shared courses with a parsed library file. Returns the presets. */
// Surf spots stay whatever library is loaded or published.
let surfSpotList = [];

export function setGlobalTrackLibrary(parsed) {
  const imported = parseTrackImport(parsed);
  const shared = (imported.entries || []).map(asGlobalPreset).filter(Boolean);
  globalTrackList = [...shared, ...surfSpotList.filter(s => !shared.some(t => t.id === s.id))];
  return globalTrackList;
}

// The board's list wins. A slow board never keeps the World Map empty: past the first of
// these the bundled file is fetched as well, past the second it is used if it is there.
const BACKUP_ASK_MS = 3000;
const BACKUP_USE_MS = 5000;

/**
 * The board's list, or the bundled one when the board fails, has none, or is slower.
 * Neither is given up while the other may still come. Resolves to { source, library }.
 */
export function pickLibrary(board, askBackup, { askMs = BACKUP_ASK_MS, useMs = BACKUP_USE_MS } = {}) {
  return new Promise((resolve, reject) => {
    let backup = null;
    let asked = false;
    let boardOut = false;
    let backupError = null;
    let late = false;
    const timers = [setTimeout(ask, askMs), setTimeout(() => { late = true; settle(); }, useMs)];
    const done = (fn, value) => {
      timers.forEach(clearTimeout);
      fn(value);
    };
    function settle() {
      if (backup && (late || boardOut)) done(resolve, { source: 'bundled', library: backup });
      else if (backupError && boardOut) done(reject, backupError);
    }
    function ask() {
      if (asked) return;
      asked = true;
      askBackup().then(lib => { backup = lib; }, err => { backupError = err; }).then(settle);
    }
    board.catch(err => {
      console.warn('Cloud track library unavailable, using the bundled file', err);
      return null;
    }).then(lib => {
      if (lib && lib.tracks.length) return done(resolve, { source: 'cloud', library: lib });
      boardOut = true;
      ask();
      settle();
    });
  });
}

function bundledLibrary() {
  const url = new URL('./efoil-tracks-2026.json', import.meta.url);
  return fetch(url).then(res => {
    if (!res.ok) throw new Error('track library ' + res.status);
    return res.json();
  });
}

/** Places to surf, no courses: always there, whatever the board holds. */
function surfSpots() {
  return fetch(new URL('./surf-spots.json', import.meta.url))
    .then(res => res.ok ? res.json() : { tracks: [] })
    .then(lib => (parseTrackImport(lib).entries || []).map(asGlobalPreset).filter(Boolean))
    .catch(() => []);
}

/**
 * Load the shared courses once, for the atlas and the designer: the library
 * published to the track board (World Map, Cmd/Ctrl-C then Cmd/Ctrl-E), or
 * efoil-tracks-2026.json when the board has none or cannot be reached.
 */
export function loadGlobalTrackLibrary() {
  if (globalTrackLoad) return globalTrackLoad;
  // Asked for together: one after the other, each waits out a slow line again.
  const spots = surfSpots();
  globalTrackLoad = pickLibrary(fetchTrackLibrary(), bundledLibrary)
    .then(async ({ source, library }) => {
      surfSpotList = await spots;
      globalTrackSource = source;
      return setGlobalTrackLibrary(library);
    })
    .catch(err => {
      console.error('Global tracks did not load', err);
      globalTrackLoad = null;
      return [];
    });
  return globalTrackLoad;
}

function closestPointOnSeg(px, py, seg) {
  const dx = seg.x2 - seg.x1;
  const dy = seg.y2 - seg.y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-12) return { x: seg.x1, y: seg.y1 };
  let t = ((px - seg.x1) * dx + (py - seg.y1) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return { x: seg.x1 + t * dx, y: seg.y1 + t * dy };
}

function distBetween(track, a, b) {
  const trackDist = Math.hypot(b.x - a.x, b.y - a.y);
  const groundDist = hasGeo(track)
    ? groundDistanceMeters(track.geo, a.x, a.y, b.x, b.y)
    : trackDist;
  return { trackM: trackDist, groundM: groundDist };
}

export function trackStats(track) {
  ensureVisits(track);
  const turns = (track.buoys || []).filter(b => b.type !== 'marker' && Number.isFinite(b?.x));
  const visits = track.visits || [];
  let lapLengthM = 0;
  let lapLengthGroundM = 0;
  const legDistances = [];

  const addLeg = (from, to, a, b) => {
    if (!a || !b || !Number.isFinite(a.x) || !Number.isFinite(b.x)) return;
    const d = distBetween(track, a, b);
    lapLengthM += d.trackM;
    lapLengthGroundM += d.groundM;
    legDistances.push({ from, to, trackM: d.trackM, groundM: d.groundM });
  };

  const visitPts = visits.map(v => track.buoys[v.buoy]);
  const startSeg = track.gate && isSegment(track.gate.start) ? track.gate.start : null;
  const finishSeg = (track.gate && track.gate.sameStartFinish === false && isSegment(track.gate.finish))
    ? track.gate.finish
    : startSeg;

  if (visitPts[0] && startSeg) {
    const p = closestPointOnSeg(visitPts[0].x, visitPts[0].y, startSeg);
    addLeg('Start', 1, p, visitPts[0]);
  }
  for (let i = 0; i < visitPts.length - 1; i++) {
    addLeg(i + 1, i + 2, visitPts[i], visitPts[i + 1]);
  }
  if (visitPts.length && finishSeg) {
    const last = visitPts[visitPts.length - 1];
    const p = closestPointOnSeg(last.x, last.y, finishSeg);
    addLeg(visitPts.length, 'Finish', last, p);
  }

  return {
    turnCount: turns.length,
    visitCount: visits.length,
    markerCount: (track.buoys || []).length - turns.length,
    lapLengthM,
    lapLengthGroundM: hasGeo(track) ? lapLengthGroundM : lapLengthM,
    legDistances,
    gateWidthM: (track.gate && isSegment(track.gate.start)) ? segLength(track.gate.start) : 0,
    bbox: trackBBox(track)
  };
}

// Converts a declarative track into the runtime shape engine.js expects
// (useGates flag, gates.computeGates(), direction flags, buoy turnIndex).
// Legacy function-based configs (no `gate` field) are returned untouched.
export function normalizeTrack(track) {
  if (!isDeclarativeTrack(track)) return track;
  migrateTrackSchema(track);
  const gate = track.gate;
  const sameStartFinish = gate.sameStartFinish !== false;

  let turnCounter = 0;
  (track.buoys || []).forEach((b, i) => {
    if (b.type === 'marker') {
      b.turnIndex = null;
      b.aliases = [];
    } else {
      turnCounter += 1;
      b.rounding = storedRounding(b.rounding);
      const aliases = (track.visits || [])
        .map((v, vi) => v.buoy === i ? vi + 1 : null)
        .filter(n => n != null);
      b.aliases = aliases.length ? aliases : [turnCounter];
      b.turnIndex = b.aliases[0];
    }
    if (b.apexRadius == null) b.apexRadius = 40;
  });

  if (!Number.isFinite(track.scale) || track.scale <= 0) track.scale = 4;

  track.useGates = true;
  track.requiresDirectionalGates = !!gate.directional;
  track.directionalFinishGate = !!gate.directionalFinish;

  track.gates = {
    sameStartFinish,
    computeGates: function(trackMetersToPixel) {
      const seg = g => {
        const p1 = trackMetersToPixel(g.x1, g.y1);
        const p2 = trackMetersToPixel(g.x2, g.y2);
        return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
      };
      const out = { start: seg(gate.start) };
      out.finish = (sameStartFinish || !isSegment(gate.finish)) ? out.start : seg(gate.finish);
      if (track.parallelTrack) {
        const sep = track.trackSeparation || 0;
        const shift = g => ({ x1: g.x1, y1: g.y1 + sep, x2: g.x2, y2: g.y2 + sep });
        out.parallelStart = seg(shift(gate.start));
        out.parallelFinish = (sameStartFinish || !isSegment(gate.finish))
          ? out.parallelStart
          : seg(shift(gate.finish));
      }
      return out;
    }
  };

  return track;
}

// --- Racing line path simplification (Ramer–Douglas–Peucker) ---
function perpDistM(p, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function simplifyPath(points, toleranceM = 1.5) {
  if (!points || points.length <= 2) {
    return (points || []).map(p => ({ x: p.x, y: p.y }));
  }
  const pts = points.map(p => ({ x: p.x, y: p.y }));
  const keep = new Set([0, pts.length - 1]);

  function douglasPeucker(start, end) {
    let maxDist = 0;
    let maxIdx = 0;
    const a = pts[start];
    const b = pts[end];
    for (let i = start + 1; i < end; i++) {
      const d = perpDistM(pts[i], a, b);
      if (d > maxDist) {
        maxDist = d;
        maxIdx = i;
      }
    }
    if (maxDist > toleranceM) {
      keep.add(maxIdx);
      douglasPeucker(start, maxIdx);
      douglasPeucker(maxIdx, end);
    }
  }
  douglasPeucker(0, pts.length - 1);
  return [...keep].sort((a, b) => a - b).map(i => ({ x: pts[i].x, y: pts[i].y }));
}

// A leaderboard ghost keeps this many samples. A saved line uses the same cap
// so the two replays are the same density. A long lap keeps more, one each
// GHOST_STEP_S, or its turns would come out cut.
export const GHOST_REPLAY_FRAMES = 200;
const GHOST_FRAMES_MOST = 400;
const GHOST_STEP_S = 0.3;

function roundDigits(value, digits) {
  const p = 10 ** digits;
  return Math.round(Number(value) * p) / p;
}

// Lean, lift, ride height on the foil, pitch, and trigger power. Absent on a lap recorded before these
// existed, and left off then so an old file does not grow invented numbers.
export function ghostControlFields(frame) {
  const out = {};
  if (!frame) return out;
  if (Number.isFinite(Number(frame.speedKmh))) out.speedKmh = roundDigits(frame.speedKmh, 1);
  if (Number.isFinite(Number(frame.leanDeg))) out.leanDeg = roundDigits(frame.leanDeg, 1);
  if (Number.isFinite(Number(frame.liftM))) out.liftM = roundDigits(frame.liftM, 3);
  if (frame.rideM != null && Number.isFinite(Number(frame.rideM))) out.rideM = roundDigits(frame.rideM, 3);
  if (frame.pitchDeg != null && Number.isFinite(Number(frame.pitchDeg))) out.pitchDeg = roundDigits(frame.pitchDeg, 1);
  if (Number.isFinite(Number(frame.power))) out.power = Math.round(Number(frame.power));
  return out;
}

/**
 * The frames of a lap worth keeping, spread evenly from the first to the last.
 * (They used to stop short of the finish, which left a hole of seconds there.)
 */
export function sampleGhostFrames(frames, maxFrames) {
  if (!frames?.length) return [];
  const last = frames.length - 1;
  const time = f => Number(f.time ?? f.t) || 0;
  const cap = Math.max(2, maxFrames
    ?? Math.min(GHOST_FRAMES_MOST, Math.max(GHOST_REPLAY_FRAMES, Math.ceil((time(frames[last]) - time(frames[0])) / GHOST_STEP_S))));
  if (last <= cap) return frames.slice();
  return Array.from({ length: cap + 1 }, (_, k) => frames[Math.round(k * last / cap)]);
}

export function packLeaderboardGhostFrame(frame) {
  return {
    time: roundDigits(frame.time ?? frame.t, 3),
    x: roundDigits(frame.x, 2),
    y: roundDigits(frame.y, 2),
    heading: roundDigits(frame.heading ?? frame.h ?? 0, 2),
    ...ghostControlFields(frame)
  };
}

export function packRacingLineGhostFrame(frame) {
  return {
    t: roundDigits(frame.time ?? frame.t, 3),
    x: roundDigits(frame.x, 2),
    y: roundDigits(frame.y, 2),
    h: roundDigits(frame.heading ?? frame.h ?? 0, 2),
    ...ghostControlFields(frame)
  };
}

export function expandGhostFrames(frames) {
  return (frames || []).map(f => ({
    time: f.t ?? f.time ?? 0,
    x: f.x,
    y: f.y,
    heading: f.h ?? f.heading ?? 0,
    ...ghostControlFields(f)
  }));
}

// Turn a recorded simulator lap into a shareable racing line + chase ghost.
// The ghost is packed like a leaderboard lap: the same sample count, the same
// time precision, and the lean, height, and power from the ride.
export function buildRacingLineFromGhost(rawFrames, lapTime, options = {}) {
  const { toleranceM = 1.5, maxGhostFrames } = options;
  if (!rawFrames || rawFrames.length < 2) return null;

  const pathPoints = rawFrames.map(f => ({ x: f.x, y: f.y }));
  const points = simplifyPath(pathPoints, toleranceM);
  const frames = sampleGhostFrames(rawFrames, maxGhostFrames).map(packRacingLineGhostFrame);

  return {
    points,
    ghost: {
      lapTime: Math.round(lapTime * 10) / 10,
      frames
    }
  };
}

export function newRacingLineId() {
  return 'l' + Date.now().toString(36).slice(-7);
}

export function defaultRacingLineName(index) {
  return `Line ${String.fromCharCode(65 + (index % 26))}`;
}

export function chaseRacingLine(track) {
  if (!track?.racingLines?.length) return null;
  return track.racingLines.find(l => l.chase && l.ghost?.frames?.length) ||
    track.racingLines.find(l => l.ghost?.frames?.length) ||
    null;
}

export function ensureStartTechnique(track) {
  if (!track.startTechnique || typeof track.startTechnique !== 'object') {
    track.startTechnique = { timetrial: '', elimination: '', notes: '' };
  } else {
    if (typeof track.startTechnique.timetrial !== 'string') track.startTechnique.timetrial = '';
    if (typeof track.startTechnique.elimination !== 'string') track.startTechnique.elimination = '';
    if (typeof track.startTechnique.notes !== 'string') track.startTechnique.notes = '';
  }
  return track.startTechnique;
}

/** First visible racing line (chase if that variant is visible). */
export function visibleRacingLine(track) {
  const lines = track?.racingLines || [];
  const vis = lines.filter(l => l && l.visible !== false);
  if (!vis.length) return null;
  return vis.find(l => l.chase) || vis[0];
}

export function nominalLapTimeSec(track) {
  const line = visibleRacingLine(track);
  if (!line?.ghost) return null;
  const t = Number(line.ghost.lapTime);
  if (Number.isFinite(t) && t > 0) return t;
  const frames = line.ghost.frames;
  const last = frames?.[frames.length - 1];
  const t2 = Number(last?.t ?? last?.time);
  return Number.isFinite(t2) && t2 > 0 ? t2 : null;
}

function polylineLengthM(track, pts) {
  if (!pts || pts.length < 2) return null;
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    if (!Number.isFinite(a?.x) || !Number.isFinite(b?.x)) continue;
    d += hasGeo(track)
      ? groundDistanceMeters(track.geo, a.x, a.y, b.x, b.y)
      : Math.hypot(b.x - a.x, b.y - a.y);
  }
  return d > 0 ? d : null;
}

/** Real-world length of the visible line variant (ghost path, else simplified line). */
export function nominalLapDistanceM(track) {
  const line = visibleRacingLine(track);
  if (!line) return null;
  return polylineLengthM(track, line.ghost?.frames) ?? polylineLengthM(track, line.points);
}

export function ghostFromRacingLine(line) {
  if (!line?.ghost?.frames?.length) return null;
  const frames = expandGhostFrames(line.ghost.frames);
  const time = line.ghost.lapTime ?? frames[frames.length - 1]?.time ?? 0;
  let distance = 0;
  for (let i = 1; i < frames.length; i++) {
    distance += Math.hypot(frames[i].x - frames[i - 1].x, frames[i].y - frames[i - 1].y);
  }
  return {
    trackLineId: line.id,
    lineName: line.name || '',
    time,
    distance,
    avgSpeed: time > 0 ? (distance / time) * 3.6 : 0,
    frames
  };
}

// Keep only the declarative source fields (drops runtime fields added by
// normalizeTrack) and round coordinates. Used for drafts, undo, and JSON export.
export function serializeTrack(track) {
  migrateTrackSchema(track);
  const r1 = v => Math.round(v * 10) / 10;
  const seg = s => isSegment(s) ? { x1: r1(s.x1), y1: r1(s.y1), x2: r1(s.x2), y2: r1(s.y2) } : null;
  const out = {
    schemaVersion: TRACK_SCHEMA_VERSION,
    name: track.name || '',
    author: track.author || '',
    notes: track.notes || '',
    scale: track.scale || 4,
    buoyColorScheme: normalizeBuoyColorScheme(track.buoyColorScheme),
    buoys: (track.buoys || []).map((b, i) => {
      const o = { x: r1(b.x), y: r1(b.y) };
      if (b.type === 'marker') o.type = 'marker';
      else {
        const first = (track.visits || []).find(v => v.buoy === i);
        const side = first ? normalizePassSide(first.side) : normalizePassSide(b.rounding);
        o.rounding = storedRounding(side);
      }
      if (b.apexRadius != null && b.apexRadius !== 40) o.apexRadius = b.apexRadius;
      if (b.optimalSpeed != null) o.optimalSpeed = b.optimalSpeed;
      return o;
    }),
    visits: (track.visits || []).map(v => ({
      buoy: v.buoy,
      side: normalizePassSide(v.side)
    })),
    gate: track.gate ? {
      sameStartFinish: track.gate.sameStartFinish !== false,
      directional: !!track.gate.directional,
      directionalFinish: !!track.gate.directionalFinish,
      direction: track.gate.direction || { x: 1, y: 0 },
      start: seg(track.gate.start),
      finish: seg(track.gate.finish)
    } : null
  };
  if (track.startPosition && Number.isFinite(track.startPosition.x)) {
    out.startPosition = {
      x: r1(track.startPosition.x),
      y: r1(track.startPosition.y),
      headingDeg: Math.round(track.startPosition.headingDeg ?? 90)
    };
  }
  if (hasGeo(track)) {
    const r6 = v => Math.round(v * 1e6) / 1e6;
    out.geo = {
      origin: { lat: r6(track.geo.origin.lat), lng: r6(track.geo.origin.lng) },
      rotationDeg: r1(track.geo.rotationDeg || 0)
    };
  }
  if (Array.isArray(track.racingLines) && track.racingLines.length) {
    const lines = track.racingLines
      .filter(l => l && l.id)
      .map(l => {
        const o = {
          id: l.id || newRacingLineId(),
          name: l.name || '',
          color: l.color || RACING_LINE_COLORS[0]
        };
        if (l.points?.length >= 2) {
          o.points = l.points.map(p => ({ x: r1(p.x), y: r1(p.y) }));
        }
        if (l.ghost?.frames?.length) {
          o.ghost = {
            lapTime: Math.round(l.ghost.lapTime * 1000) / 1000,
            frames: l.ghost.frames.map(packRacingLineGhostFrame)
          };
        }
        if (l.chase) o.chase = true;
        if (l.visible === false) o.visible = false;
        return o;
      });
    if (lines.length) out.racingLines = lines;
  }
  const st = track.startTechnique;
  if (st && (String(st.timetrial || '').trim() || String(st.elimination || '').trim() || String(st.notes || '').trim())) {
    out.startTechnique = {
      timetrial: String(st.timetrial || ''),
      elimination: String(st.elimination || ''),
      notes: String(st.notes || '')
    };
  }
  return out;
}

/**
 * Course layout only — no racing lines, ghosts, or briefing copy.
 * Share links have to fit a QR code (~2.9k bytes) and survive WhatsApp paste.
 */
export function serializeTrackForShare(track) {
  const out = serializeTrack(track);
  delete out.racingLines;
  delete out.startTechnique;
  delete out.notes;
  if (!String(out.author || '').trim()) delete out.author;
  else out.author = String(out.author).trim();
  if (out.name) out.name = String(out.name).trim();
  if (out.buoyColorScheme === 'nautical') delete out.buoyColorScheme;
  (out.buoys || []).forEach(b => {
    delete b.optimalSpeed;
  });
  if (out.gate) {
    if (out.gate.sameStartFinish !== false) delete out.gate.sameStartFinish;
    if (!out.gate.directional) delete out.gate.directional;
    if (!out.gate.directionalFinish) delete out.gate.directionalFinish;
    if (!out.gate.finish) delete out.gate.finish;
    const d = out.gate.direction;
    if (d && d.x === 1 && d.y === 0) delete out.gate.direction;
  }
  return out;
}

export function encodeTrackForUrl(track) {
  return lz().compressToEncodedURIComponent(JSON.stringify(serializeTrackForShare(track)));
}

export function decodeTrackFromParam(param) {
  try {
    const json = lz().decompressFromEncodedURIComponent(param);
    if (!json) return { track: null, errors: ['Could not decode track data'] };
    const track = JSON.parse(json);
    const { errors } = validateTrack(track);
    return errors.length ? { track: null, errors } : { track, errors: [] };
  } catch (e) {
    return { track: null, errors: ['Invalid track data: ' + e.message] };
  }
}

/** False when the browser could not keep it (its storage is full or off). */
export function saveDraft(track) {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(serializeTrack(track)));
    return true;
  } catch (e) {
    return false;
  }
}

function readDraft(key) {
  try {
    const track = JSON.parse(localStorage.getItem(key));
    // An unfinished course is still a draft: only unreadable data is dropped.
    return trackFaults(track).length ? null : track;
  } catch (e) {
    return null;
  }
}

export function loadDraft() {
  return readDraft(DRAFT_STORAGE_KEY);
}

/** A track's contents as one string: two tracks are the same when these are. */
export function trackPrint(track) {
  try {
    return JSON.stringify(serializeTrack(structuredClone(track)));
  } catch (e) {
    return '';
  }
}

/** A saved or shared entry as the track it opens as: its name, and its place on the map. */
export function trackFromEntry(entry) {
  const track = structuredClone(entry.track);
  track.name = entry.name || track.name;
  const geo = geoFromSavedEntry(entry);
  if (geo) track.geo = geo;
  return track;
}

/**
 * Something is about to be opened over the draft. A draft with work that is
 * saved nowhere is put aside, so the designer can offer it back.
 */
export function setDraftAside(next) {
  const draft = loadDraft();
  if (!draft || !draft.buoys.length) return false;
  const print = trackPrint(draft);
  const known = [next, createDefaultTrack(), ...loadUserTrackPresets().map(trackFromEntry), ...globalTrackList.map(trackFromEntry)];
  if (known.some(t => t && trackPrint(t) === print)) return false;
  try {
    localStorage.setItem(DRAFT_ASIDE_KEY, print);
    return true;
  } catch (e) {
    return false;
  }
}

export function draftAside() {
  return readDraft(DRAFT_ASIDE_KEY);
}

export function forgetDraftAside() {
  localStorage.removeItem(DRAFT_ASIDE_KEY);
}

/**
 * Do laps on this course belong on the shared leaderboard? Only when it is a
 * course from the catalogue, ridden as it is there. A rider's own tracks,
 * drafts and share links keep their laps on the device.
 */
export function isSharedCourse(key, track) {
  if (key === 'official') return true;
  if (!String(key).startsWith('saved_')) return false;
  const shared = sharedTrackById(key.slice('saved_'.length));
  return !!shared && layoutKey(shared.track) === layoutKey(track);
}

// --- Session CSV (eFoil Racing iOS app) → simulator ghost ---

function parseCsvLine(line, delimiter = ',') {
  const out = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = false;
      } else cur += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

// A header can be comma, semicolon, or tab separated. Pick the split that
// actually yields the column names (a semicolon file is one field if split on commas).
function csvHeaderMatch(line) {
  let best = null;
  for (const delimiter of [',', ';', '\t']) {
    const cols = parseCsvLine(line, delimiter).map(c => c.trim().toLowerCase());
    const looksHeader = cols.some(c => SESSION_CSV_LAT_NAMES.includes(c))
      || cols[0] === 'time'
      || cols[0] === 'time_utc';
    if (!looksHeader) continue;
    if (!best || cols.length > best.cols.length) best = { delimiter, cols };
  }
  return best;
}

// Admin/backend exports use short column names; map them onto the app's.
const SESSION_CSV_ALIASES = {
  lat_deg: ['lat', 'latitude'],
  lon_deg: ['lon', 'lng', 'longitude'],
  speed_kmh: ['spd_kmh'],
  speed_mps: ['spd'],
  heading_deg: ['hdg', 'heading'],
  t_unix: ['ts'],
  t_iso: ['time_utc'],
  hacc_m: ['hacc']
};
const SESSION_CSV_LAT_NAMES = ['lat_deg', ...SESSION_CSV_ALIASES.lat_deg];
// Fixes worse than this are cold-start GPS and jump tens of meters.
const SESSION_CSV_MAX_HACC_M = 50;

function numOrNaN(v) {
  if (v == null) return NaN;
  let s = String(v).trim();
  if (!s) return NaN;
  // Semicolon-delimited logs keep a comma as the decimal mark (60,1712).
  if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  return Number(s);
}

function sessionCsvColumnMap(headers) {
  const lower = headers.map(h => String(h).trim().toLowerCase());
  const map = {};
  for (const [canon, alts] of Object.entries(SESSION_CSV_ALIASES)) {
    if (lower.includes(canon)) continue;
    const i = lower.findIndex(h => alts.includes(h));
    if (i >= 0) map[canon] = headers[i];
  }
  return map;
}

export function parseSessionCsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const meta = {};
  let headerIdx = -1;
  let delimiter = ',';
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      const m = line.slice(1).trim().match(/^([^:]+):\s*(.*)$/);
      if (m) meta[m[1].trim()] = m[2].trim();
      continue;
    }
    const match = csvHeaderMatch(line);
    if (match) {
      headerIdx = i;
      delimiter = match.delimiter;
      break;
    }
  }
  if (headerIdx < 0) {
    return { meta, headers: [], rows: [], errors: ['No CSV header row found (expected lat_deg or lat / lon columns)'] };
  }

  let headers = parseCsvLine(lines[headerIdx], delimiter).map(h => h.trim());
  let aliases = sessionCsvColumnMap(headers);
  const rows = [];
  let droppedInaccurate = 0;
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const cols = parseCsvLine(line, delimiter);
    // A later table (lap summary, then the full log) brings its own header.
    if (csvHeaderMatch(line)) {
      headers = cols.map(h => h.trim());
      aliases = sessionCsvColumnMap(headers);
      continue;
    }
    const row = {};
    headers.forEach((h, idx) => { row[h] = cols[idx] ?? ''; });
    for (const [canon, src] of Object.entries(aliases)) row[canon] = row[src];
    const lat = numOrNaN(row.lat_deg);
    const lon = numOrNaN(row.lon_deg);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const hacc = numOrNaN(row.hacc_m);
    if (Number.isFinite(hacc) && hacc > SESSION_CSV_MAX_HACC_M) {
      droppedInaccurate++;
      continue;
    }
    row._lat = lat;
    row._lon = lon;
    row._speedKmh = numOrNaN(row.speed_kmh);
    if (!Number.isFinite(row._speedKmh) && Number.isFinite(numOrNaN(row.speed_mps))) {
      row._speedKmh = numOrNaN(row.speed_mps) * 3.6;
    }
    // Blank heading is "unknown", not due north.
    row._headingDeg = numOrNaN(row.heading_deg);
    row._lapElapsed = numOrNaN(row.lap_elapsed_s);
    const lapIdx = numOrNaN(row.lap_index);
    row._lapIndex = Number.isFinite(lapIdx) ? lapIdx : null;
    const tUnix = numOrNaN(row.t_unix);
    if (Number.isFinite(tUnix)) {
      row._tUnix = tUnix;
    } else if (row.t_iso) {
      const ms = Date.parse(row.t_iso);
      row._tUnix = Number.isFinite(ms) ? ms / 1000 : null;
    } else {
      row._tUnix = null;
    }
    rows.push(row);
  }

  if (!rows.length) {
    return { meta, headers, rows, errors: ['CSV has a header but no valid GPS samples'] };
  }
  return { meta, headers, rows, errors: [], droppedInaccurate };
}

function decodeXml(text) {
  return String(text)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function xmlAttr(attrs, name) {
  const m = String(attrs).match(new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
  return m ? decodeXml(m[1] ?? m[2]) : '';
}

function xmlLocalText(body, local) {
  const m = String(body).match(new RegExp(
    `<(?:[\\w.-]+:)?${local}\\b[^>]*>([^<]*)<\\/(?:[\\w.-]+:)?${local}>`,
    'i'
  ));
  return m ? decodeXml(m[1].trim()) : '';
}

/**
 * eFoil Racing app GPX (creator="eFoil Racing App").
 * Track points carry compass `<heading>` and `<speed>` in meters per second.
 * A negative speed (the app writes -1) means "unknown".
 */
export function parseSessionGpx(text) {
  const src = String(text || '').replace(/^\uFEFF/, '');
  if (!/<gpx[\s>]/i.test(src) || !/<trkpt\b/i.test(src)) {
    return { meta: {}, rows: [], errors: ['Not a GPX track (expected trkpt points)'] };
  }
  const meta = {};
  const name = src.match(/<metadata>[\s\S]*?<name>([^<]*)<\/name>/i);
  if (name) meta.name = decodeXml(name[1].trim());
  const trackName = src.match(/<trk>\s*<name>([^<]*)<\/name>/i);
  if (trackName) meta.trackName = decodeXml(trackName[1].trim());

  const rows = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/gi;
  let m;
  while ((m = re.exec(src))) {
    const lat = numOrNaN(xmlAttr(m[1], 'lat'));
    const lon = numOrNaN(xmlAttr(m[1], 'lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const ms = Date.parse(xmlLocalText(m[2], 'time'));
    const speedMps = numOrNaN(xmlLocalText(m[2], 'speed'));
    rows.push({
      _lat: lat,
      _lon: lon,
      // Ground speed is m/s. Unknown (-1) becomes 0 so the summary min stays honest.
      _speedKmh: Number.isFinite(speedMps) && speedMps >= 0 ? speedMps * 3.6 : 0,
      _headingDeg: numOrNaN(xmlLocalText(m[2], 'heading')),
      _lapElapsed: NaN,
      _lapIndex: null,
      _tUnix: Number.isFinite(ms) ? ms / 1000 : null
    });
  }
  if (rows.length < 2) {
    return { meta, rows, errors: ['GPX track does not have enough points to build a ghost'] };
  }
  return { meta, rows, errors: [] };
}

// Compass degrees (0=N, 90=E) → direction angle in track meters (0=+x/East-ish, 90=+y/North-ish).
export function compassToTrackHeadingRad(compassDeg, rotationDeg = 0) {
  const c = (Number(compassDeg) || 0) * Math.PI / 180;
  const east = Math.sin(c);
  const north = Math.cos(c);
  const r = (-(Number(rotationDeg) || 0) * Math.PI) / 180;
  const dx = east * Math.cos(r) - north * Math.sin(r);
  const dy = east * Math.sin(r) + north * Math.cos(r);
  return Math.atan2(dy, dx);
}

function groupWallElapsed(group) {
  let min = Infinity;
  let max = -Infinity;
  for (const row of group) {
    if (!Number.isFinite(row._tUnix)) continue;
    if (row._tUnix < min) min = row._tUnix;
    if (row._tUnix > max) max = row._tUnix;
  }
  return max > min ? max - min : 0;
}

function groupLapElapsed(group) {
  let min = Infinity;
  let max = -Infinity;
  let n = 0;
  for (const row of group) {
    if (!Number.isFinite(row._lapElapsed)) continue;
    n++;
    if (row._lapElapsed < min) min = row._lapElapsed;
    if (row._lapElapsed > max) max = row._lapElapsed;
  }
  if (n < 2) return 0;
  const span = max - min;
  // All zeros (common when lap_index is -1) is not usable lap timing
  if (span <= 0.05) return 0;
  return span;
}

// Keep every sample. lap_elapsed_s stays 0 until the timed lap, so using it
// as the clock squeezes the rest of the ride onto one frame and it disappears.
function orderSessionRows(rows) {
  const wall = groupWallElapsed(rows);
  const lap = groupLapElapsed(rows);
  const useLapElapsed = !(wall > 0.05) && lap > 0;
  const ordered = rows.map((row, index) => ({ row, index }));
  ordered.sort((a, b) => {
    const ta = useLapElapsed ? a.row._lapElapsed : a.row._tUnix;
    const tb = useLapElapsed ? b.row._lapElapsed : b.row._tUnix;
    const aOk = Number.isFinite(ta);
    const bOk = Number.isFinite(tb);
    if (aOk && bOk && ta !== tb) return ta - tb;
    if (aOk !== bOk) return aOk ? -1 : 1;
    return a.index - b.index;
  });
  return { rows: ordered.map(item => item.row), useLapElapsed };
}

function rowGhostTime(row, t0, useLapElapsed) {
  if (useLapElapsed && Number.isFinite(row._lapElapsed)) {
    return Math.max(0, row._lapElapsed - t0);
  }
  if (Number.isFinite(row._tUnix) && Number.isFinite(t0)) {
    return Math.max(0, row._tUnix - t0);
  }
  return null;
}

function frameTimeSec(frame) {
  const t = frame?.time ?? frame?.t;
  return Number.isFinite(t) ? t : 0;
}

/** Median positive sample interval in seconds (ignores pauses and jitter). */
export function medianFrameDtSec(frames) {
  const dts = [];
  for (let i = 1; i < (frames || []).length; i++) {
    const d = frameTimeSec(frames[i]) - frameTimeSec(frames[i - 1]);
    if (Number.isFinite(d) && d >= 0.01 && d <= 10) dts.push(d);
  }
  if (!dts.length) return 0;
  dts.sort((x, y) => x - y);
  const mid = Math.floor(dts.length / 2);
  return dts.length % 2 ? dts[mid] : (dts[mid - 1] + dts[mid]) / 2;
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

// Lean and ride height exist only on laps recorded in the simulator.
function lerpRecordedField(a, b, t) {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) && !Number.isFinite(y)) return undefined;
  if (!Number.isFinite(x)) return y;
  if (!Number.isFinite(y)) return x;
  return x + (y - x) * t;
}

function lerpPt(a, b, t) {
  return { x: lerpNum(a.x, b.x, t), y: lerpNum(a.y, b.y, t) };
}

/** Centripetal Catmull-Rom (α=0.5) — stays closer to GPS than uniform CR on tight turns. */
export function centripetalCatmullRom(p0, p1, p2, p3, t, alpha = 0.5) {
  const dist = (a, b) => {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    return Math.pow(Math.max(d, 1e-6), alpha);
  };
  const t0 = 0;
  const t1 = t0 + dist(p0, p1);
  const t2 = t1 + dist(p1, p2);
  const t3 = t2 + dist(p2, p3);
  if (t2 - t1 < 1e-9) return { x: p1.x, y: p1.y };
  const tv = t1 + t * (t2 - t1);
  const mix = (pa, pb, ta, tb, u) => {
    const den = tb - ta;
    if (Math.abs(den) < 1e-12) return { x: pa.x, y: pa.y };
    return lerpPt(pa, pb, (u - ta) / den);
  };
  const a1 = mix(p0, p1, t0, t1, tv);
  const a2 = mix(p1, p2, t1, t2, tv);
  const a3 = mix(p2, p3, t2, t3, tv);
  const b1 = mix(a1, a2, t0, t2, tv);
  const b2 = mix(a2, a3, t1, t3, tv);
  return mix(b1, b2, t1, t2, tv);
}

/**
 * Samples a centripetal curve through a sparse polyline, about every `step`
 * units. Knots stay put. A segment shorter than `step` is left as it is.
 */
export function sampleCentripetalPolyline(pts, step) {
  if (!pts || pts.length < 3) return pts ? pts.map(p => ({ x: p.x, y: p.y })) : [];
  const gap = Math.max(Number(step) || 0, 1e-3);
  const out = [{ x: pts[0].x, y: pts[0].y }];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const seg = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const n = Math.max(1, Math.ceil(seg / gap));
    for (let k = 1; k <= n; k++) {
      if (k === n) out.push({ x: p2.x, y: p2.y });
      else out.push(centripetalCatmullRom(p0, p1, p2, p3, k / n));
    }
  }
  return out;
}

function ghostPtAt(frames, i) {
  if (i <= 0) return frames[0];
  if (i >= frames.length) return frames[frames.length - 1];
  return frames[i];
}

function thinGhostFramesEven(frames, maxFrames) {
  if (!frames || frames.length <= maxFrames) return frames || [];
  const firstT = frameTimeSec(frames[0]);
  const lastT = frameTimeSec(frames[frames.length - 1]);
  const span = Math.max(lastT - firstT, 1e-6);
  const out = [frames[0]];
  let idx = 1;
  for (let k = 1; k < maxFrames - 1; k++) {
    const targetT = firstT + (span * k) / (maxFrames - 1);
    while (idx < frames.length - 1 && frameTimeSec(frames[idx]) < targetT) idx++;
    const pick = frames[idx];
    if (out[out.length - 1] !== pick) out.push(pick);
  }
  const last = frames[frames.length - 1];
  if (out[out.length - 1] !== last) out.push(last);
  return out;
}

/** Turning angle at p1 (0 = straight, π = U-turn). */
function cornerAngle(p0, p1, p2) {
  if (!p0 || !p1 || !p2) return 0;
  const ax = p1.x - p0.x, ay = p1.y - p0.y;
  const bx = p2.x - p1.x, by = p2.y - p1.y;
  const na = Math.hypot(ax, ay), nb = Math.hypot(bx, by);
  if (na < 1e-6 || nb < 1e-6) return 0;
  const dot = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (na * nb)));
  return Math.acos(dot);
}

/** One Chaikin cut: round sparse GPS knots (tight buoy turns) without leaving the corridor. */
function chaikinTimed(frames, minMoveM) {
  if (!frames || frames.length < 3) return frames;
  const out = [{ ...frames[0] }];
  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    const move = Math.hypot(b.x - a.x, b.y - a.y);
    const ta = frameTimeSec(a);
    const tb = frameTimeSec(b);
    if (move < minMoveM) {
      out.push({ ...b });
      continue;
    }
    const mk = t => ({
      ...a,
      time: lerpNum(ta, tb, t),
      x: lerpNum(a.x, b.x, t),
      y: lerpNum(a.y, b.y, t),
      speedKmh: lerpNum(a.speedKmh || 0, b.speedKmh || 0, t),
      headingSpace: a.headingSpace || b.headingSpace
    });
    out.push(mk(0.25));
    out.push(mk(0.75));
  }
  const last = frames[frames.length - 1];
  const prev = out[out.length - 1];
  if (!prev || Math.abs(frameTimeSec(last) - frameTimeSec(prev)) > 1e-4) out.push({ ...last });
  return out;
}

function refreshGhostHeadings(frames) {
  for (let i = 1; i < frames.length; i++) {
    const dx = frames[i].x - frames[i - 1].x;
    const dy = frames[i].y - frames[i - 1].y;
    if (Math.hypot(dx, dy) > 0.15) {
      frames[i].heading = Math.round(Math.atan2(dy, dx) * 1000) / 1000;
    } else {
      frames[i].heading = frames[i - 1].heading;
    }
  }
  return frames;
}

export const SESSION_GHOST_TARGET_HZ = 20;
export const SESSION_GHOST_MAX_FRAMES = 16000;
/** Extra spline samples so a tight buoy turn is ~5° steps, not 1 Hz chords. */
const SESSION_GHOST_TURN_STEP_RAD = Math.PI / 36;

/**
 * If GPS is slower than ~8 Hz (iPhone ~1 Hz), round the 1 Hz knots, then
 * resample with a centripetal spline to ~20 Hz (denser still in tight turns).
 * Dragy-class 20 Hz logs are left alone.
 */
export function smoothSparseGhostFrames(frames, options = {}) {
  if (!frames || frames.length < 3) {
    return { frames: frames || [], sampleHz: 0, smoothed: false };
  }
  const dt = medianFrameDtSec(frames);
  const sampleHz = dt > 0 ? 1 / dt : 0;
  const minHz = options.minHz ?? 8;
  const targetHz = options.targetHz ?? SESSION_GHOST_TARGET_HZ;
  if (!(sampleHz > 0) || sampleHz >= minHz) {
    return { frames, sampleHz, smoothed: false };
  }

  const minMoveM = options.minMoveM ?? 1;
  const maxInsert = options.maxInsert ?? 32;
  const chaikinPasses = options.chaikinPasses ?? 1;

  // Cut the 1 Hz corners first so Catmull-Rom is not interpolating a
  // faceted buoy turn. Stationary beach-wait segments stay linear.
  let src = frames;
  for (let p = 0; p < chaikinPasses; p++) src = chaikinTimed(src, minMoveM);

  const out = [];
  const push = (f, from) => {
    const time = frameTimeSec(f);
    let heading = f.heading ?? f.h ?? 0;
    if (from && Math.hypot(f.x - from.x, f.y - from.y) > 0.15) {
      heading = Math.atan2(f.y - from.y, f.x - from.x);
    }
    const prev = out[out.length - 1];
    if (prev && Math.abs(time - prev.time) < 1e-4) return;
    out.push({
      ...f,
      time: Math.round(time * 1000) / 1000,
      x: Math.round(f.x * 100) / 100,
      y: Math.round(f.y * 100) / 100,
      heading: Math.round((heading || 0) * 1000) / 1000,
      speedKmh: Number.isFinite(f.speedKmh) ? Math.round(f.speedKmh * 10) / 10 : f.speedKmh
    });
  };

  push({ ...src[0] }, null);
  for (let i = 0; i < src.length - 1; i++) {
    const a = src[i];
    const b = src[i + 1];
    const t0 = frameTimeSec(a);
    const t1 = frameTimeSec(b);
    const segDt = t1 - t0;
    const move = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.max(
      cornerAngle(ghostPtAt(src, i - 1), a, b),
      cornerAngle(a, b, ghostPtAt(src, i + 2))
    );
    let nInsert = 0;
    if (segDt > 0.04 && move >= minMoveM) {
      const nTime = Math.round(segDt * targetHz) - 1;
      const nAngle = ang > 0.12 ? Math.ceil(ang / SESSION_GHOST_TURN_STEP_RAD) : 0;
      nInsert = Math.min(maxInsert, Math.max(0, nTime, nAngle));
    }
    if (nInsert > 0) {
      const p0 = ghostPtAt(src, i - 1);
      const p3 = ghostPtAt(src, i + 2);
      for (let k = 1; k <= nInsert; k++) {
        const t = k / (nInsert + 1);
        const xy = centripetalCatmullRom(p0, a, b, p3, t);
        push({
          time: lerpNum(t0, t1, t),
          x: xy.x,
          y: xy.y,
          heading: a.heading ?? a.h,
          headingSpace: a.headingSpace || b.headingSpace,
          speedKmh: lerpNum(a.speedKmh || 0, b.speedKmh || 0, t),
          leanDeg: lerpRecordedField(a.leanDeg, b.leanDeg, t),
          liftM: lerpRecordedField(a.liftM, b.liftM, t),
          rideM: lerpRecordedField(a.rideM, b.rideM, t),
          pitchDeg: lerpRecordedField(a.pitchDeg, b.pitchDeg, t)
        }, out[out.length - 1]);
      }
    }
    push({ ...b }, out[out.length - 1]);
  }

  let result = refreshGhostHeadings(out);
  const maxFrames = options.maxFrames ?? SESSION_GHOST_MAX_FRAMES;
  if (Number.isFinite(maxFrames) && result.length > maxFrames) {
    result = thinGhostFramesEven(result, maxFrames);
    refreshGhostHeadings(result);
  }
  return { frames: result, sampleHz, smoothed: result.length > frames.length };
}

/** Simulator racing-line ghosts are already a fair curve; do not re-spline them. */
function isSimulatorRacingLineGhost(ghost) {
  if (!ghost) return false;
  if (ghost.source === 'sessionCsv' || ghost.geoBound) return false;
  if (ghost.trackLineId || (typeof ghost.lineName === 'string' && ghost.lineName.length)) return true;
  const f = ghost.frames?.[0];
  // Compact designer frames: { t, x, y, h } with no session heading space.
  if (f && f.t != null && f.time == null && f.headingSpace == null) return true;
  return false;
}

/**
 * Upsample an already-built ghost JSON if its median dt is sparse session GPS.
 * No-ops for dense logs, already-smoothed ghosts, and simulator racing lines.
 */
export function applySparseGhostSmoothing(ghost, options = {}) {
  if (!ghost?.frames?.length || ghost.smoothed) return { ghost, changed: false };
  if (isSimulatorRacingLineGhost(ghost)) return { ghost, changed: false };
  const maxFrames = options.maxFrames ?? SESSION_GHOST_MAX_FRAMES;
  const result = smoothSparseGhostFrames(ghost.frames, { ...options, maxFrames });
  if (!result.smoothed) {
    if (result.sampleHz && ghost.sampleHz == null) ghost.sampleHz = result.sampleHz;
    return { ghost, changed: false };
  }
  return {
    ghost: {
      ...ghost,
      frames: result.frames,
      sampleHz: result.sampleHz,
      smoothed: true
    },
    changed: true,
    note: `Smoothed ${result.sampleHz.toFixed(1)} Hz GPS to ${SESSION_GHOST_TARGET_HZ} Hz`
  };
}

/** Haversine from session GPS centroid to a track geo origin (meters). */
export function sessionDistanceToGeoOrigin(rows, geo) {
  if (!rows?.length || !geo?.origin) return null;
  const lat = rows.reduce((s, r) => s + r._lat, 0) / rows.length;
  const lng = rows.reduce((s, r) => s + r._lon, 0) / rows.length;
  return haversineMeters({ lat, lng }, { lat: geo.origin.lat, lng: geo.origin.lng });
}

/**
 * Convert parsed session GPS rows into a simulator ghost.
 * Positions are ALWAYS real GPS projected through the given geo anchor
 * (lat/lng → track meters). Nothing is re-centered onto buoys.
 * Heading is stored in track-meter radians (`headingSpace: 'trackMeters'`).
 */
function ghostFromSessionRows(parsed, geo, options = {}) {
  if (parsed.errors?.length) {
    return { ghost: null, track: null, errors: parsed.errors, warnings: [] };
  }
  if (!geo?.origin || !Number.isFinite(geo.origin.lat) || !Number.isFinite(geo.origin.lng)) {
    return { ghost: null, track: null, errors: ['A geo origin is required to project GPS into track meters'], warnings: [] };
  }

  const warnings = [];
  // The whole file is the ride. Picking the "best" lap drops the path before
  // the gate and any later laps, even though those points are in the CSV.
  const ride = orderSessionRows(parsed.rows);
  if (ride.rows.length < 2) {
    return { ghost: null, track: null, errors: ['Not enough GPS samples to build a ghost'], warnings };
  }

  const lapRows = ride.rows;
  const useLapElapsed = ride.useLapElapsed;
  const t0 = useLapElapsed
    ? lapRows.find(r => Number.isFinite(r._lapElapsed))?._lapElapsed ?? 0
    : lapRows.find(r => Number.isFinite(r._tUnix))?._tUnix ?? 0;

  const distToOrigin = sessionDistanceToGeoOrigin(lapRows, geo);
  if (Number.isFinite(distToOrigin) && distToOrigin > 800) {
    warnings.push(
      `Session GPS is ~${Math.round(distToOrigin)} m from this track’s map anchor — ` +
      `confirm the Orlando (or correct) geo track is selected`
    );
  }

  const rotationDeg = geo.rotationDeg || 0;
  const maxFrames = options.maxFrames ?? SESSION_GHOST_MAX_FRAMES;

  let frames = [];
  let sumSpeed = 0;
  let topSpeed = -Infinity;
  let minSpeed = Infinity;
  let prevM = null;

  const pushFrame = (row) => {
    const m = latLngToMeters(geo, row._lat, row._lon);
    let heading = Number.isFinite(row._headingDeg)
      ? compassToTrackHeadingRad(row._headingDeg, rotationDeg)
      : 0;
    if (prevM) {
      const dx = m.x - prevM.x;
      const dy = m.y - prevM.y;
      if (Math.hypot(dx, dy) > 0.15) heading = Math.atan2(dy, dx);
    }
    prevM = m;

    let elapsed = rowGhostTime(row, t0, useLapElapsed);
    const prevFrame = frames[frames.length - 1];
    if (elapsed == null) elapsed = prevFrame ? prevFrame.time + 0.05 : 0;
    if (prevFrame && Math.abs(elapsed - prevFrame.time) < 0.01) return;
    const speedKmh = Number.isFinite(row._speedKmh) ? row._speedKmh : 0;
    const speedRounded = Math.round(speedKmh * 10) / 10;
    sumSpeed += speedKmh;
    if (speedRounded > topSpeed) topSpeed = speedRounded;
    if (speedRounded < minSpeed) minSpeed = speedRounded;
    frames.push({
      time: Math.round(elapsed * 1000) / 1000,
      x: Math.round(m.x * 100) / 100,
      y: Math.round(m.y * 100) / 100,
      heading: Math.round(heading * 1000) / 1000,
      headingSpace: 'trackMeters',
      speedKmh: speedRounded
    });
  };

  // Ground distance from full-resolution GPS path (before replay resampling).
  let distance = 0;
  for (let i = 1; i < lapRows.length; i++) {
    distance += haversineMeters(
      { lat: lapRows[i - 1]._lat, lng: lapRows[i - 1]._lon },
      { lat: lapRows[i]._lat, lng: lapRows[i]._lon }
    );
  }

  for (let i = 0; i < lapRows.length; i++) pushFrame(lapRows[i]);

  const smoothed = smoothSparseGhostFrames(frames, { maxFrames });
  frames = smoothed.frames;
  if (smoothed.smoothed) {
    warnings.push(`Smoothed ${smoothed.sampleHz.toFixed(1)} Hz GPS to ${SESSION_GHOST_TARGET_HZ} Hz`);
  }

  if (distance < 15) {
    warnings.push(`Session only covers ~${distance.toFixed(1)} m — replay will look nearly stationary`);
  }

  const time = frames[frames.length - 1].time;
  const ghost = {
    trackKey: options.trackKey || 'session',
    source: options.source || 'sessionCsv',
    sessionId: parsed.meta.SessionId || null,
    riderLabel: options.riderLabel || null,
    geoBound: true,
    sampleHz: smoothed.sampleHz || null,
    smoothed: !!smoothed.smoothed,
    topSpeed: topSpeed === -Infinity ? 0 : topSpeed,
    minSpeed: minSpeed === Infinity ? 0 : minSpeed,
    time,
    distance: Math.round(distance * 10) / 10,
    avgSpeed: time > 0 ? (distance / time) * 3.6 : (sumSpeed / Math.max(frames.length, 1)),
    frames
  };

  return { ghost, track: null, errors: [], warnings, meta: parsed.meta, lapKey: 'session' };
}

/** Convert an eFoil Racing session CSV into a simulator ghost. */
export function sessionCsvToGhost(csvText, geo, options = {}) {
  return ghostFromSessionRows(parseSessionCsv(csvText), geo, { ...options, source: 'sessionCsv' });
}

/** Convert an eFoil Racing GPX export into a simulator ghost. */
export function sessionGpxToGhost(gpxText, geo, options = {}) {
  return ghostFromSessionRows(parseSessionGpx(gpxText), geo, { ...options, source: 'sessionGpx' });
}

/**
 * Build a minimal geo-anchored track that fits a session GPS path so the
 * simulator can show satellite imagery + play the ghost without a designer track.
 */
function trackFromSessionParsed(parsed, options = {}) {
  if (parsed.errors.length) {
    return { track: null, ghost: null, errors: parsed.errors, warnings: [] };
  }

  const rows = parsed.rows;
  const lats = rows.map(r => r._lat);
  const lons = rows.map(r => r._lon);
  const origin = {
    lat: lats.reduce((a, b) => a + b, 0) / lats.length,
    lng: lons.reduce((a, b) => a + b, 0) / lons.length
  };
  const geo = { origin, rotationDeg: 0 };

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const meters = rows.map(r => {
    const m = latLngToMeters(geo, r._lat, r._lon);
    minX = Math.min(minX, m.x); maxX = Math.max(maxX, m.x);
    minY = Math.min(minY, m.y); maxY = Math.max(maxY, m.y);
    return m;
  });

  // Pad so tiny sessions still get a sensible map frame
  const pad = Math.max(40, 0.15 * Math.max(maxX - minX, maxY - minY, 1));
  minX -= pad; maxX += pad; minY -= pad; maxY += pad;

  const firstMoving = rows.find(r => (r._speedKmh || 0) > 3) || rows[0];
  const startM = latLngToMeters(geo, firstMoving._lat, firstMoving._lon);
  const startHeading = Number.isFinite(firstMoving._headingDeg)
    ? compassToTrackHeadingRad(firstMoving._headingDeg, 0) * 180 / Math.PI
    : 90;

  const track = {
    schemaVersion: TRACK_SCHEMA_VERSION,
    name: options.name || 'Session Replay',
    author: options.author || '',
    notes: options.note || (parsed.meta.SessionId
      ? `Imported session ${parsed.meta.SessionId}`
      : 'Imported from session CSV'),
    scale: 4,
    buoys: [
      { x: maxX, y: maxY, type: 'marker' },
      { x: maxX, y: minY, type: 'marker' },
      { x: minX, y: minY, type: 'marker' },
      { x: minX, y: maxY, type: 'marker' }
    ],
    gate: {
      sameStartFinish: true,
      directional: false,
      directionalFinish: false,
      direction: { x: 1, y: 0 },
      start: {
        x1: startM.x - 8, y1: startM.y - 2,
        x2: startM.x + 8, y2: startM.y + 2
      },
      finish: null
    },
    startPosition: {
      x: Math.round(startM.x * 10) / 10,
      y: Math.round(startM.y * 10) / 10,
      headingDeg: Math.round(startHeading)
    },
    geo
  };

  const converted = ghostFromSessionRows(parsed, geo, {
    trackKey: options.trackKey || 'session',
    riderLabel: options.riderLabel,
    maxFrames: options.maxFrames,
    source: options.source
  });

  return {
    track,
    ghost: converted.ghost,
    errors: converted.errors,
    warnings: converted.warnings,
    meta: parsed.meta,
    spanM: { w: maxX - minX, h: maxY - minY, samples: meters.length }
  };
}

export function trackFromSessionCsv(csvText, options = {}) {
  return trackFromSessionParsed(parseSessionCsv(csvText), {
    ...options,
    source: 'sessionCsv',
    note: options.note
  });
}

export function trackFromSessionGpx(gpxText, options = {}) {
  return trackFromSessionParsed(parseSessionGpx(gpxText), {
    ...options,
    source: 'sessionGpx',
    note: 'Imported from session GPX'
  });
}

// ── Course layouts ──────────────────────────────────────────────────────────
// Laps compare across every course with the same layout, wherever it sits on
// the map: the same buoys in metres, rounded in the same order and on the same
// sides, through the same gate. Place, rotation on the map, name, rider start
// and racing lines do not count. Positions are taken from the start gate, so
// a copy moved inside the designer's metre grid is still the same layout.

function layoutAnchor(track) {
  const s = track?.gate?.start;
  if (isSegment(s)) return { x: s.x1, y: s.y1 };
  const first = (track?.buoys || []).find(b => b && b.type !== 'marker' && Number.isFinite(b.x));
  return first ? { x: first.x, y: first.y } : { x: 0, y: 0 };
}

/** The point layout positions are measured from; ghosts move between copies by it. */
export function layoutOrigin(track) {
  return layoutAnchor(track);
}

function layoutHash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/**
 * A short key shared by every course with the same layout, or null when the
 * course has no turn buoys. Positions count to the whole metre.
 */
export function layoutKey(track) {
  if (!track || !Array.isArray(track.buoys)) return null;
  const copy = { buoys: track.buoys, visits: track.visits ? track.visits.slice() : undefined };
  ensureVisits(copy);
  if (!copy.visits.length) return null;
  const o = layoutAnchor(track);
  const m = v => Math.round(Number(v)) || 0;
  const pt = (x, y) => `${m(x - o.x)},${m(y - o.y)}`;
  const parts = copy.visits.map(v => {
    const b = track.buoys[v.buoy];
    // Neutral and 360° turns are other courses than a plain left or right.
    const side = { left: 'L', right: 'R', neutral: 'N', '360-left': 'OL', '360-right': 'OR' };
    return `${pt(b.x, b.y)}${side[normalizePassSide(v.side)] || 'R'}`;
  });
  const g = track.gate || {};
  const seg = s => (isSegment(s) ? `${pt(s.x1, s.y1)}>${pt(s.x2, s.y2)}` : '-');
  const same = g.sameStartFinish !== false;
  parts.push(`g${seg(g.start)}${same ? '' : '|' + seg(g.finish)}${g.directional ? 'd' : ''}${!same && g.directionalFinish ? 'f' : ''}`);
  return 'L' + layoutHash(parts.join(';'));
}

/** The place part of a course name: "Race Days 2026 - Heathrow" gives "Heathrow". */
export function coursePlaceLabel(name) {
  const text = String(name || '').trim();
  const cut = text.lastIndexOf(' - ');
  return cut > 0 ? text.slice(cut + 3).trim() || text : text;
}
