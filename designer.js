////////////////////////////////////////////////////////////
// designer.js — eFoil Racing Track Designer
////////////////////////////////////////////////////////////
// Visual editor for the declarative track format defined in
// trackSchema.js. Drafts are handed to the simulator through
// localStorage (Test Ride) or compressed share URLs.
////////////////////////////////////////////////////////////

import {
  createDefaultTrack, validateTrack, trackStats, trackBBox,
  encodeTrackForUrl, decodeTrackFromParam, serializeTrack,
  saveDraft, loadDraft,
  hasGeo, metersToLatLng, latLngToMeters, groundDistanceMeters,
  latLngToWorldPx, worldPxToLatLng, metersPerPixel,
  LINE_CAPTURE_KEY, LINE_RECORD_META_KEY,
  RACING_LINE_COLORS, newRacingLineId, defaultRacingLineName,
  buildRacingLineFromGhost, sampleCentripetalPolyline,
  BUILTIN_TRACK_PRESETS, loadUserTrackPresets, globalTrackPresets, loadGlobalTrackLibrary,
  saveUserTrackPreset,
  deleteUserTrackPreset, getTrackPresetById, sharedTrackById, setGlobalTrackLibrary,
  flipTrackLayout, patchUserTrackPreset, replaceUserTrackPreset, countryFlagEmoji,
  placeFromTrack, movedPlace, migrateTrackSchema,
  trackFromEntry, trackPrint, setDraftAside, draftAside, forgetDraftAside, layoutKey, trackSubmission,
  ensureVisits, normalizePassSide, passSideLabel,
  firstVisitNumber, visitNumbersForBuoy,
  storedRounding, normalizeBuoyColorScheme, buoyColorSide, turnBuoyPaint, MARKER_BUOY_FILL,
  groupPresetsByCountry, exportTrackLibrary, parseTrackImport, mergeImportedTrackPresets,
  ensureStartTechnique, nominalLapTimeSec, nominalLapDistanceM
} from './trackSchema.js';
import { addTurn, createHistory, deleteSelection, setBuoyType } from './trackEdit.js';
import { keyIsForField } from './keyFocus.js';
import { keepCloseClear } from './appClose.js';
import { keepTopClear } from './safeTop.js';
import { checkWriteToken, keepWriteToken, putCatalogueTrack, removeCatalogueTrack, writeToken } from './cloud.js';

// --- DOM ---
const canvas = document.getElementById('designCanvas');
let ctx = canvas.getContext('2d');
const wrap = document.getElementById('canvasWrap');

const els = {
  trackName: document.getElementById('trackName'),
  trackAuthor: document.getElementById('trackAuthor'),
  buoyColorScheme: document.getElementById('buoyColorScheme'),
  buoyColorLegend: document.getElementById('buoyColorLegend'),
  trackNotes: document.getElementById('trackNotes'),
  startTimetrial: document.getElementById('startTimetrial'),
  startElimination: document.getElementById('startElimination'),
  startNotes: document.getElementById('startNotes'),
  chkSameStartFinish: document.getElementById('chkSameStartFinish'),
  chkDirectional: document.getElementById('chkDirectional'),
  chkDirectionalFinish: document.getElementById('chkDirectionalFinish'),
  rowDirection: document.getElementById('rowDirection'),
  selDirection: document.getElementById('selDirection'),
  buoyList: document.getElementById('buoyList'),
  buoyProps: document.getElementById('buoyProps'),
  buoyType: document.getElementById('buoyType'),
  buoyRounding: document.getElementById('buoyRounding'),
  rowRounding: document.getElementById('rowRounding'),
  rowOptimalSpeed: document.getElementById('rowOptimalSpeed'),
  buoyOptimalSpeed: document.getElementById('buoyOptimalSpeed'),
  buoyX: document.getElementById('buoyX'),
  buoyY: document.getElementById('buoyY'),
  btnDeleteBuoy: document.getElementById('btnDeleteBuoy'),
  btnAddVisit: document.getElementById('btnAddVisit'),
  stats: document.getElementById('stats'),
  warnings: document.getElementById('warnings'),
  toolGateFinish: document.getElementById('toolGateFinish'),
  shareModal: document.getElementById('shareModal'),
  shareUrl: document.getElementById('shareUrl'),
  qrContainer: document.getElementById('qrContainer'),
  importFile: document.getElementById('importFile'),
  chkGeoMap: document.getElementById('chkGeoMap'),
  geoControls: document.getElementById('geoControls'),
  geoSearch: document.getElementById('geoSearch'),
  geoRotation: document.getElementById('geoRotation'),
  geoRotationSlider: document.getElementById('geoRotationSlider'),
  geoOriginInfo: document.getElementById('geoOriginInfo'),
  geoMapDiv: document.getElementById('geoMap'),
  lineList: document.getElementById('lineList')
};

// --- State ---
let track = null;
let view = { cx: 80, cy: 60, pxPerM: 4 };
let mode = 'select'; // select | addTurn | addMarker | gateStart | gateFinish | start | geoMove
// { kind:'buoy', index } | { kind:'visit', index, onMap } | null. `onMap` means the
// buoy itself was picked on the water, not one turn in the course order.
let selection = null;
let showDistanceLegs = true;
let drag = null;
let suppressVisitClick = false;
const steps = createHistory();
let geoOn = false;
let map = null; // Leaflet map, created lazily

const BUOY_HIT_PX = 14;
const HANDLE_HIT_PX = 10;
// A finger is less exact than a mouse, and shakes more.
const TOUCH_REACH = 1.8;
const DRAG_FROM_PX = { mouse: 3, touch: 8 };

// --- Poster render target (briefing PNG export) ---
// When set, the draw helpers render into the poster canvas instead of the
// live editor canvas. cssSize() reports the poster layout size. Leaflet is
// bypassed; geo tracks use poster.geo (north-up mercator, same as the map).
let poster = null; // { ctx, w, h, geo? }

// --- Coordinate transforms (CSS pixels <-> track meters) ---
function cssSize() {
  if (poster) return { w: poster.w, h: poster.h };
  return { w: canvas.clientWidth, h: canvas.clientHeight };
}
function geoActive() {
  if (poster) return false;
  return geoOn && map && hasGeo(track);
}
function mToPx(mx, my) {
  if (poster?.geo) return posterMetersToPx(mx, my);
  if (geoActive()) {
    const ll = metersToLatLng(track.geo, mx, my);
    const pt = map.latLngToContainerPoint([ll.lat, ll.lng]);
    return { x: pt.x, y: pt.y };
  }
  const { w, h } = cssSize();
  return {
    x: w / 2 + (mx - view.cx) * view.pxPerM,
    y: h / 2 - (my - view.cy) * view.pxPerM
  };
}
function pxToM(px, py) {
  if (poster?.geo) return posterPxToMeters(px, py);
  if (geoActive()) {
    const ll = map.containerPointToLatLng(L.point(px, py));
    return latLngToMeters(track.geo, ll.lat, ll.lng);
  }
  const { w, h } = cssSize();
  return {
    x: view.cx + (px - w / 2) / view.pxPerM,
    y: view.cy - (py - h / 2) / view.pxPerM
  };
}

function posterMetersToPx(mx, my) {
  const g = poster.geo;
  const ll = metersToLatLng(track.geo, mx, my);
  const wp = latLngToWorldPx(ll.lat, ll.lng, g.z);
  return { x: g.ox + wp.x * g.s, y: g.oy + wp.y * g.s };
}

function posterPxToMeters(px, py, g = poster.geo) {
  const wp = { x: (px - g.ox) / g.s, y: (py - g.oy) / g.s };
  const ll = worldPxToLatLng(wp.x, wp.y, g.z);
  return latLngToMeters(track.geo, ll.lat, ll.lng);
}
const snap = v => Math.round(v * 10) / 10;

// --- Track defaults / loading ---
const isColour = c => /^#[0-9a-f]{3,8}$/i.test(c);
const textOr = (v, other) => (typeof v === 'string' ? v : other);

function withDefaults(t) {
  if (!Array.isArray(t.buoys)) t.buoys = [];
  t.name = textOr(t.name, '');
  t.author = textOr(t.author, '');
  t.notes = textOr(t.notes, '');
  migrateTrackSchema(t);
  ensureVisits(t);
  (t.buoys || []).forEach(b => {
    if (b.type !== 'marker') b.type = 'turn';
    if (b.type === 'turn') b.rounding = storedRounding(b.rounding);
    if (b.apexRadius == null) b.apexRadius = 40;
    if (b.type === 'turn' && b.optimalSpeed == null) b.optimalSpeed = 30;
  });
  if (!t.gate || typeof t.gate !== 'object') t.gate = { sameStartFinish: true, start: null, finish: null };
  const d = t.gate.direction;
  if (!d || !Number.isFinite(d.x) || !Number.isFinite(d.y)) t.gate.direction = { x: 1, y: 0 };
  t.racingLines = (Array.isArray(t.racingLines) ? t.racingLines : []).filter(l => l && typeof l === 'object');
  t.racingLines.forEach((line, i) => {
    if (typeof line.id !== 'string' || !line.id) line.id = newRacingLineId();
    if (typeof line.name !== 'string' || !line.name) line.name = defaultRacingLineName(i);
    if (!isColour(line.color)) line.color = RACING_LINE_COLORS[i % RACING_LINE_COLORS.length];
    if (line.visible == null) line.visible = true;
    if (!Array.isArray(line.points)) line.points = [];
  });
  if (t.racingLines.length && !t.racingLines.some(l => l.chase)) {
    const recorded = t.racingLines.find(l => l.points?.length >= 2) || t.racingLines[0];
    recorded.chase = true;
  }
  t.buoyColorScheme = normalizeBuoyColorScheme(t.buoyColorScheme);
  return t;
}

function loadInitialTrack() {
  const params = new URLSearchParams(window.location.search);
  if (params.has('data')) {
    const { track: decoded, errors } = decodeTrackFromParam(params.get('data'));
    // Left in the address, the link would undo every change at the next reload.
    params.delete('data');
    const query = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? '?' + query : ''));
    if (decoded) {
      setDraftAside(decoded);
      localStorage.removeItem(ACTIVE_SAVED_KEY);
      localStorage.removeItem(ACTIVE_SHARED_KEY);
      return withDefaults(decoded);
    }
    alert('This share link could not be read:\n' + errors.join('\n'));
  }
  const draft = loadDraft();
  if (draft) return withDefaults(draft);
  return withDefaults(createDefaultTrack());
}

// --- Undo and redo ---
// A step is the whole track, and which saved track it is a version of: without
// that, undoing past "Open" would leave Save pointing at the wrong one.
function noteStep() {
  return steps.note(trackPrint(track), { ...active });
}

function goToStep(step) {
  if (!step) return;
  const placed = hasGeo(track);
  track = withDefaults(JSON.parse(step.state));
  selection = null;
  setActive(entryOf(step.tag) ? step.tag : null);
  keepDraft();
  if (hasGeo(track) !== placed) setGeoOn(hasGeo(track));
  if (mode !== 'select') setMode('select');
  refreshOnly();
}

function undo() {
  cancelDrag();
  leaveField();
  goToStep(steps.undo());
}

function redo() {
  cancelDrag();
  leaveField();
  goToStep(steps.redo());
}

// A value typed in belongs to what was selected when it was typed, so the field
// is left, which stores it, before anything else can be picked.
function leaveField() {
  const el = document.activeElement;
  if (el && /^(?:INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) el.blur();
}
document.addEventListener('pointerdown', e => {
  if (e.target !== document.activeElement) leaveField();
}, true);

// --- Commit pipeline ---
let draftKept = true;

function keepDraft() {
  draftKept = saveDraft(track);
  showState();
}

// Every finished change ends here. The step for undo is taken by comparing, so
// nothing has to announce itself first and nothing can be forgotten.
function commit() {
  keepDraft();
  noteStep();
  refreshUI();
  draw();
}
function refreshOnly() {
  refreshUI();
  draw();
}

// --- Canvas sizing ---
// The map runs under a phone's camera island and home bar. The figures on it don't.
const edge = { left: 0, bottom: 0 };
const safeInset = side => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(`--safe-${side}`)) || 0;

function resizeCanvas() {
  const at = wrap.getBoundingClientRect();
  edge.left = Math.max(0, safeInset('left') - at.left);
  edge.bottom = Math.max(0, safeInset('bottom') - (window.innerHeight - at.bottom));
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(wrap.clientWidth * dpr));
  canvas.height = Math.max(1, Math.round(wrap.clientHeight * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (map) map.invalidateSize({ animate: false });
  draw();
}
new ResizeObserver(resizeCanvas).observe(wrap);

function fitView() {
  if (geoActive()) {
    fitMapToTrack();
    return;
  }
  const bbox = trackBBox(track);
  if (!bbox) return;
  const { w, h } = cssSize();
  const pad = 1.25;
  const spanX = Math.max(bbox.w, 40) * pad;
  const spanY = Math.max(bbox.h, 40) * pad;
  view.cx = (bbox.minX + bbox.maxX) / 2;
  view.cy = (bbox.minY + bbox.maxY) / 2;
  view.pxPerM = Math.min(w / spanX, h / spanY);
  view.pxPerM = Math.max(0.4, Math.min(25, view.pxPerM));
  draw();
}

// --- Geo map (Leaflet, driven programmatically by the canvas handlers) ---
function ensureMap() {
  if (map) return map;
  map = L.map('geoMap', {
    zoomControl: false,
    attributionControl: true,
    dragging: false,
    scrollWheelZoom: false,
    doubleClickZoom: false,
    boxZoom: false,
    keyboard: false,
    touchZoom: false,
    zoomSnap: 0,
    zoomAnimation: false,
    fadeAnimation: false,
    markerZoomAnimation: false,
    inertia: false
  });
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 19,
    attribution: 'Imagery &copy; Esri &mdash; Esri, Maxar, Earthstar Geographics'
  }).addTo(map);
  map.setView([45.0, 10.0], 4);
  map.on('move zoom moveend zoomend', draw);
  return map;
}

function setGeoOn(on) {
  geoOn = on;
  if (!on && mode === 'geoMove') setMode('select');
  els.geoMapDiv.classList.toggle('on', on);
  els.geoControls.style.display = on ? '' : 'none';
  setInput(els.chkGeoMap, on);
  if (on) {
    ensureMap();
    map.invalidateSize({ animate: false });
    if (hasGeo(track)) fitMapToTrack();
  } else {
    fitView();
  }
  refreshOnly();
}

function bboxCenter() {
  const b = trackBBox(track);
  return b ? { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 } : { x: 0, y: 0 };
}

function fitMapToTrack() {
  if (!map || !hasGeo(track)) return;
  const b = trackBBox(track);
  if (!b) return;
  const corners = [
    [b.minX, b.minY], [b.minX, b.maxY], [b.maxX, b.minY], [b.maxX, b.maxY]
  ].map(([x, y]) => {
    const ll = metersToLatLng(track.geo, x, y);
    return [ll.lat, ll.lng];
  });
  map.fitBounds(L.latLngBounds(corners).pad(0.3), { animate: false });
  draw();
}

// Anchor (or re-anchor) the track so its bounding-box center lands on lat/lng.
function anchorTrackAt(lat, lng) {
  if (!track.geo || !track.geo.origin) {
    track.geo = { origin: { lat, lng }, rotationDeg: 0 };
  }
  const c = bboxCenter();
  const cur = metersToLatLng(track.geo, c.x, c.y);
  track.geo.origin.lat += lat - cur.lat;
  track.geo.origin.lng += lng - cur.lng;
}

// Change rotation while keeping the track's bbox center fixed on the map.
function setRotation(deg) {
  if (!hasGeo(track)) return;
  const c = bboxCenter();
  const before = metersToLatLng(track.geo, c.x, c.y);
  track.geo.rotationDeg = deg;
  const after = metersToLatLng(track.geo, c.x, c.y);
  track.geo.origin.lat += before.lat - after.lat;
  track.geo.origin.lng += before.lng - after.lng;
}

// --- Rendering ---
function draw() {
  const { w, h } = cssSize();
  if (w === 0 || h === 0 || !track) return;

  if (geoOn) {
    // Satellite imagery shows through the transparent canvas
    ctx.clearRect(0, 0, w, h);
    if (!geoActive()) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      const msg = 'Find your venue (search above the rotation control), then press "Move track to map center"';
      ctx.font = '14px sans-serif';
      const tw = ctx.measureText(msg).width;
      ctx.fillRect(w / 2 - tw / 2 - 14, h / 2 - 24, tw + 28, 44);
      ctx.fillStyle = '#fff';
      ctx.fillText(msg, w / 2 - tw / 2, h / 2 + 3);
      return;
    }
    // Keep px-per-meter in sync with the map zoom for snapping/hit logic
    const a = mToPx(0, 0), b = mToPx(10, 0);
    view.pxPerM = Math.hypot(b.x - a.x, b.y - a.y) / 10;
  } else {
    // Water background
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1f7ea0');
    grad.addColorStop(1, '#155f7c');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    drawGrid(w, h);
  }

  drawSequenceLine();
  drawRacingLines();
  drawGates();
  drawStartPos();
  drawBuoys();
  drawScaleBar(w, h);
}

