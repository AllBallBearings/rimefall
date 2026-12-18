// node tools/keyboard-report.mjs [--stress] [--json]
// Repeatable binary key presses at the game's fixed rate. This measures
// simulated motion. Display and input-device latency are extra.
// --stress samples more timing offsets, delayed steering and lip clearance.
// --json writes the tables and experiment conditions to standard output.
import { STEP, createState, step } from '../src/physics.js';
import { begin, result, ride, setupFor } from '../src/competition.js';
import { features, lines, lineX, lineHeading } from '../src/course.js';
import { scorecard } from '../src/judge.js';
import { FINISH } from '../src/terrain.js';
import { stream } from '../src/noise.js';

const stress = process.argv.includes('--stress');
const tables = [];
const report = (title, conditions, rows) => tables.push({title, conditions, rows});
const ticks = seconds => Math.round(seconds / STEP);
const ms = n => Math.round(n * STEP * 1000);
const round = (v, n = 2) => Number(v.toFixed(n));
const degrees = r => round(r * 180 / Math.PI, 1);
const { abs, min, max, hypot } = Math;

function hold(s, input, count) {
  for (let k = 0; k < count && !s.crashed; k++) step(s, input);
  return s;
}

// Similar grades on four actual snow patches. Report a change of surface
// if later terrain editing moves an edge through any of the test areas.
const patches = [[-136,340],[46,464],[-80,152],[0,18]];
function grip([x, d], velocity, seconds) {
  const start = () => createState(x, d, velocity);
  const base = start(), fast = start(), arc = start(), tuck = start();
  const {surface:startSurface, pitch:initialPitch} = base;
  let edge, heading, switched, length = 0, stayed = true;
  for (let i = 1; i <= ticks(seconds); i++) {
    const {x, d} = arc;
    step(base);
    step(fast, {lean:1});
    step(arc, {steer:1});
    step(tuck, {steer:1, lean:1});
    length += hypot(arc.x - x, arc.d - d);
    if ([base, fast, arc, tuck].some(s => !s.grounded || s.surface !== startSurface)) stayed = false;
    if (arc.edge >= .9) edge ??= ms(i);
    if (arc.heading >= Math.PI / 18) heading ??= ms(i);
  }
  const yaw = arc.heading, speed = arc.speed;
  for (let i = 1; i <= ticks(.5); i++) {
    step(arc, {steer:-1});
    if (arc.edge <= 0) { switched = ms(i); break; }
  }
  return {snow:startSurface, velocity, holdMs:ms(ticks(seconds)), pitch:degrees(-initialPitch), stayed,
    edge90ms:edge ?? '-', yaw10ms:heading ?? '-', reverseMs:switched ?? '-',
    radius:round(length / yaw, 1), yawD:degrees(yaw), yawWD:degrees(tuck.heading),
    coast:round(base.speed), W:round(fast.speed), D:round(speed), WD:round(tuck.speed)};
}

function turn(velocity, duration) {
  const run = begin([-30,250,velocity,0], false), {s, judge} = run;
  const n = ticks(duration);
  let x, yaw, peak = 0, release;
  for (let i = 0; i < n + ticks(.5); i++) {
    ride(run, {steer:+(i < n)});
    peak = max(peak, s.heading);
    if (i === n - 1) { x = s.x; yaw = s.heading; }
    if (i >= n && s.edge < .1) release ??= ms(i - n + 1);
  }
  return {velocity, pressMs:ms(n), yawAtUp:degrees(yaw), peak:degrees(peak),
    afterHalfSec:degrees(s.heading), xAtUp:round(x + 30), xAfter:round(s.x + 30),
    edgeOffMs:release, scoredTurns:judge.turns};
}

