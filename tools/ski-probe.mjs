// Run with `node tools/ski-probe.mjs` or add --stress for repeated noisy runs.
// All measurements go through normal inputs. The sampled digital controller
// tests coarse timing and binary steering. It does not simulate human vision.
import { STEP, createState, step } from '../src/physics.js';
import { autopilot } from '../src/autopilot.js';
import { lines, features, lineHeading, lineX } from '../src/course.js';
import { finishAt } from '../src/judge.js';

const round = n => +n.toFixed(2);
const deg = r => round(r * 180 / Math.PI);
const ticks = seconds => Math.round(seconds / STEP);

function hold(s, input, seconds) {
  for (let i = 0; i < ticks(seconds); i++) step(s, input);
  return s;
}

function turn(speed, steer) {
  const s = createState(-30, 250, speed);
  hold(s, { steer }, .2);
  const start = s.heading;
  let arc = 0;
  for (let i = 0; i < ticks(.65); i++) {
    const { x, d } = s;
    step(s, { steer });
    arc += Math.hypot(s.x - x, s.d - d);
  }
  const angle = s.heading - start;
  return { speed, steer, radius: round(arc / angle), degrees: deg(angle), exit: round(s.speed) };
}

function patch([x, d]) {
  const s = createState(x, d, 23);
  const { pitch, surface } = s;
  let stayed = true;
  for (let i = 0; i < ticks(.85); i++) {
    step(s);
    if (surface !== s.surface) stayed = false;
  }
  const corner = hold(createState(x, d, 20), { steer: 1 }, .4);
  return {
    surface, x, d, pitch: deg(pitch), stayed, exit: round(s.speed),
    vibration: round(s.chatter), turnDegrees: deg(corner.heading)
  };
}

function air(f, mode) {
  const d = f.d - 15, line = lines[f.route];
  const s = createState(lineX(line, d), d, 20, lineHeading(line, d));
  let biggest = null;
  for (let i = 0; i < ticks(10) && s.d < f.d + 65 && !s.crashed; i++) {
    const jump = mode === 'absorb' || (mode === 'pop' && s.d < f.d - 1.8);
    step(s, { jump });
    if (s.lastLanding && (!biggest || biggest.airTime < s.lastLanding.airTime))
      biggest = s.lastLanding;
  }
  return {
    name: f.name, mode, time: round(biggest?.airTime ?? 0),
    height: round(biggest?.maxHeight ?? 0), speed: round(biggest?.speed ?? 0),
    impact: round(biggest?.impact ?? 0), result: s.reason || biggest?.grade || 'ground'
  };
}

function stop(speed, steer) {
  const s = createState(-30, 250, speed);
  let warning, hit, stopTime, stopDistance, packets = 0;
  for (let i = 0; i < ticks(5) && !s.crashed; i++) {
    step(s, { brake: 1, steer });
    packets = Math.max(packets, s.sluff.length);
    if (!warning && s.sluffDanger > .25) warning = round(s.t);
    if (!hit && s.events.some(e => e.type === 'sluff')) hit = round(s.t);
    if (!stopTime && s.speed < .1) {
      stopTime = round(s.t);
      stopDistance = round(Math.hypot(s.x + 30, s.d - 250));
    }
  }
  return { speed, steer, stopTime, stopDistance, packets, warning, hit, result: s.reason || 'ok' };
}

function descent(line, opts, digital, records) {
  const s = createState();
  let keys = {}, worst = 0, misses = 0;
  for (let tick = 0; tick < ticks(140) && !finishAt(s) && !s.crashed; tick++) {
    if (!digital || tick % digital === 0) {
      const u = autopilot(s, line, opts);
      keys = digital ? {
        steer: Math.abs(u.steer) > .26 ? Math.sign(u.steer) : 0,
        jump: !!u.jump, brake: u.brake > .27 ? 1 : 0, lean: u.lean > .5 ? 1 : 0
      } : u;
    }
    const d = s.d;
    step(s, keys);
    for (const f of line.features) {
      if (d < f.d && s.d >= f.d) {
        const miss = Math.abs(s.x - f.x);
        worst = Math.max(worst, miss);
        if (miss > f.width / 2) misses++;
        records?.push({ name: f.name, t: round(s.t), speed: round(s.speed), miss: round(miss) });
      }
    }
    for (const e of s.events) if (e.type === 'land') records?.push({
      name: e.trick || 'Straight air', t: round(e.t), speed: round(e.speed),
      air: round(e.airTime), impact: round(e.impact), grade: e.grade
    });
  }
  const nearest = line.features.reduce((a,b) =>
    Math.abs(s.d - b.d) < Math.abs(s.d - a.d) ? b : a);
  return {
    misses, worst, time: s.t,
    failure: s.crashed ? nearest.name + ' (' + s.reason + ')' : !finishAt(s) ? 'timeout' : ''
  };
}

function sweep(line, digital, noise, seeds, speeds) {
  let worst = 0, count = 0, clean = 0, missed = 0;
  const failures = {};
  for (let seed = 1; seed <= seeds; seed++) {
    for (const speed of speeds) {
      const result = descent(line, {seed, noise, speed}, digital);
      worst = Math.max(worst, result.worst);
      count++;
      if (result.failure) failures[result.failure] = 1 + (failures[result.failure] ?? 0);
      else if (result.misses) missed++;
      else clean++;
    }
  }
  return {
    line: line.name, input: digital ? digital + ' ticks' : 'analog',
    noise, count, clean, missed, worst: round(worst), failures: JSON.stringify(failures)
  };
}

const stress = process.argv.includes('--stress');
console.log('All distances in metres, speeds in m/s, times in seconds, angles in degrees.');
console.log('Start from rest and release after a cross-slope stop. One second without input.');
console.table([createState(), createState(-30, 250, 0, 1.4)].map(s => {
  const {d, x} = s;
  hold(s, {}, 1);
  return { d, speed: round(s.speed), travel: round(Math.hypot(s.x-x,s.d-d)), heading: deg(s.heading) };
}));
console.log('Plan-view turning radius measured over 0.20–0.85 s after initiating a turn.');
console.table([10, 15, 20, 25, 30].flatMap(v => [.5, 1].map(u => turn(v, u))));
console.log('Nearby grades. Coast from 23 m/s for 0.85 s. Separate full turn from 20 m/s over 0.4 s.');
console.table([[-136,340], [46,464], [-80,152], [0,18]].map(patch));
console.log('Unsteered feature crossings starting 15 m above each lip at 20 m/s.');
console.table(features.filter(f => f.drop).flatMap(f => ['absorb', 'neutral', 'pop'].map(m => air(f,m))));
console.log('Sustained braking in powder. Compare remaining in the fall line to turning out.');
console.table([16,20,24,28].flatMap(v => [0,.6].map(u => stop(v,u))));
for (const line of lines) {
  const rows = [];
  const {time} = descent(line, {}, 0, rows);
  console.log(line.name, round(time) + ' s', 'miss = distance from centre at each feature');
  console.table(rows);
}
console.log('Clean means finished within all feature widths. Missed means a finish outside one or more.');
console.log('Failures group crashes by nearest feature. Digital inputs use no air tricks.');
const speeds = stress ? [13,15,17,19,21,23,25,27] : [16,20,24];
const seeds = stress ? 10 : 2;
console.log('Target speeds', speeds.join(', '), 'seeds per speed', seeds);
console.table(lines.flatMap(line => [
  sweep(line, 0, .33, seeds, speeds),
  sweep(line, ticks(.20), .2, seeds, speeds),
  ...(stress ? [sweep(line, ticks(.35), .42, seeds, speeds)] : [])
]));
