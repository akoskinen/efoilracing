// cleanPlayer.js — starts a track from its beginning, with nothing left of its last run.
//
// Safari's player reads up to half a second ahead into the mixer. Stopped and wound
// back, it keeps that piece and plays it first at the next start, at full level, however
// long ago it was. Only loading the track again throws it away. Safari then downloads
// the whole track again (8 MB), so once a track has been started a copy is kept in
// memory to load from.

const played = new WeakSet();
const copies = new WeakMap(); // null while it downloads

async function keepCopy(audio) {
  if (copies.has(audio)) return;
  copies.set(audio, null);
  try {
    const res = await fetch(audio.src, { priority: 'low' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    copies.set(audio, URL.createObjectURL(await res.blob()));
  } catch {
    copies.delete(audio); // The next start asks again.
  }
}

/** Call right before play(), for a start from the beginning. */
export function startClean(audio) {
  if (played.has(audio)) {
    const copy = copies.get(audio);
    if (copy && audio.src !== copy) audio.src = copy; // This loads it too.
    else audio.load();
  }
  played.add(audio);
  keepCopy(audio);
}
