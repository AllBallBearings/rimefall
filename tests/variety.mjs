import assert from 'node:assert/strict';
import { createJudge, observe, scorecard } from '../src/judge.js';
import { STEP, GRABS } from '../src/physics.js';
import { begin, ride, result } from '../src/competition.js';

// Identical landings in unmarked snow isolate the judges' reaction to
// each variation from any change in the player's line or landing quality.
function airs(sequence) {
  const j = createJudge();
  const s = { x: 310, d: 130, t: 0, speed: 20, grounded: true, edge: 0, brake: 0,
    skid: 0, wobble: 0, dx: 0, dd: -.55, surface: 'powder' };
  const earned = [];
  for (const move of sequence) {
    s.d += 28;
    s.t += 2;
    s.events = [{ type: 'land', t: s.t, x: s.x, d: s.d, fromX: s.x, fromD: s.d - 28,
      grade: 'stomped', airTime: 1.8, maxHeight: 3.2, spin: 0, flip: 0,
      grabs: [], grabTime: 0, ...move }];
    const before = j.style;
    observe(j, s, STEP);
    earned.push(j.style - before);
  }
  assert.deepEqual(j.features, []);
  return { earned, score: scorecard(j) };
}

// The third identical trick used to earn as much as the second. Every
// repeat should still be positive but worth less than the previous one.
const repeat = move => Array(6).fill(move);
const spin = { spin: 360, grabs: ['mute'], grabTime: .5 };
const same = airs(repeat(spin));
for (let i = 1; i < same.earned.length; i++)
  assert.ok(same.earned[i] > 0 && same.earned[i] < same.earned[i - 1]);
const varied = airs(GRABS.slice(0, 6).map(g => ({ ...spin, grabs: [g] })));
assert.ok(varied.score.air > same.score.air);
assert.equal(varied.score.line, same.score.line);

// A second grab has value. Cycling every key in the same air adds
// less than that transfer and loses to a varied sequence of single grabs.
const grab = n => ({ grabs: GRABS.slice(0, n), grabTime: .2 });
const [one, two, all] = [1, 2, 7].map(n => airs([grab(n)]).earned[0]);
assert.ok(two > one && all > two && all - two < two - one);
assert.ok(airs(repeat(grab(7))).score.air <
  airs(GRABS.slice(0, 6).map(g => ({ grabs: [g], grabTime: .2 }))).score.air);
const later = { grabs: [GRABS[1]], grabTime: .2 };
assert.ok(airs([grab(2), later]).score.air >= airs([grab(1), later]).score.air,
  'Adding a transfer should not cost the full value of a later hold');

// With a hard freshness cutoff, clearing 1.46 m instead of 1.45 m on
// six otherwise identical landings dropped the score by several points.
let last = 0;
for (let cm = 86; cm <= 225; cm++) {
  const { score } = airs(repeat({ ...spin, airTime: 1.12, maxHeight: cm / 100 }));
  assert.ok(score.air >= last && score.air - last < .4, 'Smooth reward at ' + cm + ' cm');
  last = score.air;
}
const warmup = airs([{ ...spin, maxHeight: .71 }, spin]);
assert.equal(warmup.earned[0], 0);
assert.equal(warmup.earned[1], same.earned[0], 'No novelty lost on an unscored bump');

// Traversing and downhill flights of the same length earn equal credit.
const side = airs([{ ...spin, fromX: 310 - Math.sqrt(28 ** 2 - 5 ** 2), fromD: 153 }]);
assert.deepEqual(side.score, airs([spin]).score);

// Reproduce the end-of-run exploit using real controls. Slow the rider
// to walking speed and pop repeatedly on the level approach to the arch.
function apron(board, hop) {
  const r = begin([0, 1050, 2.25, 0], false, board);
  const { s, judge } = r;
  while (!s.crashed && !judge.finished && s.t < 32) {
    const t = s.airTime;
    const keys = s.grounded ? { brake: +(s.speed > 2.25), jump: s._jump < .495 } : {
      grab: t > .03 && t < .82 ? GRABS[Math.floor((t - .03) / .19)] : '',
      spin: +(t < .77)
    };
    ride(r, hop ? keys : {});
  }
  assert.ok(judge.finished && !s.crashed);
  if (hop) assert.ok(judge.stomps >= 10 && judge.tricks >= 10 && judge.high > 1);
  return result(r).score;
}
for (const board of [false, true]) {
  const coast = apron(board, false), pops = apron(board, true);
  assert.ok(pops.total - coast.total <= .3, 'No medal farming by nearly static pops');
}
console.log('Repeat tricks, grab transfers, traversing airs and slow apron hops passed.');
