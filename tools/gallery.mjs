// Assemble the local review copy from actual captures. No fetch or server needed.
import fs from 'node:fs';
import {wordmark} from '../src/marks.js';
import {lines} from '../src/course.js';

const read=path=>fs.readFileSync(path,'utf8');
const page=path=>JSON.parse(read(path));
const views=[
  ['title','Veyra Open'],['inspection','Inspect the face'],['needle-eye','Needle Eye'],
  ['guide','Razorback'],['photo','Photo mode'],['results','Round one'],
  ['score','Panel comparison'],['log','Run log'],['line','Your line']
];
const rig={helmet:'Helmet',pole:'Pole',chase:'Chase',map:'Face map',judges:'Judges',drone:'Drone'};
const pretty=file=>file.split('/').at(-1).replace(/\.png$/,'').replace(/^\d+[-_]/,'').replace(/[_-]/g,' ').replace(/^\w/,c=>c.toUpperCase());
function frame(item){
  const {path,t,speed,air,cam,y}=item;
  return [path.slice(4),pretty(path),rig[cam],t,+speed.toFixed(3),+air.toFixed(2),Math.round(-y)];
}
const sheet=dir=>page('out/'+dir+'/frames.json').map(frame);
const highlights=[
  ...sheet('shots'),...views.map(([file,label])=>['shots/'+file+'.png',label,'Interface']),
  ...sheet('board/shots')
];
const film=page('out/film-2/frames.json');
const moments=film.map(frame);
const log=Array.from(read('JOURNAL.md').matchAll(/^### (\d\d):(\d\d)\s+(?:—\s*)?(.+)$/gm),
  ([,h,m,title])=>[+h*60+ +m,title.trim()]);
const archive=fs.readdirSync('out/timeline').filter(p=>/^\d{4}_.*\.png$/.test(p)).sort().map(file=>{
  const time=+file.slice(0,2)*60+ +file.slice(2,4);
  const title=log.find(([n])=>n>=time)?.[1]||'Final checks';
  return ['timeline/'+file,title,file.slice(0,2)+':'+file.slice(2,4)+'   /   '+pretty(file)];
});
const features=lines[2].features.map(f=>[Math.max(0,film.findIndex(s=>s.d>=f.d)-2),f.name]);
moments.forEach((s,i)=>{
  s[1]=[...features].reverse().find(([idx])=>idx<=i)?.[1]||'Summit ridge';
  if(film[i].d>990)s[1]='Finish corral';
});
const data={views:highlights,film:moments,timeline:archive};
for(const [path] of Object.values(data).flat()){
  if(!fs.existsSync('out/'+path))throw Error('Missing image '+path);
}
const chapters={
  views:[[0,'Skis · Clear day'],[12,'Interface'],[21,'Board · First sun']],
  film:[[0,'Summit ridge'],...features,[moments.findIndex(s=>s[1]==='Finish corral'),'Finish corral']],
  timeline:archive.flatMap((s,i)=>archive[i-1]?.[1]===s[1]?[]:[[i,s[2].slice(0,5)+'   '+s[1]]])
};
const scriptData=value=>JSON.stringify(value).replaceAll('<','\\u003c');
const html=`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Rimefall · Field journal</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:dark;--ink:#081523;--line:#2e4052;--pale:#acc4d8;--lime:#daff39}
body{margin:0;background:var(--ink);color:#f1f6fc;font:15px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums}
main{width:min(96%,1720px);margin:auto;height:100vh;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr) auto;gap:14px;padding:0 12px}
header,nav,.control,.pair,.details,.caption{display:flex;align-items:center;gap:12px}
header{justify-content:space-between;min-height:70px;border-bottom:1px solid var(--line)}
.wordmark{width:148px;vertical-align:middle}
a{color:inherit;text-decoration:none}
button,select,.playlink{cursor:pointer;font:inherit;color:inherit;background:none;border:0;padding:10px 15px;border-radius:4px}
button:hover,select:hover,.playlink:hover{background:#1f3752;color:white}
nav button{font-weight:650;color:var(--pale)}
nav button[aria-pressed=true]{background:#233f5b;color:white}
.playlink{background:var(--lime);color:var(--ink);font-weight:750}
figure{margin:0;display:grid;min-height:0;grid-template-rows:minmax(0,1fr) auto;gap:13px}
#full{height:100%;min-height:0;background:#030a12;display:grid;place-items:center;position:relative;cursor:zoom-in}
img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
.caption,.details{justify-content:space-between}
.caption{gap:30px}
#heading{margin:0;font-size:clamp(17px,2.1vw,31px);font-weight:720;letter-spacing:-.025em;line-height:1.05}
.details{gap:26px;color:var(--pale);font-weight:600;font-size:14px}
.details strong{color:white;font-size:19px;margin-right:4px}
#meta{color:var(--lime);font-weight:700;letter-spacing:.06em;text-transform:uppercase;font-size:12px;margin-bottom:4px}
footer{border-top:1px solid var(--line);padding:13px 0 17px}
.control{gap:22px}
.pair{gap:2px}
.pair button{min-width:40px;font-size:18px;padding:8px}
#toggle{font-size:15px;font-weight:700;border:1px solid var(--line);width:76px}
select{border:1px solid var(--line);width:min(28vw,390px);padding:9px;background:var(--ink);min-width:0;text-overflow:ellipsis}
input{flex:1;min-width:0;accent-color:var(--lime);cursor:pointer;height:32px}
output{color:var(--pale);font-weight:650;font-size:14px;white-space:nowrap}
button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--lime);outline-offset:2px}
@media(max-width:830px){
 main{gap:10px;padding:0 5px}
 header{flex-wrap:wrap;padding:10px 0 6px;gap:8px}
 .wordmark{width:115px}
 nav{order:3;width:100%;gap:5px}
 nav button{flex:1}
 button,.playlink,select{padding:8px;font-size:13px}
 .control{flex-wrap:wrap;gap:8px}
 input{order:-1;flex:1 1 100%;margin:0}
 select{flex:1}
 .caption{align-items:flex-start;flex-direction:column;gap:6px}
 .details{width:100%;font-size:12px;gap:6px}
 .details strong{font-size:14px}
 .pair button{min-width:31px}
 footer{padding:3px 0 12px}
}
@media(max-height:510px) and (orientation:landscape){
 main{gap:5px}
 header{min-height:38px;padding:0;flex-wrap:nowrap}
 nav{width:auto;order:0}
 nav button{white-space:nowrap;flex:auto}
 .wordmark{width:85px}
 .caption {flex-direction:row;align-items:center}
 .details{width:auto}
 #heading{font-size:15px}
 #meta{font-size:10px;margin:0}
 figure{gap:4px}
 footer{padding:0 0 3px}
 .control{flex-wrap:nowrap;gap:6px}
 input{order:0;flex:1}
 select{flex:0 0 24%}
 button,select,.playlink,.pair button{padding:5px;font-size:12px}
}
</style></head>
<body><main>
<header><a href="../dist/index.html" aria-label="Open Rimefall">${wordmark}</a>
<nav aria-label="Collection"><button data-kind="views">Final views</button><button data-kind="film">Crow Flight</button><button data-kind="timeline">Timeline</button></nav>
<a class="playlink" href="../dist/index.html">Play Rimefall ↗</a></header>
<figure>
<a id="full" target="_blank" rel="noopener" title="Open full-size frame"><img id="image" alt=""></a>
<figcaption class="caption"><div><div id="meta"></div><h1 id="heading"></h1></div>
<div class="details" id="stats"></div></figcaption></figure>
<footer><div class="control">
<div class="pair"><button id="prev" aria-label="Previous frame" title="Previous (←)">←</button><button id="toggle" title="Play or pause (Space)">Play</button><button id="next" aria-label="Next frame" title="Next (→)">→</button></div>
<input id="seek" type="range" min="0" step="1" value="0" aria-label="Frame">
<output id="count"></output><select id="chapter" aria-label="Jump to chapter"></select>
</div></footer></main>
<script>
const data=${scriptData(data)}, chapters=${scriptData(chapters)};
const by=id=>document.getElementById(id), tabs=document.querySelectorAll('[data-kind]');
const photo=by('image'), seek=by('seek'), chapter=by('chapter');
let kind='',items=[],index=0,timer=0;
// A fast drag can cross dozens of frames before the browser has drawn one.
// Finish the current read, then fetch only the most recent requested frame.
let wanted='',reading=false,pending=false;
function present(){
  pending=false;
  if(reading||photo.getAttribute('src')===wanted)return;
  reading=true;
  photo.onload=photo.onerror=()=>{reading=false;present()};
  photo.src=wanted;
}
function play(on){
  clearInterval(timer);timer=0;
  if(on){
    if(index===items.length-1)draw(0);
    timer=setInterval(()=>{draw(index+1);if(index===items.length-1)play(false)},kind==='film'?500:kind==='timeline'?1400:2400);
  }
  by('toggle').textContent=timer?'Pause':'Play';
}
function draw(n){
  index=Math.min(items.length-1,Math.max(0,Math.floor(n)||0));
  const [file,title,cam,t,v,air,drop]=items[index];
  const cur=chapters[kind].filter(([n])=>n<=index).at(-1);
  chapter.value=String(cur[0]);
  seek.value=index;
  by('count').textContent=(index+1)+' / '+items.length;
  by('meta').textContent=kind==='views'&&cur[1]!==cam?cur[1]+'   /   '+cam:kind==='film'?'Crow Flight   /   '+cam:cam;
  by('heading').textContent=title;
  const stats=by('stats');stats.replaceChildren();
  if(t!=null)for(const [value,unit] of [[t.toFixed(1),'s'],[Math.round(v*3.6),'km/h'],[(air||0).toFixed(1),'m air'],[drop,'m down']]){
    const box=document.createElement('span'),num=document.createElement('strong');
    num.textContent=value;
    box.append(num,unit);stats.append(box);
  }
  photo.alt=title+' · '+cam;
  by('full').href=file;
  wanted=file;
  if(!pending){pending=true;requestAnimationFrame(present)}
}
function show(next,n=0){
  play(false);
  kind=next;items=data[next];
  tabs.forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.kind===kind)));
  chapter.replaceChildren(...chapters[kind].map(([v,k])=>new Option(k,v)));
  seek.max=items.length-1;
  draw(n);
}
function jump(n){play(false);draw(n)}
tabs.forEach(btn=>btn.onclick=()=>{location.hash=btn.dataset.kind;show(btn.dataset.kind)});
by('prev').onclick=()=>jump(index-1);
by('next').onclick=()=>jump(index+1);
by('toggle').onclick=()=>play(!timer);
seek.oninput=()=>jump(+seek.value);
chapter.onchange=()=>jump(+chapter.value);
document.addEventListener('keydown',e=>{
  if(e.altKey||e.ctrlKey||e.metaKey||e.target===chapter)return;
  const a={ArrowLeft:index-1,ArrowRight:index+1,Home:0,End:items.length-1};
  if(Object.hasOwn(a,e.code)){e.preventDefault();jump(a[e.code])}
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();play(!timer)}
});
document.addEventListener('visibilitychange',()=>{if(document.hidden)play(false)});
function openHash(){
  const [key,n]=location.hash.slice(1).split('/');
  show(Object.hasOwn(data,key)?key:'views',(+n||1)-1);
}
window.onhashchange=openHash;
openHash();
</script>
</body></html>`;
fs.writeFileSync('out/index.html',html);
console.log('out/index.html',Object.entries(data).map(([key,rows])=>key+' '+rows.length).join(', '));