function skid(duration, steer) {
  const run = begin([-30,250,20,0], false), {s, judge} = run;
  const n = ticks(duration);
  let skid = 0, recovery, slowest = 20, atUp, sluff;
  for (let i = 0; i < n + ticks(1.5) && !s.crashed; i++) {
    ride(run, i < n ? {brake:1, steer} : {});
    slowest = min(slowest, s.speed);
    skid = max(skid, abs(s.skid));
    if (i === n - 1) atUp = round(s.speed);
    if (i >= n && abs(s.skid) < .1 && s.brake < .1) recovery ??= ms(i - n + 1);
    if (s.events.some(e => e.type === 'sluff')) sluff ??= round(s.t);
  }
  // Equal progress in both scorecards isolates measured penalties from
  // the points that accrue just by skiing farther in the observation time.
  const j = {...judge, start:0, d:FINISH, crashed:false};
  const loss = omitted => round(scorecard({...j, ...omitted}).total - scorecard(j).total, 1);
  return {keys:steer ? 'S+D' : 'S', duration, maxSkid:degrees(skid), speedAtUp:atUp,
    slowest:round(slowest), gripMs:recovery, exit:round(s.speed), slipSec:round(j.slips),
    slipLoss:loss({slips:0}), handlingLoss:loss({slips:0, stalls:0, slow:0, shaky:0, sluffs:0, sluffLoss:0}),
    sluffAt:sluff ?? '-', result:s.reason || 'ok'};
}

function link(duration, gap) {
  const run = begin([-30,250,20,0],false);
  const period = ticks(duration) + ticks(gap);
  let left = run.s.x, right = left;
  for (let i = 0; i < period * 8 && !run.s.crashed; i++) {
    const direction = Math.floor(i / period) % 2 ? -1 : 1;
    const s = ride(run, {steer:i % period < ticks(duration) ? direction : 0});
    left = min(left, s.x);
    right = max(right, s.x);
  }
  return {holdMs:ms(ticks(duration)), gapMs:ms(ticks(gap)), turns:run.judge.turns,
    linked:run.judge.linked, spread:round(right-left), exit:round(run.s.speed),
    result:run.s.reason || 'ok'};
}

function straightRun(keys, input) {
  const run = begin(undefined,false);
  while (!run.s.crashed && !run.judge.finished && run.s.t < 140) ride(run,input);
  const r = result(run);
  return {keys, time:round(r.time), peak:round(r.peak), features:r.features.length, heavy:r.heavy,
    backSeat:r.backseat, score:r.score.total, result:r.dnf ? r.reason || 'timeout' : 'finish'};
}

report('Leaving the gate without steering',
  'Keys held for the entire competition descent. Peak speed includes flight.',
  [straightRun('none',{}), straightRun('W',{lean:1}), straightRun('X',{lean:-1}),
    straightRun('Space',{jump:true}), straightRun('W+Space',{lean:1,jump:true})]);
report('Grip and acceleration',
  'Coast, W, D and W+D held separately. Yaw and plan radius use the whole hold. ' +
  'Edge90 and yaw10 measure D to 90% edge and 10 degrees. Reverse measures D to A until the edge changes sides.',
  [[20,.9],[28,.65]].flatMap(([v,t]) => patches.map(p => grip(p,v,t))));
report('Single powder turn',
  'Hold D, release, then coast for 500 ms. Yaw in degrees, lateral displacement in metres. ' +
  'Scored turns use the competition judge.',
  [15,20,25].flatMap(v => [.10,.20,.30,.40,.60,.90].map(time => turn(v,time))));
report('Linking turns',
  'Start at 20 m/s. Eight alternating D and A presses. Spread is total lateral range in metres.',
  [0,.15].flatMap(gap => [.2,.3,.4,.5,.7].map(time => link(time,gap))));
report('Slashing and stopping',
  'Start at 20 m/s in powder. Release all keys for 1.5 s. Grip is time from release to brake below .1 and skid below .1 rad. ' +
  'Losses compare full-distance scorecards with and without the measured skid alone or all skid, stall, slow, wobble and sluff penalties.',
  [0,1].flatMap(direction => [.15,.35,.6,1,1.5,2.2].map(t => skid(t,direction))));

