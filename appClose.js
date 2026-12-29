////////////////////////////////////////////////////////////
// appClose.js — the app's Close button keeps clear of our panels.
//
// The eFoil Racing app shows this page inside itself. With the phone held
// sideways its Close button lies on the top edge of our picture. The app never
// hides it, but the page may say where along that edge it sits:
//   { v: 1, type: 'close', x: 0..1, small: true }   while a panel is open
//   { v: 1, type: 'close' }                         back to its usual place
// x runs between the safe edges (clear of the camera island), and the app keeps
// the middle of the button 40 px from both ends.
//
// The place is measured from what the open panel really shows on the top edge,
// so a longer course name or another phone needs no new number. In an ordinary
// browser there is no app to tell, and nothing here runs.
////////////////////////////////////////////////////////////

/** As the app draws it: the word, a small round cross, and its usual place from the middle. */
export const CLOSE = { heightPx: 44, wordPx: 64, smallPx: 44, endPx: 40, usualPx: -96 };
const WORD_AIR_PX = 16;
const SMALL_AIR_PX = 2;
const LOOK_MS = 200;

/** The app's ear, or null in an ordinary browser. */
export function appEar(win = globalThis.window) {
  const phone = win?.webkit?.messageHandlers?.efoilSim;
  if (phone) return text => phone.postMessage(text);
  if (win?.EfoilSim?.postMessage) return text => win.EfoilSim.postMessage(text);
  return null;
}

/** The pieces of the top edge a button's middle may stand on, `half` px clear of all `taken`. */
function room(taken, from, to, half) {
  let free = [[from, to]];
  for (const [l, r] of taken) {
    free = free.flatMap(([a, b]) => {
      if (r + half <= a || l - half >= b) return [[a, b]];
      return [[a, l - half], [r + half, b]].filter(([c, d]) => d >= c);
    });
  }
  return free;
}

/**
 * Where Close goes. `taken` are [left, right] of what stands on the top edge, `left` and `right`
 * the safe edges, all in px. Stays at `now` while that is free, else goes to the place nearest
 * to `wish` (the usual place without one), as the word if it fits and as the cross if not.
 * Returns { at, small }, or null for the app's usual place.
 */
export function closeSpot({ taken, left, right, now = null, wish = null }) {
  const from = left + CLOSE.endPx, to = right - CLOSE.endPx;
  if (!(to > from)) return null;
  const usual = (left + right) / 2 + CLOSE.usualPx;
  const sizes = [
    { small: false, half: CLOSE.wordPx / 2 + WORD_AIR_PX },
    { small: true, half: CLOSE.smallPx / 2 + SMALL_AIR_PX }
  ].map(s => ({ ...s, free: room(taken, from, to, s.half) }));
  const fits = (s, at) => s.free.some(([a, b]) => at >= a && at <= b);
  if (wish === null && fits(sizes[0], usual)) return null;
  if (now && fits(sizes[now.small ? 1 : 0], now.at)) return now;
  const aim = wish ?? usual;
  for (const s of sizes) {
    let best = null;
    for (const [a, b] of s.free) {
      const at = Math.min(b, Math.max(a, aim));
      if (best === null || Math.abs(at - aim) < Math.abs(best - aim)) best = at;
    }
    if (best !== null) return { at: best, small: s.small };
  }
  // Nowhere is wide enough: the cross, over as little as possible.
  let least = null;
  for (let at = from; at <= to; at += 4) {
    const over = taken.reduce((sum, [l, r]) =>
      sum + Math.max(0, Math.min(r, at + CLOSE.smallPx / 2) - Math.max(l, at - CLOSE.smallPx / 2)), 0);
    if (!least || over < least.over) least = { at, over };
  }
  return { at: least.at, small: true };
}

/** What the app is sent for a spot. */
export function closeMessage(spot, left, right) {
  if (!spot) return { v: 1, type: 'close' };
  const x = Math.round((spot.at - left) / (right - left) * 1000) / 1000;
  return { v: 1, type: 'close', x, ...(spot.small ? { small: true } : {}) };
}

const TOUCHABLE = 'a, button, input, select, textarea, canvas:not([aria-hidden]), img, svg';

/** [left, right] of every text, picture and button of `roots` that shows on the top edge. */
function onTopEdge(roots) {
  const taken = [];
  const add = (r, clip) => {
    const l = Math.max(r.left, clip.left), e = Math.min(r.right, clip.right);
    const t = Math.max(r.top, clip.top), b = Math.min(r.bottom, clip.bottom);
    if (e > l && b > t) taken.push([l, e]);
  };
  const walk = (node, clip) => {
    if (node.nodeType === 3) {
      if (!node.data.trim()) return;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of range.getClientRects()) add(r, clip);
      return;
    }
    if (node.nodeType !== 1) return;
    const r = node.getBoundingClientRect();
    // Most of a panel lies below the edge, a long leaderboard above all.
    if (r.top >= CLOSE.heightPx && r.height) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return;
    if (node.matches(TOUCHABLE)) {
      // A picture as big as the screen is what lies behind, not something in the way.
      if (r.width < innerWidth * 0.95) add(r, clip);
      return;
    }
    const within = style.overflowX === 'visible' && style.overflowY === 'visible' ? clip : {
      left: Math.max(clip.left, r.left), right: Math.min(clip.right, r.right),
      top: Math.max(clip.top, r.top), bottom: Math.min(clip.bottom, r.bottom)
    };
    for (const child of node.childNodes) walk(child, within);
  };
  for (const root of roots) if (root) walk(root, { left: 0, right: innerWidth, top: 0, bottom: CLOSE.heightPx });
  return taken;
}

function safeEdges() {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;top:0;height:0;' +
    'left:env(safe-area-inset-left,0px);right:env(safe-area-inset-right,0px)';
  document.body.append(probe);
  return () => { const r = probe.getBoundingClientRect(); return { left: r.left, right: r.right }; };
}

/**
 * Keep the app told. `openPanel()` returns the elements to keep clear of, or null when no panel
 * is open. `end: true` holds the cross at the right end while none is (the designer's row of
 * buttons leaves that end free). Does nothing outside the app.
 */
export function keepCloseClear({ openPanel, end = false }) {
  const tell = appEar();
  if (!tell) return false;
  document.body.classList.add('in-app');
  const edges = safeEdges();
  let sent = JSON.stringify(closeMessage(null)), now = null;
  const look = () => {
    if (document.hidden) return;
    const { left, right } = edges();
    const panel = innerWidth > innerHeight ? openPanel() : null;
    if (panel) now = closeSpot({ taken: onTopEdge(panel), left, right, now, wish: end ? right - CLOSE.endPx : null });
    else now = end && innerWidth > innerHeight ? { at: right - CLOSE.endPx, small: true } : null;
    const text = JSON.stringify(closeMessage(now, left, right));
    if (text === sent) return;
    sent = text;
    tell(text);
  };
  look();
  setInterval(look, LOOK_MS);
  return true;
}
