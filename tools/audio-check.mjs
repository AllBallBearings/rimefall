// node tools/audio-check.mjs [--line 0|1|2] [--rate 44100|48000] [--json]
// Optional descent settings: --quiet-bed, --board, --storm.
// Run the production mixer on an offline clock in the render host. No audio
// files or hardware inputs are needed. Levels are dBFS at full master gain.
import {request} from './request.mjs';

async function check({sampleRate, line, source, bed, board, weather}) {
  // Install just the camera's module dependency in the otherwise blank
  // diagnostic document. This avoids opening a live game or audio device.
  if(line!=null){
    const script=document.createElement('script');
    script.type='importmap';
    script.textContent=JSON.stringify({imports:{three:'/node_modules/three/build/three.module.js'}});
    document.head.append(script);
  }
  const {renderAudioProbe} = await import(source);
  const frames = [], spans = [];
  const hz = 30;
  const start = name => spans.push({name, at:frames.length/hz});
  const still = {view:'gate', music:false};
  function scene(name, state={}, options={}, events=[], cues=[], duration=1.5) {
    start(name);
    for (let i=0; i<duration*hz; i++) {
      const at=frames.length/hz;
      const s={x:0,y:-290,d:400,speed:21,grounded:true,surface:'powder',depth:.8,
        chatter:.045,spray:.06,heading:0,edge:0,t:at,...state};
      if (!s.grounded) s.airTime=i/hz;
      frames.push({at,state:s,context:{view:'run',music:false,clock:at,...options,
        events:i?[]:events},cues:i?[]:cues});
    }
  }
  if (line==null) {
    scene('title',{}, {view:'title',music:true});
    scene('gate',{}, still);
    scene('storm',{}, {...still,weather:'storm'});
    scene('rotorLeft',{}, {...still,heli:{distance:35,pan:-.93}});
    scene('rotorRight',{}, {...still,heli:{distance:35,pan:.93}});
    scene('glide',{speed:7});
    scene('straight');
    scene('left',{edge:-.9,spray:.85});
    scene('right',{edge:.9,spray:.85});
    scene('crust',{surface:'crust',depth:.16,chatter:.73});
    scene('tracked',{surface:'tracked',depth:.12,chatter:.6});
    scene('ice',{surface:'ice',depth:.025,chatter:.45});
    scene('slash',{edge:.47,spray:1,skid:.73,brake:1});
    for (const x of [-7,7]) {
      scene(x<0?'sluffLeft':'sluffRight',{speed:0,sluffDanger:.91,
        sluff:[{x,d:397,y:-289,mass:4,age:1}]});
    }
    scene('air',{grounded:false,speed:24},{},[{type:'takeoff',pop:3.8}]);
    for (const [grade,impact] of [['stomped',5],['heavy',13],['back-seat',9]])
      scene(grade,{}, {}, [{type:'land',grade,impact,airTime:1.5}]);
    scene('replay',{}, {view:'replay',camera:'helmet'});
    scene('judges',{}, {view:'replay',camera:'judges'});
    scene('warning',{}, {music:true},[{type:'slab-warning'}]);
    scene('release',{}, {music:true},[{type:'slab'}]);
    scene('crash',{crashed:true},{view:'crash'},[{type:'crash'}]);
    scene('finish',{}, {view:'results',music:true},[],['finish','medal']);
    scene('overlap',{x:0,d:1099,speed:36,edge:1,brake:1,skid:1,spray:1,chatter:1,
      surface:'ice',depth:.025,sluffDanger:1},
      {music:true,weather:'storm',heli:{distance:14,pan:1}},
      [{type:'land',grade:'heavy',impact:18,airTime:2},{type:'slab'},{type:'crash'}],
      ['finish','medal','start','feature']);
    scene('mute',{}, {sound:false});
    // Hold the vertical speed and grade constant to isolate the sound of
    // the first contact. Each approach starts with the skis off the snow.
    for (const [surface,depth,chatter] of [
      ['powder',.8,.045],['crust',.16,.73],['ice',.025,.45],['tracked',.12,.6]
    ]){
      scene('approach-'+surface,{grounded:false},{},[],[],.7);
      scene('touch-'+surface,{surface,depth,chatter,spray:.58,timeSinceLand:0},{},
        [{type:'land',grade:'stomped',impact:8,airTime:.7}],[],.87);
    }
  } else {
    const {STEP} = await import('/src/physics.js');
    const {begin,ride} = await import('/src/competition.js');
    const {lines,features} = await import('/src/course.js');
    const {autopilot} = await import('/src/autopilot.js');
    const {flight}=await import('/src/aircraft.js');
    const {frameCamera,cameraTick}=await import('/src/cameras.js');
    const {PerspectiveCamera,Vector3}=await import('three');
    const camera=new PerspectiveCamera(94,16/9,.09,35000);
    const vector=new Vector3(),right=new Vector3();
    const view={distortion:.8,motion:1,yaw:0,pitch:0,trickCam:true};
    const run=begin(undefined,false,board),{s,judge}=run,route=lines[line];
    start('start');
    while (!judge.finished && !s.crashed && s.t<140) {
      const events=[],old=judge.features.length;
      for (let j=0;j<Math.round(1/(STEP*hz))&&!judge.finished&&!s.crashed;j++) {
        ride(run,autopilot(s,route));
        cameraTick(s,STEP);
        events.push(...s.events);
      }
      const at=frames.length/hz, cues=frames.length?[]:[board?'boardStart':'start'];
      if (judge.features.length>old) {
        start(features.find(f=>f.id===judge.features[old]).name);
        cues.push('feature');
      }
      const mode=frameCamera(camera,s,'helmet',view);
      const aircraft=flight(s,s.t,weather);
      vector.set(aircraft.x,aircraft.y,-aircraft.d).sub(camera.position);
      const heli={distance:vector.length(),
        pan:vector.normalize().dot(right.set(1,0,0).applyQuaternion(camera.quaternion))};
      frames.push({at,state:{...s,sluff:s.sluff.map(p=>({...p}))},
        context:{view:'run',clock:s.t,music:bed,events,camera:mode,weather,heli},cues});
    }
    if (!judge.finished || s.crashed) throw Error('Pilot missed finish');
    scene('finish',{}, {view:'results',music:bed,weather},[],['finish'],3);
  }
  const duration=frames.length/hz;
  const {buffer,stats}=await renderAudioProbe(frames,{duration,sampleRate});
  const L=buffer.getChannelData(0), R=buffer.getChannelData(1);
  // Second order Butterworth probes. Compute the energy in each ear before
  // combining, so a wide stereo texture is not mistaken for a quiet one.
  function band(cutoff,high) {
    const k=Math.tan(Math.PI*cutoff/sampleRate);
    const n=1/(1+Math.SQRT2*k+k*k);
    const a=2*(k*k-1)*n,b=(1-Math.SQRT2*k+k*k)*n;
    const c=high?n:k*k*n,d=(high?-2:2)*c;
    let u=0,v=0;
    return x=>{
      const y=c*x+u;
      u=d*x+v-a*y;
      v=c*x-b*y;
      return y;
    };
  }
  const db=energy=>Math.round(100*Math.log10(Math.max(1e-12,energy)))/10;
  const sq=x=>x*x;
  // Estimate peaks between samples by interpolating both channels at 4x
  // with a windowed sinc. Skip windows whose weighted bound is too low.
  function reconstructedPeak() {
    let peak=0;
    for (const data of [L,R]) for (let i=0;i<data.length;i++) peak=Math.max(peak,Math.abs(data[i]));
    const phases=[.25,.5,.75].map(delay=>{
      const weights=Array.from({length:16},(_,i)=>{
        const a=Math.PI*(i-7-delay);
        return Math.sin(a)/a*(.5+.5*Math.cos(a/8));
      });
      const sum=weights.reduce((a,b)=>a+b);
      return weights.map(x=>x/sum);
    });
    const bound=Math.max(...phases.map(w=>w.reduce((a,b)=>a+Math.abs(b),0)));
    for (const data of [L,R]) {
      let done=-1;
      for (let i=0;i<data.length;i++) {
        if (bound*Math.abs(data[i])<=peak) continue;
        for (let j=Math.max(i-15,done+1); j<=i && j<=data.length-16; j++) {
          for (const w of phases) {
            let v=0;
            for (let n=0;n<w.length;n++) v+=data[j+n]*w[n];
            peak=Math.max(peak,Math.abs(v));
          }
          done=j;
        }
      }
    }
    return db(sq(peak));
  }
  // Find each warning note in the actual mixture with the score playing.
  // A falling two-note cue should resolve above surrounding wind and edge noise.
  function tone(at) {
    const first=Math.floor(at*sampleRate), size=Math.round(.108*sampleRate);
    const energy=[];
    for (let f=500;f<=1500;f+=5) {
      const k=2*Math.cos(2*Math.PI*f/sampleRate);
      let a=0,b=0;
      for (let i=first;i<first+size;i++) {
        const c=L[i]+R[i]+k*a-b;
        b=a; a=c;
      }
      energy.push({hz:f,power:sq(a)+sq(b)-k*a*b});
    }
    energy.sort((a,b)=>b.power-a.power);
    return {hz:energy[0].hz,aboveMedianDB:db(energy[0].power/energy[100].power)};
  }
  function levels(first,last) {
    const lowL=band(180,false),lowR=band(180,false);
    const highL=band(3000,true),highR=band(3000,true);
    let peak=0,l=0,r=0,cross=0,lo=0,hi=0,attack=0,bright=0,tail=0;
    const n=last-first,head=Math.min(n,Math.round(.15*sampleRate));
    const settle=Math.min(n-1,Math.round(.66*sampleRate));
    for (let i=first;i<last;i++) {
      const x=L[i],y=R[i],power=sq(x)+sq(y);
      peak=Math.max(peak,Math.abs(x),Math.abs(y));
      l+=x*x; r+=y*y; cross+=x*y;
      const top=sq(highL(x))+sq(highR(y));
      lo+=sq(lowL(x))+sq(lowR(y));hi+=top;
      if (i-first<head) {attack+=power;bright+=top;}
      if (i-first>=settle) tail+=power;
    }
    if (!Number.isFinite(l+r)) throw Error('Non-finite samples');
    return {rms:db((l+r)/(2*n)),peak:db(sq(peak)),bass:db(lo/(2*n)),treble:db(hi/(2*n)),
      onset:db(attack/(2*head)),onsetHigh:db(bright/(2*head)),tail:db(tail/(2*(n-settle))),pan:db(r/l||1),
      correlation:+(cross/Math.sqrt(l*r||1)).toFixed(2)};
  }
  const segments={};
  for (let i=0;i<spans.length;i++) {
    segments[spans[i].name] = levels(Math.round(spans[i].at*sampleRate),
      Math.round((spans[i+1]?.at??duration)*sampleRate));
  }
  const at=spans.find(s=>s.name==='warning')?.at;
  const warning=at==null?undefined:[tone(at+.012),tone(at+.203)];
  function descent() {
    // Measure post-limiter energy in the actual game mix. Exclude recent
    // landings and high-pressure turns when comparing snow at cruising speed.
    const labels={},turns=[],landings=[],transitions=[];
    const windows=[],one=x=>+x.toFixed(1),two=x=>+x.toFixed(2);
    const median=a=>{
      if(!a.length)return null;
      const sorted=[...a].sort((a,b)=>a-b);
      return two(.5*(sorted[(a.length-1)>>1]+sorted[a.length>>1]));
    };
    const interval=(a,b)=>levels(Math.max(0,Math.round(a*sampleRate)),Math.min(L.length,Math.round(b*sampleRate)));
    let surface,entered=0;
    for (let k=0;k<frames.length;k++) {
      const {state:s,context,at}=frames[k];
      if(context.view!=='run')break;
      const span=interval(at,at+1/hz);
      windows.push(span);
      const key=s.grounded?s.surface:'air';
      if(key!==surface){
        if(surface&&at-entered>.25&&at>.25&&key!=='air'&&surface!=='air'&&s.speed>14&&s.timeSinceLand>.55){
          const stable=frames.slice(k,k+8).every(f=>f.state.grounded&&f.state.surface===key);
          if(stable){
            const before=interval(at-.17,at),after=interval(at+.08,at+.25);
            transitions.push({at:two(at),from:surface,to:key,gain:one(after.rms-before.rms),
              bass:one(after.bass-before.bass),treble:one(after.treble-before.treble)});
          }
        }
        surface=key;entered=at;
      }
      if(at-entered>.1&&s.speed>=14&&s.timeSinceLand>.48&&s.d<1030&&Math.abs(s.edge)<.35)
        (labels[key]??=[]).push(span);
      if(s.grounded&&Math.abs(s.edge)>.35&&s.speed>=13&&s.timeSinceLand>.55&&s.d<1030){
        // The loaded outside ski is on the opposite side to the turn.
        const v=interval(at+.038,at+.139);
        turns.push(-v.pan*Math.sign(s.edge));
      }
      for(const event of context.events)if(event.type==='land'&&event.airTime>.46){
        const t=at-event.airTime;
        const approach=interval(t-.43,t-.075);
        const air=interval(t+.48*event.airTime,at-.084);
        const close=interval(at-.11,at);
        const contact=interval(at,at+.14);
        const settle=interval(at+.31,at+.69);
        landings.push({at:two(at),grade:event.grade,snow:s.surface,airtime:two(event.airTime),
          impact:one(event.impact),in:approach.rms,air:air.rms,close:close.rms,onset:contact.rms,bass:contact.bass,
          treble:contact.treble,tail:settle.rms,hush:one(approach.rms-air.rms),lift:one(contact.rms-approach.rms)});
      }
    }
    const surfaces=Object.fromEntries(Object.entries(labels).map(([name,blocks])=>[name,{
      seconds:two(blocks.length/hz),...Object.fromEntries(['rms','bass','treble','correlation'].map(
        key=>[key,median(blocks.map(b=>b[key]))]))
    }]));
    const values=windows.map(w=>w.rms).sort((a,b)=>a-b);
    const q=p=>values[Math.floor(p*values.length)];
    return {surfaces,landings,transitions,
      levels:{p10:q(.1),p50:q(.5),p90:q(.9),loadedTurnSeconds:two(turns.length/hz),
        outsideDB:median(turns),hushDB:median(landings.map(e=>e.hush)),
        landingDB:median(landings.map(e=>e.lift))}};
  }
  return {duration,sampleRate,segments,total:levels(0,L.length),peak4xDB:reconstructedPeak(),warning,
    descent:line==null?undefined:descent(),
    scheduled:stats.scheduled,counts:stats.counts};
}