const first = lines[0].features[0], high = lines[2].features[5];
const gate = {name:'Gate', feature:first, start:[0,0,0,0]};
const practice = {name:'Practice', feature:high, start:setupFor(high)};
function centre(speed = 20, feature = high) {
  const d = feature.d - 15;
  return {name:'Centre', feature,
    start:[lineX(feature.route,d), d, speed, lineHeading(feature.route,d)]};
}

// Save the first airborne tick of the largest flight so every timing
// experiment for that takeoff starts with the same approach and velocity.
function flight(approach, release = null, duration = .55) {
  const {start, feature, name} = approach;
  const s = createState(...start);
  const up = release == null ? 0 : ticks(release);
  const down = max(0, up - ticks(duration));
  let largest, air, distance, hops = 0;
  for (let i = 0; i < ticks(15) && s.d < feature.d + 66 && !s.crashed; i++) {
    if (i === up && up) distance = feature.d - s.d;
    step(s, {jump:i >= down && i < up});
    for (const e of s.events) {
      if (e.type === 'takeoff') air = {pose:structuredClone(s), tick:i + 1};
      if (e.type === 'land') {
        if (e.airTime < .1 && e.fromD >= feature.d - 6 && e.fromD <= feature.d + 2) hops++;
        if (!largest || largest.event.maxHeight < e.maxHeight) largest = {...air, event:e, popped:s._popped};
      }
    }
  }
  if (!largest) return {name, feature, up, down, distance, reason:s.reason || 'ground'};
  return {name, feature, up, down, distance, hops, ...largest,
    remaining:ticks(largest.event.t - largest.pose.t)};
}

function launchRow(f) {
  const {name, feature, event:e, up, down, distance} = f;
  const keys = {name, spaceMs:ms(up - down), release:up ? round(up * STEP,3) : '-',
    beforePin:distance == null ? '-' : round(distance)};
  if (!e) return {...keys, landing:f.reason};
  return {...keys, pop:f.popped, microHops:f.hops, launch:round(e.t - e.airTime,3),
    xOffset:round(e.fromX - feature.x), early:round(feature.d - e.fromD),
    air:round(e.airTime,3), height:round(e.maxHeight), impact:round(e.impact), landing:e.grade};
}

report('Releasing Space',
  'No steering. Gate to Silk Edge, High Court practice start, and a centred approach to High Court 15 m up at 20 m/s. ' +
  'Release is seconds from start. BeforePin and early are metres before the feature at key-up and at takeoff. ' +
  'Positive xOffset is right. Report the biggest air and count separate hops shorter than 100 ms near the lip.',
  [[gate,[null,7.95,8.2,8.45,8.65,8.85,9.05]],
    [practice,[null,3.8,3.95,4.1,4.25,4.4]],
    [centre(),[null,.5,.65,.8,.85,.875,107*STEP,.9,.975,1.1]]]
    .flatMap(([approach, times]) => times.map(t => launchRow(flight(approach,t)))));
report('Jump charge',
  'Same 8.2 s release from the gate. Change only the time holding Space.',
  [STEP,.08,.16,.24,.32,.4,.48,.65].map(t => launchRow(flight(gate,8.2,t))));

// The launch snapshot still contains ski contact history and airborne
// sluff. Repeat any held Space input so late pops use the real grace period.
function move(f, {spin=0, flip=0, delay=0, grab=0, lean=0} = {}) {
  const s = structuredClone(f.pose);
  for (let i = 0; i <= f.remaining + 1 && !s.crashed && !s.grounded; i++) {
    const k = i - delay;
    step(s, {
      jump:f.tick + i >= f.down && f.tick + i < f.up,
      spin:k >= 0 && k < abs(spin) ? Math.sign(spin) : 0,
      flip:k >= 0 && k < abs(flip) ? Math.sign(flip) : 0,
      grab:i < grab ? 'mute' : '',
      lean:i < abs(lean) ? Math.sign(lean) : 0
    });
  }
  if (!s.grounded && !s.crashed) throw Error('Input tape no longer matches flight');
  return s;
}
const silk = flight(gate, 8.2);
const flank = flight(practice);
const popped = flight(centre(), .5);
const straight = flight(centre());
const key = (spin, flip) => spin + '/' + flip;
const complete = e => e && (e.grade === 'stomped' || e.grade === 'heavy');

