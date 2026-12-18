import assert from 'node:assert/strict';
import { lines } from '../src/course.js';
import { begin, replay, ride } from '../src/competition.js';
import { autopilot } from '../src/autopilot.js';
import { chapters, shotAt } from '../src/director.js';
import { retrace } from '../src/trails.js';
import { STEP } from '../src/physics.js';

let airs=0;
for(const line of lines)for(const speed of [15,19,24]){
  const run=begin();
  while(!run.s.crashed&&!run.judge.finished&&run.s.t<130)
    ride(run,autopilot(run.s,line,{speed}));
  const {points,cuts,duration}=replay(run);
  const {path,pins,distance}=retrace(run);
  assert.equal(path.at(-1).x,run.s.x);
  assert.equal(path.at(-1).d,run.s.d);
  assert.ok(distance>1300&&distance<1950);
  assert.equal(pins.length,points.length);
  assert.ok(pins.every((pin,i)=>Math.abs(pin.t-points[i].t)<=STEP*.5));
  assert.equal(cuts[0].cam,'helmet');
  assert.ok(cuts.at(-1).t<duration);
  const hero=points.find(p=>p.highlight);
  assert.equal(hero.air,run.judge.bestAir);
  assert.equal(shotAt(cuts,hero.t),'pole');
  for(const id of run.judge.features)assert.equal(points.filter(p=>p.id===id).length,1);
  for(const p of points){
    assert.ok(p.rewind>=0&&p.rewind<p.t);
    if(!p.air)continue;
    assert.equal(shotAt(cuts,p.t),shotAt(cuts,p.end),
      line.name+' cut inside air at '+p.t+' at '+speed+' m/s');
    airs++;
  }
}
console.log('Replay chapters and complete shots for '+airs+' airs across nine descents.');

// Improvised entry from a practice checkpoint with no credited feature.
const custom=begin([19,380,13,.5]);
for(let i=0;i<180;i++)ride(custom,{steer:-.48});
const trail=retrace(custom);
assert.equal(trail.path[0].d,380);
assert.equal(trail.path.at(-1).x,custom.s.x);
assert.equal(retrace(custom),trail);
console.log('Actual routes and approach speeds reconstructed from the tape.');
const lip=chapters({judge:{moments:[
  {type:'feature',id:'2-0',t:6.14},
  {type:'land',t:7.4,airTime:.98}
]},s:{}});
assert.equal(lip.length,1);
assert.equal(lip[0].id,'2-0');
assert.equal(lip[0].end,7.4);
assert.ok(Math.abs(lip[0].t-6.42)<.0001);