const args=process.argv.slice(2);
const option=(key,defaultValue)=>args.includes(key)?Number(args[args.indexOf(key)+1]):defaultValue;
const line=option('--line',null), sampleRate=option('--rate',48000);
if (![null,0,1,2].includes(line)||![44100,48000].includes(sampleRate)) throw Error('Invalid line or sample rate');
const params={sampleRate,line,source:'/src/audio.js',bed:!args.includes('--quiet-bed'),
  board:args.includes('--board'),weather:args.includes('--storm')?'storm':'day'};
const response=await request({url:'/src/audio.js',size:[320,180],
  steps:[{eval:'('+check.toString()+')('+JSON.stringify(params)+')'}]});
if (!response.ok || !response.steps[0].result || response.console.length) {
  console.error(response);
  process.exitCode=1;
} else {
  const report=response.steps[0].result;
  const {segments:s,total}=report;
  const checks={headroom:report.peak4xDB<-.7,output:total.rms>-41&&total.rms<-11};
  if (line==null) Object.assign(checks,{
    gusts:s.storm.tail>s.gate.tail+1.5,
    speed:s.straight.tail>s.glide.tail+2,air:s.air.tail<s.straight.tail-12,
    impact:s.heavy.onset>s.stomped.onset+1.2,mute:s.mute.tail<-80,
    rotor:s.rotorLeft.pan<-1&&s.rotorRight.pan>1,
    sluff:s.sluffLeft.pan<-2&&s.sluffRight.pan>2,
    edge:s.left.pan>1.4&&s.right.pan< -1.4,
    texture:s.crust.treble>s.tracked.treble+2&&s.tracked.bass>s.crust.bass+3,
    ice:s.ice.treble>s.straight.treble+2,
    warning:report.warning[0].hz-report.warning[1].hz>120&&report.warning.every(n=>n.aboveMedianDB>12),
    perspective:s.judges.tail<s.replay.tail-4,
    touchdown:s['touch-crust'].onsetHigh>s['touch-powder'].onsetHigh+1.5 &&
      s['touch-ice'].onsetHigh>s['touch-powder'].onsetHigh+2
  });
  else Object.assign(checks,{
    finish:report.counts.finish===1,
    flights:report.counts.takeoff>0 && report.counts.takeoff===report.counts.land,
    features:report.counts.feature>0 && report.counts.feature===Object.keys(s).length-2,
    weightlessness:report.descent.levels.hushDB>8,
    compression:report.descent.levels.landingDB>2
  });
  if (args.includes('--json')) console.log(JSON.stringify({...report,checks},null,2));
  else {
    console.log('Stereo dBFS at',sampleRate,'Hz. Bass below 180 Hz, treble above 3 kHz. Positive pan favours the right ear.');
    console.table({...s,total});
    if(report.descent){
      console.log('Cruising medians, landings and levels during the descent');
      console.table(report.descent.surfaces);
      console.table(report.descent.landings);
      console.log(report.descent.levels);
    }
    console.log(report.duration.toFixed(2),'seconds,',report.scheduled,'voices',report.counts);
    console.log('Estimated 4x peak',report.peak4xDB,'dBFS');
    if (report.warning) console.log('Warning tones',report.warning);
    console.log(checks);
  }
  if (!Object.values(checks).every(Boolean)) process.exitCode=1;
}