// Search every possible key-up tick. Keep only the longest continuous
// window per trick so a hole with failed landings is never labelled safe.
function windows(f, axis) {
  const best = new Map(), crashes = [];
  let last, from;
  for (let n = 1; n <= f.remaining; n++) {
    const s = move(f, {spin:axis === 'B' ? 0 : n, flip:axis === 'E' ? 0 : n});
    const e = s.lastLanding;
    if (s.crashed || !complete(e)) {
      if (s.crashed) crashes.push(n);
      last = null; continue;
    }
    const id = key(e.spin,e.flip);
    if (id !== last) { from = n; last = id; }
    if (n - from >= (best.get(id)?.width ?? -1))
      best.set(id, {width:n - from, label:ms(from) + '-' + ms(n)});
  }
  return {best, crashes};
}
function cue(spin, flip) {
  // Rounded teaching cues, deliberately independent of the physics constants.
  const E = [0,.39,.78,1.16,1.55,1.94,2.33][spin / 180];
  return {spin:ticks(E), flip:ticks(flip / 360)};
}
function matches(state, spin, flip) {
  const e = state.lastLanding;
  return !state.crashed && complete(e) && e.spin === spin && e.flip === flip;
}
function reaction(f, spin, flip) {
  const command = cue(spin,flip);
  for (let delay = 0; delay <= f.remaining; delay++) {
    if (!matches(move(f,{...command,delay}),spin,flip)) return delay ? ms(delay - 1) : '-';
  }
  return ms(f.remaining);
}
const spins = [180,360,540,720,900,1080];
const rotations = [...spins.map(s => [s,0]), [0,360], [0,720],
  ...spins.map(s => [s,360]), ...spins.map(s => [s,720])];
const ranges = [silk,straight,flank,popped].map(f => ({
  E:windows(f,'E'), B:windows(f,'B'), both:windows(f,'both')
}));
const trick = (spin, flip) => [spin || '', flip ? (flip === 720 ? 'double' : 'flip') : '']
  .filter(Boolean).join(' + ');
report('Air key windows in milliseconds',
  'Press on the first airborne tick. Cells give the longest continuous hold producing the exact stomped or heavy result. ' +
  'Combined rows here release E and B together. Silk uses an 8.2 s Space release, centre is natural, practice is natural, pop is centre with .50 s Space release.',
  rotations.map(([spin,flip]) => {
    const axis = spin && flip ? 'both' : spin ? 'E' : 'B';
    const [silk, centre, practice, pop] = ranges.map(r => r[axis].best.get(key(spin,flip))?.label ?? '-');
    return {move:trick(spin,flip), silk, centre, practice, pop};
  }));

// Input error here is explicit and reproducible, not a statistical
// estimate of player success. Each axis jitters independently.
const jitter = stress ? [-9,-6,-3,0,3,6,9] : [-9,0,9];
const delays = stress ? [6,9,12,15,18,21,24,27,30] : [6,12,18,24,30];
function robustness(f, spin, flip) {
  const command = cue(spin,flip);
  let n = 0, exact = 0, falls = 0, back = 0;
  for (const delay of delays) for (const u of spin ? jitter : [0]) for (const v of flip ? jitter : [0]) {
    const s = move(f,{spin:command.spin + u, flip:command.flip + v, delay});
    n++;
    if (s.crashed) falls++;
    else if (s.lastLanding.grade === 'back-seat') back++;
    else if (matches(s,spin,flip)) exact++;
  }
  const percent = v => Math.round(100 * v / n);
  return {n, exact:percent(exact), backSeat:percent(back), other:percent(n - exact - falls - back), fall:percent(falls)};
}
report('High Court with separate release cues',
  'Centred 20 m/s pop. Press both axes together after launch and release separately. Start limit is the last continuous delay yielding a stomp or heavy at cue holds. ' +
  'Percentages sample 50-250 ms start delay and up to 75 ms hold error on each key.',
  rotations.map(([spin,flip]) => {
    const c = cue(spin,flip);
    return {move:trick(spin,flip), Ems:ms(c.spin), Bms:ms(c.flip), startLimitMs:reaction(popped,spin,flip),
      ...robustness(popped,spin,flip)};
  }));

