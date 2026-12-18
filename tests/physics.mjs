import assert from 'node:assert/strict';
import { createState, step, STEP, classifyLanding, GRABS } from '../src/physics.js';
import { autopilot, predictLanding } from '../src/autopilot.js';
import { lines, lineHeading, lineX } from '../src/course.js';
import { FINISH, HALF_WIDTH } from '../src/terrain.js';
import { treeLayout } from '../src/groves.js';
import { brushContact } from '../src/branches.js';

function hold(s, input, seconds) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) step(s, input);
  return s;
}

// Gravity, grip, approaching a stop and recovering without a reset.
assert.ok(hold(createState(), {}, 1).d > 1);
const traverse = hold(createState(-30, 250, 0, 1.4), {}, 1);
assert.ok(traverse.speed > 4 && traverse.heading < .8);
const carve = hold(createState(-30, 250, 20), { steer: 1 }, .8);
const point = hold(createState(-30, 250, 20), {}, .8);
assert.ok(carve.heading > .7 && carve.speed < point.speed);
const powder = hold(createState(-136, 340, 23), {}, .85);
const crust = hold(createState(46, 464, 23), {}, .85);
assert.ok(crust.speed > powder.speed + 1 && crust.chatter > powder.chatter);
const turnIce = hold(createState(-80, 152, 20), { steer: 1 }, .4);
const turnPowder = hold(createState(-136, 340, 20), { steer: 1 }, .4);
assert.ok(turnIce.heading < .55 * turnPowder.heading);

function stop(steer) {
  const s = createState(-30, 250, 20);
  let warning, hit;
  for (let i = 0; i < 2.5 / STEP; i++) {
    step(s, { steer, brake: 1 });
    if (s.sluffDanger > .25) warning ??= s.t;
    if (s.events.some(e => e.type === 'sluff')) hit ??= s.t;
  }
  assert.ok(s.sluff.length && s.sluff.some(p => p.d > s.d + 2));
  assert.ok(s.speed < .2 && !s.crashed);
  return { warning, hit };
}
const blocked = stop(0);
assert.ok(blocked.hit > blocked.warning + .25, 'There must be time to steer out of approaching snow');
assert.equal(stop(.6).hit, undefined);

// A close pass through one of the actual lower trees dumps snow once.
// A glancing touch costs less speed and wobble. Clearing its top is safe.
const trees = treeLayout();
const pine = trees.find(t => t.h > 2.2 && t.d < 1000 && !t.snag &&
  trees.every(q => q === t || Math.hypot(q.x - t.x, q.d - t.d) > 3));
assert.ok(pine);
function approachTree(offset) {
  const s = createState(pine.x + offset, pine.d - 1.5, 15);
  const contacts = [];
  for (let i = 0; i < 24; i++) {
    step(s, {});
    for (const e of s.events) if (e.type === 'brush') {
      assert.equal(e.treeX, pine.x);
      assert.equal(e.treeD, pine.d);
      assert.ok(s.spray === 1 && s.speed < e.speed && s.wobble > 0);
      contacts.push({ ...e, loss: e.speed - s.speed });
    }
  }
  assert.ok(!s.crashed && contacts.length <= 1);
  return contacts[0];
}
const direct = approachTree(0);
const glancing = approachTree(.47);
assert.ok(direct.hit > .9 && direct.hit > glancing.hit && direct.loss > glancing.loss);
assert.equal(glancing.side, -1);
assert.equal(approachTree(1.1), undefined);
const over = createState(pine.x, pine.d, 15);
over.y = pine.y + pine.h;
assert.equal(brushContact(over), undefined);

// Even extreme lateral launches near the outer banks must remain in the
// simulated world throughout flight, landing and any subsequent tumble.
for (const side of [-1, 1]) {
  const s = createState(side * (HALF_WIDTH - 15), 450, 27, side * 1.22);
  for (let i = 0; i < 480; i++) {
    const x = s.x;
    step(s, {jump: i < 28, steer: side});
    assert.ok(Math.abs(s.x) <= HALF_WIDTH && Math.abs(s.x - x) < .5);
  }
}

