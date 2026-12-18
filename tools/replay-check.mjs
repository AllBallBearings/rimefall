// node tools/replay-check.mjs [--line 0|1|2] [--board] [--low] [--dist] [--extended]
// Add --weather day|storm|dawn to select the light.
// Compare reverse seeks against a single uninterrupted forward pass.
// A successful check requires identical simulation, score, track counts and
// every RGBA byte in the scene, including cast shadows and airborne powder.
import {request} from './request.mjs';

async function inspect(extended){
  const d=window.game.debug,action=d.action;
  const gl=document.getElementById('scene').getContext('webgl2');
  const w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const counts={},mismatches=[];
  d.freeze(true);
  async function sample(){
    // Read after the game draws and before the compositor discards the buffer.
    await frame();
    await frame();
    const pixels=new Uint8Array(4*w*h);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
    if(gl.getError()||!pixels.some((v,i)=>i%4!==3&&v))throw Error('No frame');
    const info=d.info();
    return {pixels,state:JSON.stringify(d.state()),score:JSON.stringify(info.active),
      tracks:JSON.stringify(d.stats().tracks),camera:info.camera};
  }
  function compare(name,tick,a,b){
    const keys=['state','score','tracks','camera'].filter(k=>a[k]!==b[k]);
    const i=a.pixels.findIndex((v,i)=>v!==b.pixels[i]);
    if(i>=0)keys.push('pixel '+(i>>2));
    if(keys.length)mismatches.push({name,tick,keys});
    counts[name]=(counts[name]||0)+1;
  }
  async function inspectReplay(name){
    if(d.info().view!=='replay')throw Error('Missing replay '+name);
    action('seek',1000);
    const end=Math.round(d.state().t*120),late=end-27,mid=Math.floor(end*.55);
    if(end<3500)throw Error('Not enough tape to exercise a long seek');
    // Cross an eight-second anchor in both directions. The two photo steps
    // use the overlay controls, which move two physics ticks per frame.
    const shots=[[late,1],[late-2,6],[late-4,6],[late-198,2],[late-959,3],
      [late-960,4],[late-961,5],[mid,1],[mid-1,0],[mid-390,3],[mid+121,5],
      [mid-815,1],[mid-1000,2],[245,4],[0,0]];
    let camera=0;
    const frameAt=async(tick,view,back=false)=>{
      if(view===6)action('photo:1');
      else while(camera!==view){action('camera');camera=(camera+1)%6;}
      if(back&&view===6)action('nudge:-1');
      else action('seek',tick/120);
      const result=await sample();
      if(Math.round(d.state().t*120)!==tick)throw Error('Incorrect tick '+tick);
      if(view===6)action('back');
      return result;
    };
    action('replay');
    const forward=new Map();
    for(const [tick,view] of [...shots].sort((a,b)=>a[0]-b[0]))
      forward.set(tick,await frameAt(tick,view));
    action('seek',end/120);
    for(const [tick,view] of shots)
      compare(name,tick,forward.get(tick),await frameAt(tick,view,true));
  }
  await inspectReplay('first');
  if(extended){
    action('back');action('watchScore:23/0');
    if(!d.timeline().rider)throw Error('Missing competitor');
    await inspectReplay('rival');
    action('back');action('next');action('gate');action('go');
    d.freeze(true);d.auto(true);d.advance(140);action('results');action('replay');
    if(!d.stats().tracks.carried)throw Error('Missing first-run tracks');
    await inspectReplay('second');

    // Leave a live replay anchor and switch to practice. Cancel and commit
    // must rebuild the untouched practice tape without carrying a replay page.
    action('seek',37);action('seek',33);
    action('free');action('gate');action('go');d.freeze(true);d.auto(true);
    d.advance(24);
    const live=await sample();
    if(d.stats().tracks.carried)throw Error('Unexpected competition tracks');
    action('pause');action('rewind');action('seek',16);
    if(d.info().overlay!=='rewind')throw Error('Missing rewind overlay');
    const before=await sample();
    action('seek',22);action('seek',16);
    compare('rewind',1920,before,await sample());
    action('back');action('back');
    compare('cancel',2880,live,await sample());
    action('rewind');action('seek',16);action('takeover');d.freeze(true);
    // Committing deliberately disqualifies this section from whole-run records.
    before.score=JSON.stringify({...JSON.parse(before.score),section:true});
    compare('resume',1920,before,await sample());
  }
  return {width:w,height:h,counts,mismatches};
}

const args=process.argv.slice(2);
const line=args.includes('--line')?Number(args[args.indexOf('--line')+1]):2;
if(![0,1,2].includes(line))throw Error('Expected line 0, 1 or 2');
const weather=args.includes('--weather')?args[args.indexOf('--weather')+1]:'day';
if(!['day','storm','dawn'].includes(weather))throw Error('Unknown weather');
const board=Number(args.includes('--board')),quality=args.includes('--low')?'low':'high';
const url=(args.includes('--dist')?'/dist':'')+'/index.html?view=replay&freeze=1&hud=0'+
  '&line='+line+'&board='+board+'&quality='+quality+'&weather='+weather;
const result=await request({url,size:[800,450],steps:[{waitFor:'window.game?.ready'},
  {eval:'('+inspect.toString()+')('+args.includes('--extended')+')'}]});
const report=result.steps.at(-1)?.result;
const ok=!!(result.ok&&!result.errors?.length&&!result.failed?.length&&report?.mismatches?.length===0);
console.log(JSON.stringify({ok,line,board,quality,weather,...report,errors:result.errors,failed:result.failed,
  console:result.console,error:result.error||result.steps.at(-1)?.error}));
if(!ok)process.exitCode=1;
