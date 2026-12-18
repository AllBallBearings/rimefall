import assert from 'node:assert/strict';
import {runnels} from '../src/runnels.js';
import {autopilot} from '../src/autopilot.js';
import {createState,step} from '../src/physics.js';
import {lines} from '../src/course.js';

const bed=runnels();
const s=createState();
const flow=()=>{
  step(s,autopilot(s,lines[0],{speed:16}));
  bed.settle(s);
};
for(let tick=0;tick<2890;tick++)flow();
const saved=bed.save(),rider=structuredClone(s);
assert.ok(saved.next>1&&saved.copy.some(v=>v>128));
for(let tick=0;tick<1680;tick++)flow();
const later=bed.save();
assert.ok(later.next>saved.next);
bed.restore(saved);
Object.assign(s,rider);
for(let tick=0;tick<1680;tick++)flow();
assert.deepEqual(bed.save(),later);
const prior=bed.save(true);
assert.equal(prior.next,later.next);
assert.ok(prior.copy.some((n,i)=>n<later.copy[i]));
bed.restore();
assert.equal(bed.count(),0);
// A moving bed straddling four pages must give the same displacement
// on both sides of each seam. Ignore loose packets in flight.
const p={x:0,d:0,y:10,_g:{y:0},age:2,mass:.8,vd:11,radius:2};
bed.settle({t:1,sluff:[p]});
assert.equal(bed.count(),0);
p.y=0;
bed.settle({t:1,sluff:[p]});
const {map,copy}=bed.save();
const stride=98,at=(i,j,a,b)=>copy[(map[i+j*24]*stride+b)*stride+a];
assert.equal(bed.count(),4);
assert.ok(at(11,3,96,96)>0);
for(let i=0;i<stride;i++)for(let k=0;k<=1;k++){
  assert.equal(at(11,3,i,96+k),at(11,4,i,k));
  assert.equal(at(11,3,96+k,i),at(12,3,k,i));
}
console.log('Sluff trails, contact with snow, page seams, checkpoint and carry-over passed.');
