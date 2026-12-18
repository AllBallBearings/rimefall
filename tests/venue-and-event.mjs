import assert from 'node:assert/strict';
import { FINISH, HALF_WIDTH, height, sample, terrainData } from '../src/terrain.js';
import { lines, features, lineX, lineHeading } from '../src/course.js';
import { STEP } from '../src/physics.js';
import { rockLayout, stoneHeight } from '../src/outcrops.js';
import { autopilot } from '../src/autopilot.js';
import { categories, createJudge, observe, scorecard } from '../src/judge.js';
import {
  begin, ride, result, setupFor, replay, replayStep, replayRate, replayShot, createField
} from '../src/competition.js';
import {
  SAVE_KEY, defaults, newProfile, saveProfile, loadProfile, personalBest, medal, conditions
} from '../src/profile.js';

function between(value, lo, hi, label) {
  assert.ok(Number.isFinite(value) && lo <= value && value <= hi,
    label + ' out of range (' + value + ')');
}

// Check every vertex, including the scenery beyond the playable face. Individual
// rock faces can be very steep, but an entire missing row is a visible fault.
const { heights, W, H, X0, D0 } = terrainData();
assert.equal(heights.length, W * H);
assert.ok(X0 >= HALF_WIDTH && W - 1 - X0 >= HALF_WIDTH && H - 1 - D0 > FINISH);
for (let i = 0; i < heights.length; i++) {
  const y = heights[i];
  if (!Number.isFinite(y) || (i % W && Math.abs(y - heights[i - 1]) > 30)
      || (i >= W && Math.abs(y - heights[i - W]) > 30))
    assert.fail('Terrain fault at ' + [i % W - X0, Math.floor(i / W) - D0]);
}
between(height(0, 0) - height(0, FINISH), 500, 800, 'Vertical drop');
for (const x of [-12, 0, 12]) {
  const g = sample(x, FINISH);
  assert.ok(Math.hypot(g.dx, g.dd) < .15 && g.surface !== 'rock', 'Finish corral');
}
for (const x of [-X0, W - 1 - X0]) for (const d of [-D0, H - 1 - D0])
  assert.equal(height(x * 2, d * 2), height(x, d), 'Sampling beyond a map corner');

// Straddle cell boundaries at non-vertex positions in both directions.
const surfaces = new Set(), eps = 1e-6;
for (let d = 0; d < FINISH; d += 7) for (let x = -HALF_WIDTH; x < HALF_WIDTH; x += 9) {
  const g = sample(x + .3, d + .7);
  assert.equal(g.y, height(x + .3, d + .7));
  assert.ok(Number.isFinite(g.dx) && Number.isFinite(g.dd));
  between(g.depth, 0, 1, 'Snow depth');
  surfaces.add(g.surface);
  assert.ok(Math.abs(height(x - eps, d + .7) - height(x + eps, d + .7)) < 1e-4);
  assert.ok(Math.abs(height(x + .3, d - eps) - height(x + .3, d + eps)) < 1e-4);
}
for (const kind of ['powder', 'crust', 'ice', 'tracked', 'rock']) assert.ok(surfaces.has(kind), kind);

assert.ok(lines.length >= 3);
assert.equal(new Set(features.map(f => f.id)).size, features.length);
for (const line of lines) {
  between(line.features.length, 5, 10, line.name);
  assert.equal(lineX(line, 0), 0);
  assert.equal(lineX(line, FINISH), 0);
  let last = 0;
  for (const f of line.features) {
    assert.equal(f.route, line.id);
    assert.ok(f.d > last && f.d < FINISH && f.width > 0 && f.name && f.zh);
    assert.ok(Math.abs(f.x) + f.width / 2 <= HALF_WIDTH, f.name);
    for (const delta of [-eps, 0, eps])
      assert.ok(Math.abs(lineX(line, f.d + delta) - f.x) < 1e-4, f.name + ' guide discontinuity');
    last = f.d;
  }
  for (let d = 0; d < FINISH; d++) {
    between(lineX(line, d), -HALF_WIDTH, HALF_WIDTH, line.name);
    assert.ok(Number.isFinite(lineHeading(line, d)));
  }
}

