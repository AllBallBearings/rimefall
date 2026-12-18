// node tools/sluff-report.mjs [--stress] [--json]
// Fixed-tick input experiments, not human playtest results. Preserve all
// existing loose snow when branching from a full run to try another stop.
import { begin, ride } from '../src/competition.js';
import { STEP } from '../src/physics.js';
import { lines } from '../src/course.js';
import { autopilot } from '../src/autopilot.js';
import { guideHint, guideFinish } from '../src/runout.js';
import { slabSign } from '../src/slab.js';
import { stream } from '../src/noise.js';

const stress = process.argv.includes('--stress');
const { round, max } = Math;
const ticks = time => round(time / STEP);
const count = (rows, key) => rows.filter(row => row[key]).length;
const fixed = value => round(value * 100) / 100;
function median(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b);
  return a.length ? fixed((a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2) : null;
}
function observe(m, s, i) {
  if (s.sluff.length) m.active = (m.active || 0) + STEP;
  // Observe the same threshold as the HUD, sampled at 60 Hz.
  if (i % 2 === 0 && s.sluffDanger > .47 && !s.crashed) {
    m.warn ??= s.t;
    if (!m.direction && s.sluffCut) {
      m.direction = s.sluffCut;
      m.cut = s.t;
    }
  }
  for (const e of s.events) if (e.type === 'sluff') {
    m.first ??= s.t;
    m.hits = (m.hits || 0) + 1;
    if (!m.warn || m.warn >= s.t) m.blind = true;
  }
  if (s.crashed) m[s.reason === 'sluff' ? 'caught' : 'other'] = true;
}
function stats(rows) {
  return {
    trials: rows.length, warned: count(rows, 'warn'), hit: count(rows, 'hits'),
    blind: count(rows, 'blind'), caught: count(rows, 'caught'), other: count(rows, 'other'),
    events: rows.reduce((sum, r) => sum + (r.hits || 0), 0),
    meanLoss: rows.length ? fixed(rows.reduce((sum, r) => sum + r.loss, 0) / rows.length) : null
  };
}

// Follow only the HUD direction with a delayed, committed keypress.
// Compare a speed check above 24 m/s with a repeated 600 ms check.
function keyboard(line, seed, cautious) {
  const rand = stream(8479 + seed), delay = ticks(.28);
  let review = ticks(.7), press = 0, release = 0, lift = 0, turn = 0;
  return (s, i) => {
    if (i >= review) {
      turn = guideHint(s, line).arrow;
      press = i + delay;
      release = press + ticks(.24 + rand() * .16);
      review = release + ticks(.19 + rand() * .22);
      if (s.speed > 24) lift = press + ticks(.38);
    }
    const brake = cautious ? s.d > 40 && s.t % 5.5 < .6 : i >= press && i < lift;
    return guideFinish(s, { steer: i >= press && i < release ? turn : 0, brake: +brake }, line);
  };
}
function descend(line, board, speed, controls, starts) {
  const r = begin(undefined, false, board), { s, judge } = r;
  const m = {}, options = { seed: 1, speed };
  let next = 34;
  for (let i = 0; s.t < 180 && !s.crashed && !judge.finished; i++) {
    const keys = controls ? controls(s, i) : line ? autopilot(s, line, options) : {};
    ride(r, keys);
    observe(m, s, i);
    if (starts && s.grounded && s.speed > 10 && s.d >= next && s.d < 948) {
      starts.push({ line: line?.name || 'Straight', run: structuredClone(r) });
      while (next <= s.d + 10) next += stress ? 29 : 53;
    }
  }
  return { ...m, finish: judge.finished, loss: judge.sluffLoss };
}
const starts = [], descents = [];
function group(line, name, rows) {
  descents.push({
    route: line?.name || 'Straight', mode: name, ...stats(rows),
    finish: count(rows, 'finish'), activeSec: median(rows.map(r => r.active || 0))
  });
}
for (const line of [null, ...lines]) {
  const rides = [], keys = [], cautious = [];
  for (const board of [false, true]) {
    for (const speed of line ? (stress ? [16, 19, 22] : [19]) : [0])
      rides.push(descend(line, board, speed, null, starts));
    if (line) for (let seed = 0; seed < (stress ? 40 : 6); seed++) {
      keys.push(descend(line, board, 0, keyboard(line, seed, false)));
      cautious.push(descend(line, board, 0, keyboard(line, seed, true)));
    }
  }
  group(line, line ? 'pilot' : 'no keys', rides);
  if (line) {
    group(line, 'speed check', keys);
    group(line, 'regular brake', cautious);
  }
}

