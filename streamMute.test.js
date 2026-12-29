import test from 'node:test';
import assert from 'node:assert/strict';

const node = () => ({ gain: { value: 1 }, connect(to) { return to; } });
class FakeContext {
  state = 'running';
  destination = {};
  addEventListener() {}
  createGain() { return (this.last = node()); }
  createMediaElementSource() { return node(); }
}
globalThis.window = { AudioContext: FakeContext };
globalThis.document = { addEventListener() {}, hidden: false };
const { audioContext, setStreamLevel, setStreamMuted } = await import('./waterSound.js');

// Safari plays a muted player at full level through the mixer.
test('a silenced player is silent in the mixer itself, and comes back at its level', () => {
  const early = { muted: false, volume: 1 };
  setStreamMuted(early, true);
  assert.equal(early.muted, true, 'before there is a mixer');
  const ac = audioContext();
  setStreamLevel(early, 0.6);
  const gain = ac.last.gain;
  assert.equal(gain.value, 0);
  assert.equal(early.muted, false, 'the mixer has it now');
  setStreamLevel(early, 0.5);
  assert.equal(gain.value, 0, 'the camera moving away does not bring it back');
  setStreamMuted(early, false);
  assert.equal(gain.value, 0.5);
  setStreamMuted(early, true);
  assert.equal(gain.value, 0);
});