function drawGrid(w, h) {
  const minor = 10, major = 50;
  const topLeft = pxToM(0, 0);
  const botRight = pxToM(w, h);
  if (view.pxPerM * minor > 5) {
    drawGridLines(topLeft, botRight, minor, 'rgba(255,255,255,0.06)');
  }
  drawGridLines(topLeft, botRight, major, 'rgba(255,255,255,0.14)', true);
}

function drawGridLines(topLeft, botRight, step, color, labels = false) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.font = '10px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  const x0 = Math.floor(topLeft.x / step) * step;
  for (let x = x0; x <= botRight.x; x += step) {
    const p = mToPx(x, 0);
    ctx.beginPath();
    ctx.moveTo(p.x, 0);
    ctx.lineTo(p.x, cssSize().h);
    ctx.stroke();
    if (labels) ctx.fillText(`${x}m`, p.x + 3, cssSize().h - 6 - edge.bottom);
  }
  const y0 = Math.floor(botRight.y / step) * step;
  for (let y = y0; y <= topLeft.y; y += step) {
    const p = mToPx(0, y);
    ctx.beginPath();
    ctx.moveTo(0, p.y);
    ctx.lineTo(cssSize().w, p.y);
    ctx.stroke();
    if (labels) ctx.fillText(`${y}m`, 4 + edge.left, p.y - 3);
  }
}

function drawSequenceLine() {
  if (!poster && !showDistanceLegs) return;
  ensureVisits(track);
  const visits = track.visits || [];
  if (visits.length < 2) return;
  const pts = visits.map(v => track.buoys[v.buoy]).filter(b => b && Number.isFinite(b.x));
  if (pts.length < 2) return;

  const sameMark = (a, b) => a === b || (a.x === b.x && a.y === b.y);
  const close = !sameMark(pts[0], pts[pts.length - 1]);
  const legs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    if (!sameMark(pts[i], pts[i + 1])) legs.push([pts[i], pts[i + 1]]);
  }
  if (close) legs.push([pts[pts.length - 1], pts[0]]);
  if (!legs.length) return;

  ctx.save();
  ctx.strokeStyle = 'rgba(124,252,0,0.5)';
  ctx.lineWidth = 2;
  ctx.setLineDash([8, 6]);
  legs.forEach(([cur, next]) => {
    const a = mToPx(cur.x, cur.y);
    const b = mToPx(next.x, next.y);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  });
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgb(124,252,0)';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  legs.forEach(([cur, next]) => {
    const a = mToPx(cur.x, cur.y);
    const b = mToPx(next.x, next.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    drawArrowhead(mid.x, mid.y, ang, 9);

    const distM = hasGeo(track)
      ? groundDistanceMeters(track.geo, cur.x, cur.y, next.x, next.y)
      : Math.hypot(next.x - cur.x, next.y - cur.y);
    const off = segLen > 0 ? 20 : 0;
    const lx = mid.x - Math.sin(ang) * off;
    const ly = mid.y + Math.cos(ang) * off;
    ctx.fillText(`${distM.toFixed(1)} m`, lx, ly);
  });
  ctx.restore();
}

function drawArrowhead(x, y, angle, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.6, size * 0.55);
  ctx.lineTo(-size * 0.6, -size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawRacingLines() {
  if (!track.racingLines?.length) return;
  track.racingLines.forEach(line => {
    if (line.visible === false || !line.points || line.points.length < 2) return;
    const pts = sampleCentripetalPolyline(line.points, 1).map(p => mToPx(p.x, p.y));
    const color = line.color || RACING_LINE_COLORS[0];

    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    pts.forEach((p, i) => {
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.fillStyle = color;
    let distAlong = 0;
    const arrowSpacing = 42;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const segLen = Math.hypot(b.x - a.x, b.y - a.y);
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      let d = arrowSpacing - (distAlong % arrowSpacing);
      while (d <= segLen) {
        const t = d / segLen;
        drawArrowhead(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, ang, 7);
        d += arrowSpacing;
      }
      distAlong += segLen;
    }
    ctx.restore();
  });
}

function drawBuoys() {
  const selBuoy = selectedBuoyIndex();
  track.buoys.forEach((b, i) => {
    const p = mToPx(b.x, b.y);
    const isTurn = b.type !== 'marker';
    const r = isTurn ? 10 : 5;

    if (isTurn) drawVisitHints(i, p, r);

    const paint = isTurn
      ? turnBuoyPaint(track.buoyColorScheme, buoyColorSide(track, i))
      : { fill: MARKER_BUOY_FILL, stroke: '#fff', label: '#222' };
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = paint.fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = paint.stroke;
    ctx.stroke();

    if (isTurn) {
      const visitsHere = visitNumbersForBuoy(track, i);
      const label = visitsHere[0] ?? '?';
      ctx.fillStyle = paint.label;
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(label), p.x, p.y + 0.5);
      if (visitsHere.length > 1) {
        ctx.fillStyle = '#ffe44d';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(visitsHere.slice(1).join('/'), p.x + r + 6, p.y + 0.5);
      }
      ctx.textAlign = 'start';
      ctx.textBaseline = 'alphabetic';
    }

    if (selBuoy === i) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = '#36b6e5';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  });
}

function selectedBuoyIndex() {
  if (selection?.kind === 'buoy') return selection.index;
  if (selection?.kind === 'visit') {
    const v = track.visits?.[selection.index];
    return v ? v.buoy : null;
  }
  return null;
}

function inboundHeadingForVisit(visitIndex) {
  const v = track.visits[visitIndex];
  const b = track.buoys[v.buoy];
  let from = null;
  if (visitIndex > 0) {
    from = track.buoys[track.visits[visitIndex - 1].buoy];
  } else if (track.startPosition && Number.isFinite(track.startPosition.x)) {
    from = track.startPosition;
  } else if (track.visits.length > 1) {
    from = track.buoys[track.visits[track.visits.length - 1].buoy];
  }
  if (!from || (from.x === b.x && from.y === b.y)) return Math.PI / 2;
  return Math.atan2(b.y - from.y, b.x - from.x);
}

function inboundHeadingRad(buoyIndex) {
  const at = (track.visits || []).findIndex(v => v.buoy === buoyIndex);
  if (at >= 0) return inboundHeadingForVisit(at);
  const b = track.buoys[buoyIndex];
  let from = null;
  for (let j = buoyIndex - 1; j >= 0; j--) {
    if (track.buoys[j].type !== 'marker') {
      from = track.buoys[j];
      break;
    }
  }
  if (!from && track.startPosition && Number.isFinite(track.startPosition.x)) {
    from = track.startPosition;
  }
  if (!from) return Math.PI / 2;
  return Math.atan2(b.y - from.y, b.x - from.x);
}

function drawVisitHints(buoyIndex, p, r) {
  const at = (track.visits || [])
    .map((v, i) => ({ v, i }))
    .filter(x => x.v.buoy === buoyIndex);
  if (!at.length) {
    const side = track.buoys[buoyIndex].rounding;
    if (side) drawPassSideHint(buoyIndex, p, r + 8, normalizePassSide(side), '#fff', null);
    return;
  }
  at.forEach((entry, pass) => {
    const radius = r + 8 + pass * 10;
    const color = pass === 0 ? '#fff' : '#ffe44d';
    drawPassSideHint(buoyIndex, p, radius, normalizePassSide(entry.v.side), color, entry.i);
  });
}

function strokeShortArc(p, r, a0, a1, tip, color) {
  const size = 6.5;
  const trim = (size * 0.85) / r;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  // a0 → a1 is the short clockwise sweep. Never take the long way around.
  if (tip.a === a1) ctx.arc(p.x, p.y, r, a0, a1 - trim, false);
  else ctx.arc(p.x, p.y, r, a0 + trim, a1, false);
  ctx.stroke();
  const ex = p.x + r * Math.cos(tip.a);
  const ey = p.y + r * Math.sin(tip.a);
  drawArrowhead(
    ex + Math.cos(tip.tang) * size * 0.55,
    ey + Math.sin(tip.tang) * size * 0.55,
    tip.tang,
    size
  );
  ctx.restore();
}

function draw360Hint(p, r, fwd, goRight, color) {
  const size = 6.5;
  const gapPx = 4;
  const open = Math.max(0.18, (size * 1.55 + gapPx) / r);
  const sweep = Math.PI * 2 - open;
  const a0 = fwd + Math.PI;
  const dir = goRight ? 1 : -1;
  const a1 = a0 + dir * sweep;
  const tang = a1 + dir * Math.PI / 2;
  const endTrim = (size * 0.7) / r;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(p.x, p.y, r, a0, a1 - dir * endTrim, dir < 0);
  ctx.stroke();
  const ex = p.x + r * Math.cos(a1);
  const ey = p.y + r * Math.sin(a1);
  drawArrowhead(
    ex + Math.cos(tang) * size * 0.55,
    ey + Math.sin(tang) * size * 0.55,
    tang,
    size
  );
  ctx.restore();
}

// Pass-side hint: Right/Left = path on that side; 360 Left/Right = almost-full wrap.
function drawPassSideHint(buoyIndex, p, r, side, color = '#fff', visitIndex = null) {
  const b = track.buoys[buoyIndex];
  const h = (visitIndex != null)
    ? inboundHeadingForVisit(visitIndex)
    : inboundHeadingRad(buoyIndex);
  const ahead = mToPx(b.x + Math.cos(h) * 8, b.y + Math.sin(h) * 8);
  const fwd = Math.atan2(ahead.y - p.y, ahead.x - p.x);

  if (side === '360-left' || side === '360-right' || side === '360') {
    draw360Hint(p, r, fwd, side !== '360-left', color);
    return;
  }

  if (side === 'neutral') {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const sideSign = side === 'right' ? 1 : -1;
  const midA = fwd + sideSign * Math.PI / 2;
  const sweep = Math.PI * 0.85;
  const a0 = midA - sweep / 2;
  const a1 = midA + sweep / 2;
  const fx = Math.cos(fwd);
  const fy = Math.sin(fwd);
  const align = tang => Math.cos(tang) * fx + Math.sin(tang) * fy;
  const cwTip = { a: a1, tang: a1 + Math.PI / 2 };
  const ccwTip = { a: a0, tang: a0 - Math.PI / 2 };
  const tip = align(cwTip.tang) >= align(ccwTip.tang) ? cwTip : ccwTip;
  strokeShortArc(p, r, a0, a1, tip, color);
}

function drawGates() {
  const gate = track.gate;
  if (!gate) return;
  const same = gate.sameStartFinish !== false;
  drawGateSegment(gate.start, same ? 'START / FINISH' : 'START');
  if (!same && gate.finish) drawGateSegment(gate.finish, 'FINISH');

  // Required-direction arrow at the start gate midpoint
  if ((gate.directional || gate.directionalFinish) && gate.start) {
    const seg = (gate.directionalFinish && !same && gate.finish) ? gate.finish : gate.start;
    const mid = mToPx((seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2);
    const d = gate.direction || { x: 1, y: 0 };
    const ang = Math.atan2(-d.y, d.x);
    ctx.fillStyle = 'rgba(255,80,80,0.95)';
    drawArrowhead(mid.x + Math.cos(ang) * 16, mid.y + Math.sin(ang) * 16, ang, 10);
  }
}

function drawGateSegment(seg, label) {
  if (!seg) return;
  const p1 = mToPx(seg.x1, seg.y1);
  const p2 = mToPx(seg.x2, seg.y2);
  ctx.save();
  ctx.strokeStyle = '#FF4444';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.stroke();

  // Endpoint handles (editor chrome, skipped on poster exports)
  if (!poster) {
    [p1, p2].forEach(p => {
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = '#FF4444';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.rect(p.x - 4, p.y - 4, 8, 8);
      ctx.fill();
      ctx.stroke();
    });
  }

  const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  const widthM = Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1);
  ctx.fillText(`${label} (${widthM.toFixed(0)} m)`, mid.x + 8, mid.y - 8);
  ctx.restore();
}

function drawStartPos() {
  const sp = track.startPosition;
  if (!sp || !Number.isFinite(sp.x)) return;
  const p = mToPx(sp.x, sp.y);
  const deg = sp.headingDeg ?? 90;
  const ang = Math.atan2(-Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180));
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(ang);
  ctx.beginPath();
  ctx.moveTo(14, 0);
  ctx.lineTo(-8, 8);
  ctx.lineTo(-4, 0);
  ctx.lineTo(-8, -8);
  ctx.closePath();
  ctx.fillStyle = '#00e5ff';
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  ctx.font = 'bold 10px sans-serif';
  ctx.fillStyle = 'rgba(0,229,255,0.9)';
  ctx.fillText('START POS', p.x + 12, p.y + 16);
}

function drawScaleBar(w, h) {
  const x0 = 16 + (poster ? 0 : edge.left), y0 = h - 22 - (poster ? 0 : edge.bottom);
  let barLenPx, labelM;

  if (geoActive()) {
    // Measure true ground distance along track +x so the bar is accurate at any rotation.
    const pA = mToPx(0, 0);
    const pB = mToPx(50, 0);
    const pxPer50 = Math.hypot(pB.x - pA.x, pB.y - pA.y);
    if (pxPer50 < 5) return;
    labelM = niceRound(50 * (80 / pxPer50));
    barLenPx = pxPer50 * (labelM / 50);
    const dx = (pB.x - pA.x) / pxPer50;
    const dy = (pB.y - pA.y) / pxPer50;
    ctx.save();
    ctx.strokeStyle = '#fff';
    ctx.fillStyle = '#fff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x0 + dx * barLenPx, y0 + dy * barLenPx);
    ctx.moveTo(x0 - dy * 4, y0 + dx * 4);
    ctx.lineTo(x0 + dy * 4, y0 - dx * 4);
    ctx.moveTo(x0 + dx * barLenPx - dy * 4, y0 + dy * barLenPx + dx * 4);
    ctx.lineTo(x0 + dx * barLenPx + dy * 4, y0 + dy * barLenPx - dx * 4);
    ctx.stroke();
    ctx.font = '11px sans-serif';
    ctx.fillText(`${labelM} m`, x0 + dx * barLenPx / 2 - 14, y0 + dy * barLenPx / 2 - 8);
    ctx.restore();
    return;
  }

  const targetPx = 100;
  labelM = niceRound(targetPx / view.pxPerM);
  barLenPx = labelM * view.pxPerM;
  ctx.save();
  ctx.strokeStyle = '#fff';
  ctx.fillStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y0); ctx.lineTo(x0 + barLenPx, y0);
  ctx.moveTo(x0, y0 - 5); ctx.lineTo(x0, y0 + 5);
  ctx.moveTo(x0 + barLenPx, y0 - 5); ctx.lineTo(x0 + barLenPx, y0 + 5);
  ctx.stroke();
  ctx.font = '11px sans-serif';
  ctx.fillText(`${labelM} m`, x0 + barLenPx / 2 - 12, y0 - 8);
  ctx.restore();
}

function niceRound(v) {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
  for (const s of steps) if (v <= s) return s;
  return 1000;
}

// --- Hit testing ---
function hitTest(px, py, reach = 1) {
  const buoy = buoyAt(px, py, reach);
  if (buoy != null) return { kind: 'buoy', index: buoy };
  // Gate endpoints
  const gate = track.gate;
  const segs = [];
  if (gate?.start) segs.push({ which: 'start', seg: gate.start });
  if (gate?.sameStartFinish === false && gate.finish) segs.push({ which: 'finish', seg: gate.finish });
  for (const { which, seg } of segs) {
    const p1 = mToPx(seg.x1, seg.y1);
    const p2 = mToPx(seg.x2, seg.y2);
    if (Math.hypot(px - p1.x, py - p1.y) <= HANDLE_HIT_PX * reach) return { kind: 'gateEnd', which, end: 1 };
    if (Math.hypot(px - p2.x, py - p2.y) <= HANDLE_HIT_PX * reach) return { kind: 'gateEnd', which, end: 2 };
  }
  // Start position marker
  const sp = track.startPosition;
  if (sp && Number.isFinite(sp.x)) {
    const p = mToPx(sp.x, sp.y);
    if (Math.hypot(px - p.x, py - p.y) <= BUOY_HIT_PX * reach) return { kind: 'startPos' };
  }
  // Gate line (move whole gate)
  for (const { which, seg } of segs) {
    const p1 = mToPx(seg.x1, seg.y1);
    const p2 = mToPx(seg.x2, seg.y2);
    if (distToSegment(px, py, p1, p2) <= 7 * reach) return { kind: 'gateLine', which };
  }
  return null;
}

// The nearest buoy under the pointer. Of two at one place, the one on top.
function buoyAt(px, py, reach = 1) {
  let best = null;
  let least = BUOY_HIT_PX * reach;
  track.buoys.forEach((b, i) => {
    const p = mToPx(b.x, b.y);
    const d = Math.hypot(px - p.x, py - p.y);
    if (d <= least) { least = d; best = i; }
  });
  return best;
}