function spans(values) {
  const blocks = [];
  for (const n of values) {
    const last = blocks.at(-1);
    if (last && last[1] === n - 1) last[1] = n;
    else blocks.push([n,n]);
  }
  return blocks.map(([a,b]) => a === b ? ms(a) : ms(a) + '-' + ms(b)).join(', ') || '-';
}
report('Timing traps',
  'Crash intervals in milliseconds. In the first test press at takeoff and vary hold duration. ' +
  'In the second, vary the first press from 0 to 350 ms late and hold through touchdown.',
  [silk,straight,flank,popped].flatMap((f,i) => ['E','B','both'].map(axis => {
    const crashes = [];
    for (let delay = 0; delay <= ticks(.35); delay++) {
      const moveState = move(f, {delay, spin:axis === 'B' ? 0 : f.remaining, flip:axis === 'E' ? 0 : f.remaining});
      if (moveState.crashed) crashes.push(delay);
    }
    return {launch:['Silk','Centre','Practice','Pop'][i], keys:axis,
      holdMs:spans(ranges[i][axis].crashes), delayMs:spans(crashes)};
  })));

// Here rotations are timed to the Space key-up, not to a detected jump.
// This catches early lift and small false starts on the edge of a cliff.
function blindAttempt(approach, up, delay, spin, flip) {
  const command = cue(spin,flip);
  const s = createState(...approach.start);
  let largest;
  for (let i = 0; i < up + ticks(4) && !s.crashed; i++) {
    const t = i - up - delay;
    step(s, {
      jump:i >= up - ticks(.55) && i < up,
      spin:+(t >= 0 && t < command.spin),
      flip:+(t >= 0 && t < command.flip)
    });
    for (const e of s.events) if (e.type === 'land' && (!largest || e.maxHeight > largest.maxHeight))
      largest = e;
    if (s.grounded && t > max(command.spin,command.flip) && largest && s.d > approach.feature.d + 5) break;
  }
  return {crash:s.crashed, air:largest?.airTime || 0,
    exact:!s.crashed && complete(largest) && largest.spin === spin && largest.flip === flip};
}
function popSensitivity(approach, time, spin, flip) {
  let n = 0, correct = 0, falls = 0, shortest = Infinity, longest = 0;
  for (let offset = -9; offset <= 9; offset += stress ? 1 : 3) {
    for (let delay = 0; delay <= 18; delay += stress ? 2 : 6) {
      const trial = blindAttempt(approach,ticks(time) + offset,delay,spin,flip);
      n++;
      if (trial.crash) falls++;
      if (trial.exact) correct++;
      shortest = min(shortest,trial.air);
      longest = max(longest,trial.air);
    }
  }
  return {name:approach.name, release:time, move:trick(spin,flip),
    minAir:round(shortest), maxAir:round(longest), n, exact:Math.round(100*correct/n), fall:Math.round(100*falls/n)};
}
report('Timing the trick to Space key-up',
  'Hold Space up to .55 s. Vary key-up by +/-75 ms, start the rounded E/B cues 0-150 ms after key-up. ' +
  'Exact and fall are percentages. An early natural takeoff can leave less time than the full air duration.',
  [[gate,8.2,360,360],[gate,8.65,360,360],[gate,8.9,360,0],[gate,9.05,360,0],
    [practice,3.8,1080,0],[practice,3.95,1080,0],[practice,4.1,1080,0],[practice,4.35,1080,0],
    ...[.5,.65,.8,.85,.9,1.05].map(t => [centre(),t,1080,0]),
    [centre(),.85,720,0],[centre(),.85,900,0],[centre(),.85,360,360]]
    .map(args => popSensitivity(...args)));

