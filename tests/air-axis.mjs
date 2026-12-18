import assert from 'node:assert/strict';
import {createControls} from '../src/controls.js';
import {STEP} from '../src/physics.js';
import {begin,ride} from '../src/competition.js';
import {startDrill,drillCheck,drillInput} from '../src/clinic.js';

// Exercise the actual gamepad poll and multi-touch handlers. No rendering
// context is needed. The touch surface is a landscape phone.
function controller(device){
  const pad={index:0,id:'standard',connected:device==='pad',axes:[0,0,0,0],buttons:[]};
  const host=Object.assign(new EventTarget(),{
    document:new EventTarget(),innerWidth:844,innerHeight:390,navigator:{getGamepads:()=>[pad]}
  });
  const controls=createControls(host,{view:()=>'run',playing:()=>true},host);
  const emit=(type,fields)=>host.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),fields));
  const touch={pointerType:'touch',pointerId:1};
  function press(name,pointerId){
    const node={dataset:{control:name},setPointerCapture(){},classList:{add(){}},style:{setProperty(){}}};
    host.closest=()=>node;
    emit('pointerdown',{...touch,pointerId,clientX:0,clientY:0});
  }
  if(device==='touch')press('air',1);
  function read(x,y,invert=false){
    if(device==='touch')emit('pointermove',{...touch,clientX:x,clientY:y});
    else {pad.axes[2]=x;pad.axes[3]=y;}
    controls.poll();
    return controls.read({steering:1,invert});
  }
  return {read,emit,pad,press};
}

const stick=controller('pad');
const raw=n=>.13+.87*n;
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-12);
let last=0;
for(let i=0;i<=1000;i++){
  const v=i/1000;
  const {flip,spin}=stick.read(-1,raw(v));
  near(spin,-1);
  assert.ok(flip>=last&&flip<=v+1e-12&&flip-last<.004);
  if(v<=.25)near(flip,0);
  if(v>=.50)near(flip,v);
  last=flip;
}
// Diagonal moves, light inputs on their own and mixed-device combinations
// must survive. The left stick must still allow subtle balance corrections.
stick.pad.axes[0]=1;stick.pad.axes[1]=-raw(.1);
const combo=stick.read(raw(.52),-raw(.6),true);
near(combo.spin,.52);near(combo.flip,.6);
near(combo.steer,1);near(combo.lean,.1);
near(stick.read(raw(.1),0).spin,.1);
stick.emit('keydown',{code:'KeyB'});
near(stick.read(1,raw(.1)).flip,1);
near(stick.read(1,-raw(.1),true).flip,-1);

// A slight deviation from horizontal used to cause a half finished flip
// before a long spin could land. Follow the on-screen release signal with
// normal reaction delays and verify the actual trick as well as the grade.
for(const device of ['pad','touch'])for(const board of [false,true]){
  const {read,press,pad}=controller(device);
  const angle=16*Math.PI/180;
  const major=device==='touch'?48:Math.cos(angle);
  const minor=device==='touch'?10:Math.sin(angle);
  for(const index of [2,4])for(const delay of [.14,.22,.28]){
    const q=startDrill(index);
    const run=begin(q.start,false,board);
    let lift=Infinity;
    const pressed=q.target.spin?read(major,-minor):read(-minor,major);
    const neutral=read(0,0);
    for(let i=0;i<1200&&!q.outcome;i++){
      if(q.releaseCue&&lift===Infinity)lift=run.s.t+delay*q.rate;
      const input=run.s.t<lift?pressed:neutral;
      const s=ride(run,drillInput(q,run.s,input));
      drillCheck(q,s,STEP);
    }
    assert.ok(q.outcome?.success,[device,board,index,delay,q.outcome?.feedback].join(' '));
    assert.equal(q.outcome.landing.spin,q.target.spin||0);
    assert.equal(q.outcome.landing.flip,q.target.flip||0);
  }
  // An intentional diagonal and a second finger on Tail must still permit
  // a complete combination. A physical stick has a circular travel limit.
  if(device==='touch')press('tail',2);
  else pad.buttons[1]={pressed:true,value:1};
  const down=device==='touch'?390*.087:1/Math.hypot(1,.82);
  const diagonal=read(down*.82,down);
  const q=startDrill(2),run=begin(q.start,false,board);
  const hold=device==='touch'?1:1.36;
  for(let i=0;i<1200&&!q.outcome;i++){
    const input=run.s.airTime<hold?diagonal:{};
    drillCheck(q,ride(run,drillInput(q,run.s,input)),STEP);
  }
  assert.equal(q.outcome.landing.trick,'Backflip + 360 + Tail');
  assert.equal(q.outcome.landing.grade,'stomped');
}
console.log('Gamepad and touch controls isolate spins and flips while preserving diagonal combinations.');
