import assert from 'node:assert/strict';
import {lines} from '../src/course.js';
import {lipPrompt} from '../src/runout.js';
import {rideCues} from '../tools/lip-report.mjs';

const approaching={x:3,d:68,vx:0,vd:16,grounded:true};
const lip=lines[0].features[0];
assert.equal(lipPrompt(approaching,lip),'hold');
assert.equal(lipPrompt({...approaching,x:40},lip),'');
assert.equal(lipPrompt({...approaching,brake:1},lip),'');
assert.equal(lipPrompt(approaching,{...lip,kind:'cliff'}),'');
assert.equal(lipPrompt({...approaching,d:82,_jump:.5},lip),'release');
let n=0;
for(const board of [false,true])for(const line of lines){
  for(const [speed,down,up] of [[15,.5,.15],[19,.28,.28],[23,.2,.43]]){
    const {events,fail}=rideCues(line,board,speed,down,up);
    assert.equal(fail,null);
    assert.deepEqual(events.map(e=>e.name),line.features.filter(f=>['lip','pillow'].includes(f.kind)).map(f=>f.name));
    for(const e of events){
      assert.ok(e.flash&&e.pop&&e.air>1&&e.grade!=='crash',JSON.stringify(e));
      n++;
    }
  }
}
console.log('Pop prompts on skis and board, '+n+' takeoffs and landings');
