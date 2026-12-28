import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BOARD_LIFT_KMH, SPEED_CONVERSION } from './riders.js';
import {
  createWaterSound, rideMix, washAmount, lapSoundtrack, splashPace, windInEars, oceanMix, lipBoom,
  isSoundMuted, nextSoundChoice, onSoundMuted, setSoundMuted, SOUND_CHOICES, soundChoice
} from './waterSound.js';

const mix = (kmh, lift = 0, heightM = 0) => rideMix({ kmh, lift, heightM, maxKmh: 60 });

test('water builds up to takeoff, then hands off to wind as the hull rises', () => {
  const idle = mix(0);
  assert.ok(idle.bed > 0 && idle.bed < 0.5);
  for (let k = 1; k <= BOARD_LIFT_KMH; k++) {
    assert.ok(mix(k).bed > mix(k - 1).bed);
    assert.ok(mix(k).wash > mix(k - 1).wash);
    assert.equal(mix(k).wind, 0);
  }
  assert.equal(mix(20).bed, 1, 'speed alone cannot lift the board');
  assert.equal(mix(20, 0.5).bed, 0.5);
  assert.equal(mix(20, 1).bed, 0);
  assert.ok(mix(20, 0.5).wind > 0 && mix(20, 0.5).wind < mix(20, 1).wind);
  assert.ok(mix(20, 1).wind < mix(55, 1).wind);
  assert.ok(Math.abs(mix(80, 1).wind - 1) < 1e-9, 'fast replay stays in range');
});

test('both soundtracks follow camera height independently of bird bands', () => {
  assert.equal(lapSoundtrack(49.9), 'game_music.mp3');
  assert.equal(lapSoundtrack((50 / SPEED_CONVERSION) * SPEED_CONVERSION), 'game_music_epic.mp3');
  assert.equal(lapSoundtrack(50), 'game_music_epic.mp3');
  assert.equal(lapSoundtrack(53), 'game_music_epic.mp3');
  assert.equal(mix(0, 0, 0).music, 1);
  assert.equal(mix(30, 1, 50).music, 0.5);
  assert.equal(mix(30, 1, 60).calls, null);
  assert.equal(mix(0, 0, 60.01).calls, 'birds');
  assert.equal(mix(30, 1, 79.99).calls, 'birds');
  assert.equal(mix(30, 1, 80).calls, 'hawk');
  assert.ok(mix(30, 1, 99).music > 0);
  for (const height of [100, 150]) {
    const high = mix(30, 1, height);
    assert.equal(high.music, 0);
    assert.equal(high.calls, 'hawk');
    assert.ok(high.wind > 0);
  }
});

test('the wash rolls in only after slowing from speed', () => {
  assert.equal(washAmount(0, 0), 0, 'never moved');
  assert.equal(washAmount(0, 3), 0, 'barely moved');
  assert.ok(washAmount(0, 30) > 0.9, 'just stopped from 30 km/h');
  assert.equal(washAmount(30, 30), 0, 'still riding');
  assert.ok(washAmount(2, 20) > 0 && washAmount(2, 20) < washAmount(0, 30));
});

test('the recordings loop inside their padding and wash lifts only the hull', async t => {
  const durations = new Map();
  t.mock.method(globalThis, 'fetch', async url => {
    const bytes = await readFile(url);
    const rate = url.pathname.endsWith('calls.mp3') ? 128000 : 160000;
    durations.set(bytes.length, bytes.length * 8 / rate);
    return new Response(bytes);
  });
  const sources = [];
  const node = () => ({
    connect(output) { this.output = output; return output; },
    disconnect() { this.output = null; }
  });
  const ctx = {
    currentTime: 0,
    decodeAudioData: async bytes => ({ duration: durations.get(bytes.byteLength) }),
    createGain: () => ({ ...node(), gain: { setTargetAtTime(v) { this.value = v; } } }),
    createBufferSource() {
      const source = { ...node(), start(at, offset) { this.offset = offset; }, stop() { this.stopped = true; } };
      sources.push(source);
      return source;
    }
  };
  const sound = await createWaterSound(ctx, {});
  assert.equal(sources.length, 2);
  const [hull, lake] = sources.sort((a, b) => a.loopEnd - b.loopEnd);
  for (const [source, seconds] of [[hull, 31], [lake, 47]]) {
    assert.ok(source.loop);
    assert.equal(source.offset, source.loopStart);
    assert.equal(source.loopStart, 0.2);
    assert.equal(source.loopEnd, 0.2 + seconds);
    assert.ok(source.buffer.duration - source.loopEnd >= 0.19);
  }
  assert.equal(hull.output.output, lake.output);
  sound.setMix({ bed: 1, wash: 0 });
  const calm = lake.output.gain.value;
  const laps = hull.output.gain.value;
  assert.ok(calm > 0 && laps > 0);
  sound.setMix({ bed: 1, wash: 1 });
  assert.equal(lake.output.gain.value, calm);
  assert.ok(hull.output.gain.value > laps);
  sound.setMix({ bed: 0, wash: 0 });
  assert.equal(lake.output.gain.value, 0);
  assert.equal(hull.output.gain.value, laps);
  // Calls are independent of water gain and don't retrigger on a brief dip.
  const atHeight = (height, at) => sound.setMix(mix(45, 1, height), at);
  atHeight(65, 1);
  atHeight(65, 1.1);
  assert.equal(sources.length, 2);
  atHeight(65, 1.5);
  assert.ok([0, 3, 6].includes(sources[2].offset));
  atHeight(80, 2);
  assert.ok(sources[2].stopped);
  atHeight(100, 2.5);
  assert.ok([9, 11, 13].includes(sources[3].offset));
  atHeight(40, 3);
  assert.ok(sources[3].stopped);
  atHeight(85, 4);
  atHeight(85, 5);
  assert.equal(sources.length, 4);
  sound.stop();
});