function distToSegment(px, py, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - a.x, py - a.y);
  let t = ((px - a.x) * dx + (py - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

// --- Pointer interaction ---
function eventPos(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

const activePointers = new Map();
let pinch = null;

function pointerCenterAndDist() {
  const pts = [...activePointers.values()];
  if (pts.length < 2) return null;
  return {
    x: (pts[0].x + pts[1].x) / 2,
    y: (pts[0].y + pts[1].y) / 2,
    dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
  };
}

function zoomCanvasAt(p, factor) {
  if (factor === 1) return;
  if (geoOn && map) {
    const newZ = Math.max(3, Math.min(19, map.getZoom() + Math.log2(factor)));
    map.setZoomAround(L.point(p.x, p.y), newZ, { animate: false });
    draw();
    return;
  }
  const before = pxToM(p.x, p.y);
  view.pxPerM = Math.max(0.4, Math.min(25, view.pxPerM * factor));
  const after = pxToM(p.x, p.y);
  view.cx += before.x - after.x;
  view.cy += before.y - after.y;
  draw();
}

function trackPointer(e) {
  activePointers.set(e.pointerId, eventPos(e));
}

function releasePointer(e) {
  activePointers.delete(e.pointerId);
  if (activePointers.size < 2) pinch = null;
  // Of three fingers one is gone: go on from where the other two are.
  else if (pinch) pinch.last = pointerCenterAndDist();
}

function beginPinchIfNeeded() {
  if (activePointers.size !== 2) return;
  const cd = pointerCenterAndDist();
  if (!cd || cd.dist < 2) return;
  cancelDrag();
  pinch = { last: cd };
}

// Moves the picture by this many pixels.
function panBy(dx, dy) {
  if (geoOn && map) {
    const z = map.getZoom();
    map.setView(map.unproject(map.project(map.getCenter(), z).subtract(L.point(dx, dy)), z), z, { animate: false });
    return;
  }
  view.cx -= dx / view.pxPerM;
  view.cy += dy / view.pxPerM;
  draw();
}

// Puts the track back as it was before a drag that isn't going to finish.
function cancelDrag() {
  const was = drag;
  drag = null;
  if (!was || was.kind === 'pan' || was.kind === 'panMap' || was.kind === 'addPending') return;
  track = withDefaults(JSON.parse(steps.now.state));
  refreshOnly();
}

// Block Safari/iOS page zoom gestures over the map area.
['gesturestart', 'gesturechange', 'gestureend'].forEach(type => {
  wrap.addEventListener(type, e => e.preventDefault(), { passive: false });
});

canvas.addEventListener('pointerdown', e => {
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  trackPointer(e);
  beginPinchIfNeeded();
  if (pinch || activePointers.size > 1) return;

  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers */ }
  const p = eventPos(e);
  const m = pxToM(p.x, p.y);
  const touch = e.pointerType !== 'mouse';
  const reach = touch ? TOUCH_REACH : 1;

  // While the map is on but the track is not anchored yet, only allow map panning
  if (geoOn && !geoActive()) {
    drag = { kind: 'panMap', startPx: p, startCenter: map.getCenter() };
    return;
  }

  if (mode === 'geoMove' && geoActive()) {
    drag = {
      kind: 'geoMove',
      startLL: map.containerPointToLatLng(L.point(p.x, p.y)),
      origOrigin: { ...track.geo.origin }
    };
    return;
  }

  // Adding a buoy where one lies already would leave two on top of each other,
  // so a press on a buoy picks it up in those modes too.
  const adding = mode === 'addTurn' || mode === 'addMarker';
  if (mode === 'select' || mode === 'geoMove' || (adding && buoyAt(p.x, p.y, reach) != null)) {
    const hit = hitTest(p.x, p.y, reach);
    if (hit) {
      if (hit.kind === 'buoy') {
        const vi = (track.visits || []).findIndex(v => v.buoy === hit.index);
        selection = { ...(vi >= 0 ? { kind: 'visit', index: vi } : hit), onMap: true };
        const b = track.buoys[hit.index];
        drag = { kind: 'buoy', index: hit.index, offX: b.x - m.x, offY: b.y - m.y };
        refreshUI();
      } else if (hit.kind === 'gateEnd') {
        drag = { kind: 'gateEnd', which: hit.which, end: hit.end };
      } else if (hit.kind === 'gateLine') {
        const seg = track.gate[hit.which];
        drag = { kind: 'gateLine', which: hit.which, startM: m, orig: { ...seg } };
      } else if (hit.kind === 'startPos') {
        const sp = track.startPosition;
        drag = { kind: 'startPos', offX: sp.x - m.x, offY: sp.y - m.y };
      }
      drag.from = p;
      drag.slack = touch ? DRAG_FROM_PX.touch : DRAG_FROM_PX.mouse;
    } else {
      selection = null;
      drag = geoActive()
        ? { kind: 'panMap', startPx: p, startCenter: map.getCenter() }
        : { kind: 'pan', startPx: p, startView: { cx: view.cx, cy: view.cy } };
      refreshUI();
    }
  } else if (adding) {
    drag = { kind: 'addPending', startPx: p };
  } else if (mode === 'addVisit') {
    const buoy = buoyAt(p.x, p.y, reach);
    if (buoy != null && track.buoys[buoy].type !== 'marker') {
      insertVisit(buoy, 'right');
      setMode('select');
      commit();
    }
    return;
  } else if (mode === 'gateStart' || mode === 'gateFinish') {
    const which = (mode === 'gateStart') ? 'start' : 'finish';
    track.gate[which] = { x1: snap(m.x), y1: snap(m.y), x2: snap(m.x), y2: snap(m.y) };
    drag = { kind: 'gateDraw', which };
  } else if (mode === 'start') {
    if (!track.startPosition) track.startPosition = { x: 0, y: 0, headingDeg: 0 };
    track.startPosition.x = snap(m.x);
    track.startPosition.y = snap(m.y);
    drag = { kind: 'startAim', originM: { x: m.x, y: m.y } };
    draw();
  }
});

canvas.addEventListener('pointermove', e => {
  // A mouse that only passes over is not a finger on the glass.
  if (!activePointers.has(e.pointerId)) return;
  trackPointer(e);

  if (pinch && activePointers.size >= 2) {
    e.preventDefault();
    const cd = pointerCenterAndDist();
    if (!cd || cd.dist < 2) return;
    panBy(cd.x - pinch.last.x, cd.y - pinch.last.y);
    zoomCanvasAt(cd, cd.dist / pinch.last.dist);
    pinch.last = cd;
    return;
  }

  if (!drag) return;
  const p = eventPos(e);
  if (drag.slack) {
    if (Math.hypot(p.x - drag.from.x, p.y - drag.from.y) < drag.slack) return;
    drag.slack = 0;
  }
  const m = pxToM(p.x, p.y);

  switch (drag.kind) {
    case 'pan': {
      const dx = (p.x - drag.startPx.x) / view.pxPerM;
      const dy = (p.y - drag.startPx.y) / view.pxPerM;
      view.cx = drag.startView.cx - dx;
      view.cy = drag.startView.cy + dy;
      draw();
      break;
    }
    case 'panMap': {
      const z = map.getZoom();
      const startWorld = map.project(drag.startCenter, z);
      const target = map.unproject(
        startWorld.subtract(L.point(p.x - drag.startPx.x, p.y - drag.startPx.y)), z);
      map.setView(target, z, { animate: false });
      break;
    }
    case 'geoMove': {
      const ll = map.containerPointToLatLng(L.point(p.x, p.y));
      track.geo.origin.lat = drag.origOrigin.lat + (ll.lat - drag.startLL.lat);
      track.geo.origin.lng = drag.origOrigin.lng + (ll.lng - drag.startLL.lng);
      refreshOnly();
      break;
    }
    case 'buoy': {
      const b = track.buoys[drag.index];
      b.x = snap(m.x + drag.offX);
      b.y = snap(m.y + drag.offY);
      refreshOnly();
      break;
    }
    case 'gateEnd': {
      const seg = track.gate[drag.which];
      if (drag.end === 1) { seg.x1 = snap(m.x); seg.y1 = snap(m.y); }
      else { seg.x2 = snap(m.x); seg.y2 = snap(m.y); }
      refreshOnly();
      break;
    }
    case 'gateLine': {
      const dx = m.x - drag.startM.x;
      const dy = m.y - drag.startM.y;
      const seg = track.gate[drag.which];
      seg.x1 = snap(drag.orig.x1 + dx);
      seg.y1 = snap(drag.orig.y1 + dy);
      seg.x2 = snap(drag.orig.x2 + dx);
      seg.y2 = snap(drag.orig.y2 + dy);
      refreshOnly();
      break;
    }
    case 'startPos': {
      track.startPosition.x = snap(m.x + drag.offX);
      track.startPosition.y = snap(m.y + drag.offY);
      refreshOnly();
      break;
    }
    case 'gateDraw': {
      const seg = track.gate[drag.which];
      seg.x2 = snap(m.x);
      seg.y2 = snap(m.y);
      refreshOnly();
      break;
    }
    case 'startAim': {
      const dx = m.x - drag.originM.x;
      const dy = m.y - drag.originM.y;
      if (Math.hypot(dx, dy) > 3 / view.pxPerM * 3) {
        track.startPosition.headingDeg = Math.round(Math.atan2(dy, dx) * 180 / Math.PI);
        refreshOnly();
      }
      break;
    }
  }
});

canvas.addEventListener('pointerup', e => {
  if (!activePointers.has(e.pointerId)) return;
  const wasPinch = !!pinch;
  releasePointer(e);
  if (wasPinch) return;

  const p = eventPos(e);
  if (drag) {
    if (drag.kind === 'addPending') {
      const moved = Math.hypot(p.x - drag.startPx.x, p.y - drag.startPx.y);
      if (moved < 10) {
        const m = pxToM(p.x, p.y);
        const buoy = (mode === 'addTurn')
          ? { x: snap(m.x), y: snap(m.y), type: 'turn', rounding: 'right', apexRadius: 40, optimalSpeed: 30 }
          : { x: snap(m.x), y: snap(m.y), type: 'marker', apexRadius: 40 };
        track.buoys.push(buoy);
        if (mode === 'addTurn') {
          insertVisit(track.buoys.length - 1, 'right');
        } else {
          selection = { kind: 'buoy', index: track.buoys.length - 1 };
        }
      }
    } else if (drag.kind === 'gateDraw') {
      const seg = track.gate[drag.which];
      if (Math.hypot(seg.x2 - seg.x1, seg.y2 - seg.y1) < 2) {
        // Degenerate drag: place a default 30 m vertical gate centered here
        seg.y1 = snap(seg.y1 - 15);
        seg.y2 = snap(seg.y2 + 15);
      }
      setMode('select');
    } else if (drag.kind === 'startAim' || drag.kind === 'geoMove') {
      setMode('select');
    } else if (drag.kind === 'panMap' || drag.kind === 'pan') {
      drag = null;
      return; // panning doesn't modify the track — skip commit
    }
    drag = null;
    commit();
  }
});

canvas.addEventListener('pointercancel', e => {
  releasePointer(e);
  cancelDrag();
});

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  const p = eventPos(e);
  const factor = Math.exp(-e.deltaY * 0.0015);
  zoomCanvasAt(p, factor);
}, { passive: false });

// --- Modes ---
const modeButtons = {
  select: document.getElementById('toolSelect'),
  addTurn: document.getElementById('toolAddTurn'),
  addMarker: document.getElementById('toolAddMarker'),
  gateStart: document.getElementById('toolGate'),
  gateFinish: document.getElementById('toolGateFinish'),
  start: document.getElementById('toolStart'),
  geoMove: document.getElementById('toolGeoMove')
};

function setMode(m) {
  mode = m;
  Object.entries(modeButtons).forEach(([key, btn]) => {
    if (btn) btn.classList.toggle('active', key === m);
  });
  if (els.btnAddVisit) els.btnAddVisit.classList.toggle('active', m === 'addVisit');
  canvas.style.cursor = (m === 'select') ? 'default' : 'crosshair';
}
Object.entries(modeButtons).forEach(([key, btn]) => btn.addEventListener('click', () => setMode(key)));

// --- Keyboard ---
const DIALOGS = ['shareModal', 'exportModal', 'briefingModal', 'adminModal', 'sendModal'];
const dialogOpen = () => DIALOGS.some(id => document.getElementById(id).classList.contains('open'));

document.addEventListener('keydown', e => {
  const key = e.key.toLowerCase();
  if (e.key === 'Escape') {
    const inField = keyIsForField(document.activeElement, e.key);
    leaveField();
    if (dialogOpen()) {
      els.shareModal.classList.remove('open');
      closeExportModal();
      closeBriefingModal();
      closeAdminModal();
      closeSendModal();
      return;
    }
    closePresetsMenu();
    if (inField) return;
    cancelDrag();
    setMode('select');
    return;
  }
  const command = (e.metaKey || e.ctrlKey) && !e.altKey;
  if (command && key === 's') {
    e.preventDefault();
    if (dialogOpen() || e.repeat) return;
    leaveField();
    saveCurrent();
    return;
  }
  // In a text field Cmd-Z belongs to the text.
  if (dialogOpen() || keyIsForField(e.target, e.key)) return;
  if (command) {
    if (key === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    } else if (key === 'y') {
      e.preventDefault();
      redo();
    }
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  switch (key) {
    case 'v': setMode('select'); break;
    case 'b': setMode('addTurn'); break;
    case 'm': setMode('addMarker'); break;
    case 'g': setMode('gateStart'); break;
    case 's': setMode('start'); break;
    case 'p':
      if (track.racingLines?.length) {
        const show = track.racingLines.every(l => l.visible === false);
        track.racingLines.forEach(l => { l.visible = show; });
        commit();
      }
      break;
    case 'd':
      showDistanceLegs = !showDistanceLegs;
      draw();
      break;
    case 'f': fitView(); break;
    case 'delete': case 'backspace':
      if (!selection) break;
      e.preventDefault();
      cancelDrag();
      deleteSelected();
      break;
  }
});

// One-line fields are done at Enter.
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target.matches?.('#topbar input, #sidebar input')) e.target.blur();
});
// A menu keeps the focus after a choice, and the keys with it.
document.getElementById('sidebar').addEventListener('change', e => {
  if (e.target.tagName === 'SELECT') e.target.blur();
});

// --- Buoy operations ---
function deleteSelected(what = selection) {
  if (!deleteSelection(track, what)) return;
  selection = null;
  commit();
}

function visitInsertIndex() {
  if (selection?.kind === 'visit' && Number.isInteger(selection.index)) {
    return Math.min(selection.index + 1, (track.visits || []).length);
  }
  return (track.visits || []).length;
}

function insertVisit(buoyIndex, side = 'right') {
  selection = addTurn(track, buoyIndex, visitInsertIndex(), side);
}

function moveVisitTo(from, to) {
  const n = track.visits.length;
  if (from === to || from < 0 || to < 0 || from >= n || to >= n) return;
  const [v] = track.visits.splice(from, 1);
  track.visits.splice(to, 0, v);
  selection = { kind: 'visit', index: to };
  commit();
}

// --- Sidebar / UI sync ---
function setInput(el, value) {
  if (el.type === 'checkbox') { el.checked = !!value; return; }
  // Never under the cursor of someone typing.
  if (document.activeElement === el && keyIsForField(el, 'a')) return;
  el.value = value ?? '';
}

// A number typed in a field, or null when it is none (and the field goes back).
function typedNumber(el, least, most) {
  const v = el.value.trim() === '' ? NaN : Number(el.value);
  if (!Number.isFinite(v)) {
    refreshUI();
    return null;
  }
  return Math.max(least, Math.min(most, v));
}

function refreshUI() {
  setInput(els.trackName, track.name);
  setInput(els.trackAuthor, track.author);
  setInput(els.buoyColorScheme, normalizeBuoyColorScheme(track.buoyColorScheme));
  refreshBuoyColorLegend();
  setInput(els.trackNotes, track.notes);
  const st = ensureStartTechnique(track);
  setInput(els.startTimetrial, st.timetrial);
  setInput(els.startElimination, st.elimination);
  setInput(els.startNotes, st.notes);

  const gate = track.gate;
  setInput(els.chkSameStartFinish, gate.sameStartFinish !== false);
  setInput(els.chkDirectional, gate.directional);
  setInput(els.chkDirectionalFinish, gate.directionalFinish);
  els.toolGateFinish.style.display = gate.sameStartFinish === false ? '' : 'none';
  const showDir = gate.directional || gate.directionalFinish;
  els.rowDirection.style.display = showDir ? '' : 'none';
  if (showDir) {
    const d = gate.direction || { x: 1, y: 0 };
    setInput(els.selDirection, `${d.x},${d.y}`);
  }

  refreshGeoUI();
  rebuildLineList();
  rebuildBuoyList();
  refreshBuoyProps();
  refreshStats();
  refreshWarnings();
}