assert.equal(Object.values(categories).reduce((a, b) => a + b, 0), 100);
function checkScore(card) {
  let total = 0;
  for (const [key, max] of Object.entries(categories)) {
    between(card[key], 0, max, key);
    total += card[key];
  }
  assert.equal(card.total, Math.round(total * 10) / 10);
}

// The pilot alone knows the intended route. The judges see only physical
// positions and landings, and may also recognize other features on the way.
function descend(line) {
  const run = begin(), { s, judge } = run;
  while (!s.crashed && !judge.finished && s.t < 150) {
    const input = autopilot(s, line);
    ride(run, input);
    input.steer = -1; // A controller is free to reuse its input after a tick.
  }
  const r = result(run);
  assert.ok(!r.dnf, line.name + ' DNF at ' + s.d + ' ' + s.reason);
  checkScore(r.score);
  assert.equal(new Set(r.features).size, r.features.length, 'Duplicate credit');
  let previous = -1;
  for (const f of line.features) {
    const index = r.features.indexOf(f.id);
    assert.ok(index > previous, 'Missed or out-of-order credit for ' + f.name);
    if (f.kind === 'cliff') assert.equal(judge.seen[f.id], 'air', f.name);
    if (!f.drop) assert.equal(judge.seen[f.id], 'ride', f.name);
    previous = index;
  }
  return run;
}
const runs = lines.map(descend);
// The collision index must contain the surfaces of the visible stone. Any
// higher overlapping facet is acceptable at the same plan position.
let checks=0,hits=0;
for(const {P,N} of rockLayout().chunks){
  for(let i=0;i<P.length;i+=9*19){
    if(N[i+1]<.5)continue;
    const x=(P[i]+P[i+3]+P[i+6])/3, d=-(P[i+2]+P[i+5]+P[i+8])/3;
    const y=(P[i+1]+P[i+4]+P[i+7])/3;
    const top=stoneHeight(x,d);
    assert.ok(top>=y-.002,'Missing stone at '+x+' '+d);
    if(top>height(x,d)+1.2&&hits<8){
      const impact=begin([x,d,0,0]);
      ride(impact,{});
      assert.equal(impact.s.reason,'rock');
      hits++;
    }
    checks++;
  }
}
assert.ok(checks>1000 && hits===8);
for (const line of lines) assert.equal(result(runs[line.id]).route, line.id);

// Repeated short straight pops once earned 25/25 in both line and air.
// Try that input continuously and again with normal takeoffs at named lips.
const easy = lines[0], varied = result(runs[0]);
for (const keepTakeoffs of [false, true]) {
  const hops = begin(undefined, false), { s } = hops;
  let held = 0;
  while (!s.crashed && !hops.judge.finished && s.t < 150) {
    const input = autopilot(s, easy, { speed: 19, tricks: false });
    if (!keepTakeoffs || easy.features.every(f => Math.abs(f.d - s.d) > 29))
      input.jump = s.grounded && held < .13;
    held = input.jump ? held + STEP : 0;
    ride(hops, input);
  }
  const r = result(hops);
  assert.ok(!r.dnf && r.airs > 3 * varied.airs, 'Exercise a full run of repeated hops');
  assert.ok(r.score.air < varied.score.air && r.score.total < varied.score.total,
    'Repeated straight pops should not beat a varied freestyle run');
}

// Claiming a score in mid-air just past the banner used to allow an
// inverted landing to count as a finish. Land clean or take the DNF.
for (const grab of ['', 'safety']) {
  const landing = begin([0, FINISH - 8, 17, 0]);
  while (landing.s.d < FINISH) ride(landing, {jump: landing.s.t < .23, grab});
  assert.ok(!landing.s.grounded && !landing.judge.finished);
  while (!landing.s.grounded && landing.s.t < 3) ride(landing, {grab});
  assert.equal(result(landing).dnf, !!grab);
  assert.equal(landing.judge.finished, !grab);
}

// Cross the face from the left-hand chutes to the last two right-hand drops.
// No checkpoint or teleport, no majority of any one route for a line record.
const left = lines[1], right = lines[2];
const joined = [...left.features.slice(0, 3), ...right.features.slice(-2)];
const improvised = result(descend({
  id: left.id, name: 'Cross-face', features: joined,
  knots: [left.knots[0], ...joined, ...right.knots.slice(-2)]
}));
assert.equal(improvised.route, -1);
assert.ok(improvised.score.line > 0 && improvised.score.air > 0);

