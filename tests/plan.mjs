import assert from 'node:assert/strict';
import {drawnLine,addPin,cleanPins,maxPins,startSurvey,snowHit} from '../src/plan.js';
import {lines,features,lineX} from '../src/course.js';
import {height} from '../src/terrain.js';
import {newProfile,loadProfile,saveProfile} from '../src/profile.js';

const pinsFor=ids=>ids.map(id=>{
  const f=features.find(f=>f.id===id);
  return [f.x,f.d];
});
const picked=pinsFor(['2-0','2-1','2-2','0-3','0-4','0-5','0-6']);
const slopes=features.map(f=>f.slope);
for(const board of [false,true]){
  const variants=[...lines.map(l=>l.features.map(f=>[f.x,f.d])),picked];
  for(const pins of variants){
    const sketch=drawnLine(cleanPins(pins.slice().reverse()));
    const scout=startSurvey(sketch,board);
    let trial=null;
    for(let j=0;j<44&&!trial;j++)trial=scout.advance(500);
    assert.ok(trial?.ok);
    assert.ok(trial.hits.every(Boolean));
    for(const [x,d] of pins)assert.equal(lineX(sketch,d),x);
  }
}
const detour=drawnLine(addPin(picked,-193,553));
const collision=startSurvey(detour,false).advance(18000);
assert.ok(!collision.ok&&collision.hits.includes(false));
assert.deepEqual(features.map(f=>f.slope),slopes);

const edited=addPin(addPin(picked,31.3,494.6),100,544);
assert.equal(addPin(picked,240,1040),picked,'open finish is uphill of this mark');
assert.deepEqual(addPin([],24,1040),[[24,1040]],'the corral is still downhill');
assert.deepEqual(edited.slice(3,5),[[31,495],[100,544]]);
const profile=newProfile();
profile.pins=edited;
let saved;
const storage={getItem:()=>saved,setItem:(key,value)=>saved=value};
assert.ok(saveProfile(profile,storage));
assert.deepEqual(loadProfile(storage),profile);
assert.deepEqual(cleanPins([[32,null],[Infinity,23],[5,456],[8,450],[-555,41],{},[2,0],9,[45,1081]]),[[8,450]]);
let pins=[];
for(let i=0;i<26;i++)pins=addPin(pins,i*15,30+i*30);
assert.equal(pins.length,maxPins);
assert.equal(new Set(pins.map(p=>p[1])).size,maxPins);
const eye={x:-655,y:-282,z:-2995};
for(const [x,d] of [[0,288],[-25,922],[114,223],[44,490],[18,635],[-39,805],[93,596]]){
  const hit=snowHit(eye,{x:x-eye.x,y:height(x,d)-eye.y,z:-d-eye.z});
  assert.deepEqual(hit,{x,d});
}
assert.equal(snowHit(eye,{x:0,y:1,z:0}),undefined);
console.log('Map projection, edits, saves, drawn routes in both disciplines and a missed traverse passed.');
