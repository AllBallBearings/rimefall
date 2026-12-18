// Fixed-step route report, independent of the browser. Arguments: line index, target m/s, seed, input noise.
import {lines,lineX} from '../src/course.js';
import {createState,step} from '../src/physics.js';
import {autopilot} from '../src/autopilot.js';
import {FINISH} from '../src/terrain.js';
const [id,speed=19,seed=1,noise=0]=process.argv.slice(2).map(Number);
for (const line of id===undefined?lines:[lines[id]]){
  const s=createState();
  const options={speed,seed,noise};
  let index=0,err=0,peak=0,airs=0;
  console.log('\n',line.name);
  console.log('    t       d        x     km/h   event');
  const print=(e,note)=>console.log([e.t,e.d,e.x,e.speed*3.6].map(v=>v.toFixed(2).padStart(7)).join(' '),' ',note);
  while(!s.crashed&&s.d<FINISH&&s.t<160){
    step(s,autopilot(s,line,options));
    err=Math.max(err,Math.abs(lineX(line,s.d)-s.x));
    peak=Math.max(peak,s.speed);
    const f=line.features[index];
    if(f&&s.d>=f.d){print(s,f.name+' | '+s.surface+' | off by '+(s.x-f.x).toFixed(1)+' m');index++;}
    for(const e of s.events){
      if(e.type==='land'&&e.airTime>.25){
        airs++;
        print(e,[e.grade,e.trick||'straight',e.fromD.toFixed(1)+'m takeoff',e.airTime.toFixed(2)+'s',e.maxHeight.toFixed(2)+'m high',e.impact.toFixed(1)+'m/s impact'].join(' | '));
      }
      if(e.type==='crash'||e.type==='sluff')print(e,e.reason||e.type);
    }
  }
  print(s,(s.crashed?'DNF':'end')+' | '+airs+' airs | peak '+(peak*3.6).toFixed(1)+' km/h | max deviation '+err.toFixed(1)+' m');
}