function checkReplay(run) {
  const cut = replay(run), shots = new Set();
  const biggest = run.judge.bestAir;
  let slowOnBiggest = false;
  while (replayStep(cut)) {
    shots.add(replayShot(cut));
    const t = cut.cursor * STEP;
    if (biggest && t > biggest.t - biggest.airTime && t < biggest.t && replayRate(cut) < 1)
      slowOnBiggest = true;
  }
  if (!run.s.crashed) {
    assert.ok(biggest, 'Replay needs a highlight on the cliff line');
    assert.ok(slowOnBiggest);
    for (const shot of ['helmet', 'pole', 'drone', 'judges']) assert.ok(shots.has(shot), shot);
  }
  assert.equal(cut.cursor, run.tape.length);
  assert.equal(replayStep(cut), false);
  assert.deepEqual(cut.playback.s, run.s);
  assert.deepEqual(cut.playback.judge, run.judge);
}
checkReplay(runs[2]);
const tallest = features.reduce((a, b) => a.drop > b.drop ? a : b);
const fall = begin(setupFor(tallest));
while (fall.s.t < 20 && !fall.s.crashed) {
  const input = autopilot(fall.s, lines[tallest.route]);
  if (!fall.s.grounded) input.grab = 'mute';
  ride(fall, input);
}
assert.ok(fall.s.crashed && result(fall).dnf);
assert.equal(result(fall).score.total, 0);
assert.ok(!fall.judge.seen[tallest.id], 'A failed landing must not count as clearing a cliff');
for (let i = 0; i < 1 / STEP; i++) ride(fall, {});
checkReplay(fall);

// Hold distance and terrain constant to isolate judging decisions from physics.
function segment({ skid = 0, wobble = 0, taps = false, stop = 0, airs = [] } = {}) {
  const j = createJudge();
  const s = { x: 310, d: 0, t: 0, speed: 18, edge: 0, brake: 0, skid, wobble,
    grounded: true, dx: 0, dd: -.65, surface: 'powder', events: [] };
  for (let i = 0; i < 20 / STEP; i++) {
    s.t += STEP;
    s.d += s.speed * STEP;
    s.edge = (taps ? i : Math.floor(s.t)) % 2 ? .6 : -.6;
    observe(j, s, STEP);
  }
  s.speed = 0;
  for (let i = 0; i < stop / STEP; i++) {
    s.t += STEP;
    observe(j, s, STEP);
  }
  for (const variation of airs) {
    const fromD = s.d;
    s.d += 30;
    s.t += 1.5;
    s.speed = 20;
    s.events = [{ type: 'land', t: s.t, fromX: s.x, fromD, x: s.x, d: s.d,
      grade: 'stomped', airTime: 1.5, maxHeight: 4, spin: 0, flip: 0,
      grabs: [], grabTime: 0, ...variation }];
    observe(j, s, STEP);
  }
  assert.deepEqual(j.features, [], 'Unmarked snow must not award named features');
  return scorecard(j);
}
const clean = segment();
assert.ok(clean.fluidity > segment({ stop: 2 }).fluidity);
assert.ok(clean.fluidity > segment({ skid: 1.2 }).fluidity);
assert.ok(clean.control > segment({ wobble: .25 }).control);
assert.ok(clean.technique > segment({ taps: true }).technique);
const air = (...airs) => segment({ airs });
const straight = air({}), heavy = air({ grade: 'heavy' });
const ground = air({ maxHeight: 0, airTime: 0 });
assert.ok(straight.line > ground.line && straight.air > ground.air);
assert.ok(air({ maxHeight: 10 }).line > straight.line);
assert.ok(straight.total > heavy.total && heavy.total > air({ grade: 'back-seat' }).total);
const spin = { spin: 360 }, mute = { ...spin, grabs: ['mute'], grabTime: .5 };
assert.ok(air(mute).air > air(spin).air && air(spin).air > straight.air);
assert.ok(air(mute, { ...mute, grabs: ['tail'] }).air > air(mute, mute).air);

