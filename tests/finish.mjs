import assert from 'node:assert/strict';
import { FINISH, height } from '../src/terrain.js';
import { lines, lineX, lineThrough } from '../src/course.js';
import { createState, step, STEP } from '../src/physics.js';
import { BASE_ELEVATION, finishZone, createJudge, observe } from '../src/judge.js';
import { begin, ride, replay, replayStep, result } from '../src/competition.js';
import { guideFinish, guideHint } from '../src/runout.js';
import { saveTape, loadTape } from '../src/tape.js';

assert.equal(BASE_ELEVATION, height(0, FINISH));
assert.equal(finishZone(0, FINISH), 'corral');
assert.equal(finishZone(-185, 980), 'open');
assert.equal(finishZone(185, 980), 'open');
assert.equal(finishZone(185, 880), 'corral');

// Approach each final feature slightly off line. The narrower steering
// threshold applies through the last technical chute.
for (const line of lines) for (const side of [-1, 1]) {
  const final = line.features.at(-1), d = final.d - 5, x = lineX(line, d);
  const target = Math.atan2(lineX(line, d + 24) - x, 24);
  const hint = delta => guideHint({ x, d, heading: target - side * delta }, line);
  assert.equal(hint(.25).next, final);
  assert.equal(hint(.25).arrow, line.id === 1 ? side : 0);
  assert.equal(hint(.32).arrow, side);
}
const nearby = guideHint({ x: 3, d: 70, heading: 1.1 });
assert.equal(nearby.next, lines[0].features[0]);
assert.equal(nearby.arrow, 0);
const open = guideHint({ x: 205, d: 987, heading: 0 }, lines[2]);
assert.ok(open.open && open.end && !open.next && !open.arrow);
const apron = { x: 23, d: 1040, heading: 0 };
assert.equal(guideHint(apron, lines[1]).arrow, -1);
assert.equal(guideHint({ ...apron, heading: Math.atan2(-23, 60) }, lines[1]).arrow, 0);
const pin = { x: 35, d: 1040, width: 34 };
const drawn = lineThrough(3, '', '', '', [pin]);
const approach = createState(19, 1025, 15);
const coast = {};
assert.equal(guideHint(approach, drawn).next, pin);
assert.equal(guideFinish(approach, coast, drawn), coast);
assert.ok(guideFinish(createState(19, 1041, 15), coast, drawn).steer < 0);
for (const side of [-1, 1]) {
  const remote = { x: 230 * side, d: 970, width: 34 };
  assert.ok(height(remote.x, remote.d) > BASE_ELEVATION);
  const route = lineThrough(3, '', '', '', [remote]);
  const hint = guideHint(createState(210 * side, 950, 18), route);
  assert.equal(hint.next, remote);
  assert.equal(hint.arrow, side, 'A drawn mark still guides riders in an outer gully');
}

// No early score from an air, a failed landing, or a turn just outside
// the arch but still on the central shelf.
for (const [x, d] of [[0, FINISH + 2], [250, 1020]]) {
  const s = createState(x, d, 19);
  const j = createJudge();
  s.grounded = false;
  observe(j, s, STEP);
  assert.ok(!j.finished);
  s.grounded = true;
  s.crashed = true;
  s.events = [{ type: 'crash' }];
  observe(j, s, STEP);
  assert.ok(j.crashed && !j.finished);
}
for (const x of [-35, 0, 35]) {
  const j = createJudge();
  observe(j, createState(x, FINISH - .05, 16), STEP);
  assert.ok(!j.finished);
  observe(j, createState(x, FINISH, 16), STEP);
  assert.equal(j.finishZone, 'corral');
}

