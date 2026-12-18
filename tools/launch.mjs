// A read-only probe of the finished bundle. Reproduce with
// node tools/launch.mjs [high|low|both] after building the game.
import fs from 'node:fs';
import {request} from './request.mjs';
const source=fs.readFileSync('dist/index.html','utf8');
const watcher=`
window.telemetry={worker:[],frame:[],links:0,linkWait:0};
const t=window.telemetry;
if(typeof Worker!=='undefined'){
 const OriginalWorker=window.Worker;
 window.Worker=class extends OriginalWorker {
   constructor(...args){
     super(...args);
     t.worker.push(['created',Math.round(performance.now())]);
     this.addEventListener('message',e=>{
       t.worker.push([e.data===null?'started':'delivered',Math.round(performance.now()),e.data?.positions?.length]);
     });
     this.addEventListener('error',e=>t.worker.push(['error',e.message]));
   }
 };
}
const GL=WebGL2RenderingContext.prototype;
const info=GL.getProgramInfoLog;
GL.getProgramInfoLog=function(program){
 const start=performance.now(),log=info.call(this,program);
 if(!t.frame.length){t.links++;t.linkWait+=performance.now()-start;}
 return log;
};
const raf=window.requestAnimationFrame.bind(window);
window.requestAnimationFrame=cb=>raf(time=>{
 const start=performance.now();
 cb(time);
 if(window.game?.ready&&t.frame.length<4)t.frame.push([Math.round(start),Math.round(performance.now())]);
});
`;
const path='.work/launch.html';
if(!source.includes('<script type="module">'))throw Error('No production bundle');
fs.writeFileSync(path,source.replace('<script type="module">',()=>'<script>'+watcher+'</script><script type="module">'));
const quality=process.argv[2]||'both';
const views=quality==='both'?['high','low']:[quality];
for(const quality of views){
 const job={url:'/'+path+'?quality='+quality,size:[1920,1080],steps:[
   {waitFor:'window.game?.ready && window.__frames >= 8'},
   {eval:`(()=>{const s=game.debug.stats();const t=window.telemetry;
    const nav=performance.getEntriesByType('navigation')[0];
    return {quality:game.debug.opts.quality,loader:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime),
      module:Math.round(nav.domInteractive),load:Math.round(nav.loadEventEnd),worker:t.worker,
      firstDraw:t.frame[0],nextFrame:t.frame[1],programs:t.links,linkWait:Math.round(t.linkWait),
      frame:s.frame,calls:s.render.calls,triangles:s.render.triangles};
   })()`}
 ]};
 const answer=await request(job);
 console.log(JSON.stringify({ok:answer.ok,measurement:answer.steps.at(-1)?.result,console:answer.console,errors:answer.errors}));
 if(!answer.ok)process.exitCode=1;
}
