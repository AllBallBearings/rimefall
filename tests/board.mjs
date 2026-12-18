import assert from 'node:assert/strict';
import { STEP, createState, step, classifyLanding, GRABS } from '../src/physics.js';
import { autopilot, predictLanding } from '../src/autopilot.js';
import { lines, lineX, lineHeading } from '../src/course.js';
import { createJudge, observe } from '../src/judge.js';

const board = (x, d, v, heading) => createState(x, d, v, heading, true);
function hold(s, input, time) {
  for (let i = 0; i < Math.round(time / STEP); i++) step(s, input);
  return s;
}

assert.equal(createState().board, false);
assert.equal(board().board, true);
assert.ok(hold(board(), {}, 1).d > 1);

// Same place, same right turn, opposite feet leading. In regular stance
// this uses the toe edge, in switch the heel. Steering never reverses.
function arc(switched) {
  const s = board(-30, 250, 20);
  s.switch = switched;
  return hold(s, { steer: 1 }, .6);
}
const toe = arc(false), heel = arc(true);
assert.ok(toe.heading > heel.heading && heel.heading > .5);
assert.ok(toe.skid < heel.skid && toe.flex > .4);
const skis = hold(createState(-30, 250, 20), { steer: 1 }, .6);
hold(toe, { steer: -1 }, .05);
hold(skis, { steer: -1 }, .05);
assert.ok(toe.edge > .08 && toe.edge > skis.edge);
hold(toe, { steer: -1 }, .12);
assert.ok(toe.edge < -.4);

const powder = hold(board(-136, 340, 20), {}, .75);
assert.ok(powder.speed > hold(createState(-136, 340, 20), {}, .75).speed);
assert.ok(powder.speed < hold(board(46, 464, 20), {}, .75).speed);
assert.ok(hold(board(-80, 152, 20), { steer: 1 }, .4).heading <
  .55 * hold(board(-136, 340, 20), { steer: 1 }, .4).heading);
const brake = hold(board(-30, 250, 20), { brake: 1 }, .7);
assert.ok(brake.speed < 13 && brake.skid > 1.3 && brake.sluff.length > 0);
hold(brake, { brake: 1 }, 1.1);
assert.ok(brake.speed < 1 && !brake.crashed);
hold(brake, {}, .8);
assert.ok(brake.speed > 3 && brake.skid < .05 && !brake.crashed);

const crossed = { board: true, impact: 6, spinError: .96 };
assert.equal(classifyLanding({ ...crossed, depth: .025 }), 'crash');
assert.equal(classifyLanding({ ...crossed, depth: .8 }), 'back-seat');

function approach(f, speed) {
  const d = f.d - 15;
  return board(lineX(f.route, d), d, speed, lineHeading(f.route, d));
}

// Loading the tail changes the actual impulse, then the flex releases
// in flight. Catching a grab at touchdown must still end the run.
function ollie(f, lean, move = () => ({})) {
  const s = approach(f, 20);
  let launch, prediction, released = false;
  while (!s.crashed && !s.lastLanding && s.t < 6) {
    const jump = s.d < f.d - 1.8;
    step(s, jump ? { jump, lean } : move(s.airTime));
    if (!s.grounded && !prediction) {
      launch = s.events.find(e => e.type === 'takeoff');
      prediction = predictLanding(s);
    }
    if (s.airTime > .5 && s.flex < .01) released = true;
  }
  assert.ok(launch && prediction && released && s.lastLanding);
  assert.ok(Math.abs(prediction.d - s.lastLanding.d) < .4);
  return s;
}
const pillow = lines[0].features.find(f => f.kind === 'pillow');
const cliff = lines[2].features.reduce((a, b) => a.drop > b.drop ? a : b);
const loaded = ollie(pillow, -1), flat = ollie(pillow, 0), nose = ollie(pillow, 1);
assert.ok(loaded._airFrom.pop > flat._airFrom.pop && flat._airFrom.pop > nose._airFrom.pop);
assert.ok(loaded.lastLanding.maxHeight > nose.lastLanding.maxHeight && loaded.flex > .8);
assert.equal(ollie(pillow, 0, () => ({ grab: 'spread' })).reason, 'grab');

// All seven grab inputs in both spin directions across the usual rotation
// range, including a switch landing, a front flip and a double backflip.
for (let i = 0; i < GRABS.length; i++) {
  const spin = i % 2 ? -1 : 1;
  const flip = i % 3 === 1 ? -1 : 1;
  const count = i === 6 ? 2 : 1;
  const s = ollie(cliff, 0, t => ({
    spin: t < i * Math.PI / 8.1 ? spin : 0,
    flip: t < count ? flip : 0,
    grab: t < .75 ? GRABS[i] : ''
  }));
  const e = s.lastLanding;
  assert.ok(!s.crashed && e.airTime > 2.33);
  assert.equal(e.spin, i * 180 * spin);
  assert.equal(e.flip, count * 360 * flip);
  assert.deepEqual(e.grabs, [GRABS[i]]);
  assert.equal(s.switch, i % 2 === 1);
}

// Require official feature credit on full descents, then exercise each
// landing or technical exit separately before speed has time to converge.
for (const line of lines) {
  for (const opts of [{}, { speed: 15, noise: .2, seed: 7 }, { speed: 24, noise: .3, seed: 4 }]) {
    const s = board(), j = createJudge();
    while (!s.crashed && !j.finished && s.t < 140) {
      step(s, autopilot(s, line, opts));
      observe(j, s, STEP);
      assert.ok(s.flex >= 0 && s.flex <= 1 && Number.isFinite(s.speed));
    }
    assert.ok(j.finished && !s.crashed, line.name + ' board descent at ' + s.d);
    for (const f of line.features) assert.ok(j.seen[f.id], f.name + ' board credit');
  }

  for (const f of line.features) {
    const speeds = [];
    for (let speed = 13; speed <= 25; speed += 2) {
      const s = approach(f, speed);
      let clear = !f.drop;
      while (!s.crashed && s.t < 15 && s.d < f.d + 60) {
        const before = s.d;
        step(s, autopilot(s, line, { speed }));
        if (before < f.d && s.d >= f.d) {
          assert.ok(Math.abs(s.x - f.x) < f.width / 2, f.name + ' course width');
          speeds.push(s.speed);
        }
        for (const e of s.events) if (e.type === 'land' && e.grade !== 'crash'
            && e.fromD < f.d + 3 && e.d > f.d + 4 && e.maxHeight > .38 * f.drop) clear = true;
      }
      assert.ok(!s.crashed && clear && s.d >= f.d + 60, f.name + ' board exit at ' + speed);
    }
    assert.ok(speeds.length === 7 && Math.max(...speeds) - Math.min(...speeds) > 6,
      f.name + ' board speed window');
  }
}
console.log('Board edge transfers, flex, ollies, grabs, spins, nine descents and all feature windows passed.');
