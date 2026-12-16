////////////////////////////////////////////////////////////
// studio/scene.js — the little top-down race scene for each scenario.
//
// World units are metres with y pointing up the screen. A scene is built
// once from its spec (scenarios.js) and drawn at any time t, in seconds.
// t = scene.moment is when the commentator speaks.
////////////////////////////////////////////////////////////

const GHOST_RGB = '255,136,255';
const LINE_YELLOW = '#ffd54a';
const TONE = { good: '#6fdc8c', warn: '#ffb454', bad: '#ff7a6b', record: '#ffd54a', neutral: '#ffffff' };
const KMH = 1 / 3.6;

// A path with a speed profile. `keys` are [u, km/h] over the path's length
// (u from 0 to 1). Time along the path follows from the speeds.
function makeTrack(points, keys) {
  const dist = [0];
  for (let i = 1; i < points.length; i++) {
    dist.push(dist[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y));
  }
  const total = dist[dist.length - 1] || 1;
  const kmhAt = (u) => {
    if (u <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (u <= keys[i][0]) {
        const [u0, v0] = keys[i - 1];
        const [u1, v1] = keys[i];
        return v0 + (v1 - v0) * ((u - u0) / Math.max(1e-6, u1 - u0));
      }
    }
    return keys[keys.length - 1][1];
  };
  const time = [0];
  for (let i = 1; i < points.length; i++) {
    const u = (dist[i] + dist[i - 1]) / 2 / total;
    time.push(time[i - 1] + (dist[i] - dist[i - 1]) / Math.max(0.5, kmhAt(u) * KMH));
  }
  const duration = time[time.length - 1];
  return {
    points, dist, time, duration, total,
    timeAtIndex: (i) => time[Math.max(0, Math.min(time.length - 1, i))],
    sample(t) {
      const tt = Math.max(0, Math.min(duration, t));
      let lo = 0;
      let hi = time.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (time[mid] <= tt) lo = mid; else hi = mid;
      }
      const a = points[lo];
      const b = points[hi];
      const f = (tt - time[lo]) / Math.max(1e-6, time[hi] - time[lo]);
      const x = a.x + (b.x - a.x) * f;
      const y = a.y + (b.y - a.y) * f;
      const u = (dist[lo] + (dist[hi] - dist[lo]) * f) / total;
      // Before the start and after the end the board keeps moving straight.
      const h = Math.atan2(b.y - a.y, b.x - a.x);
      const v = kmhAt(u);
      if (t < 0 || t > duration) {
        const over = t < 0 ? t : t - duration;
        const p = t < 0 ? points[0] : points[points.length - 1];
        const q = t < 0 ? points[1] : points[points.length - 2];
        const hh = t < 0 ? Math.atan2(q.y - p.y, q.x - p.x) : Math.atan2(p.y - q.y, p.x - q.x);
        const vv = (t < 0 ? keys[0][1] : keys[keys.length - 1][1]) * KMH;
        return { x: p.x + Math.cos(hh) * vv * over, y: p.y + Math.sin(hh) * vv * over, h: hh, v: vv / KMH };
      }
      return { x, y, h, v };
    }
  };
}

function straightTrack(x0, y0, x1, y1, keys) {
  const pts = [];
  for (let i = 0; i <= 40; i++) pts.push({ x: x0 + (x1 - x0) * i / 40, y: y0 + (y1 - y0) * i / 40 });
  return makeTrack(pts, keys);
}

// Round a buoy at the origin clockwise (the buoy on the rider's right),
// coming up from below and leaving downwards. `r` is the closest distance
// to the buoy. `shift` moves the arc so the closest point comes early (on
// the way in) or late (on the way out); `k` is how far.
function turnPoints(r, shift, k, legM = 30) {
  const dirs = { none: [0, -1], early: [Math.SQRT1_2, -Math.SQRT1_2], late: [-Math.SQRT1_2, -Math.SQRT1_2] };
  const [dx, dy] = dirs[shift] || dirs.none;
  const cx = dx * k;
  const cy = dy * k;
  const R = r + k;
  const pts = [];
  for (let i = 0; i <= 12; i++) pts.push({ x: cx - R, y: cy - legM + legM * i / 12 });
  for (let i = 1; i <= 48; i++) {
    const a = Math.PI - Math.PI * i / 48;
    pts.push({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a) });
  }
  for (let i = 1; i <= 12; i++) pts.push({ x: cx + R, y: cy - legM * i / 12 });
  let apex = 0;
  let best = Infinity;
  pts.forEach((p, i) => {
    const d = Math.hypot(p.x, p.y);
    if (d < best) { best = d; apex = i; }
  });
  return { pts, apex, exitX: cx + R };
}

