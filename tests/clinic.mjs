import assert from 'node:assert/strict';
import {drills,startDrill,drillInput,drillCheck,drillProgress} from '../src/clinic.js';
import {begin,ride} from '../src/competition.js';
import {STEP} from '../src/physics.js';
import {newProfile,loadProfile,saveProfile} from '../src/profile.js';
import {predictLanding} from '../src/autopilot.js';

const p=newProfile();
for(let index=0;index<drills.length;index++){
  for(const board of [false,true])for(const demo of [false,true]){
    const task=startDrill(index);
    const run=begin(task.start,false,board);
    let done=false;
    for(let i=0;i<1600&&!done;i++){
      const s=ride(run,drillInput(task,run.s,{},demo));
      const signal=drillCheck(task,s,STEP);
      const progress=drillProgress(task,s);
      assert(progress>=0&&progress<=1);
      if(signal==='pass')p.drills|=1<<index;
      if(signal==='show')done=true;
    }
    assert(done);
    assert.equal(task.outcome.success,demo,'Air exercise '+index+' '+task.outcome.feedback);
    const e=task.outcome.landing;
    if(demo)console.log(board?'Board':'Skis',board&&index===0?'Indy':e.trick,'after',e.airTime.toFixed(2)+'s at',task.f.name);
  }
}
const storage={getItem(){return this.data;},setItem(k,v){this.data=v;}};
assert.equal(p.drills,31);
saveProfile(p,storage);
assert.deepEqual(loadProfile(storage),p);

// A late release in the coyote window should invalidate an earlier forecast.
const run=begin([177,662,19,0],false);
while(run.s.grounded&&!run.s.crashed&&run.s.t<4)ride(run,{jump:true});
const a=predictLanding(run.s);
assert(a);
ride(run,{jump:false});
const b=predictLanding(run.s);
assert(b&&b.time>a.time+.2,'Forecast should update when pop changes trajectory');
const target=run.s.t+b.time;
while(!run.s.grounded&&!run.s.crashed&&run.s.t<7)ride(run,{});
assert(Math.abs(run.s.t-target)<STEP*1.1);
