import { clampViewZoom, dragView } from './globe.js';

export const MAP_HOLD_MS = 1500;
export const PAD_ZOOM_RATE = 0.9; // e-folds of distance per second, shared with chase
export const PAD_EASE_S = 0.25;

// A tap is only known on release. Once a hold fires, consume the rest of
// the press even if the player changes views with Triangle still down.
export function triangleGesture() {
  let start = null;
  let down = false;
  return (pressed, enabled, now) => {
    if (!enabled) start = null;
    else if (pressed && !down) start = now;
    down = pressed;
    if (start === null) return null;
    const held = now - start >= MAP_HOLD_MS;
    if (!held && pressed) return null;
    start = null;
    return held ? 'map' : 'cycle';
  };
}

// Treat stick travel as a drag of the globe, scaled to the viewport so
// the surface moves at the same speed on a phone and a desktop display.
export function globePadMotion() {
  let vx = 0, vy = 0, vz = 0;
  return {
    reset() { vx = vy = vz = 0; },
    step(view, x, y, zoomIn, dt, height) {
      const ease = 1 - Math.exp(-dt / PAD_EASE_S);
      const approach = (v, target) => {
        const next = v + (target - v) * ease;
        return Math.abs(next) < 0.0001 ? 0 : next;
      };
      // A light touch makes small corrections around a course.
      vx = approach(vx, x * Math.abs(x));
      vy = approach(vy, y * Math.abs(y));
      vz = approach(vz, zoomIn);
      if (!vx && !vy && !vz) return view;
      const travel = 0.8 * height * dt;
      const moved = dragView(view, vx * travel, vy * travel, height);
      const zoom = moved.zoom + vz * dt * PAD_ZOOM_RATE / Math.LN2;
      moved.zoom = clampViewZoom(zoom, moved.lat, height);
      return moved;
    }
  };
}
