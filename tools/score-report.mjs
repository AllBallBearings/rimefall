// Compare identical descents with different air choices. None of these
// inputs can change the centre of mass in flight. Landing penalties and
// switch exits can affect subsequent takeoffs, so also print feature hits.
import {begin, ride, result, createField} from '../src/competition.js';
import {autopilot} from '../src/autopilot.js';
import {lines} from '../src/course.js';

const cases={
  'No pop': u=>({jump:false,spin:0,flip:0,grab:''}),
  'Straight': u=>({spin:0,flip:0,grab:''}),
  'Safety only': u=>({spin:0,flip:0,grab:u.grab?'safety':''}),
  'Mixed grabs': u=>({spin:0,flip:0}),
  'Rotation': u=>({grab:''}),
  'Full': u=>({})
};

function finish(line,kind,seed=1){
  const r=begin(undefined,false);
  do {
    const u=autopilot(r.s,line,{seed});
    ride(r,{...u,...cases[kind](u)});
  }while(!r.judge.finished&&!r.s.crashed&&r.s.t<150);
  const row=result(r);
  return {kind,credited:row.features.length,linked:row.linked,clean:row.stomps+'/'+row.airs,
    tricks:r.judge.tricks,rawAir:+r.judge.style.toFixed(1),...row.score};
}

for(const line of lines) {
  console.log(line.name);
  console.table(Object.keys(cases).map(kind=>finish(line,kind)));
}
const trials=process.argv.includes('--stress')?30:5;
const fields=Array.from({length:trials},(_,seed)=>createField(seed).standings([{dnf:true},{dnf:true}]));
// Rank against both runs using the very same competition simulation.
const rows=Array.from({length:9},(_,i)=>{
  const values=fields.map(pack=>pack.filter(p=>!p.player).map(p=>Math.max(...p.runs)).sort((a,b)=>b-a)[i]).sort((a,b)=>a-b);
  const n=values.length;
  return {rank:i+1,max:values[n-1],median:+((values[(n-1)>>1]+values[n>>1])*.5).toFixed(1),min:values[0]};
});
console.log(trials+' two-run fields');
console.table(rows);
