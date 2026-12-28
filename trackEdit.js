////////////////////////////////////////////////////////////
// trackEdit.js — the designer's changes to a track, and its undo.
//
// A turn buoy lies on the water, and `visits` is the order it is ridden in.
// The two must never drift apart: a turn buoy no turn uses looks like a
// duplicate that will not go away.
////////////////////////////////////////////////////////////

const turnsOf = (track, buoy) => (track.visits || []).filter(v => v.buoy === buoy).length;

/** Takes the buoy off the water, with every turn round it. */
export function deleteBuoy(track, index) {
  if (!track.buoys[index]) return false;
  track.visits = (track.visits || [])
    .filter(v => v.buoy !== index)
    .map(v => ({ ...v, buoy: v.buoy > index ? v.buoy - 1 : v.buoy }));
  track.buoys.splice(index, 1);
  return true;
}

/** Takes one turn out of the course. Its buoy goes too when nothing else rounds it. */
export function deleteTurn(track, visitIndex) {
  const turn = (track.visits || [])[visitIndex];
  if (!turn) return false;
  if (turnsOf(track, turn.buoy) < 2) return deleteBuoy(track, turn.buoy);
  track.visits.splice(visitIndex, 1);
  return true;
}

/** What Delete means for a selection: a buoy picked on the map is the buoy, a row in the list is that turn. */
export function deleteSelection(track, selection) {
  if (selection?.kind === 'buoy') return deleteBuoy(track, selection.index);
  if (selection?.kind !== 'visit') return false;
  const turn = (track.visits || [])[selection.index];
  if (!turn) return false;
  return selection.onMap ? deleteBuoy(track, turn.buoy) : deleteTurn(track, selection.index);
}

/** Adds a turn round a buoy at `at` in the course order. Returns its selection. */
export function addTurn(track, buoy, at, side = 'right') {
  if (!track.visits) track.visits = [];
  const index = Math.max(0, Math.min(at, track.visits.length));
  track.visits.splice(index, 0, { buoy, side });
  return { kind: 'visit', index };
}

/** Makes a turn buoy a marker or the other way round. Returns the selection that keeps it picked. */
export function setBuoyType(track, index, type, at = Infinity) {
  const buoy = track.buoys[index];
  if (!buoy) return null;
  const isTurn = type !== 'marker';
  buoy.type = isTurn ? 'turn' : 'marker';
  if (!isTurn) {
    track.visits = (track.visits || []).filter(v => v.buoy !== index);
    return { kind: 'buoy', index };
  }
  if (!buoy.rounding) buoy.rounding = 'right';
  if (buoy.optimalSpeed == null) buoy.optimalSpeed = 30;
  const turn = (track.visits || []).findIndex(v => v.buoy === index);
  return { ...(turn >= 0 ? { kind: 'visit', index: turn } : addTurn(track, index, at)), onMap: true };
}

/**
 * Undo and redo over whole states (strings), each with a tag that goes with it.
 * `note` takes the state after every change and keeps the one before, so a click
 * that changes nothing is never a step. A new tag alone is no step either.
 */
export function createHistory(most = 100) {
  let now = null;
  let back = [];
  let ahead = [];
  return {
    start(state, tag = null) { now = { state, tag }; back = []; ahead = []; },
    note(state, tag = null) {
      if (now && state === now.state) {
        now = { state, tag };
        return false;
      }
      if (now) back.push(now);
      if (back.length > most) back.shift();
      ahead = [];
      now = { state, tag };
      return true;
    },
    undo() {
      if (!back.length) return null;
      ahead.push(now);
      now = back.pop();
      return now;
    },
    redo() {
      if (!ahead.length) return null;
      back.push(now);
      now = ahead.pop();
      return now;
    },
    get now() { return now; },
    get canUndo() { return back.length > 0; },
    get canRedo() { return ahead.length > 0; }
  };
}