const IDEAL = turnPoints(2.6, 'late', 2).pts;

// Turns are drawn on their side (coming in from the left, rounding the buoy
// on the right, heading back left) so they fill a wide frame. The view is
// fitted to the part of the turn round the buoy, with the HUD kept clear.
const TURN_ROT = -Math.PI / 2;
function turnView(pts) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const p of pts) {
    if (p.y < -14) continue;
    const vy = -p.x;
    lo = Math.min(lo, vy);
    hi = Math.max(hi, vy);
  }
  const h = Math.max(26, Math.min(52, (hi - lo) * 1.7 + 8));
  const w = h * 16 / 9;
  return { cx: Math.max(-6, -w * 0.18), cy: (hi + lo) / 2 - h * 0.16, h, rot: TURN_ROT };
}

function lapClock(startSec) {
  return (t) => startSec + Math.max(0, t);
}

function formatClock(sec) {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${String(m).padStart(2, '0')}:${r.toFixed(2).padStart(5, '0')}`;
}

// --- Scene builders --------------------------------------------------------

function turnScene(spec) {
  const shape = turnPoints(spec.r, spec.shift || 'none', spec.k || 0);
  const uApex = shape.apex / (shape.pts.length - 1);
  const track = makeTrack(shape.pts, [
    [0, spec.vIn],
    [Math.max(0.05, uApex - 0.16), spec.vIn],
    [uApex, spec.vApex],
    [Math.min(0.97, uApex + 0.22), spec.vOut],
    [1, spec.vOut]
  ]);
  const tApex = track.timeAtIndex(shape.apex);
  let moment = tApex;
  if (spec.moment === 'exit') moment = tApex + 0.9;
  if (spec.moment === 'approach') moment = Math.max(0.3, tApex - 1.6);
  const late = spec.throttle === 'late';
  const clock = lapClock(31.2);
  const scene = {
    kind: 'turn',
    duration: track.duration,
    moment,
    view: turnView(shape.pts),
    buoys: [{ x: 0, y: 0, label: spec.finishAfter ? '6' : '3', clockwise: true }],
    gates: [],
    ideal: IDEAL,
    showIdeal: true,
    rider: track,
    badges: [{ t0: moment, text: spec.badge, tone: spec.tone }],
    marks: [],
    hud(t) {
      const thr = late
        ? (t < tApex - 1.2 ? 1 : t < tApex + 0.9 ? 0.15 : 1)
        : (t < tApex - 1.2 ? 1 : t < tApex - 0.15 ? 0.35 : 1);
      return { lap: formatClock(clock(t)), speed: track.sample(t).v, throttle: thr };
    }
  };
  const apexPt = shape.pts[shape.apex];
  scene.marks.push({ t: tApex, x: apexPt.x, y: apexPt.y, text: spec.note || 'apex', tone: spec.tone });
  if (spec.finishAfter) {
    scene.gates.push({ x1: shape.exitX - 7, y1: -24, x2: shape.exitX + 7, y2: -24, label: 'FINISH' });
  }
  if (spec.rail) scene.rail = { t0: tApex - 0.7, t1: tApex + 0.6 };
  if (spec.streak) scene.streak = spec.streak;
  return scene;
}

function hitScene(spec) {
  const shape = turnPoints(0.25, 'late', 1.5);
  const uApex = shape.apex / (shape.pts.length - 1);
  const track = makeTrack(shape.pts, [
    [0, 34], [uApex - 0.12, 32], [uApex, 27], [uApex + 0.08, 17], [1, 24]
  ]);
  const tHit = track.timeAtIndex(shape.apex) - 0.08;
  const clock = lapClock(spec.finishAfter ? 58.4 : 31.2);
  const before = spec.second ? 10 : 0;
  const scene = {
    kind: 'hit',
    duration: track.duration,
    moment: tHit,
    view: turnView(shape.pts),
    buoys: [{ x: 0, y: 0, label: spec.finishAfter ? '6' : '3', clockwise: true, hitAt: tHit }],
    gates: [],
    ideal: IDEAL,
    showIdeal: true,
    rider: track,
    badges: [{ t0: tHit, text: spec.second ? 'Second hit · +10 s more' : '+10 s · this lap won’t count', tone: 'bad' }],
    marks: [],
    hud(t) {
      const pen = before + (t >= tHit ? 10 : 0);
      const out = { lap: formatClock(clock(t) + pen), speed: track.sample(t).v, penalty: pen };
      if (spec.onPace) out.delta = t < tHit ? -1.24 : 8.76;
      return out;
    }
  };
  if (spec.finishAfter) scene.gates.push({ x1: shape.exitX - 7, y1: -24, x2: shape.exitX + 7, y2: -24, label: 'FINISH' });
  return scene;
}

function startScene(spec) {
  const v = spec.speed;
  const track = straightTrack(0, -34, 0, 30, [[0, v * 0.85], [0.5, v], [1, v * 1.05]]);
  const tCross = track.duration * 0.53;
  return {
    kind: 'start',
    duration: track.duration,
    moment: tCross,
    view: { cx: 0, cy: 0, h: 46, follow: true },
    buoys: [],
    gates: [{ x1: -9, y1: 0, x2: 9, y2: 0, label: 'START' }],
    rider: track,
    badges: [{ t0: tCross, text: `Start · ${v} km/h`, tone: v >= 50 ? 'good' : v >= 30 ? 'neutral' : 'warn' }],
    marks: [],
    hud(t) {
      return { lap: formatClock(Math.max(0, t - tCross)), speed: track.sample(t).v };
    }
  };
}

function prestartScene() {
  const pts = [];
  for (let i = 0; i <= 50; i++) {
    const a = i / 50;
    pts.push({ x: -24 + 24 * Math.sin(a * Math.PI / 2), y: -22 + 19 * a });
  }
  const track = makeTrack(pts, [[0, 16], [1, 22]]);
  return {
    kind: 'prestart',
    duration: track.duration,
    moment: 0.6,
    view: { cx: -8, cy: -15, h: 44 },
    buoys: [],
    gates: [{ x1: -9, y1: 0, x2: 9, y2: 0, label: 'START' }],
    rider: track,
    badges: [{ t0: 0.6, text: 'Lining up', tone: 'neutral' }],
    marks: [],
    hud(t) { return { lap: formatClock(0), speed: track.sample(t).v }; }
  };
}

function lapSeconds(text) {
  const [m, s] = String(text).split(':');
  return Number(m) * 60 + Number(s);
}

function finishScene(spec) {
  const track = straightTrack(0, -34, 0, 30, [[0, 40], [1, 42]]);
  const tCross = track.duration * 0.53;
  const final = lapSeconds(spec.lap);
  return {
    kind: 'finish',
    duration: track.duration,
    moment: tCross,
    view: { cx: 0, cy: 0, h: 46, follow: true },
    buoys: [],
    gates: [{ x1: -9, y1: 0, x2: 9, y2: 0, label: 'FINISH' }],
    rider: track,
    badges: [{ t0: tCross, text: `${spec.lap} · ${spec.badge}`, tone: spec.tone }],
    marks: [],
    hud(t) {
      const lap = t < tCross ? final - (tCross - t) : final;
      return { lap: formatClock(lap), speed: track.sample(t).v, penalty: spec.penalty ? 10 : 0, frozen: t >= tCross };
    }
  };
}

// The rider and the ghost side by side on a straight. `gap(t)` is how many
// metres the rider is ahead (negative: behind).
function ghostScene(spec) {
  const v = 40 * KMH;
  const dur = 5;
  const gaps = {
    gaining: (u) => -13 + 9 * u,
    losing: (u) => -3 - 9 * u,
    overtake: (u) => -6 + 12 * u,
    overtaken: (u) => 6 - 12 * u,
    neck: (u) => 0.7 * Math.sin(u * Math.PI * 3)
  };
  const gap = gaps[spec.mode] || gaps.neck;
  const moment = spec.mode === 'overtake' || spec.mode === 'overtaken' ? dur / 2 : dur * 0.55;
  const line = (x, ahead) => ({
    duration: dur,
    sample(t) {
      const u = Math.max(0, Math.min(1, t / dur));
      const y = -20 + v * t + (ahead ? gap(u) : 0);
      return { x, y, h: Math.PI / 2, v: 40 + (ahead ? 3 * Math.sign(gaps[spec.mode] ? gap(1) - gap(0) : 0) : 0) };
    }
  });
  const rider = line(-2.2, true);
  const ghost = line(2.2, false);
  const labels = {
    gaining: 'Closing in', losing: 'Losing ground', overtake: 'Into the lead',
    overtaken: 'Ghost goes by', neck: 'Side by side'
  };
  const tones = { gaining: 'good', losing: 'bad', overtake: 'good', overtaken: 'bad', neck: 'neutral' };
  return {
    kind: 'ghost',
    duration: dur,
    moment,
    view: { cx: 0, cy: 0, h: 40, follow: true },
    buoys: [],
    gates: [],
    rider,
    ghost,
    badges: [{ t0: moment, text: labels[spec.mode], tone: tones[spec.mode] }],
    marks: [],
    hud(t) {
      const u = Math.max(0, Math.min(1, t / dur));
      return { lap: formatClock(24.6 + t), speed: 40, delta: -gap(u) / v };
    }
  };
}

function photoScene(spec) {
  const v = 41 * KMH;
  const dur = 4.6;
  const tCross = 2.6;
  const lead = spec.win ? 0.45 : -0.6;
  const rider = {
    duration: dur,
    sample(t) {
      const ramp = Math.max(0, Math.min(1, t / tCross));
      return { x: -2, y: -tCross * v + v * t + lead * ramp * ramp, h: Math.PI / 2, v: 41 };
    }
  };
  const ghost = {
    duration: dur,
    sample(t) { return { x: 2, y: -tCross * v + v * t, h: Math.PI / 2, v: 41 }; }
  };
  const tRider = tCross - lead / v;
  const delta = spec.win ? -0.04 : 0.06;
  return {
    kind: 'photo',
    duration: dur,
    moment: tCross,
    view: { cx: 0, cy: 0, h: 34, follow: true },
    buoys: [],
    gates: [{ x1: -9, y1: 0, x2: 9, y2: 0, label: 'FINISH' }],
    rider,
    ghost,
    badges: [{ t0: tCross, text: spec.win ? 'Beats the ghost by 0.04 s' : 'Ghost wins by 0.06 s', tone: spec.win ? 'good' : 'bad' }],
    marks: [],
    hud(t) {
      const lap = t < tRider ? 64.3 - (tRider - t) : 64.3;
      return { lap: formatClock(lap), speed: 41, delta: t < tCross ? delta * 0.5 : delta, frozen: t >= tRider };
    }
  };
}

function straightScene(spec) {
  const keys = spec.top ? [[0, 47], [0.6, 57.8], [1, 58.2]] : [[0, 38], [1, 38]];
  const pts = [];
  for (let i = 0; i <= 60; i++) {
    const a = i / 60;
    pts.push({ x: spec.top ? 0 : 3 * Math.sin(a * Math.PI * 1.5), y: -30 + 90 * a });
  }
  const track = makeTrack(pts, keys);
  const moment = spec.top ? track.duration * 0.62 : track.duration * 0.35;
  return {
    kind: 'straight',
    duration: Math.min(track.duration, 6),
    moment,
    view: { cx: 0, cy: 0, h: 40, follow: true },
    buoys: [],
    gates: [],
    rider: track,
    badges: [{ t0: moment, text: spec.top ? 'Top speed of the session · 58 km/h' : 'Long straight', tone: spec.top ? 'good' : 'neutral' }],
    marks: [],
    hud(t) { return { lap: formatClock(18.2 + t), speed: track.sample(t).v }; }
  };
}

export function buildScene(spec) {
  switch (spec.type) {
    case 'turn': return turnScene(spec);
    case 'hit': return hitScene(spec);
    case 'start': return startScene(spec);
    case 'prestart': return prestartScene(spec);
    case 'finish': return finishScene(spec);
    case 'ghost': return ghostScene(spec);
    case 'photo': return photoScene(spec);
    default: return straightScene(spec);
  }
}

// --- Drawing ----------------------------------------------------------------

function hash(i, j) {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function drawScene(ctx, w, h, scene, t, opts = {}) {
  const dpr = opts.dpr || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const W = w / dpr;
  const H = h / dpr;
  const scale = H / scene.view.h;
  const me = scene.rider.sample(t);
  // `rot` turns the world inside the frame; cx, cy are in the turned frame.
  const rot = scene.view.rot || 0;
  const cr = Math.cos(rot);
  const srt = Math.sin(rot);
  let cx = scene.view.cx;
  let cy = scene.view.cy;
  if (scene.view.follow) {
    // The board rides above the middle, clear of the HUD at the bottom.
    cy = me.y - scene.view.h * 0.14;
    if (scene.ghost) cy = (me.y + scene.ghost.sample(t).y) / 2 - scene.view.h * 0.14;
  }
  const vx = (x, y) => x * cr - y * srt;
  const vy = (x, y) => x * srt + y * cr;
  const px = (x) => W / 2 + (x - cx) * scale;
  const py = (y) => H / 2 - (y - cy) * scale;
  const P = (x, y) => [px(vx(x, y)), py(vy(x, y))];

  // Water, with faint ripples fixed to the world so a moving view reads as speed.
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0d2a33');
  g.addColorStop(1, '#081a20');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(160,210,225,0.07)';
  ctx.lineWidth = 1;
  const cell = 6;
  const x0 = Math.floor((cx - (W / 2) / scale) / cell) - 1;
  const x1 = Math.ceil((cx + (W / 2) / scale) / cell) + 1;
  const y0 = Math.floor((cy - (H / 2) / scale) / cell) - 1;
  const y1 = Math.ceil((cy + (H / 2) / scale) / cell) + 1;
  ctx.beginPath();
  for (let i = x0; i <= x1; i++) {
    for (let j = y0; j <= y1; j++) {
      const rx = px(i * cell + hash(i, j) * cell);
      const ry = py(j * cell + hash(j, i) * cell);
      const len = (0.8 + hash(i + 3, j) * 1.6) * scale;
      ctx.moveTo(rx - len, ry);
      ctx.quadraticCurveTo(rx, ry - 0.25 * scale, rx + len, ry);
    }
  }
  ctx.stroke();

  // The racing line, yellow and dashed like the sim's.
  if (scene.showIdeal && scene.ideal) {
    ctx.save();
    ctx.strokeStyle = LINE_YELLOW;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(2, 0.35 * scale);
    ctx.setLineDash([0.9 * scale, 0.9 * scale]);
    ctx.beginPath();
    scene.ideal.forEach((p, i) => (i ? ctx.lineTo(...P(p.x, p.y)) : ctx.moveTo(...P(p.x, p.y))));
    ctx.stroke();
    ctx.restore();
  }

  // Gates.
  for (const gate of scene.gates) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.moveTo(...P(gate.x1, gate.y1));
    ctx.lineTo(...P(gate.x2, gate.y2));
    ctx.stroke();
    ctx.setLineDash([]);
    for (const [x, y] of [[gate.x1, gate.y1], [gate.x2, gate.y2]]) {
      ctx.fillStyle = '#ff9a3c';
      ctx.beginPath();
      ctx.arc(...P(x, y), Math.max(4, 0.7 * scale), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.font = '600 11px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'left';
    const [lx, ly] = P(gate.x2, gate.y2);
    ctx.fillText(gate.label, lx + 10, ly + 4);
    ctx.restore();
  }

  // Wakes: the last couple of seconds of each board's path.
  const wake = (track, rgb) => {
    ctx.save();
    ctx.lineCap = 'round';
    const steps = 40;
    for (let i = steps; i > 0; i--) {
      const ta = t - (i / steps) * 2.4;
      const tb = t - ((i - 1) / steps) * 2.4;
      const a = track.sample(ta);
      const b = track.sample(tb);
      ctx.strokeStyle = `rgba(${rgb},${(0.5 * (1 - i / steps)).toFixed(3)})`;
      ctx.lineWidth = Math.max(1.5, 0.5 * scale * (1 - i / steps) + 1);
      ctx.beginPath();
      ctx.moveTo(...P(a.x, a.y));
      ctx.lineTo(...P(b.x, b.y));
      ctx.stroke();
    }
    ctx.restore();
  };
  if (scene.ghost) wake(scene.ghost, GHOST_RGB);
  wake(scene.rider, '255,255,255');

  // Buoys, with an arrow showing which way round they go.
  for (const b of scene.buoys) {
    const hit = b.hitAt != null && t >= b.hitAt && t < b.hitAt + 1.4;
    const wob = hit ? Math.sin((t - b.hitAt) * 30) * (1 - (t - b.hitAt) / 1.4) * 0.5 : 0;
    const [bx, by] = P(b.x + wob, b.y);
    const r = Math.max(7, 0.9 * scale);
    if (b.clockwise) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.25)';
      ctx.lineWidth = 1.5;
      ctx.translate(bx, by);
      ctx.rotate(-rot);
      ctx.beginPath();
      ctx.arc(0, 0, r * 2.6, Math.PI * 0.95, Math.PI * 0.05, false);
      ctx.stroke();
      const ax = Math.cos(Math.PI * 0.05) * r * 2.6;
      const ay = Math.sin(Math.PI * 0.05) * r * 2.6;
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.moveTo(ax - 5, ay - 2);
      ctx.lineTo(ax + 5, ay - 2);
      ctx.lineTo(ax, ay + 6);
      ctx.fill();
      ctx.restore();
    }
    if (hit) {
      ctx.fillStyle = `rgba(255,90,80,${(0.5 * (1 - (t - b.hitAt) / 1.4)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(bx, by, r * (2 + (t - b.hitAt) * 3), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = hit ? '#ff7a6b' : '#f4f6f7';
    ctx.beginPath();
    ctx.moveTo(bx, by - r * 1.15);
    ctx.lineTo(bx + r, by + r * 0.75);
    ctx.lineTo(bx - r, by + r * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 13px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(b.label, bx, by - r * 1.6);
  }

  // Apex and other marks.
  for (const m of scene.marks) {
    if (t < m.t) continue;
    const age = t - m.t;
    const a = Math.max(0, 1 - age / 2.5);
    if (a <= 0) continue;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = TONE[m.tone] || '#fff';
    ctx.beginPath();
    const [mx, my] = P(m.x, m.y);
    ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 12px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(m.text, mx, my - 12);
    ctx.restore();
  }

  // Rail turn spray, thrown to the outside of the turn.
  if (scene.rail && t > scene.rail.t0 && t < scene.rail.t1 + 1) {
    ctx.save();
    for (let i = 0; i < 60; i++) {
      const born = scene.rail.t0 + (i / 60) * (scene.rail.t1 - scene.rail.t0);
      const age = t - born;
      if (age < 0 || age > 1) continue;
      const p = scene.rider.sample(born);
      const out = p.h + Math.PI / 2 + (hash(i, 7) - 0.5) * 0.8;
      const d = (1.2 + hash(i, 3) * 3) * age * 2;
      ctx.fillStyle = `rgba(255,255,255,${(0.8 * (1 - age)).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(...P(p.x + Math.cos(out) * d, p.y + Math.sin(out) * d), 1.6 + hash(i, 9) * 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Boards: the rider solid white, the ghost a hollow pink outline.
  const board = (p, ghost) => {
    // Drawn at 1.5× its 2.2 m so it reads at a glance.
    const len = Math.max(22, 3.3 * scale);
    const wid = len * 0.34;
    ctx.save();
    ctx.translate(...P(p.x, p.y));
    ctx.rotate(-(p.h + rot));
    ctx.beginPath();
    ctx.moveTo(len * 0.55, 0);
    ctx.quadraticCurveTo(len * 0.45, -wid / 2, len * 0.15, -wid / 2);
    ctx.lineTo(-len * 0.45, -wid / 2);
    ctx.quadraticCurveTo(-len * 0.5, 0, -len * 0.45, wid / 2);
    ctx.lineTo(len * 0.15, wid / 2);
    ctx.quadraticCurveTo(len * 0.45, wid / 2, len * 0.55, 0);
    if (ghost) {
      ctx.strokeStyle = `rgb(${GHOST_RGB})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.fillStyle = '#0c1418';
      ctx.fillRect(-len * 0.1, -wid * 0.18, len * 0.2, wid * 0.36);
    }
    ctx.restore();
  };
  if (scene.ghost) board(scene.ghost.sample(t), true);
  board(me, false);

  // The cue: a ring on the board when it's time to speak.
  const since = t - scene.moment;
  if (since >= -0.05 && since < 1.1) {
    const k = Math.max(0, since) / 1.1;
    ctx.save();
    ctx.strokeStyle = `rgba(255,213,74,${(1 - k).toFixed(3)})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(...P(me.x, me.y), 18 + k * 40, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // Badges, top left, once their moment has come.
  ctx.save();
  const ui = Math.min(1, H / 440);
  ctx.scale(ui, ui);
  let by = 18;
  for (const b of scene.badges) {
    if (t < b.t0) continue;
    const a = Math.min(1, (t - b.t0) / 0.2);
    ctx.globalAlpha = a;
    ctx.font = '650 15px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'left';
    const text = b.text;
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(6,14,18,0.7)';
    roundRect(ctx, 14, by, tw + 22, 30, 15);
    ctx.fill();
    ctx.fillStyle = TONE[b.tone] || '#fff';
    ctx.fillText(text, 25, by + 20);
    by += 38;
  }
  if (scene.streak) {
    ctx.globalAlpha = 1;
    ctx.font = '700 15px system-ui, -apple-system, Helvetica, sans-serif';
    for (let i = 0; i < scene.streak; i++) {
      const lit = i < scene.streak - 1 || t >= scene.moment;
      ctx.fillStyle = lit ? TONE.good : 'rgba(255,255,255,0.25)';
      ctx.fillText('✓', 18 + i * 22, by + 18);
    }
  }
  ctx.restore();

  // "NOW" in big letters at the moment.
  if (since >= 0 && since < 1.0) {
    ctx.save();
    ctx.globalAlpha = since < 0.15 ? since / 0.15 : 1 - Math.max(0, since - 0.6) / 0.4;
    ctx.fillStyle = LINE_YELLOW;
    ctx.font = '800 30px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'right';
    ctx.scale(ui, ui);
    ctx.fillText('NOW', W / ui - 20, 44);
    ctx.restore();
  }

  drawHud(ctx, W, H, scene.hud(t));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// The sim's meter, small: lap time, speed, and the gap to the ghost.
function drawHud(ctx, W, H, hud) {
  ctx.save();
  // Shrinks with a small scene (a phone) so it doesn't cover the action.
  const k = Math.min(1, H / 440);
  ctx.translate(W / 2, H);
  ctx.scale(k, k);
  ctx.textAlign = 'center';
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 4;
  const x = 0;
  const base = -16;
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '600 10px system-ui, -apple-system, Helvetica, sans-serif';
  ctx.fillText('LAPTIME', x, base - 62);
  ctx.fillStyle = hud.penalty ? '#ff7a6b' : '#fff';
  ctx.font = '800 26px system-ui, -apple-system, Helvetica, sans-serif';
  ctx.fillText(hud.lap, x, base - 36);
  if (hud.penalty) {
    ctx.font = '700 12px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`+${hud.penalty} s`, x + 78, base - 40);
    ctx.textAlign = 'center';
  }
  ctx.fillStyle = '#fff';
  ctx.font = '800 22px system-ui, -apple-system, Helvetica, sans-serif';
  ctx.fillText((hud.speed || 0).toFixed(1), x, base - 6);
  ctx.font = '600 9px system-ui, -apple-system, Helvetica, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('KM/H', x, base + 6);
  if (Number.isFinite(hud.delta)) {
    const ahead = hud.delta < 0;
    ctx.textAlign = 'left';
    ctx.font = '600 10px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('VS GHOST', x + 84, base - 62);
    ctx.font = '800 18px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.fillStyle = ahead ? '#6fdc8c' : '#ff7a6b';
    ctx.fillText(`${ahead ? '−' : '+'}${Math.abs(hud.delta).toFixed(2)} s`, x + 84, base - 40);
  }
  if (hud.throttle != null) {
    ctx.textAlign = 'right';
    ctx.font = '600 10px system-ui, -apple-system, Helvetica, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('THROTTLE', x - 84, base - 62);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    ctx.fillRect(x - 154, base - 52, 70, 8);
    ctx.fillStyle = hud.throttle > 0.6 ? '#6fdc8c' : '#ffb454';
    ctx.fillRect(x - 154, base - 52, 70 * hud.throttle, 8);
  }
  ctx.restore();
}
