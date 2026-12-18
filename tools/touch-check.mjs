// Verify the real HUD and styles at phone and tablet widths. Resize
// isolated copies of the DOM to avoid allocating another WebGL context.
import {request} from './request.mjs';
const dist=process.argv.includes('--dist');
const viewports=[[320,568],[360,740],[375,667],[414,896],[430,932],[480,854],[540,880],[600,800],
 [720,1280],[768,1024],[820,1180],[900,920],[1024,1366],[1060,1366],[1080,1920]];
function measure(sizes){
  const frame=document.createElement('iframe');
  frame.style='border:0;position:absolute;inset:0';
  document.body.append(frame);
  const d=frame.contentDocument;
  for(const style of document.querySelectorAll('style'))d.head.append(style.cloneNode(true));
  d.documentElement.lang=document.documentElement.lang;
  d.body.append(document.getElementById('ui').cloneNode(true));
  const issues=[];
  let minWidth=Infinity;
  for(const [w,h] of sizes){
    frame.width=w;frame.height=h;
    const list=[];
    const issue=(what,id)=>issues.push([w,h,what,id]);
    for(const b of d.querySelectorAll('[data-control]')){
      const box=b.getBoundingClientRect(),id=b.dataset.control;
      if(box.width<36||box.height<36)issue('small',id);
      if(b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+1)issue('overflow',id);
      if(box.x<0||box.right>w||box.top<0||box.bottom>h)issue('offscreen',id);
      if(!b.contains(d.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))issue('covered',id);
      for(const [r,a] of list){
        if(box.x<r.right-.01&&r.x<box.right-.01&&r.top<box.bottom-.01&&box.top<r.bottom-.01)
          issue('overlap',id+' and '+a);
      }
      minWidth=Math.min(minWidth,box.width);
      list.push([box,id]);
    }
    if(list.length!==11)issue('controls',list.length);
  }
  frame.remove();
  return {sizes:sizes.length,issues,minWidth:Math.floor(minWidth)};
}
for(const [board,lang] of [[0,'en'],[1,'en'],[0,'zh'],[1,'zh']]){
  const url=(dist?'/dist':'')+'/index.html?view=run&freeze=1&touch=1&board='+board+'&lang='+lang;
  const r=await request({url,size:[960,540],steps:[{waitFor:'window.game&&game.ready'},
    {eval:'('+measure+')('+JSON.stringify(viewports.flatMap(([a,b])=>[[a,b],[b,a]]))+')'}]});
  const result=r.steps.at(-1)?.result;
  console.log({board,lang,result:JSON.stringify(result),ok:r.ok,console:r.console,errors:r.errors,failed:r.failed});
  if(!r.ok||!result||result.issues.length||r.failed?.length||r.errors?.length)process.exitCode=1;
}
