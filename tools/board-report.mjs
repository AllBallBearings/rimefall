// node tools/board-report.mjs [--stress] [--json]
// Timings are simulated, omitting display and controller latency.
import { createState, step, STEP } from '../src/physics.js';
import { autopilot } from '../src/autopilot.js';
import { features, lines, lineX, lineHeading } from '../src/course.js';
import { finishAt } from '../src/judge.js';
import { stream } from '../src/noise.js';

const stress = process.argv.includes('--stress');
const round = x => +x.toFixed(2), deg = x => round(x * 180 / Math.PI);
const ms = n => Math.round(n * STEP * 1000);
const ticks = t => Math.round(t / STEP);
const tables = [];
const report = (title, rows) => tables.push({ title, rows });

function arc(board, steer, switched, speed) {
  const start = () => Object.assign(createState(-30, 250, speed, 0, board), { switch: switched });
  const s = start(), tap = start(), brake = start();
  let peak = 0, edge90ms, reverseMs, stopMetres, stopTime, path = 0, initial;
  for (let i = 1; i <= ticks(2.3); i++) {
    if (i <= ticks(.9)) {
      const { x, d } = s;
      step(s, { steer });
      if (i === ticks(.2)) initial = s.heading;
      if (i > ticks(.2)) path += Math.hypot(s.x - x, s.d - d);
      if (s.edge * steer > .9) edge90ms ??= ms(i);
      step(tap, { steer: i <= ticks(.2) ? steer : 0 });
      peak = Math.max(peak, Math.abs(tap.heading));
    }
    step(brake, { brake: 1 });
    if (brake.speed < .1 && !stopMetres) {
      stopMetres = round(Math.hypot(brake.x + 30, brake.d - 250));
      stopTime = round(brake.t);
    }
  }
  const yaw = deg(s.heading), radius = round(path / Math.abs(s.heading - initial));
  for (let i = 1; i <= ticks(.5); i++) {
    step(s, { steer: -steer });
    if (s.edge * steer < 0) { reverseMs = ms(i); break; }
  }
  return { stance: !board ? 'skis' : switched ? 'switch' : 'regular',
    edge: !board ? '-' : (steer > 0) !== switched ? 'toe' : 'heel', steer, speed,
    edge90ms, reverseMs, tapYaw: deg(peak), yaw, radius, stopTime, stopMetres };
}

function jump(feature, speed, early, lean = 0) {
  const d = feature.d - 15;
  const s = createState(lineX(feature.route, d), d, speed, lineHeading(feature.route, d), true);
  while (!s.crashed && s.t < 5 && !s.lastLanding) {
    const jump = s.d < feature.d - early;
    step(s, { jump, lean: jump ? lean : 0 });
  }
  return s;
}

function clearance(f) {
  let trials = 0, crash = 0, hops = 0, noContact = 0, shortest = Infinity, longest = 0;
  for (const v of [13, 16, 20, 24, 27]) for (let release = 0; release <= 4.5; release += .125) {
    const s = jump(f, v, release), e = s.lastLanding;
    trials++;
    if (s.crashed) crash++;
    else if (!e) noContact++;
    else {
      if (e.airTime < .1) hops++;
      shortest = Math.min(shortest, e.airTime);
      longest = Math.max(longest, e.airTime);
    }
  }
  return { name: f.name, trials, hops, noContact, crash, minAir: round(shortest), maxAir: round(longest) };
}