// A list is built again only when it reads differently: one replaced under the
// finger would swallow the tap.
let lineListSeen = '';
let buoyListSeen = '';

function rebuildLineList() {
  const seen = JSON.stringify(track.racingLines.map(l => [l.id, l.name, l.color, l.visible, l.chase, l.points.length, l.ghost?.lapTime]));
  if (seen === lineListSeen) return;
  lineListSeen = seen;
  els.lineList.innerHTML = '';
  if (!track.racingLines.length) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--muted); font-size:12px; padding:4px 0;';
    empty.textContent = 'No racing lines yet — add a variant, then record a lap.';
    els.lineList.appendChild(empty);
    return;
  }

  track.racingLines.forEach((line, i) => {
    const item = document.createElement('div');
    item.className = 'lineItem';

    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.background = line.color || RACING_LINE_COLORS[i % RACING_LINE_COLORS.length];
    swatch.title = 'Cycle color';
    swatch.style.cursor = 'pointer';
    swatch.addEventListener('click', () => {
      const line = track.racingLines[i];
      const idx = RACING_LINE_COLORS.indexOf(line.color);
      line.color = RACING_LINE_COLORS[(idx + 1) % RACING_LINE_COLORS.length];
      commit();
    });
    item.appendChild(swatch);

    const name = document.createElement('input');
    name.className = 'lineName';
    name.type = 'text';
    name.value = line.name || defaultRacingLineName(i);
    name.spellcheck = false;
    name.addEventListener('change', () => {
      const line = track.racingLines[i];
      if (!line) return;
      line.name = name.value.trim() || defaultRacingLineName(i);
      commit();
    });
    item.appendChild(name);

    const meta = document.createElement('span');
    meta.className = 'lineMeta';
    const ptCount = line.points?.length || 0;
    const lap = line.ghost?.lapTime;
    meta.textContent = ptCount >= 2
      ? `${ptCount} pts${lap ? ` · ${lap.toFixed(1)}s` : ''}`
      : 'not recorded';
    item.appendChild(meta);

    const vis = document.createElement('button');
    vis.className = 'mini';
    vis.textContent = line.visible === false ? '\u25CB' : '\u25CF';
    vis.title = line.visible === false ? 'Show line on map' : 'Hide line on map';
    vis.addEventListener('click', () => {
      const line = track.racingLines[i];
      line.visible = line.visible === false;
      commit();
    });
    item.appendChild(vis);

    const chase = document.createElement('button');
    chase.className = 'mini' + (line.chase ? ' chase-on' : '');
    chase.textContent = line.chase ? '\u2605' : '\u2606';
    chase.title = line.chase ? 'Default chase ghost' : 'Set as chase ghost';
    chase.setAttribute('aria-pressed', line.chase ? 'true' : 'false');
    chase.addEventListener('click', () => {
      track.racingLines.forEach(l => { l.chase = false; });
      track.racingLines[i].chase = true;
      commit();
    });
    item.appendChild(chase);

    const rec = document.createElement('button');
    rec.className = 'mini record';
    rec.textContent = '\u25CF Rec';
    rec.title = 'Record this line in the simulator';
    rec.addEventListener('click', () => startLineRecording(line.id));
    item.appendChild(rec);

    const del = document.createElement('button');
    del.className = 'mini';
    del.textContent = '\u2715';
    del.title = 'Delete line';
    del.addEventListener('click', () => {
      const line = track.racingLines[i];
      if (!confirm(`Delete racing line "${line.name}"?`)) return;
      track.racingLines.splice(i, 1);
      // The ghost riders chase is one of the lines that are left.
      if (line.chase && track.racingLines.length) (track.racingLines.find(l => l.points.length >= 2) || track.racingLines[0]).chase = true;
      commit();
    });
    item.appendChild(del);

    els.lineList.appendChild(item);
  });
}

// The simulator reads the draft from this browser's storage.
function draftForSim() {
  keepDraft();
  if (!draftKept) alert('This browser\u2019s storage is full, so the simulator can\u2019t get the track. Export the tracks you want to keep, delete some of them here, and try again.');
  return draftKept;
}

function startLineRecording(lineId) {
  const { errors } = validateTrack(track);
  if (errors.length) {
    alert('Fix these before recording:\n' + errors.join('\n'));
    return;
  }
  if (!draftForSim()) return;
  localStorage.setItem(LINE_RECORD_META_KEY, JSON.stringify({ lineId }));
  window.location.href = `index.html?track=draft&recordLine=${encodeURIComponent(lineId)}`;
}

function absorbLineCapture() {
  const raw = localStorage.getItem(LINE_CAPTURE_KEY);
  if (!raw) return false;
  localStorage.removeItem(LINE_CAPTURE_KEY);
  localStorage.removeItem(LINE_RECORD_META_KEY);
  try {
    const capture = JSON.parse(raw);
    if (!capture?.lineId || !Array.isArray(capture.points)) return false;
    let line = track.racingLines.find(l => l.id === capture.lineId);
    if (!line) {
      line = {
        id: capture.lineId,
        name: capture.lineName || defaultRacingLineName(track.racingLines.length),
        color: RACING_LINE_COLORS[track.racingLines.length % RACING_LINE_COLORS.length],
        visible: true,
        points: [],
        chase: track.racingLines.every(l => !l.chase)
      };
      track.racingLines.push(line);
    }
    line.points = capture.points;
    if (capture.ghost) line.ghost = capture.ghost;
    if (!track.racingLines.some(l => l.chase)) line.chase = true;
    commit();
    return true;
  } catch (e) {
    console.warn('Could not absorb line capture:', e);
    return false;
  }
}

function refreshGeoUI() {
  setInput(els.chkGeoMap, geoOn);
  els.geoControls.style.display = geoOn ? '' : 'none';
  const anchored = hasGeo(track);
  if (anchored) {
    const deg = Math.round(track.geo.rotationDeg || 0);
    setInput(els.geoRotation, deg);
    setInput(els.geoRotationSlider, deg);
    els.geoOriginInfo.textContent =
      `Anchor: ${track.geo.origin.lat.toFixed(6)}, ${track.geo.origin.lng.toFixed(6)}`;
  } else {
    els.geoOriginInfo.textContent = 'Not anchored to a location yet';
  }
  ['btnExportGpx', 'btnExportKml', 'btnExportCsv', 'toolGeoMove'].forEach(id => {
    document.getElementById(id).disabled = !anchored;
  });
}

function rebuildBuoyList() {
  ensureVisits(track);
  const seen = JSON.stringify([track.visits, track.buoyColorScheme, selection?.kind === 'visit' ? selection.index : null]);
  if (seen === buoyListSeen) return;
  buoyListSeen = seen;
  els.buoyList.innerHTML = '';
  if (!track.visits.length) {
    const empty = document.createElement('div');
    empty.style.cssText = 'color:var(--muted); font-size:12px; padding:4px 0;';
    empty.textContent = 'No turns yet — place a turn buoy, or Add a turn on an existing one.';
    els.buoyList.appendChild(empty);
    return;
  }
  track.visits.forEach((v, i) => {
    const item = document.createElement('div');
    item.className = 'buoyItem' + (selection?.kind === 'visit' && selection.index === i ? ' selected' : '');
    item.dataset.visitIndex = String(i);

    const handle = document.createElement('span');
    handle.className = 'dragHandle';
    handle.title = 'Drag to reorder';
    const grip = document.createElement('span');
    grip.className = 'grip';
    grip.setAttribute('aria-hidden', 'true');
    grip.textContent = '\u2630';
    handle.appendChild(grip);

    const tag = document.createElement('span');
    tag.className = 'tag turn';
    tag.textContent = String(i + 1);
    tag.style.color = turnBuoyPaint(track.buoyColorScheme, v.side).fill;
    handle.appendChild(tag);
    item.appendChild(handle);

    const coords = document.createElement('span');
    coords.className = 'coords';
    const first = firstVisitNumber(track, v.buoy);
    const extra = first !== i + 1 ? ` \u00B7 same as ${first}` : '';
    coords.textContent = `${passSideLabel(v.side)}${extra}`;
    item.appendChild(coords);

    const del = document.createElement('button');
    del.className = 'mini'; del.textContent = '\u2715'; del.title = 'Remove this turn (and its buoy, when nothing else rounds it)';
    del.addEventListener('click', ev => {
      ev.stopPropagation();
      deleteSelected({ kind: 'visit', index: i });
    });
    item.appendChild(del);

    bindVisitDrag(handle, item, i);
    item.addEventListener('click', () => {
      if (suppressVisitClick) {
        suppressVisitClick = false;
        return;
      }
      selection = { kind: 'visit', index: i };
      refreshOnly();
    });
    els.buoyList.appendChild(item);
  });
}

function visitIndexFromClientY(clientY) {
  const items = [...els.buoyList.querySelectorAll('.buoyItem')];
  if (!items.length) return 0;
  for (let i = 0; i < items.length; i++) {
    const r = items[i].getBoundingClientRect();
    if (clientY < r.top + r.height / 2) return i;
  }
  return items.length - 1;
}

function bindVisitDrag(handle, item, index) {
  handle.addEventListener('pointerdown', e => {
    if (e.button != null && e.button !== 0) return;
    const from = index;
    const startY = e.clientY;
    let dragging = false;
    let to = from;

    const clearMarks = () => {
      item.classList.remove('dragging');
      handle.style.touchAction = '';
      els.buoyList.querySelectorAll('.buoyItem.drop-target').forEach(el => {
        el.classList.remove('drop-target');
      });
    };

    const onMove = ev => {
      if (Math.abs(ev.clientY - startY) < 8 && !dragging) return;
      if (!dragging) {
        dragging = true;
        try { handle.setPointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
        item.classList.add('dragging');
        handle.style.touchAction = 'none';
        selection = { kind: 'visit', index: from };
        refreshBuoyProps();
      }
      ev.preventDefault();
      to = visitIndexFromClientY(ev.clientY);
      els.buoyList.querySelectorAll('.buoyItem').forEach((el, i) => {
        el.classList.toggle('drop-target', i === to && i !== from);
      });
    };

    const onUp = ev => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      try { handle.releasePointerCapture(ev.pointerId); } catch (err) { /* ignore */ }
      const didDrag = dragging;
      clearMarks();
      if (didDrag) {
        suppressVisitClick = true;
        ev.preventDefault();
        if (to !== from) moveVisitTo(from, to);
      } else {
        selection = { kind: 'visit', index: from };
        refreshOnly();
      }
    };

    handle.addEventListener('pointermove', onMove, { passive: false });
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  });
}

function refreshBuoyProps() {
  const buoyIdx = selectedBuoyIndex();
  const sel = buoyIdx != null ? track.buoys[buoyIdx] : null;
  els.buoyProps.style.display = sel ? '' : 'none';
  if (!sel) return;
  const isTurn = sel.type !== 'marker';
  setInput(els.buoyType, isTurn ? 'turn' : 'marker');
  els.rowRounding.style.display = isTurn ? '' : 'none';
  els.rowOptimalSpeed.style.display = isTurn ? '' : 'none';
  if (isTurn) {
    const visit = selection?.kind === 'visit'
      ? track.visits[selection.index]
      : (track.visits || []).find(v => v.buoy === buoyIdx);
    setInput(els.buoyRounding, visit ? normalizePassSide(visit.side) : normalizePassSide(sel.rounding));
    setInput(els.buoyOptimalSpeed, sel.optimalSpeed ?? 30);
  }
  setInput(els.buoyX, sel.x);
  setInput(els.buoyY, sel.y);
}

function refreshStats() {
  const s = trackStats(track);
  const area = s.bbox ? `${Math.round(s.bbox.w)} × ${Math.round(s.bbox.h)} m` : '–';
  let legsHtml = '';
  if (s.legDistances.length) {
    legsHtml = '<br>Legs' + (hasGeo(track) ? ' (ground)' : '') + ': ' + s.legDistances
      .map(l => {
        const m = hasGeo(track) ? l.groundM : l.trackM;
        return `<b>${l.from}→${l.to}: ${m.toFixed(1)} m</b>`;
      })
      .join(', ');
  }
  const lineCount = (track.racingLines || []).filter(l => l.points?.length >= 2).length;
  els.stats.innerHTML =
    `Turn buoys: <b>${s.turnCount}</b> &nbsp; Course turns: <b>${s.visitCount}</b> &nbsp; Markers: <b>${s.markerCount}</b><br>` +
    `Lap length: <b>${Math.round(s.lapLengthGroundM)} m</b>` +
    (hasGeo(track) ? ' <span style="color:var(--muted)">(ground)</span>' : '') + '<br>' +
    `Gate width: <b>${s.gateWidthM.toFixed(0)} m</b><br>` +
    `Racing lines: <b>${lineCount}</b><br>` +
    `Track area: <b>${area}</b>` + legsHtml;
}

function refreshWarnings() {
  const { errors, warnings } = validateTrack(track);
  els.warnings.innerHTML = '';
  const add = (text, cls) => {
    const div = document.createElement('div');
    div.className = 'msg ' + cls;
    div.textContent = text;
    els.warnings.appendChild(div);
  };
  errors.forEach(t => add(t, 'error'));
  warnings.forEach(t => add(t, 'warning'));
  if (!errors.length && !warnings.length) add('Track is ready to ride \u2713', 'ok');
}

// --- Sidebar input handlers ---
function refreshBuoyColorLegend() {
  if (!els.buoyColorLegend) return;
  const scheme = normalizeBuoyColorScheme(track.buoyColorScheme);
  els.buoyColorLegend.textContent = scheme === 'league'
    ? 'League: Left orange · Right white · Neutral yellow · 360° blue'
    : 'Nautical: Left green · Right red · Neutral yellow · 360° blue';
}

// Text goes into the draft as it is typed, and is one step for undo when the field is left.
const textFields = [
  [els.trackName, v => { track.name = v; }],
  [els.trackAuthor, v => { track.author = v; }],
  [els.trackNotes, v => { track.notes = v; }],
  [els.startTimetrial, v => { ensureStartTechnique(track).timetrial = v; }],
  [els.startElimination, v => { ensureStartTechnique(track).elimination = v; }],
  [els.startNotes, v => { ensureStartTechnique(track).notes = v; }]
];
textFields.forEach(([el, set]) => {
  el.addEventListener('input', () => { set(el.value); keepDraft(); });
  el.addEventListener('change', () => { set(el.value); commit(); });
});
els.buoyColorScheme.addEventListener('change', () => {
  track.buoyColorScheme = normalizeBuoyColorScheme(els.buoyColorScheme.value);
  commit();
});

els.chkSameStartFinish.addEventListener('change', () => {
  track.gate.sameStartFinish = els.chkSameStartFinish.checked;
  if (!track.gate.sameStartFinish && !track.gate.finish && track.gate.start) {
    // Seed a finish gate offset from the start gate so there is something to drag
    const s = track.gate.start;
    track.gate.finish = { x1: s.x1 + 30, y1: s.y1, x2: s.x2 + 30, y2: s.y2 };
  }
  if (track.gate.sameStartFinish && mode === 'gateFinish') setMode('select');
  commit();
});
els.chkDirectional.addEventListener('change', () => {
  track.gate.directional = els.chkDirectional.checked;
  commit();
});
els.chkDirectionalFinish.addEventListener('change', () => {
  track.gate.directionalFinish = els.chkDirectionalFinish.checked;
  commit();
});
els.selDirection.addEventListener('change', () => {
  const [x, y] = els.selDirection.value.split(',').map(Number);
  track.gate.direction = { x, y };
  commit();
});

els.buoyType.addEventListener('change', () => {
  const idx = selectedBuoyIndex();
  if (idx == null) return;
  selection = setBuoyType(track, idx, els.buoyType.value);
  commit();
});
els.buoyRounding.addEventListener('change', () => {
  const idx = selectedBuoyIndex();
  if (idx == null) return;
  const side = normalizePassSide(els.buoyRounding.value);
  if (selection?.kind === 'visit' && track.visits[selection.index]) {
    track.visits[selection.index].side = side;
  } else {
    const visit = (track.visits || []).find(v => v.buoy === idx);
    if (visit) visit.side = side;
    track.buoys[idx].rounding = storedRounding(side);
  }
  commit();
});
const buoyNumber = (el, key, least, most) => el.addEventListener('change', () => {
  const buoy = track.buoys[selectedBuoyIndex() ?? -1];
  const v = buoy ? typedNumber(el, least, most) : null;
  if (v == null) return;
  buoy[key] = v;
  commit();
});
buoyNumber(els.buoyOptimalSpeed, 'optimalSpeed', 5, 60);
buoyNumber(els.buoyX, 'x', -10000, 10000);
buoyNumber(els.buoyY, 'y', -10000, 10000);
els.btnDeleteBuoy.addEventListener('click', () => deleteSelected({ kind: 'buoy', index: selectedBuoyIndex() }));
if (els.btnAddVisit) {
  els.btnAddVisit.addEventListener('click', () => setMode('addVisit'));
}

