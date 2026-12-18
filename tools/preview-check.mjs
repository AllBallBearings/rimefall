// The preview is a separate film. An official start must be untouched,
// and joining from Free ride keeps the full state while excluding records.
import {request} from './request.mjs';
function verify(){
  const d=window.game.debug,act=d.action,results=[];
  function check(condition,message){if(!condition)throw Error(message);}
  const progress=()=>{
    const {settings,pins,...records}=d.info().profile;
    return JSON.stringify([records,d.timeline().saved]);
  };
  const initial=progress();
  for(const board of [false,true]){
    act('home');d.opts.board=board;act('comp');
    d.view('results');act('next');d.freeze();
    act('line:2');act('focus:5');
    const snapshot=()=>JSON.stringify([d.info().results,d.info().focus,d.info().scope,d.info().line]);
    const map=snapshot();
    act('preview');act('takeover');
    check(d.info().preview&&d.info().view==='replay','Joined an official preview');
    act('seek',56);act('seek',46);act('back');
    check(snapshot()===map,'Changed the previous run or the map');
    act('back');act('back');
    check(d.info().view==='results'&&d.info().results.length===1,'Lost result');

    for(const t of [0,11.25,50.47,160]){
      act('home');act('free');act('line:2');d.freeze();act('preview');act('seek',t);
      const photo=d.state(),time=photo.t,x=photo.x;
      const snow=JSON.stringify(d.stats().tracks);
      act('takeover');d.freeze();
      const s=d.state(),a=d.info();
      check(a.view==='run'&&!a.preview&&a.mode==='free'&&a.active.section,'Bad takeover');
      check(!s.crashed&&a.active.dnf,'Joined beyond the finish');
      if(t<160){
        check(photo===s&&x===s.x&&time===s.t,'Moved rider on takeover');
        check(JSON.stringify(d.stats().tracks)===snow,'Lost tracks');
      }else check(s.t<time-3,'Insufficient space above the finish');
      results.push([board,+s.t.toFixed(2),+s.speed.toFixed(2),s.sluff.length]);
      if(t>0){act('rewind');act('takeover');d.freeze();}
      d.advance(140,{});act('results');
      check(initial===progress(),'Awarded practice progress');
    }
    act('home');act('free');act('line:2');act('focus:5');d.freeze();
    act('preview');act('seek',11);act('takeover');d.freeze();
    const from=d.state().d;
    act('retry');d.freeze();
    check(d.state().d<from&&d.state().d>0,'Retry followed the old map selection');
    act('home');act('free');act('line:3');act('pin:1-1');d.freeze();
    act('preview');act('seek',160);
    const s=d.state();
    check(s.crashed,'Expected a missed traverse');
    act('takeover');d.freeze();
    check(!d.state().crashed&&d.state().t<s.t-3,'Joined in a fall');
  }
  return results;
}
const url=(process.argv.includes('--dist')?'/dist':'')+'/index.html?view=title&freeze=1';
const r=await request({url,size:[960,540],steps:[
  {waitFor:'window.game?.ready'},{eval:'('+verify+')()'}
]});
const data=r.steps.at(-1);
console.log(JSON.stringify({ok:r.ok,console:r.console,errors:r.errors,failed:r.failed,data}));
if(!r.ok||!data?.result||r.failed?.length||r.errors?.length)process.exitCode=1;
