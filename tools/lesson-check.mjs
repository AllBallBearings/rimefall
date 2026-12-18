// node tools/lesson-check.mjs [--device keyboard|mouse|touch|pad] [--dist] [--board] [--zh]
// Drive the actual controls in the render host. Stop on each *physical* milestone
// so frame jitter doesn't change the sequence. No writes to simulation state.
import {request} from './request.mjs';
import {SAVE_KEY} from '../src/profile.js';

const args=process.argv.slice(2);
const devices=['keyboard','mouse','touch','pad'];
const targets=args.includes('--device')?[args[args.indexOf('--device')+1]]:devices;
const board=args.includes('--board'),dist=args.includes('--dist');
const ev=expression=>({eval:expression});
const wait=ms=>({wait:ms});
const checkpoint=stage=>[
  {waitFor:'game.debug.info().lesson.stage==='+stage},
  ev('({stage:game.debug.info().lesson.stage,time:+game.debug.state().t.toFixed(2),speed:+game.debug.state().speed.toFixed(1)})')
];

function script(device){
  if(!devices.includes(device))throw Error('Unknown input '+device);
  const pad=device==='pad',touch=device==='touch',mouse=device==='mouse';
  const steps=[{waitFor:'window.game && game.ready'},wait(160)];
  const start=ev("document.querySelector('[data-do=go]').click()");
  if(pad)steps.push(ev(`window.pad={connected:true,index:0,id:'School check',
      axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
      navigator.getGamepads=()=>[pad];void 0`));
  if(touch)steps.push(ev(`window.finger=(name,phase,dx=0)=>{
    const node=document.querySelector('[data-control='+name+']');
    const box=node.getBoundingClientRect(),x=box.x+box.width*.5,y=box.y+box.height*.5;
    if(!box.width||!node.contains(document.elementFromPoint(x,y)))throw Error('Hidden '+name);
    // Synthetic events have no OS pointer. Real pointer capture cannot be set for them.
    node.setPointerCapture=()=>{};
    node.dispatchEvent(new PointerEvent('pointer'+phase,{
       pointerId:2,pointerType:'touch',bubbles:true,cancelable:true,clientX:x+dx,clientY:y}));
  };void 0`));
  function button(action,on){
    const key={jump:'Space',brake:'KeyS'}[action],button=action==='jump'?0:6;
    if(pad)return ev('pad.buttons['+button+']={pressed:'+on+',value:'+Number(on)+'};void 0');
    if(touch)return ev("finger('"+action+"','"+(on?'down':'up')+"')");
    return {[on?'keyDown':'keyUp']:key};
  }
  if(pad)steps.push(button('jump',true),wait(75),button('jump',false));
  else if(touch||mouse)steps.push(start);
  else steps.push({press:'Enter',hold:75});
  steps.push({waitFor:"game.debug.info().view==='run'"},wait(850));
  if(mouse)steps.push({mouseMove:[640,360]},{mouseDown:true});
  if(touch)steps.push(ev("finger('stick','down')"));
  for(const [i,sign] of [-1,1].entries()){
    const key=i?'KeyD':'KeyA';
    if(mouse)steps.push({mouseMove:[640+160*sign,360]});
    else if(pad)steps.push(ev('pad.axes[0]='+sign+';void 0'));
    else if(touch)steps.push(ev("finger('stick','move',"+(64*sign)+')'));
    else steps.push({keyDown:key});
    steps.push(...checkpoint(i+1));
    if(device==='keyboard')steps.push({keyUp:key});
  }
  if(mouse)steps.push({mouseUp:true});
  if(touch)steps.push(ev("finger('stick','up')"));
  if(pad)steps.push(ev('pad.axes[0]=0;void 0'));
  steps.push(wait(700),button('brake',true),...checkpoint(3),button('brake',false),
    wait(690),button('jump',true),...checkpoint(4),button('jump',false),
    ...checkpoint(5),...checkpoint(6),{waitFor:"game.debug.info().view==='graduation'"},
    ev(`({graduated:game.debug.info().profile.lesson,saved:JSON.parse(localStorage.getItem('${SAVE_KEY}')).lesson,
      resets:game.debug.info().lesson.resets,board:game.debug.state().board})`));
  const url=(dist?'/dist':'')+'/index.html?view=lesson&freeze=1&touch='+Number(touch)+
    '&board='+Number(board)+'&lang='+(args.includes('--zh')?'zh':'en');
  return {url,size:touch?[390,844]:[1280,720],steps};
}
for(const device of targets){
  const r=await request(script(device));
  const observations=r.steps.filter(s=>s.result!==undefined||s.error).map(s=>s.result??s.error);
  const final=observations.at(-1);
  const ok=r.ok&&!r.failed?.length&&!r.errors?.length&&final?.graduated&&final.saved&&
    !final.resets&&!!final.board===board&&observations.filter(o=>o?.stage).length===6;
  console.log(JSON.stringify({device,ok:!!ok,observations,console:r.console,errors:r.errors,failed:r.failed,error:r.error}));
  if(!ok)process.exitCode=1;
}
