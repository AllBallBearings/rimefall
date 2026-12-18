import assert from 'node:assert/strict';
import { createJudge, observe, scorecard } from '../src/judge.js';
import { STEP } from '../src/physics.js';
import { lines } from '../src/course.js';
import { autopilot } from '../src/autopilot.js';
import { begin, ride, stopInput, result } from '../src/competition.js';
import { saveTape, loadTape } from '../src/tape.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9,
  'Expected ' + expected + ', got ' + actual);

// Isolate the direct control charge from wobble and any resulting skid.
function contacts(masses, gap = .525) {
  const j = createJudge();
  const s = { t: 4, x: 310, d: 825, edge: 0, brake: 0, wobble: 0, skid: 0, speed: 18,
    grounded: true, dx: 0, dd: -.45, surface: 'powder', events: [] };
  observe(j, s, STEP);
  for (const mass of masses) {
    const before = scorecard(j);
    s.t += gap;
    s.events = [{ type: 'sluff', t: s.t, mass }];
    observe(j, s, STEP);
    const after = scorecard(j);
    assert.ok(after.control < before.control);
    close(after.total - before.total, after.control - before.control);
    assert.equal(j.credit.type, 'sluff');
    close(j.credit.delta, after.total - before.total);
  }
  assert.equal(j.sluffs, masses.length);
  return j.sluffLoss;
}

close(contacts([.13]), .42);
close(contacts([.325]), .7);
close(contacts([.65]), 1.4);
close(contacts([4]), 1.4);
close(contacts([.65, .65], 1.14), 1.4 * 1.45);
close(contacts([.65, .65], 1.16), 2.8);
close(contacts(Array(6).fill(.65)), 1.4 * (1 + 5 * .45));

// A smaller packet arriving just before the biggest one should never
// reduce the total loss. Order inside a continuous wave is immaterial.
const wave = contacts([.13, .65, .325]);
close(wave, 1.4 + .45 * (.42 + .7));
close(contacts([.65, .325, .13]), wave);
close(contacts([.13, .325, .65]), wave);
assert.ok(contacts([.13, .65]) > contacts([.65]));

// The slow line through Hush Basin puts the rider and several packets
// on the same trajectory. Raw hit counts survive both the result card
// and a full replay from the stored inputs.
for (const board of [false, true]) {
  const run = begin(undefined, true, board), { s, judge } = run;
  const options = { speed: 16, seed: 1 };
  let hits = 0;
  while (!judge.finished && !s.crashed && s.t < 140) {
    ride(run, autopilot(s, lines[0], options));
    for (const e of s.events) if (e.type === 'sluff') hits++;
  }
  assert.ok(judge.finished && hits >= 2);
  assert.equal(judge.sluffs, hits);
  assert.equal(result(run).sluffs, hits);
  assert.ok(judge.sluffLoss > 0 && judge.sluffLoss < hits * 1.4);
  const card = result(run);
  for (let i = 0; i < 174; i++) ride(run, stopInput(run));
  assert.deepEqual(result(run), card);
  const storage = { setItem(k, v) { this[k] = v; }, getItem(k) { return this[k]; } };
  assert.ok(saveTape(storage, run, 'day'));
  const saved = loadTape(storage);
  assert.deepEqual(saved.result, card);
  assert.deepEqual(saved.run.judge, judge);
}
console.log('Sluff mass, repeat contacts, independent waves, control deductions and saved scores passed.');