// Isolate the judging inputs before testing actual ballistic contact.
assert.equal(classifyLanding({ impact: 6 }), 'stomped');
assert.equal(classifyLanding({ impact: 11, depth: .05 }), 'heavy');
assert.equal(classifyLanding({ impact: 11, depth: .8 }), 'stomped');
assert.equal(classifyLanding({ impact: 6, lean: -.8 }), 'back-seat');
assert.equal(classifyLanding({ impact: 6, spinError: .82 }), 'back-seat');
assert.equal(classifyLanding({ impact: 6, flipError: 1.3 }), 'crash');
assert.equal(classifyLanding({ impact: 6, pitchError: -1.3 }), 'crash');
assert.equal(classifyLanding({ impact: 6, grabMix: .92 }), 'crash');
assert.equal(classifyLanding({ impact: 16, depth: .5, speed: 20 }), 'heavy');
assert.equal(classifyLanding({ impact: 16, depth: .5, speed: 35 }), 'crash');

function approachFeature(f, speed) {
  const line = lines[f.route], d = f.d - 15;
  return createState(lineX(line, d), d, speed, lineHeading(line, d));
}
function flight(f, input, approach = 'pop') {
  const s = approachFeature(f, 20);
  let forecast;
  while (s.t < 10 && !s.crashed && !s.lastLanding) {
    const jump = approach === 'absorb' || (approach === 'pop' && s.d < f.d - 1.8);
    step(s, { jump, ...input(s.airTime) });
    if (!s.grounded && !forecast) forecast = predictLanding(s);
  }
  assert.ok(s.lastLanding, f.name + ' should have a landing');
  assert.ok(Math.abs(forecast.d - s.lastLanding.d) < .4);
  return s;
}
const pillow = lines[0].features.find(f => f.kind === 'pillow');
const cliff = lines[2].features.reduce((a,b) => a.drop > b.drop ? a : b);
const empty = () => ({});
const absorbed = flight(pillow, empty, 'absorb').lastLanding;
const neutral = flight(pillow, empty, 'neutral').lastLanding;
const popped = flight(pillow, empty).lastLanding;
assert.ok(absorbed.airTime + .1 < neutral.airTime && neutral.airTime + .3 < popped.airTime);
const reverse = flight(pillow, t => ({ spin: t < .39 ? -1 : 0 }));
assert.equal(reverse.lastLanding.spin, -180);
assert.ok(reverse.switch && !reverse.crashed && !reverse.spin);
assert.equal(flight(pillow, t => ({ flip: t < 1 ? -1 : 0 })).lastLanding.flip, -360);
const triple = flight(cliff, () => ({ spin: 1 }));
assert.ok(!triple.crashed && triple.lastLanding.spin === 1080);

// The centred terrain gradient can see a cliff wall before the ski tips
// clear it. These adjacent key-up times used to include a one-tick landing
// on the takeoff itself, losing the pop and starting a second flight.
for (let up = 99; up <= 107; up++) {
  const s = approachFeature(cliff, 20);
  for (let i = 0; i < 5 / STEP && !s.crashed && !s.lastLanding; i++)
    step(s, { jump: i >= up - 66 && i < up });
  assert.ok(!s.crashed && s.lastLanding?.airTime > 2 && s.lastLanding.maxHeight > 12,
    cliff.name + ' should clear on the first jump at release tick ' + up);
}