// --- Geo controls ---
els.chkGeoMap.addEventListener('change', () => setGeoOn(els.chkGeoMap.checked));

async function geoSearch() {
  const q = els.geoSearch.value.trim();
  if (!q) return;
  ensureMap();
  const coords = q.match(/^(-?\d+(?:\.\d+)?)[,\s]+(-?\d+(?:\.\d+)?)$/);
  if (coords && Math.abs(coords[1]) <= 85 && Math.abs(coords[2]) <= 180) {
    map.setView([Number(coords[1]), Number(coords[2])], 16, { animate: false });
    draw();
    return;
  }
  try {
    const results = await nominatimJson(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(q)}`);
    if (!results.length) {
      alert(`No results for "${q}" — try adding the city or country, or paste "lat, lng" coordinates.`);
      return;
    }
    map.setView([Number(results[0].lat), Number(results[0].lon)], 15, { animate: false });
    draw();
  } catch (err) {
    alert('Venue search failed (network?): ' + err.message);
  }
}
document.getElementById('btnGeoSearch').addEventListener('click', geoSearch);
els.geoSearch.addEventListener('keydown', e => {
  if (e.key === 'Enter') geoSearch();
});

document.getElementById('btnGeoPlace').addEventListener('click', () => {
  ensureMap();
  const c = map.getCenter();
  anchorTrackAt(c.lat, c.lng);
  commit();
});

document.getElementById('btnFlipTrack').addEventListener('click', () => {
  flipTrackLayout(track);
  commit();
});

els.geoRotation.addEventListener('change', () => {
  const deg = hasGeo(track) ? typedNumber(els.geoRotation, -3600, 3600) : null;
  if (deg == null) return;
  setRotation(((deg + 180) % 360 + 360) % 360 - 180);
  commit();
});
els.geoRotationSlider.addEventListener('input', () => {
  if (!hasGeo(track)) return;
  setRotation(Number(els.geoRotationSlider.value) || 0);
  refreshOnly();
});
els.geoRotationSlider.addEventListener('change', commit);

document.getElementById('btnGeoRemove').addEventListener('click', () => {
  if (!track.geo) return;
  if (!confirm('Remove the real-world location anchor from this track?')) return;
  delete track.geo;
  setGeoOn(false);
  commit();
});

// --- GPS exports (buoy coordinates for the on-water crew) ---
function geoWaypoints() {
  const pts = [];
  const ll = (x, y) => metersToLatLng(track.geo, x, y);
  let markerNo = 0;
  track.buoys.forEach((b, i) => {
    if (b.type !== 'marker') {
      const nums = visitNumbersForBuoy(track, i);
      const label = nums.length ? nums.join('/') : String(firstVisitNumber(track, i));
      pts.push({ name: `Turn ${label} (pass ${passSideLabel(buoyColorSide(track, i))})`, type: 'turn', x: b.x, y: b.y, ...ll(b.x, b.y) });
    } else {
      markerNo += 1;
      pts.push({ name: `Marker ${markerNo}`, type: 'marker', x: b.x, y: b.y, ...ll(b.x, b.y) });
    }
  });
  const gate = track.gate;
  const addGate = (seg, label) => {
    if (!seg) return;
    pts.push({ name: `${label} gate A`, type: 'gate', x: seg.x1, y: seg.y1, ...ll(seg.x1, seg.y1) });
    pts.push({ name: `${label} gate B`, type: 'gate', x: seg.x2, y: seg.y2, ...ll(seg.x2, seg.y2) });
  };
  if (gate) {
    addGate(gate.start, gate.sameStartFinish !== false ? 'Start/Finish' : 'Start');
    if (gate.sameStartFinish === false) addGate(gate.finish, 'Finish');
  }
  if (track.startPosition && Number.isFinite(track.startPosition.x)) {
    const sp = track.startPosition;
    pts.push({ name: 'Start position', type: 'start', x: sp.x, y: sp.y, ...ll(sp.x, sp.y) });
  }
  return pts;
}

const xmlEscape = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

document.getElementById('btnExportGpx').addEventListener('click', () => {
  const wpts = geoWaypoints().map(p =>
    `  <wpt lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}">\n    <name>${xmlEscape(p.name)}</name>\n  </wpt>`
  ).join('\n');
  const gpx = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<gpx version="1.1" creator="efoil.racing Track Designer" xmlns="http://www.topografix.com/GPX/1/1">\n` +
    `  <metadata><name>${xmlEscape(track.name || 'Track')}</name></metadata>\n` +
    `${wpts}\n</gpx>\n`;
  downloadFile(`${trackSlug()}.gpx`, 'application/gpx+xml', gpx);
});

document.getElementById('btnExportKml').addEventListener('click', () => {
  const marks = geoWaypoints().map(p =>
    `    <Placemark>\n      <name>${xmlEscape(p.name)}</name>\n      <Point><coordinates>${p.lng.toFixed(7)},${p.lat.toFixed(7)},0</coordinates></Point>\n    </Placemark>`
  ).join('\n');
  const kml = `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<kml xmlns="http://www.opengis.net/kml/2.2">\n  <Document>\n    <name>${xmlEscape(track.name || 'Track')}</name>\n` +
    `${marks}\n  </Document>\n</kml>\n`;
  downloadFile(`${trackSlug()}.kml`, 'application/vnd.google-earth.kml+xml', kml);
});

document.getElementById('btnExportCsv').addEventListener('click', () => {
  const rows = geoWaypoints().map(p =>
    `"${p.name.replace(/"/g, '""')}",${p.type},${p.lat.toFixed(7)},${p.lng.toFixed(7)},${p.x.toFixed(1)},${p.y.toFixed(1)}`
  );
  const csv = 'name,type,lat,lng,x_m,y_m\n' + rows.join('\n') + '\n';
  downloadFile(`${trackSlug()}.csv`, 'text/csv', csv);
});

// --- Race briefing poster export (PNG) ---
// Renders the track map at high resolution with a semi-transparent briefing
// panel: title, author, nominal laptime, start technique, race notes and a
// scan-to-ride QR code. Satellite imagery is composited in when the track
// is geo-anchored.

const POSTER_SCALE = 2;          // device px per layout px
const POSTER_W = 1200;           // layout px
const POSTER_H = 848;            // ~A4 landscape ratio
const POSTER_MARGIN = 32;
const POSTER_PANEL_W = 400;      // left-column layout
const POSTER_PANEL_H = 306;      // bottom-band layout

const TITLE_FONT = 'Pacifico, "Brush Script MT", cursive';
const BODY_FONT = 'Georgia, "Times New Roman", serif';

const pacificoFace = new FontFace('Pacifico', "url('lib/fonts/pacifico.woff2')");
let pacificoPromise = null;
function ensurePacifico() {
  if (!pacificoPromise) {
    pacificoPromise = pacificoFace.load()
      .then(face => { document.fonts.add(face); })
      .catch(() => {}); // poster falls back to the generic cursive font
  }
  return pacificoPromise;
}

function esriTileUrl(z, x, y) {
  return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
}

function loadTileImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('tile load failed'));
    img.src = url;
  });
}

function trackPointsForPosterFit() {
  const pts = [];
  const add = (x, y) => {
    if (Number.isFinite(x) && Number.isFinite(y)) pts.push({ x, y });
  };
  (track.buoys || []).forEach(b => add(b.x, b.y));
  const addSeg = s => {
    if (!s) return;
    add(s.x1, s.y1);
    add(s.x2, s.y2);
  };
  if (track.gate) {
    addSeg(track.gate.start);
    addSeg(track.gate.finish);
  }
  if (track.startPosition) add(track.startPosition.x, track.startPosition.y);
  (track.racingLines || []).forEach(line => {
    (line.points || []).forEach(p => add(p.x, p.y));
  });
  return pts;
}

function trackGeoWorldBBox(zRef = 20) {
  if (!hasGeo(track)) return null;
  const pts = trackPointsForPosterFit();
  if (pts.length < 2) return null;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  pts.forEach(p => {
    const ll = metersToLatLng(track.geo, p.x, p.y);
    const wp = latLngToWorldPx(ll.lat, ll.lng, zRef);
    minX = Math.min(minX, wp.x);
    maxX = Math.max(maxX, wp.x);
    minY = Math.min(minY, wp.y);
    maxY = Math.max(maxY, wp.y);
  });
  if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;
  return { minX, minY, maxX, maxY, zRef };
}

// North-up mercator fit, matching the live Leaflet map (not track-meter axes).
function buildPosterGeoView(free) {
  const box = trackGeoWorldBBox(20);
  if (!box) return null;
  const pad = 1.3;
  const spanX = Math.max(box.maxX - box.minX, 8) * pad;
  const spanY = Math.max(box.maxY - box.minY, 8) * pad;
  const scaleRef = Math.min(free.w / spanX, free.h / spanY);
  if (!(scaleRef > 0) || !Number.isFinite(scaleRef)) return null;
  const cxRef = (box.minX + box.maxX) / 2;
  const cyRef = (box.minY + box.maxY) / 2;
  const freeCx = free.x + free.w / 2;
  const freeCy = free.y + free.h / 2;
  const zIdeal = box.zRef + Math.log2(Math.max(scaleRef * POSTER_SCALE, 1e-9));
  const z = Math.max(3, Math.min(19, Math.round(zIdeal)));
  const s = scaleRef * Math.pow(2, box.zRef - z);
  const pow = Math.pow(2, z - box.zRef);
  const ox = freeCx - cxRef * pow * s;
  const oy = freeCy - cyRef * pow * s;
  const mpp = metersPerPixel(track.geo.origin.lat, z);
  return { z, s, ox, oy, pxPerM: s / mpp };
}

// Composites Esri World Imagery under the track, north-up like the designer.
// Loaded before the poster is drawn: while it waits, the editor goes on drawing
// with the same helpers. Null when tiles cannot load.
async function loadPosterSatellite(g, w, h) {
  if (!g || !hasGeo(track)) return null;
  const zoom = g.z;

  const corners = [[0, 0], [w, 0], [0, h], [w, h]].map(([x, y]) => {
    const m = posterPxToMeters(x, y, g);
    const ll = metersToLatLng(track.geo, m.x, m.y);
    return latLngToWorldPx(ll.lat, ll.lng, zoom);
  });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  corners.forEach(p => {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  });

  let tx0 = Math.floor(minX / 256), tx1 = Math.floor(maxX / 256);
  let ty0 = Math.floor(minY / 256), ty1 = Math.floor(maxY / 256);
  const tileSpan = () => (tx1 - tx0 + 1) * (ty1 - ty0 + 1);
  while (g.z > 3 && tileSpan() > 150) {
    g.z -= 1;
    g.s *= 2;
    minX /= 2; maxX /= 2; minY /= 2; maxY /= 2;
    tx0 = Math.floor(minX / 256); tx1 = Math.floor(maxX / 256);
    ty0 = Math.floor(minY / 256); ty1 = Math.floor(maxY / 256);
  }
  if (tileSpan() > 160) return null;

  const dest = 256 * g.s;
  const jobs = [];
  const placed = [];
  for (let tx = tx0; tx <= tx1; tx++) {
    for (let ty = ty0; ty <= ty1; ty++) {
      const dx = g.ox + tx * dest;
      const dy = g.oy + ty * dest;
      jobs.push(
        loadTileImage(esriTileUrl(g.z, tx, ty))
          .then(img => { placed.push({ img, dx, dy }); return true; })
          .catch(() => false)
      );
    }
  }
  const results = await Promise.all(jobs);
  const ok = results.filter(Boolean).length;
  if (ok === 0 || ok < results.length * 0.7) return null;
  return { placed, dest };
}

function drawPosterSatellite(pctx, w, h, { placed, dest }) {

  pctx.save();
  pctx.imageSmoothingEnabled = true;
  pctx.imageSmoothingQuality = 'high';
  placed.forEach(t => { pctx.drawImage(t.img, t.dx, t.dy, dest, dest); });
  pctx.restore();

  pctx.fillStyle = 'rgba(4,10,16,0.18)';
  pctx.fillRect(0, 0, w, h);
}

function drawPosterWater(pctx, w, h) {
  const grad = pctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#1f7ea0');
  grad.addColorStop(1, '#155f7c');
  pctx.fillStyle = grad;
  pctx.fillRect(0, 0, w, h);
}

// Word-wraps text (honoring explicit newlines) with the current pctx font.
function wrapPosterText(pctx, text, maxW) {
  const lines = [];
  String(text).split('\n').forEach(par => {
    if (par.trim() === '') { lines.push(''); return; }
    let line = '';
    par.trim().split(/\s+/).forEach(word => {
      const attempt = line ? line + ' ' + word : word;
      if (!line || pctx.measureText(attempt).width <= maxW) line = attempt;
      else { lines.push(line); line = word; }
    });
    lines.push(line);
  });
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines;
}

function briefingField(el, stored) {
  const typed = ((el && el.value) || stored || '').trim();
  if (typed) return typed;
  return ((el && el.placeholder) || '').trim();
}

// The start technique on the poster: what is written, or the usual wording shown
// in an empty field. Only for the poster, it never goes into the track.
function briefingStart() {
  const st = ensureStartTechnique(track);
  return {
    timetrial: briefingField(els.startTimetrial, st.timetrial),
    elimination: briefingField(els.startElimination, st.elimination),
    notes: briefingField(els.startNotes, st.notes)
  };
}

function canEncodePosterQr(text) {
  try {
    const qr = qrcode(0, 'L');
    qr.addData(text);
    qr.make();
    return true;
  } catch (err) {
    return false;
  }
}

function fmtNominalLaptime(sec) {
  return `${sec.toFixed(2)}s`;
}

function fmtLapDistance(m) {
  return `${Math.round(m)} m`;
}

function posterStatItems() {
  const t = nominalLapTimeSec(track);
  const d = nominalLapDistanceM(track);
  return [
    ['Nominal laptime', t != null ? fmtNominalLaptime(t) : '\u2014'],
    ['Lap distance', d != null ? fmtLapDistance(d) : '\u2014']
  ];
}

// Draws a heading in the script font, returns the new cursor y.
function drawPosterHeading(pctx, text, x, y, size = 21) {
  pctx.font = `${size}px ${TITLE_FONT}`;
  pctx.fillStyle = '#8fd8f5';
  pctx.textAlign = 'left';
  pctx.textBaseline = 'alphabetic';
  pctx.fillText(text, x, y + size);
  return y + size + 10;
}

// Body text with auto-shrink, then ellipsis truncation. Returns new cursor y.
function drawPosterBody(pctx, text, x, y, maxW, maxBottom) {
  const sizes = [13.5, 12.5, 11.5];
  let chosen = null;
  for (const size of sizes) {
    pctx.font = `${size}px ${BODY_FONT}`;
    const lines = wrapPosterText(pctx, text, maxW);
    const lh = size * 1.45;
    if (y + lines.length * lh <= maxBottom) { chosen = { size, lines, lh }; break; }
    chosen = { size, lines, lh }; // keep smallest; truncated below if needed
  }
  const { size, lh } = chosen;
  let { lines } = chosen;
  const maxLines = Math.max(1, Math.floor((maxBottom - y) / lh));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
    let last = lines[lines.length - 1];
    pctx.font = `${size}px ${BODY_FONT}`;
    while (last && pctx.measureText(last + '\u2026').width > maxW) {
      last = last.slice(0, -1).trimEnd();
    }
    lines[lines.length - 1] = last + '\u2026';
  }
  pctx.font = `${size}px ${BODY_FONT}`;
  pctx.fillStyle = 'rgba(238,245,250,0.92)';
  pctx.textAlign = 'left';
  pctx.textBaseline = 'alphabetic';
  lines.forEach((line, i) => pctx.fillText(line, x, y + (i + 0.85) * lh));
  return y + lines.length * lh;
}

function drawPosterStats(pctx, x, y, maxW) {
  const items = posterStatItems();
  const colW = items.length === 1 ? maxW : maxW / 2;
  const rowH = 44;
  items.forEach((item, i) => {
    const cx = x + (i % 2) * colW;
    const cy = y + Math.floor(i / 2) * rowH;
    pctx.font = '10px -apple-system, Helvetica, sans-serif';
    pctx.fillStyle = 'rgba(160,190,210,0.85)';
    pctx.textAlign = 'left';
    pctx.textBaseline = 'alphabetic';
    try { pctx.letterSpacing = '1.5px'; } catch (err) { /* older canvas */ }
    pctx.fillText(item[0].toUpperCase(), cx, cy + 11);
    try { pctx.letterSpacing = '0px'; } catch (err) { /* older canvas */ }
    pctx.font = `bold 16px ${BODY_FONT}`;
    pctx.fillStyle = '#f2f7fb';
    pctx.fillText(item[1], cx, cy + 32);
  });
  return y + Math.ceil(items.length / 2) * rowH + 2;
}

