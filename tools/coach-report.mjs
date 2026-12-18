// node tools/coach-report.mjs [--stress] [--json]
// Deterministic responses to the air practice meter. Delays are in real
// milliseconds. No demo inputs after the approach. The stress run also
// models a 30 Hz display batching four physics steps at full speed.
import { startDrill, drillInput, drillCheck, drillProgress, drillGoal, drills } from '../src/clinic.js';
import { STEP } from '../src/physics.js';
import { begin, ride } from '../src/competition.js';
import { local } from '../src/localize.js';

// Every attempt on the same equipment shares the coach's run-in. Keep a
// pristine launch and make an independent copy before the first air input.
const starts = new Map();
function takeoff(index, board, rate) {
  const key = [index, board, rate].join('/');
  if (!starts.has(key)) {
    const drill = startDrill(index, rate);
    const run = begin(drill.start, false, board);
    while (run.s.grounded && !drill.outcome) {
      ride(run, drillInput(drill, run.s));
      drillCheck(drill, run.s, STEP);
    }
    if (drill.outcome) throw Error('Failed to launch at ' + drill.f.name);
    starts.set(key, { drill, run });
  }
  return structuredClone(starts.get(key));
}

// The HUD waits at least 45 ms of simulation time between paints.
const hudPeriod = batch => Math.ceil(.045 / (STEP * batch)) * batch;

// Press 0 means holding before takeoff. Other presses react to the first
// airborne Hold cue. Sample all offsets between launch and the HUD.
export function followCoach(index, board, rate, press, release, phase = 0, batch = 1) {
  const { drill, run } = takeoff(index, board, rate);
  const { s } = run, { spin, flip, grab } = drill.target;
  const controls = { spin: spin ? 1 : 0, flip: Math.sign(flip || 0), grab };
  const period = hudPeriod(batch);
  const ticks = ms => {
    const t = ms * rate / (1000 * STEP);
    // Single steps round delays up. With a slow display the browser polls
    // once at the start of the next frame, applying the new key state to
    // the entire batch. At 30 Hz a 90 ms reaction can mean just two frames.
    return batch === 1 ? Math.ceil(t) : batch * Math.floor(t / batch);
  };
  const start = press ? phase + ticks(press) : 0;
  let lift = Infinity, cue = null, reversed = false, tick = 0;
  while (!drill.outcome) {
    if (tick % period === phase) {
      const progress = drillProgress(drill, s);
      if (!(progress >= 0 && progress <= 1)) throw Error('Invalid progress ' + progress);
      if (progress >= .98 && cue === null) {
        cue = Math.round(s.airTime * 1000 / rate);
        lift = tick + ticks(release);
      } else if (progress < .98 && cue !== null) reversed = true;
    }
    const held = tick >= start && tick < lift;
    ride(run, drillInput(drill, s, held ? controls : {}));
    drillCheck(drill, s, STEP);
    tick++;
  }
  const { feedback, landing } = drill.outcome;
  return { feedback, grade: landing?.grade, cue, reversed, released: lift < tick };
}

export function coachReport(stress = false) {
  const rows = [], misses = {};
  const presses = stress ? [0, 90, 150, 200, 250, 300, 350] : [0, 90, 250, 350];
  const releases = stress ? [90, 120, 150, 180, 200, 225, 250, 275, 300, 325, 350]
    : [90, 150, 200, 250, 300, 350];
  let attempts = 0, ready = 0, failures = 0, reversed = 0;
  for (const board of [false, true]) for (const rate of [.5, 1]) {
    // A 30 Hz display may take eight ticks to paint the next full-speed
    // instruction. In slow motion it can still refresh after six ticks.
    const batches = stress && rate === 1 ? [1, 4] : [1];
    for (const [index, target] of drills.entries()) {
      const drill = drillGoal(target, local('en', board));
      const row = { gear: board ? 'Board' : 'Skis', rate, drill };
      for (const press of presses) {
        let total = 0, passed = 0;
        for (const release of releases) for (const batch of batches) {
          for (let phase = 0; phase < hudPeriod(batch); phase++) {
            const r = followCoach(index, board, rate, press, release, phase, batch);
            const ok = r.feedback === 'ok' && r.released;
            attempts++;
            total++;
            if (ok) passed++;
            else {
              const why = r.feedback === 'ok' ? 'late cue' : r.feedback;
              misses[why] = (misses[why] || 0) + 1;
            }
            if (r.reversed) reversed++;
            if (!press) {
              ready++;
              if (!ok) failures++;
            }
          }
        }
        row[press ? '+' + press + ' ms' : 'At takeoff'] = passed + '/' + total;
      }
      rows.push(row);
    }
  }
  return { presses, releases, attempts, ready, failures, reversed, misses, rows };
}

if (process.argv[1]?.endsWith('coach-report.mjs')) {
  const report = coachReport(process.argv.includes('--stress'));
  if (process.argv.includes('--json')) console.log(JSON.stringify(report));
  else {
    console.log('Completed the drill after releasing on cue / attempts by delay before holding.');
    console.log('Release delays (ms)', report.releases.join(', '));
    console.table(report.rows);
    console.log(report.ready, 'held at takeoff,', report.failures, 'failed.');
    console.log(report.attempts, 'total attempts,', report.reversed, 'reversed prompts.');
    console.log('All misses including late starts', report.misses);
  }
  if (report.failures || report.reversed) process.exitCode = 1;
}
