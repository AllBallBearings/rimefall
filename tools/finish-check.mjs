// Reach the final coast by skiing to it with the pilot, then give control
// back to the keyboard. Interrupt the celebration while the clock is stopped.
import {request} from './request.mjs';
const dist=process.argv.includes('--dist');
const steps=[{waitFor:'window.game&&game.ready'},
  {eval:`(()=>{
    const d=game.debug;
    d.view('results');d.action('next');d.action('gate');d.action('go');d.freeze();
    d.action('withdraw');
    if(d.info().profile.wins)throw Error('Demo awarded a win');
    d.view('rewind',74);d.action('back');d.advance(9,{});d.action('results');
    if(d.info().profile.best||d.info().profile.runs)throw Error('Demo awarded a record');
    // Simulate a single failed large write without affecting profile data.
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      if(key==='rimefall-best-run'){
        Storage.prototype.setItem=write;
        throw Error('Simulated storage limit');
      }
      return write.call(this,key,value);
    };
    return ['No demo wins or records',d.info().profile.wins,d.info().profile.runs];
  })()`}];
for(const [i,code] of ['Escape','KeyR','KeyT','KeyY','KeyP'].entries()){
  const mode=i===0?'comp':'free';
  steps.push({eval:`(()=>{
    const d=game.debug;
    d.action('home');d.action('${mode}');d.action('line:2');d.action('gate');d.action('go');
    d.advance(63,{});
    if(d.state().d>=1100||d.state().crashed)throw Error('Invalid run');
  })()`},
    {waitFor:'document.querySelector(".clock-stop")!==null'},
    {press:code},{wait:95},
    {eval:`(()=>{
      const d=game.debug,I=d.info(),r=I.active;
      if(I.view!=='results'||I.overlay||r.dnf||I.profile.runs!==${i+1}||
        I.profile.best<r.score.total||I.results.some(v=>v.dnf))throw Error('Lost score on ${code}');
      return ['${code}',I.mode,r.score.total,I.profile.runs,I.profile.best];
    })()`});
  if(!i)steps.push({eval:`(()=>{
    if(game.debug.timeline().saved)throw Error('Expected missing film');
  })()`});
  if(i===1)steps.push({eval:`(()=>{
    const d=game.debug;
    if(d.timeline().saved?.score!==d.info().profile.best)throw Error('Missing equal-score recovery');
    d.action('home');d.action('best');
    if(d.info().view!=='replay')throw Error('Missing record');
    d.action('back');d.action('again');
    if(d.info().line!==0||d.info().mode!=='free')throw Error('Lost actual best line');
    return ['Reopened record',d.info().line];
  })()`});
}
steps.push({eval:`(()=>{
  const d=game.debug;d.action('home');d.action('comp');d.action('gate');d.action('go');
  d.freeze();d.place(177,685,20,0);d.advance(4,{grab:'tail'});
  if(!d.state().crashed)throw Error('Expected a crash');
})()`},{press:'Escape'},{eval:`(()=>{
  const d=game.debug;
  if(d.info().view!=='crash')throw Error('Expected crash screen');
  d.action('results');
  const r=d.info().results[0];
  if(r.reason!=='grab'||!r.dnf)throw Error('Changed crash');
  return ['Crash',r.reason];
})()`});
const r=await request({url:(dist?'/dist':'')+'/index.html?view=title',size:[960,540],steps});
console.log(JSON.stringify({ok:r.ok,console:r.console,errors:r.errors,failed:r.failed,
  results:r.steps.filter(s=>s.result!==undefined||s.error)}));
if(!r.ok||r.errors?.length||r.failed?.length)process.exitCode=1;
