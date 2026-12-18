import assert from 'node:assert/strict';
import {begin,ride,setupFor} from '../src/competition.js';
import {previewRun} from '../src/preview.js';
import {lines} from '../src/course.js';
import {autopilot} from '../src/autopilot.js';

let entries=0;
for(const board of [false,true])for(const line of lines){
  const {places}=previewRun(line,board);
  let previous=-1;
  for(const [,d] of places){
    assert.ok(d>previous);
    previous=d;
  }
  for(const f of line.features){
    const gate=setupFor(f);
    assert.ok(gate[1]<f.d-44);
    const run=begin(gate,false,board);
    const s=run.s;
    assert.notEqual(s.surface,'rock');
    let crossed=0;
    while(s.t<24&&s.d<f.d+63&&!s.crashed){
      ride(run,autopilot(s,line));
      if(!crossed&&s.d>=f.d)crossed=s.t;
    }
    assert.ok(crossed>2.1&&crossed<9.5,f.name+' approach '+crossed.toFixed(2)+' s');
    assert.ok(run.judge.features.includes(f.id),f.name+' not credited');
    assert.ok(!s.crashed&&s.d>=f.d+63,f.name+' did not clear on section start');
    entries++;
  }
}
console.log(entries,'playable section starts reached the selected feature and cleared its exit.');
