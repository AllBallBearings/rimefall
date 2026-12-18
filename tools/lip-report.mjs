// Exercise the HUD at its actual 20 Hz. The pilot supplies only steering
// and speed control. Pop inputs respond to the two visible text cues.
import {createState,step,STEP} from '../src/physics.js';
import {lines} from '../src/course.js';
import {autopilot} from '../src/autopilot.js';
import {guideHint,lipPrompt} from '../src/runout.js';

export function rideCues(line, board, speed, down, up, seed=1, noise=0){
  const s=createState(0,0,0,0,board);
  const events=[], options={speed, seed, noise, tricks:false};
  let n=0, press, release, current, jump=false;
  while (!s.crashed&&s.d<1000&&s.t<150){
    if (n%6===0){
      const {next}=guideHint(s,line);
      const cue=lipPrompt(s,next);
      if(cue==='hold'&&!current){
        press=n+Math.round(down/STEP);
        current={name:next.name,speed:s.speed,down,up,board,start:s.t};
        events.push(current);
      }
      if(cue==='release'&&current&&release==null){
        current.flash=s.t;
        release=n+Math.round(up/STEP);
      }
    }
    if(press===n)jump=true;
    if(release===n)jump=false;
    const input=autopilot(s,line,options);
    step(s,{...input,jump});
    if(current){
      if(!s.grounded)current.pop=s._popped;
      if(s.grounded&&s.lastLanding?.t===s.t||s.t-current.start>5){
        if(s.lastLanding?.t===s.t){
          current.air=s.lastLanding.airTime;
          current.grade=s.lastLanding.grade;
        }
        jump=false;
        press=release=current=undefined;
      }
    }
    n++;
  }
  return {events,fail:s.crashed?s.reason:null};
}

if (import.meta.main || process.argv[1]?.endsWith('lip-report.mjs')){
  const data={}, stress=process.argv.includes('--stress');
  let failed=0,total=0;
  for(const board of [false,true])for(const line of lines)
    for(const speed of [15,19,23])for(const down of [.2,.35,.5])
      for(const up of [.15,.22,.29,.36,.43])for(let z=0;z<(stress?6:1);z++){
        const r=rideCues(line,board,speed,down,up,z+1,z?.19:0);
        failed+=+!!r.fail;
        total++;
        for(const e of r.events){
          const d=data[e.name]??={n:0,release:0,pop:0,min:Infinity,max:0,short:0,bad:0};
          d.n++;
          if(e.flash)d.release++;
          if(e.pop)d.pop++;
          if(e.air){
            d.min=Math.min(d.min,Math.round(e.air*1000));
            d.max=Math.max(d.max,Math.round(e.air*1000));
            d.short+=+(e.air<.6);
          }
          if(!e.grade||e.grade==='crash')d.bad++;
        }
      }
  console.log('Two disciplines, 15 / 19 / 23 m/s, 200–500 ms press and 150–430 ms release. Air in ms.');
  console.table(data);
  console.log({total,failed});
}
