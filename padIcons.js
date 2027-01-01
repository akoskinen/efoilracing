////////////////////////////////////////////////////////////
// padIcons.js — the controller's buttons as small pictures.
//
// Shown only while a controller is connected (body.pad-connected), in front of
// what the button does. PAD_HINTS says which control on the page has which
// button; engine.js and mapPad.js are where the buttons really do it. They are
// drawn as masks, so an icon takes the colour of the words beside it.
////////////////////////////////////////////////////////////

const ring = '<circle cx="12" cy="12" r="10"/>';
const arm = {
  up: 'M9 9V3h6v6l-3 3z', right: 'M15 9h6v6h-6l-3-3z', down: 'M9 15v6h6v-6l-3-3z', left: 'M9 9H3v6h6l3-3z'
};
const dpad = (...on) => '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z" stroke-width="1.6"/>' +
  on.map(d => `<path d="${arm[d]}" fill="#000" stroke="none"/>`).join('');
const words = (text, x = 12, size = 10.5) =>
  `<text x="${x}" y="${12 + size * 0.36}" font-family="Helvetica,Arial,sans-serif" font-size="${size}" font-weight="700" text-anchor="middle" fill="#000" stroke="none">${text}</text>`;
const shoulder = (text, x = 0) => `<path d="M${x + 2} 19V10q0-5 5-5h12q5 0 5 5v9z"/>${words(text, x + 13)}`;

// Width and drawing, each 24 high.
const SHAPES = {
  cross: [24, `${ring}<path d="m8 8 8 8M16 8l-8 8"/>`],
  circle: [24, `${ring}<circle cx="12" cy="12" r="4.8"/>`],
  square: [24, `${ring}<path d="M8 8h8v8H8z"/>`],
  triangle: [24, `${ring}<path d="M12 6.5 17 15H7z"/>`],
  holdTriangle: [56, `<g transform="translate(32)">${ring}<path d="M12 6.5 17 15H7z"/></g>${words('hold', 15, 12)}`],
  up: [24, dpad('up')], down: [24, dpad('down')], left: [24, dpad('left')], right: [24, dpad('right')],
  upDown: [24, dpad('up', 'down')], leftRight: [24, dpad('left', 'right')],
  options: [24, '<rect x="2.5" y="4" width="19" height="16" rx="6"/><path d="M7.5 9h9M7.5 12h9M7.5 15h9" stroke-width="1.6"/>'],
  share: [44, `<rect x="2" y="5" width="40" height="14" rx="7"/>${words('SHARE', 22, 9)}`],
  l1: [26, shoulder('L1')], r1: [26, shoulder('R1')],
  l1r1: [56, shoulder('L1') + shoulder('R1', 29)],
  l2r2: [56, shoulder('L2') + shoulder('R2', 29)],
  l3: [24, `${ring}${words('L3')}`], r3: [24, `${ring}${words('R3')}`],
  leftStick: [24, `${ring}<circle cx="12" cy="12" r="6.5"/>${words('L', 12, 9)}`],
  rightStick: [24, `${ring}<circle cx="12" cy="12" r="6.5"/>${words('R', 12, 9)}`]
};
export const PAD_ICONS = Object.keys(SHAPES);

/** What stands in front of each control while a controller is connected. */
export const PAD_HINTS = [
  // The ride
  ['#menuBtn', 'options'],
  ['body:not(.replaying) #customizeGhostBtn', 'down'],
  ['#ghostReplayBtn[aria-pressed="false"]', 'left'],
  ['#ghostReplayBtn[aria-pressed="true"]', 'circle'],
  ['body:not(.atlas-open) #boardSetupBtn', 'square'],
  ['body:not(.atlas-open, .replaying) #ghostLabelBtn', 'up'],
  ['#zoomBtn', 'triangle'],
  ['body:not(.atlas-open) #atlasHint', 'holdTriangle'],
  ['body.atlas-open #atlasHint', 'triangle'],
  ['#tourSkip', 'circle'],
  ['#replayMenu .ghostChoice.at', 'cross'],
  // A replay
  ['#replayBadge .dim', 'circle'],
  ['#replayCamBtn', 'upDown'],
  ['#replayShareBtn', 'share'],
  ['#replayList:not([hidden])', 'leftRight'],
  ['#ghostTimelineScrub', 'cross', 'body.replaying'],
  // Questions and windows
  [':is(#atlasConfirmYes, #atlasRaceYes, #rideStart)', 'cross'],
  [':is(#atlasConfirmNo, #atlasRaceNo, #soundSkip, .signDone, .shareDone, .setupDone, .lb-close)', 'circle'],
  ['.setupTabs', 'l1r1'],
  ['.setupList:not([hidden])', 'upDown'],
  // The leaderboard
  ['.lb-replay', 'square'],
  ['.lb-period .lb-seg', 'l1r1'],
  ['.lb-race.pad-at', 'cross']
];

const svg = name => {
  const [w, body] = SHAPES[name];
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 24" fill="none" stroke="#000" stroke-width="2" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`)}")`;
};
const LOOK = 'content:"";display:inline-block;flex:none;box-sizing:border-box;height:var(--pad-h,1.45em);vertical-align:-.36em;margin-right:.45em;' +
  'background:var(--pad-ink,currentColor);-webkit-mask:var(--pad-i) center/contain no-repeat;mask:var(--pad-i) center/contain no-repeat;';
const draw = name => `--pad-i:${svg(name)};aspect-ratio:${SHAPES[name][0]}/24;`;

/** The stylesheet for all of it. */
export function padCss() {
  return [
    `.padIcon{${LOOK}}`,
    ...PAD_ICONS.map(name => `.padIcon.${name}{${draw(name)}}`),
    ...PAD_HINTS.map(([where, name, when]) => {
      const all = when ? `${when}.pad-connected ${where}` : where.startsWith('body') ? where.replace('body', 'body.pad-connected') : `body.pad-connected ${where}`;
      return `${all}::before{${LOOK}${draw(name)}}`;
    })
  ].join('\n');
}

/** What the buttons do, in a row: `[['cross', 'Save'], ...]`. */
export const padHints = pairs => pairs.map(([name, text]) => {
  const s = document.createElement('span');
  s.append(padIcon(name), text);
  return s;
});

/** One icon, to stand among words of our own. */
export function padIcon(name) {
  const i = document.createElement('i');
  i.className = `padIcon ${name}`;
  i.setAttribute('aria-hidden', 'true');
  return i;
}

export function addPadStyles() {
  if (document.getElementById('padIcons')) return;
  const style = document.createElement('style');
  style.id = 'padIcons';
  style.textContent = padCss();
  document.head.append(style);
}

// A link starts with the key that does the same. Where a button of the
// controller does it too, the icon takes the letter's place.
const BOTH = /^[CGHNRTZ] (?=\S)/;
export const padLabel = (text, connected) => connected ? text.replace(BOTH, '') : text;