test('the rail splashes only while it is in the water, harder with speed and lean', () => {
  const at = more => rideMix({ kmh: 40, maxKmh: 60, lift: 1, heightM: 4, ...more }).rail;
  assert.equal(at({}), 0);
  assert.ok(at({ rail: 1 }) > 0.3);
  assert.ok(at({ rail: 1.75 }) > at({ rail: 1 }));
  assert.ok(at({ rail: 1, kmh: 15 }) < at({ rail: 1 }));
  assert.ok(at({ rail: 1, distanceM: 60 }) < at({ rail: 1, distanceM: 12 }));
  assert.equal(at({ rail: 1, distanceM: 120 }), 0);
});

test('the wind blows in the ears from 30 km/h and keeps growing', () => {
  for (let k = 16; k <= 62; k++) assert.ok(windInEars(k) > windInEars(k - 1), k);
  assert.ok(windInEars(16) < 0.25);
  assert.ok(windInEars(30) > 0.55, 'most of it is there by 30');
  assert.ok(windInEars(62) > 0.99);
});

test('a slap is heard slow as well as fast, and only speed quickens the splashing', () => {
  const at = kmh => rideMix({ kmh, lift: 1, heightM: 4, splash: 1, distanceM: 6 });
  assert.ok(at(17).rail > 0.7);
  assert.equal(at(17).rail, at(50).rail);
  assert.equal(splashPace(18), 0);
  assert.equal(splashPace(50), 1);
  assert.ok(splashPace(30) > 0.2 && splashPace(30) < 0.6);
});

test('the beach is loud by the shore and the swell out at sea, neither on a lake', () => {
  assert.deepEqual(oceanMix({}), { beach: 0, swell: 0 });
  const at = more => oceanMix({ shoreM: 20, share: 1, seaM: 1, heightM: 3, ...more });
  assert.ok(at({}).beach > 0.5);
  assert.ok(at({ shoreM: 150 }).beach < at({}).beach / 2);
  assert.ok(at({ shoreM: 800 }).beach < 0.01);
  assert.ok(at({ shoreM: 800 }).swell < at({}).swell / 5, 'the open sea is calm');
  assert.ok(at({ lee: 1 }).swell < at({}).swell / 3, 'and so is it behind a wave');
  assert.ok(at({ share: 0 }).beach > 0.1, 'small waves still reach a sheltered beach');
  assert.equal(at({ share: 0 }).swell, 0);
  assert.ok(at({ seaM: 4 }).swell > at({}).swell);
  assert.ok(at({ heightM: 300 }).swell < at({}).swell);
  assert.equal(at({ heightM: 500 }).swell, 0);
  assert.equal(rideMix({ kmh: 20, lift: 1, heightM: 3 }).ocean, null);
});

test('a lip crashes loud and sharp close by, slower and duller but still felt far off', () => {
  for (const h of [10, 30]) {
    const near = lipBoom(h, 30);
    const mid = lipBoom(h, 180);
    const far = lipBoom(h, 600);
    assert.equal(near.rate, 1);
    assert.ok(mid.rate < near.rate && mid.rate > far.rate);
    assert.ok(Math.abs(far.rate - 0.8) < 1e-9);
    assert.ok(far.level < near.level && far.level > near.level * 0.25, 'still felt');
    assert.ok(far.cutHz < near.cutHz / 2 && far.sharpDb < near.sharpDb && far.bassDb > near.bassDb);
    assert.ok(near.punch > 1.5 && far.punch === 1);
    assert.ok(Math.abs(far.leadS * far.rate - 0.25) < 1e-9);
  }
  assert.ok(lipBoom(30, 40).level > lipBoom(3, 40).level * 1.5);
  const thud = lipBoom(3, 40, 1);
  assert.ok(thud.level < lipBoom(3, 40).level / 2 && thud.cutHz < 2500, 'only a thud from behind the wave');
  const next = lipBoom(3, 40, 0, 0.6);
  assert.ok(next.level < lipBoom(3, 40).level && Math.abs(next.leadS * next.rate - 0.25) < 1e-9);
});

test('the crash grows with the wave: a slap at 1 m, the whole explosion from 10 m', () => {
  const db = h => { const b = lipBoom(h, 30); return 20 * Math.log10(b.level * b.punch * 10 ** (-Math.max(0, b.bassDb) / 40)); };
  for (let h = 1; h < 30; h += 0.1) assert.ok(db(h + 0.1) > db(h) - 1e-9, `louder with height at ${h}`);
  // Each of the heights Antti named is a step you can hear.
  assert.ok(db(2) - db(1) > 5 && db(5) - db(2) > 3 && db(10) - db(5) > 2.5);
  assert.ok(lipBoom(1, 30).bassDb < -10 && lipBoom(5, 30).bassDb > 1, 'the deep boom comes with size');
  assert.ok(lipBoom(1, 30).rumbleS < 1 && lipBoom(8, 30).rumbleS === Infinity, 'and so does the long rumble');
});

test('M steps through music and commentary, and never silences the water', () => {
  const heard = [];
  onSoundMuted(() => heard.push(soundChoice().id));
  for (let i = 0; i < 4; i++) nextSoundChoice();
  assert.deepEqual(heard, ['all', 'voice', 'music', 'none', 'all']);
  assert.deepEqual(SOUND_CHOICES.map(c => [c.music, c.voice]), [[true, true], [false, true], [true, false], [false, false]]);
  assert.equal(isSoundMuted(), false);
  setSoundMuted(true);
  nextSoundChoice();
  assert.equal(isSoundMuted(), false);
  assert.equal(soundChoice().id, 'all', 'the first press only brings the sound back');
});
