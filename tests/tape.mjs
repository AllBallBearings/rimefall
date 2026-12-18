import assert from 'node:assert/strict';
import {GRABS, STEP} from '../src/physics.js';
import {lines} from '../src/course.js';
import {autopilot} from '../src/autopilot.js';
import {begin, ride, result, replay, replayStep, replayRate, replayShot} from '../src/competition.js';
import {SAVE_KEY} from '../src/profile.js';
import {TAPE_KEY,TAPE_VERSION,saveTape,loadTape,tapeInfo} from '../src/tape.js';

const store = new Map([[SAVE_KEY,'settings']]);
const storage = {getItem:key=>store.get(key)??null, setItem:(key,value)=>store.set(key,value)};
assert.equal(tapeInfo(storage), null);
assert.equal(loadTape(storage), null);
assert.notEqual(TAPE_KEY, SAVE_KEY);

function finish(line,board=false) {
  const run = begin(undefined,true,board);
  if (!line.id) {
    // The first record can be empty. Hold it for more than 255 ticks.
    for (let i=0; i<300; i++) ride(run,{});
  }
  while(!run.s.crashed && !run.judge.finished && run.s.t<150)
    ride(run,autopilot(run.s,line));
  assert.ok(run.judge.finished);
  // The judged duration is shorter than the input tape in an actual run.
  for (let i=0; i<174; i++) ride(run,{brake:1});
  return run;
}

const board = finish(lines[2],true);
assert.ok(saveTape(storage,board,'day',1));
assert.deepEqual(loadTape(storage).run,board);
const rideAgain = replay(board);
while(replayStep(rideAgain))assert.equal(rideAgain.playback.s.board,true);
assert.deepEqual(rideAgain.playback.judge,board.judge);

const sizes = [];
let full;
for (const line of lines) {
  const run = finish(line);
  const weather = ['day','dawn','storm'][line.id];
  const r = result(run);
  const kit=line.id+1;
  assert.ok(!saveTape(storage,run,weather,4));
  assert.ok(saveTape(storage,run,weather,kit));
  const text = store.get(TAPE_KEY);
  sizes.push(text.length);
  assert.ok(2*(TAPE_KEY.length+text.length) <= 1024*1024);
  assert.ok(text.length < JSON.stringify(run.tape).length / 2);
  assert.deepEqual(tapeInfo(storage), {
    score:r.score.total, route:r.route, weather, time:r.time,
    ticks:run.tape.length, version:TAPE_VERSION
  });
  const loaded = loadTape(storage);
  assert.deepEqual(loaded, {run,weather,kit,result:r,record:true,unlocks:[],imprints:null});
  assert.equal(store.get(TAPE_KEY), text);
  assert.equal(store.get(SAVE_KEY), 'settings');
  assert.ok(loaded.run.tape.length * STEP > r.time + 1);
  assert.notEqual(loaded.run.tape.at(-1), loaded.run.tape.at(-2));
  // Play through as the real camera director would, including slow motion.
  const live = replay(run), restored = replay(loaded.run);
  while(replayStep(live)) {
    assert.ok(replayStep(restored));
    assert.equal(replayShot(restored), replayShot(live));
    assert.equal(replayRate(restored), replayRate(live));
    if (live.cursor % 240 === 0) assert.deepEqual(restored.playback.s,live.playback.s);
  }
  assert.ok(!replayStep(restored));
  assert.deepEqual(restored.playback.s,run.s);
  assert.deepEqual(restored.playback.judge,run.judge);
  full=run;
}

// Even when two inputs have the same effect, the codec must retain the
// original fields and component values, including signed zero and subnormals.
for (const grab of GRABS) {
  ride(full,{steer:Number.MIN_VALUE, lean:-.6430193351351111, brake:.3,
    jump:true, spin:-0, flip:1, grab});
  ride(full,{steer:-1, lean:-Number.MIN_VALUE, brake:-0, jump:false,
    spin:Math.PI/4, flip:undefined, grab:''});
  ride(full,{});
}
assert.ok(saveTape(storage,full,'storm'));
assert.deepEqual(loadTape(storage).run,full);
const intact=store.get(TAPE_KEY);
const damaged = value=>({getItem:()=>value});
const version = JSON.parse(intact);
version.header.version++;
const future = JSON.parse(intact);
future.header.physics++;
const bit = JSON.parse(intact);
bit.data = (bit.data[0]==='A'?'B':'A') + bit.data.slice(1);
for(const data of [null, 'null', '[]', '{}', '{truncated', intact.slice(0,-1),
  JSON.stringify(version), JSON.stringify(future), JSON.stringify(bit), 'a'.repeat(525000)]){
  assert.equal(tapeInfo(damaged(data)), null);
  assert.equal(loadTape(damaged(data)), null);
}

// Incompatible physics can leave the bytes intact but alter the actual
// descent. A syntactically valid record cannot override the fresh simulation.
const stale = {...full,s:{...full.s,x:full.s.x+.001}};
let old;
assert.ok(saveTape({setItem:(_,value)=>old=value},stale,'day'));
assert.ok(tapeInfo(damaged(old)));
assert.equal(loadTape(damaged(old)), null);

const locked = () => {throw new Error('Storage unavailable');};
assert.equal(saveTape({setItem:locked},full,'day'),false);
assert.equal(tapeInfo({getItem:locked}),null);
assert.equal(loadTape({getItem:locked}),null);
assert.equal(saveTape(storage,full,'unknown'),false);
assert.equal(saveTape(storage,begin(),'day'),false);
assert.equal(saveTape(storage,{...full,tape:null},'day'),false);
assert.equal(saveTape(storage,{...full,start:[0,1,0,0]},'day'),false);
for(const invalid of [null,{lean:NaN},{brake:-1},{spin:Infinity},{steer:1.001},
  {grab:'invalid'},{jump:'yes'},{futureInput:0}]){
  const tape=[...full.tape];
  tape[0]=invalid;
  assert.equal(saveTape(storage,{...full,tape},'day'),false);
}
// Bound both decoding work and storage use. This synthetic signal changes
// all five analog channels independently at every simulation step.
const dense = Array.from({length:11000},(_,i)=>{
  const u=(i+1)/12000;
  return {steer:u,lean:-u,brake:u/2,spin:u/3,flip:-u/4};
});
for(const tape of [dense,new Array(36001).fill({})]){
  const run={...full,s:{...full.s,t:tape.length*STEP},tape};
  assert.equal(saveTape(storage,run,'day'),false);
}
assert.equal(store.get(TAPE_KEY),intact);
console.log('Exact saved replays, post-finish input, invalid data and storage limits passed (' +
  sizes.join(', ') + ' characters).');
