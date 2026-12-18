// Check navigation hits in real iframe layouts, without creating dozens of
// extra graphics contexts. Clip the scrollable interiors out of this check.
import {request} from './request.mjs';
const dist=process.argv.includes('--dist');
const screens=[[320,568],[360,740],[375,667],[390,844],[412,915],[430,932],
  [480,854],[540,880],[600,800],[736,1024],[900,920],[1024,1366],[720,1280],[1080,1920]];
function check(sizes){
  const frame=document.createElement('iframe');
  frame.style='border:0;position:absolute;inset:0;';
  document.body.append(frame);
  const doc=frame.contentDocument,d=window.game.debug;
  for(const s of document.querySelectorAll('style'))doc.head.append(s.cloneNode(true));
  doc.documentElement.lang=document.documentElement.lang;
  const problems={};
  let count=0;
  for(const name of ['title','inspect','focus','preview','previewCam','handoff','pausedRun','rewind','gate','settings','controls','bindings','gear','results','progress','paused','photo','clinic','graduation']){
    if(name==='inspect'){d.action('home');d.freeze();d.action('free');}
    else if(name==='focus'){d.action('line:2');d.action('focus:5');}
    else if(name==='preview')d.action('preview');
    else if(name==='previewCam')d.action('camera');
    else if(name==='handoff'){d.action('takeover');d.freeze();}
    else if(name==='pausedRun')d.action('pause');
    else if(name==='rewind')d.action('rewind');
    else {d.action('home');d.freeze();d.view(name);}
    const node=document.getElementById('ui').cloneNode(true);
    if(name==='inspect')node.querySelector('#toFace').hidden=true;
    doc.body.replaceChildren(node);
    const controls=node.querySelectorAll('button[data-do]:not([disabled]),input');
    for(const [w,h] of sizes){
      frame.width=w;frame.height=h;
      for(const b of controls){
        if(b.closest('.scroll,.line-detail,.report,.table-wrap'))continue;
        const r=b.getBoundingClientRect(),id=b.dataset.do||b.id;
        if(!r.width||!r.height)continue;
        count++;
        const hit=[.2,.5,.8].map(f=>doc.elementFromPoint(r.x+r.width*f,r.y+r.height/2)).find(el=>!b.contains(el));
        const reason=r.left<-.5||r.right>w+.5||r.top<-.5||r.bottom>h+.5?'outside':
          hit?'covered by '+(hit?.closest('button')?.dataset.do||hit?.tagName):'';
        if(reason)(problems[[name,id,reason]]??=[]).push(w+'x'+h);
      }
    }
  }
  frame.remove();
  return {count,problems,layouts:sizes.length};
}
for(const lang of ['en','zh']){
  const url=(dist?'/dist':'')+'/index.html?view=title&freeze=1&touch=1&lang='+lang;
  const r=await request({url,size:[960,540],steps:[{waitFor:'window.game?.ready'},
    {eval:'('+check+')('+JSON.stringify(screens.flatMap(([a,b])=>[[a,b],[b,a]]))+')'}]});
  const data=r.steps.at(-1);
  console.log(JSON.stringify({lang,data,ok:r.ok,console:r.console,errors:r.errors,failed:r.failed}));
  if(!r.ok||!data?.result||Object.keys(data.result.problems).length||r.failed?.length||r.errors?.length)process.exitCode=1;
}
