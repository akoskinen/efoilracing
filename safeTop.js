////////////////////////////////////////////////////////////
// safeTop.js — the room the clock needs at the top of an iPhone.
//
// Saved on the home screen, the sim runs without Safari round it. After a turn
// from sideways to upright iOS can give it the whole display and still say
// there is nothing at the top (safe-area-inset-top 0). The lap time and the
// speed then lie under the clock (Antti, 30 December 2026). Here the page
// notices, and puts the room back in --clock, which --safe-top is made of.
//
// The other way round, a page that does start under the clock is laid out too
// short, with a grey strip below it. full-page makes it as tall as the display.
//
// iOS also blurs what lies a little way below its clock, --blur. An iPad has its
// clock sideways too.
////////////////////////////////////////////////////////////

// An iPhone with a camera island, if it was never seen sideways.
const USUAL_PX = 59;

/**
 * The room at the top iOS forgot, in px, or 0 when it is right as it is.
 * `side` is what the island took of the side when the phone lay sideways:
 * the same as it takes of the top.
 */
export function forgottenTop({ standalone, width, height, screenLong, top, bottom, side }) {
  if (!standalone || width >= height) return 0;
  // Only a phone with a home bar has an island or a notch to keep clear of.
  if (top > 0 || !(bottom > 0)) return 0;
  // Shorter than the display: iOS has kept the page below the clock itself.
  if (height < screenLong - 1) return 0;
  return side || USUAL_PX;
}

/**
 * How far below the clock's own room iOS 27 blurs the page, in px. Measured with a ruler
 * of lines: an iPad's 32 px are blurred down to 68, an iPhone's 62 down to 80.
 */
export function blurBelow(room) {
  if (!(room > 0)) return 0;
  return room < 50 ? 36 : 18;
}

export function keepTopClear(win = window) {
  if (win.navigator.standalone !== true) return;
  const doc = win.document;
  const probe = doc.createElement('div');
  probe.style.cssText = 'position:fixed;top:0;visibility:hidden;pointer-events:none;'
    + 'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  doc.body.append(probe);
  const root = doc.documentElement;
  root.classList.add('web-app');
  let side = 0;
  let set = 0;
  let blur = null;
  const check = () => {
    const c = win.getComputedStyle(probe);
    const px = name => parseFloat(c[name]) || 0;
    const width = win.innerWidth;
    const height = win.innerHeight;
    if (width > height) side = Math.max(px('paddingLeft'), px('paddingRight')) || side;
    const room = forgottenTop({
      standalone: true, width, height, side,
      screenLong: Math.max(win.screen.width, win.screen.height),
      top: px('paddingTop'), bottom: px('paddingBottom')
    });
    // Only then: a page iOS keeps below the clock would be pushed up under it.
    // A phone sideways has no clock, so it is left as it was.
    if (height > width || px('paddingTop') > 0) root.classList.toggle('full-page', px('paddingTop') > 0);
    const under = blurBelow(px('paddingTop') || room);
    if (under !== blur) root.style.setProperty('--blur', `${blur = under}px`);
    if (room === set) return;
    set = room;
    if (room) root.style.setProperty('--clock', `${room}px`);
    else root.style.removeProperty('--clock');
  };
  check();
  win.addEventListener('resize', check);
  // iOS changes its mind some time after the turn, without a word.
  win.setInterval(check, 500);
}
