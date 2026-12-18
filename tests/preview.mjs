import assert from 'node:assert/strict';
import {previewRun,previewInputs} from '../src/preview.js';
import {replay,replayStep,result} from '../src/competition.js';
import {lines} from '../src/course.js';
import {drawnLine,startSurvey} from '../src/plan.js';
import {local} from '../src/localize.js';
import {runLog} from '../src/runlog.js';

for(const board of [false,true])for(const line of lines){
  const focus=line.features[4];
  const {run,entry}=previewRun(line,board,focus);
  const r=replay(run);
  assert.ok(run.demo&&run.judge.finished);
  assert.ok(entry>20);
  let seen=0,show=0;
  while(replayStep(r)){
    const {s}=r.playback;
    if(s.t>entry&&s.t<entry+.01)assert.ok(s.d<focus.d-20&&s.d>focus.d-106);
    if(s.t>entry+3.8&&s.t<entry+3.81)assert.ok(Math.abs(s.d-focus.d)<.5);
    if(r.cursor%9)continue;
    const text=previewInputs(r,local('en',board));
    if(text.includes('Crouch'))seen++;
    const zh=previewInputs(r,local('zh',board));
    assert.doesNotMatch(zh,/NaN|undefined|Backflip|Front flip|Spin|Brake/);
    if(zh.includes('旋轉'))show++;
  }
  assert.ok(seen&&show);
  assert.deepEqual(result(r.playback),result(run));
}
for(const pins of [lines[0].features.map(f=>[f.x,f.d]),[[-150,160],[192,401],[-240,480]]]){
  const line=drawnLine(pins);
  const survey=startSurvey(line,false).advance(20000);
  const {run}=previewRun(line,false);
  assert.equal(run.judge.finished,survey.ok);
  assert.equal(run.s.reason,survey.reason);
}
const line=drawnLine([[360,121],[-360,242]]);
const {run}=previewRun(line,false);
assert.equal(run.s.t,startSurvey(line,false).advance(18000).time);
const a={run,line,lastResult:result(run),study:true,points:[],settings:{weather:'day'}};
assert.match(runLog(a,local('en')),/ran out of time/);
assert.match(runLog(a,local('zh')),/時限/);
console.log('Preview entries, control captions, exact playback, custom line surveys and timeout passed.');
