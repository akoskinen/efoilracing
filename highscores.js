import { pauseGame, resumeGame } from './engine.js';
import {
  SIM_BRAND, SIM_BOARD, askName, cloudBase, fetchLaps, fetchLap, postLap, deleteLapsAsking,
  normalizeLap, lapMatches, ghostTopKmh
} from './cloud.js';
import {
  cleanCountry, countryFlag, countryName, countryChoices, savedCountry, rememberCountry
} from './countries.js';
import {
  packLeaderboardGhostFrame, sampleGhostFrames, layoutKey, layoutOrigin, coursePlaceLabel, isSharedCourse
} from './trackSchema.js';
import { fetchRealLaps, fetchRealLap, findLayout } from './realLaps.js';
import {
  canSignIn, fetchMe, fetchOwnLap, fetchOwnLaps, fetchSimBoard, fetchSimLap, keptKey, pickCountry, riderCountry, setupText, withOwnLaps
} from './simBoard.js';
import { setupCode, setupNames } from './foilSetup.js';
import { CAST_MAX } from './replayCast.js';
import { takePicture } from './backdrop.js';
import { keyIsForField } from './keyFocus.js';
import { guestId, leaderRows, ownLaps } from './lapRules.js';
import { markSvg, marksOf } from './lapMarks.js';
import { createPadFocus, heldSteps } from './padFocus.js';
import { padHints } from './padIcons.js';

