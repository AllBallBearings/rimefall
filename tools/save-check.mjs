// Exercise two browsing contexts on the same origin. The first sets a
// score and changes a drawing. The other changes a single preference.
import {request} from './request.mjs';
const steps=[{waitFor:'window.game&&game.ready'},
  {eval:`(()=>{
    const other=document.createElement('iframe');
    other.style.cssText='position:absolute;top:0;left:0;width:480px;height:270px;border:0;';
    other.src=location.pathname+'?view=title&freeze=1';
    document.body.append(other);
    window.other=other.contentWindow;
  })()`},
  {waitFor:'window.other?.game?.ready'},
  {eval:`(()=>{
    const d=other.game.debug;
    d.action('free');d.action('line:3');d.action('pin:2-0');d.action('line:0');
    d.action('lang');d.action('gate');d.action('go');d.advance(63,{});
    game.debug.action('sound');
    const saved=JSON.parse(localStorage.getItem('rimefall-1'));
    if(saved.settings.sound||saved.settings.language!=='zh'||!saved.pins.length)
      throw Error('Lost edits in alternating contexts');
  })()`},
  {waitFor:'other.document.querySelector(".clock-stop")!==null'},
  {eval:`(()=>{
    other.game.debug.action('pause');
    // Same event loop turn, before the queued storage notification.
    game.debug.action('set:music');
    const p=game.debug.info().profile,saved=JSON.parse(localStorage.getItem('rimefall-1'));
    if(!p.best||!p.runs||saved.best!==p.best)throw Error('Lost record');
    if(p.settings.language!=='en'||saved.settings.language!=='zh')throw Error('Changed live menu');
    return [p.best,p.runs,saved.settings.language,saved.settings.sound,saved.settings.music];
  })()`},
  {waitFor:'game.debug.timeline().saved?.score===game.debug.info().profile.best'},
  {eval:`(()=>{
    const d=game.debug;
    d.action('best');
    if(d.info().view!=='replay')throw Error('Lost film');
    return [d.info().view,d.timeline().saved.score];
  })()`}
];
const url=(process.argv.includes('--dist')?'/dist':'')+'/index.html?view=title&freeze=1';
const r=await request({url,size:[960,540],steps});
console.log(JSON.stringify({ok:r.ok,errors:r.errors,console:r.console,failed:r.failed,
  results:r.steps.filter(s=>s.result!==undefined||s.error)}));
if(!r.ok||r.errors?.length||r.failed?.length)process.exitCode=1;
