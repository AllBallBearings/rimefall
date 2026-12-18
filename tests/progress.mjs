import assert from 'node:assert/strict';
import {lines,features} from '../src/course.js';
import {autopilot,predictLanding} from '../src/autopilot.js';
import {ride,begin,setupFor} from '../src/competition.js';
import {loadProfile,newProfile,saveProfile} from '../src/profile.js';
import {sheetFor,moves,updateProgress} from '../src/progress.js';
import {GRABS} from '../src/physics.js';

const profile=newProfile();
function observe(run,command){
  const old=run.judge.moments.length;
  ride(run,command);
  if(run.judge.moments.length!==old||run.judge.finished)updateProgress(profile,run,old);
}

for(const board of [false,true]){
  const sheet=sheetFor(profile,board);
  assert.deepEqual(sheet,{ridden:[],landed:[],linked:[],height:0});
  // Exercise every stamp with real, graded air rather than hand-built events.
  const pillow=features.find(f=>f.id==='2-4');
  for(const id of moves){
    const run=begin(setupFor(pillow),false,board);
    for(let i=0;i<950&&!run.s.crashed;i++){
      const s=run.s;
      const input=autopilot(s,lines[2],{speed:20,tricks:false});
      input.jump=s.d>pillow.d-28&&s.d<pillow.d-11;
      if(!s.grounded){
        const spin=id==='combo'?360:+id||0;
        input.spin=s.airTime<spin/464?1:0;
        if(id==='Front flip'||id==='Backflip'||id==='combo')input.flip=s.airTime<1?id==='Front flip'?-1:1:0;
        if(GRABS.includes(id)&&predictLanding(s).time>.35)input.grab=id;
      }
      observe(run,input);
      if(s.lastLanding?.airTime>1.1)break;
    }
    assert.ok(sheet.landed.includes(id),id+' '+run.s.lastLanding?.trick+' '+run.s.lastLanding?.grade);
    assert(!updateProgress(profile,run,0),'No duplicate credit');
  }
  assert.deepEqual(sheet.landed,moves);
  assert.deepEqual(sheet.linked,[],'No link from section practice');
  assert(sheet.height>8);
  for(const line of lines){
    const run=begin(undefined,false,board);
    while(!run.judge.finished&&!run.s.crashed&&run.s.t<125)observe(run,autopilot(run.s,line));
    assert.equal(run.newLine,line.id);
  }
  assert.deepEqual(sheet.ridden,features.map(f=>f.id));
  assert.deepEqual(sheet.linked,[0,1,2]);
}
const storage={getItem(){return this.data;},setItem(k,v){this.data=v;}};
saveProfile(profile,storage);
assert.deepEqual(loadProfile(storage),profile);
storage.data=JSON.stringify({version:1,disciplines:{skis:{
  ridden:[null,'0-0','0-0','garbage'],landed:false,linked:[-1,3,4,0],height:1e9}}});
assert.deepEqual(loadProfile(storage).disciplines.skis,{ridden:['0-0'],landed:[],linked:[0],height:0});
console.log('Both disciplines verified 23 features, 16 clean moves, 3 linked runs and saved progress.');
