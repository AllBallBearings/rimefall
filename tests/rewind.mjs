import assert from 'node:assert/strict';
import {rewind,canRewind} from '../src/rewind.js';
import {STEP} from '../src/physics.js';
import {lines} from '../src/course.js';
import {autopilot} from '../src/autopilot.js';
import {begin,ride,result,replay,replayStep} from '../src/competition.js';
import {updateProgress,sheetFor} from '../src/progress.js';
import {newProfile,personalBest} from '../src/profile.js';

for(const board of [false,true]){
  const run=begin(undefined,true,board);
  const input=()=>autopilot(run.s,lines[2]);
  const at=seconds=>Math.round(seconds/STEP);
  const skip=t=>{while(run.tape.length<at(t))ride(run,input());};
  skip(50.2);
  assert.ok(!run.s.grounded);
  const jump=structuredClone(run.s);
  skip(54.5);
  const original=structuredClone(run);
  const world={
    steps:0,reset(){this.steps=0;},tick(){this.steps++;}
  };
  const a={mode:'comp',view:'run',run};
  assert.ok(!canRewind(a));
  a.mode='free';
  assert.ok(canRewind(a));
  const r=rewind(run,world);
  r.seek(5);r.seek(52);r.seek(50.2);
  assert.deepEqual(r.playback.s,jump);
  assert.equal(world.steps,at(50.2));
  assert.deepEqual(run,original);
  r.cancel();
  assert.deepEqual(r.playback.s,run.s);
  assert.equal(world.steps,run.tape.length);

  const trial=rewind(run,world);
  trial.seek(50.2);
  const retry=trial.resume();
  const prefix=run.tape.slice(0,at(50.2));
  assert.deepEqual(retry.tape,prefix);
  const profile=newProfile();
  while(retry.s.t<94&&!retry.s.crashed&&!retry.judge.finished){
    const old=retry.judge.moments.length;
    ride(retry,autopilot(retry.s,lines[2]));
    if(retry.judge.moments.length>old||retry.judge.finished)updateProgress(profile,retry,old);
  }
  assert.ok(retry.judge.finished);
  assert.ok(result(retry).section);
  assert.ok(!personalBest(profile,result(retry)).record);
  assert.ok(!sheetFor(profile,board).linked.length);
  assert.ok(sheetFor(profile,board).ridden.length);
  const play=replay(retry);
  while(replayStep(play)){}
  assert.deepEqual(play.playback.s,retry.s);
  assert.deepEqual(play.playback.judge,retry.judge);
  assert.deepEqual(run,original);

  const slide=begin([-19.858,320,21,.18729],true,board);
  while(slide.s.t<1.2)ride(slide,{steer:-.24});
  while(slide.tape.length<at(3))ride(slide,{brake:1});
  const falling=structuredClone(slide.s);
  assert.ok(falling.sluff.length);
  for(let i=0;i<100;i++)ride(slide,{brake:1});
  const wave=rewind(slide,world);
  wave.seek(3);
  assert.deepEqual(wave.playback.s,falling);
  wave.seek(-1);
  assert.equal(wave.playback.s.t,0);
}
console.log('Rewind preview, cancel, midair takeover, active sluff, replay and record exclusion passed.');