for (const grab of GRABS) {
  const combo = flight(pillow, t => ({
    spin: t < .77 ? 1 : 0, flip: t < 1 ? 1 : 0, grab: t < .64 ? grab : ''
  }));
  assert.ok(!combo.crashed);
  const e = combo.lastLanding;
  assert.equal(e.flip, 360);
  assert.equal(e.spin, 360);
  assert.equal(e.grab, grab);
  assert.deepEqual(e.grabs, [grab]);
}
const caught = flight(pillow, () => ({ grab: 'mute' }));
assert.equal(caught.reason, 'grab');
const swap = flight(pillow, t => ({ grab: t < popped.airTime - .06 ? 'mute' : 'tail' }));
assert.equal(swap.reason, 'grab', 'A last-moment grab change cannot free the skis');
const twoGrabs = flight(pillow, t => ({ grab: t < .29 ? 'mute' : t < .61 ? 'tail' : '' }));
assert.deepEqual(twoGrabs.lastLanding.grabs, ['mute', 'tail']);
assert.ok(!twoGrabs.crashed && twoGrabs.lastLanding.grade === 'stomped');
const atImpact = caught.d;
const incoming = { ...caught.crashStart };
assert.equal(incoming.d, atImpact);
assert.equal(incoming.vy + 2, caught.vy);
hold(caught, {}, 1.5);
assert.ok(caught.crashTime > 1 && caught.d > atImpact && Number.isFinite(caught.y));
assert.deepEqual(caught.crashStart, incoming);
const late = flight(pillow, t => ({ flip: t > .98 ? 1 : 0 }));
assert.equal(late.reason, 'off-axis');
const wobbly = flight(pillow, () => ({ lean: -.85 }));
assert.equal(wobbly.lastLanding.grade, 'back-seat');
assert.ok(wobbly.wobble > .6);
hold(wobbly, { lean: .5 }, 1.25);
assert.ok(!wobbly.crashed && wobbly.wobble < .1);

// Full face and disturbed inputs, with no position corrections or checkpoints.
for (const line of lines) {
  const times = [];
  for (const opts of [{}, { speed: 15, seed: 7, noise: .2 }, { speed: 24, seed: 4, noise: .3 }]) {
    const s = createState();
    let visited = 0;
    while (!s.crashed && s.d < FINISH && s.t < 135) {
      const d = s.d;
      step(s, autopilot(s, line, opts));
      assert.ok(s.d >= d && Number.isFinite(s.speed) && s.speed >= 0);
      assert.ok(!s.events.some(e => e.type === 'brush'), 'The suggested line should clear the trees');
      const f = line.features[visited];
      if (f && s.d >= f.d) {
        assert.ok(Math.abs(s.x - f.x) < f.width / 2, f.name + ' outside feature width');
        visited++;
      }
    }
    assert.ok(!s.crashed && s.d >= FINISH, line.name + ' at ' + s.d + ' ' + s.reason);
    assert.equal(visited, line.features.length);
    times.push(s.t.toFixed(1));
  }
  console.log(line.name + ' full descents at default, 15 and 24 m/s targets in ' + times.join(', ') + ' s');
}

// Starting from the gate alone would let speed converge. Start the same
// controller just above each feature at seven speeds, measuring actual
// speed over the crest, and require the landing or technical exit as well.
for (const line of lines) {
  const windows = [];
  for (const f of line.features) {
    const crossings = [];
    for (let speed = 13; speed <= 25; speed += 2) {
      const s = approachFeature(f, speed);
      let crossing, clear = false;
      while (s.t < 15 && !s.crashed && s.d < f.d + 60) {
        step(s, autopilot(s, line, { speed }));
        if (Math.abs(s.d - f.d) < 12)
          assert.ok(Math.abs(s.x - lineX(line, s.d)) < f.width / 2, f.name + ' left the approach');
        if (s.d >= f.d && !crossing) crossing = s.speed;
        for (const e of s.events) {
          if (e.type === 'land' && e.grade !== 'crash' && e.fromD < f.d + 3
              && e.d > f.d + 4 && e.maxHeight > .38 * f.drop) clear = true;
        }
      }
      assert.ok(!s.crashed && s.d >= f.d + 60, f.name + ' failed at ' + speed + ' m/s');
      if (f.drop) assert.ok(clear, f.name + ' did not clear the drop at ' + speed + ' m/s');
      crossings.push(crossing);
    }
    const a = Math.min(...crossings), b = Math.max(...crossings);
    assert.ok(b - a > 6, f.name + ' actual speed range too narrow');
    windows.push(f.name + ' ' + a.toFixed(1) + '–' + b.toFixed(1));
  }
  console.log('Cleared at measured crest speeds (m/s) ' + windows.join(', '));
}
