// Browser keyboard descent. The only inputs to the controls here are
// rendered cues a player could read. No state inspection while steering.
import {request} from './request.mjs';
import fs from 'node:fs';
const args=process.argv.slice(2);
const option=(name,d)=>args.includes(name)?Number(args[args.indexOf(name)+1]):d;
const line=option('--line',0);
const dist=args.includes('--dist'),board=args.includes('--board');
const delay=option('--delay',260),tap=option('--tap',295);
const folder='.work/hud-'+line+(board?'-board':'');
fs.mkdirSync(folder,{recursive:true});

function drive(delay,tap){
  const start=performance.now();
  const seen=new Set(),pending=[],stats={taps:0,brakes:0,pops:0,releases:0,grabs:0};
  let next=600,brake=0,pop=0,air=0;
  const key=(code,t,down)=>pending.push({code,t,down});
  const press=(code,t,ms)=>{key(code,t,true);key(code,t+ms,false);};
  window.test={stats,t:0,seen};
  function look(){
    const t=performance.now()-start;
    test.t=t;
    if(!document.querySelector('#ui[data-view="run"]')||t>128000){
      test.done=true;
      return;
    }
    const combo=document.querySelector('#combo'),hint=document.querySelector('#next');
    seen.add(hint.querySelector('strong')?.textContent.replace(/ [↖↗]/,'')||'');
    if(t>=next){
      const arrow=hint.textContent.match(/[↖↗]/);
      if(arrow){
        press(arrow[0]==='↖'?'KeyA':'KeyD',t+delay,tap);
        stats.taps++;
      }
      if(Number(document.querySelector('#kmh').textContent)>86&&t>brake){
        press('KeyS',t+delay,310);brake=t+1400;stats.brakes++;
      }
      next=t+760;
    }
    if(combo.querySelector('.pop-key')&&!pop){
      key('Space',t+delay,true);pop=t;stats.pops++;
    }
    if(pop&&(combo.querySelector('.pop-now')||t-pop>1350)){
      key('Space',t+delay,false);pop=0;stats.releases++;
    }
    if(combo.textContent.includes('s to land')&&t>air){
      const remaining=parseFloat(combo.querySelector('small').textContent);
      if(remaining>.88){
        press('Digit'+(stats.grabs%7+1),t+delay,Math.min(670,remaining*1000-delay-305));
        stats.grabs++;air=t+remaining*1000+200;
      }
    }
    for(let i=0;i<pending.length;){
      const p=pending[i];
      if(p.t>t){i++;continue;}
      document.body.dispatchEvent(new KeyboardEvent(p.down?'keydown':'keyup',
        {code:p.code,bubbles:true,cancelable:true}));
      pending.splice(i,1);
    }
    requestAnimationFrame(look);
  }
  requestAnimationFrame(look);
}
const steps=[{waitFor:'window.game&&game.ready'},{wait:450},{press:'Enter'},
  {waitFor:'document.querySelector("#linecard")!=null'},
  {eval:"document.querySelector('button[data-do=\"line:"+line+"\"]').click()"},
  {press:'Enter'},{wait:340},{press:'Enter'},{wait:110},
  {eval:'('+drive+')('+delay+','+tap+')'}];
for(let sec=4;sec<=136;sec+=8){
  steps.push({waitFor:'test.done||test.t>='+sec*1000});
  if(sec<76)steps.push({shot:folder+'/'+sec+'.png'});
}
steps.push({wait:2350},{eval:`({
  stats:test.stats,seen:[...test.seen],view:game.debug.info().view,
  end:game.debug.info().active,t:test.t
})`},{shot:folder+'/result.png'});
const r=await request({url:(dist?'/dist':'')+'/index.html?view=title&board='+Number(board)+
  '&lang=en&guide=1',steps,size:[1280,720],timeoutMs:160000});
console.log(JSON.stringify({ok:r.ok,console:r.console,errors:r.errors,failed:r.failed,error:r.error,
  results:r.steps.filter(s=>s.result!==undefined||s.error),shots:r.shots}));
if(!r.ok||r.errors.length||r.failed?.length||r.steps.at(-2)?.result?.view!=='results')process.exitCode=1;