function balance(label, command, recovery = 0) {
  const s = move(silk, command), e = s.lastLanding;
  const yaw = s.heading, speed = s.speed;
  let steady = s.wobble < .1 ? 0 : null, after;
  for (let i = 1; i <= ticks(3.5) && !s.crashed; i++) {
    step(s,{steer:+(i <= ticks(.35)), lean:recovery});
    if (s.wobble < .1) steady ??= ms(i);
    if (i === ticks(.5)) after = degrees(s.heading - yaw);
  }
  return {keys:label, trick:e.trick || '-', grade:e.grade, switch:e.switch, exit:round(speed),
    yawAfterMs500:after ?? '-', steadyMs:steady ?? '-', reason:s.reason || '-'};
}
report('Switch and balance on Silk Edge',
  'After touchdown hold D for 350 ms. Steady means wobble below .1. X and W are held during flight only unless specified.',
  [balance('straight',{}),balance('E .39',cue(180,0)),balance('Q .39',{spin:-ticks(.39)}),
    balance('E .78',cue(360,0)),balance('F 1',{flip:-ticks(1)}),balance('B 1',cue(0,360)),
    balance('W',{lean:silk.remaining}),balance('X',{lean:-silk.remaining}),
    balance('X then W',{lean:-silk.remaining},1),balance('X held',{lean:-silk.remaining},-1)]);
report('Opening out before the landing',
  'At Silk Edge hold Z, W or X from takeoff until the listed time before touchdown. Z grabs mute.',
  [0,3,6,8,9,12,15,16,18,24].map(lead => {
    const n = silk.remaining - lead;
    const grade = command => move(silk,command).lastLanding.grade;
    return {leadMs:ms(lead), Z:grade({grab:n}), W:grade({lean:n}), X:grade({lean:-n})};
  }));

function secondAir(firstSpin, nextSpin) {
  const s = move(silk,cue(firstSpin,0));
  const firstSwitch = s.switch;
  hold(s,{},ticks(.3));
  hold(s,{jump:true},ticks(.5));
  const speed = round(s.speed), firstLanding = s.lastLanding;
  const spinTicks = cue(nextSpin,0).spin;
  for (let i = 0; i < ticks(3) && !s.crashed && s.lastLanding === firstLanding; i++)
    step(s,{spin:+(i < spinTicks)});
  const e = s.lastLanding === firstLanding ? null : s.lastLanding;
  return {firstSpin, firstSwitch, speed, nextSpin, landed:e?.spin ?? '-', finalSwitch:s.switch,
    grade:s.reason || e?.grade || 'ground'};
}
report('Two jumps in sequence',
  'After the first landing on Silk Edge coast for .30 s, then hold Space .50 s and pop. ' +
  'Speed is measured just before the second takeoff.',
  [0,180].flatMap(spin => [0,180,360].map(next => secondAir(spin,next))));