// A delayed binary controller looks only at the bearing to one point
// ahead. The remaining modes sample the real pilot at fixed intervals.
function descent(line, mode, seed, speed) {
  const s = createState(0, 0, 0, 0, true);
  const random = stream(671 * seed + 9011);
  const late = mode === 'late';
  const interval = mode === 'analog' ? 0 : mode === 'sample' ? 24 : mode === 'rough' ? 42 : -1;
  const options = { seed, speed, noise: interval === 42 ? .42 : interval === 24 ? .20 : .33 };
  let keys = {}, pending, review = 0, missed = false;
  for (let i = 0; i < ticks(145) && !s.crashed && !finishAt(s); i++) {
    if (interval < 0) {
      if (pending && s.t >= pending.at) { keys = pending.keys; pending = null; }
      if (s.t >= review) {
        const ahead = 25 * (.85 + .3 * random());
        const error = (random() + random() + random() - 1.5) * (late ? .18 : .108);
        const angle = Math.atan2(lineX(line, s.d + ahead) - s.x, ahead) - s.heading + error;
        pending = { at: s.t + (late ? .21 : .15) * (.84 + .32 * random()), keys: {
          steer: Math.abs(angle) > .125 ? Math.sign(angle) : 0,
          lean: +(mode === 'tuck' || mode === 'lift' && s.grounded),
          brake: +(mode === 'brake' && s.speed > 24)
        } };
        review = s.t + (late ? .30 : .22) * (.8 + .4 * random());
      }
    } else if (!interval || i % interval === 0) {
      const input = autopilot(s, line, options);
      keys = interval ? { steer: Math.abs(input.steer) > .26 ? Math.sign(input.steer) : 0,
        jump: !!input.jump, brake: +(input.brake > .27), lean: +(input.lean > .5) } : input;
    }
    const d = s.d;
    step(s, keys);
    for (const f of line.features) if (d < f.d && s.d >= f.d && Math.abs(s.x - f.x) > f.width / 2)
      missed = true;
  }
  return { finish: !!finishAt(s), missed, reason: s.reason, time: s.t };
}

function runs(line, mode) {
  const records = [];
  if (mode === 'delayed') {
    for (const style of ['coast', 'tuck', 'lift', 'brake', 'late'])
      for (let i = 0; i < 20; i++) records.push(descent(line, style, i));
  } else {
    const speeds = stress ? [13, 15, 17, 19, 21, 23, 25, 27] : [15, 19, 24];
    for (const speed of speeds) for (let i = 1; i <= (stress ? 10 : 1); i++)
      records.push(descent(line, mode, i, speed));
  }
  const done = records.filter(r => r.finish);
  const best = Math.min(...done.map(r => r.time)), worst = Math.max(...done.map(r => r.time));
  return { line: line.name, mode, runs: records.length, finish: done.length,
    onLine: done.filter(r => !r.missed).length, rock: records.filter(r => r.reason === 'rock').length,
    impact: records.filter(r => r.reason === 'impact').length,
    fastest: done.length ? round(best) : '-', slowest: done.length ? round(worst) : '-' };
}

report('Powder. Peak yaw after 200 ms tap. Full turn for .9 s, radius measured from .2 s. Separate stop.',
  [15, 20, 25].flatMap(v => [arc(false, 1, false, v), arc(true, 1, false, v),
    arc(true, -1, false, v), arc(true, 1, true, v)]));
report('Charge with rear, centred or forward weight. Release 1.8 m before the pin and centre the stance.',
  features.filter(f => f.id === '0-2' || f.id === '2-5').flatMap(f => [-1, 0, 1].map(lean => {
    const s = jump(f, 20, 1.8, lean), e = s.lastLanding;
    return { name: f.name, lean, pop: round(s._airFrom?.pop ?? 0), air: round(e?.airTime ?? 0),
      height: round(e?.maxHeight ?? 0), impact: round(e?.impact ?? 0), result: s.reason || e?.grade || 'ground' };
  })));
if (stress) report('First contact after releasing an ollie 0 to 4.5 m early, from 13 to 27 m/s.',
  features.filter(f => f.drop).map(clearance));
const modes = stress ? ['analog', 'sample', 'rough', 'delayed'] : ['analog', 'sample'];
report('On line means finishing inside all feature widths. Sample and rough use binary inputs every 200 and 350 ms.',
  lines.flatMap(line => modes.map(mode => runs(line, mode))));
if (process.argv.includes('--json')) console.log(JSON.stringify(tables));
else {
  console.log('Metres, seconds, m/s and degrees. Delayed mode adds 150–210 ms of reaction time.');
  for (const {title, rows} of tables) { console.log(title); console.table(rows); }
}
