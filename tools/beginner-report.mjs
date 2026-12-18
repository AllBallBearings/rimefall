// node tools/beginner-report.mjs [--stress] [--json]
// Seeded keyboard experiments. These simulate delayed reactions to the HUD
// and a few simple riding habits. They do not measure human performance.
import { begin, ride, result, stopInput } from '../src/competition.js';
import { lines, lineX, lineHeading, features } from '../src/course.js';
import { guideFinish, guideHint } from '../src/runout.js';
import { STEP, createState, step } from '../src/physics.js';
import { FINISH, sample } from '../src/terrain.js';
import { SLAB } from '../src/slab.js';
import { stream } from '../src/noise.js';

const { abs, atan2, sign, hypot, max, round } = Math;
const samples = process.argv.includes('--stress') ? 100 : 20;
const pulses = [.21, .31, .42];
const ticks = seconds => round(seconds / STEP);
const count = (rows, test) => rows.filter(test).length;
function median(values, digits = 1) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!a.length) return null;
  const i = a.length >> 1;
  return +((a.length % 2 ? a[i] : (a[i-1] + a[i]) / 2).toFixed(digits));
}

// A decision commits to an entire press. No route data is available to
// the rider except the sign of the arrow, refreshed at about 20 Hz.
function keyboard(seed, line, duration, habit) {
  const random = stream(0x59be17f9 + Math.imul(56484373, seed));
  let review = ticks(.35 + .7 * random()), side = random() < .5 ? -1 : 1;
  let start = Infinity, end = 0, lift = 0, lastBrake = -Infinity, turn = 0, arrow = 0;
  return (s, tick) => {
    if (line && tick % 6 === 0) arrow = guideHint(s, line).arrow;
    if (tick >= review) {
      const error = (random() + random() + random() - 1.5) * .17;
      const pause = .6 + .8 * random(), explore = random();
      start = tick + ticks(.28 * (.72 + .56 * random()));
      end = start + ticks(duration * (.75 + .5 * random()));
      review = end + ticks(.06 + max(.02, .82 - .28 - duration) * pause);
      const brake = ticks(.38 * (.7 + .6 * random()));
      lift = start;
      if (s.speed > 24 && tick - lastBrake > ticks(1.2)) {
        lift += brake;
        lastBrake = tick;
      }
      turn = arrow;
      if (!line) {
        const target = habit === 'slope' ? atan2(-s.dx, max(.1, -s.dd)) : 0;
        const delta = target - s.heading + error;
        turn = habit !== 'wander' && abs(delta) > .29 ? sign(delta) : 0;
        if (!turn && explore < .19) {
          turn = side;
          if (random() < .75) side *= -1;
        }
      }
    }
    return { steer: tick >= start && tick < end ? turn : 0, brake: +(tick >= start && tick < lift) };
  };
}

// Estimate a visual intersection at boot centre against the support and
// converging banners in venue.js. This observation never changes physics.
function nearBarrier(s) {
  const x = abs(s.x), d = s.d - FINISH;
  if (s.height < 5.9 && hypot(x - 14.694, d) < 1.21) return true;
  if (s.height > 1.1) return false;
  if (d >= -24 && d <= -.68) return abs(x - (27.5 - (d + 24) * 11.73 / 23.32)) < .25;
  if (d >= .26 && d < 21) return abs(x - (14.664 - (d - .26) * 4.933 / 20.74)) < .25;
  return d >= 21 && d <= 39 && abs(x - (9.731 - (d - 21) * .021 / 18)) < .25;
}

function descend(board, controls, guidance, record = false) {
  const run = begin(undefined, record, board), { s, judge } = run;
  let taps = 0, prior = 0, barrier = false, assisted = 0;
  for (let i = 0; i < ticks(150) && !s.crashed && !judge.finished; i++) {
    const keys = controls(s, i);
    if (keys.steer && keys.steer !== prior) taps++;
    prior = keys.steer;
    const input = guidance ? guideFinish(s, keys) : keys;
    if (input !== keys) assisted += STEP;
    ride(run, input);
    if (s.d >= FINISH - 24) barrier ||= nearBarrier(s);
  }
  const score = result(run), tape = run.tape;
  const open = judge.finishZone === 'open';
  const side = judge.finishZone === 'side';
  const arch = judge.finishZone === 'corral' && abs(s.x) < 13.35;
  // The camera follows braking for a further 1.45 s. Include that segment
  // in the intersection count, keeping it separate from the player's keys.
  if (judge.finished) for (let i = 0; i < ticks(1.45); i++) {
    step(s, stopInput(run));
    barrier ||= nearBarrier(s);
  }
  return { ...score, taps, assisted, open, side, arch, barrier, tape };
}

