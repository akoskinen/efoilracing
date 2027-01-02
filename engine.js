////////////////////////////////////////////////////////////
// engine.js
////////////////////////////////////////////////////////////
// This simulator and the code of the referenced modules is/are 
// the property of Antti Koskinen (anttikoskinen@mac.com)
// All Rights reserved, contact by email for any inquiries.
////////////////////////////////////////////////////////////

import { playCommentary, resetCommentaryQueue, setCommentaryMuted, voice, commentaryClips } from "./commentary.js";
import { startClean } from './cleanPlayer.js';
import { createReplayTalk, freshApex, lapLines, startLine, stepApex, throttleShare, turnLine } from './replayTalk.js';
import { readReplayLink, replayLink, SIM_ADDRESS, withoutReplay } from './replayLink.js';
import { cardSize, createShareReplay } from './shareReplay.js';
import { createSignIn } from './signIn.js';
import { keepCloseClear } from './appClose.js';
import { keepTopClear } from './safeTop.js';
import { fetchMe, keptKey, sendLap, sendWaiting } from './simBoard.js';
import { installSoundCheck, claimPlayer, testingPlayer } from './soundCheck.js';
import { firstVisit, munichTrack, rideGuideStage, startPlace } from './firstRide.js';
import {
  stepRideSound, lapSoundtrack, musicLevel, setStreamLevel,
  isSoundMuted, nextSoundChoice, onSoundMuted, setStreamMuted, soundChoice, WIND_LEVEL, lipBoom
} from "./waterSound.js";
import {
  BANK_ANGLE_MAX as RIDER_BANK_MAX, BOARD_LIFT_KMH, riderDynamics, STANDARD_TUNE
} from "./riders.js";
import { colourAfter, colourById, loadBoardState, saveBoardState } from "./boards.js";
import { createBoardSetup } from "./boardSetup.js";
import { cleanSetup, partAfter, partById, glideDecel, setupFrom, setupRide, STANDARD_SETUP } from "./foilSetup.js";
import { FIXED_BLADES, wingCut, wingTip } from "./foilShapes.js";
import { boxRound, climbTo,
  FLAT_BEARING, CHASE_PITCH, chaseFraming, makeCamera, project, projectHeight, projectClipped, unproject, viewDepth, depthAt,
  easeAngle, angleDelta, isFlatView, focalLength, lensAt, expandTileIndexRange,
  CHASE_DEFAULTS, CHASE_LENS, CHASE_LENS_TOUCH, CHASE_PHONE, CHASE_TABLET, CHASE_FIRST_PERSON, CHASE_LIMITS, clampChaseSettings, chaseSpeedBlend, ownChase, surfChase
} from "./chaseCam.js";
import { buoyOutline, buoyReachM, buoyViews, drawChaseBuoys, chaseBuoysAvailable, chaseBuoyOccupies, warmBuoysUnder } from "./chaseBuoys3d.js";
import { createTouchDrive, driveLayout, LEAN_PX, RAIL_PX } from "./touchDrive.js";
import { createTouchView } from "./touchView.js";
import { createMouseView } from "./mouseView.js";
import { nextPreset, CHASE_CLOSE } from "./viewPreset.js";
import { buzz } from "./haptics.js";
import { keyIsForField } from "./keyFocus.js";
import { warmUnder, drawBoardPortrait, drawChaseBoards, setBoardSkin, setReflectionRipple, setReflectionWaves } from "./chaseBoard3d.js";
import { clearTrail, createTrail, layTrail } from "./chaseTrail.js";
import { SPLASH_LIFE_S, clearCloud, clearGhostSpray, clearSpray, createSpray, ghostSpray, setSprayDensity, spray, sprayAround, stepCloud, stepGhostSpray as stepGhostSprayCloud, stepSpray } from "./chaseSpray.js";
import {
  RAIL_BANK_MAX, RAIL_WAKE_SCALE, createRailDrag, createRailTurn, railLateralM, railRadiusScale,
  noteRailSideChange, railSprayGain, railWingDepthM, stepRailDrag, stepRailTurn, tipWakeScale, RAIL_TOUCH_DEG, railClearanceM, smoothstep01
} from "./railTurn.js";
import { inferGhostPose } from "./ghostPose.js";
import { lapPath } from "./lapPath.js";
import { RIDE_NOMINAL_M, RIDE_TUNING, createRideHeight, railFloorM, mastEquivalentM, speedScaleAt, boardPitchDeg, createPitch, createSplash, hullDip
} from "./rideHeight.js";
import {
  clampViewZoom, clusterPlaces, farthestZoom, coastView, dragView, fitClusterZoom, lerpLng, placeSpanM,
  nearestVisiblePlace, placeAt, projectLatLng, renderGlobe, throwVelocity, tilesForView, unprojectLatLng, zoomAbout, zoomAtLat
} from "./globe.js";
import { globePadMotion, triangleGesture, PAD_EASE_S, PAD_ZOOM_RATE } from './mapPad.js';
import { mountCameraPanel } from "./cameraPanel.js";
import { SWELL_RANGE_M, metres, mountSwellPanel } from "./swellPanel.js";
import { createGroundRenderer, createLiftCache, groundQuads, liftGroundQuads } from "./chaseGround.js";
import { hazeThin } from "./chaseAir.js";
import { openTile, openWater } from "./openWater.js";
import { coastField, scapeSwell, shoreDistance, venueScape } from "./venueScape.js";
import { placeSwell, reachFade, slopePush, SWELL_EYE_M, swellPeriod, usualSwell } from "./swell.js";
import { createPump, createWaveRide, boardAxes, craftWing, leanAxes } from "./waveRide.js";
import { leftS } from './shoreBreak.js';
import { SOUND_MS, SURF_LIMITS, placeSurf, surfAt, surfCeiling, surfFrame, surfHeard, surfHeight, surfNext, surfPast, surfLineup, surfSea, surfLandings, lipShut, surfSpotNear, surfUsualM, surfWaves, surfDepth } from './surf.js';
import { createLensLine, LENS_AHEAD_M, LENS_M, lensRise, waterFog } from './underwater.js';
import { buoyStops, createBuoyCamera, glide, padlockPose, rivalOf, shotAfter, shotList, stopAt } from './replayShots.js';
import { castWatched, COUNT_S, countText, makeCast, mateAfter, pastFinish, runInM, stackTags } from './replayCast.js';
import { breachForce, createBubbles, mastAir, tipAir, TRAIL_S } from './bubbles.js';
import { clarity } from './clarity.js';
import { DEEP_BOARDS, DEEP_REACH_M } from './chaseDeep.js';
import { stepWaterClock, waterTime } from './waterClock.js';
import { createWetLens, createWetLensGpu } from './wetLens.js';
import { drawMark, marksOf } from './lapMarks.js';
import { createPropeller, propAir, PROP } from './propeller.js';
import { drawChaseShore, elevationActive, hideChaseShoreLayer, landField, landFieldReady, landHeightAt, realityMeshActive, requestChaseShore, townActive } from "./chaseShore.js";
import { checkLap } from './lapCheck.js';
import { courseMark, courseSeen, pathHidden, pathLines, planTour, rememberPath, rememberSeen, tourPose } from './pathTour.js';
import { createPadFocus, heldSteps } from './padFocus.js';
import { addPadStyles, padHints, padLabel } from './padIcons.js';
import { createPadMenu } from './padMenu.js';
import { HighScoreManager, offeredName } from './highscores.js';
import { SIM_BRAND, SIM_BOARD, keepLaps, keepWriteToken, putTrackLibrary, writeToken } from './cloud.js';
import {
  normalizeTrack, decodeTrackFromParam, DRAFT_STORAGE_KEY, LINE_CAPTURE_KEY,
  saveDraft,
  hasGeo, metersToLatLng, latLngToMeters, latLngToWorldPx, worldPxToLatLng, courseTransform, WORLD_PX_PER_M,
  haversineMeters, buildRacingLineFromGhost, chaseRacingLine, ghostFromRacingLine,
  RACING_LINE_COLORS, trackFromSessionCsv, trackFromSessionGpx, sessionCsvToGhost, sessionGpxToGhost,
  applySparseGhostSmoothing, sampleCentripetalPolyline,
  createOfficialSpeedtrack, loadUserTrackPresets, globalTrackPresets, globalTrackLibrarySource, loadGlobalTrackLibrary, setDraftAside,
  setGlobalTrackLibrary, parseTrackImport, validateTrack,
  countryFlagEmoji,
  buoyColorSide, turnBuoyPaint, MARKER_BUOY_FILL, firstVisitNumber,
  countryGroupForPlace, presetGeoLatLng, LAST_RIDE_STORAGE_KEY, geoFromSavedEntry
} from './trackSchema.js';

const trackConfigs = {};

// --- Canvas and Context ---
const canvas = document.getElementById('gameCanvas');
const groundCanvas = document.getElementById('groundCanvas');
const ctx = canvas.getContext('2d');
const followCam = { tx: 0, ty: 0, scale: 1 };

// A phone, held either way: a finger for a pointer and a short side under
// 600 px. index.html lays the HUD out in the corners for it (body.phone), and
// has the same rule at the top of its body, for the time before this file runs.
const fingerPointer = matchMedia('(pointer: coarse)');
const ON_PHONE = fingerPointer.matches && Math.min(screen.width, screen.height) < 600;
if (fingerPointer.matches) setSprayDensity(0.5);
document.body.classList.toggle('phone', ON_PHONE);
document.body.classList.toggle('no-fullscreen',
  !document.documentElement.requestFullscreen && !document.documentElement.webkitRequestFullscreen);

// Links start with the key that does the same. A phone has no keys, and a
// controller's button takes the letter's place (padIcons.js).
addPadStyles();
function keyLabel(text) {
  return ON_PHONE ? text.replace(/^[A-Z] (?=\S)/, '') : padLabel(text, document.body.classList.contains('pad-connected'));
}
if (ON_PHONE) {
  for (const el of document.querySelectorAll('#viewChrome a, #viewChrome button, #rideChrome .hudLink')) {
    if (!el.children.length) el.textContent = keyLabel(el.textContent);
  }
  const back = document.querySelector('#replayBadge .dim');
  if (back) back.textContent = 'Tap to ride';
}
let zoomStopIndex = 0;

// --- Track Setup Variables ---
let currentTrackKey = 'official';
let currentTrack = createOfficialSpeedtrack();
normalizeTrack(currentTrack);
trackConfigs.official = currentTrack;

let buoys = [];
let timingLine = { x1: 0, y1: 0, x2: 0, y2: 0 };
let gates = { start: null, finish: null, parallelStart: null, parallelFinish: null };

// We'll store the offset used to center the track on the canvas.
let trackOffset = { x: 0, y: 0 };

const availableTrackKeys = ['official'];

// --- Additional Variables for Turn Apex Logic ---
let turnStates = {};
// Must actually round the mark — not merely recede from a distant buoy.
const APEX_ZONE_M = 16;

function initTurnStates() {
  turnStates = {};
  for (const b of buoys) if (b.turnIndex != null) turnStates[b.turnIndex] = freshApex();
}

// Add this helper function at the top level, before it's used
function lineIntersection(x1, y1, x2, y2, x3, y3, x4, y4) {
    // Calculate denominator
    const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
    if (den == 0) return false;

    // Calculate intersection parameters
    const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
    const u = -((x1 - x2) * (y1 - y3) - (y1 - y2) * (x1 - x3)) / den;

    // Check if intersection occurs within both line segments
    return (t >= 0 && t <= 1 && u >= 0 && u <= 1);
}

// Make sure computedGates is declared at the top level
let computedGates = null;

// Geo-anchored tracks: mercator world pixels -> canvas pixels (rotation-aware).
let geoCanvasTransform = null; // { zoom, scale, offsetX, offsetY }
// Streaming tile budget for the padded camera view (not a one-shot canvas bake).
const GEO_TILE_BUDGET = 96;
const GEO_TILE_CACHE_MAX = 420;
const GEO_MAX_INFLIGHT = 16;
const GEO_PREFETCH_PAD_TILES = 2;
const GEO_LOOKAHEAD_SEC = 7;
const GEO_TILE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile';
// Metres across the short side of the window at race zoom. Matches a fitted
// Official Speedtrack (~90–160 m) with a little extra look-ahead so large
// courses aren't a peephole.
const RACE_VIEW_METERS = 160;

function computeGeoCanvasTransform() {
  const last = geoCanvasTransform;
  geoCanvasTransform = null;
  if (!hasGeo(currentTrack)) return;

  // The start is the world's zero, or the middle of the buoys without one.
  const start = currentTrack.startPosition;
  const xs = currentTrack.buoys.map(b => b.x);
  const ys = currentTrack.buoys.map(b => b.y);
  const at = start && Number.isFinite(start.x) && Number.isFinite(start.y) ? start
    : xs.length ? { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
      : { x: 0, y: 0 };
  const next = courseTransform(currentTrack.geo, at);
  // The same object while nothing moved, so what is cached for the course
  // lives through a resize or a turned phone.
  const same = last && Object.keys(next).every(k => last[k] === next[k]);
  geoCanvasTransform = same ? last : next;
}

function mercatorToCanvas(wx, wy) {
  const t = geoCanvasTransform;
  return { x: wx * t.scale + t.offsetX, y: wy * t.scale + t.offsetY };
}

function canvasToMercator(px, py) {
  const t = geoCanvasTransform;
  return { x: (px - t.offsetX) / t.scale, y: (py - t.offsetY) / t.scale };
}

// --- Compute Buoys Function ---
function computeBuoys() {
  // Geo tracks: build rotation-aware mercator transform before placing anything.
  computeGeoCanvasTransform();

  // 1) Build intermediate buoy positions in LOCAL canvas pixels (no trackOffset).
  // trackOffset is applied only after centroid centering for non-geo tracks.
  const rawBuoyData = currentTrack.buoys.map((b, i) => {
    const p = trackMetersToLocalPixel(b.x, b.y);
    return {
      px: p.x,
      py: p.y,
      turnIndex: b.turnIndex ?? null,
      aliases: b.aliases ?? [],
      apexRadius: b.apexRadius ?? 20,
      optimalSpeed: b.optimalSpeed,
      passSide: buoyColorSide(currentTrack, i)
    };
  });

  // 2) If there's a parallel track, add its buoys to centroid calculation
  let totalPoints = [...rawBuoyData];
  if (currentTrack.parallelTrack) {
    const sep = currentTrack.trackSeparation || 0;
    const parallelBuoys = currentTrack.buoys.map((b, i) => {
      const p = trackMetersToLocalPixel(b.x, b.y + sep);
      return { ...rawBuoyData[i], px: p.x, py: p.y };
    });
    totalPoints = [...totalPoints, ...parallelBuoys];
  }

  // 3-4) Center non-geo tracks on canvas; geo tracks are already centered via transform.
  if (geoCanvasTransform) {
    trackOffset.x = 0;
    trackOffset.y = 0;
  } else {
    const centroid = totalPoints.reduce((acc, b) => ({
      x: acc.x + b.px,
      y: acc.y + b.py
    }), { x: 0, y: 0 });
    centroid.x /= totalPoints.length;
    centroid.y /= totalPoints.length;
    trackOffset.x = canvas.width / 2 - centroid.x;
    trackOffset.y = canvas.height / 2 - centroid.y;
  }

  // 5) Create the final buoys array, applying offset
  buoys = rawBuoyData.map(b => ({
    x: b.px + trackOffset.x,
    y: b.py + trackOffset.y,
    turnIndex: b.turnIndex,
    aliases: b.aliases,
    apexRadius: b.apexRadius,
    optimalSpeed: b.optimalSpeed,
    passSide: b.passSide
  }));

  // 6) Compute timing system
  if (currentTrack.useGates) {
    // Set parent reference for gates
    currentTrack.gates.parent = currentTrack;
    
    // Use gate system
    computedGates = currentTrack.gates.computeGates(trackMetersToPixel);
    
    if (currentTrack.gates.sameStartFinish) {
      gates = {
        start: computedGates.start,
        finish: computedGates.start,
        parallelStart: computedGates.parallelStart,
        parallelFinish: computedGates.parallelStart
      };
    } else {
      gates = {
        start: computedGates.start,
        finish: computedGates.finish,
        parallelStart: computedGates.parallelStart,
        parallelFinish: computedGates.parallelFinish
      };
    }
    
    // Clear timing line
    timingLine = { x1: 0, y1: 0, x2: 0, y2: 0 };
  } else {
    // Use old timing line system
  timingLine = currentTrack.computeTimingLine(buoys, canvas);
    // Clear gates
    gates = { start: null, finish: null, parallelStart: null, parallelFinish: null };
  }

  // 7) Initialize apex states for these buoys
  initTurnStates();

  // 8) Kick tile prefetch for the current camera (streamed, not baked)
  prefetchGeoTiles();
}

// --- Satellite tiles (streamed around the follow camera) ---
const geoTileCache = new Map(); // key -> {status, img, z, x, y, lastUsed, priority}

function updateGeoAttribution(show) {
  let div = document.getElementById('geoAttribution');
  if (!div) {
    div = document.createElement('div');
    div.id = 'geoAttribution';
    div.style.cssText = `
      position: fixed; bottom: 4px; right: 6px; z-index: 999;
      color: rgba(255,255,255,0.65); font: 10px sans-serif;
      text-shadow: 0 0 3px #000; pointer-events: none; display: none;
    `;
    div.textContent = 'Imagery \u00A9 Esri \u2014 Maxar, Earthstar Geographics';
    document.body.appendChild(div);
  }
  div.textContent = 'Imagery \u00A9 Esri \u2014 Maxar, Earthstar Geographics'
    + (realityMeshActive() ? ' \u00B7 Helsinki 3D \u00A9 City of Helsinki, CC BY 4.0' : '')
    + (townActive() ? ' \u00B7 Town: IGN \u2013 BD TOPO, BD ORTHO, LiDAR HD, 12/2026' : '')
    + (townActive() && lastScape && lastScape.front ? ' \u00B7 Old town: film by the Dronalist, CC BY 3.0, made into 3D' : '')
    + (lastScape && lastScape.town && surfSpotNear(lastScape.lat, lastScape.lng) ? ' \u00B7 Cliff and town: Fonte: Dire\u00E7\u00E3o-Geral do Territ\u00F3rio (DGT), CC BY 4.0' : '')
    + (lastScape ? ' \u00B7 Water \u00A9 OpenFreeMap, OpenMapTiles, OpenStreetMap \u00B7 Terrain: Mapzen' : '');
  div.style.display = show ? 'block' : 'none';
}

function geoTileKey(z, x, y) {
  return z + '/' + x + '/' + y;
}

function wrapTileX(x, z) {
  const n = 1 << z;
  return ((x % n) + n) % n;
}

function screenToWorld(sx, sy, s, tx, ty) {
  s = s ?? followCam.scale ?? 1;
  tx = tx ?? followCam.tx;
  ty = ty ?? followCam.ty;
  // The zoom level stays on this flat camera. A pitched view widens the
  // same-zoom rectangle and fills past it with coarser parents, so the tilt
  // never swaps the whole view onto a different zoom.
  return { x: (sx - tx) / s, y: (sy - ty) / s };
}

function cameraWorldBounds(padFrac, extraWorld, s, tx, ty) {
  const w = canvas.width;
  const h = canvas.height;
  const padX = w * padFrac;
  const padY = h * padFrac;
  const corners = [
    screenToWorld(-padX, -padY, s, tx, ty),
    screenToWorld(w + padX, -padY, s, tx, ty),
    screenToWorld(-padX, h + padY, s, tx, ty),
    screenToWorld(w + padX, h + padY, s, tx, ty)
  ];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of corners) {
    minX = Math.min(minX, c.x);
    maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y);
    maxY = Math.max(maxY, c.y);
  }
  if (extraWorld) {
    const dx = Math.cos(heading) * extraWorld;
    const dy = Math.sin(heading) * extraWorld;
    if (dx >= 0) maxX += dx; else minX += dx;
    if (dy >= 0) maxY += dy; else minY += dy;
  }
  return { minX, minY, maxX, maxY };
}

function worldBoundsToMercator(b) {
  const pts = [
    canvasToMercator(b.minX, b.minY),
    canvasToMercator(b.maxX, b.minY),
    canvasToMercator(b.minX, b.maxY),
    canvasToMercator(b.maxX, b.maxY)
  ];
  return {
    minX: Math.min(pts[0].x, pts[1].x, pts[2].x, pts[3].x),
    maxX: Math.max(pts[0].x, pts[1].x, pts[2].x, pts[3].x),
    minY: Math.min(pts[0].y, pts[1].y, pts[2].y, pts[3].y),
    maxY: Math.max(pts[0].y, pts[1].y, pts[2].y, pts[3].y)
  };
}

function tileRangeAtZoom(z, merc, tZoom) {
  const k = Math.pow(2, z - tZoom);
  return {
    z,
    tx0: Math.floor(merc.minX * k / 256),
    tx1: Math.floor(merc.maxX * k / 256),
    ty0: Math.floor(merc.minY * k / 256),
    ty1: Math.floor(merc.maxY * k / 256)
  };
}

function chooseDrawZoom(merc, tZoom) {
  let z = tZoom;
  for (;;) {
    const r = tileRangeAtZoom(z, merc, tZoom);
    const count = (r.tx1 - r.tx0 + 1) * (r.ty1 - r.ty0 + 1);
    if (count <= GEO_TILE_BUDGET || z <= 8) return r;
    z -= 1;
  }
}

function requestGeoTile(z, x, y, priority) {
  if (z < 0 || z > 19) return null;
  const n = 1 << z;
  if (y < 0 || y >= n) return null;
  x = wrapTileX(x, z);
  const key = geoTileKey(z, x, y);
  let e = geoTileCache.get(key);
  if (e) {
    e.lastUsed = performance.now();
    if (priority < e.priority) e.priority = priority;
    // No photo this sharp here: keep the next coarser one loaded instead.
    if (e.status === 'error') requestGeoTile(z - 1, x >> 1, y >> 1, priority);
    return e;
  }
  e = {
    status: 'queued',
    img: null,
    z, x, y,
    lastUsed: performance.now(),
    priority
  };
  geoTileCache.set(key, e);
  pumpGeoTileQueue();
  return e;
}

// Tiles that have loaded but are not on the ground yet. Every new tile is a
// texture upload in the ground renderer, and a fresh course or a quick turn
// into new water used to land dozens in one frame: a visible hitch.
const geoTilesFresh = [];
const GROUND_TILES_PER_FRAME = 4;

function promoteFreshTiles() {
  let n = 0;
  while (geoTilesFresh.length && n < GROUND_TILES_PER_FRAME) {
    const e = geoTilesFresh.shift();
    if (e.shown === false) {
      e.shown = true;
      n++;
    }
  }
}

// ?decode=0 skips the decode-before-use, to compare on a device (see ?perf).
const DECODE_TILES = new URLSearchParams(location.search).get('decode') !== '0';

function pumpGeoTileQueue() {
  let inflight = 0;
  for (const e of geoTileCache.values()) {
    if (e.status === 'loading') inflight++;
  }
  while (inflight < GEO_MAX_INFLIGHT) {
    let best = null;
    for (const e of geoTileCache.values()) {
      if (e.status !== 'queued') continue;
      if (!best ||
          e.priority < best.priority ||
          (e.priority === best.priority && e.lastUsed > best.lastUsed)) {
        best = e;
      }
    }
    if (!best) break;
    best.status = 'loading';
    inflight++;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const ready = () => {
        best.img = img;
        best.status = 'ok';
        // The ride's ground takes new tiles a few per frame (see
        // promoteFreshTiles); until then the coarser tile under it shows.
        best.shown = false;
        geoTilesFresh.push(best);
        pumpGeoTileQueue();
      };
      // Decode off the main thread before anyone draws it. Safari otherwise
      // decodes on first use, in the frame, and a burst of new tiles stalls
      // a pinch on the globe or a pan in the ride.
      if (DECODE_TILES && typeof img.decode === 'function') img.decode().then(ready, ready);
      else ready();
    };
    img.onerror = () => {
      best.status = 'error';
      pumpGeoTileQueue();
    };
    // Where Esri has no photo this sharp it sends a grey "no data" picture.
    // blankTile=false makes that a 404, and the coarser photo stays.
    img.src = `${GEO_TILE_URL}/${best.z}/${best.y}/${best.x}?blankTile=false`;
  }
}

function pruneGeoTileCache(keepKeys) {
  if (geoTileCache.size <= GEO_TILE_CACHE_MAX) return;
  const entries = [];
  for (const [k, e] of geoTileCache) {
    if (e.status === 'loading') continue;
    entries.push([k, e]);
  }
  entries.sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (const [k] of entries) {
    if (geoTileCache.size <= GEO_TILE_CACHE_MAX) break;
    if (keepKeys.has(k)) continue;
    geoTileCache.delete(k);
  }
}

function tileWorldRect(z, x, y) {
  const t = geoCanvasTransform;
  const s = Math.pow(2, t.zoom - z);
  const wx0 = x * 256 * s;
  const wy0 = y * 256 * s;
  const p0 = mercatorToCanvas(wx0, wy0);
  const p1 = mercatorToCanvas(wx0 + 256 * s, wy0 + 256 * s);
  return { x: p0.x, y: p0.y, w: p1.x - p0.x, h: p1.y - p0.y };
}

function cachedBlit(z, x, y, dest, u0, v0, u1, v1) {
  x = wrapTileX(x, z);
  const e = geoTileCache.get(geoTileKey(z, x, y));
  if (!(e?.status === 'ok' && e.img && e.shown !== false)) return null;
  e.lastUsed = performance.now();
  return { img: e.img, dest, u0, v0, u1, v1 };
}

function tileBlits(z, x, y) {
  const dest = tileWorldRect(z, x, y);
  const full = cachedBlit(z, x, y, dest, 0, 0, 1, 1);
  if (full) return [full];

  for (let k = 1; k <= 6 && z - k >= 8; k++) {
    const pz = z - k;
    const px = x >> k;
    const py = y >> k;
    const frac = 1 / (1 << k);
    const u0 = (x - (px << k)) * frac;
    const v0 = (y - (py << k)) * frac;
    const parent = cachedBlit(pz, px, py, dest, u0, v0, u0 + frac, v0 + frac);
    if (parent) return [parent];
  }

  const out = [];
  const cz = z + 1;
  if (cz <= 19) {
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const child = cachedBlit(cz, x * 2 + dx, y * 2 + dy, {
          x: dest.x + dest.w * dx / 2,
          y: dest.y + dest.h * dy / 2,
          w: dest.w / 2,
          h: dest.h / 2
        }, 0, 0, 1, 1);
        if (child) out.push(child);
      }
    }
  }
  return out;
}

function geoLookaheadWorld() {
  const mps = (speed * speedConversion) / 3.6;
  return mps * GEO_LOOKAHEAD_SEC * pixelsPerMeter();
}

function currentGeoTilePlan(forPrefetch) {
  if (!geoCanvasTransform || !canvas.width) return null;
  const tZoom = geoCanvasTransform.zoom;
  let s, tx, ty;
  if (forPrefetch) {
    const target = followTargetScale();
    const cur = followCam.scale || 1;
    const rsx = pos.x * cur + followCam.tx;
    const rsy = pos.y * cur + followCam.ty;
    s = target;
    tx = rsx - pos.x * target;
    ty = rsy - pos.y * target;
  }
  const high = forPrefetch ? null : highChaseTiles();
  if (high) return high;
  const look = forPrefetch ? geoLookaheadWorld() : 0;
  const world = cameraWorldBounds(forPrefetch ? 0.15 : 0.06, look, s, tx, ty);
  const merc = worldBoundsToMercator(world);
  const range = chooseDrawZoom(merc, tZoom);
  if (forPrefetch) {
    const tilePx = 256 * Math.pow(2, tZoom - range.z) * geoCanvasTransform.scale;
    const extra = Math.max(GEO_PREFETCH_PAD_TILES, Math.ceil(look / Math.max(tilePx, 1)));
    const hx = Math.cos(heading);
    const hy = Math.sin(heading);
    range.tx0 -= GEO_PREFETCH_PAD_TILES + (hx < -0.3 ? extra : 0);
    range.tx1 += GEO_PREFETCH_PAD_TILES + (hx > 0.3 ? extra : 0);
    range.ty0 -= GEO_PREFETCH_PAD_TILES + (hy < -0.3 ? extra : 0);
    range.ty1 += GEO_PREFETCH_PAD_TILES + (hy > 0.3 ? extra : 0);
  }
  return expandChaseTileRange(range, forPrefetch);
}

// Coming down from an overview into chase the camera is still high, while the
// zoom is already the ride's. Its tiles are few and small, and the course hung
// in the empty sky as a patch (Piet's film, 30 December 2026). Until the eye is
// down here, the tiles are those of what it sees.
const CHASE_HIGH_EYE_M = 150;

function highChaseTiles() {
  if (!isChaseZoom() || camFlight) return null;
  const cam = viewCamera();
  const eyeM = cam.eyeZ / pixelsPerMeter();
  if (!(eyeM > CHASE_HIGH_EYE_M)) return null;
  const w = canvas.width;
  const h = canvas.height;
  const reach = Math.max(CHASE_TILE_REACH_M * pixelsPerMeter(), cam.eyeZ * 2.5);
  const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (let iy = 0; iy <= 5; iy++) {
    for (let ix = 0; ix <= 5; ix++) {
      const p = unproject(cam, w * ix / 5, h * iy / 5, reach);
      b.minX = Math.min(b.minX, p.x);
      b.maxX = Math.max(b.maxX, p.x);
      b.minY = Math.min(b.minY, p.y);
      b.maxY = Math.max(b.maxY, p.y);
    }
  }
  return chooseDrawZoom(worldBoundsToMercator(b), geoCanvasTransform.zoom);
}

// A straight-down view already covers the screen with the plain tile range.
// A tilt needs the range widened toward the horizon.
function wantsChaseTiles() {
  return isChaseZoom() || Math.abs(viewPitch) >= 0.004;
}

// How far past the rider a tilted view may ask for imagery, in ground meters.
// Zoom stays locked; only the tile rectangle grows.
const CHASE_TILE_REACH_M = 520;

function expandChaseTileRange(range, forPrefetch) {
  if (!range || !wantsChaseTiles() || !canvas.width || !geoCanvasTransform) return range;
  let cam = viewCamera();
  if (forPrefetch && isChaseZoom()) {
    const pose = currentChasePose();
    cam = viewCamera({ pitch: pose.pitch, bearing: heading, distance: pose.distance });
  }
  const ppm = pixelsPerMeter();
  const reach = CHASE_TILE_REACH_M * ppm;
  const k = Math.pow(2, range.z - geoCanvasTransform.zoom);
  const extras = [];
  const w = canvas.width;
  const h = canvas.height;
  for (let iy = 0; iy <= 5; iy++) {
    for (let ix = 0; ix <= 5; ix++) {
      const p = unproject(cam, (w * ix) / 5, (h * iy) / 5, reach);
      const merc = canvasToMercator(p.x, p.y);
      extras.push({
        tx: Math.floor(merc.x * k / 256),
        ty: Math.floor(merc.y * k / 256)
      });
    }
  }
  const widened = expandTileIndexRange(range, extras, { pad: 2, cap: 160 });
  widened.backdrop = chaseBackdropRanges(range.z, extras);
  return widened;
}

function chaseBackdropRanges(fineZ, extras) {
  const out = [];
  for (const drop of [2, 1]) {
    const z = fineZ - drop;
    if (z < 8) continue;
    const n = 1 << drop;
    const div = (v) => Math.floor(v / n);
    let tx0 = Infinity;
    let tx1 = -Infinity;
    let ty0 = Infinity;
    let ty1 = -Infinity;
    for (const e of extras) {
      if (!Number.isFinite(e.tx) || !Number.isFinite(e.ty)) continue;
      const tx = div(e.tx);
      const ty = div(e.ty);
      if (tx < tx0) tx0 = tx;
      if (tx > tx1) tx1 = tx;
      if (ty < ty0) ty0 = ty;
      if (ty > ty1) ty1 = ty;
    }
    if (!Number.isFinite(tx0)) continue;
    const coarse = expandTileIndexRange(
      { z, tx0, tx1, ty0, ty1 },
      [],
      { pad: 1, cap: drop === 1 ? 64 : 24 }
    );
    out.push(coarse);
  }
  return out;
}

function enqueueTileRange(range, basePriority, parentLevels = 1, parentPriority = null) {
  if (!range) return new Set();
  const n = 1 << range.z;
  const keep = new Set();
  for (let ty = range.ty0; ty <= range.ty1; ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = range.tx0; tx <= range.tx1; tx++) {
      const e = requestGeoTile(range.z, tx, ty, basePriority);
      if (e) keep.add(geoTileKey(e.z, e.x, e.y));
    }
  }
  // Low-res parents so the tilted view has coverage past the sharp tiles
  // while those children load. Parents stay geographically aligned.
  const pPri = parentPriority == null ? basePriority + 2 : parentPriority;
  for (let k = 1; k <= parentLevels && range.z - k >= 8; k++) {
    const pz = range.z - k;
    const pn = 1 << pz;
    const shift = k;
    for (let ty = range.ty0 >> shift; ty <= range.ty1 >> shift; ty++) {
      if (ty < 0 || ty >= pn) continue;
      for (let tx = range.tx0 >> shift; tx <= range.tx1 >> shift; tx++) {
        const e = requestGeoTile(pz, tx, ty, pPri);
        if (e) keep.add(geoTileKey(e.z, e.x, e.y));
      }
    }
  }
  // Wider, coarser imagery behind the sharp tiles so the tilted horizon
  // is water and beach instead of the empty background.
  if (range.backdrop) {
    for (let i = 0; i < range.backdrop.length; i++) {
      const b = range.backdrop[i];
      const pri = i === 0 ? -1 : 0;
      const extra = enqueueTileRange(b, pri, 1, -1);
      if (extra) extra.forEach(k => keep.add(k));
    }
  }
  return keep;
}

function prefetchGeoTiles() {
  if (!geoCanvasTransform) {
    updateGeoAttribution(false);
    return;
  }
  const keep = enqueueTileRange(currentGeoTilePlan(true), 1) || new Set();
  pruneGeoTileCache(keep);
}

function setGroundVisible(on) {
  if (!groundCanvas) return;
  groundCanvas.style.display = on ? 'block' : 'none';
}

function syncGroundSize() {
  if (!groundCanvas) return;
  if (groundCanvas.width !== canvas.width || groundCanvas.height !== canvas.height) {
    groundCanvas.width = canvas.width;
    groundCanvas.height = canvas.height;
    groundRenderer = null;
  }
}

function drawChaseHorizonFade() {
  const h = canvas.height;
  const pitch = viewPitch;
  if (!(pitch > 0.2) || !h) return;
  // Only the sky above the horizon. At the wide walking tilt the horizon is
  // still off the top of the screen, so the water is left alone.
  const horizon = h / 2 - lensPx() * Math.cos(pitch) / Math.sin(pitch);
  const roll = headTilt.deg * Math.PI / 180;
  // Rolled, the band is laid out level and turned about the screen centre,
  // padded so its ends still reach the corners.
  const pad = roll ? Math.hypot(canvas.width, h) / 2 : 0;
  if (horizon < 12 - pad) return;
  const band = Math.min(horizon + h * 0.08, h * 0.5);
  const top = -pad;
  if (band - top < 2) return;
  const g = ctx.createLinearGradient(0, top, 0, band);
  g.addColorStop(0, 'rgba(12,26,34,0.92)');
  const edge = Math.min(0.92, Math.max(0.2, (horizon - top) / (band - top)));
  g.addColorStop(edge, 'rgba(12,26,34,0.45)');
  g.addColorStop(1, 'rgba(12,26,34,0)');
  ctx.save();
  if (roll) {
    ctx.translate(canvas.width / 2, h / 2);
    ctx.rotate(-roll);
    ctx.translate(-canvas.width / 2, -h / 2);
  }
  ctx.fillStyle = g;
  ctx.fillRect(-pad, top, canvas.width + pad * 2, band - top);
  ctx.restore();
}

// Sky and haze for the chase ground. `dim` is the game's dark wash, which
// the ground shader lays under the haze so far water meets the sky.
function chaseAirFor(cam, dim) {
  const ppm = pixelsPerMeter();
  const eyeM = cam.eyeZ / ppm;
  // Cloud positions only need to be continuous near the rider.
  const wrap = v => ((v % 50000) + 50000) % 50000;
  return {
    ppm,
    dim,
    thin: hazeThin(eyeM),
    eyeM: [wrap(cam.eyeX / ppm), wrap(cam.eyeY / ppm), eyeM],
    time: waterTime()
  };
}

/**
 * `dim` (the wash strength) turns on the sky and haze; pass null for the
 * old dark backdrop. Returns the air it drew with, or null.
 */
// A soft shade along the top of the screen, so the labels up there still
// read against the bright sky. Screen-fixed, like the labels.
function drawSkyScrim() {
  const h = canvas.height;
  const band = h * 0.24;
  const g = ctx.createLinearGradient(0, 0, 0, band);
  g.addColorStop(0, 'rgba(6,14,20,0.5)');
  g.addColorStop(0.55, 'rgba(6,14,20,0.2)');
  g.addColorStop(1, 'rgba(6,14,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, band);
}

let liftCache = null;

function drawChaseGround(dim) {
  syncGroundSize();
  const cam = viewCamera();
  const clear = seaShown() ? [12 / 255, 26 / 255, 34 / 255] : [0.133, 0.133, 0.133];
  let quads = [];
  chaseTileBlits = [];
  // With the whole lens under water nothing of the ground shows.
  if (geoCanvasTransform && !(dive.eye && dive.eye.depth >= LENS_M)) {
    const vis = currentGeoTilePlan(false);
    const pre = currentGeoTilePlan(true);
    const keep = enqueueTileRange(pre, 1, 3, 0) || new Set();
    const visKeep = enqueueTileRange(vis, 0, 3, 0);
    if (visKeep) visKeep.forEach(k => keep.add(k));
    const blits = [];
    if (vis) {
      const pushRange = (r, behind) => {
        const n = 1 << r.z;
        for (let ty = r.ty0; ty <= r.ty1; ty++) {
          if (ty < 0 || ty >= n) continue;
          for (let tx = r.tx0; tx <= r.tx1; tx++) {
            for (const b of tileBlits(r.z, tx, ty)) {
              if (behind) {
                const camNow = viewCamera();
                const d = b.dest;
                const near = [
                  [d.x, d.y], [d.x + d.w, d.y],
                  [d.x + d.w, d.y + d.h], [d.x, d.y + d.h]
                ].some(([x, y]) => viewDepth(camNow, x, y) <= 8);
                // Coarse tiles that reach the board are covered by the sharp
                // set. Skipping them avoids splitting them into the near plane.
                if (near) continue;
                b.behind = true;
              }
              blits.push(b);
            }
          }
        }
      };
      if (vis.backdrop) {
        for (const b of vis.backdrop) pushRange(b, true);
      }
      pushRange(vis, false);
    }
    pruneGeoTileCache(keep);
    updateGeoAttribution(blits.length > 0);
    quads = groundQuads(cam, blits);
    chaseTileBlits = blits;
    perfMark('tiles');
    // The short bank lifts the satellite where there is no reality mesh.
    // On the Helsinki shore the mesh is the land, so the photo stays flat
    // and shows through only as water.
    // Nor where the town stands in the ground's own picture (chaseLand.js).
    if (landFieldReady() && !elevationActive() && !realityMeshActive() && !townActive() && !landDrawn()) {
      const ppm = pixelsPerMeter();
      // Lifted tiles are cached; a new land field or course starts afresh.
      const field = landField();
      const scape = SKIP_WATER ? null : venueScape(currentTrack.geo.origin);
      if (!liftCache || liftCache.field !== field || liftCache.scape !== scape || liftCache.geo !== geoCanvasTransform || liftCache.ppm !== ppm) {
        liftCache = Object.assign(createLiftCache(), {
          field, scape, coast: coastField(scape, currentTrack.geo), geo: geoCanvasTransform, ppm
        });
      }
      quads = liftGroundQuads(cam, quads, ppm, (x, y) => {
        const m = pixelToTrackMeters(x, y);
        // The loaded coast is rough; the water maps know the sea better.
        const h = landHeightAt(m.x, m.y);
        return h > 0 && liftCache.coast && liftCache.coast.isLand(m.x, m.y) === false ? 0 : h;
      }, liftCache);
      perfMark('lift');
    }
    // From high up a tile still on its way left a hole down to the pale sky.
    // Lower down the far hills' mesh lies under the tiles.
    if (!camFlight && cam.eyeZ > SHORE_FADE_FROM_M * pixelsPerMeter()) {
      quads = groundQuads(cam, [openTile(cam, pixelsPerMeter())]).concat(quads);
    }
  } else if (!geoCanvasTransform) {
    updateGeoAttribution(false);
    if (seaShown()) quads = groundQuads(cam, [openTile(cam, pixelsPerMeter())]);
  }
  if (!groundCanvas) return null;
  if (groundRenderer == null) {
    try {
      groundRenderer = createGroundRenderer(groundCanvas) || false;
      if (!groundRenderer) console.warn('Chase ground: no WebGL context');
    }
    catch (err) {
      console.warn('Chase ground unavailable', err);
      groundRenderer = false;
    }
  }
  if (!groundRenderer) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = seaShown() ? '#0c1a22' : '#222';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    return null;
  }
  const air = dim != null ? chaseAirFor(cam, dim) : null;
  const wave = seaShown() ? waveInput() : null;
  groundRenderer.draw(cam, quads, clear, air, wave, air ? venueWater() : null, sprayRings(), foilWakes(),
    air && sea.swell ? sea : null, air && dive.eye ? { ...dive.eye, buoys: buoysRoundEye(), dryBox: lensBox(true), wetBox: lensBox(false) } : null,
    air ? trailsBelow() : null);
  const probe = groundRenderer.waveProbe ? groundRenderer.waveProbe() : null;
  if (wave && isChaseZoom()) setReflectionRipple(wave.centerX, wave.centerY, wave.ppm, waterTime(), wave.heading);
  else setReflectionRipple();
  setReflectionWaves(probe);
  if (perf && probe) perf.refl = (perf.refl || 0) + 1;
  return air;
}

// Real water and far hills (chaseWater.js, chaseHills.js), full in the ride.
// From high up the photo comes back, on the same fade as the city, so the
// hand-over to and from the globe still shows the same picture.
let lastScape = null;
const landDrawn = () => !!lastScape?.town && !!surfSpotNear(lastScape.lat, lastScape.lng);
function rideSceneAmount() {
  const cam = viewCamera();
  const eyeM = cam.eyeZ / pixelsPerMeter();
  return 1 - smoothUnit((eyeM - SHORE_FADE_FROM_M) / (SHORE_FADE_TO_M - SHORE_FADE_FROM_M));
}

/** Is there water to ride on? A course without a place on the map lies on open sea (openWater.js). */
function seaShown() {
  return !!geoCanvasTransform || !SKIP_WATER;
}

const OPEN_MID = { x: 0, y: 0 };

function venueWater() {
  if (SKIP_WATER) return null;
  if (!geoCanvasTransform) {
    lastScape = null;
    const amount = rideSceneAmount();
    return amount > 0 ? openWater(OPEN_MID, pixelsPerMeter(), amount) : null;
  }
  const scape = venueScape(currentTrack.geo.origin);
  if (!scape) return null;
  if (scape !== lastScape) {
    lastScape = scape;
    updateGeoAttribution(true);
  }
  const amount = rideSceneAmount();
  if (!(amount > 0)) return null;
  const px = 256 * Math.pow(2, geoCanvasTransform.zoom);
  return {
    scape,
    amount,
    land: !!surfSpotNear(scape.lat, scape.lng),
    toWorld: (x, y) => mercatorToCanvas(x * px, y * px),
    toWorldLatLng: (lat, lng) => {
      const w = latLngToWorldPx(lat, lng, geoCanvasTransform.zoom);
      return mercatorToCanvas(w.x, w.y);
    }
  };
}

// --- The swell from the open sea (swell.js) ---
// ?swell=0 leaves it out, ?swell=1.5 makes it 1.5 m, &swellfrom=180 turns it.
// At a surf spot it is the height of the breaking waves, up to 30 m, and the
// sea outside grows with them.
// The Swell slider (S) sets the same thing, and the player's choice is kept for
// each place.
// Out on a course a swell over 12 m gets no longer, only higher: a longer one
// would not fit in the water that is lifted (SWELL_REACH_M).
const SWELL_LONGEST_M = 12;
const SWELL_WISH = (() => {
  const q = new URLSearchParams(location.search);
  const h = q.get('swell');
  const from = q.get('swellfrom');
  return {
    ...(h != null && Number.isFinite(Number(h)) ? { heightM: Math.max(0, Math.min(SURF_LIMITS[1], Number(h))) } : {}),
    ...(from != null && Number.isFinite(Number(from)) ? { fromDeg: Number(from) } : {})
  };
})();
const SWELL_KEY = 'efoil_swell';
const swellPicks = (() => {
  try {
    const kept = JSON.parse(localStorage.getItem(SWELL_KEY) || '{}');
    return kept && typeof kept === 'object' && !Array.isArray(kept) ? kept : {};
  } catch {
    return {};
  }
})();
// Places where the slider has been moved since the page opened. There it wins
// over the address.
const swellTouched = new Set();

/** The name a place's swell is kept under. Courses that share their water share it. */
function swellPlace(at) {
  return surfSpotNear(at.lat, at.lng)?.name || `${at.lat.toFixed(2)},${at.lng.toFixed(2)}`;
}

/** The height asked for at a place, metres, or undefined for its usual one. */
function askedSwell(place) {
  if (SWELL_WISH.heightM != null && !swellTouched.has(place)) return SWELL_WISH.heightM;
  const m = Number(swellPicks[place]);
  return m > 0 ? Math.max(SWELL_RANGE_M[0], Math.min(SWELL_RANGE_M[1], m)) : undefined;
}

function pickSwell(place, m) {
  swellTouched.add(place);
  if (m == null) delete swellPicks[place];
  else swellPicks[place] = m;
  try { localStorage.setItem(SWELL_KEY, JSON.stringify(swellPicks)); } catch {}
}

// `up` is how much of the height is really lifted: all of it in the ride,
// none from high above. `liftPx` raises the camera with the water.
// `amount` fades it in once its maps are ready, and out from high above.
const sea = { surf: null, swell: null, scape: null, geo: null, ppm: 0, time: 0, amount: 0, up: 0, liftPx: 0, pushedM: 0 };
const SEA_FADE_IN_S = 2.5;
const SEA_SETTLE_S = 0.6;
// The camera follows the board over the waves a little late.
const SEA_LIFT_TAU = 0.45;
const SEA_LIFT_LATE_M = 1.6;
// The eye stays this far above the water under it.
const SEA_EYE_CLEAR_M = 0.8;

function stepSea(dt) {
  sea.time = waterTime();
  // No swell where there is no coast to work it out from.
  let venue = geoCanvasTransform ? venueWater() : null;
  const asked = venue ? askedSwell(swellPlace(venue.scape)) : 0;
  if (asked === 0) venue = null;
  const scape = venue ? venue.scape : null;
  const spot = scape ? surfSpotNear(scape.lat, scape.lng) : null;
  const wish = { ...(SWELL_WISH.fromDeg != null ? { fromDeg: SWELL_WISH.fromDeg } : {}) };
  if (spot) Object.assign(wish, { ...surfSea(spot, surfWishM(spot)), ...wish });
  else if (asked) Object.assign(wish, { heightM: asked, periodS: swellPeriod(Math.min(asked, SWELL_LONGEST_M)) });
  const built = scape ? scapeSwell(scape, wish) : null;
  const ppm = pixelsPerMeter();
  if (!built) {
    Object.assign(sea, { surf: null, swell: null, amount: 0, up: 0, liftPx: 0, pushedM: 0 });
    return;
  }
  const here = sea.swell && sea.scape === scape && sea.geo === geoCanvasTransform && sea.ppm === ppm;
  // Another height was picked: the water settles, then the new swell rises.
  const settling = here && sea.swell.built !== built && sea.amount > 0;
  const picked = here && sea.swell.built !== built && !settling;
  if (!here || picked) {
    Object.assign(sea, { swell: placeSwell(built, venue.toWorld, ppm), scape, geo: geoCanvasTransform, ppm, amount: 0 });
    sea.surf = spot ? { place: placeSurf(spot, venue.toWorldLatLng(spot.lat, spot.lng), ppm, surfWishM(spot)), waves: [], time: 0, tint: scape.tint } : null;
    // Higher waves break further out, so the rider goes back behind them.
    if (picked && spot) {
      waveRide.reset();
      resetRideForNewTrack();
      placePlayerAtStart();
    }
  }
  if (sea.surf) {
    sea.surf.time = sea.time;
    sea.surf.waves = surfWaves(sea.surf.place, sea.time);
    sea.surf.past = surfPast(sea.surf.place, sea.time, leftS(sea.surf.place.slow));
  }
  sea.amount = settling ? Math.max(0, sea.amount - dt / SEA_SETTLE_S) : Math.min(venue.amount, sea.amount + dt / SEA_FADE_IN_S);
  const cam = viewCamera();
  const stillEye = cam.eyeZ - (sea.up > 0 ? sea.liftPx : 0) - dive.off[2] * ppm;
  sea.up = sea.amount * (1 - smooth01(SWELL_EYE_M[0], SWELL_EYE_M[1], stillEye / ppm));
  const r = shot.eye || (ghostReplay && ghostReplaySample ? ghostReplaySample : pos);
  stepWingSea(dt);
  const want = (seaHeight(r.x, r.y) + wingOffWater(r.x, r.y)) * ppm;
  // Under the lip the eye stays under it, however high up the wall the board
  // is, and when the board goes in under it the eye comes along.
  const roof = sea.surf ? surfCeiling(sea.surf.place, sea.surf.waves, cam.eyeX, cam.eyeY) : null;
  const under = roof == null ? Infinity : (roof - SEA_ROOF_CLEAR_M) * ppm - stillEye;
  const inside = waveRide.state.mode === 'face' && surfRide.cover > 0.3;
  const aim = inside ? Math.min(want, under) : want;
  let eased = shot.cut ? aim : sea.liftPx + (aim - sea.liftPx) * (1 - Math.exp(-dt / (aim < want ? 0.2 : SEA_LIFT_TAU)));
  shot.cut = false;
  // Never so late that the board leaves the picture on a high wave.
  eased = Math.max(aim - SEA_LIFT_LATE_M * ppm, Math.min(want + SEA_LIFT_LATE_M * ppm, eased));
  if (roof != null && cam.eyeZ / ppm < roof) eased = Math.min(eased, under);
  const least = (seaHeight(cam.eyeX, cam.eyeY)
    + Math.min(SEA_EYE_CLEAR_M, stillEye / ppm)) * ppm - stillEye;
  // Where it may go under, the water does not push it up (stepDive).
  sea.liftPx = eased + Math.max(0, least - eased) * dive.clamp;
  sea.pushedM = sea.surf ? Math.max(0, least - Math.max(eased, want)) / ppm * dive.clamp : 0;
}

// The camera turns its eye up or down to keep the board in the picture when
// the wave or a fall takes it out of where the pose looks: this far above and
// below the middle of the view it may go. It looks over the horizon only from
// under the water, up at the board.
const GAZE_DEG = [-10, 11];
const GAZE_UNDER_DEG = [-6, 6];
const GAZE_TAU = 0.14;
const GAZE_MOST_PITCH = 87 * Math.PI / 180;
const GAZE_UNDER_PITCH = 140 * Math.PI / 180;
const SEA_ROOF_CLEAR_M = 0.55;
let gazeRad = 0;

/** `overM`: how far the eye is above the water the board is on. */
function stepGaze(dt, cam, overM, r) {
  let want = 0;
  if (isChaseZoom() && (sea.surf || waveRide.busy() || dive.free || dive.wet)) {
    const flat = Math.max(0.5, Math.hypot(cam.eyeX - r.x, cam.eyeY - r.y) / pixelsPerMeter());
    const [lo, hi] = GAZE_DEG.map((v, i) => v + (GAZE_UNDER_DEG[i] - v) * dive.k);
    const below = (Math.atan2(overM, flat) - (Math.PI / 2 - viewPitch)) * 180 / Math.PI;
    want = (below - Math.max(lo, Math.min(hi, below))) * Math.PI / 180;
  }
  gazeRad += (want - gazeRad) * (1 - Math.exp(-dt / GAZE_TAU));
  if (Math.abs(gazeRad) < 1e-4) gazeRad = 0;
}

// --- The eye under water (underwater.js) ---
// On a breaking wave the camera goes where it goes, into the water too, and
// anywhere the player can take it down past the surface. Nothing holds it at
// the surface then: it goes where the stick or the finger puts it, half in too.
// Left alone on a wave it does not rest in the surface: it keeps to one side by
// DIVE_CLEAR_M, and changes sides once the place it wants to be is DIVE_PAST_M
// beyond, so it cannot flicker there.
const DIVE_CLEAR_M = 0.35;
const DIVE_PAST_M = 0.25;
const DIVE_TAU = 0.1;
const DIVE_DEEPEST_M = 5;
const DIVE_REEF_M = 3;      // where there is a bottom
const DIVE_WAVE_S = [-1, 5];
const DIVE_ASK_S = 0.12;
const DIVE_STAY_S = 0.9;
const DIVE_FAR_M = 1;
// `off` is how far the eye is from where the pose has it, metres. `eye` is
// what the picture needs to know, or null with the eye well clear of the water.
const dive = { sideS: 9, askS: 0, wet: false, free: false, k: 0, keep: 1, clamp: 1, sink: 0, push: [0, 0, 0], off: [0, 0, 0], eye: null };
const BUBBLE_SHARE = fingerPointer.matches ? 0.55 : 1;
const bubbles = createBubbles(BUBBLE_SHARE);
const ghostBubbles = createBubbles(BUBBLE_SHARE * 0.6);
/** The trail of the board the camera is on, which gets the splash of the eye going in. */
const eyeBubbles = () => (cast ? cast.on.bubbles : bubbles);
let diveWarm = 0;
let diveScape = null;

/** A point in metres against the water round it: `depth` under it, the way out `n`. */
function eyeWater(x, y, z) {
  const ppm = pixelsPerMeter();
  const level = swellOnlyAt(x * ppm, y * ppm);
  const plane = level - z;
  const w = sea.surf && sea.up > 0 ? surfDepth(sea.surf.place, sea.surf.waves, x * ppm, y * ppm, z - level) : null;
  return w ? { ...w, plane } : { depth: plane, n: [0, 0, 1], up: Math.max(0, plane), plane };
}

function stepDive(dt) {
  const ppm = pixelsPerMeter();
  const venue = isChaseZoom() && !atlas.open && !camFlight ? venueWater() : null;
  const r = ghostReplay && ghostReplaySample ? ghostReplaySample : pos;
  if (!venue || venue.amount < 1 || courseTour) {
    Object.assign(dive, { sideS: 9, askS: 0, wet: false, free: false, k: 0, keep: 1, clamp: 1, sink: 0, push: [0, 0, 0], off: [0, 0, 0], eye: null, depth: null });
    stepGaze(dt, viewCamera(), 0, r);
    return;
  }
  // Building the shaders takes a moment, so not on the first dive.
  if (diveScape !== venue.scape) { diveScape = venue.scape; diveWarm = 0; }
  if (diveWarm < 40 && ++diveWarm % 20 === 0) {
    if (diveWarm === 20) groundRenderer?.warmUnder?.(!!sea.surf);
    else {
      warmUnder();
      warmBuoysUnder();
      warmWetLens();
    }
  }
  const cam = viewCamera();
  const x = cam.eyeX / ppm - dive.off[0];
  const y = cam.eyeY / ppm - dive.off[1];
  const still = cam.eyeZ / ppm - dive.off[2];
  const riding = waveRide.state.mode !== 'off' && !ghostReplaySample && !lapActive;
  const fr = riding && sea.surf && sea.up > 0 ? surfFrame(sea.surf.place, sea.surf.waves, x * ppm, y * ppm) : null;
  dive.sink += ((shotNow() === 'chase' && padChase?.sinkM || 0) - dive.sink) * (1 - Math.exp(-dt / 0.04));
  if (dive.sink < 0.002) dive.sink = 0;
  const steered = dive.sink > 0.02;
  dive.keep += ((steered ? 0 : 1) - dive.keep) * (1 - Math.exp(-dt / (steered ? 0.05 : 0.4)));
  dive.free = steered || !!(fr && fr.T > DIVE_WAVE_S[0] && fr.T < DIVE_WAVE_S[1]);
  dive.clamp += ((dive.free ? 0 : 1) - dive.clamp) * (1 - Math.exp(-dt / 0.15));
  const z = still - dive.sink;
  const at = eyeWater(x, y, z);
  // A place it only brushes is not worth a splash, and once in it stays a while.
  const past = steered ? 0.03 : DIVE_PAST_M;
  const change = dive.wet ? at.depth < -past : dive.free && at.depth > past;
  dive.sideS += dt;
  dive.askS = change ? dive.askS + dt : 0;
  if (change && (steered || dive.askS > DIVE_ASK_S && dive.sideS > DIVE_STAY_S || Math.abs(at.depth) > DIVE_FAR_M)) {
    dive.wet = !dive.wet;
    dive.sideS = dive.askS = 0;
  }
  // With time standing still its splash would hang before the eye.
  if (dive.wet && !dive.sideS && dive.dryS > 1 && !timeStandsStill()) {
    eyeBubbles().dive(waterTime(), x, y, z);
  }
  dive.dryS = dive.wet ? 0 : (dive.dryS || 0) + dt;
  let out = 0;
  if (dive.wet) out = Math.max(-1, Math.min(0, at.depth - DIVE_CLEAR_M));
  else if (dive.free) out = Math.min(1, Math.max(0, at.depth + DIVE_CLEAR_M));
  out *= dive.keep;
  const a = 1 - Math.exp(-dt / DIVE_TAU);
  dive.push = dive.push.map((v, i) => {
    const next = v + (at.n[i] * out - v) * a;
    return Math.abs(next) < 1e-4 ? 0 : next;
  });
  dive.off = [dive.push[0], dive.push[1], dive.push[2] - dive.sink];
  // Steered through, the look turns with the depth, not all at once.
  const under = steered ? smooth01(-0.3, 0.7, at.depth) : dive.wet ? 1 : 0;
  dive.k += (under - dive.k) * a;
  if (dive.k < 1e-3) dive.k = 0;
  const now = eyeWater(x + dive.off[0], y + dive.off[1], still + dive.off[2]);
  dive.depth = now.depth;
  dive.eye = now.depth > -LENS_M && (dive.wet || dive.free || dive.k > 0) ? now : null;
  stepLensLine(x + dive.off[0], y + dive.off[1]);
  stepGaze(dt, cam, still + dive.off[2] - seaHeight(r.x, r.y) - wingOffWater(r.x, r.y), r);
}

// The waterline on the lens is never quite straight (createLensLine).
const lensLine = createLensLine();
const lensLineAt = { t: 0, x: 0, y: 0, ms: 0 };
function stepLensLine(x, y) {
  const l = lensLineAt;
  const t = waterTime();
  const dt = Math.max(0, Math.min(0.1, t - l.t));
  const moved = Math.hypot(x - l.x, y - l.y);
  // A cut to another place is no way travelled.
  if (dt > 0) l.ms += ((moved < 5 ? moved / dt : 0) - l.ms) * (1 - Math.exp(-dt / 0.2));
  Object.assign(l, { t, x, y });
  if (!dive.eye) return;
  const swellM = sea.swell && sea.up > 0 ? Math.min(1, Math.abs(seaHeight(x * pixelsPerMeter(), y * pixelsPerMeter()))) : 0;
  lensLine.step(dt, { ms: l.ms, rough: 1 + 0.35 * Math.min(1, l.ms / 12) + 0.3 * swellM, depth: dive.eye.depth });
  dive.eye.line = lensLine.waves;
}

// With the waterline across the lens, each side of it gets its own picture:
// 'dry' or 'wet' while that side is drawn.
let lensSide = null;
const lensSplit = () => !!dive.eye && Math.abs(dive.eye.depth) < LENS_M;

/** True with the eye itself under the water, or while the wet side of the lens is drawn. */
const underWater = () => lensSide ? lensSide === 'wet' : !!dive.eye && dive.eye.depth > 0;

/** Draw once for a lens all in or all out of the water, and once a side while it is half in. */
function eachLensSide(draw) {
  if (!lensSplit()) return draw();
  for (const side of ['dry', 'wet']) {
    const line = lensOutline(side === 'dry');
    if (!line.length) continue;
    ctx.save();
    ctx.beginPath();
    line.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.clip();
    lensSide = side;
    try { draw(); }
    finally {
      lensSide = null;
      ctx.restore();
    }
  }
}

// --- Water on the lens (wetLens.js) ---
const wetLens = createWetLens(fingerPointer.matches ? 0.75 : 1);
let wetLensGpu = null;
let wetLensT = 0;
let wetLensView = '';

function stepWetLens() {
  const t = waterTime();
  const dt = Math.min(0.1, t - wetLensT);
  wetLensT = t;
  const cam = viewCamera();
  const ppm = pixelsPerMeter();
  // Another view or another rider is a cut, never a way through the surface.
  const view = `${shotNow()} ${cast ? cast.mates.indexOf(cast.on) : ''} ${currentTrackKey}`;
  const same = view === wetLensView;
  wetLensView = view;
  const ms = ghostReplay && ghostReplaySample ? (ghostReplaySample.speedKmh || 0) / 3.6 : rideKmh() / 3.6;
  const line = same && !photo && dive.depth != null ? dive.eye ? lensLineNow() : 'out' : null;
  return wetLens.step(dt, {
    at: [cam.eyeX / ppm, cam.eyeY / ppm, cam.eyeZ / ppm],
    line: line === 'out' ? Infinity : line && -line.off / canvas.height,
    down: line?.off != null ? [-line.mx, -line.my] : wetLens.down,
    ms, aspect: canvas.width / canvas.height, calm: lapActive
  });
}

/** Over the picture, under what is written on it. */
function drawWetLens() {
  if (!stepWetLens() || !warmWetLens()) return;
  const split = lensSplit();
  const slack = split ? lensSlack() / canvas.height : null;
  let taken = false;
  // Water runs off the part that is out, and foam goes by the part that is in.
  eachLensSide(() => {
    const dry = !underWater();
    if (dry ? !wetLens.wet : !wetLens.airy) return;
    // Both sides look at the same picture, so it is taken once.
    wetLensGpu.draw(ctx, wetLens, dry, taken ? null : paintPicture, slack);
    taken = true;
  });
}

function warmWetLens() {
  if (wetLensGpu && !wetLensGpu.alive) wetLensGpu = null;
  if (wetLensGpu == null) {
    try {
      wetLensGpu = createWetLensGpu() || false;
      if (wetLensGpu) wetLensGpu.warm(canvas.width, canvas.height);
    }
    catch (err) {
      console.warn('No water on the lens', err);
      wetLensGpu = false;
    }
  }
  return wetLensGpu;
}

/** What drawChaseBoards needs for a board seen from under water, with its trail of `air` (createBubbles) or null. */
function boardUnder(air, x, y) {
  const tint = lastScape?.tint;
  const ppm = pixelsPerMeter();
  const at = [x / ppm, y / ppm, seaHeight(x, y)];
  const now = waterTime();
  const cam = viewCamera();
  // Looking steeply up or down, some of what is behind it is in the picture.
  const eye = cam.sp > 0.87 ? { x: cam.eyeX / ppm, y: cam.eyeY / ppm, fx: cam.fx, fy: cam.fy } : null;
  return {
    trail: !!air && trailInView(air),
    fog: [waterFog(tint, -1), waterFog(tint, 1)],
    bubbles: air ? out => air.fill(out, now, at, eye) : null,
    veils: air ? out => air.veils(out, now, at) : null
  };
}

/** True when some of a trail is near enough ahead of the eye to be seen in the water. */
function trailInView(air) {
  const cam = viewCamera();
  const ppm = pixelsPerMeter();
  return air.seenFrom(cam.eyeX / ppm, cam.eyeY / ppm, cam.fx, cam.fy, CAST_SEEN_WET_M);
}

// The propellers: the rider's, and the one on the pink ghost or the replayed lap.
const ownProp = createPropeller();
const ghostProp = createPropeller();
function stepOwnProp(dt) {
  ownProp.step(dt, {
    throttle: ridePowerPct() / 100, kmh: speed * speedConversion, topKmh: activeRider.maxSpeed * speedConversion,
    // Out of the water nothing holds it back.
    wet: propBreachS > 0 || waveRide.busy() ? 0.12 : 1
  });
}

// The model's parts from the wing under the mast, in metres.
const PROP_AT_M = { ahead: PROP.z / 2, up: PROP.y / 2 };

// How far down the wing the air of a breach reaches, and how high the wing's middle is.
const BREACH_DOWN_M = 0.3;
const WING_ROOT_UP_M = 0.01;

/** Lay the air a board's wing tips, mast and propeller drag down, into its own trail. */
function stepBubbles(air, r) {
  const ppm = pixelsPerMeter();
  const x = r.x / ppm;
  const y = r.y / ppm;
  const level = seaHeight(r.x, r.y);
  const s = r.stance;
  const own = r.own && craftPose.on;
  let wing;
  let side;
  let up;
  let ahead;
  let n = [0, 0, 1];
  let base = [0, 0, 0];
  if (own) {
    const c = ownCraft(s, r.x, r.y);
    wing = c.wingAt;
    side = c.axes.r;
    up = c.axes.u;
    ahead = c.axes.f;
    if (c.water) { n = c.water.n; base = c.water.at; }
  } else {
    const c = Math.cos(s.rollRad);
    const q = Math.sin(s.rollRad);
    const right = [-Math.sin(r.heading), Math.cos(r.heading)];
    wing = [0, 0, s.wingZM];
    side = [right[0] * c, right[1] * c, -q];
    const bow = Math.cos(r.pitchRad || 0);
    const rise = Math.sin(r.pitchRad || 0);
    const f = [Math.cos(r.heading), Math.sin(r.heading), 0];
    const u = [right[0] * q, right[1] * q, c];
    up = u.map((v, i) => v * bow - f[i] * rise);
    ahead = f.map((v, i) => v * bow + u[i] * rise);
  }
  const under = v => (base[0] - v[0]) * n[0] + (base[1] - v[1]) * n[1] + (base[2] - v[2]) * n[2];
  const quiet = r.own && waveRide.busy() ? 0 : 1;
  const point = (v, pull) => {
    const d = under(v);
    return [x + v[0], y + v[1], level + v[2], quiet * pull(d), Math.max(0, d)];
  };
  const part = (at, out = 0) => wing.map((v, i) => v + side[i] * out + up[i] * at.up + ahead[i] * at.ahead);
  const wide = r.own ? ownRide.tip : wingTip(r.setup.front);
  const tip = sign => part({ ahead: wide.aheadM, up: -wide.droopM }, sign * wide.halfM);
  const spin = r.prop && r.prop.open > 0.5 ? {
    at: point(part(PROP_AT_M), d => propAir(r.prop.revs) * Math.max(0, Math.min(1, d / 0.1))),
    angle: r.prop.angle, side, up, back: ahead.map(v => -v), radiusM: PROP.radius / 2,
    blades: (r.own ? boardState.setup : r.setup).prop !== 'fixed' ? 2 : FIXED_BLADES
  } : null;
  const rise = Math.max(0.2, up[0] * n[0] + up[1] * n[1] + up[2] * n[2]);
  const far = Math.max(0, Math.min(MAST_REAL_M, under(wing) / rise));
  const cut = wing.map((v, i) => v + up[i] * far);
  const tips = d => tipAir(r.ms, d) * Math.min(1, s.deckM / 0.2);
  air.step(r.atS ?? waterTime(),
    [point(tip(-1), tips), point(tip(1), tips), point(cut, () => mastAir(r.ms, s.rollRad * 180 / Math.PI))],
    r.flowMs, spin, quiet ? breachAir() : null);

  // A wing that cuts the surface drags air down its back: from the cut, along
  // the wing that is still under.
  function breachAir() {
    const dot = v => v[0] * n[0] + v[1] * n[1] + v[2] * n[2];
    const high = dot(side) > 0 ? 1 : -1;
    const rise = { out: Math.abs(dot(side)), up: dot(up), ahead: dot(ahead) };
    if (!(s.tipBreachM > 0)) return null;
    const c = wingCut(wide.id, rise, under(wing));
    if (!c) return null;
    const on = (outM, upM) => part({ ahead: c.trailM, up: upM }, high * outM);
    const from = on(c.outM, c.upM);
    const to = on(c.outM - Math.min(BREACH_DOWN_M, c.downM), WING_ROOT_UP_M);
    return { at: point(from, () => breachForce(r.ms, c.tipM)), down: to.map((v, i) => v - from[i]) };
  }
}

/** The water at a point, metres above still. */
function seaHeight(x, y) {
  const surf = sea.surf ? surfAt(sea.surf.place, sea.surf.waves, x, y, surfHit) : null;
  return (sea.swell && sea.up > 0 ? sea.swell.heightAt(x, y, sea.time) * sea.up : 0) + (surf ? surf.h : 0);
}
const surfHit = {};

// The wing flies under the surface, so the board follows the wave and not
// the lumps on it (Antti, 23 December 2026). This is the level it flies by,
// metres, and how that level tilts ahead and to the right.
const wingSea = { on: false, level: 0, rate: 0, ahead: 0, side: 0 };
// The wing feels about this much water round it, and answers this fast.
const WING_FEELS_M = 0.9;
const WING_ANSWER_S = 0.14;
const WING_TILT_S = 0.22;
const WING_FREE_M = 0.3;

function wingLevelAt(x, y) {
  const w = surfAt(sea.surf.place, sea.surf.waves, x, y, surfHit, true);
  return (sea.swell && sea.up > 0 ? sea.swell.heightAt(x, y, sea.time) * sea.up : 0) + (w ? w.h : 0);
}

function stepWingSea(dt) {
  if (!sea.surf || !(sea.up > 0)) { wingSea.on = false; return; }
  const ride = waveRide.state;
  if (ride.mode !== 'off') {
    // The board has its own place on the wave, or over it (waveRide.js).
    Object.assign(wingSea, { on: true, level: ride.z, rate: ride.mode === 'air' ? ride.v[2] : 0, ahead: 0, side: 0 });
    return;
  }
  const e = WING_FEELS_M * sea.ppm;
  const c = Math.cos(heading) * e;
  const n = Math.sin(heading) * e;
  const fore = wingLevelAt(pos.x + c, pos.y + n);
  const aft = wingLevelAt(pos.x - c, pos.y - n);
  const right = wingLevelAt(pos.x - n, pos.y + c);
  const left = wingLevelAt(pos.x + n, pos.y - c);
  const want = wingLevelAt(pos.x, pos.y) / 3 + (fore + aft + right + left) / 6;
  const ahead = (fore - aft) / (2 * WING_FEELS_M);
  const side = (right - left) / (2 * WING_FEELS_M);
  if (!wingSea.on || Math.abs(want - wingSea.level) > 2.5) {
    Object.assign(wingSea, { on: true, level: want, rate: 0, ahead, side });
    return;
  }
  if (!(dt > 0)) return;
  // Follows a steady climb without trailing it, and rounds off every jolt.
  const keep = Math.exp(-dt / WING_ANSWER_S);
  const guess = wingSea.level + wingSea.rate * dt;
  const off = want - guess;
  wingSea.level = guess + off * (1 - keep * keep);
  wingSea.rate += off * (1 - keep) ** 2 / dt;
  const tilt = 1 - Math.exp(-dt / WING_TILT_S);
  wingSea.ahead += (ahead - wingSea.ahead) * tilt;
  wingSea.side += (side - wingSea.side) * tilt;
}

/** How far the rider's board flies above or below the water right under it, metres. */
function wingOffWater(x, y) {
  if (ghostReplaySample) return 0;
  if (waveRide.state.mode !== 'off') return waveRide.state.z - seaHeight(x, y);
  if (!wingSea.on) return waveRide.state.gap;
  // Over the biggest lumps it gives way a little, or the wing would come out.
  const raw = wingSea.level - seaHeight(x, y);
  const over = Math.max(0, Math.abs(raw) - WING_FREE_M);
  const off = Math.sign(raw) * (Math.abs(raw) - over + 0.15 * Math.tanh(over / 0.15));
  return off * Math.min(1, shownBoardLiftM / BOARD_LIFT_M) + waveRide.state.gap;
}

// --- On the wall, in the air and in a crash (waveRide.js) ---
const waveRide = createWaveRide();
const jumpPump = createPump();
// How the rider's board is drawn: its axes, and the way its mast hangs.
const craftPose = { on: false, ax: null, hang: [0, 0, 1], n: [0, 0, 1], ease: 0 };
// A board on the water no more than this far from flat throws the usual wake.
const WAKE_STEEP_NZ = 0.55;
// How hard the last landing was, for the water it throws.
const airSplash = { t: Infinity, strength: 0 };
const JUMP_KMH = 18;
const JUMP_MS = [3.4, 4.6];

function waveRideSea() {
  const s = { ppm: pixelsPerMeter(), heightAt: seaLevelAt, swellAt: swellOnlyAt };
  if (sea.surf && sea.up > 0) {
    // Where the waves are now, not a frame ago: this wall moves fast.
    sea.time = waterTime();
    sea.surf.time = sea.time;
    sea.surf.waves = surfWaves(sea.surf.place, sea.time);
    s.place = sea.surf.place;
    s.waves = sea.surf.waves;
  }
  return s;
}

const swellOnlyAt = (x, y) => (sea.swell && sea.up > 0 ? sea.swell.heightAt(x, y, sea.time) * sea.up : 0);
const seaLevelAt = (x, y) => (sea.surf ? wingLevelAt(x, y) : swellOnlyAt(x, y));

/** The axes the rider's board should lie in, and the water's normal there. */
function craftTarget() {
  const s = waveRide.state;
  if (waveRide.busy()) return { ax: s.ax, n: null };
  let n;
  let f = [Math.cos(heading), Math.sin(heading), 0];
  if (s.at) {
    n = s.at.n;
    f = s.at.f;
  } else {
    const e = wingSea.on ? wingSea : null;
    const a = e ? e.ahead : sea.up > 0 ? seaSlope(pos.x, pos.y, heading) : 0;
    const b = e ? e.side : sea.up > 0 ? seaSlope(pos.x, pos.y, heading + Math.PI / 2) : 0;
    n = [-a * f[0] + b * f[1], -a * f[1] - b * f[0], 1];
    const l = Math.hypot(...n);
    n = n.map(v => v / l);
    f = [f[0], f[1], a];
  }
  const base = boardAxes(f, n);
  // The rider stands a little more upright than square to a slope.
  const upright = 0.3 * base.r[2];
  return { ax: leanAxes(base, bankAngleDeg * Math.PI / 180 + upright, boardPitchRad), n };
}

function stepCraftPose(dt) {
  const to = craftTarget();
  const c = craftPose;
  const n = to.n || to.ax.u;
  if (!c.on || !c.ax) Object.assign(c, { on: true, ax: to.ax, hang: n, n });
  // Straight there, unless it has just landed or left: then over a moment.
  c.ease = Math.max(0, c.ease - dt / 0.35);
  const k = waveRide.busy() ? 1 : 1 - Math.exp(-dt / (0.03 + 0.12 * c.ease));
  const near = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  c.ax = boardAxes(near(c.ax.f, to.ax.f, k), near(c.ax.u, to.ax.u, k));
  const h = near(c.hang, n, 1 - Math.exp(-dt / 0.06));
  const l = Math.hypot(...h) || 1;
  c.hang = h.map(v => v / l);
  c.n = n;
  if (!waveRide.busy()) waveRide.state.ax = c.ax;
}

/** Off the water, or on a wall too steep for the flat sea's spray and wake. */
function offTheFlat() {
  return waveRide.busy() || !!(waveRide.state.at && waveRide.state.at.n[2] < WAKE_STEEP_NZ);
}

/** Its shadow lies on fairly level water, under a jump too, not on a wall. */
function shadeUnder() {
  if (waveRide.state.mode === 'down') return false;
  if (!waveRide.busy()) return craftPose.n[2] > 0.8;
  const w = surfUnder(pos.x, pos.y);
  return !w || Math.hypot(w.in, w.across) < 0.5;
}

/** In the air or in a crash: the board goes where it is thrown. */
function flyBoard(dt) {
  const s = waveRide.state;
  const to = waveRide.fly(dt, waveRideSea(), {
    x: pos.x, y: pos.y, lean: bankAngleDeg * Math.PI / 180, deckM: 0.5
  });
  pos.x = to.x;
  pos.y = to.y;
  riderHull = { dipM: 0, aheadM: 0 };
  const ground = Math.hypot(s.v[0], s.v[1]);
  if (s.mode === 'air') {
    speed = Math.hypot(...s.v) * 3.6 / speedConversion;
    if (ground > 1.5) heading += angleDelta(heading, Math.atan2(s.v[1], s.v[0])) * (1 - Math.exp(-dt / 0.25));
  } else if (s.mode === 'down') {
    speed = Math.max(0, speed - speed * Math.min(1, 3 * dt));
    leanAimDeg *= Math.exp(-4 * dt);
    stepBoardLift(dt);
    // The first water it meets.
    if (s.wetS > 0 && !s.splashed) { s.splashed = true; throwWater(1); }
  }
  takeWaveEvent();
}

function throwWater(strength) {
  Object.assign(airSplash, { t: 0, strength });
  Object.assign(riderSplash, { t: 0, strength: Math.min(1, strength), x: pos.x, y: pos.y, heading, side: bankAngleDeg < 0 ? -1 : 1 });
}

function takeWaveEvent() {
  const s = waveRide.state;
  const e = s.event;
  if (!e) return;
  s.event = null;
  craftPose.ease = 1;
  if (e.kind === 'land') {
    heading = e.heading;
    speed = e.ms * 3.6 / speedConversion;
    rideHeight.state.biasVel -= Math.min(2, 0.28 * e.hit);
    boardPitch.reset();
    if (e.hit > 1.5) throwWater(Math.min(1, e.hit / 6));
  } else if (e.kind === 'crash') {
    s.splashed = false;
    propBreachS = 0;
  } else if (e.kind === 'up') {
    heading = Math.atan2(s.ax.f[1], s.ax.f[0]);
    speed = 0;
    boardLiftT = shownBoardLiftM = 0;
    leanAimDeg = bankAngleDeg = 0;
    rideHeight.reset();
    boardPitch.reset();
    boardPitchRad = 0;
    rideHeightM = RIDE_NOMINAL_M;
  }
}

/** The speed to show: over the ground, so it runs on through a wave, a jump and a landing. */
function rideKmh() {
  const own = speed * speedConversion;
  const over = waveRide.state.mode === 'face' ? waveRide.state.over : null;
  if (!over || lapActive) return own;
  // A hull that only bobs in a passing wave is standing still.
  const foil = Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
  return own + (Math.hypot(...over) * 3.6 - own) * foil;
}

/** The board's own step along the water. False where the plain sea carries it. */
function stepOnWater(dt) {
  if (lapActive || !(dt > 0)) {
    if (waveRide.state.mode === 'face') waveRide.reset();
    if (lapActive) waveRide.follow(dt, waveRideSea(), pos);
    return false;
  }
  if (lineupWait && ridePowerPct() < 2) {
    // Up and down with the water, but not along with it.
    waveRide.reset();
    speed = 0;
    return true;
  }
  lineupWait = false;
  const foil = Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
  const ms = speed * speedConversion / 3.6;
  const water = waveRideSea();
  const go = waveRide.ride(dt, water, { x: pos.x, y: pos.y, heading, ms, foil });
  if (go) { pos.x = go.x; pos.y = go.y; }
  speed = Math.max(0, speed + (waveRide.state.drift - waveRide.state.scrub * dt) * 3.6 / speedConversion);
  if (!waveRide.busy()) {
    const ready = foil > 0.98 && ms * 3.6 > JUMP_KMH && Math.abs(bankAngleDeg) < 25;
    const pull = jumpPump.step(dt, ridePowerPct() / 100, ready);
    if (pull > 0) waveRide.jump(JUMP_MS[0] + (JUMP_MS[1] - JUMP_MS[0]) * pull, { heading, ms, place: water.place });
  } else jumpPump.reset();
  takeWaveEvent();
  return !!go;
}

// ?surf=5 makes the waves at a surf spot 5 m, and so does ?swell=5.
const SURF_WISH_M = Number(new URLSearchParams(location.search).get('surf')) || 0;
const surfWishM = spot => askedSwell(spot.name) || SURF_WISH_M || surfUsualM(spot);
const SURF_STEEPEST = 1.6;
const SURF_STEP_M = 0.4;

/**
 * The surf under a board: surfAt's numbers, and how steeply the water rises
 * the way the wave travels (`in`) and along its crest to the wave's left
 * (`across`). Null off the waves.
 */
function surfUnder(x, y) {
  if (!sea.surf || !sea.surf.waves.length) return null;
  const { place: p, waves } = sea.surf;
  const here = surfAt(p, waves, x, y, {}, true);
  if (!here) return null;
  const e = SURF_STEP_M * p.ppm;
  const rise = (dx, dy) => {
    const n = surfAt(p, waves, x + dx * e, y + dy * e, surfHit, true);
    return ((n ? n.h : 0) - here.h) / SURF_STEP_M;
  };
  const lim = v => Math.max(-SURF_STEEPEST, Math.min(SURF_STEEPEST, v));
  here.in = lim(rise(p.dx, p.dy));
  here.across = lim((rise(-p.dy, p.dx) - rise(p.dy, -p.dx)) / 2);
  return here;
}

// How steeply the water rises ahead of a board, as drawn.
function seaSlope(x, y, worldHeading) {
  const s = sea.swell ? sea.swell.slopeAlong(x, y, worldHeading, sea.time) * sea.amount : 0;
  const w = surfUnder(x, y);
  if (!w) return s;
  const { dx, dy } = sea.surf.place;
  const c = Math.cos(worldHeading);
  const n = Math.sin(worldHeading);
  return s + w.in * (c * dx + n * dy) + w.across * (n * dx - c * dy);
}

// --- The board's waves (chaseWaves.js) ---
function wavesSimulated() {
  return !!(groundRenderer && groundRenderer.hasWaves && seaShown() && !SKIP_WAKE);
}

// Pressure is the push on the water at the middle of a source, in m/s². The
// spring in chaseWaves holds a still patch about press / 16 metres down.
const HULL_WAVE_PRESS = 3;
const HULL_FOAM_PER_S = 4;
// The mast's wave is a long, thin streak, fainter than the hull's
// (Antti, 14 December 2026).
const MAST_WAVE_PRESS = 1.8;
const MAST_WAVE_HALF_LEN_M = 0.9;
// Flying, the mast leaves no foam. A prop breaking the surface does.
const BREACH_FOAM_PER_S = 7;
// Water under a moving source only feels it for (length / speed), so the
// push grows with speed past the waves' own speed (WAVE_C_MS in
// chaseWaves.js) to keep the wave as strong up to lift-off.
const WAVE_SOURCE_C_MS = 1.5;
const RAIL_WAVE_PRESS = 2.5;
const RAIL_FOAM_PER_S = 2;
let waveClockMs = 0;

function smooth01(lo, hi, v) {
  const t = Math.max(0, Math.min(1, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
}

// A hull on the water, the mast once flying, and the low rail when it is in.
function pushWaveSources(out, x, y, worldHeading, liftM, rollRad, leanDeg, speedMs, rideM = RIDE_NOMINAL_M, breach = false) {
  const foil = Math.max(0, Math.min(1, liftM / BOARD_LIFT_M));
  const moving = smooth01(0.2, 1.5, speedMs);
  const stance = foilStance(liftM, rollRad, rideM);
  const hull = (1 - foil) * moving;
  const pace = Math.max(1, speedMs / WAVE_SOURCE_C_MS);
  if (hull > 0.01) {
    const mid = boardMiddle(x, y, worldHeading);
    out.push({
      x: mid.x, y: mid.y, heading: worldHeading,
      halfLenM: BOARD_LENGTH_M * 0.45, halfBeamM: BOARD_BEAM_M * 0.5,
      press: HULL_WAVE_PRESS * hull * pace, foam: HULL_FOAM_PER_S * hull * smooth01(1, 3, speedMs)
    });
  }
  const mast = foil * moving;
  if (mast > 0.01) {
    const cut = offsetRight(x, y, worldHeading, stance.waterSideM);
    out.push({
      x: cut.x, y: cut.y, heading: worldHeading,
      halfLenM: MAST_WAVE_HALF_LEN_M, halfBeamM: breach ? 0.25 : 0.08,
      press: MAST_WAVE_PRESS * mast * pace, foam: breach ? BREACH_FOAM_PER_S * mast : 0
    });
  }
  const rail = railSpraySource(stance, leanDeg || 0, liftM, x, y, worldHeading);
  if (rail && rail.gain > 0) {
    const g = Math.min(1, rail.gain);
    out.push({
      x: rail.x, y: rail.y, heading: worldHeading,
      halfLenM: Math.max(0.2, (rail.spanM || 0.4) / 2), halfBeamM: 0.1,
      press: RAIL_WAVE_PRESS * g, foam: RAIL_FOAM_PER_S * g
    });
  }
}

/** What chaseWaves needs this frame, or null when nothing is on the water. */
// Reading the slopes back makes the page wait for the GPU. A Mac shrugs that
// off; a phone or tablet, busy with the same frame, does not, so its board
// reflection gets plain ripples instead. ?readback=1 or 0 to compare.
const READ_WAVES = (new URLSearchParams(location.search).get('readback')
  ?? (fingerPointer.matches ? '0' : '1')) === '1';

function waveInput() {
  if (SKIP_WAKE || atlas.open) return null;
  const now = performance.now();
  let dt = waveClockMs ? Math.min(0.1, (now - waveClockMs) / 1000) : 0;
  waveClockMs = now;
  const ppm = pixelsPerMeter();
  const sources = [];
  let cx;
  let cy;
  let way = heading;
  if (ghostReplay && !lapActive) {
    const r = ghostReplaySample;
    if (!r) return null;
    if (!isGhostPreviewPlaying()) dt = 0;
    cx = r.x;
    cy = r.y;
    way = r.heading;
    pushWaveSources(sources, r.x, r.y, r.heading, r.liftM, r.roll, r.leanDeg, (r.speedKmh || 0) / 3.6, r.rideM);
    // The simulated water is 77 m wide and takes a few boards, so the nearest ones.
    if (cast) {
      pushSplashWave(sources, cast.on.splash);
      const near = cast.mates.filter(m => m !== cast.on && m.world?.alpha > 0.5)
        .map(m => ({ w: m.world, d: Math.hypot(m.world.x - cx, m.world.y - cy) / ppm }))
        .filter(o => o.d < 36).sort((a, b) => a.d - b.d);
      for (const { w } of near) pushWaveSources(sources, w.x, w.y, w.heading, w.liftM, w.roll, w.leanDeg, w.speedKmh / 3.6, w.rideM);
    }
  } else {
    if (gamePaused || rideSimPaused) dt = 0;
    cx = pos.x;
    cy = pos.y;
    if (!offTheFlat()) pushWaveSources(sources, pos.x, pos.y, heading, shownBoardLiftM, bankAngleDeg * Math.PI / 180,
      bankAngleDeg, speed * speedConversion / 3.6, rideHeightM, propBreachS > 0);
    const ghostShowing = showGhost && currentGhost?.frames?.length
      && (lapActive || ghostPreviewStart || ghostUserSeeked);
    if (ghostShowing) {
      const g = ghostWorldAt(ghostPlaybackTimeSec(), currentGhost);
      if (g) pushWaveSources(sources, g.x, g.y, g.heading, g.liftM, g.roll, g.leanDeg, (g.speedKmh || 0) / 3.6, g.rideM);
    }
  }
  pushSplashWave(sources, riderSplash);
  if (!ghostReplay) pushSplashWave(sources, ghostSplash);
  // The reflection ripples with the water under the board, close up only.
  const probe = READ_WAVES && isChaseZoom() ? { x: cx, y: cy } : null;
  return { centerX: cx, centerY: cy, heading: way, ppm, dt, sources, probe };
}

// Use the rendered eye, including transitions, gamepad overrides and top-down zoom.
function audioHeightM() {
  // Ignore sub-millimetre rounding at the call and music thresholds.
  return Math.round(viewCamera().eyeZ / pixelsPerMeter() * 1000) / 1000;
}

// From the drawn board (rider or replay) to the same eye.
function audioDistanceM(x, y) {
  const cam = viewCamera();
  return Math.hypot(cam.eyeX - x, cam.eyeY - y, cam.eyeZ) / pixelsPerMeter();
}

// How much flying water that eye is in, the rider's or the ghost's.
function spraySoundLevel() {
  const cam = viewCamera();
  return sprayAround(cam.eyeX, cam.eyeY, cam.eyeZ / pixelsPerMeter(),
    cast ? cast.mates.map(m => m.cloud).filter(Boolean) : undefined);
}

// The breaking waves from there (surfHeard), and full in the tube.
const NO_SURF = { level: 0, dull: 0, lee: 0 };
function surfSound() {
  if (!sea.surf || atlas.open) return NO_SURF;
  const cam = viewCamera();
  const heard = surfHeard(sea.surf.place, sea.surf.waves, cam.eyeX, cam.eyeY, cam.eyeZ / pixelsPerMeter());
  const tube = surfRide.cover * 0.9;
  return tube > heard.level ? { level: tube, dull: 0, lee: 0 } : heard;
}

// What the sea round the eye sounds like (oceanMix). Null on a lake.
function oceanSound(surf) {
  if (!sea.swell || !(sea.amount > 0) || atlas.open) return null;
  const cam = viewCamera();
  const track = pixelToTrackMeters(cam.eyeX, cam.eyeY);
  const ll = metersToLatLng(currentTrack.geo, track.x, track.y);
  return {
    shoreM: shoreDistance(sea.scape, ll.lat, ll.lng),
    share: sea.swell.shareAt(cam.eyeX, cam.eyeY) * sea.amount,
    seaM: sea.swell.built.heightM,
    lee: surf.lee,
    breaks: !!sea.surf
  };
}

// The boom of a lip hitting the water. It leaves when the lip lands and is heard
// once it has come all the way to the eye, wherever that is by then.
const LIP_AHEAD_S = 0.6;
const lipHits = { until: null, place: null, on: [] };
function lipBooms() {
  const l = lipHits;
  const p = sea.surf && !atlas.open ? sea.surf.place : null;
  const now = sea.time;
  if (!p || l.place !== p || l.until === null || Math.abs(now + LIP_AHEAD_S - l.until) > 1) {
    Object.assign(l, { place: p, until: p ? now + LIP_AHEAD_S : null, on: [] });
    return null;
  }
  // Known a little ahead, for the rush of the falling lip before the hit.
  l.on.push(...surfLandings(p, l.until, now + LIP_AHEAD_S));
  l.until = Math.max(l.until, now + LIP_AHEAD_S);
  if (!l.on.length) return null;
  const cam = viewCamera();
  const heard = [];
  l.on = l.on.filter(hit => {
    const distM = Math.hypot(cam.eyeX - hit.x, cam.eyeY - hit.y, cam.eyeZ) / p.ppm;
    if (now < hit.t + distM / SOUND_MS - lipBoom(hit.h, distM, 0, hit.part).leadS) return true;
    heard.push({ h: hit.h, distM, part: hit.part, shut: lipShut(p, hit, cam.eyeX, cam.eyeY, cam.eyeZ / p.ppm) });
    return false;
  });
  return heard.length ? heard : null;
}

// A recorded lap has no trigger, so its motor is worked out from the speed:
// more while it gains, off while it drops.
let replayMotorKmh = 0;
let replayGain = 0;
function replayMotor(dt, kmh) {
  if (dt > 0) {
    const gain = (kmh - replayMotorKmh) / dt;
    if (Math.abs(gain) < 60) replayGain += (gain - replayGain) * (1 - Math.exp(-dt / 0.3));
    replayMotorKmh = kmh;
  }
  const top = activeRider.maxSpeed * speedConversion;
  return { throttle: isGhostPreviewPlaying() ? Math.max(0, Math.min(1, kmh / top + replayGain * 0.06)) : 0, wet: 1 };
}

// --- Audio Manager ---
const AudioManager = {
    sounds: {
        wind: document.getElementById('windAudio'),
        music: document.getElementById('musicAudio'),
        epic: document.getElementById('epicAudio'),
        boomStop: document.getElementById('boomStopAudio'),
        collision: document.getElementById('collisionAudio')
    },
    
    init() {
        // Set up audio elements
        this.sounds.music.loop = true;
        this.sounds.epic.loop = true;
        this.sounds.wind.loop = true;

        // Add error handlers
        Object.values(this.sounds).forEach(audio => {
            audio.addEventListener('error', (e) => {
                console.warn('Audio error:', e);
            });
        });
    },

    /** Fetch the sounds ahead of their moment. index.html leaves them all for later. */
    preload() {
        for (const id of ['wind', 'music', 'boomStop', 'collision']) this.sounds[id].preload = 'auto';
    },

    ensureWindPlaying() {
        const wind = this.sounds.wind;
        // Until the page has had a click or a key press the browser refuses
        // to play sound. Asking again every frame filled the console with
        // thousands of warnings, so wait for that gesture instead.
        if (!wind.paused || this.windWaitsForGesture) return;
        wind.play().catch(err => {
            if (err && err.name === 'NotAllowedError') {
                this.waitForGesture();
                return;
            }
            if (err?.name !== 'AbortError') console.warn('Failed to resume wind sound:', err);
        });
    },

    waitForGesture() {
        if (this.windWaitsForGesture) return;
        this.windWaitsForGesture = true;
        const resume = () => {
            this.windWaitsForGesture = false;
            window.removeEventListener('pointerdown', resume, true);
            window.removeEventListener('keydown', resume, true);
        };
        window.addEventListener('pointerdown', resume, true);
        window.addEventListener('keydown', resume, true);
    },
    
    async playSound(soundId, level = 1) {
        const sound = this.sounds[soundId];
        claimPlayer(sound, level);
        if (soundId === this.musicId) startClean(sound);
        sound.currentTime = 0;
        await sound.play();
    },

    stopSound(soundId) {
        const sound = this.sounds[soundId];
        if (soundId === this.musicId) this.musicHeld = false;
        if (!sound || testingPlayer(sound)) return;

        try {
            sound.pause();
            sound.currentTime = 0;
        } catch (error) {
            console.warn(`Error stopping ${soundId}:`, error);
        }
    },
    
    musicId: 'music',
    startMusic(startKmh) {
        this.fadeStart = null;
        this.stopSound(this.musicId);
        this.musicId = lapSoundtrack(startKmh) === 'game_music_epic.mp3' ? 'epic' : 'music';
        this.playSound(this.musicId, musicLevel(audioHeightM()))
            .catch(err => console.warn('Failed to play music:', err));
    },

    fadeStart: null,
    lapLevel: 1,
    fadeOutMusic() {
        // Already fading, it goes on. Begun again, the old music came back at full level.
        this.fadeStart ??= performance.now();
    },

    step(dt, active) {
        const replay = ghostReplay && !lapActive ? ghostReplaySample : null;
        const surf = active ? surfSound() : NO_SURF;
        const slap = cast ? cast.on.splash : riderSplash;
        const mix = stepRideSound(dt, active ? {
            kmh: replay?.speedKmh ?? rideKmh(),
            maxKmh: activeRider.maxSpeed * speedConversion,
            lift: (replay?.liftM ?? shownBoardLiftM) / BOARD_LIFT_M,
            heightM: audioHeightM(),
            distanceM: replay ? audioDistanceM(replay.x, replay.y) : audioDistanceM(pos.x, pos.y),
            // How hard the low rail is in the water, as its spray has it.
            rail: (replay?.liftM ?? shownBoardLiftM) >= BOARD_LIFT_M * 0.98
                ? railSprayGain(Math.abs(replay ? replay.leanDeg || 0 : bankAngleDeg)) : 0,
            splash: slap.strength * Math.exp(-slap.t / 0.45),
            spray: spraySoundLevel(),
            under: dive.k,
            surf: surf.level,
            surfDull: surf.dull,
            surfBig: sea.surf ? (sea.surf.place.heightM - 3) / 27 : 0,
            ocean: oceanSound(surf),
            booms: lipBooms(),
            motor: replay ? replayMotor(dt, replay.speedKmh || 0)
                : { throttle: ridePowerPct() / 100, wet: propBreachS > 0 ? 0.12 : 1 }
        } : null);
        const { wind } = this.sounds;
        const music = this.sounds[this.musicId];
        if (!testingPlayer(wind)) {
            setStreamLevel(wind, mix.wind * WIND_LEVEL);
            if (mix.wind > 0 && !isSoundMuted()) this.ensureWindPlaying();
            else this.pauseWind();
        }

        // The finish fade and camera attenuation multiply. Starting another
        // lap cancels the fade, so an old timer can never stop a new track.
        let fade = 1;
        if (this.fadeStart !== null) {
            fade = Math.max(0, 1 - (performance.now() - this.fadeStart) / 2000);
            if (fade === 0) {
                this.stopSound(this.musicId);
                this.fadeStart = null;
            }
        }
        // The save dialog hushes the ride, but the finish fade goes on under it.
        // Hushed too, the old music came back when the dialog closed early.
        // The padlock camera goes 50 m up as part of the show, so the music stays.
        const loud = shotNow() === 'padlock' ? 1 : mix.music;
        if (active) this.lapLevel = loud;
        const level = this.fadeStart !== null ? this.lapLevel * fade : loud;
        if (!testingPlayer(music) && !music.paused) setStreamLevel(music, level);
    },

    // Only a lap or a replay starts the music, so only music that was playing goes on again.
    musicHeld: false,
    pauseMusic() {
        const music = this.sounds[this.musicId];
        // A finished lap's music fades out and is never held for later.
        if (this.fadeStart !== null) return;
        if (!music || music.paused || testingPlayer(music)) return;
        this.musicHeld = true;
        try { music.pause(); } catch (error) {
            console.warn('Error pausing music:', error);
        }
    },

    // The replay was left. Paused music has nothing to fade.
    endReplayMusic() {
        if (this.musicHeld) this.stopSound(this.musicId);
        else this.fadeOutMusic();
        resetCommentaryQueue();
    },

    resumeMusic() {
        const music = this.sounds[this.musicId];
        if (!this.musicHeld || !music.paused) return;
        this.musicHeld = false;
        music.play().catch(err => console.warn('Failed to resume music:', err));
    },

    pauseWind() {
        const wind = this.sounds.wind;
        if (!wind || wind.paused) return;
        try { wind.pause(); } catch (error) {
            console.warn('Error pausing wind:', error);
        }
    }
};

// Initialize audio manager
AudioManager.init();

// M (or its link) steps through music and commentary on and off. Both run on
// silently, so turned back on they are where they would have been.
function stepSound() {
  nextSoundChoice();
  wakeHud(); // The link says which one it is now.
}
onSoundMuted(muted => {
  const { name, music, voice: talk } = soundChoice();
  for (const [id, audio] of Object.entries(AudioManager.sounds)) {
    if (audio) setStreamMuted(audio, muted || (!music && (id === 'music' || id === 'epic')));
  }
  setCommentaryMuted(muted || !talk);
  const btn = document.getElementById('soundBtn');
  if (btn) {
    btn.classList.toggle('off', muted || !(music || talk));
    btn.textContent = keyLabel(`M ${muted ? 'Sound off' : name}`);
  }
});

const soundCheckDone = installSoundCheck({ ...AudioManager.sounds, voice }, commentaryClips.start_under30[0],
  // Whoever opens a shared replay came to watch it, not to wait for every sound.
  { early: !!readReplayLink(location.search) });

// --- Canvas Resize ---
function canvasLayoutSize() {
  const w = canvas.clientWidth || window.innerWidth;
  const h = canvas.clientHeight || window.innerHeight;
  return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) };
}

function placeWorldPointOnScreen(wx, wy, screenX, screenY) {
  const s = followCam.scale || 1;
  followCam.tx = screenX - wx * s;
  followCam.ty = screenY - wy * s;
}

function resizeCanvas(opts = {}) {
  const { w, h } = canvasLayoutSize();
  if (!opts.force && Math.abs(w - canvas.width) < 2 && Math.abs(h - canvas.height) < 2) return;

  const hadSize = canvas.width > 0 && canvas.height > 0;
  const meters = hadSize ? pixelToTrackMeters(pos.x, pos.y) : null;
  const prevMeters = hadSize ? pixelToTrackMeters(prevPos.x, prevPos.y) : null;
  const s = followCam.scale || 1;
  const screenX = hadSize ? pos.x * s + followCam.tx : w / 2;
  const screenY = hadSize ? pos.y * s + followCam.ty : h / 2;
  const sxFrac = hadSize ? screenX / canvas.width : 0.5;
  const syFrac = hadSize ? screenY / canvas.height : 0.5;

  canvas.width = w;
  canvas.height = h;
  syncGroundSize();
  computeBuoys();

  if (meters && Number.isFinite(meters.x) && Number.isFinite(meters.y)) {
    const p = trackMetersToPixel(meters.x, meters.y);
    pos.x = p.x;
    pos.y = p.y;
    if (prevMeters && Number.isFinite(prevMeters.x)) {
      const q = trackMetersToPixel(prevMeters.x, prevMeters.y);
      prevPos.x = q.x;
      prevPos.y = q.y;
    } else {
      prevPos.x = p.x;
      prevPos.y = p.y;
    }
  }

  if (opts.snapCamera || !hadSize) {
    resetFollowCamera();
    return;
  }
  placeWorldPointOnScreen(pos.x, pos.y, sxFrac * w, syFrac * h);
}
function pinViewChrome() {
  const el = document.getElementById('viewChrome');
  if (!el) return;
  const vv = window.visualViewport;
  let top = 10;
  let right = 10;
  if (vv) {
    top = Math.max(10, Math.round(vv.offsetTop + 10));
    const rightGap = window.innerWidth - vv.offsetLeft - vv.width;
    right = Math.max(10, Math.round(rightGap + 10));
  }
  el.style.top = `max(${top}px, var(--safe-top))`;
  el.style.right = `max(${right}px, env(safe-area-inset-right, 0px))`;
}

window.addEventListener('resize', () => {
  resizeCanvas();
  pinViewChrome();
});
if (window.visualViewport) {
  window.visualViewport.addEventListener('resize', () => {
    resizeCanvas();
    pinViewChrome();
  });
  window.visualViewport.addEventListener('scroll', pinViewChrome);
}
document.addEventListener('fullscreenchange', pinViewChrome);
pinViewChrome();

// In the eFoil Racing app the page gets its new height a moment after the last of those
// events when the phone turns, so the picture kept a height that was gone and came out
// stretched (Antti, 2 January 2027). This one watches the picture's own box. The size is
// set at the start of a frame, which then draws: a canvas is empty after it.
let pictureBoxChanged = false;
if (window.ResizeObserver) new ResizeObserver(() => { pictureBoxChanged = true; }).observe(canvas);

function savedTrackKey(id) {
  return 'saved_' + id;
}

function rememberLastRide(key) {
  if (key && key.startsWith('saved_')) {
    localStorage.setItem(LAST_RIDE_STORAGE_KEY, key.slice('saved_'.length));
  }
}

function trackFromPreset(preset) {
  const track = JSON.parse(JSON.stringify(preset.track));
  track.name = preset.name || track.name;
  const geo = geoFromSavedEntry(preset);
  if (geo) {
    const rotationDeg = Number(track.geo?.rotationDeg);
    track.geo = {
      origin: { ...geo.origin },
      rotationDeg: Number.isFinite(rotationDeg) ? rotationDeg : (geo.rotationDeg || 0)
    };
  }
  return track;
}

function hydrateSavedTracks() {
  loadUserTrackPresets().forEach(p => {
    registerCustomTrack(savedTrackKey(p.id), trackFromPreset(p));
  });
}

// --- Custom Track Registration (from designer / share links) ---
function registerCustomTrack(key, track) {
  normalizeTrack(track);
  if (!track.name || !String(track.name).trim()) track.name = 'Custom Track';
  trackConfigs[key] = track;
  installTrackRacingGhosts(key, track);
  if (!availableTrackKeys.includes(key)) availableTrackKeys.push(key);
}

let railState = createRailTurn();
let railDrag = createRailDrag();

function clearRailMotion() {
  railState = createRailTurn();
  railDrag = createRailDrag();
  leanAimDeg = 0;
  leanVelDps = 0;
}

function resetRideForNewTrack() {
  setReplayMenuOpen(false);
  speed = 0;
  bankAngleDeg = 0;
  clearRailMotion();
  shownBoardLiftM = 0;
  resetRideHeight();
  boardLiftT = 0;
  wakeTrail = [];
  clearTipWake();
  lapActive = false;
  lapNote = '';
  validCrossing = false;
  idealLineData = null;
  showIdealLine = false;
  resetGhostTimeline();
  clearGhostTrails();
  zoomStopIndex = 0;
  AudioManager.stopSound(AudioManager.musicId);
}

function selectTrack(key) {
  if (!trackConfigs[key]) return;
  currentTrackKey = key;
  currentTrack = trackConfigs[key];
  window.currentTrackKey = key;
  if (keepCurrentGhost && pinnedGhost?.trackKey !== key) setKeepCurrentGhost(false);
  expandedLapNo = null;
  rememberLastRide(key);
  resetRideForNewTrack();
  computeBuoys();
  placePlayerAtStart();
  if (currentTrack?.racingLines?.some(l => l.ghost?.frames?.length)) {
    if (!keepCurrentGhost || !currentGhost) {
      applyChaseGhostFromTrack(currentTrack);
    }
  } else {
    currentGhost = ghostDataMap.get(currentTrackKey) || null;
    activeChaseLineId = null;
    updateLineGhostSelector(currentTrack);
  }
  updateGhostStats();
  updateRacingLineToggleVisibility();
  if (key !== 'custom') {
    const url = new URL(window.location);
    url.searchParams.set('track', currentTrackKey);
    url.searchParams.delete('data');
    window.history.replaceState({}, '', url);
  }
}

// --- World atlas (T) ---
const ATLAS_WORLD = { lat: 22, lng: 12, zoom: 2.35 };
// Wheel events this soon after a flight starts are trackpad momentum.
const ATLAS_WHEEL_GRACE_MS = 450;
const ATLAS_TRANSITION_MS = 6000;
const ATLAS_ZOOM_STOPS = [3, 6, 9, 12, 15, 17, 18];
const ATLAS_LAYER_TILE_MAX = 96;
const ATLAS_ZOOM_ARRIVE = 0.62;
const RIDE_REVEAL_MS = 500;
const INTRO_STAGGER_MS = 100;
const INTRO_LINE_CAM_TAU = 0.62;
const TOUR_REST_ALPHA = 0.3;
let rideOverlay = 1;
let rideOverlayFrom = 1;
let rideOverlayTo = 1;
let rideOverlayT0 = 0;
let rideOverlayPending = false;
let rideConcealDone = null;
let rideIntroActive = false;
let rideIntroPending = false;
let rideIntroT0 = 0;
let rideIntroFrame = null;
// 1 on the tour, then down to 0 as the camera glides back to the board. It goes
// by the clock: a board already riding is never caught up with at that pace.
let introCamBack = 0;
const INTRO_BACK_S = 2.5;
// The part of a planet-to-chase flight the ride camera draws (see camFlight below).
let camFlight = null;
// A flight lands on the board, so the board stays drawn while the course fades in.
let rideIntroRiderOn = false;
const tourSkipBtn = document.getElementById('tourSkip');
const showCourseBtn = document.getElementById('showCourseBtn');
const rideHudEls = [
  document.getElementById('rideMeter'),
  document.getElementById('lapHistory'),
  document.getElementById('ghostHud'),
  document.getElementById('lapList'),
  document.getElementById('ghostTimeline'),
  document.getElementById('replayBadge'),
  document.getElementById('replayCamBtn'),
  document.getElementById('brandMark')
].filter(Boolean);
const ATLAS_DOT_R = 9;
const ATLAS_HIT_R = 22;
const ATLAS_HIT_R_TOUCH = 48;
const atlasEls = {
  hud: document.getElementById('atlasHud'),
  card: document.getElementById('atlasCard'),
  layouts: document.getElementById('atlasLayouts'),
  layoutsBtn: document.getElementById('atlasLayoutsBtn'),
  empty: document.getElementById('atlasEmpty'),
  confirm: document.getElementById('atlasConfirm'),
  race: document.getElementById('atlasRace'),
  hint: document.getElementById('atlasHint')
};
const atlas = {
  open: false,
  view: { ...ATLAS_WORLD },
  anim: null,
  pins: [],
  layouts: [],
  selectedKey: null,
  hoverKey: null,
  openedAt: 0,
  usedTouch: false,
  ignoreClickUntil: 0,
  concealing: false,
  padTarget: null,
  raceOffer: null,
  raceDismissed: null,
  pointers: new Map(),
  grab: null,
  multiTouch: false,
  tap: null
};

function escAtlas(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function atlasEaseInOut(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t < 0.5
    ? 4 * t * t * t
    : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function atlasLogLerp(a, b, t) {
  const a0 = Math.max(0.5, a);
  const b0 = Math.max(0.5, b);
  return Math.exp(Math.log(a0) + (Math.log(b0) - Math.log(a0)) * t);
}

function atlasScreenCenter() {
  return { x: canvas.width / 2, y: canvas.height / 2 };
}

/** Camera so `lat/lng` sits at a screen pixel — zoom is always toward that point. */
function atlasViewLookingAt(lat, lng, zoom, screenX, screenY) {
  const world = latLngToWorldPx(lat, lng, zoom);
  const cx = world.x - (screenX - canvas.width / 2);
  const cy = world.y - (screenY - canvas.height / 2);
  const ll = worldPxToLatLng(cx, cy, zoom);
  return { lat: ll.lat, lng: ll.lng, zoom };
}

/** Lat/lng the ride camera frames: start position, not the geo origin pin. */
function atlasRideLookLatLng(track) {
  if (!hasGeo(track)) return null;
  const sp = track.startPosition;
  if (sp && Number.isFinite(sp.x) && Number.isFinite(sp.y)) {
    return metersToLatLng(track.geo, sp.x, sp.y);
  }
  return { lat: track.geo.origin.lat, lng: track.geo.origin.lng };
}

function atlasZoomProgress(u, fromZoom, toZoom) {
  const goingIn = toZoom > fromZoom + 0.2;
  if (!goingIn) return atlasEaseInOut(u);
  const zU = Math.min(1, u / ATLAS_ZOOM_ARRIVE);
  return atlasEaseInOut(zU);
}

function startAtlasFocusAnim({ lat, lng, fromZoom, toZoom, fromScreen, toScreen, onDone }) {
  atlas.spin = null;
  atlas.anim = {
    fromLat: atlas.view.lat,
    fromLng: atlas.view.lng,
    lat,
    lng,
    fromZoom,
    toZoom,
    fromScreen: { x: fromScreen.x, y: fromScreen.y },
    toScreen: { x: toScreen.x, y: toScreen.y },
    t0: performance.now(),
    dur: ATLAS_TRANSITION_MS,
    onDone: onDone || null
  };
  prefetchAtlasStops(lat, lng, fromZoom, toZoom);
}

function listedTrackPresets() {
  const user = loadUserTrackPresets();
  const userIds = new Set(user.map(p => p.id));
  return [...globalTrackPresets().filter(p => !userIds.has(p.id)), ...user];
}

function buildAtlasPins() {
  const presets = listedTrackPresets();
  const byKey = new Map();
  const layouts = [];
  for (const p of presets) {
    const ll = presetGeoLatLng(p);
    if (!ll) {
      layouts.push(p);
      continue;
    }
    const g = countryGroupForPlace(p.place);
    const key = g.code || '__geo__';
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        code: g.code,
        name: g.code ? g.name : 'On the map',
        flag: countryFlagEmoji(g.code),
        presets: [],
        lat: 0,
        lng: 0
      });
    }
    const bucket = byKey.get(key);
    bucket.presets.push(p);
    bucket.lat += ll.lat;
    bucket.lng += ll.lng;
  }
  const pins = [...byKey.values()].map(b => {
    b.presets.sort((a, c) =>
      String(a.name || '').localeCompare(String(c.name || ''), 'en', { sensitivity: 'base' })
    );
    return {
      ...b,
      lat: b.lat / b.presets.length,
      lng: b.lng / b.presets.length
    };
  });
  pins.sort((a, b) => a.lng - b.lng);
  return { pins, layouts };
}

function currentAtlasCountryKey() {
  if (!currentTrackKey.startsWith('saved_')) return null;
  const id = currentTrackKey.slice('saved_'.length);
  const pin = atlas.pins.find(p => p.presets.some(t => t.id === id));
  return pin ? pin.key : null;
}

function atlasLatLngToScreen(lat, lng, view) {
  const world = latLngToWorldPx(lat, lng, view.zoom);
  const c = latLngToWorldPx(view.lat, view.lng, view.zoom);
  return {
    x: canvas.width / 2 + (world.x - c.x),
    y: canvas.height / 2 + (world.y - c.y)
  };
}

function pinOpacity(pin, index, now) {
  const t = (now - atlas.openedAt) / 1000;
  const start = atlas.globe === false
    ? ATLAS_TRANSITION_MS / 1000 * 0.72 + index * 0.08
    : index * 0.04;
  let a = Math.max(0, Math.min(1, (t - start) / 0.55));
  // A flight into a course hides the dots. Fitting a cluster keeps them.
  const fl = atlas.anim?.flight;
  if (fl) {
    if (fl.dir === 'down') a *= 1 - Math.min(1, flightProgress(fl, now) / fl.uPan);
  } else if (atlas.anim?.onDone && atlas.anim.toZoom > atlas.anim.fromZoom + 0.2) {
    const u = Math.min(1, (now - atlas.anim.t0) / atlas.anim.dur);
    a *= 1 - atlasZoomProgress(u, atlas.anim.fromZoom, atlas.anim.toZoom);
  }
  return a;
}

function activateAtlasPin(pin) {
  if (pin?.places) {
    activateCluster(pin);
    return;
  }
  if (!pin?.presets?.length) return;
  if (atlas.selectedKey === pin.key) {
    diveToPreset(pin.presets[0]);
    return;
  }
  showAtlasCountry(pin);
}

function hitAtlasPin(sx, sy) {
  let best = null;
  let bestD = atlas.usedTouch ? ATLAS_HIT_R_TOUCH : ATLAS_HIT_R;
  const now = performance.now();
  if (atlas.globe !== false) {
    const clusters = atlas.clusters?.length ? atlas.clusters : atlasMarkerClusters();
    clusters.forEach((cluster, i) => {
      if (pinOpacity({ key: clusterKey(cluster) }, i, now) < 0.4) return;
      const p = projectLatLng(cluster.lat, cluster.lng, atlas.view, canvas.width, canvas.height);
      if (!p.front) return;
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < bestD) {
        best = cluster;
        bestD = d;
      }
    });
    return best;
  }
  atlas.pins.forEach((pin, i) => {
    if (pinOpacity(pin, i, now) < 0.4) return;
    const p = atlasLatLngToScreen(pin.lat, pin.lng, atlas.view);
    const d = Math.hypot(p.x - sx, p.y - sy);
    if (d < bestD) {
      best = pin;
      bestD = d;
    }
  });
  return best;
}

function atlasPinsInteractive() {
  if (atlas.anim?.flight) return false;
  if (atlas.anim && atlas.anim.toZoom < atlas.anim.fromZoom - 0.2) return false;
  return atlas.pins.some((pin, i) => pinOpacity(pin, i, performance.now()) >= 0.4);
}

function atlasChromeTarget(el) {
  return !!(el && el.closest && el.closest('#atlasCard, #atlasLayouts, #atlasLayoutsBtn, #atlasEmpty, #atlasConfirm, #atlasRace, #atlasPublish'));
}

function resetAtlasPointers() {
  atlas.pointers.clear();
  atlas.grab = null;
  atlas.multiTouch = false;
  atlas.tap = null;
}

function atlasPointerCenterAndDist() {
  const pts = [...atlas.pointers.values()];
  if (pts.length < 2) return { dist: 0, x: 0, y: 0 };
  const a = pts[0], b = pts[1];
  return {
    dist: Math.hypot(a.x - b.x, a.y - b.y),
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2
  };
}

// Globe gestures work like Google Earth. One finger holds the ground point
// it went down on under it. Two fingers hold the point between them, so they
// pan and zoom at once. Whenever a finger lands or lifts, the gesture starts
// again from where things are, so going from two fingers to one keeps
// panning instead of stopping.
function atlasContactsBitmap() {
  return [...atlas.pointers.values()].slice(0, 2).map(p => atlasBitmapPoint(p.x, p.y));
}

function atlasGrabStart() {
  atlas.grab = null;
  if (atlas.globe === false) return;
  const pts = atlasContactsBitmap();
  if (!pts.length) return;
  const w = canvas.width, h = canvas.height;
  if (pts.length === 1) {
    const p = pts[0];
    atlas.grab = { n: 1, anchor: unprojectLatLng(p.x, p.y, atlas.view, w, h), last: p };
    atlas.dragTrail = [p];
    return;
  }
  const [a, b] = pts;
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  atlas.grab = {
    n: 2,
    anchor: unprojectLatLng(c.x, c.y, atlas.view, w, h),
    last: c,
    dist0: Math.max(8, Math.hypot(a.x - b.x, a.y - b.y)),
    zoom0: atlas.view.zoom,
    lat0: atlas.view.lat
  };
  atlas.dragTrail = [];
}

// Hold `anchor` under screen point p at this zoom. Off the earth, or when the
// point cannot follow (it would have to come round from behind), turn the
// earth by the finger's movement instead and pick up a new anchor.
function atlasHoldGround(g, p, zoom) {
  const w = canvas.width, h = canvas.height;
  if (g.anchor) {
    const r = placeAt(atlas.view, g.anchor, p.x, p.y, zoom, w, h);
    if (r.err < 3) {
      atlas.view = r.view;
      return;
    }
  }
  let v = zoom === atlas.view.zoom ? atlas.view : zoomAbout(atlas.view, p.x, p.y, zoom, w, h);
  v = dragView(v, p.x - g.last.x, p.y - g.last.y, h);
  atlas.view = v;
  g.anchor = unprojectLatLng(p.x, p.y, v, w, h);
}

function atlasGrabMove() {
  const g = atlas.grab;
  if (!g) return;
  const pts = atlasContactsBitmap();
  if (pts.length !== g.n) {
    atlasGrabStart();
    return;
  }
  atlas.anim = null;
  atlas.spin = null;
  if (g.n === 1) {
    const p = pts[0];
    atlasHoldGround(g, p, atlas.view.zoom);
    g.last = p;
    atlas.dragTrail.push(p);
    const cutoff = performance.now() - 140;
    atlas.dragTrail = atlas.dragTrail.filter(s => s.t >= cutoff);
    return;
  }
  const [a, b] = pts;
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: performance.now() };
  const dist = Math.max(8, Math.hypot(a.x - b.x, a.y - b.y));
  // Spread (pinch out) zooms in, a pinch zooms out. The zoom is a height,
  // fixed when the fingers landed, so panning north mid-pinch does not drift.
  const zoom = zoomAtLat(g.zoom0 + Math.log2(dist / g.dist0), g.lat0, atlas.view.lat);
  atlasHoldGround(g, c, zoom);
  g.last = c;
}

function closeAtlasCards() {
  atlas.selectedKey = null;
  atlasEls.card.classList.remove('open');
  atlasEls.layouts.classList.remove('open');
  atlasEls.card.innerHTML = '';
  atlasEls.layouts.innerHTML = '';
}

function renderAtlasTrackList(host, title, flag, presets) {
  const tracks = presets.map(p =>
    `<button type="button" data-track-id="${escAtlas(p.id)}">${escAtlas(p.name || 'Untitled')}</button>`
  ).join('');
  host.innerHTML =
    `<div class="atlas-card-head">` +
    (flag ? `<span class="atlas-flag">${flag}</span>` : '') +
    `<span>${escAtlas(title)}</span></div>` +
    `<div class="atlas-card-list">${tracks}</div>`;
  host.classList.add('open');
}

function showAtlasCountry(pin) {
  atlas.selectedKey = pin.key;
  atlasEls.layouts.classList.remove('open');
  renderAtlasTrackList(atlasEls.card, pin.name, pin.flag, pin.presets);
}

function showAtlasLayouts() {
  atlas.selectedKey = '__layouts__';
  atlasEls.card.classList.remove('open');
  renderAtlasTrackList(atlasEls.layouts, 'Layouts', '', atlas.layouts);
}

function refreshAtlasChrome() {
  const { pins, layouts } = buildAtlasPins();
  atlas.pins = pins;
  atlas.layouts = layouts;
  const empty = !pins.length && !layouts.length;
  atlasEls.empty.classList.toggle('open', empty && libraryLoaded);
  atlasEls.layoutsBtn.classList.toggle('show', layouts.length > 0 && !empty);
  if (atlas.selectedKey === '__layouts__') {
    if (layouts.length) showAtlasLayouts();
    else closeAtlasCards();
  } else if (atlas.selectedKey) {
    const pin = pins.find(p => p.key === atlas.selectedKey);
    if (pin) showAtlasCountry(pin);
    else if (!String(atlas.selectedKey).includes('|')) closeAtlasCards();
  }
}

function setRideHudOpacity(a) {
  const v = Math.max(0, Math.min(1, a));
  const events = v >= 0.99 ? '' : 'none';
  rideHudEls.forEach(el => {
    el.style.opacity = String(v);
    el.style.pointerEvents = events;
  });
}

function rideOverlayEase(t) {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function startRideReveal() {
  rideConcealDone = null;
  rideIntroRiderOn = false;
  rideOverlay = 1;
  rideOverlayFrom = 1;
  rideOverlayTo = 1;
  rideOverlayT0 = 0;
  rideOverlayPending = false;
  rideIntroActive = true;
  rideIntroPending = true;
  rideIntroT0 = 0;
  rideIntroFrame = null;
  introCamBack = 0;
  courseTour = null;
  const mark = courseMark(currentTrackKey, currentTrack);
  const hasPath = trackHasPath(currentTrack);
  if (hasPath) showOwnPath();
  // Whoever is drawing the course knows it.
  tourWanted = hasPath && currentTrackKey !== 'draft' && !recordLineId && !courseSeen(localStorage, mark);
  setRideHudOpacity(0);
}

function startRideConceal(onDone) {
  courseTour = null;
  tourWanted = false;
  rideIntroActive = false;
  rideIntroPending = false;
  rideIntroT0 = 0;
  rideIntroFrame = null;
  introCamBack = 0;
  rideConcealDone = onDone || null;
  if (rideOverlay <= 0.001) {
    rideOverlay = 0;
    rideOverlayFrom = 0;
    rideOverlayTo = 0;
    rideOverlayT0 = 0;
    rideOverlayPending = false;
    setRideHudOpacity(0);
    if (onDone) onDone();
    return;
  }
  rideOverlayFrom = rideOverlay;
  rideOverlayTo = 0;
  rideOverlayPending = true;
  rideOverlayT0 = 0;
}

function stepRideOverlay(now) {
  if (rideOverlayPending) {
    rideOverlayPending = false;
    rideOverlayT0 = now;
    rideOverlay = rideOverlayFrom;
    setRideHudOpacity(rideOverlay);
    return rideOverlay;
  }
  if (!rideOverlayT0) {
    rideOverlay = rideOverlayTo;
    return rideOverlay;
  }
  const t = (now - rideOverlayT0) / RIDE_REVEAL_MS;
  if (t <= 0) {
    rideOverlay = rideOverlayFrom;
    setRideHudOpacity(rideOverlay);
    return rideOverlay;
  }
  if (t >= 1) {
    rideOverlay = rideOverlayTo;
    rideOverlayT0 = 0;
    setRideHudOpacity(rideOverlay);
    const done = rideConcealDone;
    rideConcealDone = null;
    if (done) done();
    return rideOverlay;
  }
  const e = rideOverlayEase(t);
  rideOverlay = rideOverlayFrom + (rideOverlayTo - rideOverlayFrom) * e;
  setRideHudOpacity(rideOverlay);
  return rideOverlay;
}

function stepRideIntro(now) {
  if (!rideIntroActive) return;
  // The course fades in once the camera has landed, not on the way down.
  if (camFlight) return;
  if (rideIntroPending) {
    rideIntroPending = false;
    rideIntroT0 = now;
  }
}

/** Leave the flight along the path: the course is all there, and the camera goes to the board. */
function endRideTour() {
  if (courseTour || tourWanted) rememberSeen(localStorage, courseMark(currentTrackKey, currentTrack));
  courseTour = null;
  tourWanted = false;
  rideIntroActive = false;
  rideIntroFrame = null;
  setRideHudOpacity(1);
}

function introFadeAt(ageMs, startMs) {
  const u = Math.max(0, Math.min(1, (ageMs - startMs) / RIDE_REVEAL_MS));
  return rideOverlayEase(u);
}

function turnBuoysInOrder() {
  return buoys
    .filter(b => b.turnIndex != null)
    .sort((a, b) => a.turnIndex - b.turnIndex);
}

/** The path of the course being ridden, its own or that of the same layout elsewhere. */
let coursePathOf = { track: null, shared: -1, lines: [] };
function coursePath(track) {
  const shared = globalTrackPresets();
  if (coursePathOf.track !== track || coursePathOf.shared !== shared.length || track?.racingLines?.length) {
    coursePathOf = { track, shared: shared.length, lines: pathLines(track, shared.map(p => p.track)) };
  }
  return coursePathOf.lines;
}

// The short flight along the path (pathTour.js): { line, plan, s }, seconds into it.
let courseTour = null;
let tourWanted = false;

function beginTour() {
  tourWanted = false;
  const all = coursePath(currentTrack).filter(l => l.points?.length >= 2);
  const shown = all.filter(l => l.visible !== false);
  const line = shown.find(l => l.chase) || shown[0] || all[0];
  const k = pixelsPerMeter();
  const plan = line && planTour(racingLinePixelPath(line.points).map(p => ({ x: p.x / k, y: p.y / k })));
  if (!plan) return;
  courseTour = { line, plan, s: 0 };
  zoomStopIndex = 0;
  // What is left of a swipe on the map or round the board would end it at once.
  touchView.stop();
  padCamVel.orbit = padCamVel.climb = padCamVel.zoom = 0;
}

/** Riding ends the flight: a thumb on the control, a trigger, the stick or a key. */
function riderTakesOver() {
  const pad = racingPad();
  return lapActive || !!touchDrive.at || pad.throttle > 0.05 || pad.steerOn || pad.rail ||
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some(k => keys[k]);
}

/** Where the camera is over and looks on the flight, or null when there is none. */
function tourFocus() {
  if (!courseTour) return null;
  const k = pixelsPerMeter();
  // It follows by that much later, so it is asked for that much ahead.
  const at = courseTour.plan.camera(courseTour.s + INTRO_LINE_CAM_TAU);
  return { x: at.x * k, y: at.y * k, heading: at.heading };
}

/** "Show me the course": the same flight again, from wherever the board is. */
function showCourse() {
  if (atlas.open || camFlight || lapActive || boardSetup.open || !trackHasPath(currentTrack)) return;
  if (ghostReplay) setGhostReplay(false);
  rideIntroRiderOn = true;
  rideIntroActive = true;
  rideIntroPending = false;
  courseTour = null;
  introCamBack = 0;
  beginTour();
  // All of the course is there already, so nothing has to fade in.
  rideIntroT0 = -1e6;
}

function getRideIntro(now, dt) {
  if (!rideIntroActive) return null;
  if (!rideIntroT0) {
    return {
      gates: 0,
      turnFade: () => 0,
      turns: [],
      markers: 0,
      rider: rideIntroRiderOn ? 1 : 0,
      hud: 0
    };
  }
  const age = now - rideIntroT0;
  const turns = turnBuoysInOrder();
  const gates = introFadeAt(age, 0);
  const turnStart = RIDE_REVEAL_MS;
  const turnFade = i => introFadeAt(age, turnStart + i * INTRO_STAGGER_MS);
  const lastTurnStart = turns.length
    ? turnStart + (turns.length - 1) * INTRO_STAGGER_MS
    : 0;
  const markersStart = turns.length ? lastTurnStart + RIDE_REVEAL_MS : turnStart;
  const markers = introFadeAt(age, markersStart);
  const rider = rideIntroRiderOn ? 1 : markers;
  if (gates >= 1 && markers >= 1) {
    if (tourWanted && !riderTakesOver()) beginTour();
    else if (courseTour && !boardSetup.open && !signIn.open) courseTour.s += dt;
    if (!courseTour || courseTour.s >= courseTour.plan.seconds || riderTakesOver()) {
      endRideTour();
      return null;
    }
  }
  return { gates, turnFade, turns, markers, rider, hud: markers };
}

function setAtlasOpen(on) {
  if (!on) cancelFirstRide();
  atlas.open = on;
  atlas.padTarget = null;
  mapMotion.reset();
  document.body.classList.toggle('atlas-open', on);
  if (on) setGhostCustomizeOpen(false);
  canvas.style.cursor = '';
  if (atlasEls.hud) atlasEls.hud.style.cursor = '';
  if (atlasEls.hint) {
    atlasEls.hint.title = on ? 'Return to current course (T)' : 'World map (T)';
  }
  resetAtlasPointers();
  if (on) {
    setRideHudOpacity(0);
    return;
  }
  startHold = false; // Leaving the map is a choice of where to ride.
  atlas.anim = null;
  atlas.hoverKey = null;
  atlas.concealing = false;
  closeAtlasCards();
  atlasEls.empty.classList.remove('open');
  atlasEls.layoutsBtn.classList.remove('show');
  atlasEls.confirm.classList.remove('open');
  hideAtlasRace();
  startRideReveal();
  if (rideSimPaused && !lapActive) resumeRideSim({ music: false });
}

function pauseRideSim() {
  if (!rideSimPaused) {
    rideSimPaused = true;
    rideSimPauseAt = performance.now();
  }
  AudioManager.pauseMusic();
  AudioManager.pauseWind();
}

function resumeRideSim({ music = true } = {}) {
  if (rideSimPaused && rideSimPauseAt) {
    const held = performance.now() - rideSimPauseAt;
    if (lapActive && lapStartTime) lapStartTime += held;
    if (ghostPreviewStart) ghostPreviewStart += held;
  }
  rideSimPaused = false;
  rideSimPauseAt = 0;
  if (music) AudioManager.resumeMusic();
  else AudioManager.stopSound(AudioManager.musicId); // The lap was left.
}

function showAtlasConfirm() {
  atlasEls.confirm.classList.add('open');
  pauseRideSim();
}

function hideAtlasConfirm() {
  atlasEls.confirm.classList.remove('open');
}

function keepRacingFromAtlasConfirm() {
  hideAtlasConfirm();
  resumeRideSim({ music: true });
}

// --- One camera from orbit to chase ---
//
// The globe and the ride share one number: ground metres per screen pixel at
// the middle of the screen. A flight eases its logarithm from start to end on
// one curve. Above the seam the globe draws it; below the seam the ride
// camera does. At the seam the ride camera looks straight down at a view
// SEAM_VIEW_M across, where the earth is flat to well under a metre, so the
// two renderers draw the same picture and the hand-over is not a cut.
// Below the seam the ride camera tips forward and turns to the board's
// heading as it comes down, and ends exactly on the chase pose.
const SEAM_VIEW_M = 5000;
const SHORE_FADE_FROM_M = 1200;
const SHORE_FADE_TO_M = 3000;
const FLIGHT_MS_PER_E = 600;
const FLIGHT_MIN_MS = 2600;
const FLIGHT_MAX_MS = 8000;
const FIRST_RIDE_FLIGHT_MS = 12000;
const EARTH_CIRCUMFERENCE_M = 40075016.686;
// The globe asks whether to race the nearest course once its view is this
// many metres from the middle to the nearest edge.
const ATLAS_RACE_RADIUS_M = 5000;

function globeMpp(view) {
  return Math.cos(view.lat * Math.PI / 180) * EARTH_CIRCUMFERENCE_M / (256 * 2 ** view.zoom);
}

function globeZoomForMpp(lat, mpp) {
  const c = Math.max(0.05, Math.cos(lat * Math.PI / 180));
  return Math.log2(c * EARTH_CIRCUMFERENCE_M / (256 * Math.max(1e-6, mpp)));
}

function seamMpp() {
  return SEAM_VIEW_M / Math.max(1, Math.min(canvas.width, canvas.height));
}

function smoothUnit(t) {
  const u = Math.max(0, Math.min(1, t));
  return u * u * (3 - 2 * u);
}

function newFlight(m0, m1, extra) {
  const lnM0 = Math.log(m0);
  const lnM1 = Math.log(m1);
  const dur = Math.max(FLIGHT_MIN_MS, Math.min(FLIGHT_MAX_MS, Math.abs(lnM1 - lnM0) * FLIGHT_MS_PER_E));
  return { lnM0, lnM1, t0: performance.now(), dur, ...extra };
}

// Sine in-out: moves visibly from the first frames after a click or T, and
// still starts and stops without a jerk. A cubic sat still for a second.
function flightEase(u) {
  return (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, u)))) / 2;
}

function flightProgress(fl, now) {
  const elapsed = fl.introMs ?? (now - fl.t0);
  return Math.max(0, Math.min(1, elapsed / fl.dur));
}

function flightAt(fl, now) {
  const u = flightProgress(fl, now);
  const e = flightEase(u);
  return { u, m: Math.exp(fl.lnM0 + (fl.lnM1 - fl.lnM0) * e) };
}

/** Time (0..1) at which the flight reaches ln(metres per pixel) `lnM`. */
function flightUAt(fl, lnM) {
  const span = fl.lnM1 - fl.lnM0;
  if (Math.abs(span) < 1e-6) return 0;
  const target = Math.max(0, Math.min(1, (lnM - fl.lnM0) / span));
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (flightEase(mid) < target) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Ask for every globe tile `view` draws, ahead of the map they are for. */
function requestGlobeTiles(view) {
  for (const t of tilesForView(view, canvas.width, canvas.height)) {
    requestGeoTile(t.z, t.x, t.y, t.z <= 2 ? -3 : -2);
  }
}

/**
 * The globe can take over from the ride once the whole-earth layer and most
 * of the sharp tiles for this view are in. Until then it would draw a dark
 * screen, so the ride keeps the picture a little longer.
 */
function globeTilesReady(view) {
  let shell = true;
  let sharp = 0;
  let sharpOk = 0;
  for (const t of tilesForView(view, canvas.width, canvas.height)) {
    const ok = geoTileCache.get(geoTileKey(t.z, t.x, t.y))?.status === 'ok';
    if (t.z <= 2) shell = shell && ok;
    else {
      sharp++;
      if (ok) sharpOk++;
    }
  }
  return shell && (sharp === 0 || sharpOk >= sharp * 0.6);
}

function riderLatLng() {
  if (!hasGeo(currentTrack) || !geoCanvasTransform) return null;
  const m = pixelToTrackMeters(pos.x, pos.y);
  return metersToLatLng(currentTrack.geo, m.x, m.y);
}

/** Where a flight down ends: the chase pose, as metres per screen pixel. */
function chaseEndMpp(select, key) {
  if (!select) return currentChasePose().distance / (lensPx() * pixelsPerMeter());
  // A new course starts at rest with the board on the water.
  const f = lensAt(canvas.height || 1, canvas.width, LENS_WISH, LENS);
  return chaseFraming(0, 1, chaseFor(!!trackSurfSpot(trackConfigs[key])), 0, f / focalLength(canvas.height || 1, canvas.width)).distance / f;
}

/** Fly the globe down to `look` and on into chase. `select` loads `key` at the seam. */
function startDive({ key, look, select, intro = false }) {
  resetAtlasPointers();
  closeAtlasCards();
  hideAtlasRace();
  const seam = seamMpp();
  const fl = newFlight(globeMpp(atlas.view), chaseEndMpp(select, key), {
    dir: 'down',
    key,
    select,
    look,
    fromLat: atlas.view.lat,
    fromLng: atlas.view.lng,
    lnSeam: Math.log(seam)
  });
  if (intro) {
    fl.dur = FIRST_RIDE_FLIGHT_MS;
    fl.introMs = 0;
  }
  // The pan is done well before the seam, so the course is centred while
  // the zoom is still far out and the last part is straight down.
  fl.uPan = fl.lnM0 > fl.lnSeam + 0.2
    ? Math.max(0.15, flightUAt(fl, fl.lnM0 - 0.7 * (fl.lnM0 - fl.lnSeam)))
    : 0.25;
  atlas.spin = null;
  atlas.anim = {
    flight: fl,
    firstRide: intro,
    t0: fl.t0,
    dur: fl.dur,
    fromZoom: atlas.view.zoom,
    toZoom: globeZoomForMpp(look.lat, seam),
    onDone: null
  };
  prefetchAtlasStops(look.lat, look.lng, atlas.view.zoom, atlas.anim.toZoom);
}

/** Globe part of a flight. Hands over to the ride camera at the seam. */
function stepAtlasFlight(now) {
  const fl = atlas.anim.flight;
  const { u, m } = flightAt(fl, now);
  if (fl.dir === 'up') {
    atlas.view = { lat: fl.look.lat, lng: fl.look.lng, zoom: globeZoomForMpp(fl.look.lat, m) };
    if (u >= 1) atlas.anim = null;
    return;
  }
  const P = atlasEaseInOut(Math.min(1, u / fl.uPan));
  const lat = fl.fromLat + (fl.look.lat - fl.fromLat) * P;
  const lng = lerpLng(fl.fromLng, fl.look.lng, P);
  atlas.view = { lat, lng, zoom: globeZoomForMpp(lat, m) };
  if (P >= 1 && (Math.log(m) <= fl.lnSeam || u >= 1)) landFlight(fl, m);
}

function landFlight(fl, m) {
  if (fl.select) selectTrack(fl.key);
  zoomStopIndex = 0;
  camFlight = {
    ...fl,
    lnSeam: Math.log(m),
    look0: { x: pos.x, y: pos.y }
  };
  setAtlasOpen(false);
  rideIntroRiderOn = true;
  stepRideFlight();
}

/** Leave the ride for the globe: rise from wherever the camera is. */
function startLift() {
  const look = riderLatLng();
  if (!look) return false;
  const h = canvas.height || 1;
  const f = lensPx();
  const ppm = pixelsPerMeter();
  const cam = viewCamera();
  const seam = seamMpp();
  const world = globeMpp({ lat: look.lat, zoom: farthestZoom(look.lat, h) });
  camFlight = newFlight(cam.D / (f * ppm), world, {
    dir: 'up',
    lnSeam: Math.log(seam),
    p0: { lx: cam.lx, ly: cam.ly, pitch: viewPitch, bearing: viewBearing }
  });
  // The course and the HUD fade as the camera rises.
  startRideConceal();
  const seamZoom = globeZoomForMpp(look.lat, seam);
  camFlight.seamView = { lat: look.lat, lng: look.lng, zoom: seamZoom };
  requestGlobeTiles(camFlight.seamView);
  prefetchAtlasStops(look.lat, look.lng, seamZoom, farthestZoom(look.lat, h));
  return true;
}

function liftToGlobe(m) {
  const fl = camFlight;
  camFlight = null;
  const look = riderLatLng() || { lat: ATLAS_WORLD.lat, lng: ATLAS_WORLD.lng };
  refreshAtlasChrome();
  atlas.view = { lat: look.lat, lng: look.lng, zoom: globeZoomForMpp(look.lat, m) };
  atlas.openedAt = performance.now();
  atlas.spin = null;
  atlas.anim = {
    flight: { ...fl, look },
    t0: fl.t0,
    dur: fl.dur,
    fromZoom: atlas.view.zoom,
    toZoom: farthestZoom(look.lat, canvas.height || 1),
    onDone: null
  };
  setAtlasOpen(true);
}

/** Ride part of a flight. Called in place of the follow camera. */
function stepRideFlight() {
  const fl = camFlight;
  const w = canvas.width;
  const h = canvas.height;
  if (!fl || !w || !h) return;
  const { u, m } = flightAt(fl, performance.now());
  const ppm = pixelsPerMeter();
  const f = lensPx();
  let D = m * f * ppm;
  let pitch;
  let bearing;
  let lx;
  let ly;
  let pRef;
  let done = false;
  if (fl.dir === 'down') {
    const span = fl.lnSeam - fl.lnM1;
    const v = span > 0.05 ? Math.max(0, Math.min(1, (fl.lnSeam - Math.log(m)) / span)) : u;
    // 0 straight down at the seam, 1 on the chase pose.
    const k = smoothUnit((v - 0.1) / 0.9);
    const pose = currentChasePose();
    // Land on the live pose even if it moved since the flight was planned.
    D *= Math.pow(pose.distance / (Math.exp(fl.lnM1) * f * ppm), k);
    pitch = pose.pitch * k;
    const landHd = heading + chaseOrbit();
    bearing = FLAT_BEARING + angleDelta(FLAT_BEARING, landHd) * k;
    const ahead = Math.max(0, D * Math.sin(pitch) - pose.behindM * ppm);
    const mid = boardMiddle(pos.x, pos.y, heading);
    const cx = mid.x + Math.cos(landHd) * ahead;
    const cy = mid.y + Math.sin(landHd) * ahead;
    lx = fl.look0.x + (cx - fl.look0.x) * k;
    ly = fl.look0.y + (cy - fl.look0.y) * k;
    pRef = pose.pitch;
    done = u >= 1;
  } else {
    const span = fl.lnSeam - fl.lnM0;
    const v = span > 0.05 ? Math.max(0, Math.min(1, (Math.log(m) - fl.lnM0) / span)) : Math.min(1, u * 4);
    // 0 on the starting pose, 1 straight down over the board at the seam.
    const k = smoothUnit(v / 0.85);
    pitch = fl.p0.pitch * (1 - k);
    bearing = fl.p0.bearing + angleDelta(fl.p0.bearing, FLAT_BEARING) * k;
    lx = fl.p0.lx + (pos.x - fl.p0.lx) * k;
    ly = fl.p0.ly + (pos.y - fl.p0.ly) * k;
    pRef = fl.p0.pitch;
    // Past the seam the ride keeps drawing (straight down, still rising)
    // until the globe has its tiles, for up to four times the seam height.
    const ready = globeTilesReady(fl.seamView) || Math.log(m) >= fl.lnSeam + Math.log(4);
    if (k >= 1 && ((Math.log(m) >= fl.lnSeam - 0.02 && ready) || u >= 1)) {
      pitch = 0;
      bearing = FLAT_BEARING;
      done = true;
    }
  }
  // Flat views draw at scale f / D; the chase view at 1. Move between them
  // with the tilt, so markers keep their size through the change.
  const sExp = pRef > 1e-3 ? Math.max(0, Math.min(1, 1 - pitch / pRef)) : 1;
  const s = Math.pow(Math.min(1, f / D), sExp);
  followCam.scale = s;
  followCam.tx = w / 2 - lx * s;
  followCam.ty = h / 2 - ly * s;
  viewPitch = pitch;
  viewDistance = D;
  viewBearing = bearing;
  resetHeadTilt();
  if (!done) return;
  if (fl.dir === 'down') {
    camFlight = null;
  } else {
    liftToGlobe(m);
  }
}

function openAtlas({ immediate } = {}) {
  if (atlas.open || atlas.concealing || camFlight) return;
  hideAtlasConfirm();
  // Nothing has been drawn yet while the start waits, so there is no ride to rise from.
  if (!immediate && !startHold && startLift()) return;
  refreshAtlasChrome();
  atlas.view = { ...ATLAS_WORLD };
  atlas.openedAt = performance.now() - ATLAS_TRANSITION_MS;
  rideOverlay = 0;
  rideOverlayFrom = 0;
  rideOverlayTo = 0;
  rideOverlayT0 = 0;
  rideConcealDone = null;
  setRideHudOpacity(0);
  setAtlasOpen(true);
}

function closeAtlas() {
  if (!atlas.open) return;
  hideAtlasConfirm();
  closeAtlasCards();
  resetAtlasPointers();
  hideAtlasRace();
  const look = riderLatLng();
  if (!look) {
    setAtlasOpen(false);
    return;
  }
  startDive({ key: currentTrackKey, look, select: false });
}

function requestAtlas() {
  if (atlas.concealing || camFlight) return;
  if (atlas.open) {
    closeAtlas();
    return;
  }
  if (lapActive) {
    showAtlasConfirm();
    return;
  }
  openAtlas();
}

function diveToPreset(preset, { intro = false } = {}) {
  if (!preset?.track) return;
  resetAtlasPointers();
  const key = savedTrackKey(preset.id);
  registerCustomTrack(key, trackFromPreset(preset));
  closeAtlasCards();
  const track = trackConfigs[key] || trackFromPreset(preset);
  const look = atlasRideLookLatLng(track) || presetGeoLatLng(preset);
  if (!look) {
    selectTrack(key);
    setAtlasOpen(false);
    return;
  }
  startDive({ key, look, select: true, intro });
}

// --- "Race this course?" once the globe is close to one ---
function nearestAtlasPreset(view, withinM) {
  let best = null;
  let bestD = withinM;
  for (const place of atlasPlaces()) {
    const d = haversineMeters(place, view);
    if (d < bestD) {
      bestD = d;
      best = place.preset;
    }
  }
  return best;
}

function showAtlasRace(preset) {
  const el = atlasEls.race;
  if (!el) return;
  if (atlas.raceOffer?.id !== preset.id) {
    const text = document.getElementById('atlasRaceText');
    if (text) text.textContent = `Race ${preset.name || 'this course'}?`;
  }
  atlas.raceOffer = preset;
  el.classList.add('open');
}

function hideAtlasRace() {
  atlas.raceOffer = null;
  atlasEls.race?.classList.remove('open');
}

function updateAtlasRaceOffer() {
  if (!atlasEls.race) return;
  const radius = Math.min(canvas.width, canvas.height) * globeMpp(atlas.view) / 2;
  // Zooming back out clears a "not now", so coming in again asks again.
  if (radius > ATLAS_RACE_RADIUS_M * 2) atlas.raceDismissed = null;
  const busy = atlas.anim || atlas.selectedKey || atlasEls.layouts.classList.contains('open');
  if (busy || radius > ATLAS_RACE_RADIUS_M * (atlas.raceOffer ? 1.2 : 1)) {
    if (atlas.raceOffer) hideAtlasRace();
    return;
  }
  const preset = nearestAtlasPreset(atlas.view, radius * 1.5);
  if (!preset || preset.id === atlas.raceDismissed) {
    if (atlas.raceOffer) hideAtlasRace();
    return;
  }
  if (atlas.raceOffer?.id !== preset.id) showAtlasRace(preset);
}

function stepAtlasSpin(now) {
  if (!atlas.spin || atlas.anim || atlas.globe === false) return;
  const prev = atlas.spin.t || now;
  atlas.spin.t = now;
  const dt = Math.min(0.05, Math.max(0, (now - prev) / 1000));
  if (!(dt > 0)) return;
  const step = coastView(atlas.view, atlas.spin, dt, canvas.height);
  atlas.view = step.view;
  atlas.spin.vx = step.vel.vx;
  atlas.spin.vy = step.vel.vy;
  if (Math.hypot(atlas.spin.vx, atlas.spin.vy) < 12) atlas.spin = null;
}

function stepAtlas(now) {
  if (!atlas.anim) {
    stepAtlasSpin(now);
    return;
  }
  if (atlas.anim.flight) {
    stepAtlasFlight(now);
    return;
  }
  const u = Math.min(1, (now - atlas.anim.t0) / atlas.anim.dur);
  const e = atlasZoomProgress(u, atlas.anim.fromZoom, atlas.anim.toZoom);
  const zoom = atlasLogLerp(atlas.anim.fromZoom, atlas.anim.toZoom, e);
  if (Number.isFinite(atlas.anim.fromLat)) {
    atlas.view = {
      lat: atlas.anim.fromLat + (atlas.anim.lat - atlas.anim.fromLat) * e,
      lng: lerpLng(atlas.anim.fromLng, atlas.anim.lng, e),
      zoom
    };
  } else {
    const sx = atlas.anim.fromScreen.x + (atlas.anim.toScreen.x - atlas.anim.fromScreen.x) * e;
    const sy = atlas.anim.fromScreen.y + (atlas.anim.toScreen.y - atlas.anim.fromScreen.y) * e;
    atlas.view = atlasViewLookingAt(atlas.anim.lat, atlas.anim.lng, zoom, sx, sy);
  }
  if (u >= 1) {
    const done = atlas.anim.onDone;
    atlas.anim = null;
    if (done) done();
  }
}

function atlasLayerRect(lat, lng, viewZoom, z) {
  const scale = Math.pow(2, viewZoom - z);
  const tileSize = 256 * scale;
  const center = latLngToWorldPx(lat, lng, z);
  const ox = canvas.width / 2 - center.x * scale;
  const oy = canvas.height / 2 - center.y * scale;
  const n = 1 << z;
  return {
    z, scale, tileSize, ox, oy, n,
    tx0: Math.floor(-ox / tileSize) - 1,
    ty0: Math.max(0, Math.floor(-oy / tileSize) - 1),
    tx1: Math.ceil((canvas.width - ox) / tileSize) + 1,
    ty1: Math.min(n - 1, Math.ceil((canvas.height - oy) / tileSize) + 1)
  };
}

function atlasLayerTileCount(r) {
  return (r.tx1 - r.tx0 + 1) * (r.ty1 - r.ty0 + 1);
}

function atlasStopsInRange(fromZoom, toZoom) {
  const lo = Math.min(fromZoom, toZoom) - 1;
  const hi = Math.max(fromZoom, toZoom) + 1;
  const stops = ATLAS_ZOOM_STOPS.filter(z => z >= lo && z <= hi);
  const dest = Math.max(fromZoom, toZoom);
  if (dest >= 11) {
    const z0 = Math.max(12, Math.min(19, Math.floor(dest)));
    const z1 = Math.max(12, Math.min(19, Math.round(dest)));
    [z0, z1].forEach(z => {
      if (!stops.includes(z)) stops.push(z);
    });
  }
  stops.sort((a, b) => a - b);
  return stops;
}

function forEachAtlasLayerTile(r, fn) {
  for (let ty = r.ty0; ty <= r.ty1; ty++) {
    for (let tx = r.tx0; tx <= r.tx1; tx++) {
      fn(wrapTileX(tx, r.z), ty, tx);
    }
  }
}

function prefetchAtlasStops(lat, lng, fromZoom, toZoom) {
  const stops = atlasStopsInRange(fromZoom, toZoom).slice();
  stops.sort((a, b) => {
    const pa = Math.min(Math.abs(a - fromZoom), Math.abs(a - toZoom) * 0.35);
    const pb = Math.min(Math.abs(b - fromZoom), Math.abs(b - toZoom) * 0.35);
    return pa - pb;
  });
  stops.forEach((z, i) => {
    const r = atlasLayerRect(lat, lng, z, z);
    forEachAtlasLayerTile(r, (wx, ty) => {
      requestGeoTile(z, wx, ty, i);
    });
  });
}

function atlasKeepKeys(lat, lng, fromZoom, toZoom) {
  const keep = new Set();
  atlasStopsInRange(fromZoom, toZoom).forEach(z => {
    const r = atlasLayerRect(lat, lng, z, z);
    forEachAtlasLayerTile(r, (wx, ty) => {
      keep.add(geoTileKey(z, wx, ty));
    });
  });
  return keep;
}

function drawAtlasLayer(r, alpha, keep) {
  if (alpha <= 0.02) return false;
  let drawn = false;
  ctx.save();
  ctx.globalAlpha = alpha;
  forEachAtlasLayerTile(r, (wx, ty, tx) => {
    requestGeoTile(r.z, wx, ty, 0);
    const key = geoTileKey(r.z, wx, ty);
    keep.add(key);
    const e = geoTileCache.get(key);
    if (e?.status === 'ok' && e.img) {
      ctx.drawImage(
        e.img,
        r.ox + tx * r.tileSize,
        r.oy + ty * r.tileSize,
        r.tileSize,
        r.tileSize
      );
      drawn = true;
    }
  });
  ctx.restore();
  return drawn;
}

function drawWorldTiles(lat, lng, zoom) {
  const fromZ = atlas.anim ? atlas.anim.fromZoom : zoom;
  const toZ = atlas.anim ? atlas.anim.toZoom : zoom;
  const stops = atlasStopsInRange(fromZ, toZ);
  const keep = atlasKeepKeys(
    atlas.anim ? atlas.anim.lat : lat,
    atlas.anim ? atlas.anim.lng : lng,
    fromZ,
    toZ
  );

  let base = stops[0] ?? ATLAS_ZOOM_STOPS[0];
  for (const z of stops) {
    if (z > zoom + 0.05) break;
    const r = atlasLayerRect(lat, lng, zoom, z);
    if (atlasLayerTileCount(r) <= ATLAS_LAYER_TILE_MAX) base = z;
  }
  const next = stops.find(z => z > base) ?? base;

  const baseRect = atlasLayerRect(lat, lng, zoom, base);
  let drawn = drawAtlasLayer(baseRect, 1, keep);

  if (next !== base) {
    const nextRect = atlasLayerRect(lat, lng, zoom, next);
    if (atlasLayerTileCount(nextRect) <= ATLAS_LAYER_TILE_MAX) {
      const span = Math.max(0.35, next - base);
      const t = Math.max(0, Math.min(1, (zoom - base + span * 0.15) / span));
      const fade = t * t * (3 - 2 * t);
      if (drawAtlasLayer(nextRect, fade, keep)) drawn = true;
    }
  }

  pruneGeoTileCache(keep);
  updateGeoAttribution(drawn);
}

const ATLAS_CLUSTER_PX = 44;
const ATLAS_SAME_SPOT_M = 150;

function atlasPlaces() {
  const out = [];
  for (const preset of listedTrackPresets()) {
    const ll = presetGeoLatLng(preset);
    if (!ll) continue;
    out.push({ lat: ll.lat, lng: ll.lng, preset });
  }
  return out;
}

function clusterKey(cluster) {
  return cluster.places.map(p => p.preset.id).join('|');
}

function atlasMarkerClusters(places = atlasPlaces()) {
  return clusterPlaces(
    places,
    (lat, lng) => projectLatLng(lat, lng, atlas.view, canvas.width, canvas.height),
    ATLAS_CLUSTER_PX,
    ATLAS_SAME_SPOT_M
  );
}

function showClusterList(cluster) {
  const presets = cluster.places.map(p => p.preset);
  atlas.selectedKey = clusterKey(cluster);
  atlasEls.layouts.classList.remove('open');
  renderAtlasTrackList(atlasEls.card, `${presets.length} tracks`, '', presets);
}

function activateCluster(cluster) {
  if (!cluster?.places?.length) return;
  if (cluster.places.length === 1) {
    diveToPreset(cluster.places[0].preset);
    return;
  }
  const zoom = fitClusterZoom(cluster.places, canvas.width, canvas.height);
  const span = placeSpanM(cluster.places);
  if (span < ATLAS_SAME_SPOT_M || zoom < atlas.view.zoom + 0.35) {
    showClusterList(cluster);
    return;
  }
  closeAtlasCards();
  const center = atlasScreenCenter();
  startAtlasFocusAnim({
    lat: cluster.lat,
    lng: cluster.lng,
    fromZoom: atlas.view.zoom,
    toZoom: zoom,
    fromScreen: center,
    toScreen: center
  });
}

function drawAtlasMarker(x, y, r, count) {
  ctx.beginPath();
  ctx.arc(x, y, r + 6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 213, 74, 0.22)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd54a';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(0,0,0,0.45)';
  ctx.stroke();
  if (count > 1) {
    ctx.fillStyle = '#1a1404';
    ctx.font = `700 ${Math.max(10, r)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(count), x, y + 0.5);
  }
}

function drawAtlas() {
  const v = atlas.view;
  ctx.fillStyle = '#0c1a22';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const globe = renderGlobe(ctx, v, (z, x, y) => {
    requestGeoTile(z, x, y, z <= 2 ? -2 : -1);
    const e = geoTileCache.get(geoTileKey(z, x, y));
    return e?.status === 'ok' ? e.img : null;
  });
  atlas.globe = !!globe;
  // Below the farthest zoom the camera does not move. Keep the resting view
  // at that floor (the world view is set lower), so the first wheel or
  // pinch moves the earth instead of climbing out of a dead range.
  if (globe && !atlas.anim) {
    const floor = clampViewZoom(atlas.view.zoom, atlas.view.lat, canvas.height);
    if (floor !== atlas.view.zoom) atlas.view = { ...atlas.view, zoom: floor };
  }
  if (!globe) {
    drawWorldTiles(v.lat, v.lng, v.zoom);
    ctx.fillStyle = 'rgba(6,14,20,0.32)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    // The ride lays a dark wash over its water. Bring the same wash in as
    // the globe comes down, so the hand-over at the seam is not a step in
    // brightness.
    const wash = 0.32 * smoothUnit(Math.log(16 * seamMpp() / globeMpp(v)) / Math.log(16));
    if (wash > 0.001) {
      ctx.fillStyle = `rgba(6,14,20,${wash})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    updateGeoAttribution(true);
    const keep = new Set(
      tilesForView(v, canvas.width, canvas.height).map(t => geoTileKey(t.z, t.x, t.y))
    );
    pruneGeoTileCache(keep);
  }

  const now = performance.now();
  const currentId = currentTrackKey.startsWith('saved_') ? currentTrackKey.slice('saved_'.length) : null;
  if (globe) {
    updateAtlasRaceOffer();
    const places = atlasPlaces();
    atlas.clusters = atlasMarkerClusters(places);
    // Keep Cross tied to the last drawn target, even while the stick moves.
    atlas.padTarget = padConnected && !atlas.anim && !atlas.selectedKey
      ? atlas.raceOffer || nearestVisiblePlace(places, v, canvas.width, canvas.height)?.preset
      : null;
    atlas.clusters.forEach((cluster, i) => {
      const screen = projectLatLng(cluster.lat, cluster.lng, v, canvas.width, canvas.height);
      if (!screen.front) return;
      const key = clusterKey(cluster);
      const a = pinOpacity({ key }, i, now);
      if (a <= 0) return;
      const selected = atlas.selectedKey === key || atlas.hoverKey === key;
      const here = cluster.places.some(p => p.preset.id === currentId);
      const pulse = here ? 1 + 0.18 * Math.sin(now / 280) : 1;
      const count = cluster.places.length;
      const r = ATLAS_DOT_R * pulse * (selected ? 1.15 : 1) * (count > 9 ? 1.45 : count > 1 ? 1.2 : 1);
      ctx.save();
      ctx.globalAlpha = a;
      drawAtlasMarker(screen.x, screen.y, r, count);
      if (atlas.padTarget && cluster.places.some(p => p.preset.id === atlas.padTarget.id)) {
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, r + 8, 0, Math.PI * 2);
        ctx.strokeStyle = '#7fd4ff';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      ctx.restore();
    });
    // The first draw can also correct the resting zoom for this screen.
    // Wait for that view and its textures to be on the canvas.
    return v === atlas.view && !globe.pendingUploads;
  }

  const currentKey = currentAtlasCountryKey();
  atlas.pins.forEach((pin, i) => {
    const a = pinOpacity(pin, i, now);
    if (a <= 0) return;
    const p = atlasLatLngToScreen(pin.lat, pin.lng, v);
    const selected = atlas.selectedKey === pin.key || atlas.hoverKey === pin.key;
    const pulse = pin.key === currentKey ? 1 + 0.18 * Math.sin(now / 280) : 1;
    const r = ATLAS_DOT_R * pulse * (selected ? 1.15 : 1);
    ctx.save();
    ctx.globalAlpha = a;
    drawAtlasMarker(p.x, p.y, r, pin.presets.length);
    ctx.restore();
  });
  return true;
}

function atlasPointerPos(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - rect.left) * (canvas.width / rect.width),
    y: (e.clientY - rect.top) * (canvas.height / rect.height)
  };
}

function onAtlasMove(e) {
  if (!atlas.open || atlas.usedTouch) return;
  const { x, y } = atlasPointerPos(e);
  const pin = hitAtlasPin(x, y);
  atlas.hoverKey = pin ? (pin.places ? clusterKey(pin) : pin.key) : null;
  const pointer = pin ? 'pointer' : '';
  canvas.style.cursor = pointer;
  if (atlasEls.hud) atlasEls.hud.style.cursor = pointer;
}

function onAtlasClick(e) {
  if (!atlas.open) return;
  // A flight in or out is already going somewhere. A click is not a new choice.
  if (atlas.anim?.flight) return;
  if (atlasEls.confirm.classList.contains('open')) return;
  if (performance.now() < (atlas.ignoreClickUntil || 0)) return;
  const { x, y } = atlasPointerPos(e);
  const pin = hitAtlasPin(x, y);
  if (pin) {
    activateAtlasPin(pin);
    return;
  }
  if (!atlasPinsInteractive()) return;
  if (atlas.selectedKey) {
    closeAtlasCards();
    return;
  }
  closeAtlas();
}

function onAtlasTap(clientX, clientY) {
  atlas.usedTouch = true;
  if (performance.now() < (atlas.ignoreClickUntil || 0)) return;
  onAtlasClick({ clientX, clientY });
  atlas.ignoreClickUntil = performance.now() + 600;
}

function onAtlasPointerDown(e) {
  if (!atlas.open) return;
  if (atlasEls.confirm.classList.contains('open')) return;
  if (atlasChromeTarget(e.target)) return;
  // A tap can stop the introductory zoom without also closing the globe.
  if (atlas.anim?.firstRide) {
    atlas.anim = null;
    atlas.ignoreClickUntil = performance.now() + 600;
  }
  e.preventDefault();
  // The first finger of a new gesture. Anything still listed is a finger
  // whose lift was never seen (it lifted on a card, or while a flight ran),
  // and it would turn this drag into a pinch with a ghost.
  if (e.isPrimary) resetAtlasPointers();
  atlas.usedTouch = e.pointerType === 'touch' || e.pointerType === 'pen';
  atlas.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  atlas.spin = null;
  if (atlas.pointers.size >= 2) {
    atlas.tap = null;
    atlas.multiTouch = true;
  } else {
    atlas.tap = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
  }
  atlasGrabStart();
}

function atlasBitmapPoint(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  return {
    t: performance.now(),
    x: (clientX - rect.left) * (canvas.width / Math.max(1, rect.width)),
    y: (clientY - rect.top) * (canvas.height / Math.max(1, rect.height))
  };
}

function onAtlasPointerMove(e) {
  if (!atlas.open) return;
  if (!atlas.pointers.has(e.pointerId)) {
    if (e.pointerType !== 'touch' && !atlasChromeTarget(e.target)) onAtlasMove(e);
    return;
  }
  atlas.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (atlas.pointers.size >= 2) {
    atlas.tap = null;
    atlasGrabMove();
    return;
  }
  const tap = atlas.tap;
  if (tap && !tap.moved) {
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) <= 8) return;
    tap.moved = true;
    // The click that follows a drag must not pick a marker or leave the globe.
    atlas.ignoreClickUntil = performance.now() + 700;
  }
  atlasGrabMove();
}

function onAtlasPointerUp(e) {
  // Always forget the finger, even with the globe closed, or it haunts the
  // next gesture as a second contact.
  const known = atlas.pointers.delete(e.pointerId);
  if (!atlas.open || !known) return;
  const tap = atlas.tap;
  const wasTap = tap && tap.id === e.pointerId && !tap.moved && !atlas.multiTouch;
  const g = atlas.grab;
  if (atlas.pointers.size) {
    // A finger lifted from a pinch: the other one carries on panning.
    atlasGrabStart();
    return;
  }
  atlas.grab = null;
  atlas.multiTouch = false;
  if (g && g.n === 1 && !wasTap && atlas.globe !== false) {
    const flung = throwVelocity(atlas.dragTrail);
    if (flung) atlas.spin = { ...flung, t: performance.now() };
  }
  if (wasTap) {
    const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
    if (touch) {
      onAtlasTap(tap.x, tap.y);
    } else {
      onAtlasClick({ clientX: tap.x, clientY: tap.y });
      atlas.ignoreClickUntil = performance.now() + 600;
    }
  } else if (tap && tap.moved) {
    atlas.ignoreClickUntil = performance.now() + 700;
  }
  atlas.tap = null;
}

function bindChromeTap(el, fn) {
  // HUD on top of a full-screen racing canvas: click-only handlers fail on
  // touch (the canvas eats the gesture). Fire on pointer/touch down as well.
  if (!el) return;
  let last = 0;
  const fire = e => {
    e.preventDefault();
    e.stopPropagation();
    const now = performance.now();
    if (now - last < 400) return;
    last = now;
    fn(e);
  };
  // Capture so an ancestor cannot swallow the tap before the control sees it.
  el.addEventListener('click', fire, true);
  el.addEventListener('pointerdown', e => {
    if (e.button) return;
    if (e.pointerType === 'mouse') return;
    fire(e);
  }, true);
  el.addEventListener('touchstart', fire, { passive: false, capture: true });
}

bindChromeTap(atlasEls.hint, () => requestAtlas());
bindChromeTap(document.getElementById('fullscreenBtn'), () => toggleFullScreen());
bindChromeTap(document.getElementById('soundBtn'), stepSound);
bindChromeTap(document.getElementById('pathBtn'), () => {
  toggleRacingPath();
});
bindChromeTap(document.getElementById('showCourseBtn'), showCourse);
bindChromeTap(tourSkipBtn, endRideTour);
bindChromeTap(document.getElementById('customizeGhostBtn'), () => {
  const panel = document.getElementById('ghostCustomize');
  setGhostCustomizeOpen(!panel?.classList.contains('open'));
});
bindChromeTap(document.getElementById('zoomBtn'), () => cycleZoomStop(1));
bindChromeTap(document.getElementById('replayBadge'), () => setGhostReplay(false));
bindChromeTap(document.getElementById('replayCamBtn'), () => cycleShot(1));
bindChromeTap(document.getElementById('replayShareBtn'), () => shareReplay.set(true));
(function bindGhostChoices() {
  const host = document.getElementById('ghostChoices');
  if (host) {
    bindChromeTap(host, e => {
      const btn = e.target?.closest?.('[data-ghost]');
      if (!btn || btn.disabled) return;
      chooseGhost(btn.dataset.ghost);
      setGhostCustomizeOpen(false);
    });
  }
  bindChromeTap(document.getElementById('replayMenu'), e => {
    const btn = e.target?.closest?.('[data-replay]');
    if (btn && !btn.disabled) pickReplay(Number(btn.dataset.replay));
  });
  // The list of riders can scroll under a finger, so it waits for the click.
  document.getElementById('replayList').addEventListener('click', e => {
    const btn = e.target?.closest?.('[data-mate]');
    if (btn && cast) pickMate(cast.mates[Number(btn.dataset.mate)]);
  });
  const laps = document.getElementById('lapList');
  if (laps) {
    // A tap opens one lap's details. Scrolling the list must still work, so
    // this listens for click rather than pointerdown.
    laps.addEventListener('click', e => {
      const row = e.target?.closest?.('[data-lap]');
      if (!row) return;
      const no = Number(row.dataset.lap);
      expandedLapNo = expandedLapNo === no ? null : no;
      renderLapList(true);
    });
  }
})();

function ghostTimeFromPointer(e, trackEl) {
  const r = trackEl.getBoundingClientRect();
  const x = (e.clientX - r.left) / Math.max(1, r.width);
  return Math.max(0, Math.min(1, x)) * ghostDurationSec();
}

function isGhostPreviewPlaying() {
  return !lapActive && !!ghostPreviewStart && ghostPlaying && !ghostScrubbing;
}

/** A paused replay stops time: the spray, the water and all that is in it. */
const timeStandsStill = () => ghostReplay && !lapActive && !isGhostPreviewPlaying();

function setGhostPreviewPlaying(on) {
  if (!currentGhost?.frames?.length || lapActive) return;
  const dur = ghostDurationSec();
  const nowT = ghostPlaybackTimeSec();
  ghostScrubbing = false;
  ghostUserSeeked = true;
  // Pausing keeps the wake and the spray where they are. Only a restart
  // from the end of the lap throws that trail away.
  if (on && dur > 0 && nowT >= dur - 0.25) {
    clearGhostTrails();
    clearSpray();
  }
  if (on) {
    let start = nowT;
    if (dur > 0 && start >= dur - 0.25) start = 0;
    ghostClockOrigin = start;
    ghostSeekSec = start;
    ghostPlaying = true;
    ghostPreviewStart = ghostNowMs();
  } else {
    ghostClockOrigin = nowT;
    ghostSeekSec = nowT;
    ghostPlaying = false;
    ghostPreviewStart = ghostNowMs();
  }
  syncGhostTimelineUi();
}

function toggleGhostPreview() {
  setGhostPreviewPlaying(!isGhostPreviewPlaying());
}

function beginGhostScrub(e, trackEl) {
  if (e.button) return;
  e.preventDefault();
  e.stopPropagation();
  ghostScrubbing = true;
  ghostScrubPointerId = e.pointerId;
  seekGhostTo(ghostTimeFromPointer(e, trackEl), { play: false });
  syncGhostTimelineUi();
  try { trackEl.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
}

function moveGhostScrub(e, trackEl) {
  if (!ghostScrubbing) return;
  if (ghostScrubPointerId != null && e.pointerId !== ghostScrubPointerId) return;
  if (e.buttons === 0) {
    endGhostScrub();
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  seekGhostTo(ghostTimeFromPointer(e, trackEl), { play: false });
  syncGhostTimelineUi();
}

function endGhostScrub(e) {
  if (!ghostScrubbing) return;
  if (e && ghostScrubPointerId != null && e.pointerId !== ghostScrubPointerId) return;
  ghostScrubbing = false;
  ghostScrubPointerId = null;
  seekGhostTo(ghostSeekSec, { play: false });
  syncGhostTimelineUi();
}

(function bindGhostTimeline() {
  const track = document.getElementById('ghostTimelineTrack');
  const playBtn = document.getElementById('ghostTimelinePlay');
  const ptrOpts = { passive: false };
  if (track) {
    track.addEventListener('pointerdown', e => beginGhostScrub(e, track), ptrOpts);
    track.addEventListener('pointermove', e => moveGhostScrub(e, track), ptrOpts);
    track.addEventListener('pointerup', endGhostScrub);
    track.addEventListener('pointercancel', endGhostScrub);
    window.addEventListener('pointerup', endGhostScrub);
    window.addEventListener('pointercancel', endGhostScrub);
  }
  const bindToggle = (btn, fn) => {
    if (!btn) return;
    // Toggle on pointerdown: a per-frame label rewrite used to cancel the
    // click between press and release. Touch browsers then also emit a click
    // when the finger lifts. If that second event toggles again, a tap starts
    // the replay and the lift pauses it, so it only runs while held.
    let ignoreClickUntil = 0;
    btn.addEventListener('pointerdown', e => {
      if (e.button || btn.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      ignoreClickUntil = performance.now() + 700;
      fn();
    });
    btn.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled || performance.now() < ignoreClickUntil) return;
      fn();
    });
  };
  bindToggle(playBtn, toggleGhostPreview);
  bindToggle(document.getElementById('ghostReplayBtn'), toggleGhostReplay);
})();

document.addEventListener('pointerdown', e => {
  const panel = document.getElementById('ghostCustomize');
  if (!panel?.classList.contains('open')) return;
  if (e.target?.closest?.('#ghostCustomize, #customizeGhostBtn')) return;
  setGhostCustomizeOpen(false);
}, true);

if (atlasEls.layoutsBtn) {
  atlasEls.layoutsBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (atlas.selectedKey === '__layouts__') closeAtlasCards();
    else showAtlasLayouts();
  });
}
if (atlasEls.card) {
  atlasEls.card.addEventListener('click', e => {
    const btn = e.target.closest('[data-track-id]');
    if (btn) diveToPreset(listedTrackPresets().find(p => p.id === btn.getAttribute('data-track-id')));
  });
}
if (atlasEls.layouts) {
  atlasEls.layouts.addEventListener('click', e => {
    const btn = e.target.closest('[data-track-id]');
    if (btn) diveToPreset(listedTrackPresets().find(p => p.id === btn.getAttribute('data-track-id')));
  });
}
function leaveLapForAtlas() {
  hideAtlasConfirm();
  lapActive = false;
  validCrossing = false;
  openAtlas();
}
document.getElementById('atlasConfirmYes')?.addEventListener('click', leaveLapForAtlas);
document.getElementById('atlasConfirmNo')?.addEventListener('click', keepRacingFromAtlasConfirm);
bindChromeTap(document.getElementById('atlasRaceYes'), () => {
  const preset = atlas.raceOffer;
  hideAtlasRace();
  if (preset) diveToPreset(preset);
});
function dismissAtlasRace() {
  atlas.raceDismissed = atlas.raceOffer?.id || null;
  hideAtlasRace();
}
bindChromeTap(document.getElementById('atlasRaceNo'), dismissAtlasRace);

// Publishing the shared track library from the World Map. Cmd or Ctrl-C, then
// Cmd or Ctrl-E within 2 seconds (the leaderboard's edit chord) opens a file
// picker for a library exported from the designer. After a check it replaces
// the courses everyone sees, on the track board in cloud.js.
const atlasPublish = {
  el: document.getElementById('atlasPublish'),
  text: document.getElementById('atlasPublishText'),
  yes: document.getElementById('atlasPublishYes'),
  no: document.getElementById('atlasPublishNo'),
  arm: 0,
  parsed: null,
  entries: null,
  busy: false,
  input: null
};

function atlasPublishOpen() {
  return !!atlasPublish.el && atlasPublish.el.classList.contains('open');
}

function showAtlasPublish(message, ask, yesLabel = 'Publish', noLabel = 'Cancel') {
  if (!atlasPublish.el) return;
  atlasPublish.text.textContent = message;
  atlasPublish.yes.textContent = yesLabel;
  atlasPublish.no.textContent = noLabel;
  atlasPublish.yes.hidden = !ask;
  atlasPublish.el.classList.toggle('ask', true);
  atlasPublish.el.classList.add('open');
}

function hideAtlasPublish() {
  if (atlasPublish.busy || !atlasPublish.el) return;
  atlasPublish.el.classList.remove('open', 'ask');
  atlasPublish.parsed = null;
  atlasPublish.entries = null;
}

function pickTrackLibraryFile() {
  if (!atlasPublish.input) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.style.display = 'none';
    input.addEventListener('change', () => {
      const file = input.files && input.files[0];
      input.value = '';
      if (file) readTrackLibraryFile(file);
    });
    document.body.appendChild(input);
    atlasPublish.input = input;
  }
  atlasPublish.input.click();
}

function startTrackLibraryUpload() {
  if (atlasPublish.busy) return;
  atlasPublish.parsed = null;
  atlasPublish.entries = null;
  // Safari can refuse a picker opened from a key press; the button opens it too.
  showAtlasPublish('Choose a track library (.json) to publish for everyone.', true, 'Choose file');
  pickTrackLibraryFile();
}

async function readTrackLibraryFile(file) {
  let parsed;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    showAtlasPublish(`${file.name} is not valid JSON.`, true, 'Choose file');
    return;
  }
  const imported = parseTrackImport(parsed);
  const entries = imported.type === 'library'
    ? imported.entries
    : (imported.type === 'track' ? [imported.entry] : []);
  const good = [];
  const bad = [];
  for (const entry of entries) {
    const name = entry.name || entry.track?.name || 'Unnamed';
    if (!entry.id || !/^[A-Za-z0-9_-]{1,80}$/.test(String(entry.id))) bad.push(`${name} (no id)`);
    else if (validateTrack(entry.track).errors.length) bad.push(name);
    else good.push(entry);
  }
  if (!good.length) {
    showAtlasPublish(`${file.name} has no courses to publish.`
      + (bad.length ? `\nNot valid: ${bad.join(', ')}` : ''), true, 'Choose file');
    return;
  }
  atlasPublish.parsed = { kind: 'efoil-track-library', schemaVersion: 1, exportedAt: parsed.exportedAt || null, tracks: good };
  atlasPublish.entries = good;
  const now = globalTrackPresets().length;
  const newIds = new Set(good.map(e => e.id));
  const dropped = globalTrackPresets().filter(p => !newIds.has(p.id) && !p.id.startsWith('surf-')).length;
  let msg = `Publish ${good.length} course${good.length === 1 ? '' : 's'} from ${file.name} for everyone?`;
  msg += `\nThis replaces the ${now} shared course${now === 1 ? '' : 's'} on the World Map`;
  msg += dropped ? `, and ${dropped} of them will be gone.` : '.';
  if (bad.length) msg += `\nSkipped, not valid: ${bad.join(', ')}`;
  showAtlasPublish(msg, true, 'Publish');
}

async function publishTrackLibrary() {
  const entries = atlasPublish.entries;
  if (!entries || atlasPublish.busy) return;
  if (!writeToken()) {
    const token = (window.prompt('Write token for the track board. This browser keeps it, like the leaderboard edit.') || '').trim();
    if (!token) return;
    keepWriteToken(token);
  }
  atlasPublish.busy = true;
  atlasPublish.el.classList.remove('ask');
  atlasPublish.text.textContent = `Publishing 0 of ${entries.length}…`;
  try {
    await putTrackLibrary(entries, atlasPublish.parsed, (done, total) => {
      atlasPublish.text.textContent = `Publishing ${done} of ${total}…`;
    });
  } catch (err) {
    atlasPublish.busy = false;
    if (err.status === 401) {
      keepWriteToken('');
      showAtlasPublish('The track board did not accept the write token. Nothing changed for other riders. Try again to enter it.', true, 'Try again');
    } else {
      showAtlasPublish(`The track board could not take the whole library (${err.message}). The World Map keeps its old list of courses until a publish finishes.`, true, 'Try again');
    }
    return;
  }
  atlasPublish.busy = false;
  setGlobalTrackLibrary(atlasPublish.parsed);
  globalTrackPresets().forEach(p => registerCustomTrack(savedTrackKey(p.id), trackFromPreset(p)));
  refreshAtlasChrome();
  const n = entries.length;
  atlasPublish.entries = null;
  showAtlasPublish(`Published. Everyone who opens the World Map now gets these ${n} course${n === 1 ? '' : 's'}.`, false, 'Publish', 'Close');
}

bindChromeTap(atlasPublish.yes, () => {
  if (atlasPublish.entries) publishTrackLibrary();
  else pickTrackLibraryFile();
});
bindChromeTap(atlasPublish.no, () => hideAtlasPublish());

// Returns true when the key press was part of the chord and is used up.
function onAtlasPublishChord(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return false;
  const key = e.key.toLowerCase();
  if (key === 'c') {
    atlasPublish.arm = performance.now();
    return false;
  }
  if (key !== 'e') return false;
  const armed = atlasPublish.arm && performance.now() - atlasPublish.arm < 2000;
  atlasPublish.arm = 0;
  if (!armed) return false;
  e.preventDefault();
  startTrackLibraryUpload();
  return true;
}

if (atlasEls.hud) {
  const opts = { passive: false };
  atlasEls.hud.addEventListener('pointerdown', onAtlasPointerDown, opts);
  atlasEls.hud.addEventListener('pointermove', onAtlasPointerMove, opts);
  atlasEls.hud.addEventListener('pointerup', onAtlasPointerUp);
  atlasEls.hud.addEventListener('pointercancel', onAtlasPointerUp);
}

{
  const opts = { passive: false };
  canvas.addEventListener('pointerdown', onAtlasPointerDown, opts);
  canvas.addEventListener('pointermove', onAtlasPointerMove, opts);
  canvas.addEventListener('pointerup', onAtlasPointerUp);
  canvas.addEventListener('pointercancel', onAtlasPointerUp);
}
canvas.addEventListener('mousemove', onAtlasMove);
canvas.addEventListener('click', onAtlasClick);
canvas.addEventListener('wheel', (e) => {
  if (!atlas.open || atlas.concealing || atlas.globe === false) return;
  if (atlasChromeTarget(e.target)) return;
  e.preventDefault();
  // A trackpad keeps sending wheel events for a moment after the fingers
  // lift. Those must not cancel a flight the click just started; a wheel
  // after that is the rider taking over.
  if (atlas.anim && !atlas.anim.firstRide && performance.now() - atlas.anim.t0 < ATLAS_WHEEL_GRACE_MS) return;
  atlas.anim = null;
  atlas.spin = null;
  let dy = e.deltaY;
  if (e.deltaMode === 1) dy *= 16;
  else if (e.deltaMode === 2) dy *= canvas.height;
  dy = Math.max(-140, Math.min(140, dy));
  const { x, y } = atlasPointerPos(e);
  // A trackpad pinch is a ctrl-wheel: pinch in (positive) zooms out, pinch
  // out zooms in. A plain wheel goes the way Google Earth does: a two-finger
  // swipe up on a Mac trackpad (positive deltaY with natural scrolling) or
  // a mouse wheel rolled toward you zooms out, the other way zooms in.
  const zoom = e.ctrlKey
    ? atlas.view.zoom - dy * 0.008
    : atlas.view.zoom - dy * 0.0024;
  atlas.view = zoomAbout(atlas.view, x, y, zoom, canvas.width, canvas.height);
}, { passive: false });

function trackHasRacingLines(track) {
  return coursePath(track).some(l => l.visible !== false && l.points?.length >= 2);
}

function trackHasPath(track) {
  return coursePath(track).some(l => l.points?.length >= 2);
}

function pathIsShown(track) {
  return showRacingLines && trackHasRacingLines(track);
}

function revealHiddenPath(track) {
  const lines = coursePath(track);
  if (!lines.length || trackHasRacingLines(track)) return;
  lines.forEach(l => {
    if (l.points?.length >= 2) l.visible = true;
  });
}

/** Show or hide the path. The choice is kept for this course. */
function toggleRacingPath() {
  if (!trackHasPath(currentTrack)) return;
  if (courseTour) endRideTour();
  const on = !pathIsShown(currentTrack);
  if (on) revealHiddenPath(currentTrack);
  setShowRacingLines(on);
  rememberPath(localStorage, courseMark(currentTrackKey, currentTrack), on);
}

/** The path as this rider left it here: on the water until they hid it. */
function showOwnPath() {
  const on = !pathHidden(localStorage, courseMark(currentTrackKey, currentTrack));
  if (on) revealHiddenPath(currentTrack);
  setShowRacingLines(on);
}

// A shared replay shows the path as it was for whoever shared it. After that it is
// the viewer's own again, unless they press P meanwhile.
let linkPath = null;
function showLinkPath(on) {
  if (trackHasPath(currentTrack)) showOwnPath();
  linkPath = { was: pathIsShown(currentTrack), on };
  if (on) revealHiddenPath(currentTrack);
  setShowRacingLines(on);
}

function dropLinkPath() {
  if (linkPath && pathIsShown(currentTrack) === linkPath.on) setShowRacingLines(linkPath.was);
  linkPath = null;
}

function setShowRacingLines(on) {
  showRacingLines = !!on;
  updatePathButtonState();
}

// The ghost for the next lap. 'latest' follows your newest clean lap on
// this course, 'best' your fastest ever, and 'pinned' holds one
// chosen ghost (a leaderboard lap, a loaded file or a racing line) until you
// pick another. keepCurrentGhost stays the flag the rest of the code reads:
// it is true exactly when a ghost is pinned.
let ghostFollow = 'latest';
let pinnedGhost = null;
// The fastest lap since the page was opened, per course, saved or not.
const bestLapGhostMap = new Map();
// And the fastest ever on the course being ridden (bestLap in highscores.js). One that
// comes in the middle of a lap or a replay waits for the end of it.
let bestEver = null;
let bestEverWaits = null;
let bestEverAsk = 0;
let bestEverFor = null;

/** Look up the rider's fastest lap on this course. Also when they sign in or out, or delete laps. */
function findBestEver() {
  const ask = ++bestEverAsk;
  const key = bestEverFor = currentTrackKey;
  bestEverWaits = null;
  if (bestEver?.trackKey !== key) bestEver = null;
  highScoreManager.bestLap(key).catch(() => null).then(ghost => {
    if (ask === bestEverAsk && key === currentTrackKey) bestEverWaits = { ghost };
  });
}

/** Called with each frame of the meter. */
function takeBestEver() {
  if (bestEverFor !== currentTrackKey) findBestEver();
  if (!bestEverWaits || lapActive || ghostReplay || replayHeldGhost) return;
  const was = ownLapGhost('best');
  bestEver = bestEverWaits.ghost;
  bestEverWaits = null;
  const best = ownLapGhost('best');
  if (best !== was && ghostFollow === 'best' && !currentGhost?.trackLineId) {
    currentGhost = best;
    if (best) ghostDataMap.set(currentTrackKey, best);
    else ghostDataMap.delete(currentTrackKey);
    resetGhostTimeline();
    clearGhostTrails();
  }
  updateGhostStats();
}

function ownLapGhost(kind) {
  if (kind === 'best') {
    const now = bestLapGhostMap.get(currentTrackKey) || null;
    const ever = bestEver?.trackKey === currentTrackKey ? bestEver : null;
    return now && !(ever && ever.time < now.time - 0.002) ? now : ever;
  }
  return lastValidGhost && lastValidGhost.trackKey === currentTrackKey ? lastValidGhost : null;
}

function isOwnLapGhost(ghost) {
  return !!ghost && (ghost === ownLapGhost('latest') || ghost === ownLapGhost('best'));
}

function setKeepCurrentGhost(on) {
  keepCurrentGhost = !!on;
  window.keepCurrentGhost = keepCurrentGhost;
  if (keepCurrentGhost) {
    ghostFollow = 'pinned';
    if (currentGhost) pinnedGhost = currentGhost;
  } else if (ghostFollow === 'pinned') {
    ghostFollow = 'latest';
  }
  renderGhostMenu();
}

function ghostChoices() {
  const out = [];
  if (pinnedGhost && pinnedGhost.trackKey === currentTrackKey && !pinnedGhost.trackLineId) {
    out.push({ id: 'pinned', label: ghostNameText(pinnedGhost) || 'Loaded ghost', time: ghostLapTime(pinnedGhost) });
  }
  (currentTrack?.racingLines || []).forEach(line => {
    if (!line.ghost?.frames?.length) return;
    const ghost = currentGhost?.trackLineId === line.id ? currentGhost : null;
    out.push({ id: `line:${line.id}`, label: line.name || 'Racing line', time: ghost ? ghostLapTime(ghost) : line.ghost.lapTime });
  });
  const latest = ownLapGhost('latest');
  const best = ownLapGhost('best');
  out.push({ id: 'latest', label: 'My latest lap', time: ghostLapTime(latest), disabled: !latest });
  out.push({ id: 'best', label: 'My best lap', time: ghostLapTime(best), disabled: !best });
  return out;
}

function activeGhostChoiceId() {
  if (!currentGhost || !showGhost) return '';
  if (currentGhost.trackLineId) return `line:${currentGhost.trackLineId}`;
  if (keepCurrentGhost) return 'pinned';
  if (currentGhost === ownLapGhost('best') && ghostFollow === 'best') return 'best';
  if (currentGhost === ownLapGhost('latest')) return 'latest';
  return ghostFollow;
}

function chooseGhost(id) {
  if (ghostReplay) setGhostReplay(false);
  let ghost = null;
  if (id === 'pinned') {
    ghost = pinnedGhost;
  } else if (id.startsWith('line:')) {
    const line = currentTrack?.racingLines?.find(l => `line:${l.id}` === id);
    ghost = line ? ghostFromRacingLine(line) : null;
    if (ghost) {
      ghost.trackKey = currentTrackKey;
      activeChaseLineId = line.id;
    }
  } else {
    ghost = ownLapGhost(id);
  }
  if (!ghost?.frames?.length) return;
  currentGhost = ghost;
  showGhost = true;
  if (id === 'latest' || id === 'best') {
    ghostFollow = id;
    keepCurrentGhost = false;
    window.keepCurrentGhost = false;
    ghostDataMap.set(currentTrackKey, ghost);
  } else {
    setKeepCurrentGhost(true);
  }
  resetGhostTimeline();
  clearGhostTrails();
  updateGhostStats();
}

// The pad's d-pad down steps through the same choices as the menu.
function cycleGhostChoice() {
  const list = ghostChoices().filter(c => !c.disabled);
  if (!list.length) return;
  const at = list.findIndex(c => c.id === activeGhostChoiceId());
  chooseGhost(list[(at + 1) % list.length].id);
}

function toggleKeepCurrentGhost() {
  cycleGhostChoice();
}

function formatLapShort(sec) {
  const t = Math.max(0, Number(sec) || 0);
  if (t < 60) return t.toFixed(2);
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`;
}

function ghostLapTime(ghost) {
  if (!ghost) return 0;
  const last = ghost.frames?.[ghost.frames.length - 1];
  return Number(last?.finalLapTime ?? ghost.time ?? last?.time) || 0;
}

let ghostMenuSig = '';
function renderGhostMenu() {
  const host = document.getElementById('ghostChoices');
  const btn = document.getElementById('customizeGhostBtn');
  if (!host || !btn) return;
  const list = ghostChoices();
  const active = activeGhostChoiceId();
  const sig = active + '|' + list.map(c => `${c.id}:${c.label}:${c.time}:${c.disabled ? 1 : 0}`).join(';');
  if (sig === ghostMenuSig) return;
  ghostMenuSig = sig;
  host.textContent = '';
  list.forEach(c => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghostChoice' + (c.id === active ? ' on' : '');
    b.dataset.ghost = c.id;
    b.setAttribute('role', 'menuitemradio');
    b.setAttribute('aria-checked', c.id === active ? 'true' : 'false');
    b.disabled = !!c.disabled;
    b.append(c.label);
    if (c.time > 0) {
      const t = document.createElement('span');
      t.className = 'ghostTime';
      t.textContent = ` · ${formatLapShort(c.time)}`;
      b.append(t);
    } else if (c.disabled) {
      b.append(' · none yet');
    }
    host.append(b);
  });
  const shown = list.find(c => c.id === active);
  btn.textContent = keyLabel(`G Next lap: ${shown ? shown.label : 'no ghost'} \u25BE`);
  btn.title = 'Choose who the pink board is on your next lap (G)';
}

function setGhostCustomizeOpen(on) {
  if (on && replayMenu) setReplayMenuOpen(false);
  const panel = document.getElementById('ghostCustomize');
  const btn = document.getElementById('customizeGhostBtn');
  if (panel) panel.classList.toggle('open', !!on);
  if (btn) btn.setAttribute('aria-expanded', on ? 'true' : 'false');
}

function updatePathButtonState() {
  const button = document.getElementById('pathBtn');
  const row = document.getElementById('pathChromeRow');
  const hasPath = trackHasPath(currentTrack);
  if (row) row.hidden = !hasPath;
  if (!button) return;
  const shown = pathIsShown(currentTrack);
  button.textContent = keyLabel(shown ? 'P Hide Path' : 'P Show Path');
  button.title = shown ? 'Hide racing line (P)' : 'Show racing line (P)';
}

function updateRacingLineToggleVisibility() {
  updatePathButtonState();
}

function installTrackRacingGhosts(trackKey, track) {
  if (!track?.racingLines) return;
  track.racingLines.forEach(line => {
    const ghost = ghostFromRacingLine(line);
    if (ghost) {
      ghost.trackKey = trackKey;
      ghostDataMap.set(`${trackKey}_${line.id}`, ghost);
    }
  });
  updateLineGhostSelector(track);
}

function applyChaseGhostFromTrack(track) {
  const line = chaseRacingLine(track);
  if (!line) return;
  const ghost = ghostFromRacingLine(line);
  if (!ghost) return;
  ghost.trackKey = currentTrackKey;
  currentGhost = ghost;
  activeChaseLineId = line.id;
  showGhost = true;
  const showGhostCheckbox = document.getElementById('showGhost');
  if (showGhostCheckbox) showGhostCheckbox.checked = true;
  updateLineGhostSelector(track);
}

function updateLineGhostSelector(track) {
  ghostMenuSig = '';
  renderGhostMenu();
}

function showRecordLineBanner() {
  const line = currentTrack?.racingLines?.find(l => l.id === recordLineId);
  const name = line?.name || 'racing line';
  const banner = document.createElement('div');
  banner.id = 'recordLineBanner';
  banner.style.cssText = `
    position: fixed; top: 52px; left: 50%; transform: translateX(-50%); z-index: 1000;
    background: rgba(124,252,0,0.92); color: #10300a; padding: 10px 18px;
    border-radius: 8px; font-family: sans-serif; font-size: 14px; font-weight: 600;
    box-shadow: 0 4px 16px rgba(0,0,0,0.35); text-align: center; max-width: 92vw;
  `;
  banner.textContent = `Recording "${name}" — complete one clean lap (no buoy hits)`;
  document.body.appendChild(banner);
}

function showLineCaptureOverlay(lapTime, capture) {
  const overlay = document.createElement('div');
  overlay.id = 'lineCaptureOverlay';
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 2000; background: rgba(0,0,0,0.72);
    display: flex; align-items: center; justify-content: center; font-family: sans-serif;
  `;
  const box = document.createElement('div');
  box.style.cssText = `
    background: #1d242b; color: #e8eef3; border: 1px solid #303b46; border-radius: 12px;
    padding: 24px 28px; max-width: 420px; text-align: center;
  `;
  const pts = capture.points?.length || 0;
  box.innerHTML = `
    <h2 style="margin:0 0 8px; color:#7cfc00; font-size:20px;">Racing line captured</h2>
    <p style="margin:0 0 16px; color:#8fa3b3; font-size:14px; line-height:1.5;">
      Lap ${lapTime.toFixed(2)}s saved as <b>${escAtlas(capture.lineName || 'racing line')}</b>
      (${pts} path points + chase ghost).
    </p>
    <a href="designer.html" style="
      display:inline-block; background:#7cfc00; color:#10300a; font-weight:700;
      padding:10px 18px; border-radius:8px; text-decoration:none; font-size:14px;
    ">Return to Designer</a>
  `;
  overlay.appendChild(box);
  document.body.appendChild(overlay);
}

function addDesignerLink(text, href) {
  const link = document.getElementById('designerLink');
  if (!link) return;
  link.href = href;
  link.textContent = text;
}

// Same key the designer uses to remember which saved course is open.
const ACTIVE_SAVED_TRACK_KEY = 'efoil_active_saved_track_id';
// Set by the designer while the shared course is open, not the rider's own copy of it.
const ACTIVE_SHARED_KEY = 'efoil_active_saved_shared';

function editCurrentTrack() {
  // A draft being tried out is the designer's own already.
  if (currentTrackKey !== 'draft') {
    setDraftAside(currentTrack);
    saveDraft(currentTrack);
    if (currentTrackKey.startsWith('saved_')) {
      localStorage.setItem(ACTIVE_SAVED_TRACK_KEY, currentTrackKey.slice('saved_'.length));
    } else {
      localStorage.removeItem(ACTIVE_SAVED_TRACK_KEY);
    }
    localStorage.removeItem(ACTIVE_SHARED_KEY);
  }
  window.location.href = 'designer.html';
}

// --- URL Parameter Handling ---
function parseURLParams() {
  const params = new URLSearchParams(window.location.search);

  if (params.has('data')) {
    // Shared custom track encoded in the URL
    const { track, errors } = decodeTrackFromParam(params.get('data'));
    if (track) {
      registerCustomTrack('custom', track);
      addDesignerLink('Open in Designer', 'designer.html?data=' + params.get('data'));
      selectTrack('custom');
    } else {
      console.warn('Could not load shared track:', errors);
      alert('Could not load the shared track:\n' + errors.join('\n'));
    }
  } else if (params.get('track') === 'draft') {
    // Draft handed over from the designer via localStorage
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (raw) {
      try {
        const track = JSON.parse(raw);
        if (!hasGeo(track)) {
          const match = loadUserTrackPresets().find(p =>
            (p.name || p.track?.name) === track.name);
          const geo = match ? geoFromSavedEntry(match) : null;
          if (geo) track.geo = geo;
        }
        registerCustomTrack('draft', track);
        addDesignerLink('\u2190 Back to Designer', 'designer.html');
        // It would go to the same place.
        document.getElementById('trackLinks').classList.add('oneLink');
        selectTrack('draft');
      } catch (e) {
        console.warn('Could not load draft track:', e);
      }
    }
  } else if (params.has('track')) {
    const trackFromURL = params.get('track');
    if (trackConfigs[trackFromURL]) {
      selectTrack(trackFromURL);
    } else if (trackConfigs[savedTrackKey(trackFromURL)]) {
      selectTrack(savedTrackKey(trackFromURL));
    }
  }

  // Check for fullscreen parameter
  if (params.has('fullscreen') && params.get('fullscreen') === 'true') {
    // Small delay to ensure everything is loaded
    setTimeout(() => {
      toggleFullScreen();
    }, 500);
  }

  if (params.has('recordLine')) {
    recordLineId = params.get('recordLine');
    showRecordLineBanner();
    showGhost = false;
    const showGhostCheckbox = document.getElementById('showGhost');
    if (showGhostCheckbox) showGhostCheckbox.checked = false;
  }
}

// --- Fullscreen Toggle ---
function toggleFullScreen() {
  if (!document.fullscreenElement) {
    // Enter fullscreen. A browser may want a key or a click for it, not a controller.
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen()?.catch?.(() => sayLink('The browser wants a click or the F key for full screen.', 4000));
    } else if (document.documentElement.webkitRequestFullscreen) { /* Safari */
      document.documentElement.webkitRequestFullscreen();
    } else if (document.documentElement.msRequestFullscreen) { /* IE11 */
      document.documentElement.msRequestFullscreen();
    }
  } else {
    // Exit fullscreen
    if (document.exitFullscreen) {
      document.exitFullscreen();
    } else if (document.webkitExitFullscreen) { /* Safari */
      document.webkitExitFullscreen();
    } else if (document.msExitFullscreen) { /* IE11 */
      document.msExitFullscreen();
    }
  }
  
  // Update fullscreen button state
  updateFullscreenButtonState();
}

// Add this to window's global scope so it can be called from buttons or links
window.toggleFullScreen = toggleFullScreen;

// --- Fullscreen Button ---
function createFullscreenButton() {
  updateFullscreenButtonState();
  document.addEventListener('fullscreenchange', updateFullscreenButtonState);
  document.addEventListener('webkitfullscreenchange', updateFullscreenButtonState);
  document.addEventListener('mozfullscreenchange', updateFullscreenButtonState);
  document.addEventListener('MSFullscreenChange', updateFullscreenButtonState);
}

function updateFullscreenButtonState() {
  const button = document.getElementById('fullscreenBtn');
  if (!button) return;
  const on = !!(document.fullscreenElement || document.webkitFullscreenElement);
  button.textContent = keyLabel(on ? 'F Exit Fullscreen' : 'F Fullscreen');
  button.title = on ? 'Exit fullscreen (F or Esc)' : 'Enter fullscreen (F)';
}

// --- Game Physics and Control Variables ---
const speedConversion = 0.6; // HUD km/h = internal speed × this
// Flat marker buoys have no hull. The drawn mark is about a metre across;
// this disc is tested against the board, in place of the old 3 m circle
// around the mast.
const MARKER_BUOY_RADIUS_M = 1.25;

/** World pixels to a metre. Only a sketch without a place on the map may differ. */
function pixelsPerMeter() {
  if (geoCanvasTransform) return WORLD_PX_PER_M;
  const s = currentTrack && currentTrack.scale;
  return (Number.isFinite(s) && s > 0) ? s : WORLD_PX_PER_M;
}

// Advance the rider in TRACK METERS using HUD km/h, then project to canvas.
// This keeps ground speed correct regardless of how much the track is fit-scaled.
function advancePositionBySpeed(speedKmh, dt) {
  const mps = speedKmh / 3.6;
  if (mps <= 0 || dt <= 0) return;

  const samplePx = 8;
  const m0 = pixelToTrackMeters(pos.x, pos.y);
  const m1 = pixelToTrackMeters(
    pos.x + Math.cos(heading) * samplePx,
    pos.y + Math.sin(heading) * samplePx
  );
  let dx = m1.x - m0.x;
  let dy = m1.y - m0.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-9) return;
  dx = (dx / len) * mps * dt;
  dy = (dy / len) * mps * dt;
  const p = trackMetersToPixel(m0.x + dx, m0.y + dy);
  pos.x = p.x;
  pos.y = p.y;
}

const BANK_ANGLE_MAX = RIDER_BANK_MAX;
let bankAngleDeg     = 0;
// The keys and the stick move an aim, and the board rolls after it like a
// weight on a damped spring: it leaves, crosses upright and settles into a
// full lean without a corner in the motion. About a tenth of a second behind.
let leanAimDeg = 0;
let leanVelDps = 0;
const LEAN_FOLLOW_HZ = 18;   // radians a second

function followLean(dt) {
  if (!(dt > 0)) return;
  const keep = Math.exp(-LEAN_FOLLOW_HZ * dt);
  const off = bankAngleDeg - leanAimDeg;
  const pull = (leanVelDps + LEAN_FOLLOW_HZ * off) * dt;
  bankAngleDeg = leanAimDeg + (off + pull) * keep;
  leanVelDps = (leanVelDps - LEAN_FOLLOW_HZ * pull) * keep;
  if (leanAimDeg === 0 && Math.abs(bankAngleDeg) < 0.05 && Math.abs(leanVelDps) < 1) bankAngleDeg = leanVelDps = 0;
}
// Foil height shown in chase. Above 15 km/h HUD speed the board lifts to
// 50 cm, easing in and out over BOARD_TAKEOFF_S; below it settles back onto
// the water over BOARD_TOUCHDOWN_S.
const BOARD_LIFT_M = 0.5;
const BOARD_TAKEOFF_S = 1.8;
const BOARD_TOUCHDOWN_S = 1.2;
let shownBoardLiftM = 0;
let boardLiftT = 0;

// Ride height on the foil (rideHeight.js): the deck height the rider flies
// at once up, which wobbles, follows throttle changes, rises to keep the low
// rail clear, and sets a little of the top speed. A prop breach loses thrust
// for RIDE_BREACH_HOLD_S; a touchdown scrubs speed for RIDE_TOUCH_HOLD_S.
// The player's own wings set the numbers (foilSetup.js, applySetup).
const rideTune = { ...RIDE_TUNING };
const rideHeight = createRideHeight((Math.random() * 4294967296) >>> 0, rideTune);
let rideHeightM = RIDE_NOMINAL_M;
let rideSpeedScale = 1;
let propBreachS = 0;
// Just out of a rail turn the board is high because the rail carried it there,
// not because it breached.
let railedS = 0;
const RAILED_S = 1;
// The board slapping the water after a dip, for each board on the course.
const riderSplash = createSplash();
const ghostSplash = createSplash();
const SPLASH_WAVE_S = 0.3;
const SPLASH_WAVE_PRESS = 24;
const SPLASH_WAVE_FOAM = 3;
const RIDE_BREACH_HOLD_S = 0.6;
const RIDE_BREACH_SINK_MS2 = 1.6;
// Speed scrubbed a second with the board RIDE_TOUCH_FULL_M deep in the water.
const RIDE_TOUCH_DECEL_KMHS = 26;
const RIDE_TOUCH_FULL_M = 0.1;

// At a surf spot. `cam` is how much the camera has moved in for the wave,
// `side` which way along the crest it is peeling from the board.
const surfRide = { cam: 0, deep: 0, over: 0, near: 1, side: 1, cover: 0, foam: 0, tubeS: 0, outS: 99, hiddenS: 0 };
const SURF_CAM_TAU = 0.5;

// Catch a wave and the camera keeps looking the way it looks at that moment,
// so the rider can carve up and down the face under it (Antti, 23 December
// 2026). The right stick turns it from there. Away from the break it swings
// back behind the board. Straight behind the board is often behind the crest, so
// unless the stick has turned the camera it first settles along the wave
// (`to`), onto the open face. `wave` is on while it rides one, `k` is how much the hold counts, `off` how long the
// board has been off the wave. The pad's own pose from before is kept.
const surfHold = { on: false, wave: false, k: 0, dir: 0, to: 0, orbit: 0, pad: false, off: 0 };
const SURF_LET_GO_S = 1.2;
const SURF_SWING_BACK_S = 0.9;
const SURF_SETTLE_S = 0.7;
// With a gamepad it holds this near a break too, not just on a wave, and lets
// go a little further out. Without one nothing could turn the camera, and the
// rider would soon be steering toward it.
const SURF_AREA_M = [250, 280];

/** Metres from the board to where waves break: the peak, and in from it. */
function surfBreakM() {
  const p = sea.surf.place;
  const x = (pos.x - p.x) / p.ppm;
  const y = (pos.y - p.y) / p.ppm;
  const along = Math.max(0, Math.min(p.runM, x * p.dx + y * p.dy));
  return Math.hypot(x - p.dx * along, y - p.dy * along);
}

/**
 * `hd` turned most of the way to straight along the crest. On a high wave a
 * little past it: behind the board there is a wall there, so the eye keeps
 * out in front of it.
 */
function alongWave(hd) {
  const p = sea.surf.place;
  const k = 0.85 + 0.35 * smooth01(5, 14, p.heightM);
  return hd + angleDelta(hd, Math.atan2(p.dx * surfRide.side, -p.dy * surfRide.side)) * k;
}

function stepSurfHold(dt, w, caught) {
  const h = surfHold;
  if (camFlight || !isChaseZoom()) { h.wave = false; dropSurfHold(); return; }
  const turned = Math.abs(chaseOrbit()) > 0.15 || padCamVel.orbit || touchView.turning;
  if (h.wave) {
    const still = w && speed * speedConversion > 7 && w.T > -10 && w.T < 5 && w.u > -2.2 * w.waveM && w.u < 7 * w.waveM;
    h.off = still ? 0 : h.off + dt;
    if (h.off > SURF_LET_GO_S) h.wave = false;
  } else if (caught > 0.5) {
    h.wave = true;
    h.off = 0;
    if (h.on && !turned) h.to = alongWave(heading);
  }
  const near = padConnected && surfBreakM() < SURF_AREA_M[h.on ? 1 : 0] * sea.surf.place.wide;
  if (!h.on) {
    h.k *= Math.exp(-dt / SURF_SWING_BACK_S);
    if (h.k < 0.002) h.k = 0;
    if (h.wave || near) {
      const to = h.wave && !turned ? alongWave(heading) : heading + chaseOrbit();
      Object.assign(h, { on: true, k: 1, dir: viewBearing, to, orbit: chaseOrbit(), pad: !!padChase });
    }
    return;
  }
  h.dir += angleDelta(h.dir, h.to) * (1 - Math.exp(-dt / SURF_SETTLE_S));
  if (!h.wave && !near) dropSurfHold(true);
}

/** Let the camera go: at once, or `gently` back to behind the board. */
function dropSurfHold(gently = false) {
  const h = surfHold;
  if (h.on) {
    h.dir += angleDelta(h.orbit, chaseOrbit());
    // What the stick did on the wave stays on the wave.
    if (!h.pad) padChase = null;
    else if (padChase) padChase.orbit = h.orbit;
  }
  h.on = false;
  if (!gently) h.k = 0;
}

// A held camera can end up behind the crest, with the wave between it and the
// board. Then it rises, looking down over the crest, until the board shows.
const SURF_OVER_M = 3;   // more from further back
const SURF_NEAR_M = 3.3;

function stepSurfOver(dt, w) {
  let want = 0;
  let near = 1;
  if (surfHold.on && !dive.wet && !(padChase?.sinkM > 0) && !(w && w.cover >= 0.3)) {
    const cam = viewCamera();
    const { place: p, waves } = sea.surf;
    const base = (padChase || padChaseFromBlend()).heightM;
    const water = w ? w.h : 0;
    // As far back as it is when nothing brings it in.
    const far = 1 / surfRide.near;
    const backM = Math.hypot(cam.eyeX - pos.x, cam.eyeY - pos.y) / p.ppm * far;
    const deck = water + 0.4;
    for (let i = 2; i <= 12; i++) {
      const t = i / 12;
      const hit = surfAt(p, waves, pos.x + (cam.eyeX - pos.x) * far * t, pos.y + (cam.eyeY - pos.y) * far * t, surfHit, true);
      if (!hit) continue;
      want = Math.max(want, deck + (hit.h + 0.35 - deck) / t - water - base);
      // A wall too high to look over: come in on this side of it.
      if (hit.h - deck > Math.max(2, backM * t)) near = Math.min(near, Math.max(SURF_NEAR_M / backM, t - 1 / 12));
    }
    // Off the wave, one that comes between brings the camera in, as on it.
    if (!w && want > 0.3) surfRide.hiddenS = 2.5;
    // Never steeper than 45 degrees down.
    want = Math.max(0, Math.min(want, Math.max(SURF_OVER_M, backM * 0.65), backM - base));
  }
  surfRide.over += (want - surfRide.over) * (1 - Math.exp(-dt / (want > surfRide.over ? 0.4 : 1.1)));
  if (surfRide.over < 0.002) surfRide.over = 0;
  near = Math.min(1, near);
  surfRide.near += (near - surfRide.near) * (1 - Math.exp(-dt / (near < surfRide.near ? 0.3 : 1.2)));
  if (surfRide.near > 0.998) surfRide.near = 1;
}

/** The way the chase camera should look, for a board heading `hd`. */
function chaseBearing(hd) {
  const free = hd + chaseOrbit();
  const h = surfHold;
  if (!(h.k > 0) || ghostReplaySample) return free;
  const held = h.on ? h.dir + angleDelta(h.orbit, chaseOrbit()) : h.dir;
  return free + angleDelta(free, held) * h.k;
}

function stepSurfRide(dt) {
  if (!sea.surf) {
    surfHold.wave = false;
    dropSurfHold();
    surfRide.cam = surfRide.cover = surfRide.foam = surfRide.over = 0;
    surfRide.near = 1;
    return null;
  }
  const p = sea.surf.place;
  const w = surfUnder(pos.x, pos.y);
  const slope = seaSlope(pos.x, pos.y, heading);
  // Along the water, not straight down: a wall pushes no harder than 45°.
  const at = waveRide.state.at;
  const push = at ? -9.81 * at.f[2] : -9.81 * slope / (1 + slope * slope);
  surfRide.side = (pos.y - p.y) * p.dx - (pos.x - p.x) * p.dy >= 0 ? 1 : -1;
  const line = (Math.sin(heading) * p.dx - Math.cos(heading) * p.dy) * surfRide.side;
  const riding = w && speed * speedConversion > 12 && line > 0.1 && w.u > -1
    ? smooth01(-8, -5, w.T) * (1 - smooth01(3.2, 5, w.T)) * smooth01(1, 1.8, w.waveM) * (1 - smooth01(3.2, 5, w.u / w.waveM)) : 0;
  // A wave between the eye and the board also brings the camera in.
  // It stays in for a while, or it would go in and out by turns.
  surfRide.hiddenS = w && !dive.wet && !(padChase?.sinkM > 0) && surfHides(pos.x, pos.y, w) ? 2.5 : Math.max(0, surfRide.hiddenS - dt);
  const hidden = surfRide.hiddenS > 0 ? 1 : 0;
  stepSurfOver(dt, w);
  stepSurfHold(dt, w, riding * smooth01(0.35, 0.6, line));
  const ease = 1 - Math.exp(-dt / SURF_CAM_TAU);
  surfRide.cam += (Math.max(riding, hidden, surfHold.wave ? 1 : 0) - surfRide.cam) * ease;
  // Far back in the tube the walls close in, and the camera with them.
  surfRide.deep += ((w && w.cover > 0.3 ? smooth01(0.7, 1.6, w.T) : 0) - surfRide.deep) * ease;
  surfRide.cover = w ? w.cover : 0;
  // Seconds in the tube, on this wave. The next one starts from nothing.
  // A peak has no tube: there it counts the ride down the face.
  const counts = p.spill ? riding > 0.3 && w.u < 2.6 * w.waveM : surfRide.cover > 0.3;
  if (counts && speed * speedConversion > 10) {
    if (surfRide.outS > 6) surfRide.tubeS = 0;
    surfRide.outS = 0;
    surfRide.tubeS += dt;
  } else surfRide.outS += dt;
  surfRide.foam = w && w.T > 0 ? w.foam : 0;
  return { push, foam: surfRide.foam, w };
}

// With steady power, a push of 1 km/h a second ends up as this many km/h.
const SWELL_HOLD_S = 3.5;

// The board pitches with the wing's flight path (rideHeight.js boardPitchDeg).
const boardPitch = createPitch();
let boardPitchRad = 0;

// Where the hull is in the water, nose first in a dive (hullDip).
let riderHull = { dipM: 0, aheadM: 0 };

function stepBoardPitch(dt) {
  const stance = foilStance(shownBoardLiftM, bankAngleDeg * Math.PI / 180, rideHeightM);
  const foil = Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
  const flying = foil >= 0.98 && Math.abs(bankAngleDeg) <= BANK_ANGLE_MAX;
  const deg = boardPitch.step(dt, stance.wingZM, speed * speedConversion, foil, flying
    ? { deckM: stance.deckM, leanDeg: bankAngleDeg, halfBeamM: BOARD_HALF_BEAM_REAL_M }
    : null);
  boardPitchRad = deg * Math.PI / 180;
  riderHull = boardHullDip(stance, bankAngleDeg, shownBoardLiftM, deg);
}

// A recorded board's pitch from its wing a moment either side of `t`, so a
// ghost and a replay pitch through their climbs and dips as the rider did.
const GHOST_PITCH_SPAN_S = 0.15;
function ghostPitchRad(t, ghost) {
  const at = s => {
    const w = ghostFrameWorld(getGhostPosition(s, ghost));
    return w ? { w, z: foilStance(w.liftM, w.roll, w.rideM).wingZM } : null;
  };
  // New laps carry the pitch itself, with the water's push on the nose in it.
  const now = getGhostPosition(t, ghost)?.pitchDeg;
  if (now != null && Number.isFinite(Number(now))) return Number(now) * Math.PI / 180;
  const h = GHOST_PITCH_SPAN_S;
  const a = at(Math.max(0, t - h));
  const b = at(t);
  const c = at(t + h);
  if (!a || !b || !c) return 0;
  const vz = (c.z - a.z) / (2 * h);
  const az = (c.z - 2 * b.z + a.z) / (h * h);
  const foil = Math.min(1, (b.w.liftM || 0) / BOARD_LIFT_M);
  return boardPitchDeg({ kmh: b.w.speedKmh || 0, vz, az, foil }) * Math.PI / 180;
}

function resetRideHeight() {
  waveRide.reset();
  jumpPump.reset();
  craftPose.on = false;
  airSplash.t = Infinity;
  rideHeight.reset();
  boardPitch.reset();
  boardPitchRad = 0;
  riderHull = { dipM: 0, aheadM: 0 };
  rideHeightM = RIDE_NOMINAL_M;
  rideSpeedScale = 1;
  propBreachS = 0;
  railedS = 0;
  riderSplash.reset();
  ghostSplash.reset();
}

function stepRideHeight(dt) {
  if (!(dt > 0)) return;
  const absBank = Math.abs(bankAngleDeg);
  const carveDeg = Math.min(absBank, BANK_ANGLE_MAX);
  const foil = Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
  let push = 0;
  if (propBreachS > 0) push -= RIDE_BREACH_SINK_MS2 * dt;
  // The water under the nose, and the wing it turned up, carry the board out.
  push += boardPitch.state.climbMs2 * dt;
  const st = rideHeight.step(dt, {
    throttle: ridePowerPct() / 100,
    leanDeg: Math.sign(bankAngleDeg) * carveDeg,
    kmh: speed * speedConversion,
    liftKmh: ownRide.liftKmh,
    foil,
    floorM: leanFloorM(absBank),
    clearM: railClearanceM(absBank, RAIL_CLEARANCE_REAL_M),
    pin: railPivot(absBank),
    push
  });
  rideHeightM = st.heightM;
  propBreachS = Math.max(0, propBreachS - dt);
  railedS = absBank > BANK_ANGLE_MAX + 0.5 ? RAILED_S : Math.max(0, railedS - dt);
  if (!railedS && st.breach && propBreachS <= 0) propBreachS = RIDE_BREACH_HOLD_S;
  rideSpeedScale = foil > 0.98
    ? speedScaleAt(mastEquivalentM(absBank > BANK_ANGLE_MAX ? Math.min(rideHeightM, leanFloorM(BANK_ANGLE_MAX)) : rideHeightM, carveDeg, MAST_REAL_M))
    : 1;
}

function stepBoardLift(dt) {
  const up = (speed * speedConversion) > ownRide.liftKmh;
  const step = (dt > 0 ? dt : 0) / (up ? BOARD_TAKEOFF_S : BOARD_TOUCHDOWN_S);
  boardLiftT = Math.max(0, Math.min(1, boardLiftT + (up ? step : -step)));
  const t = boardLiftT;
  shownBoardLiftM = BOARD_LIFT_M * t * t * t * (t * (t * 6 - 15) + 10);
}
const bankDecay      = 0.9;
// Even a quick rail-to-rail switch takes about half a second to come back
// up to flat from a full lean.
const UNLEAN_MAX_DPS = BANK_ANGLE_MAX / 0.5;

// Ease the lean back toward `target` (flat, or a smaller lean on the same
// side) the way a released key does, no faster than UNLEAN_MAX_DPS.
function unleanToward(dt, target) {
  const decayPow = Math.pow(bankDecay, 60 * dt);
  let next = target + (leanAimDeg - target) * decayPow;
  const maxStep = UNLEAN_MAX_DPS * dt;
  if (Math.abs(next - leanAimDeg) > maxStep) {
    next = leanAimDeg + Math.sign(next - leanAimDeg) * maxStep;
  }
  leanAimDeg = next;
}

// Leaning across to the other side: come up through flat at the unlean
// rate, and only start the new lean once past it. Returns the time left
// over after reaching flat, or -1 while still coming up.
function swingThroughFlat(dt) {
  const need = Math.abs(leanAimDeg) / UNLEAN_MAX_DPS;
  if (need > dt) {
    leanAimDeg -= Math.sign(leanAimDeg) * UNLEAN_MAX_DPS * dt;
    return -1;
  }
  leanAimDeg = 0;
  leanCarryDps = UNLEAN_MAX_DPS;
  return dt - need;
}

// A swing from one side to the other keeps its roll rate through upright
// and eases down to the rider's lean rate over LEAN_CARRY_S, so the board
// rolls across in one movement instead of slowing at 0°.
const LEAN_CARRY_S = 0.18;
let leanCarryDps = 0;

function leanRateNow(mag, dt) {
  const rate = mag < 30 ? activeRider.lean0 : activeRider.lean30;
  const carry = leanCarryDps;
  leanCarryDps *= Math.exp(-dt / LEAN_CARRY_S);
  if (leanCarryDps < 1) leanCarryDps = 0;
  return Math.max(rate, carry);
}

// DualShock and other standard gamepads. The left stick's sideways axis
// sets the lean and its click is the rail turn. Either trigger is the
// throttle. The right stick is the camera (stepPadCamera).
const PAD_STICK_DEAD = 0.15;
const PAD_TRIGGER_DEAD = 0.04;

function padStick(raw) {
  if (typeof raw !== 'number') return 0;
  const a = Math.abs(raw);
  if (a < PAD_STICK_DEAD) return 0;
  return Math.sign(raw) * Math.min(1, (a - PAD_STICK_DEAD) / (1 - PAD_STICK_DEAD));
}

function padTrigger(button) {
  if (!button) return 0;
  const raw = typeof button.value === 'number' && button.value > 0 ? button.value : (button.pressed ? 1 : 0);
  if (raw < PAD_TRIGGER_DEAD) return 0;
  return Math.min(1, (raw - PAD_TRIGGER_DEAD) / (1 - PAD_TRIGGER_DEAD));
}

function padButtonDown(button) {
  return !!(button && (button.pressed || button.value > 0.5));
}

const touchDrive = createTouchDrive();
const touchView = createTouchView();
const mouseView = createMouseView();

function racingPad() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  let steer = 0;
  let steerOn = false;
  let throttle = 0;
  let rail = false;
  let connected = false;
  for (const pad of list) {
    if (!pad || !pad.connected) continue;
    connected = true;
    const x = padStick(pad.axes[0]);
    if (Math.abs(x) > Math.abs(steer)) {
      steer = x;
      steerOn = true;
    }
    throttle = Math.max(throttle, padTrigger(pad.buttons[6]), padTrigger(pad.buttons[7]));
    // The click under the left stick, same as Shift.
    rail = rail || padButtonDown(pad.buttons[10]);
  }
  // A thumb on the glass is the same stick and trigger.
  if (!connected && ridingByTouch()) {
    return { steer: touchDrive.steer, steerOn: touchDrive.steer !== 0, throttle: touchDrive.throttle, rail: rail || touchDrive.rail, connected: true };
  }
  return { steer, steerOn, throttle, rail, connected };
}

let padThrottle = 0;

// Face buttons and the d-pad, on the standard layout. DualShock names:
// Cross is the bottom button, Circle the right, Square the left, Triangle the top.
let padDown = {};
let padHeldOver = false;
let padConnected = false;
const padHeld = heldSteps();
const padFocus = createPadFocus();
const triangle = triangleGesture();
const mapMotion = globePadMotion();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) triangle(!!padDown.triangle, false, performance.now());
});

function pollPadButtons(dt, list) {
  const now = { cross: false, circle: false, square: false, triangle: false, l1: false, r1: false, r3: false, up: false, down: false, left: false, right: false, options: false, share: false };
  const connected = list.some(pad => pad?.connected);
  if (padConnected !== connected) {
    padConnected = connected;
    document.body.classList.toggle('pad-connected', connected);
    if (!connected) {
      padMenu.close();
      padFocus.clear();
    }
    labelKeys();
  }
  for (const pad of list) {
    if (!pad || !pad.connected) continue;
    const on = (index) => {
      const button = pad.buttons[index];
      return !!(button && (button.pressed || button.value > 0.5));
    };
    now.cross = now.cross || on(0);
    now.circle = now.circle || on(1);
    now.square = now.square || on(2);
    now.triangle = now.triangle || on(3);
    now.l1 = now.l1 || on(4);
    now.r1 = now.r1 || on(5);
    now.share = now.share || on(8);
    now.options = now.options || on(9);
    now.r3 = now.r3 || on(11);
    now.up = now.up || on(12);
    now.down = now.down || on(13);
    now.left = now.left || on(14);
    now.right = now.right || on(15);
  }
  // What was held as a dialog closed was meant for the dialog.
  const previous = padHeldOver ? now : padDown;
  padHeldOver = false;
  padDown = now;
  const rose = name => now[name] && !previous[name];
  const pro = boardSetup.open;
  const confirm = atlasEls.confirm.classList.contains('open');
  const blocked = document.hidden || soundDialog.open || atlasPublishOpen() || camFlight;
  const action = triangle(now.triangle,
    connected && !blocked && !confirm && !atlas.open && !pro && !shareReplay.open && !signIn.open && !padMenu.open, performance.now());
  if (soundDialog.open && !document.hidden) {
    // Some browsers take a controller's button for the press that sound needs.
    if (rose('cross')) document.getElementById('soundEnable').click();
    else if (rose('circle')) document.getElementById('soundSkip').click();
  }
  const dir = padHeld(now, performance.now());
  if (blocked) return;
  const windowOpen = signIn.open ? signIn : shareReplay.open ? shareReplay : null;
  if (windowOpen) {
    const root = document.getElementById(signIn.open ? 'signIn' : 'shareReplay');
    if (rose('circle')) windowOpen.set(false);
    else if (rose('cross')) padFocus.press(root);
    else if (dir) padFocus.step(root, dir);
    if (!windowOpen.open) padFocus.clear();
    return;
  }
  if (padFocus.at) padFocus.clear();
  if (padMenu.open) {
    if (rose('options')) padMenu.close();
    else if (rose('circle')) padMenu.back();
    else if (rose('cross')) padMenu.press();
    else if (dir) padMenu.step(dir);
    else padMenu.refresh();
    return;
  }
  if (confirm) {
    if (rose('circle')) keepRacingFromAtlasConfirm();
    else if (rose('cross')) leaveLapForAtlas();
    return;
  }
  if (rose('options') && !pro && !atlas.anim && !startHold) return openPadMenu();
  if (courseTour && rose('circle')) return endRideTour();
  if (atlas.open && !pro) {
    // A new press returns like T. The hold that opened the map is still down.
    if (rose('triangle')) return closeAtlas();
    if (atlas.anim || atlas.pointers.size) return;
    if (rose('circle')) {
      if (atlas.raceOffer) dismissAtlasRace();
      else closeAtlasCards();
    } else if (rose('cross') && firstRide && rideGuide.classList.contains('open')) {
      if (!rideStart.disabled) rideStart.click();
    } else if (rose('cross')) {
      const preset = atlas.raceOffer || atlas.padTarget;
      if (preset) {
        cancelFirstRide();
        diveToPreset(preset);
      }
    }
    return;
  }
  if (replayMenu && !pro) {
    if (rose('up')) stepReplayMenu(-1);
    if (rose('down')) stepReplayMenu(1);
    if (rose('cross')) return pickReplayAt();
    if (rose('circle') || rose('left')) return setReplayMenuOpen(false);
    if (rose('up') || rose('down')) return;
  } else if (!ghostReplay && !pro && rose('left')) {
    toggleGhostReplay();
    if (replayMenu) stepReplayMenu(1);
    return;
  }
  if (ghostReplay && !pro) {
    if (rose('cross')) return toggleGhostPreview();
    if (rose('circle')) return setGhostReplay(false);
    if (rose('share')) return shareReplay.set(true);
    if (cast && rose('left')) return pickMate(mateAfter(cast, -1));
    if (cast && rose('right')) return pickMate(mateAfter(cast, 1));
    if (rose('down')) return cycleShot(1);
    if (rose('up')) return cycleShot(-1);
  }
  if (action === 'map') return requestAtlas();
  if (action === 'cycle') cycleZoomStop(1);
  if (rose('r3')) resetPadChase();
  if (rose('square') && !pro) return openBoardSetup();
  if (pro) {
    if (rose('l1')) boardSetup.stepTab(-1);
    if (rose('r1')) boardSetup.stepTab(1);
    if (rose('left') || rose('up')) stepBoard(-1);
    if (rose('right') || rose('down')) stepBoard(1);
    if (rose('cross') || rose('circle') || rose('square')) boardSetup.set(false);
  } else if (!pro) {
    if (rose('up')) toggleGhostLabel();
    if (rose('down')) toggleKeepCurrentGhost();
  }
}

// The right stick flies the chase camera. Sideways orbits it round the
// board. Pushing up lowers it and pulling down raises it, the way a
// third-person game tips the view. R1 and L1, held, glide it in and out
// (in the board setup they switch parts instead). In race zoom and the
// overviews L1 and R1 zoom the view the same smooth way. Every move eases
// in and out over PAD_EASE_S, so a run filmed off the screen is smooth.
// Once moved, chase stays where the pad left it at any speed. A click on
// the right stick puts it back to PAD_CHASE_DEFAULT, and one more from there
// brings it in close (viewPreset.js). Until the pad moves the camera, chase
// keeps the speed blend in chaseSettings (V Camera).
const PAD_CHASE_DEFAULT = Object.freeze({ behindM: 20, heightM: 5 });
const PAD_ORBIT_RATE = 2.4;    // radians per second at full stick
const PAD_CLIMB_RATE = 1.3;    // e-folds of height per second at full stick
const PAD_BOARD_BELOW_DEG = 4;
const PAD_CHASE_NEAR_M = 1.5;
const PAD_CHASE_FAR_M = 250;
const PAD_VIEW_ZOOM_MAX = 6;
let padChase = null;           // { behindM, heightM, orbit, preset }: preset until moved by hand
const padCamVel = { orbit: 0, climb: 0, zoom: 0 };
// Race zoom and the overviews: how far L1 and R1 have zoomed from the stop.
let padViewZoom = 1;

function resetPadChase() {
  if (camFlight) return;
  if (presetAfter(padChase?.preset) === 'close') { goClose(); return; }
  // From close it glides, from anywhere else it is there at once.
  const from = isChaseZoom() && padChase?.preset === 'close' ? padChase : null;
  viewGlide = from ? 'pad' : null;
  shot.view = 'chase';
  padChase = { ...PAD_CHASE_DEFAULT, orbit: 0, ...from, preset: 'default' };
  // Where the camera is held: back to the view along the wave, or off one to
  // straight behind the board as it heads now. Then held there.
  if (surfHold.on) Object.assign(surfHold, { to: surfHold.wave ? alongWave(heading) : heading, orbit: 0, pad: true });
  padCamVel.orbit = 0;
  padCamVel.climb = 0;
  padCamVel.zoom = 0;
  if (zoomStopIndex !== 0) {
    zoomStopIndex = 0;
    padViewZoom = 1;
    zoomHintUntil = performance.now() + 1800;
    prefetchGeoTiles();
  }
}

/** Radians the chase camera sits round from straight behind the board. */
function chaseOrbit() {
  return padChase ? padChase.orbit : 0;
}

// The pose the speed blend has right now, so the pad takes over without a jump.
function padChaseFromBlend() {
  const kmh = rideKmh();
  const set = chaseFor(atSurfSpot);
  const t = chaseSpeedBlend(kmh, set);
  const mix = (a, b) => a + (b - a) * t;
  const surf = (a, b) => a + (b - a) * surfRide.cam;
  return {
    behindM: surf(mix(set.slowBehindM, set.fastBehindM), SURF_CAM.behindM),
    heightM: surf(mix(set.slowHeightM, set.fastHeightM), SURF_CAM.heightM),
    orbit: 0
  };
}

function stepPadCamera(dt, list) {
  if (!(dt > 0)) return;
  const idle = camFlight || document.hidden || soundDialog.open ||
    atlasEls.confirm.classList.contains('open') || boardSetup.open || shareReplay.open || signIn.open;
  if (idle || atlas.open) {
    padCamVel.orbit = padCamVel.climb = padCamVel.zoom = 0;
  }
  if (idle || (atlas.open && (atlas.anim || atlas.pointers.size || atlasPublishOpen() ||
      atlas.globe === false || !padConnected))) {
    mapMotion.reset();
    return;
  }
  let x = 0;
  let y = 0;
  let z = 0;
  for (const pad of list) {
    if (!pad || !pad.connected) continue;
    const px = padStick(pad.axes[2]);
    const py = padStick(pad.axes[3]);
    if (Math.abs(px) > Math.abs(x)) x = px;
    if (Math.abs(py) > Math.abs(y)) y = py;
    z = Math.max(-1, Math.min(1, z + (padButtonDown(pad.buttons[4]) ? 1 : 0) - (padButtonDown(pad.buttons[5]) ? 1 : 0)));
  }
  if (atlas.open) {
    if (x || y || z) {
      cancelFirstRide();
      if (atlas.selectedKey || atlasEls.layouts.classList.contains('open')) closeAtlasCards();
      atlas.spin = null;
      atlas.hoverKey = null;
    }
    atlas.view = mapMotion.step(atlas.view, x, y, -z, dt, canvas.height);
    return;
  }
  // Pushing right swings the view right. Pushing up (negative y) lowers
  // the camera. R1 pulls in, L1 out.
  const a = 1 - Math.exp(-dt / PAD_EASE_S);
  padCamVel.orbit += (x * PAD_ORBIT_RATE - padCamVel.orbit) * a;
  padCamVel.climb += (y * PAD_CLIMB_RATE - padCamVel.climb) * a;
  padCamVel.zoom += (z * PAD_ZOOM_RATE - padCamVel.zoom) * a;
  for (const key of ['orbit', 'climb', 'zoom']) {
    if (Math.abs(padCamVel[key]) < 1e-4) padCamVel[key] = 0;
  }
  if (!padCamVel.orbit && !padCamVel.climb && !padCamVel.zoom) return;
  if (shotNow() === 'buoy') return;
  if (!isChaseZoom()) {
    padViewZoom = Math.max(1 / PAD_VIEW_ZOOM_MAX, Math.min(PAD_VIEW_ZOOM_MAX, padViewZoom * Math.exp(-padCamVel.zoom * dt)));
    return;
  }
  moveChase(padCamVel.orbit * dt, padCamVel.climb * dt, padCamVel.zoom * dt);
}

/** Move the chase camera: radians round the board, e-folds of height and of distance. */
function moveChase(orbit, climb, zoom, farM = PAD_CHASE_FAR_M) {
  // The flight along the path has its own camera. Moving it means the board's is wanted.
  if (courseTour) endRideTour();
  takeShotByHand();
  if (!padChase) padChase = padChaseFromBlend();
  padChase.preset = null;
  viewGlide = null;
  padChase.orbit = angleDelta(0, padChase.orbit + orbit);
  const [hLo, hHi] = CHASE_LIMITS.heightM;
  // One height all the way down, on through the surface and back.
  const was = padChase.heightM - (padChase.sinkM || 0);
  const deepest = venueWater() ? hLo - (sea.surf ? DIVE_REEF_M : DIVE_DEEPEST_M) : hLo;
  const to = Math.max(deepest, Math.min(hHi, climbTo(was, climb, Math.hypot(padChase.behindM, padChase.heightM))));
  padChase.heightM = Math.max(hLo, to);
  padChase.sinkM = Math.max(0, hLo - to);
  // A glide keeps the angle down to the board and changes the distance.
  const d = Math.hypot(padChase.behindM, padChase.heightM) || 1;
  const want = Math.max(PAD_CHASE_NEAR_M, Math.min(Math.max(farM, d), d * Math.exp(zoom)));
  padChase.behindM *= want / d;
  padChase.heightM = Math.max(hLo, Math.min(hHi, padChase.heightM * want / d));
}

// Fingers move the same camera as the right stick. The picture follows the
// finger, as on the globe: a swipe across a phone held upright goes half way
// round the board, and a swipe down lifts the camera. A pinch glides in and
// out. Past TOUCH_FAR_M it goes on to the overviews and the World Map, one
// stop for each pinch.
const TOUCH_ORBIT_PER_PX = 0.0078;
const TOUCH_CLIMB_PER_PX = 0.007;
const TOUCH_FAR_M = 120;
const TOUCH_STOP_PINCH = Math.log(1.18);
const TOUCH_RESET_S = 0.25;
let touchPinch = 0;            // the pinch so far that could not move the camera
let touchPinchDone = false;    // one stop a pinch: lift the fingers for the next
let viewGlide = null;          // 'default', 'pad' (its own default) or 'close', while the camera glides there

/** Which view one more double tap or stick click goes to. */
function presetAfter(preset) {
  return nextPreset(isChaseZoom() && shotNow() === 'chase' ? preset : null);
}

/** Glide in close behind the board, and stay there at every speed. */
function goClose() {
  // The flight along the path looks away from the board.
  if (courseTour) endRideTour();
  touchView.stop();
  padCamVel.orbit = padCamVel.climb = padCamVel.zoom = 0;
  if (surfHold.on) Object.assign(surfHold, { to: surfHold.wave ? alongWave(heading) : heading, orbit: 0, pad: true });
  if (!padChase) padChase = padChaseFromBlend();
  padChase.preset = 'close';
  viewGlide = 'close';
}

/**
 * Two quick taps: glide back behind the board, to the camera that goes by speed.
 * From there two more go in close, and the next two back again.
 */
function resetTouchChase() {
  if (camFlight) return;
  if (presetAfter(padChase && viewGlide !== 'default' ? padChase.preset : 'default') === 'close') { goClose(); return; }
  shot.view = 'chase';
  touchView.stop();
  if (surfHold.on) Object.assign(surfHold, { to: surfHold.wave ? alongWave(heading) : heading, orbit: 0, pad: false });
  if (isChaseZoom()) {
    viewGlide = padChase ? 'default' : null;
    return;
  }
  resetPadChase();
  padChase = null;
}

function stepTouchCamera(dt) {
  if (!(dt > 0)) return;
  if (!touchView.fingers && !mouseView.busy(performance.now())) { touchPinch = 0; touchPinchDone = false; }
  if (camFlight || atlas.open || boardSetup.open || shotNow() === 'buoy') {
    touchView.stop();
    return;
  }
  const move = touchView.step(dt);
  if (move) viewGlide = null;
  if (viewGlide) {
    if (!padChase || !isChaseZoom()) { viewGlide = null; return; }
    const held = viewGlide === 'close' ? CHASE_CLOSE : viewGlide === 'pad' ? PAD_CHASE_DEFAULT : null;
    const to = held || padChaseFromBlend();
    const a = 1 - Math.exp(-dt / TOUCH_RESET_S);
    padChase.orbit -= padChase.orbit * a;
    padChase.sinkM = (padChase.sinkM || 0) * (1 - a);
    for (const key of ['behindM', 'heightM']) padChase[key] += (to[key] - padChase[key]) * a;
    if (Math.abs(padChase.orbit) < 0.004 && Math.abs(padChase.behindM - to.behindM) + Math.abs(padChase.heightM - to.heightM) < 0.05) {
      padChase = held ? { ...held, orbit: 0, preset: padChase.preset } : null;
      viewGlide = null;
    }
    return;
  }
  if (!move) return;
  if (isChaseZoom() && !touchPinchDone) {
    moveChase(-move.x * TOUCH_ORBIT_PER_PX, move.y * TOUCH_CLIMB_PER_PX, -move.zoom, TOUCH_FAR_M);
    const far = Math.hypot(padChase.behindM, padChase.heightM) >= TOUCH_FAR_M * 0.99;
    if (!far || move.zoom > 0) { touchPinch = 0; return; }
  }
  if (touchPinchDone) return;
  touchPinch += move.zoom;
  if (Math.abs(touchPinch) < TOUCH_STOP_PINCH) return;
  touchPinchDone = true;
  if (touchPinch > 0) nudgeZoomStop(-1);
  else if (!nudgeZoomStop(1)) requestAtlas();
}

// A trackpad and a mouse move it too (mouseView.js), on the Mac and on an
// iPad with a keyboard. None of it brings the menu back while riding.
function rideTakesPointer(e) {
  return !atlas.open && !boardSetup.open && e.target === canvas;
}
let mouseHeld = null;
let glassTouches = 0;

canvas.addEventListener('wheel', e => {
  if (!rideTakesPointer(e)) return;
  e.preventDefault();
  const move = mouseView.wheel(e, performance.now());
  touchView.push(move.x, move.y, move.zoom);
}, { passive: false });
canvas.addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse' || e.button !== 0 || !rideTakesPointer(e)) return;
  mouseHeld = e.pointerId;
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* already up */ }
  touchView.update([mouseView.finger(e)], performance.now());
});
canvas.addEventListener('pointermove', e => {
  if (e.pointerId !== mouseHeld) return;
  if (!rideTakesPointer(e) || !(e.buttons & 1)) dropMouse();
  else touchView.update([mouseView.finger(e)], performance.now());
});
canvas.addEventListener('pointerup', e => {
  if (e.pointerId !== mouseHeld) return;
  mouseHeld = null;
  if (touchView.update([], performance.now())) resetTouchChase();
});
canvas.addEventListener('pointercancel', e => { if (e.pointerId === mouseHeld) dropMouse(); });

/** Lets go without counting it as a click. */
function dropMouse() {
  mouseHeld = null;
  touchView.update([], Infinity);
}

// Safari tells a trackpad pinch in its own events. Fingers on the glass send
// them as well, and those are counted already.
document.addEventListener('gesturestart', e => {
  if (!glassTouches && rideTakesPointer(e)) mouseView.pinchStart(performance.now());
});
document.addEventListener('gesturechange', e => {
  touchView.push(0, 0, mouseView.pinch(e.scale, performance.now()));
});
document.addEventListener('gestureend', () => mouseView.pinchEnd());

// The pad pose as chase settings: the same pose at every speed. The look
// tilt keeps the board PAD_BOARD_BELOW_DEG below the middle of the screen
// at any height.
function padChaseSettings() {
  const behindM = padChase.behindM * surfRide.near;
  const heightM = padChase.heightM + surfRide.over;
  // The water under the eye may have pushed it higher still (stepSea).
  const toBoard = Math.atan2(heightM + sea.pushedM, Math.max(0.1, behindM)) * 180 / Math.PI;
  const [lo, hi] = CHASE_LIMITS.lookDownDeg;
  const look = Math.max(lo, Math.min(hi, toBoard - PAD_BOARD_BELOW_DEG));
  return {
    ...chaseSettings,
    slowHeightM: heightM, fastHeightM: heightM,
    slowBehindM: behindM, fastBehindM: behindM,
    slowLookDownDeg: look, fastLookDownDeg: look
  };
}

// Move the lean toward `target` degrees. Pushing further uses the rider's
// lean rate; easing off decays toward the target the way a released key does.
function approachBank(dt, target) {
  const capped = Math.max(-BANK_ANGLE_MAX, Math.min(BANK_ANGLE_MAX, target));
  if (capped !== 0 && leanAimDeg !== 0 && Math.sign(capped) !== Math.sign(leanAimDeg)) {
    dt = swingThroughFlat(dt);
    if (dt <= 0) return;
  }
  const gap = capped - leanAimDeg;
  const increasing = Math.abs(capped) > Math.abs(leanAimDeg) + 0.05;
  if (increasing && gap !== 0) {
    const rate = leanRateNow(Math.abs(leanAimDeg), dt);
    leanAimDeg += Math.sign(gap) * Math.min(Math.abs(gap), rate * dt);
  } else {
    unleanToward(dt, capped);
    if (Math.abs(leanAimDeg - capped) < 0.05) leanAimDeg = capped;
  }
  if (Math.abs(leanAimDeg) < 0.05 && Math.abs(capped) < 0.05) leanAimDeg = 0;
}

// What the rider is asking the lean to do. The last bit of stick travel
// counts as the gate, so a pad that never quite reports 1 still reaches
// 55° and can take the rail. Anywhere short of that is a smaller lean.
// The arrow keys are a full lean.
function leanCommand(stick) {
  if (typeof stick === 'number') {
    const mag = Math.abs(stick);
    if (mag < 0.04) return { sign: 0, full: false, deflection: 0 };
    const sign = Math.sign(stick);
    const full = mag >= 0.96;
    return { sign, full, deflection: full ? sign : stick };
  }
  let sign = 0;
  if (keys['ArrowLeft']) sign = -1;
  if (keys['ArrowRight']) sign = 1;
  return { sign, full: sign !== 0, deflection: null };
}

function updateBankAngle(dt, stick, railDown) {
  const cmd = leanCommand(stick);
  const button = !!railDown && !boardSetup.open;

  if (!cmd.sign) {
    // Letting the lean fall through upright keeps a held press as the
    // commitment for the next turn, even if it went down on the old side.
    noteRailSideChange(railState);
    leanCarryDps = 0;
    if (Math.abs(leanAimDeg) < 0.5) {
      leanAimDeg = 0;
    } else {
      unleanToward(dt, 0);
      if (Math.abs(leanAimDeg) < 0.05) leanAimDeg = 0;
    }
    return;
  }

  if (leanAimDeg !== 0 && Math.sign(leanAimDeg) !== cmd.sign) {
    // A press before the board crosses 0° is already the next rail turn.
    noteRailSideChange(railState);
    dt = swingThroughFlat(dt);
    if (dt <= 0) return;
  }

  const duration = Number(activeRider.stats.railSec);
  const owned = stepRailTurn(railState, dt, {
    button,
    full: cmd.full,
    bankMag: Math.abs(leanAimDeg),
    duration: Number.isFinite(duration) ? duration : 1.5
  });
  if (owned != null) {
    leanAimDeg = cmd.sign * owned;
    return;
  }

  if (cmd.deflection != null) {
    approachBank(dt, cmd.deflection * BANK_ANGLE_MAX);
    return;
  }

  let currentMag = Math.abs(leanAimDeg);
  if (currentMag > BANK_ANGLE_MAX) {
    unleanToward(dt, cmd.sign * BANK_ANGLE_MAX);
    return;
  }
  const rate = leanRateNow(currentMag, dt);
  currentMag += rate * dt;
  if (currentMag > BANK_ANGLE_MAX) currentMag = BANK_ANGLE_MAX;
  leanAimDeg = cmd.sign * currentMag;
}

// --- Turn Radius Interpolation ---
// The 40 and 60 km/h rows come from the selected rider (see riders.js).

function interpPiecewise(table, spd){
  let s = Math.max(10, Math.min(60, spd));
  for (let i = 1; i < table.length; i++){
    const prev = table[i - 1];
    const cur  = table[i];
    if (s >= prev.speed && s <= cur.speed) {
      const span   = cur.speed - prev.speed;
      const ratio  = (s - prev.speed) / span;
      const valPrev= (prev.radius !== undefined) ? prev.radius : prev.factor;
      const valCur = (cur.radius  !== undefined) ? cur.radius  : cur.factor;
      return valPrev + (valCur - valPrev) * ratio;
    }
  }
  if (s <= table[0].speed) {
    return (table[0].radius !== undefined) ? table[0].radius : table[0].factor;
  }
  const last = table[table.length - 1];
  return (last.radius !== undefined) ? last.radius : last.factor;
}

function getTurnRadius(speedKmh, angleDeg, rider = activeRider) {
  let ang = Math.max(0, Math.min(55, angleDeg));
  const base30    = interpPiecewise(rider.baseline, speedKmh);
  const factorMax = interpPiecewise(rider.reduce, speedKmh);
  const radiusAt50= base30 * factorMax;
  
  if (ang < 30) {
    // The curvature (1/radius) grows in step with the lean up to 30°, so the
    // turn eases through upright instead of stalling. Interpolating the
    // radius itself from 5000 m held the board almost straight below about
    // 28° and made a rail-to-rail switch pause in the middle
    // (Antti, 14 December 2026).
    return ang > 0 ? base30 * 30 / ang : Infinity;
  } else if (ang <= 50) {
    const frac = (ang - 30) / 20;
    return base30 + frac * (radiusAt50 - base30);
  } else {
    return radiusAt50;
  }
}

const turnGain  = 15;
const lowFactor = 0.02084;

// --- Movement & Telemetry ---
let heading = 0;
let speed   = 0;

const boardState = loadBoardState();
const standardRider = riderDynamics(STANDARD_TUNE);
const activeRider = { ...standardRider };
const STANDARD_TIP = wingTip(STANDARD_SETUP.front);
const ownRide = { liftKmh: BOARD_LIFT_KMH, coast: 1, wingDrag: 1, brake: 0, tip: STANDARD_TIP };
// A ghost or replay wears what its lap was ridden on. Older and real laps don't say.
const ghostSetup = () => currentGhost?.setup || STANDARD_SETUP;
// The colour it had. One that doesn't say is the standard blue.
const ghostSkin = ghost => colourById(ghost?.colour).skin;
const ghostTip = () => (currentGhost?.setup ? wingTip(currentGhost.setup.front) : STANDARD_TIP);
/** Ride as the chosen wings and propeller do. */
function applySetup() {
  const ride = setupRide(boardState.setup);
  Object.assign(activeRider, riderDynamics(ride.tune));
  Object.assign(rideTune, ride.height);
  Object.assign(ownRide, { liftKmh: ride.liftKmh, coast: ride.coast, wingDrag: ride.wingDrag, brake: ride.brake, tip: wingTip(boardState.setup.front) });
}
applySetup();
setBoardSkin(colourById(boardState.colour).skin);

const pos   = { x: 0, y: 0 };
let oldPos  = { x: 0, y: 0 };

let lapActive      = false;
let lapStartTime   = 0;

// One moment for the whole frame. The board moves by this clock, so laps are
// timed and recorded on it, and the replay's camera, board and wake all read
// it. performance.now() runs on while a frame is drawn, and by a different
// amount each frame, which made a replayed board jump back and forth.
let frameClockMs = 0;
function rideNowMs() {
  const now = performance.now();
  // No frame for a while (a hidden tab): the last one is no longer "now".
  return frameClockMs && now - frameClockMs < 250 ? frameClockMs : now;
}

let currentLapTime = 0;
let validCrossing  = false;
let lastCrossingTime = 0;
let rideSimPaused = false;
let boardSetup = { open: false, covers: false };   // the real one is made at the end
let rideSimPauseAt = 0;
let prevPos = { x: 0, y: 0 };
let wakeTrail = [];
// Distance ridden and time since load, so wakes can fade by either.
let rideOdoM = 0;
let rideClockS = 0;
let rideOdoLast = null;
// Spray from a wing tip breaking the surface: { x, y, atM, run }, where atM
// is the odometer when it was laid and run groups one breach.
const TIP_WAKE_FADE_M = 25;
// The tip and rail lines also fade with time, so they don't stay on the
// water after the rider slows down or stops (Antti, 14 December 2026).
// At racing speed the 25 m runs out first.
const TIP_WAKE_LIFE_S = 3;

function tipWakeFade(p) {
  const byDistance = 1 - (rideOdoM - p.atM) / TIP_WAKE_FADE_M;
  const byTime = 1 - (rideClockS - (p.t ?? rideClockS)) / TIP_WAKE_LIFE_S;
  return Math.min(byDistance, byTime);
}
// Flying, the mast's line is this many screen pixels. The tip and the rail
// are thicknesses of that line.
const MAST_WAKE_PX = 2;
let tipWake = [];
let tipWakeRun = 0;
let tipWakeOn = false;
let railWake = [];
let railWakeRun = 0;
let railWakeOn = false;
// The displacement wake off the water: { x, y, h, atM, t, v, power }, one
// sample per stretch ridden, with the heading and speed it was laid at.
const HULL_WAKE_FADE_M = 20;
// The rail's crests use the same fade, held four times as long.
const RAIL_RIPPLE_FADE_M = HULL_WAKE_FADE_M * 4;
const HULL_WAKE_STEP_M = 0.35;
let hullWake = [];
// The same crests, laid where the low rail meets the water: { x, y, h, atM, t, v, power, side }.
let railRipple = [];
function clearTipWake() {
  tipWake = [];
  tipWakeOn = false;
  railWake = [];
  railWakeOn = false;
  hullWake = [];
  railRipple = [];
  rideOdoLast = null;
  clearTrail(riderTrail);
  clearSpray();
  clearGhostSpray();
}
let showIdealLine = false;
let idealLineData = null;

// Change laps array to a Map to store laps per track
let lapsMap = new Map(); // Store laps for each track

let distanceTraveled = 0;
let topSpeedKmh      = 0;
let minSpeedKmh      = Infinity;
let sumSpeeds        = 0;
let frameCount       = 0;
let lastPosTelemetry = { x: 0, y: 0 };

let collidedThisLap  = false;
let penaltySeconds   = 0;
let lapNote          = '';   // why the lap just ridden does not count

// --- Ghost Data & Functions ---
let ghostDataMap = new Map(); // Store ghosts for each track
let recordedGhost = [];
let ghostStats = {
    lapTime: 0,
    topSpeed: 0,
    avgSpeed: 0
};

// Add ghost wake trail array
let ghostWakeTrail = new Array();
let ghostTipWake = [];
let ghostTipRun = 0;
let ghostTipOn = false;
let ghostRailWake = [];
let ghostRailRun = 0;
let ghostRailOn = false;
// Distance the ghost has travelled, so its tip and rail lines fade by
// distance like the rider's instead of waiting for new line to push them out.
let ghostOdoM = 0;
let ghostOdoLast = null;
function clearGhostTrails() {
  ghostWakeTrail.length = 0;
  ghostTipWake.length = 0;
  ghostTipRun = 0;
  ghostTipOn = false;
  ghostRailWake.length = 0;
  ghostRailRun = 0;
  ghostRailOn = false;
  ghostOdoM = 0;
  ghostOdoLast = null;
  clearTrail(ghostTrail);
  clearGhostSpray();
  ghostBubbles.clear();
  if (ghostReplay) bubbles.clear();
  for (const mate of cast?.mates || []) {
    mate.bubbles.clear();
    clearTrail(mate.trail);
    if (mate.cloud) clearCloud(mate.cloud);
    mate.splash.reset();
  }
}
let ghostDeltaSearchIdx = 0;
let ghostDeltaGhost = null;

// Add a variable to store the current ghost separately from the last completed lap
let currentGhost = null;
let lastValidGhost = null;
let keepCurrentGhost = false;  // This should already exist, tied to the checkbox

// Add a new variable to control ghost visibility
let showGhost = false;

// Milestone 3 — racing line record mode (from designer)
let recordLineId = null;
let activeChaseLineId = null;
let showRacingLines = true;

function pixelToTrackMeters(px, py) {
  const cx = px - trackOffset.x;
  const cy = py - trackOffset.y;
  if (geoCanvasTransform) {
    const w = canvasToMercator(cx, cy);
    const ll = worldPxToLatLng(w.x, w.y, geoCanvasTransform.zoom);
    return latLngToMeters(currentTrack.geo, ll.lat, ll.lng);
  }
  return {
    x: cx / currentTrack.scale,
    y: (canvas.height - cy) / currentTrack.scale
  };
}

// Track meters -> canvas pixels without trackOffset (used for layout / centering).
function trackMetersToLocalPixel(mx, my) {
  if (geoCanvasTransform) {
    const ll = metersToLatLng(currentTrack.geo, mx, my);
    const w = latLngToWorldPx(ll.lat, ll.lng, geoCanvasTransform.zoom);
    return mercatorToCanvas(w.x, w.y);
  }
  return {
    x: mx * currentTrack.scale,
    y: canvas.height - (my * currentTrack.scale)
  };
}

function trackMetersToPixel(mx, my) {
  const local = trackMetersToLocalPixel(mx, my);
  return {
    x: local.x + trackOffset.x,
    y: local.y + trackOffset.y
  };
}

// Position the player at the track's declarative start position (in track
// meters) when available, otherwise at the legacy bottom-center spot.
// Must be called after computeBuoys() so trackOffset is up to date.
// At a surf spot the rider sits in the lineup until they first give it power.
// Without this every passing wave carries the board some way in to the beach,
// and after a minute of looking on it would be under the breaking ones.
let lineupWait = false;
let atSurfSpot = false;

function trackSurfSpot(track) {
  const at = track?.geo?.origin;
  return at ? surfSpotNear(at.lat, at.lng) : null;
}

function placePlayerAtStart() {
  const sp = currentTrack.startPosition;
  const spot = trackSurfSpot(currentTrack);
  lineupWait = atSurfSpot = !!spot;
  if (spot) {
    // Behind the breaking waves, wherever waves this high break.
    const lineup = surfLineup(placeSurf(spot, trackMetersToPixel(0, 0), pixelsPerMeter(), surfWishM(spot)));
    pos.x = lineup.x;
    pos.y = lineup.y;
    heading = lineup.heading;
  } else if (sp && Number.isFinite(sp.x) && Number.isFinite(sp.y)) {
    const p = trackMetersToPixel(sp.x, sp.y);
    pos.x = p.x;
    pos.y = p.y;
    // headingDeg: 0 = +x in track meters, 90 = +y (north on track grid).
    // For geo tracks, convert to screen-space so heading matches the map rotation.
    const deg = sp.headingDeg ?? 90;
    const rad = deg * Math.PI / 180;
    const ahead = trackMetersToPixel(
      sp.x + Math.cos(rad) * 5,
      sp.y + Math.sin(rad) * 5
    );
    heading = Math.atan2(ahead.y - p.y, ahead.x - p.x);
  } else {
    // A course on the map without a start: below its middle.
    pos.x = geoCanvasTransform ? 0 : (canvas.width / 2) - 4;
    pos.y = geoCanvasTransform ? 40 * WORLD_PX_PER_M : canvas.height - 150;
    heading = -Math.PI / 2; // Point upward (-90 degrees)
  }
  prevPos.x = pos.x;
  prevPos.y = pos.y;
  resetFollowCamera();
}

// --- Follow camera (smooth edge tracking, no wrap) ---
const FOLLOW_MARGIN_FRAC = 0.28;
const FOLLOW_MARGIN_MIN = 140;
const FOLLOW_TAU = 0.45;
const CAM_SCALE_TAU = 0.42;
const OVERVIEW_CENTER_TAU = 0.65;
// Rides start in chase. Z cycles chase → race zoom → 1 km → 5 km → chase,
// Shift+Z the other way. Pitch and bearing ease, so every step is a camera
// move rather than a cut.
const ZOOM_STOPS = [
  { id: 'chase', meters: 0, title: 'Chase view' },
  { id: 'race', meters: 0, title: 'Race zoom' },
  { id: 'km1', meters: 1000, title: 'Overview — 1 km' },
  { id: 'km5', meters: 5000, title: 'Overview — 5 km' }
];
const PITCH_TAU = 0.62;
// A glide between the views (viewGlide) is eased already. The camera follows it
// closely, or it comes near before it looks down and the board drops out of the
// picture. `k` is how closely, 0 to 1, `ahead` where it aimed last.
const GLIDE_TAU = 0.08;
const glideAim = { k: 0, ahead: null };
const BEARING_TAU = 0.4;
const CHASE_CENTER_TAU = 0.55;
let viewPitch = 0;
let viewBearing = FLAT_BEARING;
let viewDistance = 0;
let zoomHintUntil = 0;
let groundRenderer = null;
let chaseTileBlits = [];

function zoomStop(index = zoomStopIndex) {
  return ZOOM_STOPS[index] || ZOOM_STOPS[0];
}

function isChaseZoom() {
  return zoomStop().id === 'chase';
}

function isOverviewZoom() {
  return zoomStop().meters > 0;
}

function overviewMeters() {
  return zoomStop().meters || 0;
}

function followTargetScale() {
  const meters = overviewMeters() || (isChaseZoom() ? 0 : RACE_VIEW_METERS);
  const ppm = pixelsPerMeter();
  if (!meters || !ppm || !canvas.width || !canvas.height) return padViewZoom;
  const view = Math.min(canvas.width, canvas.height);
  return Math.max(0.02, view / (meters * ppm) * padViewZoom);
}

function zoomStopTitle(index) {
  return zoomStop(index).title;
}

function nextZoomHint() {
  const last = ZOOM_STOPS.length - 1;
  if (zoomStopIndex === last && 'ontouchstart' in window) {
    return 'pinch out · world map';
  }
  const next = zoomStop((zoomStopIndex + 1) % ZOOM_STOPS.length);
  if (next.id === 'race') return 'Z · race zoom';
  if (next.id === 'chase') return 'Z · chase view';
  return next.meters >= 1000 ? `Z · ${next.meters / 1000} km overview` : `Z · ${next.title}`;
}

const CHASE_CAMERA_KEY = 'efoil_chase_camera';
const BY_TOUCH = fingerPointer.matches;
const CHASE_START = ON_PHONE ? CHASE_PHONE : BY_TOUCH ? CHASE_TABLET : CHASE_DEFAULTS;
let chaseSettings = loadChaseSettings();

function loadChaseSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(CHASE_CAMERA_KEY) || 'null');
    return clampChaseSettings(ownChase(saved, CHASE_START), CHASE_START);
  } catch {
    return clampChaseSettings(null, CHASE_START);
  }
}

function setChaseSettings(next) {
  // Dragging one threshold past the other pushes the other along, so
  // neither slider gets stuck.
  const merged = { ...chaseSettings, ...next };
  if ('fastKmh' in next && !('slowKmh' in next) && merged.fastKmh < merged.slowKmh + 1) {
    merged.slowKmh = Math.max(CHASE_LIMITS.kmh[0], merged.fastKmh - 1);
  }
  chaseSettings = clampChaseSettings(merged, CHASE_START);
  // Editing the camera panel hands chase back to those settings.
  padChase = null;
  try { localStorage.setItem(CHASE_CAMERA_KEY, JSON.stringify(chaseSettings)); } catch {}
}

/** The speed blend's settings. A touch screen's own are low enough to see the waves. */
function chaseFor(surfSpot) {
  return surfSpot && !BY_TOUCH ? surfChase(chaseSettings, CHASE_START) : chaseSettings;
}

// Chase has a wide lens (CHASE_LENS in chaseCam.js), the overviews the usual one.
// Everything that asks for the focal length gets the one of the moment. `?lens=0`
// keeps the usual lens and `?lens=2` opens it twice as far, for comparison.
const LENS_TAU = 0.6;
const LENS_WISH = Math.max(0, Math.min(2, Number(new URLSearchParams(location.search).get('lens') ?? 1) || 0));
const LENS = BY_TOUCH ? CHASE_LENS_TOUCH : CHASE_LENS;
let lensOpen = 0;

function lensPx() {
  return lensAt(canvas.height || 1, canvas.width, lensOpen, LENS);
}

/** How open the lens should be. Only chase has it, not the overviews or a flight up to the globe. */
function wantLens() {
  return isChaseZoom() && camFlight?.dir !== 'up' ? LENS_WISH : 0;
}

function stepLens(dt) {
  lensOpen += (wantLens() - lensOpen) * (1 - Math.exp(-dt / LENS_TAU));
  if (Math.abs(lensOpen) < 1e-3) lensOpen = 0;
}

function currentChasePose(tour = false) {
  const replay = ghostReplaySample;
  const kmh = replay ? replay.speedKmh : rideKmh();
  const liftM = replay ? replay.liftM : shownBoardLiftM;
  return chaseFraming(
    kmh,
    pixelsPerMeter(),
    tour ? tourPose(courseTour.plan.heightM) : padChase ? padChaseSettings() : chaseFor(atSurfSpot),
    liftM,
    lensPx() / focalLength(canvas.height || 1, canvas.width)
  );
}

// --- The Swell slider, and the wave's height under the Pegasus ---
let swellPanel = null;

// With less swell than this the water where the rider is counts as sheltered.
const SWELL_SHELTER_M = 0.15;

/** What the panel shows, and where its choice goes. */
function swellHere() {
  const at = currentTrack?.geo?.origin;
  if (!at) return { reaches: false };
  const spot = trackSurfSpot(currentTrack);
  if (spot) return { reaches: true, surf: true, heightM: surfWishM(spot), usualM: surfUsualM(spot) };
  const scape = venueScape(at);
  const built = scape ? scape.swell : undefined;
  if (!built) return { reaches: built === null ? false : null };
  const usualM = usualSwell(built.openDeg);
  const sheltered = !!sea.swell && sea.swell.shareAt(pos.x, pos.y) * sea.swell.built.heightM < SWELL_SHELTER_M;
  return { reaches: true, surf: false, sheltered, heightM: askedSwell(swellPlace(scape)) || usualM, usualM };
}

function setSwellHere(m) {
  const spot = trackSurfSpot(currentTrack);
  const scape = spot ? null : venueScape(currentTrack.geo.origin);
  if (spot || scape) pickSwell(spot ? spot.name : swellPlace(scape), m);
}

function syncSwellPanel() {
  if (!swellPanel) {
    swellPanel = mountSwellPanel({
      button: document.getElementById('swellBtn'),
      panel: document.getElementById('swellPanel'),
      get: swellHere,
      set: setSwellHere,
      onOpen: () => cameraPanel?.close()
    });
  }
  swellPanel.setVisible(!!currentTrack?.geo?.origin && !SKIP_WATER && !atlas.open && !boardSetup.open);
  swellPanel.refresh();
}

const waveNow = document.getElementById('waveNow');
const [waveNowName, waveNowM] = waveNow.children;
// Behind the crest a wave is still this one for this many of its heights, and
// in front of it from where the water starts to rise.
const ON_WAVE_H = [-1.1, 3.5];

/** "This wave 12 m" with its height as it is now, or "Incoming 15 m": how high the next one will get. */
function stepWaveNow() {
  const surf = !atlas.open && !camFlight && sea.up > 0.5 ? sea.surf : null;
  let on = null;
  let next = null;
  if (surf) {
    const here = surfAt(surf.place, surf.waves, pos.x, pos.y, {}, true);
    if (here && here.u > ON_WAVE_H[0] * here.waveM && here.u < ON_WAVE_H[1] * here.waveM) on = surf.waves.find(w => w.i === here.i);
    if (!on) next = surfNext(surf.place, surf.time, pos.x, pos.y);
  }
  const hidden = !on && next == null;
  if (waveNow.hidden !== hidden) waveNow.hidden = hidden;
  if (hidden) return;
  const name = on ? 'This wave' : 'Incoming';
  // Both are how high the wave stands now, so the rider can read from where it
  // is and how fast it grows how big it will be. Far out it has yet to rise.
  const wave = on || surf.waves.find(w => w.i === next);
  const text = `${(wave ? surfHeight(surf.place, wave) : 0).toFixed(1)} m`;
  if (waveNowName.textContent !== name) waveNowName.textContent = name;
  if (waveNowM.textContent !== text) waveNowM.textContent = text;
}

let cameraPanel = null;
function syncCameraPanel() {
  if (!cameraPanel) {
    const button = document.getElementById('cameraBtn');
    const row = document.getElementById('cameraChromeRow');
    const panel = document.getElementById('cameraPanel');
    if (!button || !row || !panel) return;
    cameraPanel = mountCameraPanel({
      button, row, panel,
      get: () => chaseSettings,
      set: setChaseSettings,
      defaults: CHASE_START,
      firstPerson: CHASE_FIRST_PERSON,
      limits: CHASE_LIMITS,
      onOpen: () => swellPanel?.close()
    });
  }
  cameraPanel.setVisible(isChaseZoom() && !atlas.open && !boardSetup.open);
}

// On a breaking wave the camera comes in low behind the board and looks
// down the line, so it fits in the tube.
const SURF_CAM = Object.freeze({ heightM: 1.35, behindM: 5.2, lookDownDeg: 8 });
const SURF_CAM_DEEP_M = 3.3;
function surfPose(pose) {
  const k = padChase || ghostReplaySample ? 0 : surfRide.cam;
  if (!(k > 0.001)) return pose;
  const c = { ...SURF_CAM, behindM: SURF_CAM.behindM + (SURF_CAM_DEEP_M - SURF_CAM.behindM) * surfRide.deep };
  c.behindM *= surfRide.near;
  if (surfRide.over + sea.pushedM > 0) {
    // Tilted down as much as the board drops in the view.
    const down = h => Math.atan2(h, c.behindM) * 180 / Math.PI;
    c.lookDownDeg += down(c.heightM + surfRide.over + sea.pushedM) - down(c.heightM);
    c.heightM += surfRide.over;
  }
  const near = chaseFraming(0, pixelsPerMeter(), {
    slowKmh: 10, fastKmh: 45, slowHeightM: c.heightM, slowBehindM: c.behindM, slowLookDownDeg: c.lookDownDeg,
    fastHeightM: c.heightM, fastBehindM: c.behindM, fastLookDownDeg: c.lookDownDeg
  }, shownBoardLiftM);
  const mix = (a, b) => a + (b - a) * k;
  return {
    ...pose, pitch: mix(pose.pitch, near.pitch), distance: mix(pose.distance, near.distance),
    ahead: mix(pose.ahead, near.ahead), behindM: mix(pose.behindM, near.behindM)
  };
}

// 0 with the eye on the board, 1 once it is 15 m or more behind. A close
// camera has to ride with the board: the usual lag would leave the eye
// metres behind it at speed and swing it sideways in a turn.
const CHASE_LAG_FULL_M = 15;
function chaseLag(pose) {
  return Math.min(1, Math.max(0, pose.behindM / CHASE_LAG_FULL_M));
}

// At speed the camera trails the board by some metres, and in a turn its direction
// trails the board's as well. A paused replay keeps both, or the camera would run at
// the board and push its spray out of the picture. `vx`, `vy` are the board's speed as
// the camera feels it, null once another moment or another rider is picked.
const pauseHeld = { t: null, on: null, swing: 0, vx: null, vy: null };
const PAUSE_SWING_MAX = 0.4;
function holdPausedCamera(paused, hd) {
  const h = pauseHeld;
  if (!paused) {
    h.t = null;
    return;
  }
  const t = ghostPlaybackTimeSec();
  const on = cast?.on || null;
  h.fresh = h.t === null;
  if (h.fresh) {
    // Further round than that it is still on its way over, not trailing.
    const swing = angleDelta(chaseBearing(hd), viewBearing);
    h.swing = Math.abs(swing) < PAUSE_SWING_MAX ? swing : 0;
  }
  if (h.fresh || h.t !== t || h.on !== on) h.vx = h.vy = null;
  if (!h.fresh && (h.t !== t || h.on !== on)) h.swing = 0;
  h.t = t;
  h.on = on;
}

function chaseLookDir(pose, hd) {
  return viewBearing + angleDelta(viewBearing, hd) * chaseLag(pose);
}

// Head tilt at the closest camera: a quarter of the lean, trailing it through
// a critically damped spring so it follows about HEAD_TILT_LAG_S behind and
// never starts or stops with a jerk.
const HEAD_TILT_SHARE = 0.25;
const HEAD_TILT_LAG_S = 0.25;
const headTilt = { deg: 0, vel: 0 };

function resetHeadTilt() {
  headTilt.deg = 0;
  headTilt.vel = 0;
}

// `share` is 1 chasing from straight behind and 0 with no tilt at all.
function stepHeadTilt(dt, share, leanDeg = bankAngleDeg) {
  if (!(dt > 0)) return;
  const target = leanDeg * HEAD_TILT_SHARE * Math.max(0, Number(share) || 0);
  const w = 2 / HEAD_TILT_LAG_S;
  // Exact step of x'' = w²(target - x) - 2w x', stable for any dt.
  const e = Math.exp(-w * dt);
  const x0 = headTilt.deg - target;
  const c = headTilt.vel + w * x0;
  headTilt.deg = target + (x0 + c * dt) * e;
  headTilt.vel = (c - w * (x0 + c * dt)) * e;
}

function resetFollowCamera() {
  const s = followTargetScale();
  followCam.scale = s;
  lensOpen = wantLens();
  const pose = currentChasePose();
  if (isOverviewZoom() && canvas.width) {
    followCam.tx = canvas.width / 2 - pos.x * s;
    followCam.ty = canvas.height / 2 - pos.y * s;
  } else if (isChaseZoom() && canvas.width) {
    const mid = boardMiddle(pos.x, pos.y, heading);
    const lx = mid.x + Math.cos(heading) * pose.ahead;
    const ly = mid.y + Math.sin(heading) * pose.ahead;
    followCam.tx = canvas.width / 2 - lx * s;
    followCam.ty = canvas.height / 2 - ly * s;
  } else {
    followCam.tx = pos.x * (1 - s);
    followCam.ty = pos.y * (1 - s);
  }
  viewPitch = isChaseZoom() ? pose.pitch : 0;
  viewDistance = isChaseZoom() ? pose.distance : lensPx() / Math.max(s, 1e-4);
  viewBearing = isChaseZoom() ? heading : FLAT_BEARING;
  dropSurfHold();
  resetHeadTilt();
}

// Where the camera was going in the last frame.
const followAim = { tx: 0, ty: 0, s: 0 };

function updateFollowCamera(dt) {
  const w = canvas.width;
  const h = canvas.height;
  if (!w || !h) return;
  if (camFlight) {
    shot.eye = null;
    stepLens(dt);
    stepRideFlight();
    return;
  }

  const view = shotNow();
  if (photoCut) {
    photoCut = false;
    shot.lock = shot.eye = null;
    shot.cut = true;
    introCamBack = 0;
    resetHeadTilt();
    dt = 60;
  }
  // From a buoy the picture cuts back to the board, it doesn't fly.
  if (shot.was === 'buoy' && view !== 'buoy') {
    resetHeadTilt();
    shot.cut = true;
    dt = 60;
  }
  shot.was = view;
  if (view !== 'buoy') shot.eye = null;

  const targetScale = followTargetScale();
  const scaleA = 1 - Math.exp(-dt / CAM_SCALE_TAU);
  const oldS = followCam.scale || 1;
  const newS = oldS + (targetScale - oldS) * scaleA;
  const focus = tourFocus();
  const replayLive = refreshGhostReplaySample();
  const replay = focus ? null : replayLive;
  if (focus) ghostReplaySample = null;
  if (view === 'buoy' && replay && stepBuoyShot(dt)) return;
  stepLens(dt);
  if (view === 'padlock' && replay && cast) return stepPadlock(dt, newS);
  shot.lock = null;
  const px = focus ? focus.x : (replay ? replay.x : pos.x);
  const py = focus ? focus.y : (replay ? replay.y : pos.y);
  const hd = focus ? focus.heading : (replay ? replay.heading : heading);
  const rsx = px * oldS + followCam.tx;
  const rsy = py * oldS + followCam.ty;
  followCam.scale = newS;
  followCam.tx = rsx - px * newS;
  followCam.ty = rsy - py * newS;

  const s = followCam.scale;
  let tx;
  let ty;
  let tau = isOverviewZoom() ? OVERVIEW_CENTER_TAU : FOLLOW_TAU;
  const pose = surfPose(currentChasePose(!!focus));
  const chasing = isChaseZoom();
  glideAim.k += ((viewGlide && chasing && !focus ? 1 : 0) - glideAim.k) * (1 - Math.exp(-dt / 0.12));
  const pitchA = 1 - Math.exp(-dt / (PITCH_TAU * Math.pow(GLIDE_TAU / PITCH_TAU, glideAim.k)));
  const targetPitch = chasing ? pose.pitch : 0;
  const flatD = lensPx() / Math.max(s, 1e-4);
  const targetDist = chasing ? pose.distance : flatD;
  if (!(viewDistance > 1)) viewDistance = targetDist;
  viewPitch += (targetPitch - viewPitch) * pitchA;
  viewDistance += (targetDist - viewDistance) * pitchA;
  const bearingTau = chasing ? BEARING_TAU * Math.max(0.25, chaseLag(pose)) : BEARING_TAU;
  const paused = !!replay && !isGhostPreviewPlaying();
  const orbitHd = focus ? hd : chaseBearing(hd);
  holdPausedCamera(paused && chasing, hd);
  const swing = paused && chasing ? pauseHeld.swing : 0;
  // How far round from straight behind the board the camera sits.
  const round = surfHold.k > 0 && !replay ? angleDelta(hd, viewBearing) : chaseOrbit();
  viewBearing = easeAngle(viewBearing, chasing ? orbitHd + swing : FLAT_BEARING, dt, bearingTau);
  // The horizon tilts with the lean from behind. Swung round to the side
  // or the front it fades out, since the lean is no longer across the view.
  const tiltShare = chasing && !focus && pose.blend >= 1 ? Math.max(0, Math.cos(round)) : 0;
  stepHeadTilt(dt, tiltShare, replay ? replay.leanDeg : bankAngleDeg);
  if (!chasing) glideAim.ahead = null;
  if (isChaseZoom()) {
    const dir = focus ? hd : chaseLookDir(pose, orbitHd);
    // Aim from the eased tilt and distance, not their targets, so the eye
    // stays the chosen distance behind the board while a speed change eases
    // in. Aiming at the target pushed a first-person eye metres ahead of
    // the board until the tilt caught up.
    const ppm = pixelsPerMeter();
    const ahead = focus
      ? pose.ahead
      : Math.max(0, viewDistance * Math.sin(viewPitch) - pose.behindM * ppm);
    const mid = focus ? { x: px, y: py } : boardMiddle(px, py, hd);
    const lx = mid.x + Math.cos(dir) * ahead;
    const ly = mid.y + Math.sin(dir) * ahead;
    const nearer = glideAim.ahead == null || focus ? 0 : (glideAim.ahead - ahead) * glideAim.k * s;
    followCam.tx += Math.cos(dir) * nearer;
    followCam.ty += Math.sin(dir) * nearer;
    glideAim.ahead = focus ? null : ahead;
    tx = w / 2 - lx * s;
    ty = h / 2 - ly * s;
    // The follow lag trails the camera behind the board. Swung round to the
    // side or the front that trail would slide the board off the screen, so
    // the camera holds on tighter the further it is from straight behind.
    const fromBehind = Math.max(0.04, Math.cos(round));
    tau = focus ? INTRO_LINE_CAM_TAU : CHASE_CENTER_TAU * Math.max(0.02, chaseLag(pose)) * fromBehind;
    if (focus) introCamBack = 1;
  } else if (focus) {
    const look = Math.min(70, 28 / Math.max(0.25, s));
    const lx = px + Math.cos(hd) * look;
    const ly = py + Math.sin(hd) * look;
    tx = w / 2 - lx * s;
    ty = h / 2 - ly * s;
    tau = INTRO_LINE_CAM_TAU;
    introCamBack = 1;
  } else if (isOverviewZoom()) {
    tx = w / 2 - px * s;
    ty = h / 2 - py * s;
  } else {
    const mx = Math.max(FOLLOW_MARGIN_MIN, w * FOLLOW_MARGIN_FRAC);
    const my = Math.max(FOLLOW_MARGIN_MIN, h * FOLLOW_MARGIN_FRAC);
    const pace = replay ? replay.speedKmh : speed * speedConversion;
    const look = Math.min(110, (pace / 55) * 85);
    const fx = px + Math.cos(hd) * look;
    const fy = py + Math.sin(hd) * look;
    tx = followCam.tx;
    ty = followCam.ty;
    const sx = fx * s + tx;
    const sy = fy * s + ty;
    if (sx < mx) tx += mx - sx;
    else if (sx > w - mx) tx += (w - mx) - sx;
    if (sy < my) ty += my - sy;
    else if (sy > h - my) ty += (h - my) - sy;
  }

  if (!focus && introCamBack > 0) {
    if (!paused) introCamBack = Math.max(0, introCamBack - dt / INTRO_BACK_S);
    tau += (Math.max(tau, 0.9) - tau) * introCamBack * introCamBack * (3 - 2 * introCamBack);
  }

  if (paused && chasing) {
    const v = replay.speedKmh / 3.6 * pixelsPerMeter();
    const vx = Math.cos(hd) * v;
    const vy = Math.sin(hd) * v;
    if (pauseHeld.fresh) {
      const lx = (followCam.tx - tx) / (tau * s);
      const ly = (followCam.ty - ty) / (tau * s);
      if (Math.hypot(lx - vx, ly - vy) < v * 0.5) Object.assign(pauseHeld, { vx: lx, vy: ly });
    }
    tx += (pauseHeld.vx ?? vx) * tau * s;
    ty += (pauseHeld.vy ?? vy) * tau * s;
  }

  // The camera trails the board by a little. In a frame that took several times
  // as long it would catch up on some of that and jerk, so such a
  // frame is taken in the usual steps, with the board moving on between them.
  const steps = Math.max(1, Math.min(8, Math.round(dt * 60)));
  const a = 1 - Math.exp(-dt / steps / tau);
  const moved = steps > 1 && followAim.s === s ? [tx - followAim.tx, ty - followAim.ty] : [0, 0];
  for (let i = steps - 1; i >= 0; i--) {
    followCam.tx += (tx - moved[0] * i / steps - followCam.tx) * a;
    followCam.ty += (ty - moved[1] * i / steps - followCam.ty) * a;
  }
  Object.assign(followAim, { tx, ty, s });
  if (introCamBack > 0 && !focus && !paused) {
    const dx = tx - followCam.tx;
    const dy = ty - followCam.ty;
    if (dx * dx + dy * dy < 36) introCamBack = 0;
  }

}

// Lines drawn in world pixels keep their width on screen from race zoom out.
// Chase, and zooming in past race zoom, let them grow.
function worldMarkerScale() {
  const race = Math.min(canvas.width, canvas.height) / (RACE_VIEW_METERS * pixelsPerMeter());
  return 1 / Math.min(followCam.scale || 1, Math.max(1, race || 1));
}

const cameraKey = { cam: null };
const NO_OFF = [0, 0, 0];
function viewCamera(overrides) {
  const s = overrides?.scale ?? followCam.scale ?? 1;
  const tx = overrides?.tx ?? followCam.tx;
  const ty = overrides?.ty ?? followCam.ty;
  const w = canvas.width || 1;
  const h = canvas.height || 1;
  let pitch = overrides?.pitch ?? viewPitch;
  let bearing = overrides?.bearing ?? viewBearing;
  const [offX, offY, offZ] = overrides ? NO_OFF : dive.off;
  const turn = !overrides && pitch >= 0.6 && (gazeRad || offX || offY || offZ);
  const pitched = !isFlatView(pitch, bearing);
  let distance = overrides?.distance;
  if (!(distance > 0) && pitched && viewDistance > 1) distance = viewDistance;
  const roll = overrides?.roll ?? (pitched ? headTilt.deg * Math.PI / 180 : 0);
  // Every projected point asks for the camera, thousands of times a frame,
  // and it moves once. Nobody may write to the camera they get.
  const lift = sea.up > 0 ? sea.liftPx : 0;
  // Turned about the eye itself, so only the look changes, not the place.
  let slideX = 0;
  let slideY = 0;
  let eye = null;
  if (turn && distance > 1) {
    const high = distance * Math.cos(pitch);
    const most = GAZE_MOST_PITCH + (GAZE_UNDER_PITCH - GAZE_MOST_PITCH) * dive.k;
    const to = Math.max(0.3, Math.min(Math.max(pitch, most), pitch - gazeRad));
    const was = high * Math.tan(pitch);
    // Looking level or up it meets no ground: then the point it looks at is
    // only somewhere ahead.
    const flat = Math.min(to, Math.max(pitch, GAZE_MOST_PITCH));
    const now = high * Math.tan(flat);
    const ppm = pixelsPerMeter();
    slideX = Math.cos(bearing) * (now - was) + offX * ppm;
    slideY = Math.sin(bearing) * (now - was) + offY * ppm;
    eye = {
      x: (w / 2 - tx) / s - Math.cos(bearing) * was + offX * ppm,
      y: (h / 2 - ty) / s - Math.sin(bearing) * was + offY * ppm,
      z: high + lift + offZ * ppm
    };
    distance = high / Math.cos(flat);
    pitch = to;
  }
  const up = sea.swell ? sea.up : 0;
  const surf = sea.surf;
  const k = cameraKey;
  if (k.cam && k.s === s && k.tx === tx && k.ty === ty && k.w === w && k.h === h &&
    k.pitch === pitch && k.bearing === bearing && k.distance === distance && k.roll === roll &&
    k.slideX === slideX && k.slideY === slideY && k.lift === lift && k.offZ === offZ && k.open === lensOpen && k.up === up && k.swell === sea.swell && k.surf === surf) return k.cam;
  Object.assign(k, { slideX, slideY, offZ, s, tx, ty, w, h, pitch, bearing, distance, roll, lift, open: lensOpen, up, swell: sea.swell, surf });
  k.cam = makeCamera({
    lx: (w / 2 - tx) / s + slideX,
    ly: (h / 2 - ty) / s + slideY,
    scale: s,
    pitch,
    bearing,
    viewW: w,
    viewH: h,
    distance,
    roll,
    lift,
    eye,
    open: lensOpen,
    lens: LENS
  });
  if (up > 0) {
    // The height the ground shader draws there (swellLift).
    const { eyeX, eyeY } = k.cam;
    const { swell, ppm } = sea;
    k.cam.sea = (x, y) => {
      const h = swell.heightAt(x, y, sea.time);
      const hit = surf ? surfAt(surf.place, surf.waves, x, y, surfHit) : null;
      return (h ? h * up * ppm * reachFade(Math.hypot(x - eyeX, y - eyeY) / ppm) : 0) + (hit ? hit.h * ppm : 0);
    };
  }
  return k.cam;
}

/** 1 on a top-down view, 0 once the chase tilt has arrived. */
function passRingAlpha() {
  const p = Math.abs(viewPitch);
  if (p <= 0.004) return 1;
  return 1 - Math.min(1, p / CHASE_PITCH);
}

function projectWorld(x, y) {
  return project(viewCamera(), x, y);
}

// Close third-person would otherwise blow the flat-view sprites up by the
// full perspective factor. Cap it so a buoy stays a readable marker while
// the ground itself still comes up to the camera.
const CHASE_MARKER_MAX_SCALE = 4;
function perspectiveFactor(depth) {
  const cam = viewCamera();
  return Math.min(cam.f / Math.max(depth, 1), CHASE_MARKER_MAX_SCALE);
}

// World pixels a ground mark needs at (x, y) to be at least `px` on screen.
// Buoys and arrows are drawn at their real size, and only grow to this
// floor once the camera is far enough out that they would vanish.
function groundFloorPx(x, y, px) {
  const cam = viewCamera();
  return px * Math.max(1, viewDepth(cam, x, y)) / cam.f;
}

// A water-level segment cut at the near plane, so a gate or wake that runs
// under the camera keeps the part still in front of it.
function projectGroundSegment(x1, y1, x2, y2) {
  const cam = viewCamera();
  const near = 1.25;
  const d1 = viewDepth(cam, x1, y1);
  const d2 = viewDepth(cam, x2, y2);
  if (d1 < near && d2 < near) return null;
  if (d1 < near || d2 < near) {
    const t = (near - d1) / (d2 - d1);
    const cx = x1 + (x2 - x1) * t;
    const cy = y1 + (y2 - y1) * t;
    if (d1 < near) { x1 = cx; y1 = cy; } else { x2 = cx; y2 = cy; }
  }
  const a = project(cam, x1, y1);
  const b = project(cam, x2, y2);
  return a && b ? [a, b] : null;
}

function strokeWorldLine(x1, y1, x2, y2) {
  const seg = projectGroundSegment(x1, y1, x2, y2);
  if (!seg) return;
  const [a, b] = seg;
  const width = ctx.lineWidth;
  const depth = Math.max(1, (a.depth + b.depth) * 0.5);
  ctx.lineWidth = width * perspectiveFactor(depth);
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.lineWidth = width;
}

function cycleZoomStop(dir = 1) {
  if (camFlight) return;
  if (ghostReplay) replayZoomIndex = null;
  const n = ZOOM_STOPS.length;
  const step = dir < 0 ? -1 : 1;
  zoomStopIndex = (zoomStopIndex + step + n) % n;
  padViewZoom = 1;
  zoomHintUntil = performance.now() + 1800;
  prefetchGeoTiles();
}

/** Discrete zoom for pinch: +1 zooms out (chase→race→1km→5km), -1 zooms in. Clamps at ends (no Z-style wrap). */
function nudgeZoomStop(dir) {
  if (camFlight) return false;
  if (ghostReplay) replayZoomIndex = null;
  const n = ZOOM_STOPS.length;
  const next = zoomStopIndex + (dir < 0 ? -1 : 1);
  if (next < 0 || next >= n) return false;
  zoomStopIndex = next;
  padViewZoom = 1;
  zoomHintUntil = performance.now() + 1800;
  prefetchGeoTiles();
  return true;
}

function drawZoomHint() {
  if (boardSetup.open) return;
  const now = performance.now();
  ctx.save();
  ctx.textAlign = 'center';
  ctx.font = '13px sans-serif';
  // The next stop is a link in the top-right corner now (#zoomBtn). Only
  // the name of the stop you just reached flashes here.
  if (now < zoomHintUntil) {
    ctx.globalAlpha *= Math.min(1, (zoomHintUntil - now) / 400);
    ctx.fillStyle = '#fff';
    // Over a white beach it is white on white.
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 5 * (canvas.width / (canvas.clientWidth || canvas.width));
    ctx.fillText(zoomStopTitle(zoomStopIndex) + (ON_PHONE ? '' : '  (Z)'), canvas.width / 2, 196);
  }
  ctx.restore();
}

// Required crossing direction for directional gates, in pixel space.
function gateDirectionPx() {
  const d = (currentTrack.gate && currentTrack.gate.direction) || { x: 1, y: 0 };
  const p0 = trackMetersToPixel(0, 0);
  const p1 = trackMetersToPixel(d.x, d.y);
  const vx = p1.x - p0.x;
  const vy = p1.y - p0.y;
  const len = Math.hypot(vx, vy) || 1;
  return { x: vx / len, y: vy / len };
}

function recordGhostData(timeSec) {
  if (!lapActive) return;
  const trackM = pixelToTrackMeters(pos.x, pos.y);
  // Calculate the current average speed based on sumSpeeds and frameCount
  const currentAvgSpeed = frameCount > 0 ? sumSpeeds / frameCount : 0;
  // Add current speed data to the ghost frame
  recordedGhost.push({
    time: timeSec,
    x: trackM.x,
    y: trackM.y,
    heading,
    speedKmh: speed * speedConversion, // Current speed
    avgSpeedKmh: currentAvgSpeed,      // Running average speed
    // The maneuver itself, so a replay rolls and rides at the height it did.
    leanDeg: Math.round(bankAngleDeg * 10) / 10,
    liftM: Math.round(shownBoardLiftM * 1000) / 1000,
    rideM: Math.round(rideHeightM * 1000) / 1000,
    pitchDeg: Math.round(boardPitchRad * 1800 / Math.PI) / 10,
    power: ridePowerPct()
  });
}

// The trigger, or the keyboard, as a percent. Arrow up is full power and
// arrow down is none; with neither held a pad's trigger is the setting.
function ridePowerPct() {
  if (keys['ArrowUp']) return 100;
  if (keys['ArrowDown']) return 0;
  const pad = racingPad();
  if (pad.connected) return Math.round(Math.max(0, Math.min(1, pad.throttle)) * 100);
  return 0;
}

// The sim's own turn rate (radians a second) at this speed and lean, the
// same sum update() turns the rider's board by. ghostPose.js solves it
// backwards to lean an imported ghost into its turns.
function turnRateAt(speedKmh, leanDeg) {
  const absBank = Math.abs(leanDeg);
  const steerDeg = Math.min(absBank, BANK_ANGLE_MAX);
  const radius = getTurnRadius(speedKmh, steerDeg, standardRider);
  const steerRad = steerDeg * Math.PI / 180;
  return (steerRad * turnGain) * ((1 / radius) + lowFactor) / railRadiusScale(absBank);
}

// GPX and CSV ghosts have no lean and no ride height. Work both out once,
// the first time a ghost plays, from its line and speed with the rider model
// (ghostPose.js). A lap recorded in the sim already has both and is left alone.
const posedGhostFrames = new WeakSet();
function ensureGhostPose(frames) {
  if (posedGhostFrames.has(frames) || !currentTrack) return;
  posedGhostFrames.add(frames);
  // A counter-clockwise turn in track metres is a positive lean when the
  // map keeps its handedness on screen, and a negative one when it flips.
  const o = trackMetersToPixel(0, 0);
  const ex = trackMetersToPixel(1, 0);
  const ey = trackMetersToPixel(0, 1);
  const det = (ex.x - o.x) * (ey.y - o.y) - (ex.y - o.y) * (ey.x - o.x);
  inferGhostPose(frames, {
    yawRateAt: turnRateAt,
    maxLeanDeg: RAIL_BANK_MAX,
    rollDps: UNLEAN_MAX_DPS,
    turnSign: det < 0 ? -1 : 1,
    liftKmh: BOARD_LIFT_KMH,
    liftM: BOARD_LIFT_M,
    takeoffS: BOARD_TAKEOFF_S,
    touchdownS: BOARD_TOUCHDOWN_S
  });
}

// Each lap is made one smooth ride the first time it plays (lapPath.js).
const ghostPaths = new WeakMap();
function getGhostPosition(t, ghostData) {
  const frames = ghostData?.frames;
  if (!Array.isArray(frames) || !frames.length) return null;
  ensureGhostPose(frames);
  let path = ghostPaths.get(frames);
  if (path === undefined) {
    path = lapPath(frames);
    ghostPaths.set(frames, path);
  }
  if (!path) return { ...frames[0] };
  const at = path.at(t);
  // A stored heading may be the way it was on the screen where the lap was
  // ridden, so only the path says where the board points.
  if (at.heading == null) {
    at.heading = frames[0].heading || 0;
    at.headingSpace = frames[0].headingSpace;
  } else at.headingSpace = 'trackMeters';
  return at;
}

// GPS / session ghosts store heading in track-meter radians; legacy sim ghosts
// store screen-space heading. Convert at draw time so refits stay correct.
function ghostFrameHeadingToScreen(frame) {
  if (!frame) return 0;
  if (frame.headingSpace === 'trackMeters' || frame.headingSpace === 'track') {
    const rad = frame.heading || 0;
    const p = trackMetersToPixel(frame.x, frame.y);
    const ahead = trackMetersToPixel(
      frame.x + Math.cos(rad) * 5,
      frame.y + Math.sin(rad) * 5
    );
    return Math.atan2(ahead.y - p.y, ahead.x - p.x);
  }
  return frame.heading || 0;
}

// Free-running preview clock so session ghosts are visible before a lap starts.
// Timeline scrubbing sets the playhead; starting a lap keeps that offset so
// you can skip the pre-gate wait in an imported session.
let ghostPreviewStart = 0;
let ghostClockOrigin = 0;
let ghostSeekSec = 0;
let ghostRaceOffsetSec = 0;
let ghostPlaying = true;
let ghostScrubbing = false;
let ghostScrubPointerId = null;
let ghostUserSeeked = false;
// Replay rides the loaded lap with the chase camera. The rider's own board
// stays put until Replay is turned off.
let ghostReplay = false;
let ghostReplaySample = null;
let replayZoomIndex = null;

// Several laps at once (replayCast.js), or null. currentGhost is the one with
// the camera, so everything that follows a replayed lap follows that one.
let cast = null;

function refreshGhostReplaySample() {
  ghostReplaySample = null;
  if (!ghostReplay || lapActive || !showGhost || !currentGhost?.frames?.length) return null;
  const playT = ghostPlaybackTimeSec();
  if (cast) {
    watchMate(castWatched(cast, playT));
    for (const mate of cast.mates) mate.world = mateWorld(mate, playT);
    ghostReplaySample = cast.on.world;
    return ghostReplaySample;
  }
  const world = ghostWorldAt(playT, currentGhost);
  if (!world) return null;
  world.time = Math.max(0, playT);
  ghostReplaySample = world;
  return world;
}

/** A lap's board at `t`. In the countdown, before 0, it runs in to the line. */
function ghostWorldAt(t, ghost) {
  // Just past 0 the lap has its own direction, whatever its first point says.
  const w = ghostFrameWorld(getGhostPosition(t < 0 ? 0.001 : t, ghost));
  if (!w || t >= 0) return w;
  const short = runInM(t, w.speedKmh) * pixelsPerMeter();
  // It comes in straight, and leans as the lap begins.
  const lean = 1 - smooth01(0, 0.8, -t);
  w.leanDeg *= lean;
  w.roll *= lean;
  w.x -= Math.cos(w.heading) * short;
  w.y -= Math.sin(w.heading) * short;
  return w;
}

// One board of the cast at `t`. Past the line it glides on by itself.
function mateWorld(mate, t) {
  const w = ghostWorldAt(Math.min(t, mate.endS), mate.ghost);
  if (!w) return null;
  w.time = Math.max(0, Math.min(t, mate.endS));
  w.alpha = 1;
  if (t <= mate.endS) {
    w.pitchRad = ghostPitchRad(t, mate.ghost);
    return w;
  }
  const g = pastFinish(t - mate.endS, w.speedKmh);
  const ahead = g.aheadM * pixelsPerMeter();
  w.x += Math.cos(w.heading) * ahead;
  w.y += Math.sin(w.heading) * ahead;
  w.speedKmh = g.kmh;
  w.leanDeg *= g.lean;
  w.roll *= g.lean;
  w.liftM *= smooth01(BOARD_LIFT_KMH - 6, BOARD_LIFT_KMH, g.kmh);
  w.pitchDeg = 0;
  w.pitchRad = 0;
  w.alpha = g.alpha;
  return w;
}

// About this many boards' worth of bubbles for all the others together.
const CAST_BUBBLES = 2.5;
const castBubbles = c => Math.max(0.15, Math.min(0.6, CAST_BUBBLES / Math.max(1, c.mates.length - 1)));

/** Hand the camera to another board. It flies over by itself. */
function watchMate(mate) {
  if (!cast || !mate || mate === cast.on) return;
  cast.on = mate;
  currentGhost = mate.ghost;
  renderReplayList();
}

// Take the camera to one of them. One that has left the water brings it back to
// the line, or the camera would go straight on to the next.
function pickMate(mate) {
  if (!cast) return;
  if (castWatched({ ...cast, on: mate }, ghostPlaybackTimeSec()) !== mate) {
    seekGhostTo(Math.max(0, mate.endS - 5), { play: ghostPlaying });
  }
  watchMate(mate);
}

// The replay leaves the race ghost where it was. It comes back at the end.
let replayHeldGhost = null;
let replaySwapped = false;

function restoreReplayGhost() {
  if (!replaySwapped) return;
  replaySwapped = false;
  currentGhost = replayHeldGhost;
  replayHeldGhost = null;
  ghostPreviewStart = 0;
  ghostClockOrigin = 0;
  ghostSeekSec = 0;
  ghostUserSeeked = false;
  clearGhostTrails();
}

/**
 * Replay these laps, one or several at once, solid and in what they were ridden
 * on. With `count` they start 3 seconds short of the line, with a countdown.
 */
function startReplay(ghosts, { count = false, view = 'chase', on = null, eye = null } = {}) {
  if (lapActive || atlas.open || camFlight) return false;
  if (ghostReplay) setGhostReplay(false);
  const list = ghosts.filter(g => g?.frames?.length > 1);
  if (!list.length) return false;
  const next = list.length > 1 ? makeCast(list, g => g.replayName || ghostNameText(g) || 'Rider', formatLapShort) : null;
  for (const mate of next?.mates || []) {
    Object.assign(mate, {
      trail: createTrail(), cloud: null, splash: createSplash(), prop: createPropeller(), world: null,
      // The one with the camera has all of its bubbles, the others share.
      bubbles: createBubbles(BUBBLE_SHARE * castBubbles(next))
    });
  }
  const focus = next?.mates.find(m => on && m.ghost.lapId === on);
  if (focus) next.on = focus;
  setReplayMenuOpen(false);
  // The tour along the racing line would keep the camera.
  if (rideIntroActive) endRideTour();
  const target = next ? next.on.ghost : list[0];
  if (next || target !== currentGhost) {
    replayHeldGhost = currentGhost;
    replaySwapped = true;
    currentGhost = target;
  }
  ghostPreviewStart = 0;
  ghostClockOrigin = count ? -COUNT_S : 0;
  ghostSeekSec = ghostClockOrigin;
  ghostUserSeeked = false;
  ghostPlaying = true;
  clearGhostTrails();
  cast = next;
  showGhost = true;
  if (!isChaseZoom()) {
    replayZoomIndex = zoomStopIndex;
    zoomStopIndex = 0;
  }
  ghostReplay = true;
  replayTalk = createReplayTalk();
  setReplayView(view, eye);
  clearSpray();
  clearGhostSpray();
  setGhostPreviewPlaying(true);
  renderReplayList();
  syncGhostTimelineUi();
  updateGhostStats();
  return true;
}

function setGhostReplay(on) {
  if (on || !ghostReplay) return;
  dropReplay();
  clearSpray();
  clearGhostSpray();
  if (replayZoomIndex != null && isChaseZoom()) zoomStopIndex = replayZoomIndex;
  replayZoomIndex = null;
  restoreReplayGhost();
  if (!lapActive) setGhostPreviewPlaying(false);
  syncGhostTimelineUi();
  updateGhostStats();
}

/** The view a link asks for (LINK_VIEWS). Leaving the replay brings the rider's own camera back. */
function setReplayView(view, eye) {
  const stop = ZOOM_STOPS.findIndex(z => z.id === view);
  shot.view = view === 'padlock' && !cast ? 'chase' : stop < 0 ? view : 'chase';
  if (stop > 0) shot.linkStop = zoomStopIndex = stop;
  if (!eye) return;
  if (shot.mine === undefined) shot.mine = padChase;
  // Below the water it is written as a height under 0.
  const lowM = CHASE_LIMITS.heightM[0];
  padChase = {
    behindM: Math.max(CHASE_LIMITS.behindM[0], Math.min(CHASE_LIMITS.behindM[1], eye.behindM)),
    heightM: Math.max(lowM, Math.min(CHASE_LIMITS.heightM[1], eye.heightM)),
    orbit: angleDelta(0, eye.orbit),
    sinkM: Math.max(0, Math.min(8, lowM - eye.heightM))
  };
}

function dropReplay() {
  if (ghostReplay) {
    AudioManager.endReplayMusic();
    forgetLinkedReplay();
    // The rider didn't choose the overview a link opened in.
    if (shot.linkStop && zoomStopIndex === shot.linkStop) zoomStopIndex = 0;
    shot.linkStop = 0;
  }
  ghostReplay = false;
  ghostReplaySample = null;
  shot.view = 'chase';
  if (shot.mine !== undefined) padChase = shot.mine;
  shot.mine = undefined;
  cast = null;
  document.getElementById('replayCount').textContent = '';
  bubbles.clear();
  renderReplayList();
}

// --- A replay's music and commentary (replayTalk.js) ---
let replayTalk = createReplayTalk();
// The picture for sharing being taken: its size, the moment, and where the clock was.
let photo = null;
let photoCut = false;
// The replay the address asks for, until it is left.
let linkedReplay = readReplayLink(location.search);
const lapTalk = new WeakMap();

/** What the commentator says about this lap, worked out once. */
function talkOf(ghost) {
  const known = lapTalk.get(ghost.frames);
  if (known && known.buoys === buoys) return known;
  const { spots } = stopsOf(ghost);
  const turns = buoys.filter(b => b.turnIndex != null);
  const ppm = pixelsPerMeter();
  const endS = ghost.frames[ghost.frames.length - 1].time;
  const path = [];
  for (let t = 0; t <= endS; t += 0.05) {
    const w = ghostWorldAt(t, ghost);
    if (w) path.push({ t, x: w.x / ppm, y: w.y / ppm, kmh: w.speedKmh, power: w.power });
  }
  const out = {
    buoys,
    startKmh: path.length ? path[0].kmh : 0,
    lines: lapLines(path, spots.map((s, i) => ({ x: s.x, y: s.y, zoneM: apexZoneM(turns[i]), optimalKmh: apexSpeedKmh(turns[i]) })))
  };
  lapTalk.set(ghost.frames, out);
  return out;
}

// The rider in focus is the one talked about, and whose start picks the music.
function stepReplayTalk() {
  if (!ghostReplay || lapActive || rideSimPaused || photo || shareReplay.open) return;
  const playing = isGhostPreviewPlaying();
  const talk = talkOf(watchedLap());
  const due = replayTalk.step({ t: ghostPlaybackTimeSec(), playing, endS: ghostDurationSec(), lines: talk.lines });
  if (due.music === 'start') AudioManager.startMusic(talk.startKmh);
  if (due.music === 'end') AudioManager.fadeOutMusic();
  if (due.say) playCommentary(due.say, { interrupt: due.say.startsWith('start_') });
  // Pausing the replay holds the music where it is.
  if (playing) AudioManager.resumeMusic();
  else AudioManager.pauseMusic();
}

// --- What R offers ---
const sameLap = (a, b) => !!a && !!b && (a === b || Math.abs(a.time - b.time) < 0.002);

// Your own lap on this course, or until that is known, the one saved on this device.
const ownReplayLap = kind => ownLapGhost(kind) || highScoreManager.savedGhost(kind);

function replayChoices() {
  const last = ownReplayLap('latest');
  const best = ownReplayLap('best');
  const pair = last && best && !sameLap(last, best);
  const list = [
    { label: 'My last lap', time: last ? formatLapShort(last.time) : '', off: last ? '' : 'none yet', run: () => startReplay([last]) },
    {
      label: 'My best and last lap together',
      time: pair ? `${formatLapShort(best.time)} and ${formatLapShort(last.time)}` : '',
      off: pair ? '' : last ? 'your last lap is your best' : 'none yet',
      run: () => startReplay([{ ...best, replayName: 'Best lap' }, { ...last, replayName: 'Last lap' }], { count: true })
    },
    { label: 'Laps from the leaderboard\u2026', run: () => { setReplayMenuOpen(false); highScoreManager.showScoreList(null, { pick: true }); } }
  ];
  const rival = replaySwapped ? replayHeldGhost : currentGhost;
  if (showGhost && rival?.frames?.length && !isOwnLapGhost(rival)) {
    list.push({ label: ghostWhoLabel(rival), time: formatLapShort(ghostLapTime(rival)), run: () => startReplay([rival]) });
  }
  return list;
}

let replayMenu = null;
function setReplayMenuOpen(on) {
  const host = document.getElementById('replayMenu');
  replayMenu = on ? replayChoices() : null;
  host.classList.toggle('open', !!on);
  document.getElementById('ghostReplayBtn').setAttribute('aria-expanded', on ? 'true' : 'false');
  host.textContent = '';
  if (!on) return;
  setGhostCustomizeOpen(false);
  wakeHud();
  replayMenu.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ghostChoice';
    b.dataset.replay = String(i);
    b.disabled = !!c.off;
    b.setAttribute('role', 'menuitem');
    const note = document.createElement('span');
    note.className = 'ghostTime';
    note.textContent = c.off || c.time ? ` \u00b7 ${c.off || c.time}` : '';
    b.append(ON_PHONE ? c.label : `${i + 1}  ${c.label}`, note);
    host.append(b);
  });
}

// The arrow keys and the D-pad move through the menu.
function stepReplayMenu(dir) {
  const list = [...document.querySelectorAll('#replayMenu .ghostChoice:not(:disabled)')];
  if (!list.length) return;
  const at = list.findIndex(b => b.classList.contains('at'));
  list[at]?.classList.remove('at');
  list[at < 0 ? (dir > 0 ? 0 : list.length - 1) : (at + dir + list.length) % list.length].classList.add('at');
}

function pickReplayAt() {
  const b = document.querySelector('#replayMenu .ghostChoice.at');
  if (b) pickReplay(Number(b.dataset.replay));
}

function pickReplay(i) {
  const c = replayMenu?.[i];
  if (c && !c.off) c.run();
}

/** R: back to riding, or the menu of what to replay. */
function toggleGhostReplay() {
  if (ghostReplay) return setGhostReplay(false);
  if (lapActive || atlas.open || camFlight || !hasLaps()) return;
  setReplayMenuOpen(!replayMenu);
}

// A surf spot has no laps.
const hasLaps = () => !!currentTrack && !trackSurfSpot(currentTrack);

// The keys of a replay and its menu. True when it was one of them.
function replayKey(e) {
  if (e.metaKey || e.ctrlKey || e.altKey || atlas.open) return false;
  if (replayMenu) {
    const n = Number(e.key);
    if (e.key === 'Escape') setReplayMenuOpen(false);
    else if (n >= 1 && n <= replayMenu.length) pickReplay(n - 1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') stepReplayMenu(e.key === 'ArrowUp' ? -1 : 1);
    else if (e.key === 'Enter' || e.key === ' ') pickReplayAt();
    else return false;
  } else if (ghostReplay && e.key === ' ') {
    if (!e.repeat) toggleGhostPreview();
  } else if (ghostReplay && (e.key === 'h' || e.key === 'H')) {
    if (!e.repeat) shareReplay.set(true);
  } else if (ghostReplay && e.key === 'Tab') {
    if (!e.repeat) cycleShot(e.shiftKey ? -1 : 1);
  } else if (cast && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    pickMate(mateAfter(cast, e.key === 'ArrowUp' ? -1 : 1));
  } else return false;
  e.preventDefault();
  return true;
}

// Who is in it, fastest first. A tap takes the camera there.
function renderReplayList() {
  const host = document.getElementById('replayList');
  document.body.classList.toggle('replay-cast', !!cast);
  host.hidden = !cast;
  if (!cast) { host.textContent = ''; return; }
  if (host.childElementCount !== cast.mates.length) {
    host.textContent = '';
    cast.mates.forEach((mate, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'ghostChoice';
      b.dataset.mate = String(i);
      const t = document.createElement('span');
      t.className = 'ghostTime';
      t.textContent = ` \u00b7 ${[formatLapShort(mate.ghost.time), mate.ghost.real ? 'on water' : ''].filter(Boolean).join(' \u00b7 ')}`;
      b.append(`${i + 1}  ${mate.name}`, t);
      host.append(b);
    });
  }
  [...host.children].forEach((b, i) => {
    const on = cast.mates[i] === cast.on;
    b.classList.toggle('watched', on);
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) b.scrollIntoView({ block: 'nearest' });
  });
}

// --- The camera in a replay (replayShots.js) ---
// `lock` is the padlock camera's own motion, `eye` where the buoy camera is,
// `was` the view of the last frame and `cut` a jump the water has to follow.
// `mine` is the rider's own camera from before a padlock was taken over by hand.
const shot = { view: 'chase', was: 'chase', cut: false, lock: null, eye: null, mine: undefined, swing: null, linkStop: 0 };
const buoyCamera = createBuoyCamera();
const SWING_S = 1.8;            // no cut this soon after going over to another rider
const PADLOCK_LAG_S = 0.7;
const lapStops = new WeakMap();

/** The view a replay is in. Race zoom and the overviews are above all of them. */
function shotNow() {
  return ghostReplay && !lapActive && isChaseZoom() ? shot.view : 'chase';
}

const watchedLap = () => (cast ? cast.on.ghost : currentGhost);

// Where the buoys are on the lane the lap is drawn on, in metres.
function stopSpots() {
  const ppm = pixelsPerMeter();
  return buoys.map(b => {
    const at = buoyMarkSpots(b);
    const p = at[at.length - 1];
    return { x: p.x / ppm, y: p.y / ppm, px: p, name: buoyLabel(b), turn: b.turnIndex != null };
  });
}

/** The buoys this lap comes to, worked out once: { stops, spots }. */
function stopsOf(ghost) {
  const known = lapStops.get(ghost.frames);
  if (known && known.buoys === buoys) return known;
  const ppm = pixelsPerMeter();
  const spots = stopSpots().filter(s => s.turn);
  const index = new Map(buoys.map((b, i) => [b, i]).filter(([b]) => b.turnIndex != null).map(([, i], n) => [i, n]));
  const endS = ghost.frames[ghost.frames.length - 1].time;
  const path = [];
  for (let t = 0; t <= endS; t += 0.1) {
    const w = ghostWorldAt(t, ghost);
    if (w) path.push({ t, x: w.x / ppm, y: w.y / ppm });
  }
  const order = (currentTrack.visits || []).map(v => index.get(v.buoy)).filter(k => k != null);
  const out = { buoys, spots, stops: buoyStops(path, spots, order) };
  lapStops.set(ghost.frames, out);
  return out;
}

const shotViews = () => shotList(cast ? cast.mates.length : 1, { buoys: stopsOf(watchedLap()).stops.length > 0 });

/** Tab, the camera button and the D-pad: chase and padlock for each rider, then the buoys. */
function cycleShot(dir) {
  if (!ghostReplay || camFlight) return;
  if (!isChaseZoom()) {
    zoomStopIndex = 0;
    padViewZoom = 1;
  }
  const next = shotAfter(shotViews(), shot.view, cast ? cast.mates.indexOf(cast.on) : 0, dir);
  shot.view = next.view;
  if (cast) pickMate(cast.mates[next.rider]);
  syncReplayUi();
}

/** Moving the camera by hand in the padlock makes it the free camera, from where it is. */
function takeShotByHand() {
  if (shotNow() !== 'padlock' || !shot.lock) return;
  const { az, behind, height } = shot.lock;
  shot.view = 'chase';
  if (shot.mine === undefined) shot.mine = padChase;
  padChase = {
    behindM: behind.v, heightM: height.v,
    orbit: angleDelta(ghostReplaySample ? ghostReplaySample.heading : az.v, az.v)
  };
}

// Put the eye `heightM` over the water at (x, y), looking along `yaw` and `down`
// below the horizon.
function placeEye(x, y, heightM, yaw, down) {
  const pitch = Math.min(GAZE_MOST_PITCH, Math.PI / 2 - down);
  const high = Math.max(0.3, heightM) * pixelsPerMeter();
  const ahead = high * Math.tan(pitch);
  const s = followCam.scale;
  viewPitch = pitch;
  viewDistance = high / Math.cos(pitch);
  viewBearing = yaw;
  followCam.tx = canvas.width / 2 - (x + Math.cos(yaw) * ahead) * s;
  followCam.ty = canvas.height / 2 - (y + Math.sin(yaw) * ahead) * s;
}

function stepPadlock(dt, scale) {
  const ppm = pixelsPerMeter();
  const on = cast.on;
  const w = on.world;
  const rival = cast.mates[rivalOf(cast.mates.indexOf(on))]?.world;
  followCam.scale = scale;
  if (shot.lock?.on !== on) {
    // From wherever the eye is now, round to this rider.
    const cam = viewCamera();
    const dx = w.x - cam.eyeX;
    const dy = w.y - cam.eyeY;
    const az = Math.atan2(dy, dx);
    const at = v => ({ v, rate: 0 });
    shot.lock = {
      on, az: at(az), behind: at(Math.hypot(dx, dy) / ppm), height: at((cam.eyeZ - sea.liftPx) / ppm),
      down: at(Math.PI / 2 - viewPitch), aside: at(angleDelta(az, viewBearing))
    };
  }
  const L = shot.lock;
  const halfV = Math.atan(canvas.height / 2 / lensPx());
  const want = padlockPose(ghostPlaybackTimeSec() / on.endS, w.heading,
    rival ? (rival.x - w.x) / ppm : 0, rival ? (rival.y - w.y) / ppm : 0, rival ? rival.alpha : 0, halfV);
  glide(L.az, want.az, PADLOCK_LAG_S, dt, true);
  glide(L.behind, want.behindM, PADLOCK_LAG_S, dt);
  glide(L.height, want.heightM, PADLOCK_LAG_S, dt);
  glide(L.down, want.down, PADLOCK_LAG_S, dt);
  glide(L.aside, 0, PADLOCK_LAG_S, dt, true);
  stepHeadTilt(dt, 0);
  const back = L.behind.v * ppm;
  placeEye(w.x - Math.cos(L.az.v) * back, w.y - Math.sin(L.az.v) * back, L.height.v, L.az.v + L.aside.v, L.down.v);
}

/**
 * The buoy to be on now, of this lap's { stops, spots }. On the way over to another
 * rider it is already the one they need at the end of it, or a cut would follow at once.
 */
function buoyStopNow({ stops }) {
  const t = ghostPlaybackTimeSec();
  const s = shot.swing;
  return stopAt(stops, s && t >= s.t && t < s.t + SWING_S ? s.t + SWING_S : t);
}

/**
 * The camera on the buoy the rider comes to next. False when the lap passes none.
 * It cuts to the next buoy, and swings over to another rider.
 */
function stepBuoyShot(dt) {
  const ghost = watchedLap();
  const known = stopsOf(ghost);
  const t = ghostPlaybackTimeSec();
  if (!shot.eye) shot.swing = { rider: ghost, t: Infinity };
  else if (shot.swing.rider !== ghost) shot.swing = { rider: ghost, t };
  const stop = buoyStopNow(known);
  if (!stop) return false;
  const spot = known.spots[stop.spot];
  const ppm = pixelsPerMeter();
  if (!shot.eye) buoyCamera.reset();
  const at = s => {
    const w = cast ? mateWorld(cast.on, s) : ghostWorldAt(s, ghost);
    return { x: w.x / ppm, y: w.y / ppm };
  };
  // By its place: each lap has its own list of the buoys.
  const p = buoyCamera.step({ rider: ghost, spot: `${spot.x},${spot.y}`, eye: spot, at, t, dt });
  if (p.cut) {
    resetHeadTilt();
    shot.cut = true;
  }
  shot.eye = { x: p.x * ppm, y: p.y * ppm };
  shot.lock = null;
  lensOpen = p.zoom < 1 ? (1 - p.zoom) / (1 - LENS.wide) : 1 - p.zoom;
  followCam.scale = 1;
  placeEye(shot.eye.x, shot.eye.y, p.heightM, p.yaw, p.down);
  return true;
}

/** True for the buoy the eye sits on, which would fill the picture. */
function eyeOnBuoy(p) {
  return !!shot.eye && Math.hypot(p.x - shot.eye.x, p.y - shot.eye.y) < pixelsPerMeter();
}

/** What the camera button says. */
function shotText() {
  const name = cast ? cast.on.name : '';
  const view = shotNow();
  if (view === 'padlock') return `Padlock \u00b7 ${name} \u2192 ${cast.mates[rivalOf(cast.mates.indexOf(cast.on))].name}`;
  if (view === 'buoy') {
    const known = stopsOf(watchedLap());
    const stop = buoyStopNow(known);
    return [`Buoy ${known.spots[stop.spot].name}`, name].filter(Boolean).join(' \u00b7 ');
  }
  return [isChaseZoom() ? 'Chase' : zoomStopTitle(zoomStopIndex), name].filter(Boolean).join(' \u00b7 ');
}

function ghostNowMs() {
  return (rideSimPaused && rideSimPauseAt) ? rideSimPauseAt : rideNowMs();
}

function ghostDurationSec() {
  if (cast) return cast.endS;
  const frames = currentGhost?.frames;
  if (!frames?.length) return 0;
  const last = frames[frames.length - 1];
  return Math.max(0, Number(currentGhost.time ?? last.time) || 0);
}

function resetGhostTimeline() {
  ghostPreviewStart = 0;
  ghostClockOrigin = 0;
  ghostSeekSec = 0;
  ghostRaceOffsetSec = 0;
  ghostPlaying = true;
  ghostScrubbing = false;
  ghostScrubPointerId = null;
  ghostUserSeeked = false;
  dropReplay();
  replayZoomIndex = null;
  restoreReplayGhost();
}

function ghostPlaybackTimeSec() {
  if (ghostScrubbing) return ghostSeekSec;
  if (lapActive && lapStartTime) {
    return ghostRaceOffsetSec + (ghostNowMs() - lapStartTime) / 1000;
  }
  if (!ghostPreviewStart) return ghostClockOrigin;
  if (!ghostPlaying) return ghostClockOrigin;
  const dur = ghostDurationSec();
  const t = ghostClockOrigin + (ghostNowMs() - ghostPreviewStart) / 1000;
  if (dur > 0 && t >= dur) {
    ghostClockOrigin = dur;
    ghostPlaying = false;
    ghostPreviewStart = ghostNowMs();
    return dur;
  }
  return t;
}

function seekGhostTo(sec, { play } = {}) {
  const dur = ghostDurationSec();
  const t = Math.max(0, Math.min(dur, Number(sec) || 0));
  ghostSeekSec = t;
  ghostClockOrigin = t;
  ghostUserSeeked = true;
  clearGhostTrails();
  clearSpray();
  const now = ghostNowMs();
  if (lapActive && lapStartTime) {
    ghostRaceOffsetSec = t - (now - lapStartTime) / 1000;
  } else {
    ghostPreviewStart = now;
    if (play != null) ghostPlaying = !!play;
  }
}

function ghostStartsBeforeGate(ghost) {
  return /^session/.test(ghost?.source || '');
}

function startGhostPreview() {
  ghostRaceOffsetSec = 0;
  ghostClockOrigin = 0;
  ghostSeekSec = 0;
  ghostUserSeeked = false;
  ghostScrubbing = false;
  ghostScrubPointerId = null;
  ghostPlaying = true;
  ghostPreviewStart = rideNowMs();
  clearGhostTrails();
  syncGhostTimelineUi();
}

function drawGhostFrame() {
    if (cast) return drawCast();
    if (!showGhost || !currentGhost) {
        return;
    }
    // Need an active lap, a free preview, or a paused/scrubbed playhead.
    if (!lapActive && !ghostPreviewStart && !ghostUserSeeked) {
        return;
    }

    if (!currentGhost.frames || !Array.isArray(currentGhost.frames) || currentGhost.frames.length === 0) {
        return;
    }

    const playT = ghostPlaybackTimeSec();
    syncGhostTimelineUi();

    const world = ghostWorldAt(playT, currentGhost);
    if (!world) {
        return;
    }

    const ghostX = world.x;
    const ghostY = world.y;
    const ghostHeading = world.heading;
    const ghostLift = world.liftM;
    const ghostRoll = world.roll;
    drawGhost(ghostX, ghostY, ghostHeading, ghostLift, ghostRoll, world.rideM, ghostPitchRad(playT, currentGhost));
    drawGhostRiderLabel(world);

    // The wake leaves where the ghost's mast meets the water, so a leaned
    // replay trails off to the inside of its turn like the rider did.
    // A pause keeps the line that is already there instead of wiping it.
    const tracing = lapActive || isGhostPreviewPlaying();
    // Drawn a second time, for the wet side of the lens, it is the same moment.
    if (!tracing || (lensSplit() && lensSide === 'wet')) return;
    const ghostStance = foilStance(ghostLift, ghostRoll, world.rideM, ghostTip());
    const ghostCut = offsetRight(ghostX, ghostY, ghostHeading, ghostStance.waterSideM);
    const ppm = pixelsPerMeter();
    if (ghostOdoLast) ghostOdoM += Math.hypot(ghostX - ghostOdoLast.x, ghostY - ghostOdoLast.y) / ppm;
    ghostOdoLast = { x: ghostX, y: ghostY };
    ghostWakeTrail.push(ghostCut);
    if (ghostStance.tipBreachM > 0) {
      if (!ghostTipOn) ghostTipRun++;
      ghostTipOn = true;
      const tip = tipCut(ghostStance, ghostX, ghostY, ghostHeading, ghostStance.tip, recordedPitch(world))
        || offsetRight(ghostX, ghostY, ghostHeading, ghostStance.tipSideM, ghostStance.tip.aheadM);
      ghostTipWake.push({
        x: tip.x, y: tip.y, run: ghostTipRun, atM: ghostOdoM,
        px: MAST_WAKE_PX * tipWakeScale(Math.abs(world.leanDeg))
      });
    } else {
      ghostTipOn = false;
    }
    if (world.liftM >= BOARD_LIFT_M * 0.98 && railSprayGain(Math.abs(world.leanDeg)) > 0) {
      if (!ghostRailOn) ghostRailRun++;
      ghostRailOn = true;
      const rail = offsetRight(ghostX, ghostY, ghostHeading, ghostStance.railSideM, ghostStance.railAheadM);
      ghostRailWake.push({
        x: rail.x, y: rail.y, run: ghostRailRun, atM: ghostOdoM,
        px: MAST_WAKE_PX * RAIL_WAKE_SCALE
      });
    } else {
      ghostRailOn = false;
    }
    const targetWakeLength = 200;
    while (ghostWakeTrail.length > 1 && totalTrailDistance(ghostWakeTrail) > targetWakeLength) {
        ghostWakeTrail.shift();
    }
    while (ghostTipWake.length && ghostOdoM - ghostTipWake[0].atM > TIP_WAKE_FADE_M) ghostTipWake.shift();
    while (ghostRailWake.length && ghostOdoM - ghostRailWake[0].atM > TIP_WAKE_FADE_M) ghostRailWake.shift();
}

// Screen pose of one ghost frame. Replay's camera and the drawn board share it.
function ghostFrameWorld(frame) {
  if (!frame || !currentTrack) return null;
  let x;
  let y;
  if (currentTrack.parallelTrack) {
    const parallel = trackMetersToPixel(frame.x, frame.y + (currentTrack.trackSeparation || 0));
    x = parallel.x;
    y = parallel.y;
  } else {
    const p = trackMetersToPixel(frame.x, frame.y);
    x = p.x;
    y = p.y;
  }
  const speedKmh = Number(frame.speedKmh);
  const recordedLift = Number(frame.liftM);
  const liftM = Number.isFinite(recordedLift) ? recordedLift : (speedKmh > BOARD_LIFT_KMH ? BOARD_LIFT_M : 0);
  const leanDeg = Number(frame.leanDeg);
  const power = Number(frame.power);
  const rideM = Number(frame.rideM);
  return {
    x,
    y,
    heading: ghostFrameHeadingToScreen(frame),
    speedKmh: Number.isFinite(speedKmh) ? speedKmh : 0,
    liftM,
    rideM: Number.isFinite(rideM) && frame.rideM != null ? rideM : assumedRideM(leanDeg || 0),
    leanDeg: Number.isFinite(leanDeg) ? leanDeg : 0,
    roll: Number.isFinite(leanDeg) ? leanDeg * Math.PI / 180 : 0,
    pitchDeg: frame.pitchDeg != null && Number.isFinite(Number(frame.pitchDeg)) ? Number(frame.pitchDeg) : undefined,
    power: Number.isFinite(power) ? power : undefined
  };
}

// Separate function to draw the ghost racer at a given position.
// Replay uses the solid board. A chase ghost stays the hollow one.
function drawGhost(x, y, heading, liftM = 0, rollRad = 0, rideM = RIDE_NOMINAL_M, pitchRad = 0) {
  // Replay is the solid lap, so its spray stays the rider's white sheet.
  // A pink ghost throws the same sheet in its own tint.
  drawCraft(x, y, heading, liftM, rollRad, !ghostReplay, true, rideM, pitchRad, ghostSetup(), ghostSkin(currentGhost));
}

function ghostNameText(ghost) {
  if (!ghost) return '';
  const raw = ghost.riderName || ghost.lineName || ghost.riderLabel || '';
  const text = String(raw).replace(/\.[^.]+$/, '').trim();
  if (!text) return '';
  return text.length > 24 ? `${text.slice(0, 23)}…` : text;
}

const TAG_H = 22;
const PHOTO_TAG = 1.7;
const TAG_FONT = '600 13px sans-serif';
// The leaderboard's badges stand before the name (lapMarks.js).
const TAG_MARK = 14;
const TAG_MARK_STEP = TAG_MARK + 4;
const tagMarksW = marks => marks.length ? marks.length * TAG_MARK_STEP + 1 : 0;

function drawNameTag({ name, x, y, w, marks }, color) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (photo) {
    // Read at a fraction of its size, so they stand larger over the same spot.
    ctx.translate(x + w / 2, y + TAG_H);
    ctx.scale(PHOTO_TAG, PHOTO_TAG);
    ctx.translate(-x - w / 2, -y - TAG_H);
  }
  ctx.font = TAG_FONT;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(10, 16, 22, 0.88)';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, TAG_H, 6);
  else ctx.rect(x, y, w, TAG_H);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 3, TAG_H);
  marks.forEach((mark, i) => drawMark(ctx, mark, x + 10 + i * TAG_MARK_STEP, y + (TAG_H - TAG_MARK) / 2, TAG_MARK));
  ctx.fillStyle = '#fff';
  ctx.fillText(name, x + 10 + tagMarksW(marks), y + TAG_H / 2);
  ctx.restore();
}

// Where a name goes over a board, clear of its deck, or null with the board
// behind the eye.
function nameTagAt(name, world, marks) {
  const deckM = RIDE_NOMINAL_M * (world.liftM || 0) / BOARD_LIFT_M;
  const screen = name ? projectHeight(viewCamera(), world.x, world.y, (deckM + 0.75) * pixelsPerMeter()) : null;
  if (!screen) return null;
  ctx.save();
  ctx.font = TAG_FONT;
  const w = Math.ceil(ctx.measureText(name).width) + 18 + tagMarksW(marks);
  ctx.restore();
  return { name, marks, x: Math.round(screen.x - w / 2), y: Math.round(screen.y - TAG_H - 8), w };
}

function drawGhostRiderLabel(world) {
  if (!boardState.showLabel || !currentGhost) return;
  const tag = nameTagAt(ghostNameText(currentGhost), world, marksOf(currentGhost));
  if (tag) drawNameTag(tag, ghostReplay ? '#7fd4ff' : '#ff88ff');
}

function startLap(){
  setReplayMenuOpen(false);
  if (ghostReplay) {
    dropReplay();
    if (replayZoomIndex != null && isChaseZoom()) zoomStopIndex = replayZoomIndex;
    replayZoomIndex = null;
    restoreReplayGhost();
  }
  const playhead = (ghostPreviewStart || ghostUserSeeked)
    ? ghostPlaybackTimeSec()
    : 0;
  lapStartTime = rideNowMs();
  currentLapTime = 0;
  lapActive = true;
  ghostRaceOffsetSec = 0;
  ghostPlaying = true;
  
  // Clear ghost wake trail
  clearGhostTrails();
  ghostDeltaSearchIdx = 0;
  
  // Initialize ghost if available
  if (showGhost || ghostDataMap.has(currentTrackKey)) {
    // Get the stored ghost for this track
    const trackGhost = ghostDataMap.get(currentTrackKey);
    
    // Use current ghost if we're keeping it, otherwise use the stored track ghost
    if (trackGhost) {
      if (!keepCurrentGhost || !currentGhost) {
        currentGhost = trackGhost;
        showGhost = true;
      }
      
      // Update ghost stats display
      updateGhostStats();
    }
  }
  // Only a GPS session can begin before the gate; laps and racing lines
  // always start their ghost from the gate.
  if (ghostStartsBeforeGate(currentGhost)) ghostRaceOffsetSec = playhead;
  
  // Reset collision tracking
  collidedThisLap = false;
  penaltySeconds = 0;
  lapNote = '';
  
  // Reset telemetry
  distanceTraveled = 0;
  topSpeedKmh = 0;
  minSpeedKmh = Infinity;
  sumSpeeds = 0;
  frameCount = 0;
  lastPosTelemetry = { x: pos.x, y: pos.y };
  
  // Reset ghost recording
  recordedGhost = [];

  initTurnStates();
  resetCommentaryQueue();
  
  // Choose once at the gate. Commentary keeps its own speed thresholds.
  const speedKmh = speed * speedConversion;
  AudioManager.startMusic(speedKmh);
  playCommentary(startLine(speedKmh), { interrupt: true });
}

// Calculate average speed properly
function calculateAvgSpeed(distance, time) {
  if (!time || time <= 0) return 0;
  // Calculate the average speed directly from distance and time
  // Distance is in meters, time is in seconds
  // (distance / time) gives m/s, multiply by 3.6 to convert to km/h
  return (distance / time) * 3.6; // Convert m/s to km/h
}

/** What to tell the rider about a lap that does not count, or ''. */
function missedText({ ok, missed }) {
  if (ok) return '';
  if (!missed.length) return 'Not round every buoy';
  const nos = missed.map(i => firstVisitNumber(currentTrack, i)).sort((a, b) => a - b);
  if (nos.length > 3) return `Missed ${nos.length} buoys`;
  const last = nos.pop();
  return nos.length ? `Missed buoys ${nos.join(', ')} and ${last}` : `Missed buoy ${last}`;
}

function completeLap() {
    // Calculate the final lap time based on the current time
    const rawSec = (rideNowMs() - lapStartTime) / 1000;
    currentLapTime = rawSec;
    
    if (collidedThisLap) {
        currentLapTime += penaltySeconds;
    }
    
    // Play sound effects
    AudioManager.playSound('boomStop')
        .catch(err => console.warn('Failed to play boom stop sound:', err));
    AudioManager.fadeOutMusic();
    
    // Calculate average speed using arithmetic mean of speed readings
    // This will match what the speedometer shows when speed is constant
    const avgSpeedKmh = frameCount > 0 ? sumSpeeds / frameCount : 0;
    
    // Only a lap round every buoy counts (lapCheck.js). A lap recorded as a
    // racing line may be the first one that shows how the course is ridden.
    lapNote = recordLineId ? '' : missedText(checkLap(currentTrack, recordedGhost));

    // Get or create laps array for current track
    if (!lapsMap.has(currentTrackKey)) {
        lapsMap.set(currentTrackKey, []);
    }
    const trackLaps = lapsMap.get(currentTrackKey);
    
    // Store lap data for telemetry with collision status
    const lapNo = (lapCountMap.get(currentTrackKey) || 0) + 1;
    lapCountMap.set(currentTrackKey, lapNo);
    trackLaps.unshift({
        lapNo,
        finalTime: currentLapTime,
        distance: distanceTraveled,
        topSpeed: topSpeedKmh,
        minSpeed: (minSpeedKmh === Infinity ? 0 : minSpeedKmh),
        avgSpeed: avgSpeedKmh,
        collided: collidedThisLap,
        missed: lapNote
    });
    if (trackLaps.length > MAX_LAPS_KEPT) trackLaps.pop();
    renderLapList();
    
    // Update display with penalty if applicable
    updateLapTimeDisplay();
    
    // Add lap to history
    const historyDiv = document.getElementById('lapHistory');
    if (historyDiv) {
      const lapEntry = document.createElement('div');
      lapEntry.innerHTML = `Lap: ${currentLapTime.toFixed(2)}s | Top: ${topSpeedKmh.toFixed(1)} | Avg: ${avgSpeedKmh.toFixed(1)} | Min: ${minSpeedKmh.toFixed(1)} km/h${collidedThisLap ? ` (+${penaltySeconds}s penalty!)` : ''}`;
      historyDiv.insertBefore(lapEntry, historyDiv.firstChild);
    }
    
    // A session ghost waits where this lap picked it up, so the next lap
    // races the same stretch. Everything else rewinds to the gate.
    if (ghostStartsBeforeGate(currentGhost) && (ghostPreviewStart || ghostUserSeeked)) {
      ghostClockOrigin = Math.max(0, ghostRaceOffsetSec);
      ghostSeekSec = ghostClockOrigin;
      ghostPlaying = false;
      ghostPreviewStart = rideNowMs();
    } else {
      resetGhostTimeline();
    }
    clearGhostTrails();

    // Set lap to inactive before any potential game pause
    lapActive = false;
    
    // Force a redraw of the telemetry to update the display
    // This ensures telemetry is updated before any highscore form appears
    drawTelemetry();
    
    // Only store ghost data if it's a valid lap
    if (!collidedThisLap && !lapNote && currentLapTime > 10 && distanceTraveled > 100) {
        if (recordLineId) {
            const built = buildRacingLineFromGhost(recordedGhost, currentLapTime);
            if (built) {
                const line = currentTrack?.racingLines?.find(l => l.id === recordLineId);
                const capture = {
                    lineId: recordLineId,
                    lineName: line?.name || '',
                    points: built.points,
                    ghost: built.ghost
                };
                localStorage.setItem(LINE_CAPTURE_KEY, JSON.stringify(capture));
                showLineCaptureOverlay(currentLapTime, capture);
                recordLineId = null;
                const banner = document.getElementById('recordLineBanner');
                if (banner) banner.remove();
            }
            return;
        }

        // Store distance in the ghost data
        const newGhostData = {
    trackKey: currentTrackKey,
            distance: distanceTraveled,
            time: currentLapTime,
            avgSpeed: avgSpeedKmh, // Store the calculated average speed
            riderName: offeredName() || 'Your lap',
            setup: { ...boardState.setup },
            colour: boardState.colour,
            frames: recordedGhost.map(frame => ({
                ...frame,
                finalLapTime: currentLapTime
            }))
        };
        
        // Store as last valid ghost
        lastValidGhost = newGhostData;
        
        const best = bestLapGhostMap.get(currentTrackKey);
        if (!best || newGhostData.time < best.time) bestLapGhostMap.set(currentTrackKey, newGhostData);

        // Unless a ghost is pinned, the next lap races your latest or your
        // best lap, whichever you chose.
        if (!keepCurrentGhost) {
            currentGhost = ghostFollow === 'best' ? ownLapGhost('best') : lastValidGhost;
            ghostDataMap.set(currentTrackKey, currentGhost);
            resetGhostTimeline();
        }
        
        // Update ghost stats display
        updateGhostStats();

        // Signed in with the app, the lap goes to its Simulator board, whether or not
        // it is saved here (simBoard.js).
        const posting = keptKey() ? sendLap(currentTrack, {
            time: currentLapTime, frames: recordedGhost, board: SIM_BOARD, setup: newGhostData.setup
        }) : null;

        // After recording ghost data, show input form if it's a good time
        setTimeout(() => {
            highScoreManager.showInputForm(currentLapTime, recordedGhost, {
              posting,
              kind: 'sim',
              brand: SIM_BRAND,
              board: SIM_BOARD,
              setup: newGhostData.setup,
              colour: newGhostData.colour
            });
        }, 500);
        
        // Always enable ghost racing for the next lap with a valid ghost
        showGhost = true;
        // Update checkbox if it exists
        const ghostCheckbox = document.getElementById('showGhost');
        if (ghostCheckbox) {
            ghostCheckbox.checked = true;
        }
  } else if (recordLineId && collidedThisLap) {
    const banner = document.getElementById('recordLineBanner');
    if (banner) {
      banner.textContent = 'Buoy hit — try again for a clean lap (no collisions)';
      banner.style.background = 'rgba(255,93,93,0.92)';
      banner.style.color = '#fff';
    }
  }
}

// --- Input Handling ---
const keys = {};

document.addEventListener('keydown', function(e) {
  // Don't process keyboard shortcuts if game is paused or if typing in an input
  const typing = keyIsForField(e.target, e.key);
  if (e.key === 'Shift' && !typing) keys.Shift = true;
  if (gamePaused || typing) {
    return;
  }
  if (atlas.open && onAtlasPublishChord(e)) return;
  // Cmd and Ctrl shortcuts belong to the browser (and the edit chords): Cmd-C
  // must not open the board rack, Cmd-F must not go full screen.
  if (e.ctrlKey || e.metaKey) return;
  if (handleSignInKey(e) || handleSetupKey(e) || handleShareKey(e)) return;

  if (atlasEls.confirm.classList.contains('open')) {
    if (e.key === 'Escape') keepRacingFromAtlasConfirm();
    return;
  }

  if (e.key === 'f' || e.key === 'F') {
    e.preventDefault();
    toggleFullScreen();
    return;
  }

  if ((e.key === 'm' || e.key === 'M') && !e.repeat) {
    e.preventDefault();
    stepSound();
    return;
  }

  if (atlas.open) {
    if (atlasPublishOpen()) {
      if (e.key === 'Escape') {
        e.preventDefault();
        hideAtlasPublish();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (atlas.selectedKey) closeAtlasCards();
      else closeAtlas();
    } else if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      closeAtlas();
    } else if ((e.key === 'c' || e.key === 'C') && !e.repeat) {
      e.preventDefault();
      openBoardSetup();
    } else if ((e.key === 'n' || e.key === 'N') && !e.repeat) {
      e.preventDefault();
      toggleGhostLabel();
    }
    return;
  }

  if (replayKey(e)) return;

  switch(e.key) {
    case 'ArrowUp':
    case 'i':
    case 'I':
      e.preventDefault();
      keys['ArrowUp'] = true;
      break;
    case 'ArrowDown':
    case 'k':
    case 'K':
      e.preventDefault();
      keys['ArrowDown'] = true;
      break;
    case 'ArrowLeft':
    case 'j':
    case 'J':
      e.preventDefault();
      keys['ArrowLeft'] = true;
      break;
    case 'ArrowRight':
    case 'l':
    case 'L':
      e.preventDefault();
      keys['ArrowRight'] = true;
      break;
    // Keep your other cases
  }

  // Toggle 'P' to show/hide the racing line path
  if (e.key === 'p' || e.key === 'P') {
    toggleRacingPath();
  }

  // G opens the menu that picks the ghost for the next lap.
  if ((e.key === 'g' || e.key === 'G') && !e.repeat) {
    const menu = document.getElementById('ghostCustomize');
    setGhostCustomizeOpen(!menu?.classList.contains('open'));
    wakeHud();
  }

  if (e.key === 'Escape') {
    if (courseTour) endRideTour();
    const menu = document.getElementById('ghostCustomize');
    if (menu?.classList.contains('open')) setGhostCustomizeOpen(false);
  }

  if ((e.key === 'r' || e.key === 'R') && !e.repeat) {
    e.preventDefault();
    toggleGhostReplay();
  }

  // Press 'T' for the world atlas
  if (e.key === 't' || e.key === 'T') {
    requestAtlas();
  }

  if (e.key === 'z' || e.key === 'Z') {
    cycleZoomStop(e.shiftKey ? -1 : 1);
  }

  if ((e.key === 'v' || e.key === 'V') && !e.repeat && isChaseZoom()) {
    e.preventDefault();
    syncCameraPanel();
    cameraPanel?.toggle();
  }

  if ((e.key === 's' || e.key === 'S') && !e.repeat) {
    e.preventDefault();
    swellPanel?.toggle();
  }

  if ((e.key === 'c' || e.key === 'C') && !e.repeat) {
    e.preventDefault();
    openBoardSetup();
    return;
  }

  // N shows or hides the ghost's rider name. L stays lean-right.
  if ((e.key === 'n' || e.key === 'N') && !e.repeat) {
    e.preventDefault();
    toggleGhostLabel();
  }
});

document.addEventListener('keyup', function(e) {
  if (e.key === 'Shift') keys.Shift = false;
  switch(e.key) {
    case 'ArrowUp':
    case 'i':
    case 'I':
      keys['ArrowUp'] = false;
      break;
    case 'ArrowDown':
    case 'k':
    case 'K':
      keys['ArrowDown'] = false;
      break;
    case 'ArrowLeft':
    case 'j':
    case 'J':
      keys['ArrowLeft'] = false;
      break;
    case 'ArrowRight':
    case 'l':
    case 'L':
      keys['ArrowRight'] = false;
      break;
    // Keep your other cases
  }

  // Keep your other existing key handlers
  // ...
});

window.addEventListener('blur', () => { keys.Shift = false; });

// --- Intersection & Timing Line Crossing ---
function orientation(p, q, r){
  return (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
}

function linesIntersect(ax1, ay1, ax2, ay2, bx1, by1, bx2, by2){
  const p1 = { x: ax1, y: ay1 }, p2 = { x: ax2, y: ay2 };
  const p3 = { x: bx1, y: by1 }, p4 = { x: bx2, y: by2 };
  const o1 = orientation(p1, p2, p3);
  const o2 = orientation(p1, p2, p4);
  const o3 = orientation(p3, p4, p1);
  const o4 = orientation(p3, p4, p2);
  if ((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) {
    if ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0)) return true;
  }
  return false;
}

// Modify the checkGateCrossing function to be simpler and more reliable
function checkGateCrossing(oldPos, newPos) {
    // First check if we're using gates
    if (currentTrack.useGates) {
        if (!computedGates) return false;
        
        // For directional-gate tracks, check direction before allowing crossing
        if (currentTrack.requiresDirectionalGates) {
            if (lineIntersection(
                oldPos.x, oldPos.y,
                newPos.x, newPos.y,
                computedGates.start.x1, computedGates.start.y1,
                computedGates.start.x2, computedGates.start.y2
            )) {
                const dir = gateDirectionPx();
                const dot = (newPos.x - oldPos.x) * dir.x + (newPos.y - oldPos.y) * dir.y;
                if (dot < 0) {
                    return false; // Ignore crossings against the required direction
                }
                return 'start';
            }
            return false;
        }

        // For other tracks using gates
        if (computedGates.start && lineIntersection(
            oldPos.x, oldPos.y,
            newPos.x, newPos.y,
            computedGates.start.x1, computedGates.start.y1,
            computedGates.start.x2, computedGates.start.y2
        )) {
            // With a shared start/finish gate, the crossing means "finish"
            // while a lap is running and "start" otherwise
            if (currentTrack.gates.sameStartFinish) {
                return lapActive ? 'finish' : 'start';
            }
            return 'start';
        }
        
        if (!currentTrack.gates.sameStartFinish && computedGates.finish) {
            if (lineIntersection(
                oldPos.x, oldPos.y,
                newPos.x, newPos.y,
                computedGates.finish.x1, computedGates.finish.y1,
                computedGates.finish.x2, computedGates.finish.y2
            )) {
                return 'finish';
            }
        }
        return false;
    } else {
        // For tracks using timing line
        if (lineIntersection(
            oldPos.x, oldPos.y,
            newPos.x, newPos.y,
    timingLine.x1, timingLine.y1,
    timingLine.x2, timingLine.y2
  )) {
            // If lap is active, this is a finish. If not, this is a start
            return lapActive ? 'finish' : 'start';
        }
    }
    return false;
}

// --- Collision Detection with Buoys ---
// Turn buoys use the inflatable's real hull against the board and the mast,
// in every camera view. The deck is the board at its real size, sampled
// on its outline and through the middle, at the height a lean gives it.
const BOARD_HIT_ALONG = 7;
const BOARD_HIT_ACROSS = 3;

function boardHitsBuoy(b) {
  const ppm = pixelsPerMeter();
  const reachM = b.turnIndex != null ? 4.5 : MARKER_BUOY_RADIUS_M + 3;
  if (Math.hypot(b.x - pos.x, b.y - pos.y) > reachM * ppm) return false;
  const stance = foilStance(shownBoardLiftM, bankAngleDeg * Math.PI / 180, rideHeightM);
  const len = BOARD_NOSE - BOARD_TAIL;
  const along = BOARD_LENGTH_M / len;
  const across = BOARD_BEAM_M / (BOARD_HALF_BEAM * 2);
  const fx = Math.cos(heading);
  const fy = Math.sin(heading);
  const turn = b.turnIndex != null;
  const facing = turn ? courseFacing(b.x, b.y) : 0;
  const hits = (ahead, side, z) => {
    const dx = ((pos.x - b.x) / ppm) + fx * ahead - fy * side;
    const dy = ((pos.y - b.y) / ppm) + fy * ahead + fx * side;
    if (turn) return chaseBuoyOccupies(dx, dy, z, facing);
    return Math.hypot(dx, dy) <= MARKER_BUOY_RADIUS_M;
  };
  const sample = (lx, ly) => hits(
    ly * along + boardAheadOfMastM(),
    lx * across + stance.deckSideM,
    stance.deckM - Math.sin(stance.rollRad) * lx * across
  );
  for (const [lx, ly] of BOARD_OUTLINE) {
    if (sample(lx, ly)) return true;
  }
  for (let iy = 0; iy < BOARD_HIT_ALONG; iy++) {
    const ly = BOARD_TAIL + len * iy / (BOARD_HIT_ALONG - 1);
    for (let ix = 0; ix < BOARD_HIT_ACROSS; ix++) {
      const lx = -BOARD_HALF_BEAM + (BOARD_HALF_BEAM * 2) * ix / (BOARD_HIT_ACROSS - 1);
      if (sample(lx, ly)) return true;
    }
  }
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    if (hits(0, stance.waterSideM + (stance.deckSideM - stance.waterSideM) * t, stance.deckM * t)) {
      return true;
    }
  }
  return false;
}

function checkBuoyCollisions(){
  if (!lapActive || collidedThisLap) return;

  for (const b of buoys) {
    if (!boardHitsBuoy(b)) continue;
    penaltySeconds += 10;
    collidedThisLap = true;
    AudioManager.playSound('collision')
        .catch(err => console.warn('Failed to play collision sound:', err));
    break;
  }
}

// --- APEX DETECTION (replayTalk.js) ---
function apexZoneM(buoy) {
  // Designer values (~20–40) are canvas pixels at 4 to a metre.
  // Larger numbers are treated as meters. Floor is APEX_ZONE_M either way.
  let radiusM = APEX_ZONE_M;
  if (typeof buoy.apexRadius === "number" && buoy.apexRadius > 0) {
    const authoredM = buoy.apexRadius > 15
      ? buoy.apexRadius / WORLD_PX_PER_M
      : buoy.apexRadius;
    radiusM = Math.max(APEX_ZONE_M, authoredM);
  }
  return radiusM;
}

const apexSpeedKmh = buoy => (typeof buoy.optimalSpeed === "number" ? buoy.optimalSpeed : 30);

function checkBuoyApexes(dt) {
  const ppm = pixelsPerMeter();
  const throttleOn = !!keys['ArrowUp'] || padThrottle > 0;
  for (const b of buoys) {
    const st = b.turnIndex != null && turnStates[b.turnIndex];
    if (!st || !stepApex(st, Math.hypot(b.x - pos.x, b.y - pos.y) / ppm, apexZoneM(b), throttleOn, dt)) continue;
    playCommentary(turnLine({
      kmh: speed * speedConversion, closestM: st.closestM, throttle: throttleShare(st), optimalKmh: apexSpeedKmh(b)
    }));
  }
}

// --- Update Function ---
function update(dt){
  updateRide(dt);
  stepCraftPose(dt);
}

// The motor holds the speed its trigger asks for, and eases in and out of its
// work around it: all or nothing would shove the board over every crest.
const SURF_MOTOR_BAND_KMH = 5.4;
function surfThrust(want, drag) {
  const off = (want - speed) * speedConversion / SURF_MOTOR_BAND_KMH;
  return off > 0 ? drag + activeRider.accelRate * Math.min(1, off) : drag * Math.max(0, 1 + off);
}

function updateRide(dt) {
  // Replay watches the loaded lap. The rider's board stays where it is
  // so turning Replay off puts the camera back on it.
  if (ghostReplay && !lapActive) {
    // The sea goes on under the parked board, which must not leap at the end.
    waveRide.state.last = null;
    updateFollowCamera(dt);
    const replay = ghostReplaySample;
    const kmh = replay ? replay.speedKmh : 0;
    updateRideMeter(kmh);
    if (currentGhost && showGhost) updateGhostStats();
    return;
  }

  // Store previous position before updating
  prevPos.x = pos.x;
  prevPos.y = pos.y;
  
  const pad = racingPad();
  padThrottle = pad.connected ? pad.throttle : 0;
  // A connected pad's trigger is the power setting. Full pull accelerates
  // toward top speed at the board's rate, a partial pull holds that fraction
  // of top speed, and with less the board glides down to it: far with a
  // folding propeller, not with a fixed one. On the keyboard ↓ is power off.
  // Without a key it holds its speed. Its keys take over while they are held.
  // Ride height moves the top speed a little (rideSpeedScale), a breached
  // prop gives no thrust, and a touchdown scrubs speed.
  const top = activeRider.maxSpeed * rideSpeedScale;
  const thrust = propBreachS <= 0;
  // Down the face of a wave the board gains speed, up the back it loses it.
  // Not in a timed lap, or the leaderboard would depend on the waves.
  const swellPush = lapActive || speed * speedConversion < 1 ? 0
    : slopePush(seaSlope(pos.x, pos.y, heading)) / speedConversion;
  const surf = lapActive ? null : stepSurfRide(dt);
  const flying = waveRide.busy();
  const glide = glideDecel(speed * speedConversion / 3.6, Math.min(1, shownBoardLiftM / BOARD_LIFT_M), ownRide) * 3.6 / speedConversion;
  if (flying) {
    // Nothing the motor does counts until it is back on the water.
  } else if (surf) {
    // The motor works up to the speed its trigger asks for. Everything else
    // is the slope of the wave and the drag, so a wave carries the board
    // with the motor off.
    const power = keys['ArrowUp'] ? 1 : pad.connected ? pad.throttle : 0;
    const ms = speed * speedConversion / 3.6;
    const foil = Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
    const drag = (1 - foil) * (0.35 + 0.09 * ms * ms) + foil * (0.32 + 0.0058 * ms * ms) * (0.55 + 0.45 * ownRide.coast)
      + surf.foam * 2.2 + Math.max(0, ms - 15 * Math.max(1, sea.surf.place.slow)) * 0.6;
    speed += (surf.push - Math.min(drag, ms * 4)) * 3.6 / speedConversion * dt;
    if (power > 0 && thrust) speed += surfThrust(power * top, drag * 3.6 / speedConversion) * dt;
    if (keys['ArrowDown']) speed -= activeRider.decelRate * dt;
  } else if (pad.connected && !keys['ArrowUp'] && !keys['ArrowDown']) {
    // Holding the trigger holds the power, so a slope moves the speed it holds.
    const target = pad.throttle > 0 ? Math.max(0, pad.throttle * top + swellPush * SWELL_HOLD_S) : 0;
    if (speed < target) { if (thrust) speed = Math.min(target, speed + Math.max(0, activeRider.accelRate + swellPush) * dt); }
    else if (speed > target) {
      speed = Math.max(target, speed - Math.max(0, glide - swellPush) * dt);
    }
  } else {
    if (keys['ArrowUp'] && thrust) speed += activeRider.accelRate * dt;
    if (keys['ArrowDown']) speed -= glide * dt;
    speed += swellPush * dt;
  }
  if (!thrust && !flying) speed -= activeRider.decelRate * 0.5 * dt;
  if (riderHull.dipM > 0.004) {
    speed -= RIDE_TOUCH_DECEL_KMHS * Math.min(1, riderHull.dipM / RIDE_TOUCH_FULL_M) / speedConversion * dt;
  }
  // Over the top speed (it fell as the board dropped) eases back down.
  const most = surf ? Infinity : top + Math.max(0, swellPush) * SWELL_HOLD_S;
  if (speed > most && !flying) speed = Math.max(most, speed - activeRider.decelRate * dt);
  speed = Math.max(0, speed);
  if (!flying) stepBoardLift(dt);

  updateBankAngle(dt, pad.steerOn ? pad.steer : null, pad.rail || !!keys.Shift);
  followLean(dt);
  if (!flying) {
    stepRideHeight(dt);
    stepBoardPitch(dt);
    speed = stepRailDrag(railDrag, dt, Math.abs(bankAngleDeg), speed);
  }

  let speedKmh = speed * speedConversion;
  // The turn table already saturates at 50°. Extra lean past 55° scales the
  // whole yaw, so a full rail is a 20% tighter path and still follows speed.
  const absBank = Math.abs(bankAngleDeg);
  const steerDeg = Math.min(absBank, BANK_ANGLE_MAX);
  const radius = getTurnRadius(speedKmh, steerDeg);
  const steerRad = steerDeg * Math.PI / 180;
  const railScale = railRadiusScale(absBank);
  const turnFactor = Math.sign(bankAngleDeg) * (steerRad * turnGain) * ((1 / radius) + lowFactor) / railScale;
  if (flying) {
    flyBoard(dt);
  } else {
    heading += turnFactor * dt;
    if (!stepOnWater(dt)) {
      advancePositionBySpeed(speedKmh, dt);
    }
  }
  speedKmh = speed * speedConversion;
  updateFollowCamera(dt);

  updateRideMeter(speedKmh);

  // Update ghost stats with the correct average speed
  if (currentGhost && showGhost) {
    // Make sure ghost stats are updated with the correct speed
    updateGhostStats();
  }
  
  if (currentTrack.directionalFinishGate) {
    debugDirectionalCrossing();
  }
  handleLapTiming();
  
  if (lapActive) {
    if (speedKmh > topSpeedKmh) topSpeedKmh = speedKmh;
    if (speedKmh < minSpeedKmh) minSpeedKmh = speedKmh;
    sumSpeeds += speedKmh;
    frameCount++;
    
    let distM;
    if (geoCanvasTransform) {
      const m0 = pixelToTrackMeters(lastPosTelemetry.x, lastPosTelemetry.y);
      const m1 = pixelToTrackMeters(pos.x, pos.y);
      const ll0 = metersToLatLng(currentTrack.geo, m0.x, m0.y);
      const ll1 = metersToLatLng(currentTrack.geo, m1.x, m1.y);
      distM = haversineMeters(ll0, ll1);
    } else {
      const distPx = Math.hypot(pos.x - lastPosTelemetry.x, pos.y - lastPosTelemetry.y);
      distM = distPx / currentTrack.scale;
    }
    distanceTraveled += distM;
    lastPosTelemetry.x = pos.x;
    lastPosTelemetry.y = pos.y;
    
    checkBuoyCollisions();
    checkBuoyApexes(dt);

    const rawSec = (rideNowMs() - lapStartTime) / 1000;
    // Update currentLapTime continuously during active lap
    currentLapTime = rawSec;
    recordGhostData(rawSec);
    
    // Update lap time display
    updateLapTimeDisplay();
    } else {
    // Update lap time display for inactive lap
    updateLapTimeDisplay();
  }
}

// --- Wake Trail and Drawing ---
function totalTrailDistance(trail){
  let d = 0;
  for (let i = 1; i < trail.length; i++){
    d += Math.hypot(
      trail[i].x - trail[i-1].x,
      trail[i].y - trail[i-1].y
    );
  }
  return d;
}

// Wakes, crests and droplet rings are thousands of short marks a frame.
// One stroke() each was about 7,000 strokes, which a Mac shrugs off and an
// iPhone does not. drawWake gathers them instead: marks of the same colour,
// alpha (in WAKE_INK_STEPS steps) and width share one path and one stroke.
// Inside one stroke the round ends of touching segments no longer stack
// into brighter beads either.
const WAKE_INK_STEPS = 40;
// ?batch=0 draws one stroke per mark, as before, to compare on a device.
const WAKE_BATCHING = new URLSearchParams(location.search).get('batch') !== '0';
const wakeInk = { rgb: '255,255,255', a: 1 };
const wakeBatch = new Map();
let wakeBatching = false;

function setWakeInk(rgb, alpha) {
  wakeInk.rgb = rgb;
  wakeInk.a = alpha;
}

function wakeBucket(px) {
  const q = Math.round(Math.max(0, Math.min(1, wakeInk.a)) * WAKE_INK_STEPS);
  if (q <= 0) return null;
  const w = Math.round(px * 4) / 4;
  const key = `${wakeInk.rgb}|${q}|${w}`;
  let b = wakeBatch.get(key);
  if (!b) {
    b = {
      style: `rgba(${wakeInk.rgb},${(q / WAKE_INK_STEPS).toFixed(3)})`,
      px: w,
      path: new Path2D(),
      lx: NaN,
      ly: NaN
    };
    wakeBatch.set(key, b);
  }
  return b;
}

function beginWakeBatch() {
  wakeBatch.clear();
  wakeBatching = true;
}

function flushWakeBatch() {
  wakeBatching = false;
  if (!WAKE_BATCHING) return;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const b of wakeBatch.values()) {
    ctx.strokeStyle = b.style;
    ctx.lineWidth = b.px;
    ctx.stroke(b.path);
  }
  wakeBatch.clear();
}

function strokeSlimWake(x1, y1, x2, y2, px = 2) {
  // Screen pixels. Thickening this with distance, like the board, turned
  // the wake into a ribbon up close.
  const seg = projectGroundSegment(x1, y1, x2, y2);
  if (!seg) return;
  if (!WAKE_BATCHING) {
    if (!(wakeInk.a > 0.004)) return;
    ctx.strokeStyle = `rgba(${wakeInk.rgb},${wakeInk.a.toFixed(3)})`;
    ctx.lineWidth = px;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(seg[0].x, seg[0].y);
    ctx.lineTo(seg[1].x, seg[1].y);
    ctx.stroke();
    return;
  }
  const own = !wakeBatching;
  if (own) beginWakeBatch();
  const b = wakeBucket(px);
  if (b) {
    // Always an explicit moveTo to start a run. Chrome treats a lineTo on an
    // empty path as a moveTo; Safari drops it, which cut gaps into the wake.
    if (!(Math.abs(b.lx - seg[0].x) <= 0.01 && Math.abs(b.ly - seg[0].y) <= 0.01)) b.path.moveTo(seg[0].x, seg[0].y);
    b.path.lineTo(seg[1].x, seg[1].y);
    b.lx = seg[1].x;
    b.ly = seg[1].y;
  }
  if (own) flushWakeBatch();
}

function strokeWakeRing(x, y, r) {
  if (!WAKE_BATCHING) {
    if (!(wakeInk.a > 0.004)) return;
    ctx.strokeStyle = `rgba(${wakeInk.rgb},${wakeInk.a.toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    return;
  }
  const b = wakeBucket(1);
  if (!b) return;
  b.path.moveTo(x + r, y);
  b.path.arc(x, y, r, 0, Math.PI * 2);
  b.lx = NaN;
  b.ly = NaN;
}

// Every slim wake line (the mast line, the wing tip, the rail, and the
// ghost's) is a faint 15% hairline (Antti, 13 December 2026): the droplets
// and their rings do most of the work, the line only gives some structure.
// The mast line starts at the mast and fades out at the tail. Down on the
// hull the same trail is the broad wash, at its old strength.
const WAKE_LINE_ALPHA = 0.15;
const HULL_WASH_ALPHA = 0.4;

function drawWake(){
  if (SKIP_WAKE) return;
  beginWakeBatch();
  // The wave sim (chaseWaves.js) draws the hull's waves, the rail's ripples
  // and the whitewash on the water itself. These strokes are the fallback
  // for a GPU that cannot run it.
  const simWaves = wavesSimulated();
  if (!simWaves) {
    drawHullWake();
    drawRailRipple();
  }
  // Flying, the mast leaves a slim line; down on the water the hull leaves
  // a broader, softer wash.
  // The mast's V is on the water itself (chaseTrail.js), so no line there.
  if (wakeTrail.length >= 2 && !simWaves) {
    const origin = wakeOrigin();
    const wash = (p, alpha) => {
      // With the sim the foam is the wash, so only the flying hairline stays.
      if (simWaves) {
        setWakeInk('255,255,255', alpha * WAKE_LINE_ALPHA * (p.foil ?? 1));
        return MAST_WAKE_PX;
      }
      const water = 1 - (p.foil ?? 1);
      setWakeInk('255,255,255', alpha * (WAKE_LINE_ALPHA + water * (HULL_WASH_ALPHA - WAKE_LINE_ALPHA)));
      return MAST_WAKE_PX + water * 5;
    };
    for (let i = 1; i < wakeTrail.length; i++){
      const t = i / wakeTrail.length;
      const width = wash(wakeTrail[i], t);
      strokeSlimWake(wakeTrail[i - 1].x, wakeTrail[i - 1].y, wakeTrail[i].x, wakeTrail[i].y, width);
    }
    // The trail is sampled before the move, so join it to where the mast
    // meets the water now.
    const last = wakeTrail[wakeTrail.length - 1];
    const width = wash(last, 1);
    strokeSlimWake(last.x, last.y, origin.x, origin.y, width);
  }
  drawTipWake();
  drawRailWake();
  drawSprayMarks(spray, '255,255,255');

  // Draw ghost wake during active laps or free preview
  if ((lapActive || ghostPreviewStart) && ghostWakeTrail.length >= 2 && !(ghostReplay && simWaves)) {
    for (let i = 1; i < ghostWakeTrail.length; i++){
      const t = i / ghostWakeTrail.length;
      const alpha = WAKE_LINE_ALPHA * t;
      // Replay is the lap itself, so the trail is the rider's white wash.
      const wash = ghostReplay ? '255,255,255' : '255,136,255';
      setWakeInk(wash, alpha);
      strokeSlimWake(ghostWakeTrail[i - 1].x, ghostWakeTrail[i - 1].y, ghostWakeTrail[i].x, ghostWakeTrail[i].y);
    }
  }
  if (lapActive || ghostPreviewStart) {
    for (let i = 1; i < ghostTipWake.length; i++) {
      const a = ghostTipWake[i - 1];
      const b = ghostTipWake[i];
      if (a.run !== b.run) continue;
      const fade = 1 - (ghostOdoM - b.atM) / TIP_WAKE_FADE_M;
      if (fade <= 0) continue;
      const wash = ghostReplay ? '255,255,255' : '255,136,255';
      setWakeInk(wash, WAKE_LINE_ALPHA * fade);
      strokeSlimWake(a.x, a.y, b.x, b.y, b.px || MAST_WAKE_PX * 0.5);
    }
    for (let i = 1; i < ghostRailWake.length; i++) {
      const a = ghostRailWake[i - 1];
      const b = ghostRailWake[i];
      if (a.run !== b.run) continue;
      const fade = 1 - (ghostOdoM - b.atM) / TIP_WAKE_FADE_M;
      if (fade <= 0) continue;
      const wash = ghostReplay ? '255,255,255' : '255,136,255';
      setWakeInk(wash, WAKE_LINE_ALPHA * fade);
      strokeSlimWake(a.x, a.y, b.x, b.y, b.px || MAST_WAKE_PX * RAIL_WAKE_SCALE);
    }
  }
  const wash = ghostReplay ? '255,255,255' : '255,136,255';
  drawSprayMarks(ghostSpray, wash);
  flushWakeBatch();
}

// A mast droplet lands as a small ring on the water. It fades out over
// SPLASH_LIFE_S. In a hard carve thousands are alive at once, so the ground
// renderer draws them as GPU points (chaseRings.js). ?rings=2d strokes them
// on the canvas as before, for comparison, and so does a browser without
// the renderer.
const RINGS_2D = new URLSearchParams(location.search).get('rings') === '2d';

function sprayRings() {
  if (RINGS_2D || SKIP_WAKE) return null;
  // The rings come and go with the rider they belong to.
  const alpha = rideIntroFrame ? rideIntroFrame.rider : rideOverlay;
  if (!(alpha > 0.001)) return null;
  return {
    sets: [{ marks: spray.marks, ghost: false }, { marks: ghostSpray.marks, ghost: !ghostReplay },
      ...(cast?.mates || []).filter(m => m.cloud).map(m => ({ marks: m.cloud.marks, ghost: false }))],
    ppm: pixelsPerMeter(),
    lifeS: SPLASH_LIFE_S,
    alpha,
    ghostRgb: [1, 136 / 255, 1]
  };
}

// The long V behind the board and the ghost (chaseTrail.js).
const riderTrail = createTrail();
const ghostTrail = createTrail();

/** The air the boards near the eye leave in the water, for chaseDeep.js. */
function trailsBelow() {
  if (SKIP_WAKE || SKIP_WATER) return null;
  const alpha = rideIntroFrame ? rideIntroFrame.rider : rideOverlay;
  const cam = viewCamera();
  const ppm = pixelsPerMeter();
  // At the surface itself only the mirror in it is seen, and there both pictures are drawn.
  if (!(alpha > 0.001) || cam.eyeZ > DEEP_REACH_M * ppm || dive.eye) return null;
  const seen = air => !air.empty && air.seenFrom(cam.eyeX / ppm, cam.eyeY / ppm, cam.fx, cam.fy, DEEP_REACH_M);
  const ghostShown = (lapActive || ghostPreviewStart || ghostUserSeeked) && showGhost && !ghostReplay;
  const away = m => Math.hypot(m.world.x - cam.eyeX, m.world.y - cam.eyeY);
  const all = cast
    ? cast.mates.filter(m => m.world).sort((a, b) => away(a) - away(b)).slice(0, DEEP_BOARDS).map(m => ({ air: m.bubbles, share: m === cast.on ? 0.6 : 0.3 }))
    : [{ air: bubbles, share: 0.6 }, ...(ghostShown ? [{ air: ghostBubbles, share: 0.6 }] : [])];
  const list = all.filter(t => seen(t.air));
  return list.length ? { list, now: waterTime(), alpha } : null;
}

function foilWakes() {
  if (SKIP_WAKE) return null;
  const alpha = rideIntroFrame ? rideIntroFrame.rider : rideOverlay;
  if (!(alpha > 0.001)) return null;
  const ghostShown = (lapActive || ghostPreviewStart || ghostUserSeeked) && showGhost && !ghostReplay;
  return {
    list: cast ? cast.mates.map(m => m.trail) : ghostShown ? [riderTrail, ghostTrail] : [riderTrail],
    ppm: pixelsPerMeter(),
    alpha
  };
}

function drawSprayMarks(cloud, rgb) {
  if (groundRenderer && !RINGS_2D) return;
  const marks = cloud?.marks;
  if (!marks || !marks.length) return;
  const ppm = pixelsPerMeter();
  const own = !wakeBatching;
  if (own) beginWakeBatch();
  for (const m of marks) {
    const fade = 1 - m.age / SPLASH_LIFE_S;
    if (fade <= 0) continue;
    const p = projectWorld(m.x, m.y);
    if (!p) continue;
    const rad = (0.07 + 0.2 * m.age) * ppm * perspectiveFactor(p.depth) * 0.45;
    if (rad < 0.7) continue;
    setWakeInk(rgb, 0.5 * fade);
    strokeWakeRing(p.x, p.y, rad);
  }
  if (own) flushWakeBatch();
}

// A buoy disc drawn in world pixels on the water plane, clipped at the
// near plane so the part still in front of the camera stays visible.
function groundDiscPoints(cx, cy, radius) {
  const cam = viewCamera();
  const segments = 36;
  const near = 1.25;
  const ring = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    ring.push({
      x: cx + Math.cos(a) * radius,
      y: cy + Math.sin(a) * radius
    });
  }
  ring.forEach(p => { p.d = viewDepth(cam, p.x, p.y); });
  const out = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = ring[i];
    const b = ring[i + 1];
    const av = a.d >= near;
    const bv = b.d >= near;
    if (av) {
      const p = project(cam, a.x, a.y);
      if (p) out.push(p);
    }
    if (av !== bv && a.d !== b.d) {
      const t = (near - a.d) / (b.d - a.d);
      const p = project(cam, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
      if (p) out.push(p);
    }
  }
  return out;
}

function fillGroundDisc(cx, cy, radius, color) {
  if (!(radius > 0.4)) return;
  const poly = groundDiscPoints(cx, cy, radius);
  if (poly.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

// Smallest on-screen radius of a buoy disc, once the camera is far out.
const BUOY_FLOOR_PX = 3;

function drawBuoyDot(x, y, isTurn, passSide) {
  const paint = isTurn
    ? turnBuoyPaint(currentTrack.buoyColorScheme, passSide)
    : { fill: MARKER_BUOY_FILL, stroke: '#fff' };
  const ppm = pixelsPerMeter();
  const r = (isTurn ? 1.25 : 0.75) * ppm;
  const ring = (isTurn ? 0.4 : 0.3) * ppm;
  // The buoy is a disc in the ground plane, so it grows and flattens with
  // the same perspective as the surface. Far out it holds a few pixels so
  // the course stays readable. The number above it stays a screen marker.
  const grow = Math.max(1, groundFloorPx(x, y, BUOY_FLOOR_PX) / r);
  fillGroundDisc(x, y, (r + ring / 2) * grow, paint.stroke);
  fillGroundDisc(x, y, Math.max(0.6, r - ring / 2) * grow, paint.fill);
}

function buoyLabel(b) {
  return (b.aliases && b.aliases.length > 1) ? b.aliases.join('/') : String(b.turnIndex);
}

function courseFacing(x, y) {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const b of buoys) {
    if (b.turnIndex == null) continue;
    sx += b.x;
    sy += b.y;
    n++;
  }
  if (!n) return 0;
  return Math.atan2(sy / n - y, sx / n - x);
}

function drawBuoyMark(x, y, isTurn, passSide) {
  // The 3D hull itself is drawn for every turn buoy at once by
  // drawChaseBuoyLayer, before this.
  if (isTurn && chaseBuoysAvailable()) {
    const ringA = passRingAlpha();
    if (ringA > 0.02) {
      ctx.save();
      ctx.globalAlpha *= ringA;
      drawBuoyDot(x, y, true, passSide);
      ctx.restore();
    }
    return;
  }
  drawBuoyDot(x, y, isTurn, passSide);
}

function drawBuoyNumber(b) {
  const label = buoyLabel(b);
  const ppm = pixelsPerMeter();
  const p = projectHeight(viewCamera(), b.x, b.y, (1.5 + 0.35) * ppm);
  if (!p) return;
  ctx.save();
  ctx.font = '600 14px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(label, p.x, p.y);
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.fillText(label, p.x, p.y);
  ctx.restore();
}

function buoyMarkSpots(b) {
  const spots = [{ x: b.x, y: b.y }];
  if (currentTrack.parallelTrack) {
    const m = pixelToTrackMeters(b.x, b.y);
    spots.push(trackMetersToPixel(m.x, m.y + currentTrack.trackSeparation));
  }
  return spots;
}

// The buoys of this frame, for the boards behind them (drawChaseBoards).
let hullsShown = [];

/** Keep what is drawn next on the water at a spot off the buoys that stand before it. */
function clipBehindBuoys(x, y, reachM) {
  const cam = viewCamera();
  const ppm = pixelsPerMeter();
  const at = projectWorld(x, y);
  const d = depthAt(cam, x, y, 0);
  const reach = buoyReachM() * ppm;
  if (!at || !(d > 1)) return;
  for (const b of hullsShown) {
    const bd = depthAt(cam, b.x, b.y, 0);
    if (bd > d + reach || bd < reach) continue;
    const p = projectWorld(b.x, b.y);
    if (!p || Math.hypot(p.x - at.x, p.y - at.y) > cam.f * (2 * reach / bd + reachM * ppm / d)) continue;
    const line = buoyOutline(cam, b, ppm);
    if (!line.length) continue;
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    line.forEach((q, i) => (i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y)));
    ctx.closePath();
    ctx.clip('evenodd');
  }
}

/** `items` are `{ b, alpha }` turn buoys. */
function drawChaseBuoyLayer(items) {
  const list = [];
  hullsShown = [];
  for (const { b, alpha } of items) {
    if (b.turnIndex == null) continue;
    for (const p of buoyMarkSpots(b)) {
      if (eyeOnBuoy(p)) continue;
      list.push({ x: p.x, y: p.y, facing: courseFacing(p.x, p.y), alpha });
    }
  }
  // One still fading in hides nothing yet.
  if (chaseBuoysAvailable()) hullsShown = list.filter(b => b.alpha > 0.99);
  drawChaseBuoys(ctx, viewCamera(), list, pixelsPerMeter());
}

// --- The buoys from under the water ---
const BUOY_SEEN_WET_M = 45;

function buoysNearEye() {
  const cam = viewCamera();
  const ppm = pixelsPerMeter();
  const out = [];
  for (const b of buoys) {
    if (b.turnIndex == null) continue;
    for (const p of buoyMarkSpots(b)) {
      const d = Math.hypot(p.x - cam.eyeX, p.y - cam.eyeY) / ppm;
      if (d < BUOY_SEEN_WET_M && d > 0.01) out.push({ x: p.x, y: p.y, facing: courseFacing(p.x, p.y), d });
    }
  }
  return out.sort((a, b) => a.d - b.d);
}

/** The nearest ones for the surface to show (underwater.js), or null. */
function buoysRoundEye() {
  const list = dive.eye.depth > -LENS_M ? buoysNearEye() : [];
  if (!list.length) return null;
  const cam = viewCamera();
  const ppm = pixelsPerMeter();
  return buoyViews(list.map(b => ({ x: (b.x - cam.eyeX) / ppm, y: (b.y - cam.eyeY) / ppm, facing: b.facing })));
}

// What of the buoys is in the water.
function drawBuoysFromBelow() {
  if (!dive.eye || dive.eye.depth <= -LENS_M || sea.surf) return;
  const list = buoysNearEye();
  if (!list.length) return;
  const tint = lastScape?.tint;
  drawChaseBuoys(ctx, viewCamera(), list, pixelsPerMeter(), { fog: [waterFog(tint, -1), waterFog(tint, 1)], plane: dive.eye.plane });
}

// The waterline on the screen: `over` is above 0 on its dry side, `mx, my` the way
// there, `x, y` the middle of it, and `px` the pixels of a metre at the lens. The same
// line as dryLens in underwater.js.
function lensLineNow(eye = dive.eye) {
  const cam = viewCamera();
  const [nx, ny, nz] = eye.n;
  const f = [cam.fx * cam.sp, cam.fy * cam.sp, -cam.cp];
  const ahead = nx * f[0] + ny * f[1] + nz * f[2];
  const r = nx * cam.r3[0] + ny * cam.r3[1] + nz * cam.r3[2];
  const u = nx * cam.u3[0] + ny * cam.u3[1] + nz * cam.u3[2];
  const steep = Math.max(1e-4, Math.hypot(r, u));
  const mx = r / steep;
  const my = -u / steep;
  const px = cam.f / LENS_AHEAD_M;
  // How far up the screen from its middle the line is, in pixels.
  const off = (eye.depth - ahead * LENS_AHEAD_M) / steep * px;
  return { mx, my, px, steep, off, x: cam.cx + mx * off, y: cam.cy + my * off, over: (x, y) => (x - cam.cx) * mx + (y - cam.cy) * my - off };
}

// Points along it, from one side of the picture to the other. The ripples go
// by the metre along the line, which runs to the right of the dry side.
function lensCurve(line = lensLineNow()) {
  const waves = dive.eye.line || [];
  const reach = Math.hypot(canvas.width, canvas.height) * 0.75;
  const n = 84;
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = (i / n * 2 - 1) * reach;
    const up = lensRise(waves, s / line.px) / line.steep * line.px;
    return [line.x + s * -line.my + up * line.mx, line.y + s * line.mx + up * line.my];
  });
}

// Water clings to the glass along the line: a soft rim that darkens what is
// behind it, with the sky caught in its upper edge.
const LENS_RIM = [
  ...[0.010, 0.0082, 0.0066, 0.0051, 0.0038, 0.0026, 0.0015].map(wideM => ({ wideM, downM: wideM * 0.42, ink: 'rgba(5, 38, 47, 0.085)' })),
  { wideM: 0.0006, downM: 0, ink: 'rgba(226, 246, 248, 0.6)' }
];
function drawLensRim() {
  if (!lensSplit()) return;
  const line = lensLineNow();
  const curve = lensCurve(line);
  ctx.save();
  ctx.lineJoin = 'round';
  for (const { wideM, downM, ink } of LENS_RIM) {
    const dx = -line.mx * downM * line.px;
    const dy = -line.my * downM * line.px;
    ctx.beginPath();
    curve.forEach((p, i) => (i ? ctx.lineTo(p[0] + dx, p[1] + dy) : ctx.moveTo(p[0] + dx, p[1] + dy)));
    ctx.lineWidth = Math.max(1, wideM * line.px);
    ctx.strokeStyle = ink;
    ctx.stroke();
  }
  ctx.restore();
}

/** How far the ripples take the waterline from straight at most, in pixels. */
const lensSlack = (line = lensLineNow()) => (dive.eye.line || []).reduce((a, w) => a + w[0], 0) / line.steep * line.px;

// The part of the lens that is out of the water, or in it, as corners on the
// screen: the curve, closed round that side of the picture. Empty when there is none.
function lensOutline(dry) {
  const line = lensLineNow();
  const W = canvas.width;
  const H = canvas.height;
  const box = [[0, 0], [W, 0], [W, H], [0, H]];
  const slack = lensSlack(line);
  const sign = dry ? 1 : -1;
  const at = box.map(p => line.over(p[0], p[1]) * sign);
  if (Math.min(...at) > slack) return box;
  if (Math.max(...at) < -slack) return [];
  const far = 2 * (W + H) * sign;
  const curve = lensCurve(line);
  const [a, b] = [curve[0], curve[curve.length - 1]];
  return [...curve, [b[0] + line.mx * far, b[1] + line.my * far], [a[0] + line.mx * far, a[1] + line.my * far]];
}

// The part of the picture one side of the lens lies in, [x, y, w, h], or null for all of it.
function lensBox(dry) {
  if (!lensSplit()) return null;
  return boxRound(lensOutline(dry), canvas.width, canvas.height);
}

function drawOneBuoy(b) {
  const isTurn = b.turnIndex != null;
  drawBuoyMark(b.x, b.y, isTurn, b.passSide);
  if (isTurn && !eyeOnBuoy(b)) drawBuoyNumber(b);
  if (currentTrack.parallelTrack) {
    const parallel = trackMetersToPixel(
      pixelToTrackMeters(b.x, b.y).x,
      pixelToTrackMeters(b.x, b.y).y + currentTrack.trackSeparation
    );
    drawBuoyMark(parallel.x, parallel.y, isTurn, b.passSide);
  }
}

function orderedBuoys(list) {
  const cam = viewCamera();
  return [...list].sort((a, b) => depthAt(cam, b.x, b.y, 0) - depthAt(cam, a.x, a.y, 0));
}

function drawTimingLines() {
  const gateW = worldMarkerScale();
  ctx.strokeStyle = '#FF0000';
  ctx.lineWidth = gateW;
  const seg = (line) => {
    if (!line) return;
    strokeWorldLine(line.x1, line.y1, line.x2, line.y2);
  };
  if (currentTrack.useGates) {
    seg(gates.start);
    if (!currentTrack.gates.sameStartFinish) seg(gates.finish);
    if (currentTrack.parallelTrack) {
      seg(gates.parallelStart);
      if (!currentTrack.gates.sameStartFinish) seg(gates.parallelFinish);
    }
  } else {
    seg(timingLine);
  }
}

function withDrawAlpha(a, fn) {
  if (a <= 0.001) return;
  ctx.save();
  ctx.globalAlpha *= a;
  fn();
  ctx.restore();
}

function drawTrack(intro) {
  if (intro) {
    withDrawAlpha(intro.gates, drawTimingLines);
    drawChaseBuoyLayer((intro.turns || []).map((b, i) => ({ b, alpha: intro.turnFade(i) })));
    (intro.turns || []).map((b, i) => ({ b, i })).sort((a, c) => {
      const cam = viewCamera();
      return depthAt(cam, c.b.x, c.b.y, 0) - depthAt(cam, a.b.x, a.b.y, 0);
    }).forEach(({ b, i }) => {
      withDrawAlpha(intro.turnFade(i), () => drawOneBuoy(b));
    });
    orderedBuoys(buoys).forEach(b => {
      if (b.turnIndex != null) return;
      withDrawAlpha(intro.markers, () => drawOneBuoy(b));
    });
    return;
  }

  drawChaseBuoyLayer(buoys.map(b => ({ b, alpha: 1 })));
  orderedBuoys(buoys).forEach(b => drawOneBuoy(b));
  if (!sea.surf) drawTimingLines();
}

// The lap list is DOM now (renderLapList). This keeps the per-frame ghost
// HUD update on the old draw call.
function drawTelemetry() {
  if (boardSetup.open) return;
  updateGhostStats();
}

const MAX_LAPS_KEPT = 30;
const lapCountMap = new Map();
let expandedLapNo = null;
let lapListSig = '';

function renderLapList(force) {
  const host = document.getElementById('lapList');
  if (!host) return;
  const laps = lapsMap.get(currentTrackKey) || [];
  const sig = `${currentTrackKey}|${laps.length}|${laps[0]?.lapNo}|${expandedLapNo}`;
  if (!force && sig === lapListSig) return;
  lapListSig = sig;
  host.hidden = !laps.length;
  host.textContent = '';
  if (!laps.length) return;
  const head = document.createElement('div');
  head.className = 'lapHead';
  head.textContent = 'Your laps';
  host.append(head);
  const width = String(laps[0].lapNo || laps.length).length;
  laps.forEach((lap, idx) => {
    const no = lap.lapNo || laps.length - idx;
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'lapRow' + (lap.collided || lap.missed ? ' penalty' : '');
    row.dataset.lap = String(no);
    row.style.opacity = String([1, 0.62, 0.42][idx] ?? 0.28);
    row.setAttribute('aria-expanded', expandedLapNo === no ? 'true' : 'false');
    const open = expandedLapNo === no ? ' \u25B4' : '';
    row.textContent = `${String(no).padStart(width)} `;
    const time = document.createElement('span');
    time.className = 'lapTime';
    time.textContent = formatLapShort(lap.finalTime).padStart(7);
    row.append(time, open);
    host.append(row);
    if (expandedLapNo === no) {
      const d = document.createElement('div');
      d.className = 'lapDetail';
      d.style.opacity = row.style.opacity;
      const min = lap.minSpeed > 0 ? ` · min ${lap.minSpeed.toFixed(0)}` : '';
      d.textContent = `${Math.round(lap.distance)} m · top ${lap.topSpeed.toFixed(0)}${min} · avg ${lap.avgSpeed.toFixed(1)}`
        + (lap.collided ? '\nbuoy hit' : '') + (lap.missed ? `\n${lap.missed}` : '');
      host.append(d);
    }
  });
}

// The foil in real metres. Every view draws the craft at real size.
const MAST_REAL_M = 0.85;               // deck underside to the wing
const BOARD_HALF_BEAM_REAL_M = 0.30;
const RAIL_CLEARANCE_REAL_M = 0.07;
const MAST_M = MAST_REAL_M;

// The deck height that keeps the low rail clear at a lean, and in a rail turn
// the height with the rail riding on the water.
function leanFloorM(absDeg) {
  return absDeg > BANK_ANGLE_MAX
    ? MAST_REAL_M - railWingDepthM(absDeg, MAST_REAL_M, BOARD_HALF_BEAM_REAL_M, RAIL_CLEARANCE_REAL_M)
    : railFloorM(absDeg, MAST_REAL_M, BOARD_HALF_BEAM_REAL_M, RAIL_CLEARANCE_REAL_M);
}

// How much the rail, not the wing, sets the height: 0 at 55°, 1 from 60°.
function railPivot(absDeg) {
  return smoothstep01((absDeg - BANK_ANGLE_MAX) / (RAIL_TOUCH_DEG - BANK_ANGLE_MAX));
}

// A lap or a log with no recorded height flies the nominal, eased up where
// the lean needs it.
function assumedRideM(leanDeg) {
  const floor = leanFloorM(Math.min(Math.abs(leanDeg), BANK_ANGLE_MAX));
  const k = 0.1;
  const h = Math.max(k - Math.abs(RIDE_NOMINAL_M - floor), 0) / k;
  return Math.max(RIDE_NOMINAL_M, floor) + h * h * k / 4;
}

// How deep the wing rides, in real metres, at a lean. The ride height
// (rideHeight.js) already keeps the low rail clear, softly, and lets it dip
// into the water after a hard switch. Past 55° the rail is the pivot: its
// clearance eases to nothing at 60°, and from there the wing rises.
function wingDepthRealM(rollRad, rideM = BOARD_LIFT_M) {
  const deg = Math.abs(rollRad) * 180 / Math.PI;
  const level = MAST_REAL_M - rideM;
  const u = railPivot(deg);
  return u > 0 ? level + (MAST_REAL_M - leanFloorM(deg) - level) * u : level;
}

// The wing is the pivot and `pos` is where it runs. A lean swings the deck to
// the inside of the turn, and the mast crosses the water between the wing and
// the deck. Off the foil the board rolls flat on the water. Lengths are in
// metres; sideways offsets are along the board's right, from the wing.
function foilStance(liftM, rollRad, rideM = BOARD_LIFT_M, tip = STANDARD_TIP) {
  const rise = Math.min(1, Math.max(0, liftM) / BOARD_LIFT_M);
  const c = Math.cos(rollRad);
  const s = Math.sin(rollRad);
  const deckReal = rise * Math.max(0, MAST_REAL_M * c - wingDepthRealM(rollRad, rideM));
  const wingZ = deckReal - MAST_REAL_M * c;
  // The high tip is on the outside of the turn.
  const tipZ = wingZ + tip.halfM * Math.abs(s) - tip.droopM * c;
  const absDeg = Math.abs(rollRad) * 180 / Math.PI;
  // The low rail, out past the mast, from the wing.
  const railSideM = (rollRad < 0 ? -1 : 1) * railLateralM(absDeg, MAST_REAL_M, BOARD_HALF_BEAM_REAL_M);
  return {
    deckM: deckReal,
    deckSideM: rise * MAST_REAL_M * s,
    waterSideM: -wingZ * s / Math.max(0.2, c),
    tipSideM: -Math.sign(s) * tip.halfM * c,
    tipBreachM: rise > 0.98 ? Math.max(0, tipZ) : 0,
    railSideM,
    railAheadM: DECK_AHEAD_OF_MAST_M,
    wingZM: wingZ,
    rollRad,
    tip
  };
}

// Fallback mast, used until the scanned model is ready.
const MAST_CHORD_M = 0.12;
const MAST_THICK_M = 0.02;
// `pos` is the wing, so the board turns about it. The deck's middle sits
// this far ahead of that pivot.
const DECK_AHEAD_OF_MAST_M = 0.384;
function boardAheadOfMastM() {
  return DECK_AHEAD_OF_MAST_M;
}

function boardMiddle(x, y, worldHeading) {
  return offsetRight(x, y, worldHeading, 0, boardAheadOfMastM());
}

function offsetRight(x, y, worldHeading, meters, aheadM = 0) {
  const ppm = pixelsPerMeter();
  const fx = Math.cos(worldHeading);
  const fy = Math.sin(worldHeading);
  return { x: x + (fx * aheadM - fy * meters) * ppm, y: y + (fy * aheadM + fx * meters) * ppm };
}

// The sheet the low rail throws once it is on the water. The mast's own
// spray is left alone. Span is the visual mid-rail, so it sits on the
// board rather than on the mast.
const RAIL_SPRAY_SPAN_M = 1.6 * 0.75;
// The mast sheet climbs the trailing edge toward the board. `sideM`/`upM`
// are the waterline-to-deck span, so a climb of 0.5 stops
// halfway and leaves the upper mast clear.
function mastSheet(stance) {
  return {
    sideM: stance.deckSideM - stance.waterSideM,
    upM: Math.max(0, stance.deckM),
    aftM: MAST_CHORD_M * 0.5
  };
}

// Where the high side of the wing cuts the surface, for the spray, or null. From
// `x, y` over the middle of the wing. `side` is the way the tip points, -1 left.
function tipCut(stance, x, y, worldHeading, tip, pitchRad) {
  if (!(stance.tipBreachM > 0)) return null;
  const s = Math.sin(stance.rollRad);
  const c = Math.cos(stance.rollRad);
  const cut = wingCut(tip.id, { out: Math.abs(s), up: c, ahead: Math.sin(pitchRad || 0) }, -stance.wingZM);
  if (!cut) return null;
  const side = -Math.sign(s) || 1;
  const aheadM = (cut.leadM + cut.trailM) / 2;
  const at = offsetRight(x, y, worldHeading, side * cut.outM * c + cut.upM * s, aheadM);
  return {
    x: at.x, y: at.y, side,
    fromM: cut.trailM - aheadM, spanM: cut.leadM - cut.trailM,
    strength: Math.min(1, 0.35 + cut.tipM / 0.04)
  };
}

// The prop breaking the surface: a burst of droplets where the mast cuts it.
function breachSpray(cut, stance) {
  return { x: cut.x, y: cut.y, side: Math.sign(stance.tipSideM) || 1, strength: 1 };
}

// How deep a board's hull is in the water in a dip, and how far ahead of the
// mast. A rail turn is not one.
function boardHullDip(stance, leanDeg, liftM, pitchDeg = 0) {
  if (!(liftM >= BOARD_LIFT_M * 0.98) || Math.abs(leanDeg) > BANK_ANGLE_MAX) return { dipM: 0, aheadM: 0 };
  return hullDip(stance.deckM, leanDeg, pitchDeg, BOARD_HALF_BEAM_REAL_M);
}

// Follow a board's dips. The splash stays where the hull first touched.
function stepSplash(splash, dt, hull, stance, x, y, worldHeading) {
  splash.step(dt, hull.dipM, () => ({
    ...offsetRight(x, y, worldHeading, stance.railSideM, hull.aheadM),
    heading: worldHeading,
    side: Math.sign(stance.railSideM) || 1
  }));
}

// The sheet it throws sideways, for as long as the slap lasts.
function splashSpray(splash) {
  if (!splash.wet || splash.t > 0.35) return null;
  return { x: splash.x, y: splash.y, side: splash.side, strength: splash.strength, spanM: RAIL_SPRAY_SPAN_M };
}

// Landing from the air throws it up all round.
function landingSpray() {
  if (airSplash.t > 0.3) return null;
  const side = Math.floor(airSplash.t * 60) % 2 ? 1 : -1;
  return { x: riderSplash.x, y: riderSplash.y, side, strength: airSplash.strength, spanM: RAIL_SPRAY_SPAN_M };
}

// And the wave: one hard push on the water at that spot.
function pushSplashWave(out, splash) {
  if (!(splash.t < SPLASH_WAVE_S)) return;
  const k = splash.strength * Math.sin(Math.PI * Math.min(1, (splash.t + 0.05) / (SPLASH_WAVE_S + 0.05)));
  out.push({
    x: splash.x, y: splash.y, heading: splash.heading,
    halfLenM: 0.8, halfBeamM: 0.35,
    press: SPLASH_WAVE_PRESS * k, foam: SPLASH_WAVE_FOAM * k
  });
}

// A recorded board past either extreme shows it the same way, so a chasing
// rider can read the ghost's height off its spray.
function recordedRideSpray(world, cut, stance) {
  const flying = (world.liftM || 0) >= BOARD_LIFT_M * 0.98;
  const h = world.rideM;
  if (!flying || !Number.isFinite(h) || Math.abs(world.leanDeg || 0) > BANK_ANGLE_MAX) return {};
  if (h > RIDE_TUNING.breachM) return { tip: breachSpray(cut, stance) };
  return {};
}

function railSpraySource(stance, leanDeg, liftM, x, y, worldHeading) {
  const gain = railSprayGain(Math.abs(leanDeg));
  if (gain <= 0 || liftM < BOARD_LIFT_M * 0.98) return null;
  const at = offsetRight(x, y, worldHeading, stance.railSideM, stance.railAheadM);
  return {
    x: at.x, y: at.y,
    side: Math.sign(stance.railSideM) || 1,
    gain,
    spanM: RAIL_SPRAY_SPAN_M
  };
}

function wakeOrigin() {
  const stance = foilStance(shownBoardLiftM, bankAngleDeg * Math.PI / 180, rideHeightM);
  return offsetRight(pos.x, pos.y, heading, stance.waterSideM);
}

// What the spray has to know of a breaking wave: how high the water at the board
// is, so drops in the air stay where they are as it climbs, and on the face how
// that water leans, bends and runs. Null on the plain sea.
function sprayOnWave() {
  const s = waveRide.state;
  if (s.mode === 'off' || !sea.surf) return null;
  const here = seaHeight(pos.x, pos.y);
  const at = s.mode === 'face' ? s.at : null;
  if (!at) return { level: here, lift: 0 };
  const p = sea.surf.place;
  const level = at.z + swellOnlyAt(at.x, at.y);
  const ax = boardAxes(at.f, at.n);
  return {
    level, lift: level - here,
    wave: {
      f: ax.f, r: ax.r, n: ax.u, up: at.up, bend: at.bend, x: pos.x, y: pos.y,
      flowMs: [p.dx * p.speed + at.up[0] * at.flow, p.dy * p.speed + at.up[1] * at.flow, at.up[2] * at.flow]
    }
  };
}

// Lay spray where the high wing tip is out of the water, and drop it once
// the rider has gone TIP_WAKE_FADE_M past it.
function stepWakes(dt) {
  const ppm = pixelsPerMeter();
  if (rideOdoLast) rideOdoM += Math.hypot(pos.x - rideOdoLast.x, pos.y - rideOdoLast.y) / ppm;
  rideOdoLast = { x: pos.x, y: pos.y };
  rideClockS += dt;
  const rollRad = bankAngleDeg * Math.PI / 180;
  const stance = foilStance(shownBoardLiftM, rollRad, rideHeightM, ownRide.tip);
  const foil = Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
  airSplash.t += dt;
  const quiet = offTheFlat();
  const speedMs = quiet ? 0 : speed * speedConversion / 3.6;
  if (quiet) stance.tipBreachM = 0;
  stepTipWake(stance, ppm);
  stepRailWake(stance, ppm);
  stepRailRipple(stance, speedMs);
  stepHullWake(foil, speedMs, ppm);
  const cut = offsetRight(pos.x, pos.y, heading, stance.waterSideM);
  // Spray starts at a third and is full from some 3 cm out.
  let tip = tipCut(stance, pos.x, pos.y, heading, ownRide.tip, boardPitchRad);
  stepSplash(riderSplash, dt, riderHull, stance, pos.x, pos.y, heading);
  // A breached prop throws water off the mast.
  if (propBreachS > 0) tip = breachSpray(cut, stance);
  const rail = quiet ? null : railSpraySource(stance, bankAngleDeg, shownBoardLiftM, pos.x, pos.y, heading);
  layTrail(riderTrail, dt, { x: cut.x, y: cut.y, heading, speedMs, foil: quiet ? 0 : foil, ppm, rail });
  const wave = sprayOnWave();
  if (!quiet || !waveRide.busy()) stepBubbles(bubbles, { own: true, x: pos.x, y: pos.y, heading, ms: speed * speedConversion / 3.6, stance, flowMs: wave?.wave?.flowMs, pitchRad: boardPitchRad, prop: ownProp });
  // The mast throws its plume on a wall too, however steep.
  const wall = !!(wave && wave.wave);
  stepSpray(dt, {
    x: cut.x, y: cut.y, heading, rollRad, ppm,
    speedMs: wall ? speed * speedConversion / 3.6 : speedMs,
    foil: quiet && !wall ? 0 : foil,
    ...wave,
    chordM: MAST_CHORD_M / 2,
    mast: mastSheet(stance),
    rail,
    splash: landingSpray() || splashSpray(riderSplash),
    tip
  });
}

// What a recorded board does to the water, from where it is: the V it lays, the
// sheet it throws and the slap when it dips.
function wetRecorded(dt, w, stance, { trail, splash, throwSpray }) {
  const ppm = pixelsPerMeter();
  const speedMs = (w.speedKmh || 0) / 3.6;
  const cut = offsetRight(w.x, w.y, w.heading, stance.waterSideM);
  stepSplash(splash, dt, boardHullDip(stance, w.leanDeg || 0, w.liftM, w.pitchDeg), stance, w.x, w.y, w.heading);
  const rail = railSpraySource(stance, w.leanDeg || 0, w.liftM, w.x, w.y, w.heading);
  layTrail(trail, dt, { x: cut.x, y: cut.y, heading: w.heading, speedMs, ppm, foil: w.liftM / BOARD_LIFT_M, rail });
  if (throwSpray) throwSpray(dt, recordedSpray(w, stance, splashSpray(splash)));
}

// What stepCloud has to know of a recorded board.
function recordedSpray(w, stance, splash) {
  const ppm = pixelsPerMeter();
  const speedMs = (w.speedKmh || 0) / 3.6;
  const cut = offsetRight(w.x, w.y, w.heading, stance.waterSideM);
  const tip = tipCut(stance, w.x, w.y, w.heading, stance.tip, recordedPitch(w));
  return {
    x: cut.x, y: cut.y, heading: w.heading, speedMs, ppm,
    foil: Math.min(1, w.liftM / BOARD_LIFT_M),
    rollRad: w.roll,
    chordM: MAST_CHORD_M / 2,
    mast: mastSheet(stance),
    rail: railSpraySource(stance, w.leanDeg || 0, w.liftM, w.x, w.y, w.heading),
    splash,
    tip: recordedRideSpray(w, cut, stance).tip || tip
  };
}

// Paused, a board the camera has only now come to, or a place on the timeline
// just picked, has thrown nothing yet. Throw what led up to this moment.
const FILL_S = 0.9;
function fillPausedSpray(cloud, worldAt, tip) {
  const t = ghostPlaybackTimeSec();
  if (cloud.count || cloud.filledAt === t || ghostScrubbing) return;
  cloud.filledAt = t;
  const steps = Math.round(FILL_S * 60);
  for (let i = steps - 1; i >= 0; i--) {
    const w = worldAt(t - i / 60);
    if (w) stepCloud(cloud, 1 / 60, recordedSpray(w, foilStance(w.liftM, w.roll, w.rideM, tip), null));
  }
  cloud.frozen = true;
}

/** The trail of a recorded board. `w.pitchRad` is there for one of several, `w.pitchDeg` if the lap has it. */
const recordedPitch = w => w.pitchRad ?? (w.pitchDeg || 0) * Math.PI / 180;

function recordedBubbles(air, w, stance, setup, prop, atS) {
  stepBubbles(air, {
    atS, x: w.x, y: w.y, heading: w.heading, ms: (w.speedKmh || 0) / 3.6, stance,
    pitchRad: recordedPitch(w), prop, setup
  });
}

// The same for the trail under water.
const BUBBLE_FILL_S = 1 / 30;
function fillPausedBubbles(air, worldAt, setup, prop, tip) {
  if (!air.empty || ghostScrubbing) return;
  const t = ghostPlaybackTimeSec();
  const top = activeRider.maxSpeed * speedConversion;
  // No lap has anything before its countdown.
  for (let i = Math.floor(Math.min(TRAIL_S, t + COUNT_S) / BUBBLE_FILL_S); i >= 0; i--) {
    const w = worldAt(t - i * BUBBLE_FILL_S);
    if (!w) continue;
    prop.follow(BUBBLE_FILL_S, w.speedKmh || 0, top);
    recordedBubbles(air, w, foilStance(w.liftM, w.roll, w.rideM, tip), setup, prop, waterTime() - i * BUBBLE_FILL_S);
  }
}

// The replay board throws the same sheet. A pause passes dt 0, so the
// droplets stay in the air where the pause caught them.
function stepReplaySpray(dt) {
  const replay = refreshGhostReplaySample();
  setTextIfChanged(document.getElementById('replayCount'), replay ? countText(ghostPlaybackTimeSec()) : '');
  if (!replay) return;
  if (cast) stepCastWater(dt);
  const stance = foilStance(replay.liftM, replay.roll, replay.rideM, ghostTip());
  const prop = cast ? cast.on.prop : ghostProp;
  if (dt > 0) {
    if (!cast) {
      prop.follow(dt, replay.speedKmh || 0, activeRider.maxSpeed * speedConversion);
      recordedBubbles(bubbles, replay, stance, ghostSetup(), prop);
    }
  }
  else if (!cast) {
    const at = t => ghostWorldAt(t, currentGhost);
    fillPausedSpray(spray, at, ghostTip());
    fillPausedBubbles(bubbles, at, ghostSetup(), prop, ghostTip());
  }
  if (!cast) wetRecorded(dt, replay, stance, { trail: riderTrail, splash: riderSplash, throwSpray: stepSpray });
}

// The boards near the eye throw their spray, the one with the camera all of it. The
// others share about two boards' worth of drops, however many they are.
const CAST_SPRAY_M = 60;
function stepCastWater(dt) {
  const cam = viewCamera();
  const top = activeRider.maxSpeed * speedConversion;
  const near = m => m === cast.on || Math.hypot(m.world.x - cam.eyeX, m.world.y - cam.eyeY, cam.eyeZ) < CAST_SPRAY_M * pixelsPerMeter();
  const seen = cast.mates.filter(m => m.world && near(m));
  const share = Math.min(0.6, 2 / Math.max(1, seen.length - 1));
  for (const m of cast.mates) {
    const w = m.world;
    if (!w) continue;
    m.prop.follow(dt, w.speedKmh || 0, top);
    // Paused, a sheet once thrown stays, however far the camera goes.
    if (!seen.includes(m)) m.cloud = dt > 0 ? null : m.cloud;
    else {
      m.cloud ||= createSpray();
      m.cloud.share = m === cast.on ? 1 : share;
    }
    m.bubbles.share = BUBBLE_SHARE * (m === cast.on ? 1 : castBubbles(cast));
    const tip = m.ghost.setup ? wingTip(m.ghost.setup.front) : STANDARD_TIP;
    const stance = foilStance(w.liftM, w.roll, w.rideM, tip);
    if (!(dt > 0) && seen.includes(m)) fillPausedSpray(m.cloud, t => mateWorld(m, t), tip);
    if (dt > 0) recordedBubbles(m.bubbles, w, stance, m.ghost.setup || STANDARD_SETUP, m.prop);
    else fillPausedBubbles(m.bubbles, t => mateWorld(m, t), m.ghost.setup || STANDARD_SETUP, m.prop, tip);
    wetRecorded(dt, w, stance, {
      trail: m.trail, splash: m.splash, throwSpray: m.cloud && ((d, src) => stepCloud(m.cloud, d, src))
    });
  }
}

// The pink ghost throws the rider's sheet, mast, tip, and rail, in its own
// cloud so the two do not share droplets. Replay keeps the white sheet.
function stepGhostSpray(dt) {
  const showing = showGhost && currentGhost?.frames?.length && !ghostReplay
    && (lapActive || ghostPreviewStart || ghostUserSeeked);
  if (!showing) {
    if (ghostSpray.count) clearGhostSpray();
    return;
  }
  const world = ghostWorldAt(ghostPlaybackTimeSec(), currentGhost);
  if (!world) return;
  const tracing = lapActive || isGhostPreviewPlaying();
  const stance = foilStance(world.liftM, world.roll, world.rideM, ghostTip());
  if (tracing) {
    ghostProp.follow(dt, world.speedKmh || 0, activeRider.maxSpeed * speedConversion);
    recordedBubbles(ghostBubbles, world, stance, ghostSetup(), ghostProp);
  }
  wetRecorded(tracing ? dt : 0, world, stance,
    { trail: ghostTrail, splash: ghostSplash, throwSpray: stepGhostSprayCloud });
}

// Lay spray where the high wing tip is out of the water, and drop it once
// the rider has gone TIP_WAKE_FADE_M past it or TIP_WAKE_LIFE_S has passed.
function stepTipWake(stance, ppm) {
  if (stance.tipBreachM > 0) {
    if (!tipWakeOn) tipWakeRun++;
    tipWakeOn = true;
    const tip = tipCut(stance, pos.x, pos.y, heading, ownRide.tip, boardPitchRad)
      || offsetRight(pos.x, pos.y, heading, stance.tipSideM, ownRide.tip.aheadM);
    const prev = tipWake[tipWake.length - 1];
    if (!prev || prev.run !== tipWakeRun || Math.hypot(tip.x - prev.x, tip.y - prev.y) / ppm > 0.25) {
      tipWake.push({
        x: tip.x, y: tip.y, atM: rideOdoM, t: rideClockS, run: tipWakeRun,
        px: MAST_WAKE_PX * tipWakeScale(Math.abs(bankAngleDeg))
      });
    }
  } else {
    tipWakeOn = false;
  }
  while (tipWake.length && tipWakeFade(tipWake[0]) <= 0) tipWake.shift();
}

// The low rail, while it is on the water, leaves a line twice the mast's.
function stepRailWake(stance, ppm) {
  const foiling = shownBoardLiftM >= BOARD_LIFT_M * 0.98;
  if (foiling && railSprayGain(Math.abs(bankAngleDeg)) > 0) {
    if (!railWakeOn) railWakeRun++;
    railWakeOn = true;
    const at = offsetRight(pos.x, pos.y, heading, stance.railSideM, stance.railAheadM);
    const prev = railWake[railWake.length - 1];
    if (!prev || prev.run !== railWakeRun || Math.hypot(at.x - prev.x, at.y - prev.y) / ppm > 0.25) {
      railWake.push({
        x: at.x, y: at.y, atM: rideOdoM, t: rideClockS, run: railWakeRun,
        px: MAST_WAKE_PX * RAIL_WAKE_SCALE
      });
    }
  } else {
    railWakeOn = false;
  }
  while (railWake.length && tipWakeFade(railWake[0]) <= 0) railWake.shift();
}

// Little crests from the rail's contact, on the low side only. They fade the
// same way as the slow hull wake, and last four times as long.
function stepRailRipple(stance, speedMs) {
  const foiling = shownBoardLiftM >= BOARD_LIFT_M * 0.98;
  const gain = railSprayGain(Math.abs(bankAngleDeg));
  const prev = railRipple[railRipple.length - 1];
  if (foiling && gain > 0 && speedMs > 0.4 && (!prev || rideOdoM - prev.atM >= HULL_WAKE_STEP_M)) {
    const at = offsetRight(pos.x, pos.y, heading, stance.railSideM, stance.railAheadM);
    const depth = Math.max(0, Math.min(1, (gain - 1) / 0.75));
    railRipple.push({
      x: at.x, y: at.y, h: heading, atM: rideOdoM, t: rideClockS, v: speedMs,
      power: 0.55 + depth * 0.3,
      side: Math.sign(stance.railSideM) || 1
    });
  }
  while (railRipple.length && railRippleFade(railRipple[0]) <= 0) railRipple.shift();
}

// Off the foil the board is a hull pushing water aside. Its wake is
// strongest near hull speed and gone once the board is flying.
function wakeFade(s, budgetM) {
  return 1 - (rideOdoM - s.atM + (rideClockS - s.t) * 0.8) / budgetM;
}

function hullWakeFade(s) {
  return wakeFade(s, HULL_WAKE_FADE_M);
}

function railRippleFade(s) {
  return wakeFade(s, RAIL_RIPPLE_FADE_M);
}

function stepHullWake(foil, speedMs, ppm) {
  const power = (1 - foil) * Math.min(1, speedMs / 2.2);
  const prev = hullWake[hullWake.length - 1];
  if (power > 0.03 && (!prev || rideOdoM - prev.atM >= HULL_WAKE_STEP_M)) {
    const bow = boardMiddle(pos.x, pos.y, heading);
    hullWake.push({ x: bow.x, y: bow.y, h: heading, atM: rideOdoM, t: rideClockS, v: speedMs, power });
  }
  while (hullWake.length && hullWakeFade(hullWake[0]) <= 0) hullWake.shift();
}

function drawTipWake() {
  for (let i = 1; i < tipWake.length; i++) {
    const a = tipWake[i - 1];
    const b = tipWake[i];
    if (a.run !== b.run) continue;
    const fade = tipWakeFade(b);
    if (fade <= 0) continue;
    setWakeInk('255,255,255', WAKE_LINE_ALPHA * fade);
    strokeSlimWake(a.x, a.y, b.x, b.y, b.px || MAST_WAKE_PX * 0.5);
  }
}

function drawRailWake() {
  for (let i = 1; i < railWake.length; i++) {
    const a = railWake[i - 1];
    const b = railWake[i];
    if (a.run !== b.run) continue;
    const fade = tipWakeFade(b);
    if (fade <= 0) continue;
    setWakeInk('255,255,255', WAKE_LINE_ALPHA * fade);
    strokeSlimWake(a.x, a.y, b.x, b.y, b.px || MAST_WAKE_PX * RAIL_WAKE_SCALE);
  }
}

// A Kelvin wake: the divergent waves ride out along two arms at 19.5° from
// the track, as short feathered crests that spread sideways over time, and
// transverse crests arc across between the arms one wavelength apart.
const KELVIN_TAN = Math.tan(19.47 * Math.PI / 180);
const CREST_TURN = 55 * Math.PI / 180;
function drawDisplacementWake(samples, originM, sidesOf, transverse, fadeOf = hullWakeFade) {
  if (!samples.length) return;
  const ppm = pixelsPerMeter();
  let lastCrossing = null;
  for (const s of samples) {
    const fade = fadeOf(s);
    if (fade <= 0) continue;
    const age = rideClockS - s.t;
    const spread = originM + KELVIN_TAN * Math.max(s.v, 0.6) * age;
    const fx = Math.cos(s.h);
    const fy = Math.sin(s.h);
    const strength = Math.pow(fade, 1.4) * s.power;
    const len = Math.min(1.8, 0.35 + 0.07 * (rideOdoM - s.atM)) * ppm;
    for (const side of sidesOf(s)) {
      // Crests turn back and outward from the arm.
      const cx = -fx * Math.cos(CREST_TURN) - fy * side * Math.sin(CREST_TURN);
      const cy = -fy * Math.cos(CREST_TURN) + fx * side * Math.sin(CREST_TURN);
      for (let band = 0; band < 3; band++) {
        const off = spread * (1 - band * 0.2);
        const p = offsetRight(s.x, s.y, s.h, off * side);
        const a = strength * (0.6 - band * 0.17);
        if (a < 0.02) continue;
        setWakeInk('255,255,255', a);
        const l = len * (1 - band * 0.25);
        strokeSlimWake(p.x - cx * l * 0.5, p.y - cy * l * 0.5, p.x + cx * l * 0.5, p.y + cy * l * 0.5, 1.6);
      }
    }
    if (!transverse) continue;
    const wavelength = Math.max(1.2, 2 * Math.PI * s.v * s.v / 9.81);
    const crossing = Math.floor(s.atM / wavelength);
    if (lastCrossing !== null && crossing !== lastCrossing) {
      setWakeInk('255,255,255', strength * 0.4);
      let prev = null;
      for (let i = 0; i <= 8; i++) {
        const u = -1 + i / 4;
        const p = offsetRight(s.x, s.y, s.h, u * spread * 0.85, -u * u * spread * 0.3);
        if (prev) strokeSlimWake(prev.x, prev.y, p.x, p.y, 1.4);
        prev = p;
      }
    }
    lastCrossing = crossing;
  }
}

function drawHullWake() {
  drawDisplacementWake(hullWake, BOARD_BEAM_M / 2, () => [-1, 1], true);
}

function drawRailRipple() {
  // An edge, not a hull: the fan starts at the contact and only on the low side.
  drawDisplacementWake(railRipple, 0.05, (s) => [s.side || 1], false, railRippleFade);
}

// The part of the mast above the water, from the waterline up to the deck.
// Two crossed strips (chord and thickness) give it body from any side.
function drawMast(x, y, worldHeading, stance, color) {
  if (!(stance.deckM > 0.01)) return;
  const ppm = pixelsPerMeter();
  const fx = Math.cos(worldHeading);
  const fy = Math.sin(worldHeading);
  const rx = -fy;
  const ry = fx;
  const c = Math.cos(stance.rollRad);
  const s = Math.sin(stance.rollRad);
  const base = { ...offsetRight(x, y, worldHeading, stance.waterSideM), z: 0 };
  const top = { ...offsetRight(x, y, worldHeading, stance.deckSideM), z: stance.deckM * ppm };
  const strip = (dx, dy, dz) => [
    { x: base.x - dx, y: base.y - dy, z: base.z - dz },
    { x: base.x + dx, y: base.y + dy, z: base.z + dz },
    { x: top.x + dx, y: top.y + dy, z: top.z + dz },
    { x: top.x - dx, y: top.y - dy, z: top.z - dz }
  ];
  const chord = MAST_CHORD_M / 2 * ppm;
  const thick = MAST_THICK_M / 2 * ppm;
  const cam = viewCamera();
  ctx.save();
  ctx.fillStyle = color;
  for (const pts of [strip(fx * chord, fy * chord, 0), strip(rx * c * thick, ry * c * thick, -s * thick)]) {
    const poly = projectClipped(cam, pts);
    if (!poly) continue;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// The fallback board, drawn until the scanned model is ready.
function drawBoardOnWater(x, y, worldHeading, paint, liftM, rollRad, mastColor, rideM = RIDE_NOMINAL_M) {
  const stance = foilStance(liftM, rollRad, rideM);
  const deck = offsetRight(x, y, worldHeading, stance.deckSideM, boardAheadOfMastM());
  drawBoardShadow(deck.x, deck.y, worldHeading, stance.deckM);
  drawMast(x, y, worldHeading, stance, mastColor);
  drawBoardOnGround(deck.x, deck.y, worldHeading, paint, stance.deckM, stance.rollRad);
}

function paintGhostBoard() {
  ctx.globalAlpha *= 0.25;
  ctx.fillStyle = '#ff88ff';
  ctx.fill();
}

// Once the real-size board is only a few pixels long, a small ring fades in
// around it so the rider can still be found from 1 km or 5 km up. It is
// a locator, not a second board: the mesh is still drawn under it.
const LOCATOR_FROM_PX = 14;
const LOCATOR_FULL_PX = 6;
// From 1 km up the board and its real wake are both thinner than a pixel. The
// last stretch of the ridden line stands in for them, no ring (Antti, 23
// December 2026).
const FAR_WAKE_PX = 26;
function drawFarWake(x, y, trail) {
  const cam = viewCamera();
  const head = project(cam, x, y);
  if (!head) return;
  const ppm = pixelsPerMeter();
  const lengthPx = BOARD_LENGTH_M * ppm * cam.f / Math.max(1, head.depth);
  const a = smoothUnit((3.5 - lengthPx) / 1.5);
  if (a <= 0.01) return;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineCap = 'round';
  const alpha = ctx.globalAlpha * a;
  let last = head;
  let run = 0;
  const pts = trail.points;
  for (let i = pts.length - 1; i >= 0 && run < FAR_WAKE_PX; i--) {
    const p = project(cam, pts[i].x, pts[i].y);
    if (!p) break;
    const d = Math.hypot(p.x - last.x, p.y - last.y);
    if (d < 3 && i > 0) continue;
    const left = 1 - run / FAR_WAKE_PX;
    ctx.globalAlpha = alpha * 0.85 * left;
    ctx.lineWidth = 0.8 + 1.2 * left;
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    run += d;
    last = p;
  }
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.arc(head.x, head.y, 1.7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// The pink ghost keeps a small ring from far off.
function drawGhostLocator(x, y) {
  const cam = viewCamera();
  const p = project(cam, x, y);
  if (!p) return;
  const ppm = pixelsPerMeter();
  const lengthPx = BOARD_LENGTH_M * ppm * cam.f / Math.max(1, p.depth);
  const a = smoothUnit((LOCATOR_FROM_PX - lengthPx) / (LOCATOR_FROM_PX - LOCATOR_FULL_PX));
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha *= a * 0.7;
  ctx.beginPath();
  ctx.arc(p.x, p.y, 7, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ff88ff';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = '#ff88ff';
  ctx.fill();
  ctx.restore();
}

// The scanned efoil, at real size, in every view. The flat outline is only
// the stand-in while the model loads.
// The water's slope under a board, along world x and y. Never over 45°: on a
// wall steeper than that the surface bends away within the board's length.
function waterTilt(x, y, heading) {
  if (!(sea.up > 0)) return null;
  const a = seaSlope(x, y, heading);
  const b = seaSlope(x, y, heading + Math.PI / 2);
  const c = Math.cos(heading);
  const n = Math.sin(heading);
  const k = 1 / Math.max(1, Math.hypot(a, b));
  return { x: (a * c - b * n) * k, y: (a * n + b * c) * k };
}

/**
 * The rider's board as it lies in space: its axes, where its wing is, and the
 * plane of the water it stands in, which on a wall is anything but level.
 */
function ownCraft(stance, x, y) {
  const c = craftPose;
  const off = wingOffWater(x, y);
  // In the air and in a crash the mast hangs from the board, whatever the
  // rider leans; on the water a board off its foil lies on its low side.
  const thrown = waveRide.busy();
  const low = 1 - Math.min(1, shownBoardLiftM / BOARD_LIFT_M);
  const wing = craftWing(c.ax, c.hang,
    stance.wingZM - (thrown ? MAST_M * (1 - Math.cos(stance.rollRad)) * low : 0),
    thrown ? 0 : stance.deckSideM - MAST_M * Math.sin(stance.rollRad));
  wing[2] += off;
  const gap = waveRide.state.at ? Math.min(waveRide.state.gap, 9) : 0;
  const wall = !waveRide.busy() && waveRide.state.at;
  return {
    axes: c.ax, wingAt: wing,
    ...(wall ? { water: { n: c.n, at: c.n.map((v, i) => -v * gap + (i === 2 ? off : 0)) } } : null),
    // Straight down through level water is the only way it is seen through.
    ...(wall && c.n[2] < 0.75 ? { clear: 0 } : null)
  };
}

function drawCraft(...args) {
  const craft = layCraft(...args);
  finishCraft(craft, drawChaseBoards(ctx, viewCamera(), [craft.pose], pixelsPerMeter(), hullsShown));
}

// `skin` is the colour's picture (boards.js), and the rider's own without. `mate` is
// one board of several replayed together.
function layCraft(x, y, heading, liftM, rollRad, ghost, showSpray, rideM = RIDE_NOMINAL_M, pitchRad = 0, setup = boardState.setup, skin = undefined, mate = null) {
  const stance = foilStance(liftM, rollRad, rideM);
  const ppm = pixelsPerMeter();
  const cos = Math.cos(stance.rollRad);
  const sin = Math.sin(stance.rollRad);
  // The mast stands square to the water, so on a wave face the board leans
  // out from it. Behind the lip it shows faintly through the water.
  const wave = surfUnder(x, y);
  // In a timed lap too, or the board snaps to another pose at the line.
  const own = !ghost && craftPose.on && !ghostReplaySample;
  const off = own ? wingOffWater(x, y) : 0;
  let waveRoll = 0;
  let through = 1;
  if (wave) {
    const p = sea.surf.place;
    const c = Math.cos(heading);
    const n = Math.sin(heading);
    waveRoll = own ? 0 : -0.7 * Math.atan(own ? -wingSea.side : wave.in * (c * p.dy - n * p.dx) + wave.across * (n * p.dy + c * p.dx));
    through = !underWater() && surfHides(x, y, wave) ? 0.3 : 1;
  }
  const wet = underWater();
  // Each board has its own trail. The rider's own board, parked in a replay, has none.
  const air = mate ? mate.bubbles : ghost ? ghostBubbles : (showSpray == null || showSpray) ? bubbles : null;
  const pose = {
    x,
    y,
    heading,
    roll: stance.rollRad + waveRoll,
    // A foil flies along the face of a wave, so the board tilts with it.
    pitch: pitchRad + (own ? Math.atan(wingSea.ahead) : sea.up > 0 ? Math.atan(seaSlope(x, y, heading)) : 0),
    wingSideM: stance.deckSideM - MAST_M * sin,
    wingZM: stance.deckM - MAST_M * cos + off,
    alpha: (ghost ? 0.72 : 1) * through * (mate ? mate.world.alpha : 1),
    tilt: waterTilt(x, y, heading),
    ...(own ? ownCraft(stance, x, y) : null),
    // Motor and wing under the surface, as far as the water there lets one see.
    clear: wet ? 0 : sunkShown(x, y),
    sight: clarity(lastScape),
    // From under the surface nothing is mirrored on top of it.
    mirror: !(dive.eye && dive.eye.depth > 0),
    ghost: !!ghost,
    setup,
    skin,
    prop: mate ? mate.prop : ghost || (ghostReplay && ghostReplaySample && showSpray) ? ghostProp : ownProp,
    ...(wet ? { under: boardUnder(air, x, y) } : null),
    ...(mate ? { cloud: mate.cloud } : null),
    spray: !wet && (showSpray == null ? !ghost : !!showSpray)
  };
  return { pose, stance, off, own, ghost, liftM, rollRad, rideM, trail: mate ? mate.trail : riderTrail };
}

// From further off than this nobody makes out a wing in the water.
const SUNK_SEEN_M = [22, 40];
function sunkShown(x, y) {
  if (SKIP_WATER || !seaShown()) return 0;
  const cam = viewCamera();
  const away = Math.hypot(x - cam.eyeX, y - cam.eyeY, cam.eyeZ) / pixelsPerMeter();
  return clarity(lastScape).show * (1 - smoothUnit((away - SUNK_SEEN_M[0]) / (SUNK_SEEN_M[1] - SUNK_SEEN_M[0])));
}

// What goes over a board once it is drawn: its shadow, and what stands for it from high up.
function finishCraft({ pose, stance, off, own, ghost, liftM, rollRad, rideM, trail }, mesh) {
  const { x, y, heading } = pose;
  const ppm = pixelsPerMeter();
  if (mesh) {
    if (!ghost && !underWater()) {
      const deck = offsetRight(x, y, heading, stance.deckSideM, boardAheadOfMastM());
      // Level with the water there is no looking down on a shadow.
      const over = viewCamera().eyeZ / ppm - seaHeight(deck.x, deck.y);
      if (over > 0.7 && (!own || shadeUnder())) drawBoardShadow(deck.x, deck.y, heading, stance.deckM + off);
    }
  } else {
    drawBoardOnWater(
      x, y, heading,
      ghost ? paintGhostBoard : fillRiderBoard,
      liftM, rollRad,
      ghost ? 'rgba(255,136,255,0.25)' : '#1a1d22',
      rideM
    );
  }
  if (underWater()) return;
  if (ghost) drawGhostLocator(x, y);
  else drawFarWake(x, y, trail);
}

/** True when the wave stands between the eye and a board. */
function surfHides(x, y, wave) {
  const cam = viewCamera();
  const { place: p, waves } = sea.surf;
  const z0 = wave.h + 0.4;
  const eyeM = cam.eyeZ / p.ppm;
  const behind = (cam.eyeX - x) * p.dx + (cam.eyeY - y) * p.dy;
  if (wave.cover > 0.5 && behind > wave.waveM * p.ppm) return true;
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    const hit = surfAt(p, waves, x + (cam.eyeX - x) * t, y + (cam.eyeY - y) * t, surfHit);
    if (hit && hit.h > z0 + (eyeM - z0) * t + 0.25) return true;
  }
  return false;
}

// Under water nobody sees further than this, and every board fills the picture.
const CAST_TAGS = 6;
const CAST_SEEN_WET_M = 45;

function drawCast() {
  syncGhostTimelineUi();
  if (!ghostReplaySample && !refreshGhostReplaySample()) return;
  const cam = viewCamera();
  const wet = underWater();
  const away = m => Math.hypot(m.world.x - cam.eyeX, m.world.y - cam.eyeY);
  // Far to near, the one with the camera last.
  const seen = cast.mates
    .filter(m => m.world && m.world.alpha > 0.01 && (!wet || m === cast.on || away(m) < CAST_SEEN_WET_M * pixelsPerMeter() || trailInView(m.bubbles)))
    .sort((a, b) => away(b) - away(a));
  const crafts = seen.map(m => {
    const w = m.world;
    return layCraft(w.x, w.y, w.heading, w.liftM, w.roll, false, !!m.cloud, w.rideM, w.pitchRad,
      m.ghost.setup || STANDARD_SETUP, ghostSkin(m.ghost), m);
  });
  if (crafts.length) {
    const mesh = drawChaseBoards(ctx, cam, crafts.map(c => c.pose), pixelsPerMeter(), hullsShown);
    for (const c of crafts) finishCraft(c, mesh);
  }
  if (!(boardState.showLabel || photo) || wet) return;
  const tags = [];
  for (const m of seen) {
    const tag = nameTagAt(m.tag, m.world, marksOf(m.ghost));
    if (tag && tag.x < canvas.width && tag.x + tag.w > 0) tags.push({ ...tag, alpha: m.world.alpha, on: m === cast.on });
  }
  const base = ctx.globalAlpha;
  // Only the nearest few, or a full field stacks up to the sky.
  for (const t of stackTags(tags.slice(-CAST_TAGS), (TAG_H + 2) * (photo ? PHOTO_TAG : 1))) {
    ctx.globalAlpha = base * t.alpha;
    drawNameTag(t, t.on ? '#7fd4ff' : 'rgba(255,255,255,0.6)');
  }
  ctx.globalAlpha = base;
}

function drawRacer() {
  drawCraft(pos.x, pos.y, heading, shownBoardLiftM, bankAngleDeg * Math.PI / 180, false, !ghostReplay, rideHeightM, boardPitchRad);
}

// In replay the solid lap is the board the camera is on, so it paints last.
function drawBoards() {
  if (ghostReplay) {
    // Among several riders one's own parked board would pass for another.
    if (!cast) drawRacer();
    drawGhostFrame();
  } else {
    drawGhostFrame();
    drawRacer();
  }
}

// traceBoard's outline as points, for drawing it in true perspective.
const BOARD_OUTLINE = (() => {
  const pts = [[0, 13]];
  const cubic = (p1, p2, p3, n = 10) => {
    const p0 = pts[pts.length - 1];
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      pts.push([0, 1].map(k =>
        u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]));
    }
  };
  const quad = (p1, p2, n = 5) => {
    const p0 = pts[pts.length - 1];
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const u = 1 - t;
      pts.push([0, 1].map(k => u * u * p0[k] + 2 * u * t * p1[k] + t * t * p2[k]));
    }
  };
  cubic([2.2, 11.4], [3.6, 7.4], [4.15, 3.4]);
  cubic([4.55, -0.4], [4.15, -5.4], [3.15, -9]);
  quad([2.55, -11.5], [1.9, -12.35]);
  pts.push([-1.9, -12.35]);
  quad([-2.55, -11.5], [-3.15, -9]);
  cubic([-4.15, -5.4], [-4.55, -0.4], [-4.15, 3.4]);
  cubic([-3.6, 7.4], [-2.2, 11.4], [0, 13]);
  pts.pop();
  return pts;
})();

// Nose-to-tail and beam of the painted outline, in its local units.
const BOARD_NOSE = 13;
const BOARD_TAIL = -12.35;
const BOARD_HALF_BEAM = 4.55;
// The Laird 5'2 is 1.575 m × 0.59 m, drawn at that size in every view.
const BOARD_LENGTH_M = 1.575;
const BOARD_BEAM_M = BOARD_HALF_BEAM_REAL_M * 2;

// Lay the outline on the water. `liftM` is height above the water, `rollRad` leans the
// right rail down when positive (same sign as the rider's bank angle).
// Every outline point is projected and the outline is cut at the near plane,
// so the board stays right with the camera on top of it. `paint` fills or
// strokes the current path in screen space and gets the projected nose,
// tail and beam.
function drawBoardOnGround(x, y, worldHeading, paint, liftM = 0, rollRad = 0) {
  const ppm = pixelsPerMeter();
  const len = BOARD_NOSE - BOARD_TAIL;
  const along = (BOARD_LENGTH_M / len) * ppm;
  const across = (BOARD_BEAM_M / (BOARD_HALF_BEAM * 2)) * ppm;
  const fx = Math.cos(worldHeading);
  const fy = Math.sin(worldHeading);
  const rx = -fy;
  const ry = fx;
  const z = (liftM > 0 ? liftM : 0) * ppm;
  const dip = Math.sin(rollRad) * across;
  const at = (lx, ly) => ({
    x: x + fx * ly * along + rx * lx * across,
    y: y + fy * ly * along + ry * lx * across,
    z: z - dip * lx
  });
  const cam = viewCamera();
  const poly = projectClipped(cam, BOARD_OUTLINE.map(([lx, ly]) => at(lx, ly)));
  if (!poly) return;
  const pt = (lx, ly) => {
    const p = at(lx, ly);
    return projectHeight(cam, p.x, p.y, p.z);
  };
  const nose = pt(0, BOARD_NOSE);
  const tail = pt(0, BOARD_TAIL);
  const left = pt(-BOARD_HALF_BEAM, 0);
  const right = pt(BOARD_HALF_BEAM, 0);
  const beamPx = left && right ? Math.hypot(right.x - left.x, right.y - left.y) : 40;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
  paint({ nose, tail, beamPx });
  ctx.restore();
}

function drawBoardShadow(x, y, worldHeading, liftM) {
  if (!(liftM > 0.04)) return;
  const ppm = pixelsPerMeter();
  const fx = Math.cos(worldHeading);
  const fy = Math.sin(worldHeading);
  const rx = -fy;
  const ry = fx;
  const halfL = BOARD_LENGTH_M * 0.62 * ppm;
  const halfB = BOARD_BEAM_M * 0.85 * ppm;
  const o = projectWorld(x, y);
  const n = projectWorld(x + fx * halfL, y + fy * halfL);
  const s = projectWorld(x + rx * halfB, y + ry * halfB);
  if (!o || !n || !s) return;
  const rise = Math.min(1, liftM / BOARD_LIFT_M);
  ctx.save();
  // No ctx.filter blur: Safari on iOS runs a canvas filter as an extra pass
  // over the whole canvas, every frame, for every lifted board. The radial
  // gradient already fades to nothing at the rim.
  clipBehindBuoys(x, y, BOARD_LENGTH_M);
  ctx.translate(o.x, o.y);
  ctx.transform(s.x - o.x, s.y - o.y, n.x - o.x, n.y - o.y, 0, 0);
  const g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1);
  g.addColorStop(0, `rgba(0,0,0,${(0.32 * rise).toFixed(3)})`);
  g.addColorStop(0.45, `rgba(0,0,0,${(0.14 * rise).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// `screen` has the projected nose, tail and beam, and the path is already
// in pixels.
function fillRiderBoard(screen) {
  ctx.fillStyle = colourById(boardState.colour).color;
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  // The outline stays a hairline, and never eats a board that is only a few
  // pixels wide.
  ctx.lineWidth = Math.min(1.5, screen.beamPx * 0.16);
  ctx.stroke();
}

// --- Ideal Line Toggle ---
function loadIdealLineForCurrentTrack() {
  const trackKey = currentTrackKey;
  
  // Reset ideal line data
  idealLineData = null;
  
  // If this track doesn't have an ideal line, don't try to load it
  if (!trackConfigs[trackKey]?.hasIdealLine) {
      return;
    }
  
  // Create a unique filename based on the track
  const filename = `${trackKey}_idealline.json`;
  
  // Try to load from localStorage first
  const storedData = localStorage.getItem(filename);
  if (storedData) {
    try {
      const data = JSON.parse(storedData);
    idealLineData = data;
      // Ideal line loaded from localStorage
      return;
    } catch (e) {
      // If there's an error parsing the data, proceed to load from server
    }
  }
  
  // Load from server
  fetch(`ideallines/${filename}`)
    .then(response => {
      if (!response.ok) {
        throw new Error(`Failed to load ideal line: ${response.status}`);
      }
      return response.json();
    })
    .then(data => {
      idealLineData = data;
      // Store in localStorage for future use
      localStorage.setItem(filename, JSON.stringify(data));
      // Ideal line loaded from server
    })
    .catch(error => {
      console.warn('Error loading ideal line:', error);
    });
}

function polylineLength(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return total;
}

function polylinePointAt(pts, dist) {
  if (!pts || !pts.length) return null;
  if (pts.length === 1 || dist <= 0) {
    const h = pts.length > 1
      ? Math.atan2(pts[1].y - pts[0].y, pts[1].x - pts[0].x)
      : 0;
    return { x: pts[0].x, y: pts[0].y, heading: h };
  }
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    const len = Math.hypot(dx, dy);
    if (acc + len >= dist) {
      const t = (dist - acc) / (len || 1);
      return {
        x: pts[i - 1].x + dx * t,
        y: pts[i - 1].y + dy * t,
        heading: Math.atan2(dy, dx)
      };
    }
    acc += len;
  }
  const n = pts.length;
  return {
    x: pts[n - 1].x,
    y: pts[n - 1].y,
    heading: Math.atan2(pts[n - 1].y - pts[n - 2].y, pts[n - 1].x - pts[n - 2].x)
  };
}

// Whether the whole line is on screen in the camera as it is now, tilted
// or not, with a margin round the edge.
// The stored line is a thinned path. Draw and follow a curve through it
// so a buoy lap stays round without saving extra points. The curve is kept
// until the points or the track's scale change.
const racingLinePathCache = new WeakMap();
function racingLinePixelPath(points) {
  if (!points || points.length < 2) return [];
  const key = `${currentTrackKey}|${pixelsPerMeter()}`;
  const hit = racingLinePathCache.get(points);
  if (hit && hit.key === key) return hit.pts;
  const pts = sampleCentripetalPolyline(points, 1).map(p => trackMetersToPixel(p.x, p.y));
  racingLinePathCache.set(points, { key, pts });
  return pts;
}

function strokePolylineUntil(pts, untilLen) {
  if (pts.length < 2 || untilLen <= 0) return 0;
  const base = ctx.lineWidth;
  const buckets = new Map();
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const len = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    let x2 = pts[i].x;
    let y2 = pts[i].y;
    let drawLen = len;
    if (acc + len > untilLen) {
      const t = (untilLen - acc) / (len || 1);
      x2 = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t;
      y2 = pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t;
      drawLen = untilLen - acc;
    }
    addWorldLineSegment(buckets, base, pts[i - 1].x, pts[i - 1].y, x2, y2);
    acc += drawLen;
    if (acc >= untilLen - 1e-6) break;
  }
  strokeWorldLineBuckets(buckets, base);
  return acc;
}

// A racing line is hundreds of segments, each as wide as perspective makes
// it there. Stroking them one by one was hundreds of strokes a frame on the
// iPhone. Segments within 8% of the same width share one path instead.
function addWorldLineSegment(buckets, base, x1, y1, x2, y2) {
  if (!WAKE_BATCHING) {
    strokeWorldLine(x1, y1, x2, y2);
    return;
  }
  const seg = projectGroundSegment(x1, y1, x2, y2);
  if (!seg) return;
  const [a, b] = seg;
  const depth = Math.max(1, (a.depth + b.depth) * 0.5);
  const w = Math.max(0.05, base * perspectiveFactor(depth));
  const q = Math.round(Math.log(w) / Math.log(1.08));
  let bucket = buckets.get(q);
  if (!bucket) {
    bucket = { w: 1.08 ** q, path: new Path2D(), lx: NaN, ly: NaN };
    buckets.set(q, bucket);
  }
  if (!(Math.abs(bucket.lx - a.x) <= 0.01 && Math.abs(bucket.ly - a.y) <= 0.01)) bucket.path.moveTo(a.x, a.y);
  bucket.path.lineTo(b.x, b.y);
  bucket.lx = b.x;
  bucket.ly = b.y;
}

function strokeWorldLineBuckets(buckets, base) {
  for (const bucket of buckets.values()) {
    ctx.lineWidth = bucket.w;
    ctx.stroke(bucket.path);
  }
  ctx.lineWidth = base;
}

function drawRacingLineArrowhead(x, y, angle, size) {
  // A triangle on the water, so perspective lays it flat and the tip
  // follows the line. Far out it holds `size` pixels from tip to tail.
  const ppm = pixelsPerMeter();
  const g = Math.max(1, groundFloorPx(x, y, size * 1.6) / (3.7 * ppm));
  const tip = 2.4 * ppm * g;
  const back = 1.3 * ppm * g;
  const half = 1.05 * ppm * g;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const poly = projectClipped(viewCamera(), [
    { x: x + c * tip, y: y + s * tip },
    { x: x - c * back - s * half, y: y - s * back + c * half },
    { x: x - c * back + s * half, y: y - s * back - c * half }
  ]);
  if (!poly) return;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
  ctx.closePath();
  ctx.fill();
}

function drawOneRacingLine(line, color, progress) {
  const pts = racingLinePixelPath(line.points);
  if (pts.length < 2) return;
  const total = polylineLength(pts);
  const until = total * Math.max(0, Math.min(1, progress));
  if (until <= 0.5) return;

  const m = worldMarkerScale();
  ctx.save();
  ctx.strokeStyle = color;
  ctx.globalAlpha *= 0.75;
  ctx.lineWidth = 3 * m;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  strokePolylineUntil(pts, until);
  ctx.restore();
  ctx.save();
  ctx.fillStyle = color;

  let distAlong = 0;
  const arrowSpacing = 48 * m;
  for (let j = 1; j < pts.length; j++) {
    const a = pts[j - 1];
    const b = pts[j];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    let d = arrowSpacing - (distAlong % arrowSpacing);
    while (d <= segLen && distAlong + d <= until) {
      const t = d / segLen;
      drawRacingLineArrowhead(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, ang, 8);
      d += arrowSpacing;
    }
    distAlong += segLen;
    if (distAlong >= until) break;
  }
  ctx.restore();
}

function drawTrackRacingLines(intro) {
  // On the flight the line is traced, over the rest of it drawn faintly.
  if (courseTour) {
    const { line, plan, s } = courseTour;
    const color = line.color || RACING_LINE_COLORS[0];
    withDrawAlpha(TOUR_REST_ALPHA, () => drawOneRacingLine(line, color, 1));
    drawOneRacingLine(line, color, plan.progress(s));
    return;
  }
  if (!showRacingLines) return;
  const alpha = intro ? intro.markers * (tourWanted ? TOUR_REST_ALPHA : 1) : 1;
  if (alpha <= 0.001) return;
  withDrawAlpha(alpha, () => coursePath(currentTrack).forEach((line, i) => {
    if (line.visible === false || !line.points || line.points.length < 2) return;
    const color = line.color || RACING_LINE_COLORS[i % RACING_LINE_COLORS.length];
    drawOneRacingLine(line, color, 1);
  }));
}

function drawIdealLine() {
  if (!showIdealLine) return;
  if (!idealLineData || !idealLineData.frames) return;

  if (idealLineData.trackKey && idealLineData.trackKey !== currentTrackKey) {
    return;
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(0, 255, 255, 0.5)';
  ctx.lineWidth   = worldMarkerScale();
  const pts = [];
  for (let i = 0; i < idealLineData.frames.length; i++) {
    const frame = idealLineData.frames[i];
    pts.push(trackMetersToPixel(frame.x, frame.y));
  }
  if (pts.length >= 2) strokePolylineUntil(pts, Infinity);
  ctx.restore();
}

// --- Main Game Loop ---
let lastTimestamp = 0;
let gamePaused = false;

// Frame meter for finding slow frames on a phone: add ?perf to the address.
// It shows frames per second, the worst frame, and the main-thread time of
// each part of the frame. Switches that leave one suspect out, for A/B on
// the device itself: batch=0 (one stroke per wake segment, as before the
// batching), wake=0 (no wake), shore=0 (no city mesh), decode=0 (tiles
// drawn without decoding them first).
const PERF_ARGS = new URLSearchParams(location.search);
const PERF_ON = PERF_ARGS.has('perf');
const SKIP_WAKE = PERF_ARGS.get('wake') === '0';
const SKIP_SHORE = PERF_ARGS.get('shore') === '0';
// The satellite photo instead of real water and far hills, for comparison.
const SKIP_WATER = PERF_ARGS.get('water') === '0';
// shore=copy copies the city into the game canvas as before, for A/B.
const SHORE_COPY = PERF_ARGS.get('shore') === 'copy';
let shoreLayerShown = false;
const perf = PERF_ON ? { sec: {}, frames: 0, worst: 0, last: 0, mark: 0, since: performance.now(), el: null } : null;

function perfFrameStart() {
  if (!perf) return;
  const t = performance.now();
  if (perf.last) perf.worst = Math.max(perf.worst, t - perf.last);
  perf.last = t;
  perf.mark = t;
  perf.frames++;
}

function perfMark(name) {
  if (!perf) return;
  const t = performance.now();
  perf.sec[name] = (perf.sec[name] || 0) + t - perf.mark;
  perf.mark = t;
}

function perfShow() {
  if (!perf) return;
  const now = performance.now();
  const span = now - perf.since;
  if (span < 1000) return;
  if (!perf.el) {
    perf.el = document.createElement('div');
    perf.el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;pointer-events:none;' +
      'font:11px/1.35 ui-monospace,Menlo,monospace;color:#9ff;background:rgba(0,0,0,0.6);padding:4px 6px;border-radius:4px;white-space:pre-wrap;max-width:calc(100vw - 24px)';
    document.body.appendChild(perf.el);
  }
  const n = Math.max(1, perf.frames);
  const parts = Object.entries(perf.sec).map(([k, v]) => `${k} ${(v / n).toFixed(1)}`).join('  ');
  const flags = [WAKE_BATCHING ? '' : 'batch=0', SKIP_WAKE ? 'wake=0' : '', SKIP_SHORE ? 'shore=0' : '', SHORE_COPY ? 'shore=copy' : '', DECODE_TILES ? '' : 'decode=0', RINGS_2D ? 'rings=2d' : '', READ_WAVES ? 'readback' : ''].filter(Boolean).join(' ');
  // refl: the share of frames whose board reflection rippled with the waves.
  const refl = `  refl ${Math.round(100 * (perf.refl || 0) / n)}%`;
  perf.el.textContent = `${(n * 1000 / span).toFixed(0)} fps  worst ${perf.worst.toFixed(0)} ms  ${canvas.width}x${canvas.height}${flags ? '  ' + flags : ''}${refl}\nms/frame: ${parts}`;
  perf.sec = {};
  perf.refl = 0;
  perf.frames = 0;
  perf.worst = 0;
  perf.since = now;
}

// The links and the meter are hidden while the page loads (body.starting).
// They come in with the first picture of the ride or the map, when they work.
function showControls() {
  const { classList } = document.body;
  if (!classList.contains('starting')) return;
  classList.replace('starting', 'arriving');
  setTimeout(() => classList.remove('arriving'), 900);
}

function gameLoop(timestamp) {
  frameClockMs = timestamp;
  perfFrameStart();
  if (pictureBoxChanged && !photo) {
    pictureBoxChanged = false;
    resizeCanvas();
  }
  promoteFreshTiles();
  // The ride step that hides the menu does not run while paused or on the
  // globe, so bring the menu back here.
  if ((gamePaused || rideSimPaused || atlas.open) && document.body.classList.contains('hud-riding')) {
    document.body.classList.remove('hud-riding');
  }
  if (gamePaused || (startHold && !atlas.open)) {
    AudioManager.step(1 / 60, false);
    requestAnimationFrame(gameLoop);
    return;
  }
  showControls();

  if (!lastTimestamp) lastTimestamp = timestamp;
  let dt = (timestamp - lastTimestamp) / 1000;
  lastTimestamp = timestamp;
  if (dt > 0.1) {
    // The camera and the water move on by a tenth at most, so a replay waits
    // too, or its board would leap ahead of them.
    if (ghostReplay && !lapActive && ghostPreviewStart) ghostPreviewStart += (dt - 0.1) * 1000;
    dt = 0.1;
  }
  stepWaterClock(dt, timeStandsStill());
  // Carry the same capped frame clock through the handoff to the board.
  // A slow frame or background tab mustn't skip a stretch of the intro.
  const flight = atlas.anim?.flight ?? camFlight;
  if (flight?.introMs != null && !document.hidden) flight.introMs += dt * 1000;
  if (firstRide || flight?.introMs != null || guideStage) {
    const stage = rideGuideStage(!!firstRide, flight?.introMs, soundCheckDone());
    if (stage !== guideStage) {
      guideStage = stage;
      if (stage) rideGuide.dataset.stage = stage;
      rideGuide.classList.toggle('open', !!stage);
    }
  }
  const pads = navigator.getGamepads?.() || [];
  pollPadButtons(dt, pads);
  stepPadCamera(dt, pads);
  stepTouchCamera(dt);

  const settleReveal = (rideOverlayPending && rideOverlayTo > rideOverlayFrom) || rideIntroPending;
  stepRideOverlay(timestamp);
  stepRideIntro(timestamp);

  if (atlas.open) {
    setGroundVisible(false);
    hideChaseShoreLayer();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    stepAtlas(timestamp);
    syncTouchControls();
    if (atlas.open) {
      AudioManager.step(dt, false);
      const mapDrawn = boardSetup.covers || signIn.covers || drawAtlas();
      if (boardSetup.open) showBoardSetup(dt, pads);
      if (signIn.open) signIn.cover(pictureLayers());
      if (highScoreManager.wantsPicture) highScoreManager.cover(pictureLayers());
      if (firstRide) stepFirstRide(mapDrawn);
      requestAnimationFrame(gameLoop);
      return;
    }
    // Same frame as the dive/pull-out landing: start the sequenced intro
    // before drawing ride overlays, or the full racing line pops for a frame.
    stepRideIntro(timestamp);
  }

  rideIntroFrame = getRideIntro(timestamp, rideSimPaused ? 0 : dt);
  if (rideIntroFrame) setRideHudOpacity(rideIntroFrame.hud);

  if (!settleReveal && !rideSimPaused) {
    const replaying = ghostReplay && !lapActive;
    if (replaying) stepReplaySpray(isGhostPreviewPlaying() ? dt : 0);
    update(dt);
    // After the board has moved, or the water it throws starts a frame's ride
    // behind the mast.
    if (replaying) {
      stepGhostSpray(dt);
    } else {
      wakeTrail.push({ ...wakeOrigin(), foil: Math.min(1, shownBoardLiftM / BOARD_LIFT_M) });
      stepOwnProp(dt);
      stepWakes(dt);
      stepGhostSpray(dt);
      const targetWakeLength = (speed / activeRider.maxSpeed) * 200;
      while (wakeTrail.length > 1 && totalTrailDistance(wakeTrail) > targetWakeLength) {
        wakeTrail.shift();
      }
    }
  } else if (rideIntroFrame || camFlight || padMenu.open) {
    // Leaving a lap pauses the simulation, but the camera must still rise.
    updateFollowCamera(dt);
  }
  stepSea(dt);
  stepDive(dt);
  stepReplayTalk();
  AudioManager.step(dt, !atlas.open && !rideSimPaused && !shareReplay.open);
  syncCameraPanel();
  syncSwellPanel();
  stepWaveNow();
  perfMark('sim');
  if (boardSetup.covers || signIn.covers || (shareReplay.covers && !photo)) {
    if (boardSetup.open) showBoardSetup(dt, pads);
    requestAnimationFrame(gameLoop);
    return;
  }
  if (atlas.open) {
    setGroundVisible(false);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawAtlas();
    hideChaseShoreLayer();
    requestAnimationFrame(gameLoop);
    return;
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  shoreLayerShown = false;
  const intro = rideIntroFrame;
  const reveal = rideOverlay;
  // The wash is light in the ride, and the globe's own from high up.
  const wash = intro ? intro.gates : reveal;
  const near = seaShown() ? rideSceneAmount() : 0;
  const overlay = (0.32 + 0.10 * wash) * (1 - near) + (0.06 + 0.06 * wash) * near;
  // The tilted view gets a sky, and the ground shader lays the wash itself,
  // under the haze.
  // One camera for every view: chase, race zoom and the overviews are only
  // different poses of it, so the ground is always the same renderer.
  setGroundVisible(true);
  const air = drawChaseGround(seaShown() ? overlay : null);
  perfMark('ground');
  syncTouchControls();
  if (seaShown()) {
    if (!air) {
      ctx.fillStyle = `rgba(6,14,20,${overlay})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
  } else {
    drawChaseHorizonFade();
  }

  const split = lensSplit();
  // Is anything of the world over the water in the picture?
  const over = split || !underWater();
  if (hasGeo(currentTrack) && geoCanvasTransform && over) {
    const camNow = viewCamera();
    const shoreFrame = {
      geo: currentTrack.geo,
      ppm: pixelsPerMeter(),
      focus: pixelToTrackMeters(camNow.lx, camNow.ly),
      project: trackMetersToPixel
    };
    shoreFrame.tiles = chaseTileBlits;
    // The city takes the same wash and haze as the ground under it.
    shoreFrame.air = air ? { dim: air.dim, thin: air.thin } : { dim: 0.32, thin: 0 };
    // Chase, race zoom, and the overhead views. The mesh has to be in the
    // wide camera too, or the city looks like it stops at the beach.
    // Above a couple of km it is only coarse tiles that cut the water badly,
    // and the globe the camera climbs into has no mesh at all, so it fades
    // out between SHORE_FADE_FROM_M and SHORE_FADE_TO_M of eye height.
    const eyeM = camNow.D * camNow.cp / pixelsPerMeter();
    const shoreA = 1 - smoothUnit((eyeM - SHORE_FADE_FROM_M) / (SHORE_FADE_TO_M - SHORE_FADE_FROM_M));
    // The city is a layer over the ground, so it would show through a wave.
    if (shoreA > 0.01 && !SKIP_SHORE && !sea.surf) {
      ctx.save();
      ctx.globalAlpha *= shoreA;
      shoreFrame.layer = !SHORE_COPY;
      shoreFrame.alpha = shoreA;
      shoreFrame.clip = split ? lensOutline(true) : null;
      shoreLayerShown = drawChaseShore(ctx, camNow, shoreFrame);
      ctx.restore();
    }
    if (!air) drawChaseHorizonFade();
  }
  if (air && over) eachLensSide(() => { if (!underWater()) drawSkyScrim(); });
  if (!shoreLayerShown) hideChaseShoreLayer();
  perfMark('city');

  if (intro) {
    ctx.save();
    eachLensSide(() => {
      if (!underWater()) {
        drawTrackRacingLines(intro);
        withDrawAlpha(intro.rider, drawWake);
        drawTrack(intro);
      }
      withDrawAlpha(intro.rider, drawBoards);
    });
    drawLensRim();
    ctx.restore();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    withDrawAlpha(intro.hud, () => {
      drawTelemetry();
      drawZoomHint();
    });
  } else if (reveal > 0.001) {
    ctx.save();
    ctx.globalAlpha *= reveal;
    // From under the surface nothing that lies on it is drawn over the picture.
    eachLensSide(() => {
      if (!underWater()) {
        drawIdealLine();
        drawTrackRacingLines();
        perfMark('lines');
        // It lies on the water, so the buoys stand before it.
        drawWake();
        perfMark('wake');
        drawTrack();
      } else drawBuoysFromBelow();
      perfMark('lines');
      drawBoards();
      perfMark('boards');
    });
    drawLensRim();
    ctx.restore();

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawWetLens();
    perfMark('lens');
    ctx.save();
    ctx.globalAlpha *= reveal;
    drawTelemetry();
    drawZoomHint();
    ctx.restore();
  }
  perfMark('hud');
  perfShow();
  if (boardSetup.open) showBoardSetup(dt, pads);
  if (highScoreManager.wantsPicture) highScoreManager.cover(pictureLayers());
  if (shareReplay.open) stepPhoto();
  if (signIn.open) signIn.cover(pictureLayers());

  requestAnimationFrame(gameLoop);
}

/** The canvases of the frame just drawn, the lowest first (backdrop.js). */
function pictureLayers() {
  if (atlas.open) return [canvas];
  const city = shoreLayerShown && document.getElementById('shoreCanvas');
  if (!city) return [groundCanvas, canvas];
  if (!city.style.clipPath) return [groundCanvas, city, canvas];
  const cut = document.createElement('canvas');
  cut.width = canvas.width;
  cut.height = canvas.height;
  drawCityCut(cut.getContext('2d'), city, cut.width, cut.height);
  return [groundCanvas, cut, canvas];
}

/** The page cuts the city along the waterline, so a copy of it has to be cut as well. */
function drawCityCut(c, city, w, h) {
  c.save();
  c.scale(w / canvas.width, h / canvas.height);
  c.beginPath();
  lensOutline(true).forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
  c.clip();
  c.drawImage(city, 0, 0, canvas.width, canvas.height);
  c.restore();
}

/**
 * The same picture painted small, for the water on the lens. That is wanted every
 * frame, and a new canvas of the whole screen each time made the iPad stutter
 * whenever the camera passed the surface (Antti, 1 January 2027).
 */
function paintPicture(c, w, h) {
  const city = shoreLayerShown && document.getElementById('shoreCanvas');
  c.drawImage(groundCanvas, 0, 0, w, h);
  if (city && city.width) {
    if (city.style.clipPath) drawCityCut(c, city, w, h);
    else c.drawImage(city, 0, 0, w, h);
  }
  c.drawImage(canvas, 0, 0, w, h);
}

// Drawn after the game, whose picture it takes to stand in front of.
function showBoardSetup(dt, pads) {
  if (!boardSetup.covers) boardSetup.cover(pictureLayers());
  for (const pad of pads) {
    if (!pad?.connected) continue;
    const dead = v => Math.abs(v || 0) < 0.12 ? 0 : v;
    const x = dead(pad.axes[2]) || dead(pad.axes[0]);
    const y = dead(pad.axes[3]) || dead(pad.axes[1]);
    if (x || y) boardSetup.turn(-x * 420 * dt, y * 300 * dt);
    const pull = (pad.buttons[7]?.value || 0) - (pad.buttons[6]?.value || 0);
    if (Math.abs(pull) > 0.05) boardSetup.zoom(Math.exp(pull * dt));
  }
  boardSetup.frame(dt);
}

// --- Ghost Export / Import Controls ---
const exportGhostBtn  = document.getElementById('exportGhostBtn');
const importGhostFile = document.getElementById('importGhostFile');

bindChromeTap(exportGhostBtn, () => {
  if (!ghostDataMap.size) {
    alert('No ghost data to export yet. Complete at least one lap.');
    return;
  }
  const jsonData = JSON.stringify(Array.from(ghostDataMap.values()));
  const blob = new Blob([jsonData], { type: 'application/json' });
  const url  = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href  = url;
  link.download = 'lapData.json';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
});

// Add a new function to calculate average speed correctly
function calculateAverageSpeed(distance, time) {
    if (!time || time <= 0) return 0;
    return (distance / time) * 3.6; // Convert m/s to km/h
}

function ghostHudWho() {
  if (!currentGhost) return '—';
  const named = ghostNameText(currentGhost);
  if (named) return named;
  if (keepCurrentGhost) return 'kept';
  return 'previous lap';
}

function ghostFrameSpeedStats(ghost) {
  if (!ghost) return { top: 0, min: 0, hasSpeed: false };
  if (ghost._hudSpeeds) return ghost._hudSpeeds;
  // Session imports keep the logged extrema. Smoothing the path must not
  // shave the top speed off the summary.
  if (Number.isFinite(ghost.topSpeed) && Number.isFinite(ghost.minSpeed)) {
    ghost._hudSpeeds = { top: ghost.topSpeed, min: ghost.minSpeed, hasSpeed: true };
    return ghost._hudSpeeds;
  }
  let top = 0;
  let min = Infinity;
  let hasSpeed = false;
  const frames = ghost.frames || [];
  for (let i = 0; i < frames.length; i++) {
    const s = frames[i].speedKmh;
    if (!Number.isFinite(s)) continue;
    hasSpeed = true;
    if (s > top) top = s;
    if (s < min) min = s;
  }
  ghost._hudSpeeds = { top, min: min === Infinity ? 0 : min, hasSpeed };
  return ghost._hudSpeeds;
}

function ghostImportMessage(note) {
  const lines = ghostHudLines();
  let text = lines.title;
  if (lines.body) text += `\n\n${lines.body}`;
  if (note) text += `\n\n${note}`;
  return text;
}

function sessionImportNotes(warnings, extra) {
  const kept = (warnings || []).filter(w => !/^Smoothed /.test(w));
  return [extra, kept.length ? kept.join(' ') : ''].filter(Boolean).join('\n\n');
}

function ghostTimeDeltaSec() {
  const frames = currentGhost?.frames;
  if (!frames?.length) return NaN;
  if (ghostDeltaGhost !== currentGhost) {
    ghostDeltaGhost = currentGhost;
    ghostDeltaSearchIdx = 0;
  }
  if (!lapActive) return NaN;
  const me = pixelToTrackMeters(pos.x, pos.y);
  const n = frames.length;
  const start = Math.max(0, ghostDeltaSearchIdx - 40);
  const end = Math.min(n - 1, ghostDeltaSearchIdx + 120);
  let bestI = ghostDeltaSearchIdx;
  let bestD = Infinity;
  for (let i = start; i <= end; i++) {
    const dx = frames[i].x - me.x;
    const dy = frames[i].y - me.y;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      bestI = i;
    }
  }
  ghostDeltaSearchIdx = bestI;
  return currentLapTime - ((frames[bestI].time || 0) - ghostRaceOffsetSec);
}

function formatGhostDelta(sec) {
  if (!Number.isFinite(sec)) return { text: '', kind: '' };
  const abs = Math.abs(sec);
  if (abs < 0.005) return { text: '0.00s ahead of ghost', kind: 'ahead' };
  if (sec > 0) return { text: `${sec.toFixed(2)}s behind ghost`, kind: 'behind' };
  return { text: `${abs.toFixed(2)}s ahead of ghost`, kind: 'ahead' };
}

function syncGhostTimelineUi() {
  const root = document.getElementById('ghostTimeline');
  if (!root) return;
  const hasGhost = !!(showGhost && currentGhost?.frames?.length);
  root.classList.toggle('show', hasGhost);
  if (!hasGhost) return;

  const dur = ghostDurationSec();
  const t = Math.max(0, Math.min(dur, ghostPlaybackTimeSec()));
  const pct = dur > 0 ? (t / dur) * 100 : 0;
  const fill = document.getElementById('ghostTimelineFill');
  const thumb = document.getElementById('ghostTimelineThumb');
  const nowEl = document.getElementById('ghostTimelineNow');
  const durEl = document.getElementById('ghostTimelineDur');
  const playBtn = document.getElementById('ghostTimelinePlay');
  const track = document.getElementById('ghostTimelineTrack');
  if (fill) fill.style.width = pct + '%';
  if (thumb) thumb.style.left = pct + '%';
  if (nowEl) nowEl.textContent = formatLapClock(t);
  if (durEl) durEl.textContent = formatLapClock(dur);
  if (playBtn) {
    const playing = lapActive || isGhostPreviewPlaying();
    if (playBtn.classList.contains('playing') !== playing) {
      playBtn.classList.toggle('playing', playing);
      playBtn.setAttribute('aria-label', playing ? 'Pause ghost' : 'Play ghost');
    }
  }
  if (track) {
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(Math.round(dur)));
    track.setAttribute('aria-valuenow', String(Math.round(t)));
  }
}

function ghostHudCompact(ghost) {
  if (!ghost) return '';
  const lastFrame = ghost.frames?.[ghost.frames.length - 1];
  const time = lastFrame?.finalLapTime ?? ghost.time ?? lastFrame?.time;
  let avg = 0;
  if (ghost.avgSpeed !== undefined) avg = ghost.avgSpeed;
  else if (ghost.frames?.[0]?.avgSpeedKmh !== undefined) avg = lastFrame?.avgSpeedKmh || 0;
  else if (ghost.distance && time > 0) avg = calculateAverageSpeed(ghost.distance, time);
  const speeds = ghostFrameSpeedStats(ghost);
  const parts = [];
  if (Number.isFinite(ghost.distance)) {
    parts.push(ghost.distance >= 1000
      ? `${(ghost.distance / 1000).toFixed(2)} km`
      : `${Math.round(ghost.distance)} m`);
  }
  if (speeds.hasSpeed) parts.push(`${speeds.top.toFixed(0)} top`);
  if (avg > 0) parts.push(`${avg.toFixed(0)} avg`);
  return parts.join(' · ');
}

// Who the pink board is, in words: "Handle", "My latest lap", "Line B".
function ghostWhoLabel(ghost) {
  if (!ghost) return '';
  if (ghost === ownLapGhost('latest') && !(ghostFollow === 'best' && ghost === ownLapGhost('best'))) return 'My latest lap';
  if (ghost === ownLapGhost('best')) return 'My best lap';
  return ghostNameText(ghost) || (ghost.trackLineId ? 'Racing line' : 'Ghost');
}

function ghostHudLines() {
  if (!currentGhost || !showGhost || cast) return { title: '', sub: '' };
  const sub = [];
  const t = ghostLapTime(currentGhost);
  if (t > 0) sub.push(formatLapShort(t));
  if (currentGhost.sourceNote) sub.push(currentGhost.sourceNote);
  else if (currentGhost.trackLineId) sub.push('racing line');
  return { title: `vs ${ghostWhoLabel(currentGhost)}`, sub: sub.join(' \u00b7 ') };
}

function setTextIfChanged(el, text) {
  if (el && el.textContent !== text) el.textContent = text;
}

let ghostHudSig = '';
function updateGhostStats() {
    const lines = ghostHudLines();
    const titleEl = document.getElementById('ghostHudTitle');
    const sig = `${lines.title}|${lines.sub}`;
    if (titleEl && sig !== ghostHudSig) {
      ghostHudSig = sig;
      titleEl.textContent = lines.title;
      if (lines.sub) {
        const sub = document.createElement('span');
        sub.className = 'ghostSub';
        sub.textContent = lines.sub;
        titleEl.append(sub);
      }
    }
    setTextIfChanged(document.getElementById('ghostStats'), [lines.title, lines.sub].filter(Boolean).join(' '));
    renderGhostMenu();
    renderLapList();
    syncReplayUi();
    syncGhostTimelineUi();
}

function syncReplayUi() {
  const btn = document.getElementById('ghostReplayBtn');
  btn.hidden = !hasLaps();
  btn.disabled = !!lapActive;
  btn.setAttribute('aria-pressed', ghostReplay ? 'true' : 'false');
  setTextIfChanged(btn, keyLabel(ghostReplay ? 'R Back to riding' : 'R Replay \u25BE'));
  const badge = document.getElementById('replayBadge');
  badge.hidden = !ghostReplay;
  const camera = document.getElementById('replayCamBtn');
  camera.hidden = !ghostReplay;
  const share = document.getElementById('replayShareBtn');
  share.hidden = !ghostReplay;
  setTextIfChanged(share, keyLabel('H Share'));
  document.body.classList.toggle('replaying', ghostReplay);
  if (ghostReplay) setTextIfChanged(camera, `${ON_PHONE || padConnected ? 'Camera:' : 'Tab'} ${shotText()}`);
  if (ghostReplay) {
    setTextIfChanged(document.getElementById('replayBadgeWho'), cast ? `${cast.mates.length} laps`
      : isOwnLapGhost(currentGhost) || currentGhost.own ? 'your lap' : ghostWhoLabel(currentGhost));
  }
}

// Beside the lap time: your best lap ever on the left, the ghost on the right
// (its lap time, or how far you are behind or ahead during a lap).
function updateMeterSides() {
  tourSkipBtn.hidden = !courseTour || atlas.open;
  showCourseBtn.disabled = !!lapActive || !!courseTour;
  const bestEl = document.getElementById('meterBest');
  const ghostEl = document.getElementById('meterGhost');
  const laps = lapsMap.get(currentTrackKey) || [];
  let best = Infinity;
  for (const lap of laps) if (!lap.missed && lap.finalTime > 0 && lap.finalTime < best) best = lap.finalTime;
  if (bestEver?.trackKey === currentTrackKey) best = Math.min(best, bestEver.time);
  if (bestEl) {
    const show = Number.isFinite(best) && !ghostReplay;
    bestEl.hidden = !show;
    if (show) {
      const html = `Best<b>${formatLapShort(best)}</b>`;
      if (bestEl.innerHTML !== html) bestEl.innerHTML = html;
    }
  }
  if (ghostEl) {
    const show = !!(showGhost && currentGhost?.frames?.length) && !ghostReplay;
    ghostEl.hidden = !show;
    if (!show) return;
    let value = formatLapShort(ghostLapTime(currentGhost));
    let kind = '';
    if (lapActive) {
      const d = ghostTimeDeltaSec();
      if (Number.isFinite(d)) {
        kind = d > 0.005 ? 'behind' : 'ahead';
        value = `${d > 0.005 ? '+' : '\u2212'}${Math.abs(d).toFixed(2)}`;
      }
    }
    const label = ghostWhoLabel(currentGhost)
      .replace(/^My latest lap$/, 'Latest').replace(/^My best lap$/, 'Best lap');
    const sig = `${label}|${value}|${kind}`;
    if (ghostEl.dataset.sig !== sig) {
      ghostEl.dataset.sig = sig;
      ghostEl.textContent = label;
      const b = document.createElement('b');
      if (kind) b.className = kind;
      b.textContent = value;
      ghostEl.append(b);
    }
  }
}

// The zoom link names the stop Z goes to next.
function updateZoomButton() {
  const btn = document.getElementById('zoomBtn');
  if (!btn) return;
  const next = zoomStop((zoomStopIndex + 1) % ZOOM_STOPS.length);
  const name = next.id === 'race' ? 'Race zoom'
    : next.id === 'chase' ? 'Chase view'
      : next.meters >= 1000 ? `${next.meters / 1000} km overview` : next.title;
  setTextIfChanged(btn, keyLabel(`Z ${name}`));
}

// Riding hides everything but the meter. The menu comes back when the mouse
// moves, a menu or panel is open, or the board slows to a stop. Touches on
// the course steer, so on a phone stopping is what brings it back.
// A phone has less room, so there it goes sooner.
const HUD_IDLE_MS = ON_PHONE ? 1500 : 4500;
const HUD_RIDING_KMH = 4;
let hudWakeAt = performance.now();
let hudPointerX = null;
let hudPointerY = null;

function wakeHud() {
  hudWakeAt = performance.now();
  if (document.body.classList.contains('hud-riding')) document.body.classList.remove('hud-riding');
}

window.addEventListener('pointermove', e => {
  if (e.pointerType === 'touch' || mouseHeld !== null) return;
  if (hudPointerX !== null && Math.abs(e.clientX - hudPointerX) + Math.abs(e.clientY - hudPointerY) < 3) return;
  hudPointerX = e.clientX;
  hudPointerY = e.clientY;
  wakeHud();
}, { passive: true });
window.addEventListener('wheel', e => { if (!rideTakesPointer(e)) wakeHud(); }, { passive: true });
window.addEventListener('pointerdown', e => {
  if ((e.pointerType === 'touch' || e.pointerType === 'mouse') && rideTakesPointer(e)) return;
  wakeHud();
}, { capture: true, passive: true });

// On a phone the top-right links wait behind one Menu button.
const viewChromeEl = document.getElementById('viewChrome');
function chromeMenuOpen() {
  return ON_PHONE && viewChromeEl.classList.contains('menu-open');
}
function setChromeMenuOpen(on) {
  viewChromeEl.classList.toggle('menu-open', !!on);
  document.getElementById('menuBtn').setAttribute('aria-expanded', on ? 'true' : 'false');
  if (!on) {
    cameraPanel?.close();
    swellPanel?.close();
  }
}
bindChromeTap(document.getElementById('leaderboardBtn'), () => highScoreManager.toggleScoreList());
// With a controller the same menu opens in one list (Options).
bindChromeTap(document.getElementById('menuBtn'), () => (ON_PHONE ? setChromeMenuOpen(!chromeMenuOpen()) : openPadMenu()));
if (ON_PHONE) {
  // Picking something closes the menu, after the tap has done its work.
  // The camera and swell panels open inside it and stay until Menu is tapped again.
  viewChromeEl.addEventListener('pointerup', e => {
    const hit = e.target.closest?.('a, button');
    if (!hit || hit.closest('#cameraPanel, #swellPanel') || hit.id === 'menuBtn' || hit.id === 'cameraBtn' || hit.id === 'swellBtn') return;
    setTimeout(() => setChromeMenuOpen(false), 80);
  }, true);
  canvas.addEventListener('pointerdown', () => setChromeMenuOpen(false));
}

// --- The menu by controller (padMenu.js) ---
// Options opens it. It says what the links say and does what they do. In a timed
// lap the ride and its clock wait, as in the board setup.
let padMenuHolds = false;
const padMenu = createPadMenu({
  root: document.getElementById('padMenu'),
  bindTap: bindChromeTap,
  onOpen: () => {
    setReplayMenuOpen(false);
    setGhostCustomizeOpen(false);
    setChromeMenuOpen(false);
    cameraPanel?.close();
    swellPanel?.close();
    if (courseTour) endRideTour();
    padMenuHolds = lapActive && !rideSimPaused;
    if (padMenuHolds) pauseRideSim();
    wakeHud();
  },
  onClose: () => {
    if (padMenuHolds) resumeRideSim();
    padMenuHolds = false;
    wakeHud();
  }
});
document.addEventListener('pointerdown', e => {
  if (padMenu.open && !e.target.closest?.('#padMenu, #menuBtn')) padMenu.close();
}, true);

function openPadMenu() {
  if (padMenu.open) return padMenu.close();
  if (camFlight || atlas.anim || startHold || boardSetup.open || shareReplay.open || signIn.open) return;
  padMenu.show(mainPage);
}

// A link's words without its key.
const linkText = id => document.getElementById(id).textContent.trim().replace(/^[A-Z] (?=\S)/, '').replace(/\s*\u25BE$/, '');

function mainPage() {
  const onMap = atlas.open;
  const here = !onMap && !!currentTrack;
  const laps = here && hasLaps();
  const path = here && trackHasPath(currentTrack);
  const link = (id, run, more) => ({ label: linkText(id), run, ...more });
  const lines = [];
  if (ghostReplay) {
    lines.push(
      { label: 'Back to riding', pad: 'circle', leave: true, run: () => setGhostReplay(false) },
      { label: isGhostPreviewPlaying() ? 'Pause' : 'Play', pad: 'cross', run: toggleGhostPreview },
      { label: 'Camera', note: shotText(), pad: 'upDown', run: () => cycleShot(1) },
      { label: 'Share this replay', pad: 'share', leave: true, run: () => shareReplay.set(true) }
    );
    if (cast) lines.push({ label: 'Riders', note: cast.on.name, pad: 'leftRight', page: ridersPage });
  } else if (laps) {
    lines.push(
      { label: 'Next lap against', note: ghostChoices().find(c => c.id === activeGhostChoiceId())?.label || 'no ghost', pad: 'down', page: ghostPage },
      { label: 'Replay', pad: 'left', off: lapActive ? 'after the lap' : '', page: replayPage }
    );
  }
  if (onMap && currentTrack) lines.push({ label: 'Back to the board', pad: 'triangle', leave: true, run: closeAtlas });
  if (here) lines.push({ label: 'Leaderboard', leave: true, run: () => highScoreManager.showScoreList() });
  lines.push({ label: 'Board setup', pad: onMap ? '' : 'square', leave: true, run: openBoardSetup });
  if (!onMap) lines.push({ label: 'World Map', pad: 'holdTriangle', leave: true, run: requestAtlas });
  if (path) {
    lines.push(
      { label: 'Show me the course', off: lapActive ? 'after the lap' : '', leave: true, run: showCourse },
      link('pathBtn', toggleRacingPath)
    );
  }
  if (here) {
    lines.push(link('zoomBtn', () => cycleZoomStop(1), { pad: 'triangle' }));
    if (isChaseZoom()) lines.push({ label: 'Camera settings', page: () => ({ title: 'Camera', lines: cameraPanel.lines() }) });
    if (swellHere().reaches) lines.push({ label: 'Swell', note: metres(swellWish ?? swellHere().heightM), page: swellPage });
  }
  lines.push(
    link('soundBtn', stepSound),
    link('ghostLabelBtn', toggleGhostLabel, { pad: onMap || ghostReplay ? '' : 'up' }),
    { label: keptKey() ? 'Signed in' : 'Sign in', note: keptKey()?.rider || '', leave: true, run: openSignIn }
  );
  if (!document.body.classList.contains('no-fullscreen')) lines.push(link('fullscreenBtn', toggleFullScreen));
  lines.push({ label: 'Controller buttons', page: buttonsPage });
  lines.push({ label: linkText('designerLink'), leave: true, run: () => document.getElementById('designerLink').click() });
  if (here && !document.querySelector('#trackLinks.oneLink')) lines.push({ label: 'Edit track', leave: true, run: editCurrentTrack });
  return { title: 'Menu', lines };
}

const ghostPage = () => ({
  title: 'Next lap against',
  lines: ghostChoices().map(c => ({
    label: c.label, note: c.time > 0 ? formatLapShort(c.time) : '', off: c.disabled ? 'none yet' : '',
    on: c.id === activeGhostChoiceId(), run: () => chooseGhost(c.id)
  }))
});
const replayPage = () => ({
  title: 'Replay',
  lines: replayChoices().map(c => ({ label: c.label, note: c.time || '', off: c.off || '', leave: true, run: c.run }))
});
const ridersPage = () => ({
  title: 'Riders',
  lines: (cast?.mates || []).map((mate, i) => ({
    label: `${i + 1}  ${mate.name}`, note: formatLapShort(mate.ghost.time), on: mate === cast.on, run: () => pickMate(mate)
  }))
});

// The water is settled and lifted again for each new height, so it waits until
// the D-pad rests, as the slider does.
let swellWish = null;
let swellRest = 0;
function swellPage() {
  const s = swellHere();
  const height = swellWish ?? s.heightM;
  const [least, most] = SWELL_RANGE_M;
  return {
    title: 'Swell',
    lines: [
      {
        label: s.surf ? 'Biggest waves' : 'Wave height', value: metres(height), share: (height - least) / (most - least),
        nudge: dir => {
          swellWish = Math.max(least, Math.min(most, Math.round(height) + dir));
          clearTimeout(swellRest);
          swellRest = setTimeout(() => { setSwellHere(swellWish); swellWish = null; }, 350);
        }
      },
      { label: 'Usual', note: metres(s.usualM), run: () => { clearTimeout(swellRest); swellWish = null; setSwellHere(null); } }
    ]
  };
}

const buttonsPage = () => ({
  title: 'Controller buttons',
  lines: [
    { head: 'Riding' },
    { icons: ['leftStick'], text: 'Lean' },
    { icons: ['l2r2'], text: 'Power' },
    { icons: ['l3'], text: 'Rail turn' },
    { icons: ['rightStick'], text: 'Look around' },
    { icons: ['r3'], text: 'Usual view, again for close' },
    { icons: ['l1r1'], text: 'Zoom out and in' },
    { icons: ['triangle'], text: 'Next view' },
    { icons: ['holdTriangle'], text: 'World Map' },
    { icons: ['square'], text: 'Board setup' },
    { icons: ['left'], text: 'Replay' },
    { icons: ['down'], text: 'Next ghost to race' },
    { icons: ['up'], text: 'Ghost name on or off' },
    { icons: ['options'], text: 'Menu' },
    { head: 'In a replay' },
    { icons: ['cross'], text: 'Pause and play' },
    { icons: ['circle'], text: 'Back to riding' },
    { icons: ['upDown'], text: 'Camera' },
    { icons: ['leftRight'], text: 'Another rider' },
    { icons: ['share'], text: 'Share it' },
    { head: 'On the World Map' },
    { icons: ['rightStick'], text: 'Turn the earth' },
    { icons: ['l1r1'], text: 'Zoom out and in' },
    { icons: ['cross'], text: 'Fly to the nearest course' },
    { icons: ['triangle'], text: 'Back to the board' }
  ]
});

document.getElementById('padMapKeys').append(...padHints([['cross', 'Fly there'], ['l1r1', 'Zoom'], ['triangle', 'Back']]));

// The links' letters go as a controller is connected, and come back after it.
function labelKeys() {
  const letters = { boardSetupBtn: 'C', atlasHint: 'T', customizeGhostBtn: 'G', ghostLabelBtn: 'N' };
  for (const [id, letter] of Object.entries(letters)) {
    const link = document.getElementById(id);
    setTextIfChanged(link, keyLabel(`${letter} ${link.textContent.replace(/^[A-Z] (?=\S)/, '')}`));
  }
  const back = document.querySelector('#replayBadge .dim');
  if (back) back.textContent = padConnected ? 'Ride' : ON_PHONE ? 'Tap to ride' : 'R to ride';
}

function hudIsBusy() {
  const body = document.body;
  return shareReplay.open || signIn.open || gamePaused || rideSimPaused || atlas.open || ghostReplay || ghostScrubbing ||
    !!camFlight || boardSetup.open || chromeMenuOpen() || padMenu.open ||
    !!document.getElementById('ghostCustomize')?.classList.contains('open') || !!replayMenu ||
    document.getElementById('cameraPanel')?.hidden === false ||
    document.getElementById('swellPanel')?.hidden === false;
}

function updateHudRiding(kmh) {
  const riding = !hudIsBusy() && kmh > HUD_RIDING_KMH && performance.now() - hudWakeAt > HUD_IDLE_MS;
  if (document.body.classList.contains('hud-riding') !== riding) {
    document.body.classList.toggle('hud-riding', riding);
  }
}

function applyImportedGhost(ghost, message) {
  if (!ghost?.frames?.length) {
    alert('No ghost frames to import.');
    return false;
  }
  const prepared = applySparseGhostSmoothing(ghost);
  ghost = prepared.ghost;
  ghost.setup = setupFrom(ghost.setup);
  ghost.trackKey = ghost.trackKey || currentTrackKey;
  ghostDataMap.set(ghost.trackKey, ghost);
  // Also bind to the active track so racing against it works immediately
  if (ghost.trackKey !== currentTrackKey) {
    const bound = { ...ghost, trackKey: currentTrackKey };
    ghostDataMap.set(currentTrackKey, bound);
  }
  currentGhost = ghostDataMap.get(currentTrackKey);
  setKeepCurrentGhost(true);
  showGhost = true;
  // Refit the map so the GPS path is on-screen (buoy-only fit hides lake rides)
  computeBuoys();
  placePlayerAtStart();
  startGhostPreview();
  updateGhostStats();
  alert(ghostImportMessage(message));
  return true;
}

function sessionImportKind(name, text) {
  const head = String(text || '').slice(0, 1200);
  if (/\.gpx$/i.test(name) || /<gpx[\s>]/i.test(head)) return 'gpx';
  if (/\.csv$/i.test(name) ||
      head.trimStart().startsWith('# ExportVersion') ||
      /^Time,.*lat_deg/m.test(head) ||
      /^time_utc,.*\blat\b/m.test(head)) return 'csv';
  return null;
}

async function importSessionTrackText(text, fileName, kind) {
  const toGhost = kind === 'gpx' ? sessionGpxToGhost : sessionCsvToGhost;
  const toTrack = kind === 'gpx' ? trackFromSessionGpx : trackFromSessionCsv;
  const label = kind === 'gpx' ? 'GPX' : 'CSV';
  // With a geo-anchored track selected: project GPS through THAT track's
  // real-world origin — never re-center or invent a new layout.
  if (hasGeo(currentTrack)) {
    const { ghost, errors, warnings } = toGhost(text, currentTrack.geo, {
      trackKey: currentTrackKey,
      riderLabel: fileName
    });
    if (errors.length) throw new Error(errors.join('\n'));
    applyImportedGhost(ghost, sessionImportNotes(warnings));
    return;
  }

  // No geo track selected — only then build a temporary replay map from GPS.
  const built = toTrack(text, {
    trackKey: 'session',
    name: 'Session Replay',
    riderLabel: fileName
  });
  if (built.errors.length) throw new Error(built.errors.join('\n'));

  registerCustomTrack('session', built.track);
  selectTrack('session');
  placePlayerAtStart();
  speed = 0;
  bankAngleDeg = 0;
  clearRailMotion();
  shownBoardLiftM = 0;
  resetRideHeight();
  boardLiftT = 0;
  wakeTrail = [];
  clearTipWake();
  lapActive = false;

  applyImportedGhost(
    { ...built.ghost, trackKey: 'session' },
    sessionImportNotes(
      built.warnings,
      `No geo track was selected, so a temporary map was created from the GPS. Open the course first, then import the ${label}, to race on that layout.`
    )
  );
}

// Update the ghost import handler
importGhostFile.addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const label = document.getElementById('fileLabel');
  if (label) label.textContent = file.name;
  try {
    const text = await file.text();
    const kind = sessionImportKind(file.name, text);
    if (kind) {
      await importSessionTrackText(text, file.name, kind);
      return;
    }

    const imported = JSON.parse(text);

    if (Array.isArray(imported)) {
      imported.forEach(ghost => {
        if (ghost.trackKey && ghost.frames) {
          ghostDataMap.set(ghost.trackKey, applySparseGhostSmoothing(ghost).ghost);
        }
      });
      currentGhost = ghostDataMap.get(currentTrackKey) || null;
      updateGhostStats();
      alert(currentGhost?.frames?.length ? ghostImportMessage() : 'Ghost data imported.');
    } else if (imported.trackKey && imported.frames) {
      applyImportedGhost(imported);
    } else if (imported.frames) {
      applyImportedGhost({ ...imported, trackKey: currentTrackKey });
    } else {
      alert('Invalid ghost data file format.');
    }
  } catch (err) {
    alert('Failed to read file: ' + (err?.message || err));
  } finally {
    // Allow re-importing the same file
    e.target.value = '';
  }
});

// Choose file is a <label for="importGhostFile">: iOS Safari only opens the
// picker from a real click, so bindChromeTap (fires on touchstart and cancels
// the click) must not be used here. Keyboard activation still needs a nudge.
const chooseFileBtn = document.getElementById('chooseFileBtn');
if (chooseFileBtn && importGhostFile) {
  chooseFileBtn.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    importGhostFile.click();
  });
}


// Where the sim opens (startPlace in firstRide.js): the link's course, else the
// course ridden last, else the World Map. While the shared courses load, nothing
// is drawn, so neither the map nor another course flashes by first.
let startHold = false;
let startTouched = false;

// A few words while a shared replay or a linked course loads.
const linkNote = document.createElement('div');
linkNote.id = 'linkNote';
linkNote.setAttribute('role', 'status');
document.body.append(linkNote);
let linkNoteTimer = 0;
function sayLink(text, ms = 0) {
  clearTimeout(linkNoteTimer);
  linkNote.textContent = text;
  if (ms) linkNoteTimer = setTimeout(() => { linkNote.textContent = ''; }, ms);
}

const START_HOLD_MS = 1500; // Past this the map shows instead of an empty screen.
// Someone who opened a link came for what it shows, so it outlasts a slow course list
// (5 s for the board, then the file on the site).
const LINK_HOLD_MS = 40000;
const LINK_TRIES = 3;       // for the laps, 8 s each
const LINK_FAILED = 'Couldn\u2019t load the replay. Reload the page to try again.';

function openStartPlace(loaded) {
  const params = new URLSearchParams(window.location.search);
  // A shared track or a draft is already on (parseURLParams).
  if (currentTrackKey === 'custom' || currentTrackKey === 'draft') return;
  const link = params.get('track');
  let lastId = null;
  try { lastId = localStorage.getItem(LAST_RIDE_STORAGE_KEY); } catch { /* private mode */ }
  const place = startPlace({
    linkId: link === 'draft' ? null : link,
    lastId,
    known: id => trackConfigs[id] ? id : trackConfigs[savedTrackKey(id)] ? savedTrackKey(id) : null,
    loaded
  });
  if (place.wait) {
    startHold = true;
    setRideHudOpacity(0);
    // Only a link waits for longer: the course ridden last is worth no more than a moment.
    const waitsForLink = !!link && link !== 'draft';
    if (linkedReplay || waitsForLink) sayLink(linkedReplay ? 'Loading the replay\u2026' : 'Loading the course\u2026');
    setTimeout(() => {
      if (!startHold || atlas.open) return;
      sayLink('');
      openAtlas({ immediate: true });
    }, linkedReplay || waitsForLink ? LINK_HOLD_MS : START_HOLD_MS);
    return;
  }
  const held = startHold;
  startHold = false;
  const found = !!link && (place.key === link || place.key === savedTrackKey(link));
  const linked = linkedReplay && found;
  if (linkedReplay && !linked) {
    // Without the board's own list the course may just be newer than the file. The address
    // keeps the replay for a reload.
    const offline = globalTrackLibrarySource() !== 'cloud';
    if (!offline) forgetLinkedReplay();
    sayLink(offline ? LINK_FAILED : 'The course of that replay is no longer shared.', 8000);
  } else if (!linkedReplay && link && link !== 'draft') {
    if (found) sayLink('');
    else sayLink(globalTrackLibrarySource() === 'cloud' ? 'The course in that link is not shared any more.'
      : 'Couldn\u2019t load the course in that link. Reload the page to try again.', 8000);
  }
  if (place.map) {
    if (!atlas.open) openAtlas({ immediate: true });
    return;
  }
  // The player may be flying somewhere from the map by now. Leave that alone.
  if (atlas.anim || camFlight) return;
  if (currentTrackKey === place.key) {
    if (linked) {
      showLinkPath(linkedReplay.path);
      setTimeout(playLinkedReplay);
    }
    return;
  }
  selectTrack(place.key);
  if (linked && !atlas.open) {
    // Straight to the replay, with no tour. It starts once this whole file has run.
    setRideHudOpacity(1);
    showLinkPath(linkedReplay.path);
    setTimeout(playLinkedReplay);
    return;
  }
  if (!held) return;
  if (!atlas.open) startRideReveal();
  else if (!startTouched) setAtlasOpen(false);
}

for (const type of ['pointerdown', 'wheel', 'keydown']) {
  window.addEventListener(type, e => {
    if (!document.getElementById('soundCheck').contains(e.target)) startTouched = true;
  }, { capture: true, passive: true });
}

// First visit only. Map gestures dismiss the invitation. Moving the pointer
// to the button, reading the controls and using Tab must leave it in place.
let libraryLoaded = false;
let firstRide = null;
const soundDialog = document.getElementById('soundCheck');
const rideGuide = document.getElementById('rideGuide');
const rideStart = document.getElementById('rideStart');
let guideStage = '';

function cancelFirstRide() {
  if (!firstRide) return;
  firstRide.abort();
  firstRide = null;
  rideStart.disabled = true;
}

function watchFirstRide() {
  firstRide = new AbortController();
  const options = { capture: true, passive: true, signal: firstRide.signal };
  const input = e => {
    if (soundDialog.open || soundDialog.contains(e.target) || rideGuide.contains(e.target)) return;
    cancelFirstRide();
  };
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'click']) {
    window.addEventListener(type, input, options);
  }
}

function stepFirstRide(mapDrawn) {
  if (atlas.anim || atlas.selectedKey || atlas.pointers.size) return cancelFirstRide();
  if (!rideStart.disabled || !mapDrawn || !libraryLoaded || document.readyState !== 'complete' ||
      document.hidden || guideStage !== 'controls') return;
  // Wait for the opening map's downloads and texture uploads. Failed tiles
  // are already represented by the fallback map.
  for (const tile of geoTileCache.values()) {
    if (tile.status === 'queued' || tile.status === 'loading') return;
  }
  const munich = munichTrack(globalTrackPresets());
  if (!munich) return cancelFirstRide();
  rideStart.disabled = false;
  rideStart.addEventListener('click', () => {
    if (guideStage !== 'controls' || !atlas.open || !soundCheckDone()) return;
    cancelFirstRide();
    diveToPreset(munich, { intro: true });
  }, { signal: firstRide.signal });
}

// --- Initialization ---
hydrateSavedTracks();
resizeCanvas({ force: true, snapCamera: true });

// Parse URL parameters before initializing player position
parseURLParams();
openStartPlace(false);

// Initialize player position (track start position if defined, else default)
placePlayerAtStart();
updateGhostStats();

const bootParams = new URLSearchParams(window.location.search);
const hasSavedTracks = loadUserTrackPresets().length > 0;
if (firstVisit(localStorage, bootParams, hasSavedTracks)) watchFirstRide();

loadGlobalTrackLibrary().then(() => {
  libraryLoaded = true;
  // The code and the course are in. Now the sounds that a ride needs soon.
  if (!isSoundMuted()) AudioManager.preload();
  globalTrackPresets().forEach(p => {
    const key = savedTrackKey(p.id);
    if (!trackConfigs[key]) registerCustomTrack(key, trackFromPreset(p));
  });
  if (startHold) openStartPlace(true);
  if (atlas.open) refreshAtlasChrome();
});

// Add drag and drop event handlers
const ghostControlsDiv = document.getElementById('ghostCustomize');

if (ghostControlsDiv) {
ghostControlsDiv.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.stopPropagation();
    ghostControlsDiv.style.borderColor = 'rgba(90, 180, 255, 0.9)';
});

ghostControlsDiv.addEventListener('dragleave', (e) => {
    e.preventDefault();
    e.stopPropagation();
    ghostControlsDiv.style.borderColor = '';
});

ghostControlsDiv.addEventListener('drop', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    ghostControlsDiv.style.borderColor = '';

    const file = e.dataTransfer.files[0];
    if (!file) return;
    const label = document.getElementById('fileLabel');
    if (label) label.textContent = file.name;

    try {
        const text = await file.text();
        const kind = sessionImportKind(file.name, text);
        if (kind) {
          await importSessionTrackText(text, file.name, kind);
          return;
        }
        if (!/\.json$/i.test(file.name)) {
          alert('Please drop a .json ghost file, a session .csv, or a .gpx');
          return;
        }

        const imported = JSON.parse(text);
        if (Array.isArray(imported)) {
            imported.forEach(ghost => {
                if (ghost.trackKey && ghost.frames) {
                    ghostDataMap.set(ghost.trackKey, applySparseGhostSmoothing(ghost).ghost);
                }
            });
            currentGhost = ghostDataMap.get(currentTrackKey) || null;
            updateGhostStats();
            alert(currentGhost?.frames?.length ? ghostImportMessage() : 'Ghost data imported.');
        } else if (imported.frames) {
            applyImportedGhost({ ...imported, trackKey: imported.trackKey || currentTrackKey });
        } else {
            alert('Invalid ghost data file format.');
        }
    } catch (err) {
        alert('Failed to read file: ' + (err?.message || err));
    }
});
}

// Add near other initialization code
const touchControls = {
    init() {
        canvas.addEventListener('touchstart', this.handleTouch.bind(this), { passive: false });
        canvas.addEventListener('touchmove', this.handleTouch.bind(this), { passive: false });
        canvas.addEventListener('touchend', this.handleTouchEnd.bind(this), { passive: false });
        canvas.addEventListener('touchcancel', this.handleTouchEnd.bind(this), { passive: false });
    },

    // The thumb on the control rides. Every other finger moves the camera.
    applyRideTouches(touches) {
        glassTouches = touches.length;
        const rail = touchDrive.rail;
        const steering = ridingByTouch() && !ghostReplay && !boardSetup.open;
        const others = touchDrive.update(
            Array.from(touches, t => ({ id: t.identifier, x: t.clientX, y: t.clientY })),
            steering ? driveLayout(window.innerWidth, window.innerHeight) : null
        );
        if (touchDrive.rail && !rail) buzz();
        if (touchView.update(others, performance.now())) resetTouchChase();
    },

    dropRideTouches() {
        glassTouches = 0;
        touchDrive.update([], null);
        touchView.update([], performance.now());
        touchView.stop();
    },

    // Touch events drive the globe only in a browser without pointer
    // events. Where both exist (every iPad and iPhone), the pointer handlers
    // own the globe: this path used to rewrite the same finger list with
    // touch ids, and panning and pinching stalled whenever it won the race.
    handleAtlasTouch(e) {
        if (typeof PointerEvent !== 'undefined') return;
        if (atlasEls.confirm.classList.contains('open')) return;
        atlas.usedTouch = true;
        const before = atlas.pointers.size;
        atlas.pointers.clear();
        for (let i = 0; i < e.touches.length; i++) {
            const t = e.touches[i];
            atlas.pointers.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
        if (e.touches.length >= 2) {
            atlas.tap = null;
            atlas.multiTouch = true;
        } else if (e.type === 'touchstart' && e.touches.length === 1) {
            const t = e.touches[0];
            atlas.tap = { id: t.identifier, x: t.clientX, y: t.clientY, moved: false };
        } else if (atlas.tap && e.touches.length === 1) {
            const t = e.touches[0];
            if (Math.hypot(t.clientX - atlas.tap.x, t.clientY - atlas.tap.y) > 8) atlas.tap.moved = true;
        }
        if (e.type === 'touchstart' || atlas.pointers.size !== before) atlasGrabStart();
        else if (!atlas.tap || atlas.tap.moved) atlasGrabMove();
    },

    handleAtlasTouchEnd(e) {
        if (typeof PointerEvent !== 'undefined') return;
        const tap = atlas.tap;
        for (let i = 0; i < e.changedTouches.length; i++) {
            atlas.pointers.delete(e.changedTouches[i].identifier);
        }
        const endedTap = tap && e.touches.length === 0 && !tap.moved && !atlas.multiTouch;
        if (e.touches.length) {
            atlasGrabStart();
            return;
        }
        atlas.grab = null;
        atlas.multiTouch = false;
        if (endedTap) onAtlasTap(tap.x, tap.y);
        atlas.tap = null;
    },

    handleTouch(e) {
        if (e.target && e.target.closest && e.target.closest('#viewChrome, #rideChrome, #atlasConfirm, #ghostCustomize')) {
            return;
        }
        e.preventDefault();

        if (atlas.open) {
            this.dropRideTouches();
            this.handleAtlasTouch(e);
            return;
        }

        this.applyRideTouches(e.touches);
    },

    handleTouchEnd(e) {
        if (atlas.open) {
            // The map can open under a held thumb.
            this.dropRideTouches();
            this.handleAtlasTouchEnd(e);
            return;
        }
        this.applyRideTouches(e.touches);
    }
};

// Prevent default touch behaviors (do not swallow HUD chrome taps)
document.addEventListener('touchmove', (e) => {
    if (e.target && e.target.closest && e.target.closest('#viewChrome, #rideChrome, #atlasCard, #atlasLayouts, #atlasConfirm, #atlasRace, #ghostCustomize, #rideGuide, #padMenu, .lb-scroll')) return;
    e.preventDefault();
}, { passive: false });

document.addEventListener('gesturestart', (e) => {
    e.preventDefault();
});
document.addEventListener('gesturechange', (e) => {
    e.preventDefault();
});
document.addEventListener('gestureend', (e) => {
    e.preventDefault();
});

// Initialize touch controls if device supports touch
if ('ontouchstart' in window) {
    touchControls.init();
}

if (atlasEls.hud && typeof PointerEvent === 'undefined') {
    const opts = { passive: false };
    atlasEls.hud.addEventListener('touchstart', e => {
        if (!atlas.open || atlasChromeTarget(e.target)) return;
        e.preventDefault();
        touchControls.handleAtlasTouch(e);
    }, opts);
    atlasEls.hud.addEventListener('touchmove', e => {
        if (!atlas.open || atlasChromeTarget(e.target)) return;
        e.preventDefault();
        touchControls.handleAtlasTouch(e);
    }, opts);
    atlasEls.hud.addEventListener('touchend', e => {
        if (!atlas.open) return;
        e.preventDefault();
        touchControls.handleAtlasTouchEnd(e);
    }, opts);
    atlasEls.hud.addEventListener('touchcancel', e => {
        if (!atlas.open) return;
        touchControls.handleAtlasTouchEnd(e);
    }, opts);
}

// Thumbs ride on a phone or tablet, whose main pointer is a finger, and not
// while a gamepad steers. `ontouchstart` alone also matches desktop browsers.
function ridingByTouch() {
    return navigator.maxTouchPoints > 0 && fingerPointer.matches && !padConnected;
}

const touchEls = {
    host: document.getElementById('touchControls'),
    dot: document.getElementById('touchDot'),
    lean: document.getElementById('touchLean'),
    power: document.getElementById('touchPower')
};
let touchShown = null;
let touchPlaced = '';

// The arrows and the power line never move. The circle follows the thumb and
// waits at no power without one, and the numbers show only under a thumb.
function syncTouchControls() {
    // Behind the menu it can't be used, and its arrows stuck out at the sides.
    const show = ridingByTouch() && !atlas.open && !ghostReplay && !camFlight && !boardSetup.open && !chromeMenuOpen() &&
        (!rideIntroFrame || rideIntroFrame.hud > 0.5);
    if (show !== touchShown) {
        touchEls.host.classList.toggle('on', show);
        touchShown = show;
    }
    if (!show) return;
    const size = `${window.innerWidth}x${window.innerHeight}`;
    const L = driveLayout(window.innerWidth, window.innerHeight);
    const style = touchEls.host.style;
    if (size !== touchPlaced) {
        touchPlaced = size;
        style.setProperty('--x', `${L.x}px`);
        style.setProperty('--y', `${L.bottom}px`);
        style.setProperty('--lean', `${LEAN_PX * L.k}px`);
        style.setProperty('--rail', `${RAIL_PX * L.k}px`);
    }
    const at = touchDrive.at;
    const classes = touchEls.host.classList;
    classes.toggle('held', !!at);
    classes.toggle('rail-left', touchDrive.rail && touchDrive.steer < 0);
    classes.toggle('rail-right', touchDrive.rail && touchDrive.steer > 0);
    touchEls.dot.style.transform = at ? `translate(${at.x - L.x}px, ${at.y - L.bottom}px)` : '';
    if (!at) return;
    const lean = touchDrive.rail ? RAIL_BANK_MAX : Math.abs(touchDrive.steer) * BANK_ANGLE_MAX;
    setTextIfChanged(touchEls.lean, `${Math.round(lean)}°`);
    setTextIfChanged(touchEls.power, `${Math.round(touchDrive.throttle * 100)}%`);
}

function handleLapTiming() {
    // A surf spot has no course.
    if (sea.surf) return;
    const crossing = checkGateCrossing(prevPos, pos);
    
    if (!crossing) {
        // If directional gates and we're not actually crossing a gate,
        // check if we're moving away from the start line - helps reset validCrossing
        // if player backs away from the gate
        if (currentTrack.requiresDirectionalGates && validCrossing) {
            // Get distance to start gate
            if (computedGates && computedGates.start) {
                const gateMidX = (computedGates.start.x1 + computedGates.start.x2) / 2;
                const gateMidY = (computedGates.start.y1 + computedGates.start.y2) / 2;
                
                // Check if we're moving away from gate
                const distOld = Math.hypot(prevPos.x - gateMidX, prevPos.y - gateMidY);
                const distNew = Math.hypot(pos.x - gateMidX, pos.y - gateMidY);
                
                // If we're moving away from the gate by a significant amount
                if (distNew > distOld + 50) {
                    validCrossing = false;
                }
            }
        }
        return;
    }

    // Add debounce for crossing detection (500ms cooldown between detections)
    const now = performance.now();
    if (now - lastCrossingTime < 500) {
        return; // Ignore crossings that happen too quickly
    }
    
    // Update the last crossing time
    lastCrossingTime = now;

    if (currentTrack.useGates) {
        if (currentTrack.requiresDirectionalGates) {
            // Calculate crossing direction
            const dir = gateDirectionPx();
            const dot = (pos.x - prevPos.x) * dir.x + (pos.y - prevPos.y) * dir.y;
            if (dot < 0) {
                // Crossing against the required direction, reset valid crossing state
                validCrossing = false;
                return;
            }
            
            // Valid left-to-right crossing
            if (!validCrossing) {
                validCrossing = true;
                startLap();
            } else {
                completeLap();
                validCrossing = false;
            }
        } else {
            // Normal gate handling
            if (crossing === 'start') {
                // Only start a new lap if no lap is currently active
                if (!lapActive) {
                    startLap();
                }
                // If a lap is active, ignore the start gate crossing
            } else if (crossing === 'finish') {
                // Only complete lap if a lap is actually active
                if (!lapActive) {
                    return; // Ignore finish gate crossings when no lap is active
                }
                
                // Special handling for directional finish gates (e.g. Sicily)
                if (currentTrack.directionalFinishGate && crossing === 'finish') {
                    const dir = gateDirectionPx();
                    const dot = (pos.x - prevPos.x) * dir.x + (pos.y - prevPos.y) * dir.y;
                    if (dot <= 0) {
                        // Crossing against the required direction, ignore it
                        return;
                    }
                }
                
                completeLap();
            }
        }
    } else {
        // Old timing line system
        if (crossing === 'start') {
            // Only start a new lap if no lap is currently active
            if (!lapActive) {
                startLap();
            }
            // If a lap is active, ignore the start crossing
        } else if (crossing === 'finish') {
            // Only complete lap if a lap is actually active
            if (lapActive) {
                completeLap();
            }
        }
    }
}

// Add new gate crossing detection that checks direction
function crossedGateInCorrectDirection(oldPos, newPos, gate) {
    // Create gate vector (from point 1 to point 2)
    const gateVector = {
        x: gate.x2 - gate.x1,
        y: gate.y2 - gate.y1
    };
    
    // Create movement vector
    const moveVector = {
        x: newPos.x - oldPos.x,
        y: newPos.y - oldPos.y
    };
    
    // Calculate cross product to determine direction
    // For 2D vectors, cross product is just: (a.x * b.y - a.y * b.x)
    const crossProduct = gateVector.x * moveVector.y - gateVector.y * moveVector.x;
    
    // Positive cross product means counter-clockwise, negative means clockwise
    return crossProduct < 0; // Return true if crossing from left to right relative to gate
}

// Update the initialization section to properly initialize prevPos
function resetTrack() {
    speed = 0;
    bankAngleDeg = 0;
    clearRailMotion();
    shownBoardLiftM = 0;
    resetRideHeight();
    boardLiftT = 0;
    wakeTrail = [];
    clearTipWake();
    
    pos.x = (canvas.width / 2) - 4; // Shift 4px to the left
    pos.y = canvas.height - 150;
    prevPos.x = pos.x;
    prevPos.y = pos.y;
    
    heading = -Math.PI / 2;
    validCrossing = false;
    
    idealLineData = null;
    showIdealLine = false;
    clearGhostTrails();
}

function formatLapClock(sec) {
    const t = Math.max(0, Number(sec) || 0);
    const m = Math.floor(t / 60);
    const s = t - m * 60;
    return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function updateRideMeter(speedKmh) {
    const replay = ghostReplay ? ghostReplaySample : null;
    const shownKmh = replay ? replay.speedKmh : rideKmh();
    const shownBank = replay ? replay.leanDeg : bankAngleDeg;
    const label = document.getElementById('lapTimeLabel');
    const clockName = replay ? 'Replay' : sea.surf ? (sea.surf.place.spill ? 'Ride time:' : 'Tube time:') : 'Laptime:';
    if (label && label.textContent !== clockName) {
      label.textContent = clockName;
    }
    const bankEl = document.getElementById('bankAngleDisplay');
    if (bankEl) {
      const bank = Math.round(shownBank);
      bankEl.textContent = `${bank}°`;
    }
    const speedEl = document.getElementById('speedDisplay');
    if (speedEl) speedEl.textContent = (Number(shownKmh) || 0).toFixed(1);
    const bar = document.getElementById('speedBar');
    const fill = document.getElementById('speedBarFill');
    if (bar && fill) {
      const maxKmh = activeRider.maxSpeed * speedConversion || 1;
      const pct = replay
        ? shownKmh / maxKmh
        : shownKmh / maxKmh;
      fill.style.width = `${Math.max(0, Math.min(1, pct)) * 100}%`;
      fill.style.backgroundSize = `${bar.clientWidth}px 100%`;
    }
    updateRideHeightGauge(replay);
    updateLapTimeDisplay();
    takeBestEver();
    updateMeterSides();
    updateZoomButton();
    updateHudRiding(ghostReplay ? 0 : speedKmh);
}

// The mast gauge beside the meter: the deck's height above the water from 0
// to the full mast, with the touchdown and breach zones at either end. The
// ghost's height shows as a pink tick while it is close, so a chasing rider
// can ride the opposite height through its wake. Hidden off the foil.
const RIDE_GAUGE_GHOST_M = 40;
let rideGaugeShown = null;
function updateRideHeightGauge(replay) {
  const gauge = document.getElementById('rideHeightGauge');
  if (!gauge) return;
  const lift = replay ? replay.liftM : shownBoardLiftM;
  // In the air it is the real height over the water.
  const height = replay ? replay.rideM : rideHeightM + (waveRide.state.mode === 'air' ? Math.max(0, wingOffWater(pos.x, pos.y)) : 0);
  const show = (lift || 0) >= BOARD_LIFT_M * 0.98 && Number.isFinite(height);
  if (show !== rideGaugeShown) {
    gauge.classList.toggle('on', show);
    rideGaugeShown = show;
  }
  if (!show) return;
  const pct = h => `${Math.max(0, Math.min(1, h / MAST_REAL_M)) * 100}%`;
  const mark = document.getElementById('rhMark');
  const value = document.getElementById('rhValue');
  if (mark) mark.style.bottom = pct(height);
  if (value) {
    value.style.bottom = pct(height);
    const cm = height > 1 ? `${height.toFixed(1)} m` : `${Math.round(height * 100)} cm`;
    if (value.textContent !== cm) value.textContent = cm;
  }
  gauge.classList.toggle('breach', !replay && propBreachS > 0);
  gauge.classList.toggle('touch', !replay && riderHull.dipM > 0.004);
  const tick = document.getElementById('rhGhost');
  if (!tick) return;
  let ghostH = null;
  if (!replay && lapActive && showGhost && currentGhost?.frames?.length) {
    const g = ghostWorldAt(ghostPlaybackTimeSec(), currentGhost);
    const ppm = pixelsPerMeter();
    if (g && (g.liftM || 0) >= BOARD_LIFT_M * 0.98
      && Math.hypot(g.x - pos.x, g.y - pos.y) / ppm < RIDE_GAUGE_GHOST_M) ghostH = g.rideM;
  }
  tick.hidden = ghostH == null;
  if (ghostH != null) tick.style.bottom = pct(ghostH);
}

function updateLapTimeDisplay() {
    const replay = ghostReplay ? ghostReplaySample : null;
    const lapEl = document.getElementById('lapTimeDisplay');
    if (lapEl) {
      // At a surf spot the clock counts the seconds in the tube, or on the face.
      const surfing = !!sea.surf && !replay;
      lapEl.textContent = formatLapClock(replay ? replay.time : surfing ? surfRide.tubeS : currentLapTime);
      lapEl.classList.toggle('invalid', !replay && (!!collidedThisLap || !!lapNote));
    }
    const penEl = document.getElementById('lapTimePenalty');
    if (penEl) {
      if (collidedThisLap && penaltySeconds) {
        penEl.textContent = `+${penaltySeconds}s penalty`;
        penEl.style.display = '';
      } else if (lapNote && !replay) {
        const text = `${lapNote}. Lap doesn’t count.`;
        if (penEl.textContent !== text) penEl.textContent = text;
        penEl.style.display = 'block';
      } else {
        penEl.textContent = '';
        penEl.style.display = 'none';
      }
    }
}

// Export these for highscores.js before constructing HighScoreManager so the
// engine ↔ highscores circular import can resolve cleanly.
export function pauseGame() {
    triangle(!!padDown.triangle, false, performance.now());
    gamePaused = true;
}

export function resumeGame() {
    gamePaused = false;
    padHeldOver = true;
    lastTimestamp = performance.now();  // Prevent time jump
}

const highScoreManager = new HighScoreManager({ mySetup: () => boardState.setup, trySetup, startReplay, signIn: signInForLap, onDeleted: findBestEver,
  replayBlocked: () => (lapActive ? 'Finish the lap first.' : atlas.open || camFlight ? 'Fly back to the course first.' : '')
});

// --- Signing in with the eFoil Racing app (signIn.js) ---
let signInPausedRide = false;
let onceSigned = null;   // what waits for the rider to be signed in

function showSigned(rider) {
  setTextIfChanged(document.getElementById('signInBtn'), rider || 'Sign in');
}

function openSignIn() {
  if (camFlight || atlas.anim || startHold || boardSetup.open || shareReplay.open) return;
  signIn.set(true);
}

/** From the save dialog of a lap that wasn't let in: sign in, then send it. */
function signInForLap(done) {
  onceSigned = done;
  signIn.set(true);
}

function handleSignInKey(e) {
  if (!signIn.open) return false;
  if (e.key === 'Tab' || ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('#signIn :is(button, a)'))) return true;
  if (e.key === 'Escape' && !e.repeat) signIn.set(false);
  e.preventDefault();
  return true;
}

const signIn = createSignIn({
  root: document.getElementById('signIn'),
  bindTap: bindChromeTap,
  phone: ON_PHONE,
  touch: fingerPointer.matches,
  // The ride waits, a timed lap and its clock too.
  onOpen() {
    for (const key of Object.keys(keys)) keys[key] = false;
    signInPausedRide = !atlas.open && !rideSimPaused && !gamePaused;
    if (signInPausedRide) pauseRideSim();
  },
  onClose() {
    if (signInPausedRide) resumeRideSim({ music: true });
    signInPausedRide = false;
    onceSigned = null;
  },
  onSigned(rider) {
    showSigned(rider);
    findBestEver();
    if (!rider || !onceSigned) return;
    onceSigned(sendWaiting());
    signIn.set(false);
  }
});
bindChromeTap(document.getElementById('signInBtn'), openSignIn);
// Next to the leaderboard in the phone's menu, where the links stand in pairs.
if (ON_PHONE) document.getElementById('boardRow').append(document.getElementById('signInBtn'));
showSigned(keptKey()?.rider);
// Signed out from the app since the last visit? It can wait until the ride is on.
if (keptKey()) setTimeout(() => fetchMe().then(me => showSigned(me?.rider), () => {}), 4000);

// --- The board setup (boardSetup.js) ---
function pickBoard(id) {
  boardState.colour = colourById(id).id;
  setBoardSkin(colourById(id).skin);
  saveBoardState(boardState);
  boardSetup.show(boardState);
}

/** A choice in the setup view: a colour, or a part. The wings stay as they are in a timed lap. */
function pickPart(kind, id) {
  if (kind === 'board') return pickBoard(id);
  if (lapActive) return;
  boardState.setup = cleanSetup({ ...boardState.setup, [kind]: partById(kind, id).id });
  applySetup();
  saveBoardState(boardState);
  boardSetup.show(boardState);
}

// From the leaderboard: put a lap's wings and propeller on, and show them.
// Not in the middle of a lap.
function trySetup(setup) {
  if (lapActive) return false;
  boardState.setup = cleanSetup(setup);
  applySetup();
  saveBoardState(boardState);
  boardSetup.show(boardState);
  highScoreManager.hideOverlay();
  openBoardSetup();
  return true;
}

function stepBoard(dir) {
  const { tab } = boardSetup;
  pickPart(tab, tab === 'board' ? colourAfter(boardState.colour, dir).id : partAfter(tab, boardState.setup[tab], dir).id);
}

function openBoardSetup() {
  if (gamePaused || camFlight || atlas.anim || startHold) return;
  boardSetup.set(true, { done: atlas.open ? 'Done' : 'Ride it', locked: lapActive });
}

function handleSetupKey(e) {
  if (!boardSetup.open) return false;
  // Tab and the button it stands on work as on any page.
  if (e.key === 'Tab' || ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('#boardSetup button'))) return true;
  const done = e.key === 'Escape' || e.key === 'Enter' || e.key === 'c' || e.key === 'C';
  if (done && !e.repeat) boardSetup.set(false);
  else if (e.key === 'ArrowLeft') boardSetup.stepTab(-1);
  else if (e.key === 'ArrowRight') boardSetup.stepTab(1);
  else if (e.key === 'ArrowUp') stepBoard(-1);
  else if (e.key === 'ArrowDown') stepBoard(1);
  // The other keys belong to the ride, which is waiting.
  e.preventDefault();
  return true;
}

// --- Sharing a replay (H, shareReplay.js) ---
// The picture is taken with the replay really running past the first buoy, behind the
// window, so the wake, the spray and the camera are those of the ride.
const PHOTO_LEAD_S = 2.4;
const PHOTO_WAIT_MS = 4000;   // for map tiles still on their way
const PHOTO_BEFORE_S = { chase: 0.15, buoy: 0.45 };   // a touch before the mark, so it's in the picture

function photoSize({ w, h }) {
  canvas.width = groundCanvas.width = w;
  canvas.height = groundCanvas.height = h;
  photoCut = true;
}

/** Move the replay's clock, also to a moment in the countdown. */
function setReplayClock(t, play) {
  seekGhostTo(0, { play });
  ghostSeekSec = ghostClockOrigin = t;
}

/** The replay at the first buoy, in its own camera, as a canvas `w` by `h`. */
function replayPhoto(w, h) {
  return new Promise((done, fail) => {
    const ghost = watchedLap();
    // Some courses have a buoy right at the start line.
    const first = stopsOf(ghost).stops.find(stop => stop.passS > 2);
    const at = first ? first.passS - (PHOTO_BEFORE_S[shotNow()] || 0) : ghostDurationSec() / 2;
    photo = { w, h, at, from: ghostPlaybackTimeSec(), late: performance.now() + 15000, started: false, done, fail };
  });
}

function endPhoto() {
  const p = photo;
  photo = null;
  const { w, h } = canvasLayoutSize();
  photoSize({ w, h });
  setReplayClock(p.from, false);
}

/** Are the map tiles for this view in, or known to be missing? */
function mapInView() {
  const r = geoCanvasTransform && !underWater() ? currentGeoTilePlan(false) : null;
  for (const { z, tx0, tx1, ty0, ty1 } of r ? [...(r.backdrop || []), r] : []) {
    for (let y = Math.max(0, ty0); y <= Math.min(ty1, (1 << z) - 1); y++) {
      for (let x = tx0; x <= tx1; x++) {
        const status = geoTileCache.get(geoTileKey(z, wrapTileX(x, z), y))?.status;
        if (status !== 'ok' && status !== 'error') return false;
      }
    }
  }
  return true;
}

// Right after a frame was drawn. First that frame goes behind the window.
function stepPhoto() {
  if (!shareReplay.covers) return shareReplay.cover(pictureLayers());
  if (!photo) return;
  if (!ghostReplay || performance.now() > photo.late) {
    const { fail } = photo;
    endPhoto();
    fail(new Error('too slow'));
  } else if (!photo.started) {
    photo.started = true;
    photoSize(photo);
    setReplayClock(photo.at - PHOTO_LEAD_S, true);
  } else if (ghostPlaybackTimeSec() >= photo.at) {
    // Right after opening a link the map isn't all there yet. Everything hangs still for it.
    photo.waitTill ??= performance.now() + PHOTO_WAIT_MS;
    if (performance.now() < photo.waitTill && !mapInView()) return setGhostPreviewPlaying(false);
    const { w, h, done } = photo;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const c = out.getContext('2d');
    c.fillStyle = '#16242d';
    c.fillRect(0, 0, w, h);
    for (const layer of pictureLayers()) if (layer.width && layer.height) c.drawImage(layer, 0, 0, w, h);
    endPhoto();
    done(out);
  }
}

// On a page of one's own, the link leads back there, to try it out.
const HOME_PAGE = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)|\.local$/;
const linkBase = () => (HOME_PAGE.test(location.hostname) ? location.origin + location.pathname : SIM_ADDRESS);

/** What the window shows: { info, note }, or { problem } when it can't be shared. */
async function replayToShare() {
  const ghosts = cast ? cast.mates.map(m => m.ghost) : [currentGhost];
  const on = watchedLap();
  const eye = isChaseZoom() && shot.view === 'chase' && padChase
    ? { behindM: padChase.behindM, heightM: padChase.heightM - (padChase.sinkM || 0), orbit: padChase.orbit } : null;
  const view = isChaseZoom() ? shot.view : zoomStop(zoomStopIndex).id;
  const course = currentTrack.name || 'eFoil Racing';
  const credit = document.getElementById('geoAttribution')?.textContent || '';
  const track = highScoreManager.sharedCourse(currentTrackKey);
  if (!track) return { problem: 'Only replays on the shared courses can be sent. Nobody else has this one.' };
  const { ids, failed } = await highScoreManager.sharedLapIds(ghosts, currentTrackKey);
  const known = ghosts.map((ghost, i) => ({ ghost, id: ids[i] })).filter(g => g.id);
  const link = replayLink({
    base: linkBase(), track: track.replace(/^saved_/, ''), laps: known.map(g => g.id),
    on: known.find(g => g.ghost === on)?.id, view, eye, path: pathIsShown(currentTrack)
  });
  if (!link) {
    if (ghosts.every(g => g.onlyYou)) {
      return { problem: 'Only you can see this lap. To let others open it, turn on \u201cShare my laps with the simulator\u201d in the eFoil Racing app, under Settings, Privacy.' };
    }
    return { problem: failed ? 'Couldn\u2019t reach the leaderboard. Try again in a moment.'
      : ghosts.length > 1 ? 'None of these laps is on the leaderboard, so nobody else can open them.'
        : 'This lap isn\u2019t on the leaderboard, so nobody else can open it. Save a lap when you finish it, then share that.' };
  }
  // The app's own laps are not on our board.
  keepLaps(known.map(g => g.id).filter(id => !id.startsWith('app:')));
  const missing = ghosts.length - known.length;
  const names = known.map(g => ghostNameText(g.ghost) || 'Rider');
  return {
    note: missing ? `${missing === 1 ? 'One lap is' : `${missing} laps are`} not on the leaderboard, so the link leaves ${missing === 1 ? 'it' : 'them'} out.` : '',
    info: {
      link, course, credit,
      riders: known.map((g, i) => ({ name: names[i], time: formatLapShort(g.ghost.time), note: g.ghost.real ? 'on water' : '' })),
      title: `${course}: ${names.length === 1 ? names[0] : `${names.length} riders`}`,
      file: `efoil-replay-${course.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`
    }
  };
}

let shareWasPlaying = false;
const shareReplay = createShareReplay({
  root: document.getElementById('shareReplay'),
  bindTap: bindChromeTap,
  make: replayToShare,
  photo: () => {
    const { w, h } = cardSize(window.innerWidth, window.innerHeight);
    return replayPhoto(w, h);
  },
  onOpen() {
    shareWasPlaying = isGhostPreviewPlaying();
    setGhostPreviewPlaying(false);
    AudioManager.pauseMusic();
    AudioManager.pauseWind();
  },
  onClose() {
    if (photo) endPhoto();
    if (ghostReplay && shareWasPlaying) setGhostPreviewPlaying(true);
  }
});

function handleShareKey(e) {
  if (!shareReplay.open) return false;
  if (e.key === 'Tab' || ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('#shareReplay button'))) return true;
  if ((e.key === 'Escape' || e.key === 'h' || e.key === 'H') && !e.repeat) shareReplay.set(false);
  e.preventDefault();
  return true;
}

// --- Opening a shared replay ---
/** The replay in the address is over: a reload shouldn't bring it back. */
function forgetLinkedReplay() {
  linkedReplay = null;
  dropLinkPath();
  if (new URLSearchParams(location.search).has('replay')) history.replaceState({}, '', withoutReplay(location.href));
}

/** The course of the link is on. Fetch its laps and start them, once sound may play. */
async function playLinkedReplay() {
  const want = linkedReplay;
  const key = currentTrackKey;
  const still = () => linkedReplay === want && currentTrackKey === key && !lapActive && !atlas.open && !camFlight;
  sayLink('Loading the replay\u2026');
  let { ghosts, gone, failed } = await highScoreManager.loadLinked(want.laps, key);
  for (let i = 1; failed && i < LINK_TRIES && still(); i++) {
    await new Promise(r => setTimeout(r, 1000));
    ({ ghosts, gone, failed } = await highScoreManager.loadLinked(want.laps, key));
  }
  if (!still()) {
    forgetLinkedReplay();
    return sayLink('');
  }
  if (!ghosts.length) {
    if (failed) dropLinkPath();
    else forgetLinkedReplay();
    return sayLink(failed ? LINK_FAILED
      : 'These laps are no longer on the leaderboard.', 8000);
  }
  // The first tap turns the sound on. The boards wait for it before the line.
  startReplay(ghosts, { count: true, view: want.view, on: want.on, eye: want.eye });
  const since = performance.now();
  if (!soundCheckDone()) setGhostPreviewPlaying(false);
  while (!soundCheckDone() && (soundDialog.open || performance.now() - since < 5000)) {
    await new Promise(r => setTimeout(r, 100));
    if (!ghostReplay || linkedReplay !== want) return sayLink('');
  }
  if (!isGhostPreviewPlaying()) setReplayClock(-COUNT_S, true);
  const missing = gone + failed;
  sayLink(missing ? `${missing === 1 ? 'One lap is' : `${missing} laps are`} no longer there.` : '', 5000);
}

function toggleGhostLabel() {
  boardState.showLabel = !boardState.showLabel;
  saveBoardState(boardState);
  syncGhostLabelBtn();
}

function syncGhostLabelBtn() {
  const btn = document.getElementById('ghostLabelBtn');
  btn.textContent = keyLabel(boardState.showLabel ? 'N Hide ghost name' : 'N Show ghost name');
}

boardSetup = createBoardSetup({
  root: document.getElementById('boardSetup'),
  draw: drawBoardPortrait,
  bindTap: bindChromeTap,
  onPick: pickPart,
  // The ride waits, a timed lap and its clock too.
  onOpen() {
    for (const key of Object.keys(keys)) keys[key] = false;
    setupPausedRide = !atlas.open && !rideSimPaused;
    if (setupPausedRide) pauseRideSim();
  },
  onClose() {
    if (setupPausedRide) resumeRideSim({ music: true });
    setupPausedRide = false;
  }
});
let setupPausedRide = false;
boardSetup.show(boardState);
bindChromeTap(document.getElementById('boardSetupBtn'), openBoardSetup);
bindChromeTap(document.getElementById('ghostLabelBtn'), toggleGhostLabel);
bindChromeTap(document.getElementById('editTrackLink'), editCurrentTrack);
syncGhostLabelBtn();


requestAnimationFrame(gameLoop);

// Make these variables accessible globally for the highscore system
window.currentTrackKey = currentTrackKey;
window.trackConfigs = trackConfigs;
window.updateGhostStats = updateGhostStats;
window.setKeepCurrentGhost = setKeepCurrentGhost;
window.keepCurrentGhost = keepCurrentGhost;
window.ghostDataMap = ghostDataMap;
window.startLap = startLap; // Expose startLap function

// Add a helper function to enable ghost racing for debugging
window.enableGhostRacing = function() {
  if (ghostReplay) setGhostReplay(false);
  const ghost = ghostDataMap.get(currentTrackKey);
  if (ghost) {
    currentGhost = ghost;
    setKeepCurrentGhost(true);
    showGhost = true;
    
    // Update checkboxes if they exist
    
    const showGhostCheckbox = document.getElementById('showGhost');
    if (showGhostCheckbox) {
      showGhostCheckbox.checked = true;
    }
    
    startGhostPreview();
    updateGhostStats();
    return true;
  } else {
    console.log("No ghost data available for track: " + currentTrackKey);
    return false;
  }
};

// Add a helper to disable ghost racing too
window.disableGhostRacing = function() {
  if (ghostReplay) setGhostReplay(false);
  showGhost = false;
  
  const showGhostCheckbox = document.getElementById('showGhost');
  if (showGhostCheckbox) {
    showGhostCheckbox.checked = false;
  }
  
  return true;
};

// Add this function after handleLapTiming function
function debugDirectionalCrossing() {
    // Only run for tracks with a directional finish gate
    if (!currentTrack.directionalFinishGate) return;
    
    // Check if crossing the finish gate
    if (computedGates && computedGates.finish) {
        const isIntersecting = lineIntersection(
            prevPos.x, prevPos.y,
            pos.x, pos.y,
            computedGates.finish.x1, computedGates.finish.y1,
            computedGates.finish.x2, computedGates.finish.y2
        );
        
        if (isIntersecting) {
            // Check direction
            const moveVectorX = pos.x - prevPos.x;
            const isLeftToRight = moveVectorX > 0;
            
            console.log(`Sicily finish gate crossed: ${isLeftToRight ? 'LEFT TO RIGHT ✓' : 'RIGHT TO LEFT ✗'}`);
        }
    }
}

// Create fullscreen button
createFullscreenButton();
updatePathButtonState();

// Inside the app its Close button keeps clear of what is open, topmost first.
{
  const byId = id => document.getElementById(id);
  const menuRoots = ['viewChrome', 'rideMeter', 'rideChrome', 'brandMark'].map(byId);
  const mapRoots = ['atlasHud', 'atlasRace', 'atlasConfirm', 'viewChrome'].map(byId);
  keepTopClear();
  const inApp = keepCloseClear({
    openPanel: () => soundDialog.open ? [soundDialog]
      : signIn.open ? [byId('signIn')]
      : shareReplay.open ? [byId('shareReplay')]
      : highScoreManager.overlay.style.display === 'flex' ? [highScoreManager.overlay]
      : boardSetup.open ? [byId('boardSetup')]
      : atlas.open ? mapRoots
      : padMenu.open ? [byId('padMenu')]
      : chromeMenuOpen() ? menuRoots
      : null
  });
  // Next to the app's Close, which leaves the simulator, ours only goes back to the ride.
  if (inApp) {
    for (const b of [highScoreManager.board.querySelector('.lb-close'), ...document.querySelectorAll('.signDone, .shareDone')]) {
      b.textContent = 'Back';
    }
  }
}