// Running the field in a succession of short batches must give the same
// rankings as computing all remaining entries on demand at the finish.
const field = createField(7);
assert.equal(field.simulate(1), false);
let complete = false;
for (let i = 0; i < 1000 && !complete; i++) complete = field.simulate(500);
assert.ok(complete);
const dnf = { dnf: true, score: { total: 99 } };
for (const rounds of [[varied], [dnf, varied], [varied, dnf], [varied, improvised]]) {
  const rank = field.standings(rounds);
  assert.equal(rank.length, field.riders.length + 1);
  assert.equal(rank.filter(p => p.player).length, 1);
  assert.deepEqual(rank.find(p => p.player).runs, rounds.map(r => r.dnf ? 0 : r.score.total));
  for (const [i, p] of rank.entries()) {
    assert.equal(p.runs.length, rounds.length);
    if (!p.player) {
      const rival = field.riders.find(r => r.number === p.number);
      assert.deepEqual(p.runs, rival.runs.slice(0, rounds.length));
    }
    p.runs.forEach(n => between(n, 0, 100, 'Competitor score'));
    assert.equal(p.best, Math.max(...p.runs));
    if (i) assert.ok(rank[i - 1].best >= p.best);
  }
}
assert.ok(field.riders.some(p => p.runs.some(n => n > 0)));
assert.deepEqual(createField(7).standings([varied, dnf]), field.standings([varied, dnf]));

const p = newProfile();
const section = begin(setupFor(easy.features.at(-1)), false);
assert.equal(result(section).score.total, 0, 'Skipped progress awarded');
while (!section.s.crashed && section.s.d < FINISH && section.s.t < 60)
  ride(section, autopilot(section.s, easy));
assert.ok(result(section).section && !result(section).dnf);
assert.equal(personalBest(p, result(section)).record, false);
assert.equal(personalBest(p, dnf).record, false);
assert.deepEqual(p, newProfile());
assert.ok(personalBest(p, improvised).record);
assert.deepEqual(p.lines, newProfile().lines);
for (const run of runs) personalBest(p, result(run));
assert.equal(personalBest(p, { ...varied, score: { total: varied.score.total / 2 } }).record, false);
assert.deepEqual(p.lines, runs.map(r => result(r).score.total));
assert.equal(p.best, Math.max(improvised.score.total, ...p.lines));
assert.equal(p.runs, runs.length + 2);
assert.ok(medal(100) > medal(0));
for (let n = 1; n <= 100; n++) {
  assert.ok(medal(n) >= medal(n - 1));
  assert.ok(conditions({best: n - 1}).every(c => conditions({best: n}).includes(c)));
}
p.wins = 1;
p.lesson = true;
Object.assign(p.settings, { language: 'zh', camera: 'chase', weather: conditions(p).at(-1),
  sound: false, invert: true, distortion: .23, steering: 1.4, kit: medal(p.best) });
const data = new Map();
const storage = { getItem: k => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
assert.equal(saveProfile(p, storage), true);
assert.deepEqual(loadProfile(storage), p);
for (const bad of [null, '{truncated', 'null', '{"version":99,"best":100}']) {
  data.set(SAVE_KEY, bad);
  assert.deepEqual(loadProfile(storage), newProfile());
}
data.set(SAVE_KEY, JSON.stringify({ version: 1, best: -12, lines: [-3, 152, 'bad'],
  wins: -5, lesson: 'true', settings: { language: 'xx', camera: 'bad', weather: 'storm',
    music: 'false', distortion: 3, steering: -20, volume: null, kit: 3 } }));
const repaired = loadProfile(storage);
assert.deepEqual(repaired.lines, [0, 100, 0]);
assert.deepEqual(repaired.settings, { ...defaults, distortion: 1, steering: .5 });
assert.ok(!repaired.lesson && !repaired.wins && !repaired.best);
const blocked = () => { throw new Error('Storage unavailable'); };
assert.equal(saveProfile(p, { setItem: blocked }), false);
assert.deepEqual(loadProfile({ getItem: blocked }), newProfile());
console.log('Terrain, route credit, improvised run, judging, replays, two-round field and saves passed.');
