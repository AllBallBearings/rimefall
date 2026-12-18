import assert from 'node:assert/strict';
import { SLAB, slabPoint, slabSign, PACKET_LIMIT } from '../src/slab.js';
import { lines, lineX, lineHeading } from '../src/course.js';
import { sample, height } from '../src/terrain.js';
import { createState, step } from '../src/physics.js';
import { autopilot } from '../src/autopilot.js';
import { begin, ride, replay, replayStep } from '../src/competition.js';

// Sample the warped perimeter as drawn on the face map. The trigger
// must agree on all four edges, including the broken crown.
for (let i = -8; i <= 8; i++) for (let j = 0; j <= 8; j++) {
  const p = slabPoint(i / 8, j / 8);
  const sign = slabSign(p.x, p.d);
  if (Math.abs(i) === 8 || j === 0 || j === 8) assert.ok(Math.abs(sign) < 1e-6);
  else assert.ok(sign > 0);
  const g = sample(p.x, p.d);
  assert.ok(g.depth > .55 && g.dd < -.3, 'The bank needs deep snow on a falling slope');
  for (const line of lines) assert.ok(Math.abs(p.x - lineX(line, p.d)) > 12);
}
for (const line of lines) {
  const d = SLAB.d - 90;
  const s = createState(lineX(line, d), d, 19, lineHeading(line, d));
  while (s.d < SLAB.d + 52 && !s.crashed && s.t < 15) {
    step(s, autopilot(s, line));
    assert.equal(s.slab.warning, 0, 'The recommended line must stay clear');
  }
  assert.ok(!s.crashed && s.d >= SLAB.d + 52);
}

const start = [-119, 623, 18, -.1974];
function cross(input) {
  const run = begin(start);
  const s = run.s, notices = [], fractures = [];
  let firstEntry, airborne = 0, runout = 0, peakPackets = 0, peakWave = 0;
  while (s.t < 13 && !s.crashed) {
    ride(run, input(s));
    if (slabSign(s.x, s.d) > 0) firstEntry ??= s.t;
    for (const e of s.events) {
      if (e.type === 'slab-warning') notices.push(e.t);
      if (e.type === 'slab') fractures.push(e.t);
    }
    const ids = new Set();
    for (const p of s.sluff) if (p.slab) {
      assert.ok(Number.isInteger(p.slabIndex) && !ids.has(p.slabIndex));
      ids.add(p.slabIndex);
      assert.ok(p.mass > 0 && p.vd >= 0);
      runout = Math.max(runout, p.d);
      airborne = Math.max(airborne, p.y - height(p.x, p.d));
    }
    peakPackets = Math.max(peakPackets, s.sluff.length);
    peakWave = Math.max(peakWave, ids.size);
  }
  assert.equal(notices.length, 1);
  if (firstEntry) assert.ok(firstEntry - notices[0] > 2, 'Give time to change course');
  assert.ok(peakPackets <= PACKET_LIMIT);
  return { run, s, firstEntry, fractures, peakWave, airborne, runout };
}

// A skier can steer around it, glide across, or release it and ski away.
const detour = cross(s => ({steer: s.d > 638 && s.d < 648 ? -1 : 0}));
assert.ok(!detour.firstEntry && !detour.s.slab.released && !detour.s.crashed);
const quiet = cross(() => ({}));
assert.ok(quiet.firstEntry && !quiet.s.slab.released && !quiet.s.crashed);
const escape = cross(s => ({brake: +(s.d >= 684 && !s.slab.released)}));
assert.equal(escape.fractures.length, 1);
assert.ok(escape.s.slab.released && !escape.s.crashed);
assert.ok(escape.peakWave >= 45 && escape.runout > 770 && escape.airborne > 2);
assert.ok(!escape.s.sluff.some(p => p.slab), 'The wave dissipates');

// The same approach with a sustained stop puts the skier below the wave.
const stopped = cross(s => ({brake: +(s.d >= 684)}));
assert.deepEqual(stopped.fractures, escape.fractures);
assert.ok(stopped.s.slab.age > 1 && stopped.s.sluff.some(p => p.slab));
assert.equal(stopped.s.reason, 'sluff');
const playback = replay(stopped.run);
while (replayStep(playback)) { /* replay the entire input tape */ }
assert.deepEqual(playback.playback.s, stopped.s, 'Wave positions and timing must survive replay');
console.log('Wind slab warning, detour, crossing, release, escape, sluff and replay passed.');