// This controller periodically observes the bearing to one point ahead
// and presses A or D until the next command. It gets no future slope,
// grip, obstacle or air prediction. The routes themselves are known.
function follow(line, mode, seed) {
  const run = begin(undefined,false), s = run.s, random = stream(671 * seed + 9011);
  const slow = mode === 'late';
  let review = 0, pending, keys = {};
  while (!s.crashed && !run.judge.finished && s.t < 145) {
    if (pending && s.t >= pending.at) { keys = pending.input; pending = null; }
    if (s.t >= review) {
      const distance = 25 * (.85 + random() * .3);
      const error = (random() + random() + random() - 1.5) * (slow ? .18 : .108);
      const angle = Math.atan2(lineX(line,s.d + distance) - s.x,distance) - s.heading + error;
      const input = {
        steer:abs(angle) > .125 ? Math.sign(angle) : 0,
        lean:+(mode === 'W' || mode === 'lift W' && s.grounded),
        brake:+(mode === 'brake' && s.speed > 24)
      };
      pending = {at:s.t + (slow ? .21 : .15) * (.84 + .32 * random()), input};
      review = s.t + (slow ? .30 : .22) * (.8 + .4 * random());
    }
    ride(run,keys);
  }
  return result(run);
}

function trials(line, mode) {
  const runs = Array.from({length:20},(_,i) => follow(line,mode,i));
  const completed = runs.filter(r => !r.dnf);
  const median = field => {
    const values = completed.map(field).sort((a,b) => a-b);
    const n = values.length;
    return n ? round((values[(n-1)>>1] + values[n>>1]) / 2,1) : '-';
  };
  return {line:line.name, keys:mode, runs:runs.length, finish:completed.length,
    allFeatures:completed.filter(r => line.features.every(f => r.features.includes(f.id))).length,
    time:median(r => r.time), heavy:median(r => r.heavy), score:median(r => r.score.total),
    rock:runs.filter(r => r.reason === 'rock').length, impact:runs.filter(r => r.reason === 'impact').length};
}
if (stress) report('Delayed keyboard guidance',
  'Follow a known line with sampled binary steering. Decisions about every 220 ms with 150 ms delay and about 3 degrees noise. ' +
  'Late uses 300 ms, 210 ms and 5 degrees. Lift W responds to observed air. Brake presses S above 24 m/s. ' +
  'Time, heavy landings and score are medians of finishers.',
  lines.flatMap(line => ['coast','W','lift W','brake','late'].map(mode => trials(line,mode))));

// Inspect the *first* landing, even when a second takeoff and longer
// flight follow a few ticks later. Such a hop can consume the pop and
// clear the player's grab or rotation before the actual jump.
function lipClearance(feature) {
  const counts = {n:0, hops:0, stomped:0, heavy:0, backSeat:0, crash:0, noContact:0};
  let shortest = Infinity, longest = 0;
  for (const speed of [13,16,20,24,27]) {
    const {start} = centre(speed,feature);
    for (let i = 0; i <= 36; i++) {
      const s = createState(...start), release = feature.d - i * .125;
      while (!s.crashed && !s.lastLanding && s.t < 5) step(s,{jump:s.d < release});
      const e = s.lastLanding;
      counts.n++;
      if (e) {
        shortest = min(shortest,e.airTime);
        longest = max(longest,e.airTime);
      }
      if (s.crashed) counts.crash++;
      else if (!e) counts.noContact++;
      else if (e.airTime < .1) counts.hops++;
      else if (e.grade === 'back-seat') counts.backSeat++;
      else counts[e.grade]++;
    }
  }
  return {feature:feature.name, ...counts, minAir:longest ? round(shortest,3) : '-', maxAir:round(longest,3)};
}
if (stress) report('First contact after a pop',
  'Start 15 m above each lip at 13, 16, 20, 24 or 27 m/s. Hold Space from the start. ' +
  'Release at the pin or up to 4.5 m early, in .125 m steps. Count first flights under 100 ms as hops. ' +
  'NoContact means no landing within five seconds. Natural takeoffs before release still count.',
  features.filter(f => f.drop).map(lipClearance));

if (process.argv.includes('--json')) console.log(JSON.stringify(tables));
else {
  console.log('Binary keyboard inputs at ' + ticks(1) + ' Hz. Metres, seconds, m/s and degrees unless labelled.');
  for (const {title, conditions, rows} of tables) {
    console.log('\n' + title + '\n' + conditions);
    console.table(rows);
  }
}