function formatLap(sec) {
  const t = Math.max(0, Number(sec) || 0);
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

function formatWhen(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  return d.toLocaleDateString(undefined, d.getFullYear() === now.getFullYear()
    ? { day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short', year: 'numeric' }).replace(/ /g, '\u00a0');
}

// Every registered course with the same layout as `trackKey`, this one first.
// Laps from all of them share one leaderboard.
function layoutCourseKeys(trackKey) {
  const configs = window.trackConfigs || {};
  const own = configs[trackKey];
  const key = own ? layoutKey(own) : null;
  if (!key) return [trackKey];
  const keys = [trackKey];
  for (const [other, track] of Object.entries(configs)) {
    if (other !== trackKey && layoutKey(track) === key) keys.push(other);
  }
  return keys;
}

const isShared = trackKey => isSharedCourse(trackKey, (window.trackConfigs || {})[trackKey]);

// Where this device keeps a course's laps. Every draft and every share link is
// ridden under the same key, so theirs go by layout, or one track's laps would
// turn up on the next.
const layoutStore = layout => `highscores_own_${layout}`;

function lapStore(trackKey) {
  const own = trackKey === 'draft' || trackKey === 'custom';
  const layout = own && layoutKey((window.trackConfigs || {})[trackKey]);
  return layout ? layoutStore(layout) : `highscores_${trackKey}`;
}

function placeOf(trackKey) {
  const track = (window.trackConfigs || {})[trackKey];
  return track ? coursePlaceLabel(track.name) : '';
}

function ghostShift(fromKey, toKey) {
  const configs = window.trackConfigs || {};
  if (!fromKey || fromKey === toKey || !configs[fromKey] || !configs[toKey]) return { x: 0, y: 0 };
  const a = layoutOrigin(configs[fromKey]);
  const b = layoutOrigin(configs[toKey]);
  return { x: b.x - a.x, y: b.y - a.y };
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// The name a rider last saved a lap under, offered again next time.
const NICKNAME_KEY = 'efoil_nickname';

export function lastNickname() {
  try { return (localStorage.getItem(NICKNAME_KEY) || '').slice(0, 24); } catch { return ''; }
}

/** The name to offer for a lap: the signed-in rider's, or the last one typed here. */
export function offeredName() {
  return (keptKey()?.rider || '').trim().slice(0, 24) || lastNickname();
}

/** Whether a lap under this name is the signed-in rider's own, and gets the badge. */
function isSignedName(name) {
  const rider = (keptKey()?.rider || '').trim().slice(0, 24);
  return !!rider && name === rider;
}

/** The country to offer for a lap: the signed-in rider's, or the last one picked here. */
function offeredCountry() {
  return riderCountry() ?? savedCountry();
}

function rememberNickname(name) {
  try { if (name) localStorage.setItem(NICKNAME_KEY, name); } catch {}
}

function padConnected() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of list) if (pad && pad.connected) return true;
  return false;
}

// The buttons a dialog reads, on any connected pad.
function padFaceButtons() {
  const out = { cross: false, circle: false, square: false, l1: false, r1: false, options: false, up: false, down: false, left: false, right: false };
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of list) {
    if (!pad || !pad.connected) continue;
    const on = (i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
    out.cross = out.cross || on(0);
    out.circle = out.circle || on(1);
    out.square = out.square || on(2);
    out.l1 = out.l1 || on(4);
    out.r1 = out.r1 || on(5);
    out.options = out.options || on(9);
    out.up = out.up || on(12);
    out.down = out.down || on(13);
    out.left = out.left || on(14);
    out.right = out.right || on(15);
  }
  return out;
}

// A few words at the bottom of the screen, over the leaderboard too, gone after a moment.
function showNote(text, ms = 2000) {
  const note = el('div', '', text);
  note.style.cssText = 'position:fixed;bottom:100px;left:50%;transform:translateX(-50%);background:rgba(38,50,58,0.95);color:#fff;padding:10px 18px;border-radius:999px;z-index:1100;font-family:Helvetica,system-ui,sans-serif';
  document.body.appendChild(note);
  setTimeout(() => note.remove(), ms);
}

// The app's list has no distance or top speed; they come with each ride. Only
// the fastest few are looked up, so opening the board stays light.
const REAL_STATS = 10;
// How many of a rider's own laps are tried for the best, should a ride be missing.
const BEST_TRIES = 3;

const KIND_CHOICES = [
  ['all', 'All'],
  ['real', 'On water'],
  ['sim', 'Simulator'],
  // The app's own board of simulator laps, on its official courses only.
  ['app', 'eFoil Racing board']
];
// Leaderboard columns. `num` columns are right-aligned. `first` is the
// direction a column sorts in on its first tap: fastest or shortest first.
const COLUMNS = [
  { key: 'rider', label: 'Rider', first: 1 },
  { key: 'brand', label: 'Brand', first: 1 },
  { key: 'setup', label: 'Setup', first: 1 },
  { key: 'country', label: 'Representing', first: 1 },
  { key: 'line', label: 'Line', num: true, first: 1 },
  { key: 'avg', label: 'Avg', num: true, first: -1 },
  { key: 'top', label: 'Top', num: true, first: -1 },
  { key: 'time', label: 'Time', num: true, first: 1 }
];

function lapAvgKmh(lap) {
  return lap.distance > 0 && lap.time > 0 ? lap.distance / lap.time * 3.6 : 0;
}

// What a column sorts by. An empty value ('' or 0) always sorts last.
function sortValue(lap, key) {
  switch (key) {
    case 'rider': return lap.nickname.toLowerCase();
    case 'brand': return `${lap.brand} ${lap.board}`.toLowerCase();
    case 'setup': return lap.setup ? setupNames(lap.setup).join(' ') : '';
    case 'country': return lap.country ? countryName(lap.country).toLowerCase() : '';
    case 'line': return lap.distance || 0;
    case 'avg': return lapAvgKmh(lap);
    case 'top': return lap.topKmh || 0;
    default: return lap.time;
  }
}

function sortLaps(laps, sort) {
  if (!sort || sort.key === 'time') {
    return sort && sort.dir < 0 ? laps.slice().reverse() : laps;
  }
  return laps
    .map((lap, index) => ({ lap, index, v: sortValue(lap, sort.key) }))
    .sort((a, b) => {
      const ea = a.v === '' || a.v === 0;
      const eb = b.v === '' || b.v === 0;
      if (ea !== eb) return ea ? 1 : -1;
      const d = typeof a.v === 'string' ? a.v.localeCompare(b.v) : a.v - b.v;
      return d * sort.dir || a.index - b.index;
    })
    .map(item => item.lap);
}

// One lap seen twice (the cloud copy and this device's copy) keeps every
// field either copy has.
function mergeLap(a, b) {
  const out = { ...a };
  for (const key of ['distance', 'topKmh', 'country', 'setup', 'colour', 'riderName']) {
    if (!out[key] && b[key]) out[key] = b[key];
  }
  if (!(out.ghostData && out.ghostData.length > 1) && b.ghostData && b.ghostData.length > 1) {
    out.ghostData = b.ghostData;
    out.hasGhost = true;
  }
  return out;
}

/** The mark after the name of a rider who was signed in with the eFoil Racing app. */
function verifiedBadge() {
  const badge = el('span', 'lb-verified');
  badge.title = 'Signed in with the eFoil Racing app';
  badge.innerHTML = `${markSvg('verified')}<span>verified</span>`;
  return badge;
}

/** And the one for a lap ridden on the water. */
function waterBadge() {
  const badge = el('span', 'lb-verified lb-water');
  badge.title = 'Ridden on the water';
  badge.innerHTML = `${markSvg('water')}<span>on water</span>`;
  return badge;
}

function numberCell(value, digits, unit) {
  const cell = el('span', 'lb-num');
  if (!(value > 0)) {
    cell.append(el('span', 'lb-none', '—'));
    return cell;
  }
  cell.append(value.toLocaleString(undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  cell.append(el('span', 'lb-unit', unit));
  return cell;
}

const RIDER_CHOICES = [
  ['all', 'All'],
  ['signed', 'Signed in']
];
// The days count back from now. See lapRules.js for who gets how many rows in each.
const PERIOD_CHOICES = [
  ['day', '24 hours'],
  ['week', '7 days'],
  ['season', 'Season'],
  ['all', 'All time']
];

export class HighScoreManager {
  /**
   * `mySetup()` is what the rider has on, `trySetup(setup)` puts it on and says if it could.
   * `replayBlocked()` says why nothing can be replayed now, and `startReplay(ghosts)` does it.
   */
  constructor({ mySetup, trySetup, replayBlocked, startReplay, signIn, onDeleted } = {}) {
    this.onDeleted = onDeleted;
    this.signIn = signIn;
    this.replayBlocked = replayBlocked;
    this.startReplay = startReplay;
    // Picking laps to replay together: id → lap, kept as the filters change.
    this.picking = false;
    this.picked = new Map();
    this.pickLoading = '';
    // The line the arrow keys and the D-pad are on. A finger needs none.
    this.cursor = null;
    this.mySetup = mySetup;
    this.trySetup = trySetup;
    this.injectStyles();
    this.overlay = this.createOverlay();
    this.inputForm = this.createInputForm();
    this.board = this.createBoard();
    this.isVisible = false;
    // Asks the game for a picture of the ride to stand in front of, see cover().
    this.wantsPicture = false;
    this.transitionTimer = null;
    this.gamePaused = false;
    this.filters = { kind: 'all', riders: 'all', period: 'all', brand: 'all' };
    // The riders whose other laps are shown, by the id of the lap that has their row.
    this.opened = new Set();
    this.sort = { key: 'time', dir: 1 };
    this.trackKey = null;
    this.courseKeys = [];
    this.localLaps = [];
    this.remoteLaps = [];
    this.cloudLoaded = false;
    this.realLaps = [];
    this.cloudBrands = [];
    this.brands = [SIM_BRAND];
    this.cloudNote = '';
    this.realNote = '';
    this.ownNote = '';      // about the signed-in rider's own ones
    this.inApp = false;     // the eFoil Racing app knows this course
    this.realSeq = 0;
    this.loadSeq = 0;
    this.editing = false;
    this.selected = new Set();
    this.editArm = 0;
    this.setupListeners();
  }

  injectStyles() {
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      #highscore-overlay {
        position: fixed;
        inset: 0;
        width: 100%;
        height: 100%;
        height: 100dvh;
        background: rgba(8, 14, 18, 0);
        display: none;
        z-index: 1000;
        color: #fff;
        font-family: Helvetica, system-ui, sans-serif;
        transition: background 0.45s ease;
      }
      .highscore-overlay-visible { background: rgba(8, 14, 18, 0.28) !important; }
      .highscore-input, .lb {
        opacity: 0;
        transform: translateY(8px);
        transition: opacity 0.45s ease, transform 0.45s ease;
      }
      .highscore-content-visible { opacity: 1 !important; transform: none !important; }

      .highscore-input {
        position: absolute;
        left: 50%;
        top: 50%;
        transform: translate(-50%, -46%);
        width: min(420px, calc(100vw - 32px));
        box-sizing: border-box;
        background: #12181c;
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 16px;
        padding: 28px 24px 22px;
        text-align: center;
      }
      .highscore-content-visible.highscore-input { transform: translate(-50%, -50%) !important; }
      .highscore-input h2 { margin: 0 0 6px; font-size: 22px; font-weight: 650; }
      .highscore-input .lap-time {
        margin: 0 0 16px;
        font-variant-numeric: tabular-nums;
        font-size: 28px;
        font-weight: 700;
      }
      .highscore-input input {
        width: 100%;
        box-sizing: border-box;
        font: inherit;
        font-size: 18px;
        text-align: center;
        background: #0c1216;
        border: 1px solid rgba(255,255,255,0.16);
        color: #fff;
        border-radius: 10px;
        padding: 12px;
        margin: 0 0 16px;
      }
      .highscore-input select {
        width: 100%;
        min-height: 46px;
        box-sizing: border-box;
        font: inherit;
        font-size: 16px;
        background: #0c1216;
        border: 1px solid rgba(255,255,255,0.16);
        color: #fff;
        border-radius: 10px;
        padding: 0 12px;
        margin: 0 0 16px;
      }
      .highscore-input .lb-field-label {
        display: block;
        margin: 0 0 6px;
        text-align: left;
        font-size: 11px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.5);
      }
      .highscore-input .lb-pad-hint {
        display: flex;
        justify-content: center;
        gap: 18px;
        margin: 12px 0 0;
        font-size: 12px;
        color: rgba(255,255,255,0.55);
      }
      .highscore-input .lb-pad-hint[hidden] { display: none; }
      :is(.lb-pad-hint, .lb-pick-keys) span { display: inline-flex; align-items: center; }
      .lb-pick-keys span { margin-right: 16px; }
      .highscore-input .lb-actions { display: flex; gap: 8px; justify-content: center; }
      .highscore-input button {
        min-height: 44px;
        padding: 0 18px;
        border: none;
        border-radius: 999px;
        font: inherit;
        font-size: 15px;
        cursor: pointer;
      }
      #save-btn { background: #fff; color: #12181c; font-weight: 650; }
      #cancel-btn { background: rgba(255,255,255,0.1); color: #fff; }

      /* The leaderboard looks like the board setup: the ride, blurred, behind it. */
      .lb {
        position: relative;
        overflow: hidden;
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        padding:
          max(24px, var(--safe-top))
          max(36px, env(safe-area-inset-right))
          0
          max(36px, env(safe-area-inset-left));
        background: #0b151c;
        font-family: system-ui, -apple-system, Helvetica, sans-serif;
      }
      .lb > * { position: relative; z-index: 1; }
      .lb > .lb-behind { position: absolute; inset: 0; z-index: 0; }
      .lb-behind { pointer-events: none; }
      .lb-behind canvas {
        position: absolute;
        inset: -4%;
        width: 108%;
        height: 108%;
        filter: blur(9px) brightness(.8);
      }
      .lb:not(.pictured) .lb-behind canvas { display: none; }
      .lb-behind::after {
        content: '';
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(8,18,26,.62), rgba(8,18,26,.5) 34%, rgba(6,14,20,.72));
      }
      .lb-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
      }
      .lb-kicker {
        margin: 0;
        font-size: 12px;
        letter-spacing: 0.16em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.55);
      }
      .lb h2 { margin: 2px 0 0; font-size: clamp(22px, 3vw, 34px); font-weight: 680; letter-spacing: -0.02em; }
      .lb-close {
        min-width: 76px;
        min-height: 44px;
        padding: 0 18px;
        border-radius: 10px;
        border: 0;
        background: #fff;
        color: #08202e;
        font: inherit;
        font-size: 15px;
        font-weight: 650;
        cursor: pointer;
      }
      .lb-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 10px 40px;
        margin: 16px 0 8px;
      }
      .lb-filter { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
      .lb-filter-label {
        font-size: 13px;
        color: #b9cad5;
      }
      .lb-seg { display: flex; flex-wrap: wrap; gap: 0 20px; }
      .lb-choice[hidden], .lb-filter[hidden] { display: none; }
      .lb-choice {
        min-width: 32px;
        min-height: 44px;
        padding: 3px 0 0;
        text-align: left;
        border: 0;
        border-bottom: 3px solid transparent;
        background: none;
        color: #c9d7df;
        font: inherit;
        font-size: 16px;
        cursor: pointer;
      }
      .lb-choice[aria-pressed="true"] {
        color: #fff;
        font-weight: 600;
        border-bottom-color: #7fd4ff;
      }
      .lb button:focus-visible { outline: 2px solid #7fd4ff; outline-offset: 3px; }
      .lb-status:empty { display: none; }
      .lb-status {
        min-height: 1.2em;
        margin: 0 0 8px;
        font-size: 13px;
        color: rgba(255,255,255,0.55);
      }
      /* The table scrolls both ways inside .lb-scroll: rows sideways on a
         phone, with the header pinned on top and the rider pinned on the left. */
      .lb-list { flex: 1; min-height: 0; }
      .lb-scroll {
        height: 100%;
        box-sizing: border-box;
        overflow: auto;
        padding: 0 0 max(16px, env(safe-area-inset-bottom));
        overscroll-behavior: contain;
        scrollbar-color: rgba(255,255,255,.35) transparent;
      }
      /* The same picture twice more: between the rows and the header, and between
         the riders and the cells that slide under them. What scrolls goes out of
         sight there, and the pinned parts need no boxes of their own. */
      .lb-strip {
        position: absolute;
        inset: 0 0 auto;
        height: 44px;
        z-index: 2;
        overflow: hidden;
        pointer-events: none;
        -webkit-mask-image: linear-gradient(#000 78%, transparent);
        mask-image: linear-gradient(#000 78%, transparent);
      }
      .lb-strip.is-side {
        inset: 0 auto 0 0;
        width: 0;
        height: auto;
        z-index: 0;
        -webkit-mask-image: none;
        mask-image: none;
      }
      .lb-strip .lb-behind { position: absolute; background: #0b151c; }
      .lb-table {
        /* Shares equal to the least widths, or one wide column stretches all the others. */
        --lb-cols: minmax(210px, 210fr) minmax(112px, 112fr) minmax(224px, 224fr) minmax(124px, 124fr)
          5.6rem 6.4rem 6.4rem 7.4rem 5.2rem;
        width: max-content;
        min-width: 100%;
      }
      .lb-header, .lb-row {
        display: grid;
        grid-template-columns: var(--lb-cols);
        column-gap: 16px;
        align-items: center;
      }
      .lb-header {
        position: sticky;
        top: 0;
        z-index: 3;
        padding: 0 16px 0 0;
      }
      .lb-head-cell {
        font-size: 13px;
        color: #b9cad5;
        white-space: nowrap;
      }
      .lb-head-cell.is-num { text-align: right; }
      .lb-sort {
        min-height: 44px;
        padding: 0;
        border: none;
        background: none;
        color: inherit;
        font: inherit;
        letter-spacing: inherit;
        text-transform: inherit;
        cursor: pointer;
        width: 100%;
        text-align: inherit;
        white-space: nowrap;
      }
      .lb-sort:hover { color: rgba(255,255,255,0.8); }
      .lb-sort[aria-pressed="true"] { color: #fff; }
      .lb-sort .lb-arrow { display: inline-block; width: 1em; text-align: center; }
      .lb-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
      .lb-row {
        min-height: 64px;
        padding: 0 16px 0 0;
        border-top: 1px solid rgba(255,255,255,0.16);
      }
      .lb-lead {
        position: sticky;
        left: 0;
        z-index: 1;
        align-self: stretch;
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
        padding: 10px 8px 10px 13px;
        border-left: 3px solid transparent;
        container: lead / inline-size;
      }
      /* The picture under the rider hides the row's own line and tint. */
      .lb-row .lb-lead { margin-top: -1px; border-top: 1px solid rgba(255,255,255,0.16); }
      .lb-row.is-real .lb-lead { border-left-color: #7ec8e3; }
      .lb-row.is-sim .lb-lead { border-left-color: #e0b15a; }
      .lb-rank {
        flex: 0 0 1.8rem;
        font-variant-numeric: tabular-nums;
        font-size: 15px;
        color: rgba(255,255,255,0.55);
      }
      .lb-header .lb-rank { font-size: 13px; color: inherit; }
      .lb-who, .lb-gear { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .lb-name { font-size: 16px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      /* A long place name must not widen the column: it pushed the time out of sight. */
      .lb-who { flex: 1; contain: inline-size; }
      .lb-who .lb-when { white-space: normal; }
      .lb-nameline { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .lb-verified {
        flex: none;
        display: inline-flex;
        align-items: center;
        gap: 3px;
        font-size: 10.5px;
        font-weight: 500;
        line-height: 1;
        color: #6fdc96;
      }
      .lb-verified svg { width: 13px; height: 13px; }
      .lb-water { color: #7cc8f5; }
      /* The name comes first. The time's column says it in words as well. */
      .lb-water span { display: none; }
      @container lead (min-width: 250px) { .lb-water span { display: inline; } }
      @container lead (max-width: 170px) { .lb-verified:has(+ .lb-water) span { display: none; } }
      /* The whole of the rider's cell opens their other laps. */
      .lb-more {
        flex: none;
        padding: 0;
        border: none;
        background: none;
        color: #7fd4ff;
        font: inherit;
        font-size: 13px;
        cursor: pointer;
      }
      .lb-more::after { content: ''; position: absolute; inset: 0; }
      .lb:is(.editing, .picking) .lb-more::after { inset: 50% 0 0 50%; }
      .lb-row.is-more .lb-who { opacity: .75; }
      .lb-brand { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .lb-board, .lb-when { font-size: 13px; color: rgba(255,255,255,0.62); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .lb-country { font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .lb-flag { margin-right: 6px; }
      .lb-num {
        font-variant-numeric: tabular-nums;
        font-size: 15px;
        text-align: right;
        white-space: nowrap;
      }
      .lb-unit { margin-left: 3px; font-size: 12px; color: rgba(255,255,255,0.5); }
      .lb-none { color: rgba(255,255,255,0.32); }
      .lb-places { margin: 4px 0 0; font-size: 13px; color: rgba(255,255,255,0.62); }
      .lb-places[hidden] { display: none; }
      /* Where not all of it fits, the time and Race come right after the rider.
         They were out of sight on a phone (Piet, 30 December 2026). */
      @media (max-width: 1360px) {
        .lb-table {
          --lb-cols: minmax(210px, 210fr) 7.4rem 5.2rem minmax(112px, 112fr) minmax(224px, 224fr) minmax(124px, 124fr)
            5.6rem 6.4rem 6.4rem;
        }
        :is(.lb-header, .lb-row) > * { order: 2; }
        :is(.lb-header, .lb-row) > .lb-lead { order: 0; }
        :is(.lb-header, .lb-row) > :is(:nth-child(8), :nth-child(9)) { order: 1; }
      }
      .lb-timecell { display: flex; flex-direction: column; align-items: flex-end; gap: 2px; }
      .lb-source {
        font-size: 10px;
        letter-spacing: 0.12em;
        text-transform: uppercase;
        white-space: nowrap;
      }
      .is-real .lb-source { color: #7ec8e3; }
      .is-sim .lb-source { color: #e0b15a; }
      .lb-time {
        font-variant-numeric: tabular-nums;
        font-size: 20px;
        font-weight: 700;
        text-align: right;
      }
      .lb-racecell { display: flex; justify-content: flex-end; }
      .lb-setup { display: flex; align-items: center; justify-content: space-between; gap: 10px; min-width: 0; }
      .lb-try {
        flex: none;
        min-width: 52px;
        min-height: 44px;
        padding: 0 8px;
        border: none;
        background: none;
        color: #7fd4ff;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-try:hover { color: #fff; }
      .lb-worn { flex: none; padding: 0 8px; font-size: 13px; color: rgba(255,255,255,0.42); }
      .highscore-input .lap-name-note { margin: -8px 0 14px; font-size: 14px; line-height: 1.4; color: #7fd4ff; }
      .highscore-input .lap-name-note[hidden] { display: none; }
      .highscore-input .lap-name-note .lb-verified { font-size: 13px; }
      .highscore-input .lap-posting { margin: -4px 0 16px; font-size: 14px; line-height: 1.4; color: #7fd4ff; }
      .highscore-input .lap-posting[hidden] { display: none; }
      .highscore-input .lap-posting button { display: block; min-height: 44px; margin: 4px auto 0; }
      .highscore-input .lap-setup { margin: -6px 0 14px; font-size: 14px; color: rgba(255,255,255,0.7); }
      .lb-race {
        min-height: 44px;
        padding: 0 16px;
        border: none;
        border-radius: 10px;
        background: rgba(255,255,255,0.1);
        color: #fff;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-race.pad-at { padding-inline: 8px; white-space: nowrap; }
      .pad-connected .lb-close { padding-inline: 14px; white-space: nowrap; }
      @media (max-width: 720px) {
        .pad-connected .lb-race.pad-at { padding-inline: 16px; outline-offset: -2px; }
        .pad-connected .lb-race.pad-at::before { display: none; }
        .pad-connected .lb-pickbar { flex-wrap: wrap; }
        .lb .lb-pickbar .lb-pick-keys:has(span) { display: block; order: 1; flex-basis: 100%; }
      }
      .pad-connected .lb-period .lb-seg::before { align-self: center; margin: 0 -6px 0 0; font-size: 15px; }
      .lb-race:hover { background: rgba(255,255,255,0.18); }
      .lb-empty {
        position: sticky;
        left: 0;
        /* Over the shade behind the riders, which would hide its first words. */
        z-index: 1;
        max-width: calc(100vw - 72px);
        padding: 48px 8px;
        text-align: center;
        color: rgba(255,255,255,0.62);
        font-size: 15px;
      }
      .lb-edit {
        display: flex;
        align-items: center;
        gap: 10px;
        margin: 0 0 10px;
      }
      .lb-edit[hidden] { display: none; }
      .lb-edit-label {
        font-size: 12px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.7);
      }
      .lb-edit-count { font-size: 14px; color: rgba(255,255,255,0.78); }
      .lb-edit-all, .lb-edit-delete {
        min-height: 44px;
        padding: 0 16px;
        border: none;
        border-radius: 10px;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-edit-all { background: rgba(255,255,255,0.1); color: #fff; }
      .lb-edit-delete { margin-left: auto; background: #c4524a; color: #fff; font-weight: 650; }
      .lb-edit-delete:disabled { opacity: 0.4; cursor: default; }
      .lb-actions { display: flex; align-items: center; gap: 10px; }
      .lb-replay {
        min-height: 44px;
        padding: 0 8px;
        border: none;
        background: none;
        color: #7fd4ff;
        font: inherit;
        font-size: 15px;
        cursor: pointer;
      }
      .lb-replay:hover { color: #fff; }
      .lb-replay[hidden] { display: none; }
      .lb-edit .lb-pick-go { background: #fff; color: #10181f; }
      .lb-pick {
        position: relative;
        flex: 0 0 24px;
        height: 24px;
        margin: 0 calc(1.8rem - 24px) 0 0;
        padding: 0;
        border: 1.5px solid rgba(255,255,255,0.5);
        border-radius: 7px;
        background: none;
        cursor: pointer;
      }
      .lb-pick-keys { font-size: 13px; color: rgba(255,255,255,0.7); }
      .lb-row { scroll-margin: 56px 0 12px; }
      .lb.picking .lb-row.lb-row.at { box-shadow: inset 0 0 0 2px #7fd4ff; }
      .lb.picking .lb-row.lb-row.at .lb-lead { box-shadow: inset 2px 0 0 #7fd4ff, inset 0 2px 0 #7fd4ff, inset 0 -2px 0 #7fd4ff; }
      @media (max-width: 700px) { .lb-pick-keys { display: none; } }
      .lb-pick::after { content: ''; position: absolute; inset: -11px; }
      .lb-pick[aria-pressed="true"] { background: #fff; border-color: #fff; color: #10181f; font-weight: 700; }
      .lb.picking .lb-row.no-ride { opacity: 0.45; }
      .lb:is(.editing, .picking) .lb-row:not(.no-ride) { cursor: pointer; }
      .lb:is(.editing, .picking) .lb-row.is-selected { background: linear-gradient(90deg, transparent var(--lb-lead), rgba(127,212,255,0.2) 0); }
      .lb:is(.editing, .picking) .lb-row.is-selected .lb-lead { background: rgba(127,212,255,0.2); }
      @media (max-width: 720px) {
        .lb-table {
          --lb-cols: minmax(150px, 150fr) 6.6rem 4.8rem minmax(110px, 110fr) minmax(220px, 220fr) minmax(120px, 120fr)
            5.2rem 6rem 6rem;
        }
        .lb-header, .lb-row { column-gap: 12px; }
        .lb-time { font-size: 18px; }
        .lb h2 { font-size: 24px; }
        .lb { padding-left: max(20px, env(safe-area-inset-left)); padding-right: max(20px, env(safe-area-inset-right)); }
        .lb-empty { max-width: calc(100vw - 40px); }
      }
      /* A phone held upright: the rider, the time and Race side by side, and the short filters in one line. */
      @media (max-width: 480px) {
        .lb-table {
          --lb-cols: 165px 5.75rem 4.6rem minmax(110px, 110fr) minmax(220px, 220fr) minmax(120px, 120fr)
            5.2rem 6rem 6rem;
        }
        .lb-header, .lb-row { column-gap: 10px; }
        .lb-lead { gap: 8px; padding-left: 9px; padding-right: 2px; }
        .lb-rank { flex-basis: 1.3rem; }
        .lb-nameline { gap: 4px; }
        .lb-verified { font-size: 10px; gap: 2px; }
        .lb-filters { gap: 4px 32px; }
        .lb-filter { order: 1; }
        .lb-filter:first-child, .lb-filter.lb-period { order: 0; }
      }
      /* A phone on its side: hardly any height. */
      @media (max-height: 560px) {
        .lb { padding-top: max(12px, var(--safe-top)); }
        /* Room for the app's Close button after the longest course name (appClose.js). */
        .in-app .lb-head { gap: 64px; }
        .lb-kicker, .lb-filter-label { display: none; }
        .lb-filters { margin: 4px 0; gap: 0 36px; }
        .lb-status { margin: 0 0 4px; }
      }
    `;
    document.head.appendChild(styleEl);
  }

  createOverlay() {
    const overlay = document.createElement('div');
    overlay.id = 'highscore-overlay';
    overlay.addEventListener('pointerdown', (e) => e.stopPropagation());
    overlay.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    document.body.appendChild(overlay);
    return overlay;
  }

  createInputForm() {
    const form = document.createElement('div');
    form.innerHTML = `
      <div class="highscore-input">
        <h2>Save this lap</h2>
        <p class="lap-time"></p>
        <p class="lap-setup" hidden></p>
        <p class="lap-posting" role="status" hidden></p>
        <input type="text" id="nickname-input" maxlength="24" placeholder="Name" autocomplete="name">
        <p class="lap-name-note" role="status" hidden></p>
        <label class="lb-field-label" for="country-input">Representing</label>
        <select id="country-input"></select>
        <div class="lb-actions">
          <button type="button" id="save-btn" onclick="window._tempSaveScore()">Save</button>
          <button type="button" id="cancel-btn" onclick="window._tempHideOverlay()">Cancel</button>
        </div>
        <p class="lb-pad-hint" hidden></p>
      </div>
    `;
    form.querySelector('.lb-pad-hint').append(...padHints([['cross', 'Save'], ['circle', 'Cancel']]));
    return form;
  }

  createBoard() {
    const board = el('div', 'lb');
    const behind = () => {
      const box = el('div', 'lb-behind');
      box.setAttribute('aria-hidden', 'true');
      box.append(document.createElement('canvas'));
      return box;
    };
    board.append(behind());
    const head = el('div', 'lb-head');
    const titles = el('div');
    titles.append(el('p', 'lb-kicker', 'Leaderboard'));
    const title = el('h2');
    title.className = 'track-name';
    titles.append(title);
    const places = el('p', 'lb-places');
    places.hidden = true;
    titles.append(places);
    head.append(titles);
    const close = el('button', 'lb-close', window.matchMedia('(pointer: coarse)').matches ? 'Close' : 'Esc');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close leaderboard');
    const replay = el('button', 'lb-replay', 'Replay laps together');
    replay.type = 'button';
    const actions = el('div', 'lb-actions');
    actions.append(replay, close);
    head.append(actions);
    board.append(head);

    const filters = el('div', 'lb-filters');
    filters.append(this.choiceGroup('Source', 'kind', KIND_CHOICES));
    const riders = this.choiceGroup('Riders', 'riders', RIDER_CHOICES);
    riders.classList.add('lb-riders');
    filters.append(riders);
    const period = this.choiceGroup('Period', 'period', PERIOD_CHOICES);
    period.classList.add('lb-period');
    filters.append(period);
    const brand = el('div', 'lb-filter');
    brand.append(el('span', 'lb-filter-label', 'Brand'));
    const brandSeg = el('div', 'lb-seg lb-brands');
    brand.append(brandSeg);
    filters.append(brand);
    board.append(filters);

    board.append(el('p', 'lb-status'));
    const edit = el('div', 'lb-edit');
    edit.hidden = true;
    edit.append(el('span', 'lb-edit-label', 'Edit'));
    edit.append(el('span', 'lb-edit-count', 'None selected'));
    const all = el('button', 'lb-edit-all', 'All');
    all.type = 'button';
    const remove = el('button', 'lb-edit-delete', 'Delete');
    remove.type = 'button';
    remove.disabled = true;
    edit.append(all, remove);
    board.append(edit);
    const pick = el('div', 'lb-edit lb-pickbar');
    pick.hidden = true;
    pick.append(el('span', 'lb-edit-count lb-pick-count'), el('span', 'lb-pick-keys'));
    const pickAll = el('button', 'lb-edit-all lb-pick-all', 'All');
    const pickNone = el('button', 'lb-edit-all lb-pick-cancel', 'Cancel');
    const pickGo = el('button', 'lb-edit-delete lb-pick-go', 'Replay');
    for (const btn of [pickAll, pickNone, pickGo]) btn.type = 'button';
    pick.append(pickAll, pickNone, pickGo);
    board.append(pick);
    const scroll = el('div', 'lb-scroll');
    const table = el('div', 'lb-table');
    const header = el('div', 'lb-header');
    header.setAttribute('role', 'row');
    for (const col of COLUMNS) {
      const cell = el('div', `lb-head-cell${col.num ? ' is-num' : ''}`);
      cell.setAttribute('role', 'columnheader');
      cell.dataset.key = col.key;
      const btn = el('button', 'lb-sort');
      btn.type = 'button';
      btn.dataset.sort = col.key;
      if (col.key === 'rider') {
        // The rank rides in the pinned rider column, so it stays in view.
        cell.className = 'lb-head-cell lb-lead';
        cell.append(el('span', 'lb-rank', '#'));
      }
      cell.append(btn);
      header.append(cell);
    }
    header.append(el('div', 'lb-head-cell'));
    table.append(header);
    table.append(el('ol', 'lb-rows'));
    scroll.append(table);
    const strips = [el('div', 'lb-strip'), el('div', 'lb-strip is-side')];
    for (const strip of strips) strip.append(behind());
    const list = el('div', 'lb-list');
    list.append(scroll, ...strips);
    board.append(list);
    // The header's own cells can't slide under a picture, so they are cut at the rider.
    const cutHeader = () => {
      const [lead, ...cells] = header.children;
      const edge = scroll.scrollLeft + lead.offsetWidth;
      for (const cell of cells) {
        const cut = edge - cell.offsetLeft;
        cell.style.clipPath = cut > 0 ? `inset(0 0 0 ${cut}px)` : '';
      }
    };
    scroll.addEventListener('scroll', cutHeader, { passive: true });
    // Every strip's picture lies exactly over the one behind them all.
    // Other laps can make the rider's column narrower or wider, so it is watched as well.
    if (window.ResizeObserver) {
      const lay = new ResizeObserver(() => {
        const [all, at] = [board.getBoundingClientRect(), list.getBoundingClientRect()];
        const lead = header.firstChild.offsetWidth;
        table.style.setProperty('--lb-lead', lead + 'px');
        strips[0].style.height = header.offsetHeight + 'px';
        strips[1].style.width = lead + 'px';
        for (const strip of strips) Object.assign(strip.firstChild.style, {
          left: all.left - at.left + 'px', top: all.top - at.top + 'px', width: all.width + 'px', height: all.height + 'px'
        });
        cutHeader();
      });
      lay.observe(list);
      lay.observe(header.firstChild);
    }

    board.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || !board.contains(btn)) return;
      // Clicked with a mouse, it must not take the next Space or Return.
      if (this.picking && e.detail) btn.blur();
      if (btn.classList.contains('lb-choice')) {
        this.filters[btn.dataset.filter] = btn.dataset.value;
        this.render();
        if (cloudBase()) this.loadCloud();
      } else if (btn.classList.contains('lb-sort')) {
        const key = btn.dataset.sort;
        const col = COLUMNS.find(c => c.key === key);
        this.sort = this.sort.key === key
          ? { key, dir: -this.sort.dir }
          : { key, dir: col ? col.first : 1 };
        this.render();
      } else if (btn.classList.contains('lb-more')) {
        const { id } = btn.closest('.lb-row').dataset;
        if (!this.opened.delete(id)) this.opened.add(id);
        this.render();
      } else if (btn.classList.contains('lb-close')) {
        this.hideOverlay();
      } else if (btn.classList.contains('lb-replay')) {
        this.setPicking(true);
      } else if (btn.classList.contains('lb-pick')) {
        this.cursor = btn.closest('.lb-row').dataset.id;
        this.togglePicked(this.cursor);
      } else if (btn.classList.contains('lb-pick-all')) {
        this.pickAllShown();
      } else if (btn.classList.contains('lb-pick-cancel')) {
        this.setPicking(false);
      } else if (btn.classList.contains('lb-pick-go')) {
        this.replayPicked();
      } else if (btn.classList.contains('lb-race')) {
        this.raceLap(btn.dataset.id);
      } else if (btn.classList.contains('lb-try')) {
        const lap = this.visibleLaps().find(l => l.id === btn.dataset.id);
        if (!lap || !lap.setup) return;
        if (this.trySetup(lap.setup) === false) showNote('Finish the lap to change wings.', 3000);
      } else if (btn.classList.contains('lb-edit-all')) {
        this.selected = new Set(this.visibleLaps().filter(lap => !lap.realRef && !lap.simRef).map(lap => lap.id));
        this.render();
      } else if (btn.classList.contains('lb-edit-delete')) {
        this.deleteSelected();
      }
      return;
    });
    board.addEventListener('click', (e) => {
      if (!(this.editing || this.picking) || e.target.closest('button')) return;
      const row = e.target.closest('.lb-row');
      if (!row || !board.contains(row)) return;
      if (this.picking) {
        if (!row.classList.contains('no-ride')) this.cursor = row.dataset.id;
        this.togglePicked(row.dataset.id);
      }
      else this.toggleSelected(row.dataset.id);
    });
    return board;
  }

  choiceGroup(label, filter, choices) {
    const group = el('div', 'lb-filter');
    group.append(el('span', 'lb-filter-label', label));
    const seg = el('div', 'lb-seg');
    for (const [value, text] of choices) {
      const btn = el('button', 'lb-choice', text);
      btn.type = 'button';
      btn.dataset.filter = filter;
      btn.dataset.value = value;
      seg.append(btn);
    }
    group.append(seg);
    return group;
  }

  setupListeners() {
    document.addEventListener('keydown', (e) => {
      // The Return that opened the list from the Replay menu is not for the list.
      if (this.onEditChord(e) || e.defaultPrevented || this.pickKey(e)) return;
      if (e.key.toLowerCase() === 'b' && !e.metaKey && !e.ctrlKey && !keyIsForField(e.target, e.key) && !this.overlay.contains(document.activeElement)) {
        this.toggleScoreList();
      }
      if (e.key === 'Escape' && this.overlay.style.display === 'flex') {
        this.hideOverlay();
      }
    });
  }

  boardIsOpen() {
    return this.overlay.style.display === 'flex' && this.overlay.contains(this.board);
  }

  // Secret edit mode: Ctrl or Cmd-C, then Ctrl or Cmd-E within 2 seconds.
  onEditChord(e) {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.repeat) return false;
    const key = e.key.toLowerCase();
    if (key !== 'c' && key !== 'e') return false;
    if (keyIsForField(e.target, key)) return false;
    if (!this.boardIsOpen()) {
      this.editArm = 0;
      return false;
    }
    if (key === 'c') {
      this.editArm = performance.now();
      return false;
    }
    if (!(this.editArm && performance.now() - this.editArm < 2000)) {
      this.editArm = 0;
      return false;
    }
    e.preventDefault();
    e.stopPropagation();
    this.editArm = 0;
    this.setEditing(!this.editing);
    return true;
  }

  setEditing(on) {
    this.editing = !!on;
    if (this.editing) this.setPicking(false);
    if (!this.editing) this.selected.clear();
    this.board.classList.toggle('editing', this.editing);
    const bar = this.board.querySelector('.lb-edit');
    if (bar) bar.hidden = !this.editing;
    if (!this.boardIsOpen()) return;
    this.render();
    // The editor lists every lap of every rider.
    if (cloudBase()) this.loadCloud();
  }

  toggleSelected(id) {
    // The app's laps are not ours to delete.
    if (!id || this.filters.kind === 'app' || this.realLaps.some(lap => lap.id === id)) return;
    if (this.selected.has(id)) this.selected.delete(id);
    else this.selected.add(id);
    this.render();
  }

  // --- Several laps replayed at the same time ---
  setPicking(on) {
    if (on && this.replayBlocked?.()) {
      showNote(this.replayBlocked(), 3000);
      on = false;
    }
    if (on && this.editing) this.setEditing(false);
    this.picking = !!on;
    this.picked.clear();
    this.pickLoading = '';
    this.board.classList.toggle('picking', this.picking);
    this.cursor = null;
    this.keysUsed = padConnected() || !matchMedia('(pointer: coarse)').matches;
    if (this.picking) this.watchPadForPicking();
    else if (this.padPicking) {
      this.stopPadWatch();
      if (this.boardIsOpen()) this.watchPadForBoard();
    }
    if (this.boardIsOpen()) this.render();
  }

  /** The laps that can be picked, in the order they are listed. */
  pickRows() {
    return this.listed(this.sort).map(row => row.lap).filter(lap => lap.hasGhost);
  }

  stepCursor(dir) {
    const ids = this.pickRows().map(lap => lap.id);
    if (!ids.length) return;
    const at = ids.indexOf(this.cursor);
    // The first press on a touch screen only shows where it is.
    const to = at < 0 ? 0 : this.keysUsed ? at + dir : at;
    this.keysUsed = true;
    this.cursor = ids[Math.max(0, Math.min(ids.length - 1, to))];
    this.render();
    this.board.querySelector('.lb-row.at')?.scrollIntoView({ block: 'nearest' });
  }

  // Return with nothing picked replays the line it is on.
  replayFromKeys() {
    if (!this.picked.size && this.cursor) this.togglePicked(this.cursor);
    this.replayPicked();
  }

  // Up and down move, Space picks, Return starts. A button reached with Tab
  // keeps Space and Return for itself.
  pickKey(e) {
    if (!this.picking || !this.boardIsOpen() || e.ctrlKey || e.metaKey || e.altKey) return false;
    const onButton = this.board.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON';
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      document.activeElement?.blur?.();
      this.stepCursor(e.key === 'ArrowUp' ? -1 : 1);
    } else if (onButton) return false;
    else if (e.key === ' ') {
      if (!e.repeat && this.cursor) this.togglePicked(this.cursor);
    } else if (e.key === 'Enter') {
      if (!e.repeat) this.replayFromKeys();
    } else return false;
    e.preventDefault();
    return true;
  }

  // The D-pad goes from button to button, cross presses, square goes on to picking
  // laps, L1 and R1 step through the periods. Circle and Options close.
  watchPadForBoard() {
    this.stopPadWatch();
    const focus = this.padFocus ||= createPadFocus();
    const step = heldSteps();
    let held = padFaceButtons();
    const tick = () => {
      if (!this.boardIsOpen()) { this.padWatch = 0; return; }
      this.padWatch = requestAnimationFrame(tick);
      const now = padFaceButtons();
      const rose = name => now[name] && !held[name];
      const dir = step(now, performance.now());
      const press = ['circle', 'options', 'cross', 'square', 'l1', 'r1'].find(rose);
      held = now;
      if (!padConnected()) return focus.clear();
      if (focus.at) focus.keep(this.board);
      const first = this.board.querySelector('.lb-race');
      if (!focus.at && first) focus.set(first);
      if (press === 'circle' || press === 'options') this.hideOverlay();
      else if (press === 'cross') focus.press(this.board);
      else if (press === 'square') {
        const replay = this.board.querySelector('.lb-replay');
        if (!replay.hidden) replay.click();
      } else if (press) {
        const all = [...this.board.querySelectorAll('.lb-period .lb-choice:not([hidden])')];
        const at = all.findIndex(b => b.getAttribute('aria-pressed') === 'true');
        all[at + (press === 'l1' ? -1 : 1)]?.click();
      } else if (dir) focus.step(this.board, dir, first);
    };
    this.padWatch = requestAnimationFrame(tick);
  }

  // D-pad moves, square picks, cross starts, circle leaves. A held D-pad runs on.
  watchPadForPicking() {
    this.stopPadWatch();
    this.padPicking = true;
    let held = padFaceButtons();
    let had = padConnected();
    let next = 0;
    const tick = () => {
      this.padWatch = requestAnimationFrame(tick);
      if (had !== padConnected()) {
        had = !had;
        if (had) this.keysUsed = true;
        this.render();
      }
      const now = padFaceButtons();
      const rose = name => now[name] && !held[name];
      const t = performance.now();
      const dir = now.down ? 1 : now.up ? -1 : 0;
      if (dir && (rose('up') || rose('down') || t > next)) {
        next = t + (rose('up') || rose('down') ? 400 : 90);
        this.stepCursor(dir);
      }
      const square = rose('square');
      const cross = rose('cross');
      const circle = rose('circle');
      held = now;
      if (square && this.cursor) this.togglePicked(this.cursor);
      if (circle) this.hideOverlay();
      else if (cross) this.replayFromKeys();
    };
    this.padWatch = requestAnimationFrame(tick);
  }

  togglePicked(id) {
    if (this.pickLoading) return;
    const lap = this.visibleLaps().find(l => l.id === id);
    if (this.picked.has(id)) this.picked.delete(id);
    else if (!lap || !lap.hasGhost) return;
    else if (this.picked.size >= CAST_MAX) showNote(`${CAST_MAX} laps at most.`, 2500);
    else this.picked.set(id, lap);
    this.render();
  }

  // Every lap in the list, the fastest ones when there are too many. Again: none.
  pickAllShown() {
    if (this.pickLoading) return;
    const shown = this.visibleLaps().filter(lap => lap.hasGhost);
    const some = shown.slice(0, CAST_MAX);
    const all = some.length && some.every(lap => this.picked.has(lap.id));
    this.picked = new Map(all ? [] : some.map(lap => [lap.id, lap]));
    if (!all && shown.length > CAST_MAX) showNote(`${CAST_MAX} laps at most: the fastest ones are picked.`, 3500);
    this.render();
  }

  async replayPicked() {
    const laps = [...this.picked.values()];
    if (!laps.length || this.pickLoading) return;
    const trackKey = this.trackKey;
    let done = 0;
    const say = () => { this.pickLoading = `Loading ${done} of ${laps.length}\u2026`; this.renderPickBar(); };
    say();
    const ghosts = (await Promise.all(laps.map(lap => this.loadGhost(lap).catch(err => {
      console.warn('Replay: could not load a lap', err);
      return null;
    }).then(ghost => {
      done++;
      if (this.pickLoading) say();
      return ghost;
    })))).filter(Boolean);
    // Closed or cancelled while they came in.
    if (!this.pickLoading || !this.boardIsOpen() || this.trackKey !== trackKey) return;
    this.pickLoading = '';
    const missing = laps.length - ghosts.length;
    if (!ghosts.length) {
      showNote('Couldn\u2019t load those laps. Try again in a moment.', 3500);
      this.render();
      return;
    }
    this.hideOverlay();
    this.startReplay(ghosts, { count: true });
    if (missing) showNote(`${missing === 1 ? 'One lap' : `${missing} laps`} couldn\u2019t be loaded.`, 3500);
  }

  /** The rider's own saved lap on this course, 'latest' or 'best', ready to replay, or null. */
  savedGhost(kind) {
    const key = window.currentTrackKey;
    const laps = this.getScores(key).map(normalizeLap).filter(lap => lap && lap.kind === 'sim' && lap.hasGhost && lap.ghostData);
    if (!laps.length) return null;
    laps.sort(kind === 'best' ? (a, b) => a.time - b.time : (a, b) => String(b.date).localeCompare(String(a.date)));
    const ghost = this.ghostOf(laps[0], key);
    return ghost && Object.assign(ghost, { own: true });
  }

  /**
   * The rider's fastest lap ever on this course, ready to race, or null: on the water or in
   * the simulator, under the name they are signed in with or the one this browser saves
   * guest laps under. Asked for anew each time, since real laps are never kept. A board that
   * doesn't answer is left out.
   */
  async bestLap(trackKey) {
    const track = (window.trackConfigs || {})[trackKey];
    if (!track?.buoys?.length) return null;
    const names = [keptKey()?.rider || '', lastNickname()];
    const none = () => [];
    const shared = cloudBase() ? layoutCourseKeys(trackKey).filter(isShared) : [];
    const lists = await Promise.all([
      ...shared.map(key => fetchLaps(key).then(({ laps }) => laps.map(lap => ({ ...lap, trackKey: key }))).catch(none)),
      ...(keptKey() ? [
        // Shared or not. Which of them are goes along, for a shared replay.
        Promise.all([fetchRealLaps(track).catch(none), fetchOwnLaps(track)])
          .then(([others, own]) => withOwnLaps(others, own).filter(lap => lap.own)).catch(none),
        fetchSimBoard(track).then(laps => (laps || []).filter(lap => isSignedName(lap.nickname.trim().slice(0, 24)))).catch(none)
      ] : [])
    ]);
    const byId = new Map();
    for (const lap of [...lists.flat(), ...this.localLapsOf(trackKey)]) {
      const prev = byId.get(lap.id);
      byId.set(lap.id, prev ? mergeLap(prev, lap) : lap);
    }
    for (const lap of ownLaps([...byId.values()], names).slice(0, BEST_TRIES)) {
      const ghost = await this.loadGhost(lap, 0, trackKey).catch(() => null);
      if (!ghost) continue;
      // Whose it is and where is known: only what isn't a lap of ours says so.
      return Object.assign(ghost, { own: true, sourceNote: lap.realRef || lap.simRef ? ghost.sourceNote : '' });
    }
    return null;
  }

  deleteLocalLaps(ids) {
    const drop = new Set(ids);
    for (const store of this.lapStores().keys()) {
      const before = this.readScores(store);
      const scores = before.filter(score => score && !drop.has(score.id));
      if (scores.length !== before.length) localStorage.setItem(store, JSON.stringify(scores));
    }
    this.localLaps = this.localLaps.filter(lap => !drop.has(lap.id));
  }

  // This device's laps on every course of the layout, each marked with its course.
  layoutLocalLaps() {
    return this.localLapsOf(this.trackKey, this.courseKeys);
  }

  localLapsOf(trackKey, courseKeys = layoutCourseKeys(trackKey)) {
    const laps = [];
    for (const [store, key] of this.lapStores(trackKey, courseKeys)) {
      for (const lap of this.readScores(store).map(normalizeLap).filter(Boolean)) {
        laps.push({ ...lap, trackKey: key });
      }
    }
    return laps;
  }

  // The stores of the layout, each with its course. Laps ridden on a draft
  // stay with it when the draft is saved as a track.
  lapStores(trackKey = this.trackKey, courseKeys = this.courseKeys) {
    const stores = new Map(courseKeys.map(key => [lapStore(key), key]));
    const layout = layoutKey((window.trackConfigs || {})[trackKey]);
    if (layout && !stores.has(layoutStore(layout))) stores.set(layoutStore(layout), trackKey);
    return stores;
  }

  async deleteSelected() {
    const ids = [...this.selected];
    if (!ids.length || !this.trackKey) return;
    const noun = ids.length === 1 ? 'this lap' : `these ${ids.length} laps`;
    // Without the shared board's list there is no knowing which laps are on it,
    // and one deleted only here would be back next time.
    if (cloudBase() && !this.cloudLoaded) {
      showNote('The shared leaderboard hasn\u2019t loaded. Open it again to delete laps.', 4000);
      return;
    }
    const remoteIds = ids.filter(id => this.remoteLaps.some(lap => lap.id === id));
    if (!confirm(`Delete ${noun}${remoteIds.length ? ' for everyone' : ''}? This can\u2019t be undone.`)) return;
    // The shared board first: if it refuses, nothing goes here either.
    if (remoteIds.length) {
      const result = await deleteLapsAsking(remoteIds, text => window.prompt(text));
      if (result !== 'ok') {
        showNote(result === 'cancelled' ? 'Nothing deleted.' : 'The leaderboard could not delete that. Try again in a moment.', 4000);
        return;
      }
      const drop = new Set(remoteIds);
      this.remoteLaps = this.remoteLaps.filter(lap => !drop.has(lap.id));
    }
    this.deleteLocalLaps(ids);
    this.selected.clear();
    this.onDeleted?.();
    this.render();
    showNote(ids.length === 1 ? 'Lap deleted.' : `${ids.length} laps deleted.`, 2500);
  }

  getScores(trackKey) {
    return this.readScores(lapStore(trackKey));
  }

  readScores(store) {
    try {
      const scores = JSON.parse(localStorage.getItem(store));
      return Array.isArray(scores) ? scores : [];
    } catch {
      return [];
    }
  }

  saveScore(trackKey, entry) {
    const lap = normalizeLap({
      ...entry,
      id: entry.id || (crypto.randomUUID ? crypto.randomUUID() : `local-${Date.now()}`),
      date: entry.date instanceof Date ? entry.date.toISOString() : entry.date,
      kind: entry.kind || 'sim',
      brand: entry.brand || SIM_BRAND,
      board: entry.board || SIM_BOARD
    });
    if (!lap) return false;
    try {
      const stored = {
        id: lap.id,
        nickname: lap.nickname,
        time: lap.time,
        distance: lap.distance,
        date: lap.date,
        kind: lap.kind,
        brand: lap.brand,
        board: lap.board,
        riderName: lap.riderName,
        topKmh: lap.topKmh,
        country: lap.country,
        setup: setupCode(lap.setup),
        colour: lap.colour,
        verified: lap.verified
      };
      if (entry.ghostData && Array.isArray(entry.ghostData)) {
        stored.ghostData = sampleGhostFrames(entry.ghostData).map(packLeaderboardGhostFrame);
      }
      let scores = this.getScores(trackKey).map(normalizeLap).filter(Boolean);
      scores.push(stored);
      scores = retainLaps(scores);
      let serialized = JSON.stringify(scores);
      if (serialized.length > 2000000) {
        const ranked = scores.slice().sort((a, b) => a.time - b.time);
        const keep = new Set(ranked.slice(0, 3).map(s => s.id));
        for (const score of scores) if (!keep.has(score.id)) delete score.ghostData;
        serialized = JSON.stringify(scores);
      }
      localStorage.setItem(lapStore(trackKey), serialized);
      if (isShared(trackKey)) {
        postLap({ ...stored, trackKey, guest: lap.verified ? undefined : guestId() }).then(({ nickname }) => {
          if (nickname && nickname !== lap.nickname) this.renameLap(trackKey, lap.id, nickname);
        }, () => {});
      }
      return true;
    } catch (err) {
      console.error('Error saving score:', err);
      try {
        const scores = this.getScores(trackKey);
        scores.push({
          id: lap.id, nickname: lap.nickname, time: lap.time, date: lap.date,
          kind: lap.kind, brand: lap.brand, board: lap.board,
          topKmh: lap.topKmh, country: lap.country, setup: setupCode(lap.setup), colour: lap.colour
        });
        localStorage.setItem(lapStore(trackKey), JSON.stringify(retainLaps(scores)));
        return true;
      } catch (fallbackErr) {
        console.error('Complete failure to save score:', fallbackErr);
        return false;
      }
    }
  }

  /** The name was taken before the dialog could say so, and the board gave the lap another. */
  renameLap(trackKey, id, nickname) {
    const scores = this.getScores(trackKey);
    const lap = scores.find(score => score?.id === id);
    if (!lap) return;
    const was = lap.nickname;
    lap.nickname = nickname;
    try { localStorage.setItem(lapStore(trackKey), JSON.stringify(scores)); } catch {}
    if (lastNickname() === was) rememberNickname(nickname);
    showNote(`\u201c${was}\u201d was taken. Your lap is saved as ${nickname}.`, 4000);
  }

  showInputForm(lapTime, ghostData, meta = {}) {
    if (this.currentTrackKey === 'free') return;
    this.pendingScore = {
      time: lapTime,
      distance: this.calculateDistance(ghostData),
      date: new Date(),
      ghostData,
      kind: meta.kind || 'sim',
      brand: meta.brand || SIM_BRAND,
      board: meta.board || SIM_BOARD,
      riderName: meta.riderName || '',
      setup: meta.setup || null,
      colour: meta.colour || null,
      topKmh: ghostTopKmh(ghostData)
    };
    this.cancelPendingTransitions();
    setTimeout(() => {
      window._highScoreManager = this;
      window._tempSaveScore = function () {
        const input = document.getElementById('nickname-input');
        const typed = input && input.value.trim() ? input.value.trim().slice(0, 24) : 'Guest';
        const verified = isSignedName(typed);
        const nickname = verified ? typed : window._highScoreManager?.freeNames?.get(typed) || typed;
        // The signed-in name is known already, and shouldn't stay after signing out.
        if (input && input.value.trim() && nickname !== offeredName()) rememberNickname(nickname);
        const picker = document.getElementById('country-input');
        const country = cleanCountry(picker && picker.value);
        // As with the name. Picked by the signed-in rider, it goes before the app's from now on.
        const known = riderCountry();
        if (known === null) rememberCountry(country);
        else if (country !== known) pickCountry(country);
        setTimeout(() => {
          const mgr = window._highScoreManager;
          if (!mgr || !mgr.pendingScore) return;
          try {
            mgr.pendingScore.nickname = nickname;
            mgr.pendingScore.country = country;
            mgr.pendingScore.verified = verified;
            mgr.saveScore(window.currentTrackKey, mgr.pendingScore);
            mgr.pendingScore = null;
            mgr.hideOverlay();
          } catch (err) {
            console.error('Error saving score:', err);
          }
        }, 100);
      };
      window._tempHideOverlay = function () {
        if (window._highScoreManager) window._highScoreManager.hideOverlay();
      };
      this.overlay.innerHTML = '';
      this.overlay.appendChild(this.inputForm.cloneNode(true));
      this.overlay.style.display = 'flex';
      this.overlay.querySelector('.lap-time').textContent = formatLap(lapTime);
      const worn = this.overlay.querySelector('.lap-setup');
      worn.hidden = !meta.setup;
      if (meta.setup) worn.textContent = setupText(meta.setup);
      this.followPosting(meta.posting);
      const picker = this.overlay.querySelector('#country-input');
      if (picker) {
        const chosen = offeredCountry();
        picker.append(new Option('Not set', ''));
        for (const { code, name } of countryChoices()) {
          picker.append(new Option(`${countryFlag(code)} ${name}`, code, false, code === chosen));
        }
        // Signed in a moment ago, or before the sim asked for the country: ask now.
        if (keptKey() && riderCountry() === null) {
          let touched = false;
          picker.addEventListener('change', () => { touched = true; });
          fetchMe().then(() => {
            if (!touched && picker.isConnected) picker.value = offeredCountry();
          }, () => {});
        }
      }
      pauseGame();
      this.gamePaused = true;
      const inputField = this.overlay.querySelector('#nickname-input');
      if (inputField) {
        inputField.value = offeredName();
        this.followName(inputField);
        inputField.addEventListener('keypress', (e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            window._tempSaveScore();
          }
        });
        setTimeout(() => inputField.focus(), 200);
      }
      setTimeout(() => {
        this.overlay.classList.add('highscore-overlay-visible');
        this.overlay.querySelector('.highscore-input').classList.add('highscore-content-visible');
      }, 50);
      this.watchPadForForm();
    }, 2000);
  }

  /**
   * Says under the name whose it is: the signed-in rider's own, with the badge, or a guest's,
   * and then whether somebody else has it already and which one they get instead.
   */
  followName(input) {
    const line = this.overlay.querySelector('.lap-name-note');
    const shared = isShared(window.currentTrackKey);
    this.freeNames = new Map();
    let timer = 0;
    const say = (...parts) => {
      line.hidden = !parts.length;
      line.replaceChildren(...parts);
    };
    const look = async () => {
      const name = input.value.trim().slice(0, 24);
      if (isSignedName(name)) return say(verifiedBadge());
      if (!name || !shared) return say();
      if (!this.freeNames.has(name)) {
        const answer = await askName(name);
        if (!line.isConnected || input.value.trim().slice(0, 24) !== name) return;
        if (answer) this.freeNames.set(name, answer.name);
      }
      const free = this.freeNames.get(name) || name;
      if (free !== name) return say(`\u201c${name}\u201d is taken. You\u2019ll be ${free}.`);
      return keptKey() ? say('Saved as a guest, without your badge.') : say();
    };
    input.addEventListener('input', () => {
      clearTimeout(timer);
      say();
      timer = setTimeout(look, 350);
    });
    look();
  }

  /**
   * The lap is on its way to the app's Simulator board: `posting` resolves to what came of
   * it (sendLap in simBoard.js), or to null when it isn't going there.
   */
  followPosting(posting) {
    const line = this.overlay.querySelector('.lap-posting');
    if (!line || !posting) return;
    const lap = this.pendingScore;
    const here = () => line.isConnected && this.pendingScore === lap;
    line.textContent = 'Sending it to the eFoil Racing board\u2026';
    line.hidden = false;
    posting.then(result => {
      if (!here()) return;
      line.hidden = !result;
      line.textContent = result ? result.text : '';
      if (!result?.signIn || !this.signIn) return;
      const go = el('button', '', 'Sign in');
      go.type = 'button';
      // Signed in again, the lap is sent, and the line tells how that went.
      go.addEventListener('click', () => this.signIn(sent => { if (here()) this.followPosting(sent); }));
      line.append(go);
    });
  }

  // On a pad, cross saves the lap under the name in the box (the last one
  // used) and circle cancels, so the rider keeps both hands on the pad. The
  // game loop is paused under the dialog, so the dialog reads the pad itself.
  // A button already held when the dialog opens has to be let go first.
  watchPadForForm() {
    this.stopPadWatch();
    let held = padFaceButtons();
    const tick = () => {
      const form = this.overlay.querySelector('.highscore-input');
      if (!form || !this.pendingScore) {
        this.padWatch = 0;
        return;
      }
      const hint = form.querySelector('.lb-pad-hint');
      if (hint) hint.hidden = !padConnected();
      const now = padFaceButtons();
      const signing = document.body.classList.contains('sign-in-open');
      const crossRose = now.cross && !held.cross && !signing;
      const circleRose = now.circle && !held.circle && !signing;
      held = now;
      if (crossRose && typeof window._tempSaveScore === 'function') {
        this.padWatch = 0;
        window._tempSaveScore();
        return;
      }
      if (circleRose) {
        this.padWatch = 0;
        this.pendingScore = null;
        this.hideOverlay();
        return;
      }
      this.padWatch = requestAnimationFrame(tick);
    };
    this.padWatch = requestAnimationFrame(tick);
  }

  stopPadWatch() {
    this.padPicking = false;
    this.padFocus?.clear();
    if (this.padWatch) cancelAnimationFrame(this.padWatch);
    this.padWatch = 0;
  }

  calculateDistance(ghostData) {
    if (!ghostData || !Array.isArray(ghostData) || ghostData.length < 2) return 0;
    let total = 0;
    for (let i = 1; i < ghostData.length; i++) {
      const dx = ghostData[i].x - ghostData[i - 1].x;
      const dy = ghostData[i].y - ghostData[i - 1].y;
      total += Math.hypot(dx, dy);
    }
    return total;
  }

  /** `pick` opens it ready to choose laps to replay together. */
  showScoreList(trackKey = null, { pick = false } = {}) {
    this.trackKey = trackKey || window.currentTrackKey;
    this.courseKeys = layoutCourseKeys(this.trackKey);
    const track = window.trackConfigs && window.trackConfigs[this.trackKey];
    this.cancelPendingTransitions();
    this.editing = false;
    this.selected.clear();
    this.opened.clear();
    this.editArm = 0;
    this.board.classList.remove('editing');
    const editBar = this.board.querySelector('.lb-edit');
    if (editBar) editBar.hidden = true;
    this.setPicking(pick);
    if (!this.picking) this.watchPadForBoard();
    this.localLaps = this.layoutLocalLaps();
    this.remoteLaps = [];
    this.cloudLoaded = false;
    this.realLaps = [];
    this.appLaps = null;
    this.cloudBrands = [];
    this.cloudNote = '';
    this.realNote = '';
    this.ownNote = '';
    this.inApp = false;
    this.updateBrands();
    if (!this.brands.includes(this.filters.brand)) this.filters.brand = 'all';
    this.overlay.innerHTML = '';
    this.overlay.appendChild(this.board);
    this.overlay.style.display = 'flex';
    this.board.querySelector('.track-name').textContent = track ? track.name : 'This course';
    const places = this.board.querySelector('.lb-places');
    if (places) {
      const shared = this.courseKeys.length > 1;
      places.hidden = !shared;
      places.textContent = shared
        ? `Same layout at ${this.courseKeys.map(placeOf).filter(Boolean).join(', ')}`
        : '';
    }
    const close = this.board.querySelector('.lb-close');
    if (padConnected() && close.textContent === 'Esc') close.textContent = 'Close';
    this.render();
    // It shows with the next frame, whose picture it stands in front of. Where no
    // frame comes, as in a paused game, it shows without one.
    this.board.classList.remove('pictured');
    this.wantsPicture = true;
    this.openTimer = setTimeout(() => this.reveal(), 400);
    this.loadCloud();
    this.loadRealLaps();
    this.loadAppBoard();
  }

  /** The game's frame, just drawn, as the backdrop. Called by the game loop. */
  cover(layers) {
    const [back, ...strips] = this.board.querySelectorAll('.lb-behind canvas');
    if (takePicture(back, layers)) {
      for (const strip of strips) takePicture(strip, [back]);
      this.board.classList.add('pictured');
    }
    this.reveal();
  }

  reveal() {
    clearTimeout(this.openTimer);
    this.wantsPicture = false;
    // Laid out once while unseen, or it would not fade in.
    void this.board.offsetWidth;
    this.overlay.classList.add('highscore-overlay-visible');
    this.board.classList.add('highscore-content-visible');
    pauseGame();
    this.gamePaused = true;
  }

  updateBrands() {
    this.brands = brandList([...this.localLaps, ...this.realLaps], this.cloudBrands);
  }

  // Laps ridden on the water, from the eFoil Racing app. Asked for each time
  // the board opens and kept only while it is open (see realLaps.js). Signed in,
  // the rider's own are there too, for them alone unless they share them.
  async loadRealLaps() {
    const track = (window.trackConfigs || {})[this.trackKey];
    const seq = ++this.realSeq;
    const current = () => seq === this.realSeq && this.overlay.contains(this.board);
    if (!track) return;
    let shared = [];
    let own = [];
    const show = () => {
      this.realLaps = withOwnLaps(shared, own);
      this.updateBrands();
      this.render();
    };
    const noAnswer = () => {
      if (current()) this.realNote = 'Couldn’t reach the eFoil Racing app for on-water laps.';
    };
    try {
      this.inApp = !!await findLayout(track);
    } catch {
      noAnswer();
    }
    if (!current()) return;
    if (!this.inApp) return this.render();
    // Each shows as it comes: one that is slow or fails doesn't hold up the other.
    await Promise.all([
      fetchRealLaps(track).then(laps => { shared = laps; }, noAnswer).then(() => current() && show()),
      fetchOwnLaps(track).then(laps => { own = laps; }, err => {
        if (current()) this.ownNote = err.status === 401 ? 'Sign in again to see your own on-water laps.' : 'Couldn’t load your own on-water laps.';
      }).then(() => current() && show())
    ]);
    if (!current()) return;
    const withRide = this.realLaps.filter(lap => lap.hasGhost).sort((a, b) => a.time - b.time);
    const asked = new Set([...withRide.slice(0, REAL_STATS), ...withRide.filter(lap => lap.own).slice(0, REAL_STATS)]);
    const rides = await Promise.all([...asked].map(lap => this.realRide(lap, track).catch(() => null)));
    if (!current()) return;
    const byId = new Map(rides.filter(Boolean).map(lap => [lap.id, lap]));
    if (!byId.size) return;
    this.realLaps = this.realLaps.map(lap => {
      const ride = byId.get(lap.id);
      return ride ? { ...lap, distance: ride.distance, topKmh: ride.topKmh } : lap;
    });
    this.render();
  }

  /** A real lap with its ride. One that isn't shared is asked for with the rider's own key. */
  realRide(lap, track) {
    return lap.onlyYou ? fetchOwnLap(lap.realRef, track) : fetchRealLap(lap.realRef, track);
  }

  // The app's Simulator board. Kept only while the board is open, like the real laps.
  async loadAppBoard() {
    const track = (window.trackConfigs || {})[this.trackKey];
    const { board, trackKey } = this;
    if (!track) return;
    const laps = await fetchSimBoard(track).catch(() => null);
    if (this.trackKey !== trackKey || !this.overlay.contains(board)) return;
    this.appLaps = laps;
    if (!laps && this.filters.kind === 'app') {
      this.filters.kind = 'all';
      this.loadCloud();
    }
    this.render();
  }

  async loadCloud() {
    if (!cloudBase() || !this.trackKey) return;
    const seq = ++this.loadSeq;
    const filters = { ...this.filters, kind: this.filters.kind === 'app' ? 'sim' : this.filters.kind };
    try {
      const results = await Promise.all(this.courseKeys.filter(isShared).map(key =>
        fetchLaps(key, filters, { every: this.editing }).then(data => ({ key, data }))
      ));
      if (seq !== this.loadSeq) return;
      this.remoteLaps = results.flatMap(({ key, data }) => data.laps.map(lap => ({ ...lap, trackKey: key })));
      this.cloudBrands = results.flatMap(({ data }) => data.brands);
      this.cloudLoaded = true;
      this.updateBrands();
      this.cloudNote = isShared(this.trackKey) ? '' : 'Laps on your own tracks stay on this device.';
    } catch {
      if (seq !== this.loadSeq) return;
      this.remoteLaps = [];
      this.cloudLoaded = false;
      this.cloudNote = 'Couldn’t reach the cloud board. Showing laps saved on this device.';
    }
    if (this.overlay.contains(this.board)) this.render();
  }

  /**
   * The rows as they are listed: [{ lap, rank, more }]. `more` is how many other laps the
   * rider has behind this one. Opened, those follow it, without a rank.
   */
  listed(sort) {
    const laps = this.matchingLaps();
    const rows = this.editing ? laps.map(lap => ({ lap, more: [] })) : leaderRows(laps, this.filters.period);
    const of = new Map(rows.map(({ lap, more }, index) => [lap, { rank: index + 1, more }]));
    return sortLaps(rows.map(row => row.lap), sort).flatMap(lap => {
      const { rank, more } = of.get(lap);
      const open = this.opened.has(lap.id);
      return [{ lap, rank, more: more.length, open }, ...(open ? more : []).map(other => ({ lap: other, rank: 0, more: 0 }))];
    });
  }

  /** The laps with a row, fastest riders first. */
  visibleLaps() {
    return this.listed(null).map(row => row.lap);
  }

  /** Every lap the filters let through, fastest first. */
  matchingLaps() {
    if (this.filters.kind === 'app') {
      return (this.appLaps || []).filter(lap => lapMatches(lap, { period: this.filters.period })).sort((a, b) => a.time - b.time);
    }
    const byId = new Map();
    for (const lap of [...this.remoteLaps, ...this.localLaps, ...this.realLaps]) {
      if (!lapMatches(lap, this.filters)) continue;
      const prev = byId.get(lap.id);
      byId.set(lap.id, prev ? mergeLap(prev, lap) : lap);
    }
    return [...byId.values()].sort((a, b) => a.time - b.time || String(a.date).localeCompare(String(b.date)));
  }

  render() {
    for (const btn of this.board.querySelectorAll('.lb-choice')) {
      if (btn.dataset.filter === 'brand') continue;
      if (btn.dataset.value === 'app') btn.hidden = !this.appLaps && this.filters.kind !== 'app';
      btn.setAttribute('aria-pressed', String(btn.dataset.value === this.filters[btn.dataset.filter]));
    }
    const brands = this.board.querySelector('.lb-brands');
    brands.innerHTML = '';
    // Everyone rides the sim's own board there.
    brands.parentElement.hidden = this.filters.kind === 'app';
    this.board.querySelector('.lb-riders').hidden = this.filters.kind === 'app';
    for (const value of ['all', ...this.brands]) {
      const btn = el('button', 'lb-choice', value === 'all' ? 'All' : value);
      btn.type = 'button';
      btn.dataset.filter = 'brand';
      btn.dataset.value = value;
      btn.setAttribute('aria-pressed', String(value === this.filters.brand));
      brands.append(btn);
    }
    const status = this.board.querySelector('.lb-status');
    status.textContent = this.filters.kind === 'app'
      ? 'The Simulator board in the eFoil Racing app: every rider\u2019s fastest simulator lap.' + (keptKey() ? '' : ' Sign in to be on it.')
      : [this.cloudNote, this.realNote || this.ownNote,
        this.filters.kind === 'real' && this.inApp && !this.ownNote && !keptKey() && canSignIn() ? 'Sign in to see your own on-water laps.' : ''
      ].filter(Boolean).join(' ');
    const count = this.board.querySelector('.lb-edit-count');
    const remove = this.board.querySelector('.lb-edit-delete');
    const bar = this.board.querySelector('.lb-edit');
    if (bar) bar.hidden = !this.editing;
    if (count) count.textContent = this.selected.size ? `${this.selected.size} selected` : 'None selected';
    if (remove) remove.disabled = this.selected.size === 0;
    const rows = this.board.querySelector('.lb-rows');
    rows.innerHTML = '';
    const laps = this.visibleLaps();
    if (this.picking && !laps.some(lap => lap.hasGhost && lap.id === this.cursor)) this.cursor = this.pickRows()[0]?.id ?? null;
    this.renderPickBar(laps);
    if (!laps.length) {
      const li = el('li', 'lb-empty');
      li.textContent = this.filters.riders === 'signed' && this.filters.kind !== 'app'
        ? 'No laps by signed-in riders in this period yet.'
        : this.filters.kind === 'real'
        ? 'No on-water laps in this period yet.'
        : this.filters.kind !== 'all'
          ? 'No simulator laps in this period yet.'
          : 'No laps in this period yet.';
      rows.append(li);
      return;
    }
    for (const cell of this.board.querySelectorAll('.lb-header [data-key]')) {
      const col = COLUMNS.find(c => c.key === cell.dataset.key);
      const on = this.sort.key === col.key;
      const btn = cell.querySelector('.lb-sort');
      btn.textContent = '';
      if (col.num) btn.append(el('span', 'lb-arrow', on ? (this.sort.dir > 0 ? '↑' : '↓') : ''));
      btn.append(col.label);
      if (!col.num) btn.append(el('span', 'lb-arrow', on ? (this.sort.dir > 0 ? '↑' : '↓') : ''));
      btn.setAttribute('aria-pressed', String(on));
      cell.setAttribute('aria-sort', on ? (this.sort.dir > 0 ? 'ascending' : 'descending') : 'none');
    }
    // The place is always the lap's place by time, whichever column sorts.
    for (const { lap, rank, more, open } of this.listed(this.sort)) {
      const picked = (this.editing && this.selected.has(lap.id)) || (this.picking && this.picked.has(lap.id));
      const li = el('li', `lb-row is-${lap.kind}${rank ? '' : ' is-more'}${picked ? ' is-selected' : ''}${this.picking && !lap.hasGhost ? ' no-ride' : ''}${this.picking && this.keysUsed && lap.id === this.cursor ? ' at' : ''}`);
      li.dataset.id = lap.id;

      const lead = el('div', 'lb-lead');
      if (this.picking && lap.hasGhost) {
        const box = el('button', 'lb-rank lb-pick', picked ? '✓' : '');
        box.type = 'button';
        box.setAttribute('aria-pressed', String(picked));
        box.setAttribute('aria-label', `Replay ${lap.nickname}, ${formatLap(lap.time)}`);
        lead.append(box);
      } else {
        lead.append(el('span', 'lb-rank', picked ? '✓' : rank ? String(rank) : ''));
      }
      const who = el('div', 'lb-who');
      const name = el('div', 'lb-nameline');
      name.append(el('span', 'lb-name', lap.nickname));
      const marks = marksOf(lap);
      if (marks.includes('verified')) name.append(verifiedBadge());
      if (marks.includes('water')) name.append(waterBadge());
      who.append(name);
      const when = formatWhen(lap.date);
      const place = this.courseKeys.length > 1 ? placeOf(lap.trackKey) : '';
      const where = [place, when, lap.onlyYou ? 'only you' : ''].filter(Boolean).join(' · ');
      const under = el('div', 'lb-nameline');
      if (where) under.append(el('span', 'lb-when', where));
      if (more) {
        const btn = el('button', 'lb-more', open ? 'Less' : 'More');
        btn.type = 'button';
        btn.setAttribute('aria-expanded', String(!!open));
        btn.setAttribute('aria-label', open ? `Hide ${lap.nickname}\u2019s other laps` : `Show more laps by ${lap.nickname}`);
        under.append(btn);
      }
      if (under.childNodes.length) who.append(under);
      lead.append(who);
      li.append(lead);

      const gear = el('div', 'lb-gear');
      // A rider in the app may not have said which board it was.
      if (lap.brand || lap.board) gear.append(el('span', 'lb-brand', lap.brand || lap.board), el('span', 'lb-board', lap.brand ? lap.board : ''));
      else gear.append(el('span', 'lb-none', '—'));
      li.append(gear);

      const setup = el('div', 'lb-setup');
      if (lap.setup) {
        const [front, back, prop] = setupNames(lap.setup);
        const parts = el('div', 'lb-gear');
        parts.append(el('span', 'lb-brand', `${front} · ${back}`), el('span', 'lb-board', `${prop} propeller`));
        setup.append(parts);
        if (this.mySetup && setupCode(this.mySetup()) === setupCode(lap.setup)) setup.append(el('span', 'lb-worn', 'Yours'));
        else if (this.trySetup) {
          const go = el('button', 'lb-try', 'Try');
          go.type = 'button';
          go.dataset.id = lap.id;
          go.title = 'Put this setup on your board';
          go.setAttribute('aria-label', `Try ${lap.nickname}’s setup: ${setupText(lap.setup)}`);
          setup.append(go);
        }
      } else {
        setup.append(el('span', 'lb-none', '—'));
      }
      li.append(setup);

      const country = el('span', 'lb-country');
      if (lap.country) {
        country.append(el('span', 'lb-flag', countryFlag(lap.country)));
        country.append(countryName(lap.country));
        country.title = countryName(lap.country);
      } else {
        country.append(el('span', 'lb-none', '—'));
      }
      li.append(country);

      li.append(numberCell(lap.distance, 0, 'm'));
      li.append(numberCell(lapAvgKmh(lap), 1, 'km/h'));
      li.append(numberCell(lap.topKmh, 1, 'km/h'));

      const timeCell = el('div', 'lb-timecell');
      timeCell.append(el('span', 'lb-time', formatLap(lap.time)));
      timeCell.append(el('span', 'lb-source', lap.kind === 'real' ? 'On water' : 'Simulator'));
      li.append(timeCell);

      const raceCell = el('div', 'lb-racecell');
      if (lap.hasGhost && !this.picking) {
        const race = el('button', 'lb-race', 'Race');
        race.type = 'button';
        race.dataset.id = lap.id;
        raceCell.append(race);
      }
      li.append(raceCell);
      rows.append(li);
    }
  }

  renderPickBar(laps = this.visibleLaps()) {
    const get = name => this.board.querySelector(name);
    get('.lb-pickbar').hidden = !this.picking;
    get('.lb-replay').hidden = this.picking || this.editing || !laps.some(lap => lap.hasGhost);
    const n = this.picked.size;
    get('.lb-pick-count').textContent = this.pickLoading || (n ? `${n} picked` : 'Pick the laps to replay together');
    get('.lb-pick-keys').replaceChildren(...(padConnected()
      ? padHints([['upDown', 'Move'], ['square', 'Pick'], ['cross', 'Replay'], ['circle', 'Cancel']])
      : [this.keysUsed ? '\u2191\u2193 move \u00b7 Space pick \u00b7 Return replay' : '']));
    const go = get('.lb-pick-go');
    go.textContent = n > 1 ? `Replay ${n} laps` : 'Replay';
    go.disabled = !n || !!this.pickLoading;
  }

  // A lap's ride, ready for this course. Real laps are asked for again each time,
  // so one withdrawn a minute ago is not shown.
  async loadGhost(lap, rank = 0, trackKey = this.trackKey) {
    let onBoard = !!lap.onBoard;
    if (lap.realRef) {
      const { onlyYou } = lap;
      lap = await this.realRide(lap, (window.trackConfigs || {})[trackKey]);
      if (!lap) throw new Error('no such course');
      if (onlyYou) lap = { ...lap, onlyYou };
    } else if (lap.simRef) {
      lap = await fetchSimLap(lap.simRef, (window.trackConfigs || {})[trackKey]);
      if (!lap) throw new Error('no such course');
    } else if (!(lap.ghostData && lap.ghostData.length > 1) && cloudBase()) {
      const full = await fetchLap(lap.id);
      if (full && full.ghostData) {
        onBoard = true;
        lap = { ...full, setup: full.setup || lap.setup, colour: full.colour || lap.colour, trackKey: lap.trackKey };
      }
    }
    const ghost = this.ghostOf(lap, trackKey, rank);
    return ghost && Object.assign(ghost, { onBoard });
  }

  /**
   * The laps of a shared replay, by their ids, on this course. Those that are no
   * longer on the leaderboard, or can't be fetched now, are left out:
   * { ghosts, gone, failed }.
   */
  async loadLinked(ids, trackKey) {
    const courses = layoutCourseKeys(trackKey);
    let gone = 0;
    let failed = 0;
    const ghosts = await Promise.all(ids.map(async id => {
      try {
        const real = id.startsWith('app:');
        const lap = real ? { realRef: id.slice(4) } : await fetchLap(id);
        const ghost = lap && (real || courses.includes(lap.trackKey))
          ? await this.loadGhost({ ...lap, onBoard: !real }, 0, trackKey) : null;
        if (!ghost) gone++;
        return ghost;
      } catch (err) {
        if (err.status === 404) gone++;
        else failed++;
        return null;
      }
    }));
    return { ghosts: ghosts.filter(Boolean), gone, failed };
  }

  /** The course as others know it: this one, or the shared one it is a copy of. Null if there is none. */
  sharedCourse(trackKey) {
    return layoutCourseKeys(trackKey).find(isShared) || null;
  }

  /**
   * Which of these replayed laps are on the leaderboard for everyone: { ids, failed }, an id
   * or null for each. A lap of your own was saved here first and may never have arrived.
   */
  async sharedLapIds(ghosts, trackKey) {
    const mine = this.getScores(trackKey).filter(lap => lap && lap.id);
    let failed = false;
    const ids = await Promise.all(ghosts.map(async ghost => {
      if (ghost.onlyYou) return null;
      const id = ghost.lapId || mine.find(lap => Math.abs(lap.time - ghost.time) < 0.002 && ghost.trackKey === trackKey)?.id;
      if (!id) return null;
      if (ghost.real || ghost.onBoard) return id;
      try {
        return await fetchLap(id) ? id : null;
      } catch (err) {
        if (err.status !== 404) failed = true;
        return null;
      }
    }));
    return { ids, failed };
  }

  ghostOf(lap, trackKey, rank = 0) {
    // A lap ridden on another copy of the layout moves onto this course.
    const shift = ghostShift(lap.trackKey, trackKey);
    const frames = (lap.ghostData || []).map(frame => ({
      time: frame.time || 0,
      x: (frame.x || 0) + shift.x,
      y: (frame.y || 0) + shift.y,
      heading: frame.heading || 0,
      headingSpace: frame.headingSpace,
      speedKmh: frame.speedKmh,
      leanDeg: frame.leanDeg,
      liftM: frame.liftM,
      rideM: frame.rideM,
      pitchDeg: frame.pitchDeg,
      power: frame.power,
      finalLapTime: lap.time
    })).sort((a, b) => a.time - b.time);
    if (frames.length < 2) return null;
    return {
      trackKey,
      // Its place on the leaderboard, for a shared replay (replayLink.js).
      lapId: lap.realRef ? `app:${lap.realRef}` : lap.simRef ? null : lap.id || null,
      distance: lap.distance,
      time: lap.time,
      frames,
      riderName: lap.nickname,
      setup: lap.setup || null,
      colour: lap.colour || null,
      real: !!lap.realRef,
      verified: !!(lap.verified || lap.realRef || lap.simRef),
      // The rider's own lap from the water, that nobody else can open.
      onlyYou: !!lap.onlyYou,
      // Shown under the name in the ride HUD: "#1 · Martinchel".
      // A real lap says so: "on water · 11 Apr".
      sourceNote: (lap.realRef
        ? ['on water', formatWhen(lap.date)]
        : [rank > 0 ? `#${rank}` : '', lap.simRef ? 'eFoil Racing board' : placeOf(lap.trackKey)]).filter(Boolean).join(' · ')
    };
  }

  async raceLap(id) {
    const { lap, rank } = this.listed(null).find(row => row.lap.id === id) || {};
    if (!lap) return;
    this.hideOverlay();
    try {
      const formattedGhost = await this.loadGhost(lap, rank);
      if (!formattedGhost) {
        console.warn('No ghost data available for this score');
        return;
      }
      window.ghostDataMap.set(this.trackKey, formattedGhost);
      window.currentGhost = formattedGhost;
      window.showGhost = true;
      if (typeof window.setKeepCurrentGhost === 'function') window.setKeepCurrentGhost(true);
      else window.keepCurrentGhost = true;
      window.ghostWakeTrail = [];
      const keepGhostCheckbox = document.getElementById('keepGhost');
      if (keepGhostCheckbox) keepGhostCheckbox.checked = true;
      if (typeof window.updateGhostStats === 'function') window.updateGhostStats();
      if (typeof window.enableGhostRacing === 'function') window.enableGhostRacing();
      showNote(`Racing against ${lap.nickname} (${formatLap(lap.time)})`);
    } catch (error) {
      console.error('Error setting up ghost:', error);
      showNote(error.status === 401 ? 'Sign in again to race your own on-water laps.' : error.status === 404 ? lap.realRef ? 'That lap is no longer shared.' : 'That lap is no longer on the leaderboard.' : 'Couldn’t load that lap. Try again in a moment.', 3500);
    }
  }

  hideOverlay() {
    this.stopPadWatch();
    clearTimeout(this.openTimer);
    this.wantsPicture = false;
    this.cancelPendingTransitions();
    this.editing = false;
    this.selected.clear();
    this.setPicking(false);
    this.editArm = 0;
    this.loadSeq++;
    this.realSeq++;
    if (this.gamePaused) {
      resumeGame();
      this.gamePaused = false;
    }
    this.overlay.classList.remove('highscore-overlay-visible');
    const content = this.overlay.querySelector('.highscore-input') || this.overlay.querySelector('.lb');
    if (content) content.classList.remove('highscore-content-visible');
    this.transitionTimer = setTimeout(() => {
      this.overlay.style.display = 'none';
      this.overlay.innerHTML = '';
    }, 480);
  }

  cancelPendingTransitions() {
    if (this.transitionTimer) {
      clearTimeout(this.transitionTimer);
      this.transitionTimer = null;
    }
  }

  toggleScoreList() {
    if (this.overlay.style.display === 'none' || !this.overlay.style.display) this.showScoreList();
    else this.hideOverlay();
  }
}


function retainLaps(scores) {
  const laps = scores.map(normalizeLap).filter(Boolean);
  laps.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const kept = laps.slice(0, 120);
  const keepGhost = new Set(kept.slice().sort((a, b) => a.time - b.time).slice(0, 10).map(lap => lap.id));
  for (const lap of kept.slice(0, 3)) keepGhost.add(lap.id);
  return kept.map(lap => {
    const copy = { ...lap };
    if (!keepGhost.has(copy.id)) {
      delete copy.ghostData;
      copy.hasGhost = false;
    } else {
      copy.hasGhost = !!(copy.ghostData && copy.ghostData.length > 1);
    }
    return copy;
  });
}

function brandList(laps, extra) {
  const names = new Set([SIM_BRAND]);
  for (const lap of laps) if (lap.brand) names.add(lap.brand);
  for (const name of extra || []) if (name) names.add(String(name));
  return [...names].sort((a, b) => a.localeCompare(b));
}
