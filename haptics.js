////////////////////////////////////////////////////////////
// haptics.js — one short buzz under the thumb.
//
// Android has navigator.vibrate. Safari has no such call on any iPhone. Up to
// iOS 26.4 a hidden switch flipped by its label gave the same tick as a real
// one; from 26.5 it reportedly stays still (24 December 2026). So never let a
// buzz be the only sign of something.
////////////////////////////////////////////////////////////

const BUZZ_MS = 25;
let label = null;

function hiddenSwitch() {
  label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.append(input);
  // Nobody tapped anything: the page must not hear a click.
  label.addEventListener('click', e => e.stopPropagation());
  document.body.append(label);
}

export function buzz() {
  try {
    if (navigator.vibrate) {
      navigator.vibrate(BUZZ_MS);
      return;
    }
    if (!label) hiddenSwitch();
    label.click();
    // Safari leaves the focus on the switch, where the game took every key for typing.
    label.firstChild.blur();
  } catch { /* no buzz */ }
}
