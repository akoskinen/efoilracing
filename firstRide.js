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

// Frame time keeps the countdown tied to the visible map. Losing readiness
// restarts the full second, but player input cancels it for good.
export function firstRideCountdown() {
  let since = null;
  const events = new AbortController();
  return {
    signal: events.signal,
    cancel() { events.abort(); },
    reset() { since = null; },
    step(now, ready) {
      if (events.signal.aborted) return false;
      if (!ready) {
        since = null;
        return false;
      }
      since ??= now;
      if (now - since < 1000) return false;
      events.abort();
      return true;
    }
  };
}