function directions(board, line) {
  const groups = pulses.map(tap => Array.from({ length: samples }, (_, seed) =>
    descend(board, keyboard(seed, line, tap), true)));
  const finished = groups.flat().filter(q => !q.dnf);
  return {
    line: line.name,
    finished: groups.map(group => count(group, r => !r.dnf)),
    total: finished.length,
    credited: count(finished, q => q.route === line.id),
    arch: count(finished, q => q.arch),
    open: count(finished, q => q.open),
    side: count(finished, q => q.side),
    barrier: count(finished, q => q.barrier),
    taps: median(finished.map(q => q.taps)),
    assistedSeconds: median(finished.map(q => q.assisted), 2),
    seconds: median(finished.map(q => q.time)),
    score: median(finished.map(q => q.score.total))
  };
}

// Replay exactly the same exploratory presses, changing only the neutral
// steering help. If the new finish is slightly later, release all keys.
function exploration(board) {
  const rows = [];
  for (const habit of ['wander', 'horizon', 'slope']) for (let i = 0; i < samples; i++) {
    const free = descend(board, keyboard(i, null, .32, habit), false, true);
    const guided = descend(board, (_, k) => free.tape[k] || {}, true);
    free.tape = null;
    rows.push([free, guided]);
  }
  return [0, 1].map(index => {
    const done = rows.map(r => r[index]).filter(q => !q.dnf);
    return {
      help: index ? 'on' : 'off', starts: rows.length, finished: done.length,
      arch: count(done, q => q.arch), open: count(done, q => q.open), side: count(done, q => q.side),
      barrier: count(done, q => q.barrier), taps: median(done.map(q => q.taps)),
      assistedSeconds: median(done.map(q => q.assisted), 2),
      seconds: median(done.map(q => q.time)), score: median(done.map(q => q.score.total))
    };
  });
}

// Keep the opening 16 m on the starting material, with comparable grades.
// A long skid, especially on ice, can still reach a different snow patch.
function snowPatches() {
  const random = stream(334706), areas = { powder: [], ice: [] };
  for (let i = 0; i < 120000; i++) {
    const x = random() * 440 - 220, d = 10 + 890 * random();
    // Keep an independent slab release out of the loose-snow experiment.
    if (abs(x - SLAB.x) < SLAB.width && d > SLAB.d - 40 && d < SLAB.d + SLAB.length + 5) continue;
    const g = sample(x, d), list = areas[g.surface];
    if (!list || list.length >= samples || abs(g.dx) > .24 || -g.dd < .43 || -g.dd > .96) continue;
    if (list.some(([u, v]) => hypot(x - u, d - v) < 5)) continue;
    if (![4, 8, 12, 16].every(offset => {
      const q = sample(x, d + offset);
      return q.surface === g.surface && abs(q.dx) < .45 && -q.dd > .24 && -q.dd < 1.1;
    })) continue;
    list.push([x, d]);
    if (areas.powder.length === samples && areas.ice.length === samples) break;
  }
  return areas;
}

function stop(board, [x, d], side = 0, delay = Infinity, choice = 0) {
  const s = createState(x, d, 20, 0, board);
  let warning, hit, time, distance, cue = 0, turn = Infinity;
  for (let i = 0; i < ticks(5) && i < turn + ticks(2) && !s.crashed; i++) {
    const setEdge = side && i < 8;
    const steer = setEdge ? side : i >= turn && i < turn + ticks(.78) ? cue * choice : 0;
    step(s, { steer, brake: +(!setEdge && i < turn) });
    if (warning === undefined && s.sluffDanger > .47 && (i + 1) % 6 === 0) {
      warning = s.t;
      cue = s.sluffCut;
      turn = i + 1 + ticks(delay);
    }
    if (s.events.some(e => e.type === 'sluff')) hit ??= s.t;
    if (time === undefined && s.speed < .1) {
      time = s.t;
      distance = hypot(s.x - x, s.d - d);
    }
  }
  return { time, distance, cue, hit, lead: (hit - warning) * 1000 };
}

