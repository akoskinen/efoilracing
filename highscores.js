import { pauseGame, resumeGame } from './engine.js';
import {
  SIM_BRAND, SIM_BOARD, cloudBase, fetchLaps, fetchLap, postLap, deleteLaps,
  normalizeLap, lapMatches, ghostTopKmh
} from './cloud.js';
import {
  cleanCountry, countryFlag, countryName, countryChoices, savedCountry, rememberCountry
} from './countries.js';
import {
  packLeaderboardGhostFrame, sampleGhostFrames, layoutKey, layoutOrigin, coursePlaceLabel
} from './trackSchema.js';
import { fetchRealLaps, fetchRealLap } from './realLaps.js';
import { setupCode, setupNames } from './foilSetup.js';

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
    : { day: 'numeric', month: 'short', year: 'numeric' });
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

function rememberNickname(name) {
  try { if (name) localStorage.setItem(NICKNAME_KEY, name); } catch {}
}

function padConnected() {
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of list) if (pad && pad.connected) return true;
  return false;
}

// Cross (button 0) and circle (button 1) on any connected pad.
function padFaceButtons() {
  const out = { cross: false, circle: false };
  const list = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const pad of list) {
    if (!pad || !pad.connected) continue;
    const on = (i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.5));
    out.cross = out.cross || on(0);
    out.circle = out.circle || on(1);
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

