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

// The same intro clock runs on both sides of the globe-to-board handoff.
// Zero is the first frame after the player presses Let's GO!
export function rideGuideStage(waiting, introMs, soundReady) {
  if (!soundReady) return '';
  if (introMs != null) return 'munich';
  return waiting ? 'controls' : '';
}

/**
 * Where the sim opens. A link wins, then the course ridden last, and with
 * neither the World Map. `known(id)` is the key of a course that can be ridden
 * now, or null. Shared courses arrive with the library a moment after start,
 * so until it is `loaded` the answer for one of those is 'wait'.
 */
export function startPlace({ linkId, lastId, known, loaded }) {
  for (const id of [linkId, lastId]) {
    if (!id) continue;
    const key = known(id);
    if (key) return { key };
    if (!loaded) return { wait: true };
  }
  return { map: true };
}