function timing(board, areas) {
  const braking = points => {
    const rows = points.map(p => stop(board, p));
    return { starts: rows.length, stopped: count(rows, r => r.time),
      seconds: median(rows.map(r => r.time), 2), metres: median(rows.map(r => r.distance)) };
  };
  const stops = (delay, choice) => areas.powder.flatMap(p =>
    [-1, 1].map(side => stop(board, p, side, delay, choice)));
  const parked = stops(Infinity, 0);
  const contacts = (delay, choice) => count(stops(delay, choice), q => q.hit);
  return {
    powder: braking(areas.powder), ice: braking(areas.ice),
    stops: parked.length, cues: count(parked, q => q.cue), hits: count(parked, q => q.hit),
    leadMs: median(parked.map(q => q.lead), 0),
    response: [.15, .24, .36].map(delay => ({
      delayMs: round(delay * 1000), cut: contacts(delay, 1), opposite: contacts(delay, -1)
    }))
  };
}

function cliffs(board) {
  function attempt(f, speed, gap, hold) {
    const d = f.d - gap;
    const s = createState(lineX(f.route, d), d, speed, lineHeading(f.route, d), board);
    for (let i = 0; i < ticks(12) && s.d < f.d + 32 && !s.crashed; i++)
      step(s, { brake: +(i < ticks(hold)) });
    return +s.crashed;
  }
  const rows = { approaches: 0, brief: 0, parked: 0 };
  for (const f of features.filter(f => f.kind === 'cliff')) {
    for (const v of [20, 25]) for (let gap = 5; gap <= 31; gap += 2) {
      rows.approaches++;
      rows.brief += attempt(f, v, gap, .68);
      rows.parked += attempt(f, v, gap, 5);
    }
  }
  return rows;
}

const areas = snowPatches();
const reports = [false, true].map(board => ({
  kit: board ? 'Board' : 'Skis',
  guided: lines.map(line => directions(board, line)),
  free: exploration(board), timing: timing(board, areas), cliffs: cliffs(board)
}));

function table(rows) {
  const width = rows[0].map((_, i) => max(...rows.map(row => String(row[i]).length)));
  for (const row of rows)
    console.log(row.map((text, i) => String(text).padEnd(width[i])).join('  ').trimEnd());
}

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ samples, step: STEP, pulses, reports }));
} else {
  console.log('Simulated keys. ' + samples + ' starts per tap width. Nominal reaction 280 ms, jittered taps, brake above 24 m/s.');
  console.log('Follow the HUD arrow. Finishes by tap width, route credits and arch passes. Medians for finishers.');
  table([['Kit','Line','210ms','310ms','420ms','Done','Credit','Arch','Taps','Time(s)','Score'],
    ...reports.flatMap(r => r.guided.map(q =>
      [r.kit, q.line, ...q.finished, q.total, q.credited, q.arch, q.taps, q.seconds, q.score]))]);
  console.log('\nSparse exploration with the same keys, no arrows. Help acts only when coasting near the arch.');
  console.log('Near counts finishes passing through a post or within 25 cm of a banner, including the outrun.');
  table([['Kit','Help','Starts','Done','Arch','Open','Side','Near','Taps','Help(s)','Time(s)','Score'],
    ...reports.flatMap(r => r.free.map(q =>
      [r.kit,q.help,q.starts,q.finished,q.arch,q.open,q.side,q.barrier,q.taps,q.assistedSeconds,q.seconds,q.score]))]);
  console.log('\nBraking from 20 m/s by starting surface. Median seconds and metres (stopped/starts).');
  console.log('Sluff warning lead in ms. Hits after turning with vs against the cue. Cliff falls with 680 ms vs 5 s braking.');
  const stopText = q => q.seconds + 's ' + q.metres + 'm (' + q.stopped + '/' + q.starts + ')';
  table([['Kit','Powder','Ice','Lead','Stops','150ms','240ms','360ms','Falls','Cliff tests'],
    ...reports.map(({ kit, timing: t, cliffs: c }) =>
      [kit, stopText(t.powder), stopText(t.ice), t.leadMs, t.stops,
        ...t.response.map(r => r.cut + ' vs ' + r.opposite), c.brief + ' vs ' + c.parked, c.approaches])]);
}