// True crossings in both outer gullies. The right-hand approach flies
// through base elevation before touching down.
for (const board of [false, true]) for (const x of [-250, 250]) {
  const r = begin([x, 940, 20, 0], true, board);
  const { s, judge } = r;
  let waited = 0;
  while (s.t < 12 && !s.crashed && !judge.finished) {
    ride(r, {});
    if (!s.grounded && s.y <= BASE_ELEVATION) {
      assert.ok(!judge.finished);
      waited++;
    }
  }
  if (x > 0) assert.ok(waited > 0);
  assert.equal(judge.finishZone, 'open');
  assert.equal(judge.d, FINISH);
  assert.ok(s.grounded && s.y <= BASE_ELEVATION && s.d < FINISH);
  assert.ok(Math.abs(s.x - x) < 20, 'Scoring cannot relocate the rider');
  const q = result(r);
  assert.ok(!q.dnf && q.section);
  for (let i = 0; i < 174; i++) ride(r, { brake: 1 });
  assert.deepEqual(result(r), q, 'The outrun cannot add score or time');
  const playback = replay(r);
  while (replayStep(playback)) {}
  assert.deepEqual(result(playback.playback), q);
  assert.equal(playback.playback.judge.finishZone, 'open');
}

// Full descents with ordinary keys. The remote gully is shorter in plan
// view, yet a fluid run there still earns all fifteen fluidity points.
for (const heldTicks of [0, 301]) {
  const r = begin();
  while (!r.judge.finished && !r.s.crashed && r.s.t < 90)
    ride(r, r.tape.length < heldTicks ? { steer: 1 } : {});
  assert.equal(r.judge.finishZone, heldTicks ? 'open' : 'corral');
  assert.equal(r.judge.d, FINISH);
  assert.equal(result(r).score.fluidity, 15);
}

// The guide yields the instant a player steers, brakes or loads a jump.
// Crossing toward an open gully and a clean aim at the arch stay free.
const neutral = Object.freeze({ steer: 0, lean: 1, brake: 0, jump: false });
for (const side of [-1, 1]) for (const board of [false, true]) {
  const s = Object.freeze(createState(20 * side, 1040, 20, 0, board));
  const correction = guideFinish(s, neutral);
  assert.equal(Math.sign(correction.steer), -side);
  assert.ok(Math.abs(correction.steer) <= .12);
  assert.deepEqual({ ...correction, steer: 0 }, neutral);
  for (const input of [{ steer: .01 }, { steer: -1 }, { brake: .1 }, { jump: true }])
    assert.equal(guideFinish(s, input), input);
  for (const change of [
    { x: 60 * side }, { x: 45 * side, heading: .5 * side },
    { d: 960 }, { d: FINISH }, { heading: Math.atan2(-s.x, FINISH - s.d) },
    { grounded: false }, { crashed: true }, { speed: 0 }, { edge: .14 * side },
    { brake: .5 }, { crouch: .8 }, { sluffDanger: .8 }
  ]) assert.equal(guideFinish({ ...s, ...change }, neutral), neutral);

  // From here a straight coast meets the support post. The guided coast
  // must miss it, without gaining credit for carving or linked turns.
  const r = begin([s.x, s.d, s.speed, s.heading], false, board);
  while (!r.judge.finished && !r.s.crashed && r.s.t < 12)
    ride(r, guideFinish(r.s, {}));
  assert.equal(r.judge.finishZone, 'corral');
  assert.ok(Math.abs(r.s.x) < 12);
  assert.equal(r.judge.edged, 0);
  assert.equal(r.judge.turns, 0);

  const q = createState(22 * side, 1020, 20, .4 * side, board);
  for (let i = 0; i < 84; i++) step(q, guideFinish(q, {}));
  assert.ok(q.edge * side < -.1);
  for (let i = 0; i < 2; i++) step(q, guideFinish(q, { steer: side }));
  assert.ok(q.edge * side > 0, 'Reverse the assisted edge within two ticks');
}

// An ordinary recorded turn, followed by coasting into the arch. Loading
// the tape has no access to the original guide setting.
for (const board of [false, true]) {
  const r = begin(undefined, true, board);
  while (!r.judge.finished && !r.s.crashed && r.s.t < 90) {
    const steer = +(r.s.d >= 1020 && r.s.d < 1027);
    ride(r, guideFinish(r.s, { steer }));
  }
  assert.ok(r.tape.some(input => input.steer < 0));
  assert.ok(Math.abs(r.s.x) < 12);
  const storage = {
    setItem(key, text) { this[key] = text; },
    getItem(key) { return this[key]; }
  };
  assert.ok(saveTape(storage, r, 'day'));
  const restored = loadTape(storage);
  assert.deepEqual(restored.run.tape, r.tape);
  assert.deepEqual(restored.result, result(r));
}
