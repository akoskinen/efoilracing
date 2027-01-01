////////////////////////////////////////////////////////////
// padMenu.js — the whole menu in one list, for a controller.
//
// Options opens it. The D-pad moves, cross picks, circle goes back. Finger and
// mouse work too. engine.js says what is in it: a page is { title, lines }, and
// a line is one of
//   { label, note, pad, run }         pressed, `leave` closes the menu first
//   { label, page }                   opens another page
//   { label, value, share, nudge }    a slider: left and right call nudge(-1 or 1)
//   { text, icons }                   only to be read
//   { head }                          a heading
////////////////////////////////////////////////////////////

import { padHints, padIcon } from './padIcons.js';

const can = line => !!line && !line.off && !!(line.run || line.page || line.nudge);

/** The next line from `at` that can be picked, round the end. Nothing else to pick: `at`. */
export function nextLine(lines, at, dir) {
  const n = lines.length;
  for (let k = 1; k <= n; k++) {
    const i = (((at + dir * k) % n) + n) % n;
    if (can(lines[i])) return i;
  }
  return at;
}

export function createPadMenu({ root, bindTap, onOpen, onClose }) {
  let stack = [];       // the pages on the way here: { make, at, pick }
  let lines = [];
  let drawn = '';
  const body = document.createElement('div');
  const title = document.createElement('h2');
  const foot = document.createElement('p');
  body.className = 'padLines';
  root.append(title, body, foot);

  const here = () => stack[stack.length - 1];

  function build(line, i) {
    if (line.head) {
      const h = document.createElement('h3');
      h.textContent = line.head;
      return h;
    }
    const row = document.createElement(can(line) || line.off ? 'button' : 'div');
    row.className = 'padLine';
    if (row.tagName === 'BUTTON') {
      row.type = 'button';
      row.disabled = !!line.off;
    }
    if (line.icons) for (const name of line.icons) row.append(padIcon(name));
    const label = document.createElement('span');
    label.className = 'padName';
    label.textContent = line.label || line.text;
    row.append(label);
    if (line.nudge) {
      const value = document.createElement('b');
      value.textContent = line.value;
      const bar = document.createElement('i');
      bar.className = 'padBar';
      bar.append(document.createElement('u'));
      bar.firstChild.style.width = `${Math.round(line.share * 100)}%`;
      row.append(value, bar);
      row.classList.add('slide');
      // By finger: the left half less, the right half more.
      bindTap(row, e => {
        const r = row.getBoundingClientRect();
        const x = e.touches?.[0]?.clientX ?? e.clientX;
        here().at = i;
        api.step(x < r.left + r.width / 2 ? 'left' : 'right');
      });
      return row;
    }
    row.classList.toggle('on', !!line.on);
    const note = line.on ? '\u2713' : line.off && line.off !== true ? line.off : line.note;
    if (note) {
      const s = document.createElement('small');
      s.textContent = note;
      row.append(s);
    }
    if (line.pad) row.append(padIcon(line.pad));
    if (line.page) row.classList.add('more');
    if (row.tagName === 'BUTTON') bindTap(row, () => { here().at = i; api.press(); });
    return row;
  }

  function render(scroll = true) {
    const top = here();
    const page = top.make();
    lines = page.lines;
    if (!can(lines[top.at])) {
      const chosen = lines.findIndex(l => l.on);
      top.at = chosen >= 0 ? chosen : nextLine(lines, -1, 1);
    }
    const now = JSON.stringify([page.title, top.at, lines]);
    if (now === drawn) return;
    drawn = now;
    const at = body.scrollTop;
    title.textContent = page.title;
    body.replaceChildren(...lines.map(build));
    const picks = lines.some(can);
    foot.replaceChildren(...padHints([
      ['upDown', picks ? 'Choose' : 'Scroll'],
      ...(picks ? [lines[top.at]?.nudge ? ['leftRight', 'Change'] : ['cross', 'Select']] : []),
      ['circle', stack.length > 1 ? 'Back' : 'Close']
    ]));
    body.scrollTop = at;
    const row = body.children[top.at];
    if (row && can(lines[top.at])) {
      row.classList.add('pad-at');
      if (scroll) {
        // The heading above the first line comes along.
        if (nextLine(lines, -1, 1) === top.at) body.scrollTop = 0;
        else row.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  const show = make => {
    stack.push({ make, at: -1 });
    drawn = '';
    body.scrollTop = 0;
    render();
  };

  const api = {
    get open() { return stack.length > 0; },
    show(make) {
      if (stack.length) return;
      root.hidden = false;
      document.body.classList.add('pad-menu');
      onOpen();
      show(make);
    },
    close() {
      if (!stack.length) return;
      stack = [];
      drawn = '';
      root.hidden = true;
      document.body.classList.remove('pad-menu');
      onClose();
    },
    back() {
      if (stack.length < 2) return api.close();
      stack.pop();
      drawn = '';
      render();
    },
    step(dir) {
      const top = here();
      if (!top) return;
      const line = lines[top.at];
      if (dir === 'left' || dir === 'right') {
        if (line?.nudge) line.nudge(dir === 'left' ? -1 : 1);
        else if (dir === 'right' && line?.page) return api.press();
        else if (dir === 'left' && stack.length > 1) return api.back();
        return render(false);
      }
      const way = dir === 'up' ? -1 : 1;
      if (!lines.some(can)) body.scrollTop += way * 90;
      else {
        top.at = nextLine(lines, top.at, way);
        render();
      }
    },
    press() {
      const line = lines[here()?.at];
      if (!can(line) || line.nudge) return;
      if (line.page) return show(line.page);
      if (line.leave) api.close();
      line.run();
      if (api.open) render();
    },
    /** What the lines say can change while it is open. */
    refresh() { if (api.open) render(false); }
  };
  return api;
}