function drawPosterSubhead(pctx, text, x, y) {
  pctx.font = '10px -apple-system, Helvetica, sans-serif';
  pctx.fillStyle = 'rgba(160,190,210,0.9)';
  pctx.textAlign = 'left';
  pctx.textBaseline = 'alphabetic';
  try { pctx.letterSpacing = '1.5px'; } catch (err) { /* older canvas */ }
  pctx.fillText(String(text).toUpperCase(), x, y + 11);
  try { pctx.letterSpacing = '0px'; } catch (err) { /* older canvas */ }
  return y + 16;
}

function drawPosterStartTechnique(pctx, x, y, maxW, maxBottom) {
  const st = briefingStart();
  const blocks = [
    ['Timetrial', (st.timetrial || '').trim()],
    ['Elimination', (st.elimination || '').trim()],
    ['Notes', (st.notes || '').trim()]
  ].filter(b => b[1]);
  if (!blocks.length) return y;
  y = drawPosterHeading(pctx, 'Start technique', x, y, 20);
  const n = blocks.length;
  blocks.forEach((block, i) => {
    const remain = maxBottom - y;
    if (remain < 22) return;
    const blockEnd = y + remain / (n - i);
    y = drawPosterSubhead(pctx, block[0], x, y + (i ? 6 : 2));
    y = drawPosterBody(pctx, block[1], x, y, maxW, Math.min(maxBottom, blockEnd));
  });
  return y;
}

// Renders the QR code with the vendored qrcode lib. Returns true on success.
function drawPosterQr(pctx, text, x, y, size) {
  let qr;
  try {
    qr = qrcode(0, 'L');
    qr.addData(text);
    qr.make();
  } catch (err) {
    return false; // track too large for a QR code
  }
  const n = qr.getModuleCount();
  const quiet = 3;
  const cell = size / (n + quiet * 2);
  pctx.fillStyle = '#ffffff';
  pctx.beginPath();
  pctx.roundRect(x, y, size, size, 8);
  pctx.fill();
  pctx.fillStyle = '#0c1218';
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (!qr.isDark(r, col)) continue;
      pctx.fillRect(x + (quiet + col) * cell, y + (quiet + r) * cell, cell + 0.25, cell + 0.25);
    }
  }
  return true;
}

