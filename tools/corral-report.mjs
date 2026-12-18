// node tools/corral-report.mjs [--stress]
// Independent boot-centre proximity checks from the approach through the
// 1.45 s stop or a 1.76 s tumble. These are boot clearance probes.
import { Group, MeshBasicMaterial } from 'three';
import { spectators, finishCrew } from '../src/venue-crew.js';
import { FINISH } from '../src/terrain.js';
import { begin, ride, stopInput, result } from '../src/competition.js';
import { stream } from '../src/noise.js';

// Use the actual generated crowd and finish team. No renderer is created.
const group = new Group(), mat = new MeshBasicMaterial(), contacts = [];
spectators(group, mat, contacts);
finishCrew(group, mat, contacts);
group.traverse(o => o.geometry?.dispose());
mat.dispose();
const people = contacts.filter(([, , size]) => size > .5); // centre only, not each foot
if (!people.length) throw Error('Missing contacts');
const byRow = Array.from({length: 80}, (_, i) =>
  people.filter(([, d]) => Math.abs(d - FINISH - i + 29.5) < 1.3));

// Measured from the rail endpoints, posts, tents and stand in venue.js,
// independently of the protective region used by the simulation.
function measure(hits, { x, d, height }) {
  const a = Math.abs(x), q = d - FINISH;
  if (q < -25.5 || q > 47 || a > 32) return;
  if (height < 5.98 && Math.hypot(a - 14.694, q) < 1.21) hits.add('post');
  if (height < 1.13) {
    const rail = q >= -24 && q <= -.68 ? 27.5 - (q + 24) * 11.73 / 23.32
      : q >= .26 && q <= 21 ? 14.664 - (q - .26) * 4.933 / 20.74
      : q > 21 && q <= 39 ? 9.731 - (q - 21) * .021 / 18
      : q > 39 && q <= 41.141 ? 9.71 - (q - 39) * 3.496 / 2.141 : Infinity;
    if (Math.abs(a - rail) < .25) hits.add('rail');
  }
  if (height < 3.3 && Math.abs(q - 41.069) < .1 && a < 6.4) hits.add('rail');
  if (height < 2.1) for (const [px, pd] of byRow[Math.floor(q) + 30]) {
    if ((px - x) ** 2 + (pd - d) ** 2 < .72 ** 2) hits.add('person');
  }
  if (height < 4.4 && ((q >= 16.28 && q <= 28.08 && x >= -18.25 && x <= -12.54) ||
      (q >= 21.62 && q <= 26.37 && x >= 11.29 && x <= 22.4))) hits.add('building');
}

const rows = {}, failures = [];
function trial(name, start, board, controls, expectFall = false) {
  const row = rows[name] ??= {
    runs: 0, side: 0, post: 0, rail: 0, person: 0, building: 0, unexpected: 0, timeout: 0
  };
  row.runs++;
  const run = begin(start, false, board), { s, judge } = run;
  const hits = new Set();
  while (!judge.finished && !s.crashed && s.t < 45) {
    ride(run, controls(s));
    measure(hits, s);
  }
  if (judge.finished) {
    if (!s.grounded) throw Error('Finish in midair');
    if (judge.finishZone === 'side') row.side++;
    const before = result(run).score.total;
    for (let i = 0; i < 174; i++) {
      ride(run, stopInput(run));
      measure(hits, s);
    }
    if (before !== result(run).score.total) throw Error('Score changed during stop');
  } else if (s.crashed) {
    for (let i = 0; i < 212; i++) {
      ride(run, stopInput(run));
      measure(hits, s);
    }
  } else hits.add('timeout');
  if (s.crashed !== expectFall || (expectFall && s.reason !== 'grab')) hits.add('unexpected');
  for (const issue of hits) row[issue]++;
  if (hits.size && failures.length < 4)
    failures.push({ name, trial: row.runs, start, board, problems: [...hits] });
}

for (const board of [false, true]) {
  for (const at of [1040, 1050, 1060, 1071, 1082, 1096])
    for (const x of [-27, -20, -15, -11, 0, 11, 15, 20, 27])
      for (const v of [12, 19, 27]) for (const h of [-.22, 0, .22]) {
        const start = [x, at - 13, v, h];
        if (at >= 1071) trial('pop', start, board, s => ({ jump: s.d < at }));
        if (at <= 1071) trial('tumble', start, board, s => ({ jump: s.d < at, grab: 'mute' }), true);
      }
  for (const d of [1040, 1060, 1070])
    for (const x of [-25, -15, -5, 0, 5, 15, 25])
      for (const v of [14, 21, 28]) for (const side of [-1, 1]) for (const t of [.4, 1.1, 3])
        trial('steer', [x, d, v, 0], board, s => ({ steer: s.t < t ? side : 0 }));
}

function mixed(count, seed, fast) {
  const r = stream(seed);
  for (let i = 0; i < count; i++) {
    const start = [80 * r() - 40, 1040 + 34 * r(), 5 + (fast ? 31 : 28) * r(),
      (2 * r() - 1) * (fast ? 1.46 : 1.02)];
    const board = r() > .5, steer = r() < .52 ? 0 : r() < .5 ? -1 : 1;
    const release = .1 + r() * 1.5, pop = r() < .3 ? 1 + r() * 1.7 : Infinity;
    trial(fast ? 'fast' : 'mixed', start, board, s => ({
      steer: s.t < release ? steer : 0, jump: s.t >= pop - .45 && s.t < pop
    }));
  }
}
mixed(3000, 124311, false);
if (process.argv.includes('--stress')) mixed(12000, 3003, true);
console.log(`Clearance per approach against ${people.length} people (0.72 m), posts (1.21 m), rails (0.25 m) and buildings.`);
console.log('Only tumble trials should end in a crash.');
console.table(rows);
if (failures.length) {
  console.error(failures);
  process.exitCode = 1;
}
