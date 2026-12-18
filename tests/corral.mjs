import assert from 'node:assert/strict';
import { FINISH } from '../src/terrain.js';
import { barrierSide } from '../src/corral.js';
import { begin, ride, result, stopInput, replay, replayStep } from '../src/competition.js';
import { loadTape, saveTape } from '../src/tape.js';

// Follow the actual converging banners and their spectator rows. These
// coordinates come from the physical layout, independent of barrierSide.
const rail = q => 27.5 - (q + 24) * 11.73 / 23.32;
for (const side of [-1, 1]) {
  for (let q = -24; q <= -.68; q += .25) {
    assert.ok(barrierSide(side * rail(q), FINISH + q));
    assert.ok(barrierSide(side * (rail(q) + .76), FINISH + q));
  }
  for (const [x, q] of [[14.694, 0], [13, 12], [10.5, 22], [11, 35]])
    assert.ok(barrierSide(side * x, FINISH + q));
  assert.equal(barrierSide(27.01 * side, FINISH - 24.96), 0, 'Clear the rounded first pole');
}
for (const [x, q] of [[-10.632, 14], [-15.52, 19], [-15.31, 25.37], [22.4, 24], [5.476, 35]])
  assert.ok(barrierSide(x, FINISH + q));
for (let d = FINISH - 40; d < FINISH + 32; d++) {
  assert.equal(barrierSide(0, d), 0);
  assert.equal(barrierSide(40, d), 0);
}

function clear(s) {
  const x = Math.abs(s.x), q = s.d - FINISH;
  assert.ok(Math.hypot(x - 14.694, q) > 1.21, 'Keep clear of the arch support');
  if (q >= -24 && q <= -.68)
    assert.ok(Math.abs(x - rail(q)) > .25, 'Keep boots off the fence');
  for (let i = 0; i < 21; i++) {
    const back = 3 + i * .992;
    assert.ok(Math.hypot(x - rail(-back) - .65, q + back) > .72, 'Spectator clearance');
  }
}

function approach(start, board, input) {
  const r = begin(start, true, board), { s, judge } = r;
  let airborneTouch = false;
  while (!judge.finished && !s.crashed && s.t < 90) {
    const keys = input(s);
    ride(r, keys);
    if (s.d < FINISH - 32) continue;
    clear(s);
    const contact = barrierSide(s.x, s.d);
    if (contact && !s.grounded) airborneTouch = true;
    if (!s.grounded || keys.steer && !contact && s.d < FINISH)
      assert.ok(!judge.finished, 'No early finish in flight or while steering away');
  }
  assert.equal(judge.finishZone, 'side');
  assert.equal(judge.d, s.d, 'A short finish earns no extra distance');
  assert.ok(s.grounded && s.d < FINISH && !s.crashed);
  const atFinish = result(r);
  for (let i = 0; i < 174; i++) {
    const keys = stopInput(r);
    if (keys.steer) assert.equal(Math.sign(keys.steer), judge.finishSide);
    ride(r, keys);
    clear(s);
  }
  assert.ok(s.speed < .1);
  assert.deepEqual(result(r), atFinish, 'Automatic braking cannot add points');
  return { r, airborneTouch };
}

for (const board of [false, true]) for (const side of [-1, 1]) {
  const inside = approach([20 * side, 1040, 20, 0], board, () => ({}));
  assert.equal(inside.r.judge.finishSide, -side);
  const outside = approach([28 * side, 1064, 20, -.03 * side], board, () => ({}));
  assert.equal(outside.r.judge.finishSide, side);
  const turn = approach([18 * side, 1085, 15, 0], board, () => ({ steer: side * .2 }));
  assert.equal(turn.r.judge.finishSide, -side);
  const air = approach([24 * side, 1064, 20, 0], board, s => ({ jump: s.t < .4 }));
  assert.ok(air.airborneTouch, 'Jump into the net and settle before the score freezes');
  const play = replay(air.r);
  while (replayStep(play)) {}
  assert.deepEqual(play.playback.judge, air.r.judge);
  assert.deepEqual(play.playback.s, air.r.s);

  // A missed grab uphill of the first flag used to send the tumbling
  // rider through the banner and into the spectators.
  const fall = begin([20 * side, 1037, 27, .22 * side], false, board);
  while (!fall.s.crashed && fall.s.t < 4)
    ride(fall, { jump: fall.s.d < 1050, grab: 'mute' });
  assert.equal(fall.s.reason, 'grab');
  assert.ok(fall.judge.crashed && !fall.judge.finished);
  for (let i = 0; i < 212; i++) {
    ride(fall, stopInput(fall));
    clear(fall.s);
    assert.equal(fall.s.finishSide, 0);
  }
  assert.ok(fall.s.speed < .1 && result(fall).dnf);
}

// Regression for a fast oblique approach that grazed the first banner.
approach([-16.46, 1070.4, 33.42, -.899], false, () => ({ steer: -1 }));

// Taking over the controls while a player is still absorbing a bump
// must not release a charged pop on the first tick after the finish.
for (const board of [false, true]) for (const [x, zone] of [[0, 'corral'], [20, 'side'], [70, 'open']]) {
  const r = begin([x, 1060, 21, 0], true, board);
  while (!r.judge.finished && r.s.t < 8) ride(r, { jump: true });
  assert.equal(r.judge.finishZone, zone);
  for (let i = 0; i < 174; i++) {
    ride(r, stopInput(r));
    assert.ok(r.s.grounded && !r.s.crashed);
  }
  assert.ok(r.s.crouch < .1 && r.s.speed < .1);
  const play = replay(r);
  while (replayStep(play)) {}
  assert.deepEqual(play.playback.s, r.s);
}

// Full-course tape including the assisted stop. No guide or direction
// preference is needed when loading a saved run.
const { r } = approach(undefined, false, s => ({ steer: +(s.d >= 1020 && s.d < 1027) }));
assert.ok(r.tape.slice(-174).some(q => q.brake && q.steer < 0));
const storage = { setItem(k, v) { this[k] = v; }, getItem(k) { return this[k]; } };
assert.ok(saveTape(storage, r, 'dawn'));
const restored = loadTape(storage);
assert.deepEqual(restored.run.judge, r.judge);
assert.deepEqual(restored.run.tape, r.tape);
console.log('Corral approaches, airborne contact, side finishes and saved stops passed.');
