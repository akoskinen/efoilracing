import { LAST_RIDE_STORAGE_KEY, presetGeoLatLng } from './trackSchema.js';

const VISITED_KEY = 'efoil_sim_visited';
const MUNICH_ID = 'pmssg1m0q7ti4'; // SFT - Munich 2026

// Remember the visit even if the player takes over without selecting a track.
export function firstVisit(storage, params, hasSavedTracks) {
  try {
    if (storage.getItem(VISITED_KEY)) return false;
    storage.setItem(VISITED_KEY, '1');
    return !params.has('track') && !params.has('data') && !hasSavedTracks &&
      !storage.getItem(LAST_RIDE_STORAGE_KEY);
  } catch {
    // Without persistent storage we can't guarantee a one-time flight.
    return false;
  }
}

export function munichTrack(presets) {
  const mapped = presets.filter(p => p.track && presetGeoLatLng(p));
  return mapped.find(p => p.id === MUNICH_ID) ||
    mapped.find(p => /\b(munich|münchen)\b/i.test(p.name || p.track.name));
}

// Keep the keys in view through the first part of the descent. The flight
// clock continues through the switch from the globe to the board camera.
export function rideGuideStage(waiting, introMs, soundReady) {
  if (!soundReady || (!waiting && introMs == null)) return '';
  return introMs >= 5000 ? 'munich' : 'controls';
}

// The first complete draw still has to reach the screen. Start timing on
// the next frame and don't count long rendering stalls as time on the map.
export function firstRideCountdown() {
  let drawn = false;
  let last = null;
  let elapsed = 0;
  function reset() {
    drawn = false;
    last = null;
    elapsed = 0;
  }
  const events = new AbortController();
  return {
    signal: events.signal,
    cancel() { events.abort(); },
    reset,
    step(now, ready) {
      if (events.signal.aborted) return false;
      if (!ready) {
        reset();
        return false;
      }
      if (!drawn) {
        drawn = true;
        return false;
      }
      if (last !== null) elapsed += Math.min(100, now - last);
      last = now;
      if (elapsed < 1000) return false;
      events.abort();
      return true;
    }
  };
}
