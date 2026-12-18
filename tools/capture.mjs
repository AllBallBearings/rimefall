// node tools/capture.mjs [sheet|film|perf] [--dist] [--line 0] [--camera helmet]
// --work keeps exploratory captures in .work. Finished media is written below out/.
import fs from 'node:fs';
import { request } from './request.mjs';
import { lines } from '../src/course.js';
import { createState,step } from '../src/physics.js';
import { autopilot } from '../src/autopilot.js';
import { FINISH } from '../src/terrain.js';

const args=process.argv.slice(2);
const has=key=>args.includes('--'+key);
const opt=(key,fallback)=>has(key)?args[args.indexOf('--'+key)+1]:fallback;
const task=args[0]||'sheet',film=task==='film',perf=task==='perf';
const line=Number(opt('line',film?0:2)),cam=opt('camera','helmet');
const size=opt('size',perf?'1920x1080':film?'640x360':'1280x720').split('x').map(Number);
const board=has('board');
const base=(has('work')?'.work':'out')+(board?'/board':'');
const dir=base+'/'+(film?'film-'+line:'shots');
fs.mkdirSync(dir,{recursive:true});
const app=has('dist')?'/dist/index.html':'/index.html';
const flags='&quality='+opt('quality','high')+'&weather='+opt('weather','day')+'&cam='+cam+'&line='+line+'&board='+Number(board);
const ready={waitFor:'window.game && game.ready'};
async function capture(job){
  const reply=await request({timeoutMs:270000,...job});
  const {ok,ms,console:messages,errors,failed,shots,steps}=reply;
  const failures=steps?.filter(s=>s.error);
  console.log(JSON.stringify({ok,ms,console:messages,errors,failed,failures,shots:shots?.length}));
  if(!ok||errors?.length||failures?.length||failed?.length||
    messages?.some(msg=>/^\[error\]|INVALID_OPERATION/.test(msg)))throw new Error('Capture failed');
  return steps;
}

async function sheet(items,width,columns,name){
  const height=Math.round(width*size[1]/size[0]),gap=3,header=27;
  const file='.work/montage-'+process.pid+'.html';
  const css='body{margin:0;background:#0b1520;color:#eff5ff;display:grid;grid-template-columns:repeat('+columns+',1fr);gap:'+gap+'px;font:600 13px/'+header+'px system-ui}img{display:block;width:100%;height:'+height+'px}div{padding-left:10px;letter-spacing:.06em}';
  fs.writeFileSync(file,'<!doctype html><meta charset=utf-8><style>'+css+'</style>'+
    items.map(item=>'<section><img src="/'+item.path+'"><div>'+item.label+'</div></section>').join('')+
    '<script>Promise.all([...document.images].map(i=>i.decode())).then(()=>window.ready=true)</script>');
  const rows=Math.ceil(items.length/columns);
  await capture({url:'/'+file,size:[width*columns+gap*(columns-1),rows*(header+height)+gap*(rows-1)],
    steps:[{waitFor:'window.ready'},{shot:name}]});
  console.log(name);
}
async function views(){
  const items=[];
  const view=(name,cam,time,extra={})=>items.push({path:dir+'/'+name+'.png',label:name.replaceAll('-',' ').toUpperCase(),pose:{cam,t:time,...extra}});
  if(film){
    const s=createState(0,0,0,0,board);
    while(!s.crashed&&s.d<FINISH&&s.t<140)step(s,autopilot(s,lines[line]));
    // Include the line crossing when it falls between half-second samples.
    // debug.photo stops the simulation at the exact finish tick.
    const start=Number(opt('from',0)),end=Number(opt('to',Math.ceil(s.t*2)*.5));
    for(let t=start;t<=end;t+=.5){
      view('frame-'+Math.round(t*2).toString().padStart(3,'0'),cam,t);
      items.at(-1).label=t.toFixed(1)+' s';
    }
  } else {
    view('01-summit','helmet',0);
    view('02-drop-in','helmet',5);
    view('03-face','map',0);
    view('04-wind-lip','pole',11.88);
    view('05-chute','helmet',18.9,{line:1});
    view('06-chase','chase',31.8);
    view('07-belfry','drone',34.96);
    view('08-pillow','pole',43.3);
    view('09-high-court','judges',50.8);
    view('10-touchdown','chase',52.15);
    view('11-runout','helmet',66);
    view('12-corral','helmet',76.8);
  }
  const steps=[ready,{wait:320}];
  for(const item of items){
    steps.push({eval:'game.debug.photo('+JSON.stringify(item.pose)+')'},{shot:item.path});
  }
  if(steps.length>400)throw Error('Reduce interval with --from and --to');
  const answers=await capture({url:app+'?view=run&autopilot=1&freeze=1&hud='+(has('hud')?1:0)+flags,size,steps});
  const info=answers.filter(a=>a.result!==undefined).map((a,i)=>({path:items[i]?.path,...a.result}));
  if(film)info.forEach((frame,i)=>{items[i].label=frame.t.toFixed(1)+' s';});
  fs.writeFileSync(dir+'/frames.json',JSON.stringify(info,null,2));
  if(film) {
    const n=40;
    for(let i=0;i<items.length;i+=n)await sheet(items.slice(i,i+n),320,5,dir+'/strip-'+(1+i/n)+'.png');
  } else await sheet(items,512,3,dir+'/contact.png');
}
async function probe(){
  const steps=await capture({
    url:app+'?view=run&autopilot=1&freeze=1'+flags,size,
    steps:[ready,{wait:1400},{eval:'game.debug.startProbe()'},
      ...Array.from({length:8},(_,i)=>({waitFor:'game.debug.probeDone() || game.debug.state().t >= '+(i+1)*11})),
      {eval:'game.debug.report()'}]
  });
  const report=steps.at(-1).result;
  console.log(report);
  fs.writeFileSync(base+'/performance-'+line+'-'+opt('quality','high')+'.json',JSON.stringify(report,null,2));
}
if(perf)await probe();
else await views();
