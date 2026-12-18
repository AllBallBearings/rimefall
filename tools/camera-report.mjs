// Numerical check for camera whiplash over an entire run. Preserve all
// pitch and roll changes, but exclude deliberate film edits and wipeouts.
import * as T from 'three';
import * as cameras from '../src/cameras.js';
import {autopilot} from '../src/autopilot.js';
import {createState,step,STEP} from '../src/physics.js';
import {FINISH} from '../src/terrain.js';
import {lines} from '../src/course.js';

const opts={distortion:.8, motion:process.argv.includes('--still')?0:1,
  pitch:0,yaw:0,trickCam:process.argv.includes('--rotate')?'rotate':false};
const lens=new T.PerspectiveCamera(95,16/9,.1,35000);
const camerasToTest=['helmet','chase','pole','drone','judges'];
const rad=180/Math.PI;
const output=[];
for(const line of lines){
  const s=createState(0,0,0,0,process.argv.includes('--board'));
  const views=camerasToTest.map(mode=>({mode,angles:[],last:null,sky:0,pitches:[],max:0}));
  let tick=0;
  while(s.d<FINISH&&s.t<135&&!s.crashed){
    step(s,autopilot(s,line),STEP);
    cameras.cameraTick(s,STEP);
    if(++tick%2)continue;
    for(const v of views){
      const {mode}=v;
      cameras.frameCamera(lens,s,mode,opts);
      const pitch=new T.Euler().setFromQuaternion(lens.quaternion,'YXZ').x*rad;
      v.pitches.push(pitch);
      if(pitch+lens.fov*.46>6)v.sky++;
      if(v.last){
        const angle=v.last.angleTo(lens.quaternion)*rad;
        v.angles.push(angle);
        if(angle>v.max){
          v.max=angle;
          v.t=s.t;
        }
        v.last.copy(lens.quaternion);
      }else v.last=lens.quaternion.clone();
    }
  }
  function percentile(values,p){
    return values[Math.floor((values.length-1)*p)].toFixed(2);
  }
  for(const v of views){
    v.angles.sort((a,b)=>a-b);
    v.pitches.sort((a,b)=>a-b);
    const q=p=>percentile(v.angles,p),h=p=>percentile(v.pitches,p);
    output.push({line:line.name,cam:v.mode,p50:q(.5),p95:q(.95),p99:q(.99),peak:q(1),time:v.t.toFixed(2),
      over2:v.angles.filter(a=>a>2).length,pitch10:h(.1),pitch90:h(.9),open:Math.round(v.sky*100/v.pitches.length)+'%'});
  }
}
console.log('Degrees rotated per frame at 60 Hz, peak time (s), frames over 2°, centre pitch, top of lens above +6°');
console.table(output);
