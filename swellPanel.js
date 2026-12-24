////////////////////////////////////////////////////////////
// swellPanel.js — how high the swell is, on a slider (S).
// It looks like the camera's panel and opens in the same place.
////////////////////////////////////////////////////////////

export const SWELL_RANGE_M = [1, 30];
// While a finger drags the slider the sea waits until it rests.
const REST_MS = 350;

/** A wave's height for reading: 3.4 m, 15 m. */
export const metres = v => `${v < 9.95 ? v.toFixed(1).replace(/\.0$/, '') : Math.round(v)} m`;

/**
 * `get()` tells how things are here: { reaches, heightM, usualM, surf, sheltered }, where
 * `reaches` is false on a lake and null until it is known. `set(m)` changes the
 * height, `set(null)` goes back to the usual one. `onOpen()` runs as it opens.
 */
export function mountSwellPanel({ button, panel, get, set, onOpen }) {
  panel.innerHTML = `
    <div class="camTitle">Swell</div>
    <label class="camSlider">
      <span class="camSliderHead"><span></span><b></b></span>
      <input type="range" min="${SWELL_RANGE_M[0]}" max="${SWELL_RANGE_M[1]}" step="1">
    </label>
    <p class="camNote"></p>
    <div class="camActions"><button type="button"></button></div>`;
  const input = panel.querySelector('input');
  const [name, value] = panel.querySelector('.camSliderHead').children;
  const note = panel.querySelector('.camNote');
  const usual = panel.querySelector('button');
  let rest = 0;

  const apply = m => {
    clearTimeout(rest);
    rest = 0;
    set(m);
    refresh();
  };
  input.addEventListener('input', () => {
    value.textContent = metres(Number(input.value));
    clearTimeout(rest);
    rest = setTimeout(() => apply(Number(input.value)), REST_MS);
  });
  input.addEventListener('change', () => {
    if (rest) apply(Number(input.value));
    input.blur();
  });
  usual.addEventListener('click', () => { apply(null); usual.blur(); });

  function refresh() {
    if (rest) return;
    const s = get();
    const sea = s.reaches === true;
    panel.classList.toggle('noSwell', !sea);
    input.disabled = usual.disabled = !sea;
    name.textContent = s.surf ? 'Biggest waves' : 'Wave height';
    value.textContent = sea ? metres(s.heightM) : '';
    if (sea) input.value = String(s.heightM);
    note.textContent = s.reaches === false ? 'No swell gets in here.'
      : s.surf ? 'They come in sets. The first is the smallest, the third and fourth are the biggest.'
        : s.sheltered ? 'It is sheltered here. The swell is out in the open.' : '';
    usual.textContent = sea ? `Usual, ${metres(s.usualM)}` : '';
  }

  let open = false;
  let visible = false;
  const show = () => {
    const on = open && visible;
    if (on && panel.hidden) onOpen?.();
    panel.hidden = !on;
    button.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (on) {
      refresh();
      // In a phone's menu it opens at the end of the list.
      panel.scrollIntoView({ block: 'nearest' });
    }
  };
  button.addEventListener('click', () => { open = !open; show(); button.blur(); });

  return {
    refresh() { if (!panel.hidden) refresh(); },
    setVisible(on) {
      if (visible === !!on) return;
      visible = !!on;
      button.hidden = !visible;
      show();
    },
    close() { open = false; show(); },
    toggle() {
      if (!visible) return;
      open = !open;
      show();
    }
  };
}