const KIND_CHOICES = [
  ['all', 'All'],
  ['real', 'On water'],
  ['sim', 'Simulator']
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
  for (const key of ['distance', 'topKmh', 'country', 'setup', 'riderName']) {
    if (!out[key] && b[key]) out[key] = b[key];
  }
  if (!(out.ghostData && out.ghostData.length > 1) && b.ghostData && b.ghostData.length > 1) {
    out.ghostData = b.ghostData;
    out.hasGhost = true;
  }
  return out;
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

const PERIOD_CHOICES = [
  ['today', 'Today'],
  ['week', 'Week'],
  ['season', 'Season'],
  ['all', 'All time']
];

export class HighScoreManager {
  /** `mySetup()` is what the rider has on, `trySetup(setup)` puts it on and says if it could. */
  constructor({ mySetup, trySetup } = {}) {
    this.mySetup = mySetup;
    this.trySetup = trySetup;
    this.injectStyles();
    this.overlay = this.createOverlay();
    this.inputForm = this.createInputForm();
    this.board = this.createBoard();
    this.isVisible = false;
    this.transitionTimer = null;
    this.gamePaused = false;
    this.filters = { kind: 'all', period: 'all', brand: 'all' };
    this.sort = { key: 'time', dir: 1 };
    this.trackKey = null;
    this.courseKeys = [];
    this.localLaps = [];
    this.remoteLaps = [];
    this.realLaps = [];
    this.cloudBrands = [];
    this.brands = [SIM_BRAND];
    this.cloudNote = '';
    this.realNote = '';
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
        margin: 12px 0 0;
        font-size: 12px;
        color: rgba(255,255,255,0.55);
      }
      .highscore-input .lb-pad-hint[hidden] { display: none; }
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

      .lb {
        box-sizing: border-box;
        width: 100%;
        height: 100%;
        display: flex;
        flex-direction: column;
        padding:
          max(18px, env(safe-area-inset-top))
          max(20px, env(safe-area-inset-right))
          max(16px, env(safe-area-inset-bottom))
          max(20px, env(safe-area-inset-left));
        background:
          radial-gradient(1100px 420px at 50% -12%, rgba(90, 160, 190, 0.16), transparent 62%),
          #0c1418;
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
        min-width: 44px;
        min-height: 44px;
        padding: 0 16px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.16);
        background: transparent;
        color: #fff;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-filters {
        display: flex;
        flex-wrap: wrap;
        gap: 14px 22px;
        margin: 18px 0 8px;
      }
      .lb-filter { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .lb-filter-label {
        font-size: 11px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.42);
      }
      .lb-seg { display: flex; flex-wrap: wrap; gap: 6px; }
      .lb-choice {
        min-height: 44px;
        padding: 0 14px;
        border-radius: 999px;
        border: 1px solid rgba(255,255,255,0.14);
        background: transparent;
        color: rgba(255,255,255,0.8);
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-choice[aria-pressed="true"] {
        background: #fff;
        color: #12181c;
        border-color: #fff;
      }
      .lb-status {
        min-height: 1.2em;
        margin: 0 0 8px;
        font-size: 13px;
        color: rgba(255,255,255,0.55);
      }
      /* The table scrolls both ways inside .lb-scroll: rows sideways on a
         phone, with the header pinned on top and the rider pinned on the left. */
      .lb-scroll {
        flex: 1;
        overflow: auto;
        padding: 0 0 8px;
        -webkit-overflow-scrolling: touch;
        overscroll-behavior-x: contain;
      }
      .lb-table {
        /* Shares equal to the least widths, or one wide column stretches all the others. */
        --lb-cols: minmax(170px, 170fr) minmax(112px, 112fr) minmax(224px, 224fr) minmax(124px, 124fr)
          5.6rem 6.4rem 6.4rem 7.4rem 5.2rem;
        --lb-bg: #0c1418;
        --lb-row: #141c20;
        --lb-row-picked: #222a2e;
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
        z-index: 2;
        padding: 0 16px 0 0;
        background: var(--lb-bg);
      }
      .lb-header .lb-lead { background: var(--lb-bg); border-left-color: transparent; z-index: 3; }
      .lb-head-cell {
        font-size: 11px;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: rgba(255,255,255,0.42);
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
      .lb-rows { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
      .lb-row {
        min-height: 64px;
        padding: 0 16px 0 0;
        border-radius: 12px;
        background: var(--lb-row);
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
        border-radius: 12px 0 0 12px;
        background: var(--lb-row);
      }
      .lb-row.is-real .lb-lead { border-left-color: #7ec8e3; }
      .lb-row.is-sim .lb-lead { border-left-color: #e0b15a; }
      .lb-rank {
        flex: 0 0 1.8rem;
        font-variant-numeric: tabular-nums;
        font-size: 15px;
        color: rgba(255,255,255,0.55);
      }
      .lb-header .lb-rank { font-size: 11px; color: inherit; }
      .lb-who, .lb-gear { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .lb-name { font-size: 16px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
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
      .highscore-input .lap-setup { margin: -6px 0 14px; font-size: 14px; color: rgba(255,255,255,0.7); }
      .lb-race {
        min-height: 44px;
        padding: 0 16px;
        border: none;
        border-radius: 999px;
        background: rgba(255,255,255,0.1);
        color: #fff;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-race:hover { background: rgba(255,255,255,0.18); }
      .lb-empty {
        position: sticky;
        left: 0;
        max-width: calc(100vw - 40px);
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
        border-radius: 999px;
        font: inherit;
        font-size: 14px;
        cursor: pointer;
      }
      .lb-edit-all { background: rgba(255,255,255,0.1); color: #fff; }
      .lb-edit-delete { margin-left: auto; background: #c4524a; color: #fff; font-weight: 650; }
      .lb-edit-delete:disabled { opacity: 0.4; cursor: default; }
      .lb.editing .lb-row { cursor: pointer; }
      .lb.editing .lb-row.is-selected,
      .lb.editing .lb-row.is-selected .lb-lead { background: var(--lb-row-picked); }
      .lb.editing .lb-row.is-selected { box-shadow: inset 0 0 0 1px rgba(255,255,255,0.28); }
      @media (max-width: 720px) {
        .lb-table {
          --lb-cols: minmax(150px, 150fr) minmax(110px, 110fr) minmax(220px, 220fr) minmax(120px, 120fr)
            5.2rem 6rem 6rem 6.6rem 4.8rem;
        }
        .lb-header, .lb-row { column-gap: 12px; }
        .lb-time { font-size: 18px; }
        .lb h2 { font-size: 24px; }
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
        <input type="text" id="nickname-input" maxlength="24" placeholder="Name" autocomplete="name">
        <label class="lb-field-label" for="country-input">Representing</label>
        <select id="country-input"></select>
        <div class="lb-actions">
          <button type="button" id="save-btn" onclick="window._tempSaveScore()">Save</button>
          <button type="button" id="cancel-btn" onclick="window._tempHideOverlay()">Cancel</button>
        </div>
        <p class="lb-pad-hint" hidden>✕ Save · ○ Cancel</p>
      </div>
    `;
    return form;
  }

  createBoard() {
    const board = el('div', 'lb');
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
    const close = el('button', 'lb-close', document.body.classList.contains('phone') ? 'Close' : 'Esc');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close leaderboard');
    head.append(close);
    board.append(head);

    const filters = el('div', 'lb-filters');
    filters.append(this.choiceGroup('Source', 'kind', KIND_CHOICES));
    filters.append(this.choiceGroup('Period', 'period', PERIOD_CHOICES));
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
    board.append(scroll);

    board.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn || !board.contains(btn)) return;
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
      } else if (btn.classList.contains('lb-close')) {
        this.hideOverlay();
      } else if (btn.classList.contains('lb-race')) {
        this.raceLap(btn.dataset.id);
      } else if (btn.classList.contains('lb-try')) {
        const lap = this.visibleLaps().find(l => l.id === btn.dataset.id);
        if (!lap || !lap.setup) return;
        if (this.trySetup(lap.setup) === false) showNote('Finish the lap to change wings.', 3000);
      } else if (btn.classList.contains('lb-edit-all')) {
        this.selected = new Set(this.visibleLaps().filter(lap => !lap.realRef).map(lap => lap.id));
        this.render();
      } else if (btn.classList.contains('lb-edit-delete')) {
        this.deleteSelected();
      }
      return;
    });
    board.addEventListener('click', (e) => {
      if (!this.editing || e.target.closest('button')) return;
      const row = e.target.closest('.lb-row');
      if (!row || !board.contains(row)) return;
      this.toggleSelected(row.dataset.id);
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
      if (this.onEditChord(e)) return;
      if (e.key.toLowerCase() === 'b' && !this.overlay.contains(document.activeElement)) {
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
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return false;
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
    if (!this.editing) this.selected.clear();
    this.board.classList.toggle('editing', this.editing);
    const bar = this.board.querySelector('.lb-edit');
    if (bar) bar.hidden = !this.editing;
    if (this.boardIsOpen()) this.render();
  }

  toggleSelected(id) {
    // The app's laps are not ours to delete.
    if (!id || this.realLaps.some(lap => lap.id === id)) return;
    if (this.selected.has(id)) this.selected.delete(id);
    else this.selected.add(id);
    this.render();
  }

  deleteLocalLaps(ids) {
    const drop = new Set(ids);
    for (const key of this.courseKeys) {
      const before = this.getScores(key);
      const scores = before.filter(score => score && !drop.has(score.id));
      if (scores.length !== before.length) localStorage.setItem(`highscores_${key}`, JSON.stringify(scores));
    }
    this.localLaps = this.localLaps.filter(lap => !drop.has(lap.id));
  }

  // This device's laps on every course of the layout, each marked with its course.
  layoutLocalLaps() {
    const laps = [];
    for (const key of this.courseKeys) {
      for (const lap of this.getScores(key).map(normalizeLap).filter(Boolean)) {
        laps.push({ ...lap, trackKey: key });
      }
    }
    return laps;
  }

  async deleteSelected() {
    const ids = [...this.selected];
    if (!ids.length || !this.trackKey) return;
    const noun = ids.length === 1 ? 'this lap' : `these ${ids.length} laps`;
    if (!confirm(`Delete ${noun} from this course?`)) return;
    this.deleteLocalLaps(ids);
    const remoteIds = ids.filter(id => this.remoteLaps.some(lap => lap.id === id));
    let note = '';
    if (remoteIds.length && cloudBase()) {
      const result = await deleteLaps(remoteIds);
      if (result.ok) {
        const drop = new Set(remoteIds);
        this.remoteLaps = this.remoteLaps.filter(lap => !drop.has(lap.id));
      } else if (result.status === 401) {
        note = 'Cloud laps stayed. This browser does not have the write token.';
      } else {
        note = 'Cloud laps stayed. The board could not remove them.';
      }
    }
    this.selected.clear();
    this.cloudNote = note;
    this.render();
  }

  getScores(trackKey) {
    const scores = localStorage.getItem(`highscores_${trackKey}`);
    return scores ? JSON.parse(scores) : [];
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
        setup: setupCode(lap.setup)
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
      localStorage.setItem(`highscores_${trackKey}`, serialized);
      postLap({ ...stored, trackKey }).catch(() => {});
      return true;
    } catch (err) {
      console.error('Error saving score:', err);
      try {
        const scores = this.getScores(trackKey);
        scores.push({
          id: lap.id, nickname: lap.nickname, time: lap.time, date: lap.date,
          kind: lap.kind, brand: lap.brand, board: lap.board,
          topKmh: lap.topKmh, country: lap.country, setup: setupCode(lap.setup)
        });
        localStorage.setItem(`highscores_${trackKey}`, JSON.stringify(retainLaps(scores)));
        return true;
      } catch (fallbackErr) {
        console.error('Complete failure to save score:', fallbackErr);
        return false;
      }
    }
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
      topKmh: ghostTopKmh(ghostData)
    };
    this.cancelPendingTransitions();
    setTimeout(() => {
      window._highScoreManager = this;
      window._tempSaveScore = function () {
        const input = document.getElementById('nickname-input');
        const nickname = input && input.value.trim() ? input.value.trim().slice(0, 24) : 'RIDER';
        if (input && input.value.trim()) rememberNickname(nickname);
        const picker = document.getElementById('country-input');
        const country = cleanCountry(picker && picker.value);
        rememberCountry(country);
        setTimeout(() => {
          const mgr = window._highScoreManager;
          if (!mgr || !mgr.pendingScore) return;
          try {
            mgr.pendingScore.nickname = nickname;
            mgr.pendingScore.country = country;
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
      if (meta.setup) worn.textContent = setupLine(meta.setup);
      const picker = this.overlay.querySelector('#country-input');
      if (picker) {
        const chosen = savedCountry();
        picker.append(new Option('Not set', ''));
        for (const { code, name } of countryChoices()) {
          picker.append(new Option(`${countryFlag(code)} ${name}`, code, false, code === chosen));
        }
      }
      pauseGame();
      this.gamePaused = true;
      const inputField = this.overlay.querySelector('#nickname-input');
      if (inputField) {
        inputField.value = lastNickname();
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
      const crossRose = now.cross && !held.cross;
      const circleRose = now.circle && !held.circle;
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

  showScoreList(trackKey = null) {
    this.trackKey = trackKey || window.currentTrackKey;
    this.courseKeys = layoutCourseKeys(this.trackKey);
    const track = window.trackConfigs && window.trackConfigs[this.trackKey];
    this.cancelPendingTransitions();
    this.editing = false;
    this.selected.clear();
    this.editArm = 0;
    this.board.classList.remove('editing');
    const editBar = this.board.querySelector('.lb-edit');
    if (editBar) editBar.hidden = true;
    this.localLaps = this.layoutLocalLaps();
    this.remoteLaps = [];
    this.realLaps = [];
    this.cloudBrands = [];
    this.cloudNote = '';
    this.realNote = '';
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
    this.render();
    setTimeout(() => {
      this.overlay.classList.add('highscore-overlay-visible');
      this.board.classList.add('highscore-content-visible');
      pauseGame();
      this.gamePaused = true;
    }, 50);
    this.loadCloud();
    this.loadRealLaps();
  }

  updateBrands() {
    this.brands = brandList([...this.localLaps, ...this.realLaps], this.cloudBrands);
  }

  // Laps ridden on the water, from the eFoil Racing app. Asked for each time
  // the board opens and kept only while it is open (see realLaps.js).
  async loadRealLaps() {
    const track = (window.trackConfigs || {})[this.trackKey];
    const seq = ++this.realSeq;
    const current = () => seq === this.realSeq && this.overlay.contains(this.board);
    if (!track) return;
    try {
      const laps = await fetchRealLaps(track);
      if (!current()) return;
      this.realLaps = laps;
      this.realNote = '';
    } catch {
      if (!current()) return;
      this.realNote = 'Couldn’t reach the eFoil Racing app for on-water laps.';
    }
    this.updateBrands();
    this.render();
    const rides = await Promise.all(this.realLaps.filter(lap => lap.hasGhost).slice(0, REAL_STATS)
      .map(lap => fetchRealLap(lap.realRef, track).catch(() => null)));
    if (!current()) return;
    const byId = new Map(rides.filter(Boolean).map(lap => [lap.id, lap]));
    if (!byId.size) return;
    this.realLaps = this.realLaps.map(lap => {
      const ride = byId.get(lap.id);
      return ride ? { ...lap, distance: ride.distance, topKmh: ride.topKmh } : lap;
    });
    this.render();
  }

  async loadCloud() {
    if (!cloudBase() || !this.trackKey) return;
    const seq = ++this.loadSeq;
    const filters = { ...this.filters };
    try {
      const results = await Promise.all(this.courseKeys.map(key =>
        fetchLaps(key, filters).then(data => ({ key, data }))
      ));
      if (seq !== this.loadSeq) return;
      this.remoteLaps = results.flatMap(({ key, data }) => data.laps.map(lap => ({ ...lap, trackKey: key })));
      this.cloudBrands = results.flatMap(({ data }) => data.brands);
      this.updateBrands();
      this.cloudNote = '';
    } catch {
      if (seq !== this.loadSeq) return;
      this.remoteLaps = [];
      this.cloudNote = 'Couldn’t reach the cloud board. Showing laps saved on this device.';
    }
    if (this.overlay.contains(this.board)) this.render();
  }

  visibleLaps() {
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
      btn.setAttribute('aria-pressed', String(btn.dataset.value === this.filters[btn.dataset.filter]));
    }
    const brands = this.board.querySelector('.lb-brands');
    brands.innerHTML = '';
    for (const value of ['all', ...this.brands]) {
      const btn = el('button', 'lb-choice', value === 'all' ? 'All' : value);
      btn.type = 'button';
      btn.dataset.filter = 'brand';
      btn.dataset.value = value;
      btn.setAttribute('aria-pressed', String(value === this.filters.brand));
      brands.append(btn);
    }
    const status = this.board.querySelector('.lb-status');
    status.textContent = [this.cloudNote, this.realNote].filter(Boolean).join(' ');
    const count = this.board.querySelector('.lb-edit-count');
    const remove = this.board.querySelector('.lb-edit-delete');
    const bar = this.board.querySelector('.lb-edit');
    if (bar) bar.hidden = !this.editing;
    if (count) count.textContent = this.selected.size ? `${this.selected.size} selected` : 'None selected';
    if (remove) remove.disabled = this.selected.size === 0;
    const rows = this.board.querySelector('.lb-rows');
    rows.innerHTML = '';
    const laps = this.visibleLaps();
    if (!laps.length) {
      const li = el('li', 'lb-empty');
      li.textContent = this.filters.kind === 'real'
        ? 'No on-water laps in this period yet.'
        : this.filters.kind === 'sim'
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
    const rank = new Map(laps.map((lap, index) => [lap.id, index + 1]));
    for (const lap of sortLaps(laps, this.sort)) {
      const picked = this.editing && this.selected.has(lap.id);
      const li = el('li', `lb-row is-${lap.kind}${picked ? ' is-selected' : ''}`);
      li.dataset.id = lap.id;

      const lead = el('div', 'lb-lead');
      lead.append(el('span', 'lb-rank', picked ? '✓' : String(rank.get(lap.id))));
      const who = el('div', 'lb-who');
      who.append(el('span', 'lb-name', lap.nickname));
      const when = formatWhen(lap.date);
      const place = this.courseKeys.length > 1 ? placeOf(lap.trackKey) : '';
      const where = [place, when].filter(Boolean).join(' · ');
      if (where) who.append(el('span', 'lb-when', where));
      lead.append(who);
      li.append(lead);

      const gear = el('div', 'lb-gear');
      // A rider in the app may not have said which board it was.
      if (lap.brand) gear.append(el('span', 'lb-brand', lap.brand), el('span', 'lb-board', lap.board));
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
          go.setAttribute('aria-label', `Try ${lap.nickname}’s setup: ${setupLine(lap.setup)}`);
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
      if (lap.hasGhost) {
        const race = el('button', 'lb-race', 'Race');
        race.type = 'button';
        race.dataset.id = lap.id;
        raceCell.append(race);
      }
      li.append(raceCell);
      rows.append(li);
    }
  }

  async raceLap(id) {
    const laps = this.visibleLaps();
    let lap = laps.find(item => item.id === id);
    if (!lap) return;
    const rank = laps.indexOf(lap) + 1;
    this.hideOverlay();
    try {
      if (lap.realRef) {
        // Asked for again, so a lap withdrawn a minute ago is not raced.
        lap = await fetchRealLap(lap.realRef, (window.trackConfigs || {})[this.trackKey]);
        if (!lap) throw new Error('no such course');
      } else if (!(lap.ghostData && lap.ghostData.length > 1) && cloudBase()) {
        const full = await fetchLap(id);
        if (full && full.ghostData) lap = { ...full, setup: full.setup || lap.setup };
      }
      // A lap ridden on another copy of the layout moves onto this course.
      const shift = ghostShift(lap.trackKey, this.trackKey);
      const ghostFrames = (lap.ghostData || []).map(frame => ({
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
      if (ghostFrames.length < 2) {
        console.warn('No ghost data available for this score');
        return;
      }
      const formattedGhost = {
        trackKey: this.trackKey,
        distance: lap.distance,
        time: lap.time,
        frames: ghostFrames,
        riderName: lap.nickname,
        setup: lap.setup || null,
        // Shown under the name in the ride HUD: "#1 · Martinchel".
        // A real lap says so: "on water · 11 Apr".
        sourceNote: (lap.realRef
          ? ['on water', formatWhen(lap.date)]
          : [rank > 0 ? `#${rank}` : '', placeOf(lap.trackKey)]).filter(Boolean).join(' · ')
      };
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
      showNote(error.status === 404 ? 'That lap is no longer shared.' : 'Couldn’t load that lap. Try again in a moment.', 3500);
    }
  }

  hideOverlay() {
    this.stopPadWatch();
    this.cancelPendingTransitions();
    this.editing = false;
    this.selected.clear();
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

const setupLine = setup => `${setupNames(setup).join(' · ')} propeller`;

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
