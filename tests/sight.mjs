import assert from 'node:assert/strict';
import {begin,ride} from '../src/competition.js';
import {lines} from '../src/course.js';
import {autopilot} from '../src/autopilot.js';
import {visibleAcross} from '../src/sight.js';
let checked=0;
for(const l of lines){
  const run=begin(undefined,false);
  for(let i=1;!run.judge.finished&&i<14400;i++){
    const s=ride(run,autopilot(run.s,l));
    if(i%12)continue;
    assert(visibleAcross(s),`Long lens occluded on ${l.name} at ${s.t.toFixed(1)}s`);
    checked++;
  }
}
console.log(checked,'long lens sight lines clear of terrain along the three suggested routes.');