// All branches start with a full brake. Release and directional responses
// are timed independently from the first visible alarm and arrow.
function stop(original, hold, lag, side) {
  const run = structuredClone(original), { s, judge } = run;
  const prior = judge.sluffLoss, m = {};
  for (let i = 0; i < ticks(5) && !s.crashed; i++) {
    const brake = i < ticks(hold) && (m.warn === undefined || s.t < m.warn + lag);
    const turning = m.cut !== undefined && s.t >= m.cut + lag && s.t < m.cut + lag + .78;
    ride(run, { brake: +brake, steer: turning ? m.direction * side : 0 });
    observe(m, s, i);
  }
  return { ...m, loss: judge.sluffLoss - prior };
}
const stops = [];
for (const [response, hold, lag, side] of [
  ['short', .75, Infinity, 0], ['park', 5, Infinity, 0],
  ['release', 5, .28, 0], ['follow', 5, .28, 1], ['opposite', 5, .28, -1]
]) {
  for (const route of ['Straight', ...lines.map(l => l.name)]) {
    const rows = starts.filter(p => p.line === route).map(p => stop(p.run, hold, lag, side));
    const leadSec = median(rows.filter(r => !r.blind).map(r => r.first - r.warn));
    stops.push({ route, response, ...stats(rows), leadSec });
  }
}

// Same approach to the off-line pocket. Only compare escapes for runs
// which actually released the slab. Include any later crashes by 13 s.
function cross(x, v, board, at, delay) {
  const run = begin([x, 623, v, -.1974], false, board), { s } = run, m = {};
  for (let i = 0; i < ticks(13) && !s.crashed; i++) {
    const brake = s.d >= at && (m.release === undefined || s.t < m.release + delay);
    ride(run, { brake: +brake });
    observe(m, s, i);
    if (s.slab.warning > .32) m.notice ??= s.t;
    if (slabSign(s.x, s.d) > 0) m.entry ??= s.t;
    if (s.slab.released) m.release ??= s.t;
  }
  return { ...m, loss: run.judge.sluffLoss };
}
const slab = [];
for (const [response, lag] of [
  ['coast', Infinity], ['park', Infinity], ['release 280ms', .28], ['release 600ms', .6], ['release 900ms', .9]
]) {
  const rows = [];
  for (const board of [false, true])
    for (const x of stress ? [-126, -122, -119, -116, -112] : [-119, -116])
      for (const v of stress ? [14, 18, 22, 26] : [18, 22])
        for (const at of response === 'coast' ? [Infinity] : stress ? [680, 684, 688, 692] : [684, 688])
          rows.push(cross(x, v, board, at, lag));
  const selected = response === 'coast' ? rows : rows.filter(r => r.release);
  const { hit, caught, other, events, meanLoss } = stats(selected);
  slab.push({
    response, starts: rows.length, entered: count(rows, 'entry'), released: count(rows, 'release'),
    noticeSec: median(rows.map(r => r.entry - r.notice)), hit, caught, other, events, meanLoss
  });
}
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ stress, descents, stops, slab }));
} else {
  console.log('Skis and board combined. Hit counts affected runs, blind means no earlier HUD alarm.');
  console.log('Caught and other count sluff falls and other crashes. Active seconds are median loose-snow presence.');
  console.log('Mean loss is the direct control deduction per trial before score limits, excluding wobble.');
  console.log('Steering taps lag the guide by .28 s. Brake for .38 s above 24 m/s or for .60 s every 5.5 s.');
  console.table(descents);
  console.log('Five-second branches. Short brakes for .75 s, park for 5 s. Responses lag .28 s, turns last .78 s.');
  console.log('Lead seconds are the median from alarm to first contact among rides with advance warning.');
  console.table(stops);
  console.log('Slab warning to entry in seconds. Hit and crash counts cover releases only, except the coast control.');
  console.table(slab);
}