function drawPosterTitle(pctx, x, y, maxW) {
  const name = track.name || 'Untitled Track';

  pctx.font = '11px -apple-system, Helvetica, sans-serif';
  pctx.fillStyle = 'rgba(143,216,245,0.9)';
  pctx.textAlign = 'left';
  pctx.textBaseline = 'alphabetic';
  try { pctx.letterSpacing = '4px'; } catch (err) { /* older canvas */ }
  pctx.fillText('RACE BRIEFING', x, y + 11);
  try { pctx.letterSpacing = '0px'; } catch (err) { /* older canvas */ }
  y += 24;

  let size = 40;
  pctx.font = `${size}px ${TITLE_FONT}`;
  while (size > 22 && pctx.measureText(name).width > maxW) {
    size -= 2;
    pctx.font = `${size}px ${TITLE_FONT}`;
  }
  const titleLines = wrapPosterText(pctx, name, maxW).slice(0, 2);
  pctx.fillStyle = '#ffffff';
  // Pacifico has deep descenders/swashes: give the lines generous height
  titleLines.forEach((line, i) => pctx.fillText(line, x, y + (i + 1) * size * 1.3));
  y += titleLines.length * size * 1.3 + size * 0.4;

  const byline = [];
  if (track.author && track.author.trim()) byline.push(`designed by ${track.author.trim()}`);
  byline.push(new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' }));
  pctx.font = `italic 13px ${BODY_FONT}`;
  pctx.fillStyle = 'rgba(180,205,222,0.9)';
  pctx.fillText(byline.join('  \u00B7  '), x, y + 10);
  y += 24;

  pctx.strokeStyle = 'rgba(255,255,255,0.18)';
  pctx.lineWidth = 1;
  pctx.beginPath();
  pctx.moveTo(x, y + 6);
  pctx.lineTo(x + maxW, y + 6);
  pctx.stroke();
  return y + 18;
}

function drawPosterPanel(pctx, panel, shareUrl) {
  const pad = 28;

  // Contrast vignette bleeding out from the panel side
  const wide = panel.w > panel.h;
  const grad = wide
    ? pctx.createLinearGradient(0, POSTER_H, 0, panel.y - 170)
    : pctx.createLinearGradient(0, 0, panel.x + panel.w + 190, 0);
  grad.addColorStop(0, 'rgba(5,10,15,0.55)');
  grad.addColorStop(1, 'rgba(5,10,15,0)');
  pctx.fillStyle = grad;
  pctx.fillRect(0, 0, POSTER_W, POSTER_H);

  // Panel chrome
  pctx.fillStyle = 'rgba(9,15,21,0.66)';
  pctx.strokeStyle = 'rgba(255,255,255,0.20)';
  pctx.lineWidth = 1.5;
  pctx.beginPath();
  pctx.roundRect(panel.x, panel.y, panel.w, panel.h, 18);
  pctx.fill();
  pctx.stroke();

  const notesText = (track.notes || '').trim();
  const qrOk = canEncodePosterQr(shareUrl);

  if (!wide) {
    // Left column: start technique first, then race notes; footer pinned to the bottom
    const x = panel.x + pad;
    const maxW = panel.w - pad * 2;
    let y = drawPosterTitle(pctx, x, panel.y + pad, maxW);
    y = drawPosterStats(pctx, x, y, maxW);

    const qrSize = 96;
    const footerH = qrOk ? qrSize : 22;
    const contentBottom = panel.y + panel.h - pad - footerH - 8;
    const afterStats = y + 8;
    const room = Math.max(0, contentBottom - afterStats);
    const startBottom = notesText ? afterStats + Math.max(room * 0.58, room - 130) : contentBottom;

    y = drawPosterStartTechnique(pctx, x, afterStats, maxW, startBottom);
    if (notesText) {
      y = drawPosterHeading(pctx, 'Race notes', x, y + 8, 20);
      drawPosterBody(pctx, notesText, x, y, maxW, contentBottom);
    }

    const qrTop = panel.y + panel.h - pad - footerH;
    pctx.textAlign = 'left';
    pctx.textBaseline = 'alphabetic';
    if (qrOk && drawPosterQr(pctx, shareUrl, x, qrTop, qrSize)) {
      pctx.font = `16px ${TITLE_FONT}`;
      pctx.fillStyle = '#8fd8f5';
      pctx.fillText('Scan to ride this track', x + qrSize + 16, qrTop + 38);
      pctx.font = `italic 12px ${BODY_FONT}`;
      pctx.fillStyle = 'rgba(180,205,222,0.85)';
      pctx.fillText('efoil.racing track designer', x + qrSize + 16, qrTop + 60);
    } else {
      pctx.font = `18px ${TITLE_FONT}`;
      pctx.fillStyle = '#8fd8f5';
      pctx.fillText('Design & ride at efoil.racing', x, qrTop + footerH - 4);
    }
    return;
  }

  // Bottom band: three columns — title/stats, start technique + notes, QR
  const x1 = panel.x + pad;
  const col1W = 330;
  const qrSize = 128;
  const x3 = panel.x + panel.w - pad - qrSize;
  const x2 = x1 + col1W + 30;
  const col2W = x3 - 26 - x2;
  const bottom = panel.y + panel.h - pad;

  let y1 = drawPosterTitle(pctx, x1, panel.y + pad, col1W);
  drawPosterStats(pctx, x1, y1, col1W);

  let y2 = panel.y + pad;
  const col2Room = bottom - y2;
  const startBottom = notesText ? y2 + Math.max(col2Room * 0.58, col2Room - 90) : bottom;
  y2 = drawPosterStartTechnique(pctx, x2, y2, col2W, startBottom);
  if (notesText) {
    y2 = drawPosterHeading(pctx, 'Race notes', x2, y2 + 8, 20);
    drawPosterBody(pctx, notesText, x2, y2, col2W, bottom);
  }

  const qrY = panel.y + pad + 6;
  const hasQr = qrOk && drawPosterQr(pctx, shareUrl, x3, qrY, qrSize);
  pctx.textAlign = 'center';
  pctx.textBaseline = 'alphabetic';
  if (hasQr) {
    pctx.font = `15px ${TITLE_FONT}`;
    pctx.fillStyle = '#8fd8f5';
    pctx.fillText('Scan to ride', x3 + qrSize / 2, qrY + qrSize + 28);
    pctx.font = `italic 11px ${BODY_FONT}`;
    pctx.fillStyle = 'rgba(180,205,222,0.85)';
    pctx.fillText('efoil.racing', x3 + qrSize / 2, qrY + qrSize + 46);
  } else {
    pctx.font = `16px ${TITLE_FONT}`;
    pctx.fillStyle = '#8fd8f5';
    pctx.fillText('efoil.racing', x3 + qrSize / 2, qrY + qrSize / 2);
  }
  pctx.textAlign = 'left';
}

async function renderBriefingPoster() {
  await ensurePacifico();

  const W = POSTER_W, H = POSTER_H, M = POSTER_MARGIN;
  const bbox = trackBBox(track);
  const geoBox = trackGeoWorldBBox(20);
  const geoAspect = geoBox ? (geoBox.maxX - geoBox.minX) / (geoBox.maxY - geoBox.minY) : null;
  const wide = geoAspect != null
    ? geoAspect >= 1.4
    : (bbox ? bbox.w / Math.max(bbox.h, 1) >= 1.4 : false);

  const panel = wide
    ? { x: M, y: H - M - POSTER_PANEL_H, w: W - 2 * M, h: POSTER_PANEL_H }
    : { x: M, y: M, w: POSTER_PANEL_W, h: H - 2 * M };
  const free = wide
    ? { x: 0, y: 0, w: W, h: panel.y }
    : { x: panel.x + panel.w, y: 0, w: W - (panel.x + panel.w), h: H };

  const cnv = document.createElement('canvas');
  cnv.width = W * POSTER_SCALE;
  cnv.height = H * POSTER_SCALE;
  const pctx = cnv.getContext('2d');
  pctx.setTransform(POSTER_SCALE, 0, 0, POSTER_SCALE, 0, 0);

  // Fit the track into the free (non-panel) region
  const pad = 1.3;
  const spanX = Math.max(bbox ? bbox.w : 100, 40) * pad;
  const spanY = Math.max(bbox ? bbox.h : 100, 40) * pad;
  const pxPerM = Math.min(free.w / spanX, free.h / spanY);
  const bcx = bbox ? (bbox.minX + bbox.maxX) / 2 : 0;
  const bcy = bbox ? (bbox.minY + bbox.maxY) / 2 : 0;
  const pview = {
    pxPerM,
    cx: bcx - (free.x + free.w / 2 - W / 2) / pxPerM,
    cy: bcy - (H / 2 - (free.y + free.h / 2)) / pxPerM
  };
  const pgeo = hasGeo(track) ? buildPosterGeoView(free) : null;
  if (pgeo) pview.pxPerM = pgeo.pxPerM;

  const satellite = await loadPosterSatellite(pgeo, W, H);

  // Swap the module render target so the existing draw helpers hit the poster
  const prevCtx = ctx, prevView = view, prevSelection = selection;
  ctx = pctx; view = pview; selection = null;
  poster = { ctx: pctx, w: W, h: H, geo: pgeo };
  try {
    if (satellite) {
      drawPosterSatellite(pctx, W, H, satellite);
    } else {
      drawPosterWater(pctx, W, H);
      drawGrid(W, H);
    }
    drawSequenceLine();
    drawRacingLines();
    drawGates();
    drawStartPos();
    drawBuoys();
    drawScaleBar(W, H);
  } finally {
    ctx = prevCtx; view = prevView; selection = prevSelection;
    poster = null;
  }

  const shareUrl = new URL('index.html', window.location.href);
  shareUrl.search = '?data=' + encodeTrackForUrl(track);
  drawPosterPanel(pctx, panel, shareUrl.toString());

  if (satellite) {
    pctx.font = '9px -apple-system, Helvetica, sans-serif';
    pctx.fillStyle = 'rgba(255,255,255,0.7)';
    pctx.textAlign = 'right';
    pctx.textBaseline = 'alphabetic';
    pctx.fillText('Imagery \u00A9 Esri \u2014 Esri, Maxar, Earthstar Geographics', W - 8, H - 7);
    pctx.textAlign = 'left';
  }
  return cnv;
}

const briefingModal = document.getElementById('briefingModal');
const briefingPreview = document.getElementById('briefingPreview');
let briefingBlobUrl = null;

function closeBriefingModal() {
  briefingModal.classList.remove('open');
  briefingPreview.removeAttribute('src');
  if (briefingBlobUrl) {
    URL.revokeObjectURL(briefingBlobUrl);
    briefingBlobUrl = null;
  }
}

document.getElementById('btnBriefing').addEventListener('click', async () => {
  const { errors } = validateTrack(track);
  if (errors.length) {
    alert('Fix these before exporting the briefing:\n' + errors.join('\n'));
    return;
  }
  const btn = document.getElementById('btnBriefing');
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Rendering\u2026';
  try {
    const cnv = await renderBriefingPoster();
    const blob = await new Promise(resolve => cnv.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('PNG encoding failed');
    if (briefingBlobUrl) URL.revokeObjectURL(briefingBlobUrl);
    briefingBlobUrl = URL.createObjectURL(blob);
    briefingPreview.src = briefingBlobUrl;
    briefingModal.classList.add('open');
  } catch (err) {
    alert('Briefing export failed: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
});

document.getElementById('briefingDownload').addEventListener('click', () => {
  if (!briefingBlobUrl) return;
  const link = document.createElement('a');
  link.href = briefingBlobUrl;
  link.download = `${trackSlug()}-briefing.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
});

document.getElementById('briefingClose').addEventListener('click', closeBriefingModal);
briefingModal.addEventListener('click', e => {
  if (e.target === briefingModal) closeBriefingModal();
});

// --- Topbar actions ---
document.getElementById('btnFit').addEventListener('click', fitView);
document.getElementById('btnUndo').addEventListener('click', undo);
document.getElementById('btnRedo').addEventListener('click', redo);

// --- Track Presets menu ---
const presetsMenuWrap = document.getElementById('presetsMenuWrap');
const presetsMenu = document.getElementById('presetsMenu');
const btnPresets = document.getElementById('btnPresets');

// The menu lies over the page, not in the bar: the bar slides on a phone, and
// would cut it off. It hangs under its button as far as the screen allows.
document.body.appendChild(presetsMenu);

function openPresetsMenu() {
  refreshPresetsMenu();
  presetsMenuWrap.classList.add('open');
  presetsMenu.classList.add('open');
  const at = btnPresets.getBoundingClientRect();
  const left = Math.min(at.left, window.innerWidth - presetsMenu.offsetWidth - 8 - safeInset('right'));
  presetsMenu.style.left = `${Math.max(8 + safeInset('left'), left)}px`;
  presetsMenu.style.top = `${at.bottom + 4}px`;
  presetsMenu.style.maxHeight = `${Math.max(200, window.innerHeight - at.bottom - 16 - safeInset('bottom'))}px`;
}
window.addEventListener('resize', closePresetsMenu);

function closePresetsMenu() {
  presetsMenuWrap.classList.remove('open');
  presetsMenu.classList.remove('open');
}

// Which track the draft is a version of: one of the rider's own, or a course
// from the shared catalogue. The two can have the same id.
const ACTIVE_SAVED_KEY = 'efoil_active_saved_track_id';
const ACTIVE_SHARED_KEY = 'efoil_active_saved_shared';
let active = { id: null, shared: false };
let activePrint = null;
let libraryReady = false;

function entryOf(which) {
  if (!which?.id) return null;
  if (which.shared) return sharedTrackById(which.id);
  return loadUserTrackPresets().find(p => p.id === which.id) || null;
}

function setActive(which) {
  active = { id: which?.id || null, shared: !!which?.shared };
  const entry = entryOf(active);
  activePrint = entry ? trackPrint(withDefaults(trackFromEntry(entry))) : null;
  try {
    if (active.id) localStorage.setItem(ACTIVE_SAVED_KEY, active.id);
    else localStorage.removeItem(ACTIVE_SAVED_KEY);
    if (active.shared) localStorage.setItem(ACTIVE_SHARED_KEY, '1');
    else localStorage.removeItem(ACTIVE_SHARED_KEY);
  } catch (e) { /* storage is full; only a reload would miss it */ }
  showState();
}

// The simulator hands over only an id. The rider's own track goes first, as on the map.
function readActive() {
  const id = localStorage.getItem(ACTIVE_SAVED_KEY);
  if (!id) return null;
  const mine = localStorage.getItem(ACTIVE_SHARED_KEY) !== '1' && entryOf({ id });
  return { id, shared: !mine };
}

const isDirty = () => !!activePrint && trackPrint(track) !== activePrint;

// Is there work in the editor that is saved nowhere?
function hasUnsavedWork() {
  if (activePrint) return isDirty();
  return track.buoys.length > 0 && trackPrint(track) !== trackPrint(withDefaults(createDefaultTrack()));
}

// One quiet line beside the name: what is open, and whether it is safe.
let busyNote = '';
let stateTimer = 0;
function showState() {
  clearTimeout(stateTimer);
  stateTimer = setTimeout(() => {
    const el = document.getElementById('saveState');
    const kind = !active.id ? 'Not saved as a track' : active.shared ? 'Shared track' : 'My track';
    const edited = active.id && isDirty() ? ', edited' : '';
    el.classList.toggle('bad', !draftKept && !busyNote);
    el.textContent = busyNote || (draftKept ? kind + edited : 'Not kept: this browser\u2019s storage is full');
    document.getElementById('btnUndo').disabled = !steps.canUndo;
    document.getElementById('btnRedo').disabled = !steps.canRedo;
  }, 60);
}

const STORAGE_FULL = 'This browser\u2019s storage is full, so the track was not saved. Export it as a file, or delete saved tracks you no longer need, and try again.';

const COUNTRY_CACHE_KEY = 'efoil_country_cache_v1';
const UNPLACED_COUNTRY = { code: '', name: 'No location', sort: '\uffff' };
let nominatimAt = 0;

function escHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function loadCountryCache() {
  try {
    const raw = localStorage.getItem(COUNTRY_CACHE_KEY);
    const obj = raw ? JSON.parse(raw) : {};
    return obj && typeof obj === 'object' ? obj : {};
  } catch (e) {
    return {};
  }
}

function saveCountryCache(cache) {
  try { localStorage.setItem(COUNTRY_CACHE_KEY, JSON.stringify(cache)); } catch (e) { /* asked again next time */ }
}

function geoCacheKey(lat, lng) {
  return 'geo:' + Number(lat).toFixed(3) + ',' + Number(lng).toFixed(3);
}

function countryFromNominatim(data) {
  const item = Array.isArray(data) ? data[0] : data;
  const a = item?.address;
  const code = String(a?.country_code || '').toUpperCase();
  const name = String(a?.country || '').trim();
  if (!code) return null;
  const out = { countryCode: code, countryName: name || code };
  const lat = Number(item.lat);
  const lon = Number(item.lon);
  if (Number.isFinite(lat) && Number.isFinite(lon)) {
    out.lat = lat;
    out.lng = lon;
  }
  return out;
}

// OpenStreetMap's search allows one request a second, so they wait in line.
let nominatimLine = Promise.resolve();
function nominatimJson(url) {
  const turn = nominatimLine.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - nominatimAt));
    if (wait) await new Promise(done => setTimeout(done, wait));
    nominatimAt = Date.now();
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error('Nominatim ' + res.status);
    return res.json();
  });
  nominatimLine = turn.catch(() => {});
  return turn;
}

// The country a track lies in. Never guessed from its name: that put a track
// called "Test A" in Argentina.
async function lookupCountry(place) {
  if (!place || !Number.isFinite(place.lat) || !Number.isFinite(place.lng)) return null;
  const cache = loadCountryCache();
  const key = geoCacheKey(place.lat, place.lng);
  if (cache[key]) return cache[key];
  try {
    const url = 'https://nominatim.openstreetmap.org/reverse?format=jsonv2&addressdetails=1' +
      `&accept-language=en&zoom=6&lat=${encodeURIComponent(place.lat)}&lon=${encodeURIComponent(place.lng)}`;
    const found = countryFromNominatim(await nominatimJson(url));
    if (found) saveCountryCache({ ...loadCountryCache(), [key]: found });
    return found;
  } catch (e) {
    return null;
  }
}

function collectPresetMenuItems() {
  return [
    ...BUILTIN_TRACK_PRESETS.map(p => ({ id: p.id, name: p.name, kind: 'preset', meta: p.meta || '', place: null })),
    // Surf spots are places, not courses, so there is nothing to design on them.
    ...globalTrackPresets().filter(p => !p.id.startsWith('surf-')).map(p => ({
      id: p.id,
      name: p.name || 'Untitled',
      kind: 'track',
      shared: true,
      meta: '',
      place: p.place || placeFromTrack(p.track)
    })),
    ...loadUserTrackPresets().map(p => ({
      id: p.id,
      name: p.name || 'Untitled',
      kind: 'track',
      shared: false,
      meta: p.savedAt ? new Date(p.savedAt).toLocaleDateString() : '',
      place: p.place || placeFromTrack(p.track)
    }))
  ];
}

function countryGroupForItem(item) {
  const code = String(item.place?.countryCode || '').toUpperCase();
  const name = String(item.place?.countryName || '').trim();
  if (!code) return UNPLACED_COUNTRY;
  return { code, name: name || code, sort: (name || code).toLocaleUpperCase('en') };
}

function menuItemButton(p) {
  const mine = p.kind === 'track' && !p.shared;
  const selected = p.kind === 'track' && p.id === active.id && p.shared === active.shared;
  const dirty = selected && isDirty();
  const row =
    `<div class="menu-row">` +
    `<button type="button" class="menu-item${p.kind === 'track' ? ' under-country' : ''}${selected ? ' selected' : ''}" data-apply="${escHtml(p.id)}"${p.shared ? ' data-shared="1"' : ''}>` +
    (selected ? '<span class="check" title="Current track">✓</span>' : '') +
    `<span class="menu-name">${escHtml(p.name)}${dirty ? ' •' : ''}</span>` +
    (p.meta ? `<span class="meta">${escHtml(p.meta)}</span>` : '') +
    `</button>` +
    (mine ? `<button type="button" class="del" data-del="${escHtml(p.id)}" title="Delete saved track" aria-label="Delete ${escHtml(p.name)}">✕</button>` : '') +
    `</div>`;
  if (!selected) return row;
  const act = (id, label, on = true, cls = '') =>
    `<button type="button" data-track-action="${id}"${cls ? ` class="${cls}"` : ''}${on ? '' : ' disabled'}>${label}</button>`;
  const actions = mine
    ? [act('overwrite', 'Save changes', dirty), act('save-as', 'Save as…'), act('revert', 'Revert', dirty),
      admin ? act('publish-new', 'Add to shared…') : act('submit', 'Send for approval…')]
    : [admin && act('publish', 'Update for everyone…', dirty), act('save-as', 'Save my own copy…'), act('revert', 'Revert', dirty),
      admin && act('unpublish', 'Remove…', true, 'danger')];
  return `<div class="menu-track">${row}<div class="menu-track-actions">${actions.filter(Boolean).join('')}</div></div>`;
}

function countryGroupsHtml(items) {
  const groups = new Map();
  items.forEach(item => {
    const g = countryGroupForItem(item);
    const key = g.code || '__none__';
    if (!groups.has(key)) groups.set(key, { ...g, items: [] });
    groups.get(key).items.push(item);
  });

  const ordered = [...groups.values()].sort((a, b) => {
    if (a.code === '' && b.code !== '') return 1;
    if (b.code === '' && a.code !== '') return -1;
    return a.sort.localeCompare(b.sort, 'en');
  });
  ordered.forEach(g => {
    g.items.sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
  });

  const parts = [];
  ordered.forEach(g => {
    const flag = countryFlagEmoji(g.code);
    parts.push(
      `<div class="menu-country">${escHtml(g.name)}` +
      (flag ? ` <span class="flag">${flag}</span>` : '') +
      `</div>`
    );
    g.items.forEach(p => parts.push(menuItemButton(p)));
  });
  return parts;
}

function renderPresetsMenu(items) {
  const shared = items.filter(i => i.kind === 'track' && i.shared);
  const mine = items.filter(i => i.kind === 'track' && !i.shared);
  const none = text => `<div class="menu-none">${text}</div>`;
  const action = (id, label) => `<button type="button" class="menu-item" data-action="${id}">${label}</button>`;
  presetsMenu.innerHTML = [
    `<div class="menu-label">My tracks <span class="menu-note">on this device</span></div>`,
    ...(mine.length ? countryGroupsHtml(mine) : [none('None yet. Save a track to find it here.')]),
    '<div class="menu-sep"></div>',
    `<div class="menu-label">Shared tracks <span class="menu-note">${admin ? 'you can change these' : 'for everyone'}</span></div>`,
    ...(shared.length ? countryGroupsHtml(shared) : [none(libraryReady ? 'They could not be loaded.' : 'Loading…')]),
    '<div class="menu-sep"></div>',
    '<div class="menu-label">Start from</div>',
    ...items.filter(i => i.kind === 'preset').map(menuItemButton),
    '<div class="menu-sep"></div>',
    '<div class="menu-actions">',
    action('save', 'Save as my track…'),
    admin ? action('publish-new', 'Add to the shared tracks…') : action('submit', 'Send for approval…'),
    action('export', 'Export JSON…'),
    admin ? action('export-shared', 'Export the shared tracks…') : '',
    admin ? action('sign-out', 'Sign out as admin') : action('sign-in', 'Admin sign-in…'),
    '</div>'
  ].join('');
}

let countriesBusy = false;
const countryMisses = new Set();

async function resolvePresetCountries(items) {
  if (countriesBusy) return false;
  countriesBusy = true;
  let changed = false;
  try {
    for (const item of items) {
      if (item.kind === 'preset' || item.shared || countryMisses.has(item.id)) continue;
      if (!item.place || item.place.countryCode) continue;
      const found = await lookupCountry(item.place);
      if (!found) {
        countryMisses.add(item.id);
        continue;
      }
      item.place = { ...item.place, countryCode: found.countryCode, countryName: found.countryName };
      if (!patchUserTrackPreset(item.id, { place: item.place })) continue;
      changed = true;
    }
  } finally {
    countriesBusy = false;
  }
  return changed;
}

// Puts another track in the editor. `opened` says which saved one it is, if any.
function applyTrackFromMenu(nextTrack, opened = null, { template = false } = {}) {
  const currentGeo = hasGeo(track) ? { ...track.geo, origin: { ...track.geo.origin } } : null;
  track = withDefaults(nextTrack);
  if (template) {
    if (currentGeo) track.geo = currentGeo;
    else if (track.geo) delete track.geo;
  }
  setActive(opened);
  selection = null;
  setMode('select');
  if (hasGeo(track) !== geoOn) setGeoOn(hasGeo(track));
  fitView();
  commit();
}

function refreshPresetsMenu() {
  const items = collectPresetMenuItems();
  renderPresetsMenu(items);
  resolvePresetCountries(items).then(changed => {
    if (changed && presetsMenuWrap.classList.contains('open')) {
      renderPresetsMenu(collectPresetMenuItems());
    }
  });
}

loadGlobalTrackLibrary().then(() => {
  libraryReady = true;
  // The course handed over from the simulator may be a shared one, known only now.
  if (active.id && !activePrint) {
    setActive(entryOf(active) ? active : null);
    noteStep();
  }
  if (presetsMenuWrap.classList.contains('open')) refreshPresetsMenu();
});

btnPresets.addEventListener('click', e => {
  e.stopPropagation();
  if (presetsMenuWrap.classList.contains('open')) closePresetsMenu();
  else openPresetsMenu();
});

// Saves the draft as a new track of the rider's own.
function saveAsMine() {
  const name = prompt('Save as my track, named:', track.name || 'My track')?.trim();
  if (!name) return false;
  const created = saveUserTrackPreset({ ...track, name }, name);
  if (!created) {
    alert(STORAGE_FULL);
    return false;
  }
  track.name = name;
  setActive({ id: created.id, shared: false });
  commit();
  return true;
}

// Cmd-S, and Save changes: the saved track that is open, or a new one.
function saveCurrent() {
  if (!active.id || active.shared) return saveAsMine();
  if (!replaceUserTrackPreset(active.id, track, track.name)) {
    alert(STORAGE_FULL);
    return false;
  }
  setActive(active);
  commit();
  return true;
}

function revertToSaved() {
  const entry = entryOf(active);
  if (!entry) return;
  if (!confirm(`Go back to the saved “${entry.name}”? Undo brings your changes back.`)) return;
  applyTrackFromMenu(trackFromEntry(entry), active);
}

function openFromMenu(id, shared) {
  const preset = BUILTIN_TRACK_PRESETS.some(p => p.id === id);
  const entry = preset ? getTrackPresetById(id) : entryOf({ id, shared });
  if (!entry?.track) return;
  if (hasUnsavedWork() && !confirm(`Open “${entry.name}”? Your changes to “${track.name || 'this track'}” are not saved. Undo brings them back until you close the page.`)) return;
  closePresetsMenu();
  if (preset) applyTrackFromMenu(entry.track, null, { template: true });
  else applyTrackFromMenu(trackFromEntry(entry), { id, shared });
}

const menuActions = {
  overwrite: saveCurrent,
  'save-as': saveAsMine,
  save: saveAsMine,
  revert: revertToSaved,
  publish: () => publishTrack(active.id),
  'publish-new': () => publishTrack(null),
  unpublish: unpublishTrack,
  submit: openSendModal,
  export: openExportModal,
  'export-shared': exportSharedTracks,
  'sign-in': openAdminModal,
  'sign-out': signOutAdmin
};
// These end in the menu, where the change shows.
const MENU_STAYS = new Set(['overwrite', 'save-as', 'save', 'revert', 'sign-out']);

presetsMenu.addEventListener('click', e => {
  e.stopPropagation();
  const hit = e.target.closest('button');
  if (!hit || hit.disabled) return;
  if (hit.dataset.del) {
    const preset = loadUserTrackPresets().find(p => p.id === hit.dataset.del);
    if (!preset || !confirm(`Delete “${preset.name}” from this device? This can’t be undone.`)) return;
    deleteUserTrackPreset(preset.id);
    if (preset.id === active.id && !active.shared) setActive(null);
    refreshPresetsMenu();
    return;
  }
  if (hit.dataset.apply) {
    const shared = hit.dataset.shared === '1';
    if (hit.dataset.apply === active.id && shared === active.shared) return;
    openFromMenu(hit.dataset.apply, shared);
    return;
  }
  const id = hit.dataset.trackAction || hit.dataset.action;
  if (!menuActions[id]) return;
  if (!MENU_STAYS.has(id)) closePresetsMenu();
  menuActions[id]();
  if (MENU_STAYS.has(id)) refreshPresetsMenu();
});

// --- Admin: the shared catalogue ---
// Signing in keeps the board's write token in this browser, the same one that
// deletes laps on the leaderboard. The board checks it on every change; this
// page only decides which buttons to show.
let admin = !!writeToken();

function setAdmin(on) {
  admin = on;
  document.body.classList.toggle('admin', on);
  if (presetsMenuWrap.classList.contains('open')) refreshPresetsMenu();
}
document.body.classList.toggle('admin', admin);
if (admin) {
  checkWriteToken().then(answer => {
    if (answer !== 'refused') return;
    keepWriteToken('');
    setAdmin(false);
  });
}

const adminModal = document.getElementById('adminModal');
const adminPassword = document.getElementById('adminPassword');
const adminNote = document.getElementById('adminNote');

function openAdminModal() {
  adminPassword.value = '';
  adminNote.textContent = '';
  adminModal.classList.add('open');
  adminPassword.focus();
}
function closeAdminModal() {
  adminModal.classList.remove('open');
  adminPassword.value = '';
}
function signOutAdmin() {
  keepWriteToken('');
  setAdmin(false);
}
document.getElementById('adminForm').addEventListener('submit', async e => {
  e.preventDefault();
  const token = adminPassword.value.trim();
  if (!token) return;
  const btn = document.getElementById('adminGo');
  btn.disabled = true;
  adminNote.textContent = 'Checking…';
  const answer = await checkWriteToken(token);
  btn.disabled = false;
  if (!adminModal.classList.contains('open')) return;
  if (answer !== 'ok') {
    adminNote.textContent = answer === 'refused'
      ? 'That password is not right.'
      : 'The track board can’t be reached. Try again in a moment.';
    return;
  }
  keepWriteToken(token);
  if (writeToken() !== token) {
    adminNote.textContent = 'This browser can’t keep the password: its storage is full or turned off.';
    return;
  }
  closeAdminModal();
  setAdmin(true);
  openPresetsMenu();
});
document.getElementById('adminClose').addEventListener('click', closeAdminModal);
adminModal.addEventListener('click', e => { if (e.target === adminModal) closeAdminModal(); });

const sharedCourses = () => globalTrackPresets().filter(p => !p.id.startsWith('surf-'));
const asShared = p => ({ id: p.id, name: p.name, savedAt: p.savedAt || null, kind: 'track', place: p.place || null, track: p.track });
const newSharedId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// One change to the catalogue at a time, with what went wrong said in full.
async function changeCatalogue(work, progress) {
  if (busyNote) return false;
  busyNote = progress;
  showState();
  try {
    await work((done, total) => {
      busyNote = `Publishing ${done} of ${total}…`;
      showState();
    });
    return true;
  } catch (err) {
    if (err.status === 401) {
      signOutAdmin();
      alert('The track board no longer accepts the admin password, so nothing was changed for others. Sign in again.');
    } else {
      alert(`The shared tracks could not be changed (${err.message}). Others still see the old version. Try again in a moment.`);
    }
    return false;
  } finally {
    busyNote = '';
    showState();
  }
}
// The draft is kept on this device, so nothing is lost by leaving, unless there was no room for it.
document.getElementById('btnBack').addEventListener('click', e => {
  if (!draftKept && hasUnsavedWork() && !confirm(`Go back to the simulator? Your changes to “${track.name || 'this track'}” could not be kept in this browser and will be lost.`)) e.preventDefault();
});
window.addEventListener('beforeunload', e => { if (busyNote) e.preventDefault(); });

// Puts the draft in the catalogue: over the shared course `id`, or as a new one.
async function publishTrack(id) {
  const { errors } = validateTrack(track);
  if (errors.length) {
    alert('Fix these before sharing it with everyone:\n' + errors.join('\n'));
    return;
  }
  const name = (track.name || '').trim();
  if (!name) {
    alert('Give the track a name first.');
    return;
  }
  await loadGlobalTrackLibrary();
  const now = sharedCourses();
  if (!now.length) {
    alert('The shared tracks have not loaded, so none can be changed. Reload the page and try again.');
    return;
  }
  const old = id ? now.find(p => p.id === id) : null;
  if (id && !old) return;
  const lines = [old ? `Update “${old.name}” for everyone?` : `Add “${name}” to the shared tracks, for everyone?`];
  if (old && old.name !== name) lines.push(`Its name becomes “${name}”.`);
  if (old && layoutKey(old.track) !== layoutKey(track)) {
    lines.push('The course itself has changed. Laps already on its leaderboard were ridden on the old one and will stay there. To keep them apart, cancel and use “Add to the shared tracks” instead.');
  }
  if (!old && now.some(p => p.name.trim().toLowerCase() === name.toLowerCase())) lines.push('There is already a shared track with this name.');
  if (!hasGeo(track)) lines.push('It has no place on the map, so it will not show on the globe, only in the list of layouts.');
  if (!confirm(lines.join('\n\n'))) return;

  const place = placeFromTrack(track);
  const entry = {
    id: old ? old.id : newSharedId(),
    name,
    savedAt: new Date().toISOString(),
    kind: 'track',
    place: place && old ? movedPlace(old.place, place) : place,
    track: trackSnapshot(name)
  };
  const mine = !old && active.id && !active.shared ? active.id : null;
  const done = await changeCatalogue(async progress => {
    if (place && !entry.place.countryCode) {
      const found = await lookupCountry(place);
      if (found) Object.assign(entry.place, { countryCode: found.countryCode, countryName: found.countryName });
    }
    await putCatalogueTrack(entry, now.map(asShared), progress);
  }, old ? 'Updating for everyone…' : 'Adding for everyone…');
  if (!done) return;
  const next = old ? now.map(p => (p.id === entry.id ? entry : p)) : [...now, entry];
  setGlobalTrackLibrary({ kind: 'efoil-track-library', tracks: next });
  setActive({ id: entry.id, shared: true });
  noteStep();
  if (mine && confirm(`“${name}” is now shared with everyone. Remove your own copy from My tracks, so it isn’t on your map twice?`)) deleteUserTrackPreset(mine);
  else if (!mine) alert(old ? `“${name}” is updated for everyone.` : `“${name}” is now shared with everyone.`);
}

const trackSnapshot = name => JSON.parse(trackPrint({ ...track, name }));

async function unpublishTrack() {
  const now = sharedCourses();
  const entry = active.shared && now.find(p => p.id === active.id);
  if (!entry) return;
  if (!confirm(`Remove “${entry.name}” from the shared tracks, for everyone?\n\nIts laps stay stored, but nobody can see them while the track is gone. The track stays open here, so you can add it again as a new one.`)) return;
  const done = await changeCatalogue(progress => removeCatalogueTrack(entry.id, now.map(asShared), progress), 'Removing for everyone…');
  if (!done) return;
  setGlobalTrackLibrary({ kind: 'efoil-track-library', tracks: now.filter(p => p.id !== entry.id) });
  setActive(null);
  noteStep();
  alert(`“${entry.name}” is removed.`);
}

function exportSharedTracks() {
  const json = JSON.stringify(exportTrackLibrary(sharedCourses()), null, 2);
  downloadFile('efoil-tracks-shared.json', 'application/json', json);
}

// --- Sending a track in for approval ---
const sendModal = document.getElementById('sendModal');
const sendBy = document.getElementById('sendBy');
const sendMessage = document.getElementById('sendMessage');
const sendShare = document.getElementById('sendShare');
const sendNote = document.getElementById('sendNote');
const sendAddress = document.getElementById('sendAddress');

function submissionFile() {
  track.author = track.author || sendBy.value.trim();
  const data = trackSubmission(track, { by: sendBy.value, message: sendMessage.value });
  return new File([JSON.stringify(data, null, 2)], `${trackSlug()}.for-approval.json`, { type: 'application/json' });
}

function openSendModal() {
  const { errors, warnings } = validateTrack(track);
  const missing = [...errors];
  if (!(track.name || '').trim()) missing.push('The track needs a name');
  if (!hasGeo(track)) missing.push('The track needs a place: turn on Satellite map and put it on the water');
  if (warnings.some(w => w.startsWith('Fewer'))) missing.push('The course needs at least two turn buoys');
  if (missing.length) {
    alert('Before you send it:\n' + missing.join('\n'));
    return;
  }
  sendBy.value = sendBy.value || track.author || '';
  let canShare = false;
  try { canShare = !!navigator.canShare?.({ files: [submissionFile()] }); } catch (e) { /* no sharing here */ }
  sendShare.hidden = !canShare;
  document.getElementById('sendTrackName').textContent = track.name;
  sendAddress.href = `mailto:${sendAddress.textContent}?subject=${encodeURIComponent('Track for approval: ' + track.name)}`;
  sendNote.textContent = '';
  sendModal.classList.add('open');
}
function closeSendModal() {
  sendModal.classList.remove('open');
}
sendShare.addEventListener('click', async () => {
  try {
    await navigator.share({ files: [submissionFile()], title: track.name });
    commit();
    closeSendModal();
  } catch (err) {
    if (err.name !== 'AbortError') alert('Sharing did not work. Use Download file and send it yourself.');
  }
});
document.getElementById('sendDownload').addEventListener('click', async () => {
  const file = submissionFile();
  downloadFile(file.name, file.type, await file.text());
  commit();
  // An email link can't carry a file, so this step stays with the sender.
  sendNote.textContent = `Saved as ${file.name}. Attach it to an email to ${sendAddress.textContent}.`;
});
document.getElementById('sendCopy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(sendAddress.textContent);
    sendNote.textContent = 'Address copied.';
  } catch (err) {
    // No clipboard on a plain http address: mark it, so it can be copied by hand.
    window.getSelection().selectAllChildren(sendAddress);
  }
});
document.getElementById('sendClose').addEventListener('click', closeSendModal);
sendModal.addEventListener('click', e => { if (e.target === sendModal) closeSendModal(); });

// --- A draft that was opened over ---
const asideBar = document.getElementById('asideBar');

function showAside() {
  const kept = draftAside();
  asideBar.hidden = !kept;
  if (kept) document.getElementById('asideText').textContent = `Your unsaved track “${kept.name || 'Untitled'}” was put aside.`;
}
document.getElementById('asideOpen').addEventListener('click', () => {
  const kept = draftAside();
  if (!kept) return showAside();
  if (hasUnsavedWork() && !confirm(`Open “${kept.name || 'Untitled'}”? Your changes to “${track.name || 'this track'}” are not saved. Undo brings them back until you close the page.`)) return;
  applyTrackFromMenu(kept);
  if (draftKept) forgetDraftAside();
  showAside();
});
document.getElementById('asideForget').addEventListener('click', () => {
  const kept = draftAside();
  if (kept && !confirm(`Delete the unsaved track “${kept.name || 'Untitled'}”? This can’t be undone.`)) return;
  forgetDraftAside();
  showAside();
});

document.addEventListener('click', e => {
  if (!presetsMenuWrap.contains(e.target) && !presetsMenu.contains(e.target)) closePresetsMenu();
});

document.getElementById('btnNew').addEventListener('click', () => {
  if (hasUnsavedWork() && !confirm(`Start a new track? Your changes to “${track.name || 'this track'}” are not saved. Undo brings them back until you close the page.`)) return;
  applyTrackFromMenu(createDefaultTrack());
});

function trackSlug() {
  return (track.name || 'track').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'track';
}

function downloadFile(filename, mime, content) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Safari is still reading it when the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

const exportModal = document.getElementById('exportModal');
const exportCountryWrap = document.getElementById('exportCountryWrap');
const exportCountrySel = document.getElementById('exportCountry');

function closeExportModal() {
  exportModal.classList.remove('open');
}

function exportScope() {
  return document.querySelector('input[name="exportScope"]:checked')?.value || 'current';
}

function refreshExportModal() {
  const saved = loadUserTrackPresets();
  const countries = groupPresetsByCountry(saved).filter(g => g.code);
  const countryLabel = document.getElementById('exportCountryChoice');
  const allLabel = document.getElementById('exportAllChoice');
  countryLabel.classList.toggle('is-disabled', !countries.length);
  allLabel.classList.toggle('is-disabled', !saved.length);
  document.querySelector('input[name="exportScope"][value="country"]').disabled = !countries.length;
  document.querySelector('input[name="exportScope"][value="all"]').disabled = !saved.length;

  exportCountrySel.innerHTML = countries.map(g => {
    const flag = countryFlagEmoji(g.code);
    const n = g.presets.length;
    const label = `${flag ? flag + ' ' : ''}${g.name} (${n})`;
    return `<option value="${escHtml(g.code)}">${escHtml(label)}</option>`;
  }).join('');

  const scope = exportScope();
  if ((scope === 'country' && !countries.length) || (scope === 'all' && !saved.length)) {
    document.querySelector('input[name="exportScope"][value="current"]').checked = true;
  }
  exportCountryWrap.classList.toggle('show', exportScope() === 'country' && countries.length);
}

function openExportModal() {
  refreshExportModal();
  exportModal.classList.add('open');
}

function downloadExport() {
  const scope = exportScope();
  if (scope === 'current') {
    const json = JSON.stringify(serializeTrack(track), null, 2);
    downloadFile(`${trackSlug() || 'track'}.track.json`, 'application/json', json);
    closeExportModal();
    return;
  }
  const saved = loadUserTrackPresets();
  let presets = saved;
  let slug = 'all';
  if (scope === 'country') {
    const code = exportCountrySel.value;
    const group = groupPresetsByCountry(saved).find(g => g.code === code);
    presets = group ? group.presets : [];
    slug = (group?.name || code || 'country').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'country';
  }
  if (!presets.length) {
    alert('No saved tracks to export for that choice.');
    return;
  }
  const json = JSON.stringify(exportTrackLibrary(presets), null, 2);
  downloadFile(`efoil-tracks-${slug}.json`, 'application/json', json);
  closeExportModal();
}

document.getElementById('btnExport').addEventListener('click', openExportModal);
document.getElementById('exportDownload').addEventListener('click', downloadExport);
document.getElementById('exportClose').addEventListener('click', closeExportModal);
exportModal.addEventListener('click', e => {
  if (e.target === exportModal) closeExportModal();
});
document.querySelectorAll('input[name="exportScope"]').forEach(radio => {
  radio.addEventListener('change', refreshExportModal);
});
exportCountrySel.addEventListener('click', e => e.stopPropagation());
exportCountrySel.addEventListener('mousedown', e => e.stopPropagation());

function importLibrary(entries) {
  const plural = n => `${n} track${n === 1 ? '' : 's'}`;
  let result = mergeImportedTrackPresets(entries);
  const { changed } = result;
  const first = result.imported;
  if (!result.full && changed.length && confirm(`${plural(changed.length)} in this file ${changed.length === 1 ? 'differs from the one' : 'differ from the ones'} you have under My tracks:\n${changed.slice(0, 12).join('\n')}${changed.length > 12 ? '\n…' : ''}\n\nReplace yours with the file’s?`)) {
    result = mergeImportedTrackPresets(entries.filter(e => changed.includes(String(e.name || e.track?.name || '').trim().slice(0, 80))), { replace: true });
    if (!result.full && active.id && !active.shared) setActive(active);
  } else {
    result = { ...result, imported: 0 };
  }
  refreshPresetsMenu();
  if (result.full) {
    alert('This browser\u2019s storage is full, so nothing more was imported. Delete saved tracks you no longer need and try again.');
    return;
  }
  const said = [];
  if (first) said.push(`Added ${plural(first)} to My tracks.`);
  if (result.imported) said.push(`Replaced ${plural(result.imported)}.`);
  if (result.invalid.length) said.push(`Could not read: ${result.invalid.join(', ')}.`);
  alert(said.join('\n') || 'Nothing new to import. You have these tracks already.');
}

document.getElementById('btnImport').addEventListener('click', () => els.importFile.click());
els.importFile.addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    const imported = parseTrackImport(parsed);
    if (imported.errors.length) {
      alert('Could not import:\n' + imported.errors.join('\n'));
      return;
    }
    if (imported.type === 'library') {
      importLibrary(imported.entries);
      return;
    }
    const { errors } = validateTrack(imported.track);
    if (errors.length) {
      alert('Could not import track:\n' + errors.join('\n'));
      return;
    }
    if (hasUnsavedWork() && !confirm(`Open the track in ${file.name}? Your changes to “${track.name || 'this track'}” are not saved. Undo brings them back until you close the page.`)) return;
    applyTrackFromMenu(imported.track);
    if (imported.submission) {
      const { by, message } = imported.submission;
      alert(`“${track.name || 'Untitled'}”${by ? ` from ${by}` : ''}, sent in for approval.`
        + (message ? `\n\n“${message}”` : '')
        + `\n\nLook it over and take a test ride. ${admin ? 'Then open Tracks and choose “Add to the shared tracks”.' : 'An admin can add it to the shared tracks.'}`);
    }
  } catch (err) {
    alert('Failed to read file: ' + err.message);
  }
});

document.getElementById('btnAddLine').addEventListener('click', () => {
  const i = track.racingLines.length;
  track.racingLines.push({
    id: newRacingLineId(),
    name: defaultRacingLineName(i),
    color: RACING_LINE_COLORS[i % RACING_LINE_COLORS.length],
    visible: true,
    points: [],
    chase: track.racingLines.every(l => !l.chase)
  });
  commit();
});

document.getElementById('btnTestRide').addEventListener('click', () => {
  const { errors } = validateTrack(track);
  if (errors.length) {
    alert('Fix these before riding:\n' + errors.join('\n'));
    return;
  }
  if (!draftForSim()) return;
  window.location.href = 'index.html?track=draft';
});

document.getElementById('btnShare').addEventListener('click', () => {
  const { errors } = validateTrack(track);
  if (errors.length) {
    alert('Fix these before sharing:\n' + errors.join('\n'));
    return;
  }
  const param = encodeTrackForUrl(track);
  const url = new URL('index.html', window.location.href);
  url.search = '?data=' + param;
  const href = url.toString();
  els.shareUrl.value = href;
  const meta = document.getElementById('shareMeta');
  if (meta) {
    const n = href.length;
    const whatsappOk = n <= 2000;
    meta.textContent = n + ' characters' +
      (whatsappOk
        ? ' — short enough for a QR code and WhatsApp.'
        : ' — may be too long for some WhatsApp chats; try a shorter track name.');
  }
  els.qrContainer.innerHTML = '';
  try {
    const qr = qrcode(0, 'L');
    qr.addData(href);
    qr.make();
    els.qrContainer.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0 });
  } catch (err) {
    els.qrContainer.innerHTML = '<div style="color:#333; padding:20px; font-size:12px;">Track too large for a QR code — use the link instead.</div>';
  }
  els.shareModal.classList.add('open');
});

document.getElementById('btnCopyUrl').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(els.shareUrl.value);
    document.getElementById('btnCopyUrl').textContent = 'Copied!';
    setTimeout(() => { document.getElementById('btnCopyUrl').textContent = 'Copy'; }, 1500);
  } catch (err) {
    els.shareUrl.select();
    document.execCommand('copy');
  }
});
document.getElementById('shareClose').addEventListener('click', () => els.shareModal.classList.remove('open'));
els.shareModal.addEventListener('click', e => {
  if (e.target === els.shareModal) els.shareModal.classList.remove('open');
});

// --- Init ---
track = loadInitialTrack();
setActive(readActive());
setMode('select');
resizeCanvas();
fitView();
if (hasGeo(track)) setGeoOn(true);
steps.start(trackPrint(track), { ...active });
keepDraft();
absorbLineCapture(); // a racing line back from a recording in the simulator
showAside();
refreshOnly();

// Inside the app its Close button has the right end of the top edge to itself.
{
  const windows = [...document.querySelectorAll('#shareModal, #exportModal, #briefingModal, .dialog')];
  keepTopClear();
  keepCloseClear({ end: true, openPanel: () => {
    const open = windows.filter(w => w.classList.contains('open'));
    return open.length ? open : null;
  } });
}
