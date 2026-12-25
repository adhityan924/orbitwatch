import {createRock} from './globe.js';
import {createMap, surface} from './map.js';
import {LD, diff, norm, position, skyDirection} from './orbit.js';

const $ = id => document.getElementById(id);
const paths = {
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
  calendar:'M3 6q0-2 2-2h14q2 0 2 2v13q0 2-2 2H5q-2 0-2-2ZM3 10h18M8 2v5m8-5v5',
  down:'M6 9l6 6 6-6', up:'M6 15l6-6 6 6', right:'M9 6l6 6-6 6',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 16v-5m0-4v.5',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
  solar:'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 5A9 9 0 1 1 6 5M11 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0M14 3h.2',
  plus:'M5 12h14M12 5v14',minus:'M5 12h14', close:'M5 5l14 14M5 19 19 5',
  focus:'M3 9V5q0-2 2-2h4m6 0h4q2 0 2 2v4m0 6v4q0 2-2 2h-4m-6 0H5q-2 0-2-2v-4M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  scale:'M2 15 15 2l7 7L9 22ZM6 11l2 2m1-5 2 2m1-5 2 2',
  route:'M2 12h20M6 8l-4 4 4 4m12-8 4 4-4 4',
  speed:'M3 18a10 10 0 1 1 18 0ZM12 14l5-6M6 12h1m5-5v1',
  diameter:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 21 21 3',
  orbit:'M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M3 19C-2 12 18-2 21 5S6 26 3 19',
  external:'M14 3h7v7M21 3 10 14M10 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-5',
  play:'M6 3l14 9-14 9Z',pause:'M6 4h4v16H6ZM14 4h4v16h-4Z',
  back:'M5 5v14M19 5 9 12l10 7Z', next:'M19 5v14M5 5l10 7-10 7Z',
  crosshair:'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 2v4m0 12v4M2 12h4m12 0h4M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
};
function icon(el, name) {
  const fill = ['play','pause','back','next'].includes(name) ? 'currentColor' : 'none';
  el.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="'+fill+'"><path d="'+paths[name]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(i => icon(i,i.dataset.icon));

const dateFormat = new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const date = t => dateFormat.format(1000*t);
const clock = t => new Date(1000*t).toISOString().slice(11,19);
const seconds = iso => Date.parse(iso)/1000;
const km = d => Math.round(d).toLocaleString('en-US');
const ld = d => (d/LD).toFixed(d<LD ? 3 : 2);
function tag(name, text) {
  const node = document.createElement(name);
  node.textContent = text;
  return node;
}

let item, center, start, end, time, distances;
let following=false, refreshing=false, retryAt=0, snapshotDate;
let catalog = [], online = false, rate = 60, playing = false, frame, lastTick;
const params = new URLSearchParams(location.search);
const map = createMap(render);
const rock = createRock($('rock'));
const panel = $('inspector'), query = $('query'), results = $('results');
$('timeline').inert = true;

function chart(distance) {
  if (!$('chart').clientWidth) return;
  const [ctx,w,h] = surface($('chart'));
  const min = Math.min(...distances), max = Math.max(...distances);
  const y = d => 6+(h-14)*(max-d)/(max-min || 1);
  const x = fraction => 4+(w-8)*fraction;
  ctx.beginPath();
  distances.forEach((v,i) => ctx.lineTo(x(i/(distances.length-1)), y(v)));
  ctx.strokeStyle='#ffb552';
  ctx.lineWidth=1.6;
  ctx.stroke();
  const gradient = ctx.createLinearGradient(0,0,0,h);
  gradient.addColorStop(0,'#ffb5524d');
  gradient.addColorStop(1,'#ffb55204');
  ctx.lineTo(w-4,h); ctx.lineTo(4,h);
  ctx.fillStyle=gradient;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x((time-start)/(end-start)), y(distance),3.5,0,Math.PI*2);
  ctx.fillStyle='#ffbf66';
  ctx.fill();
}

function ruler() {
  const [ctx,w,h] = surface($('ruler'));
  const x = t => 8+(t-start)*(w-16)/(end-start);
  const hours = w<390 ? 6 : w<650 ? 4 : 3;
  const step = hours*360;
  ctx.font='11px Geist, sans-serif';
  ctx.textAlign='center';
  for(let k=Math.ceil(start/step); k*step<=end; k++) {
    const p = Math.round(x(k*step));
    const major = k%10===0;
    const size = major?15:k%5===0?10:6;
    ctx.fillStyle = major?'#aab8ce':'#63748d';
    ctx.fillRect(p,h-5-size,1,size);
    if(major && p>15 && p<w-15) ctx.fillText(clock(k*step).slice(0,5),p,h-27);
  }
  const p=x(time);
  ctx.fillStyle='#ffb552';
  ctx.fillRect(p-1,3,2,h-4);
  ctx.beginPath();
  ctx.moveTo(p-5,2);ctx.lineTo(p+5,2);ctx.lineTo(p,9);
  ctx.fill();
}

function render() {
  if (!item) return;
  const vector = position(item.samples,time);
  const distance = norm(vector);
  if (item.trackCenter) {
    const from=Math.max(start,time-5), to=Math.min(end,time+5);
    const speed=norm(diff(position(item.samples,to),position(item.samples,from)))/(to-from);
    $('speed').textContent=speed.toFixed(2)+' km/s';
  }
  const {ra,dec} = skyDirection(vector);
  const minutes = Math.round(ra*4)%1440;
  $('direction').textContent = Math.floor(minutes/60)+'h '+String(minutes%60).padStart(2,'0')+'m  '+(dec>=0?'+':'')+dec.toFixed(1)+'°';
  $('km').textContent = km(distance);
  $('km').closest('.distance').classList.toggle('wide',distance>=1e6);
  $('ld').textContent = ld(distance)+' lunar distances';
  $('date').textContent = date(time);
  $('time').textContent = clock(time);
  $('seek').value = 10000*(time-start)/(end-start);
  $('seek').setAttribute('aria-valuetext',date(time)+' '+clock(time)+' UTC');
  $('mobileExpand').firstElementChild.textContent = km(distance)+' km from Earth';
  map.draw(time,vector);
  rock.draw();
  ruler();
  chart(distance);
}

function setPlaying(on) {
  if (on) stopFollowing();
  cancelAnimationFrame(frame);
  playing = on;
  $('play').setAttribute('aria-label',on?'Pause':'Play');
  icon($('play').firstElementChild,on?'pause':'play');
  if (!on) return;
  if (time>=end) time=start;
  lastTick = performance.now();
  function tick(now) {
    time = Math.min(end,time+Math.min(250,now-lastTick)*rate/1000);
    lastTick = now;
    render();
    if (time<end) frame=requestAnimationFrame(tick);
    else setPlaying(false);
  }
  frame=requestAnimationFrame(tick);
}

function seek(t) {
  stopFollowing();
  setPlaying(false);
  time = Math.max(start,Math.min(t,end));
  render();
}
$('play').onclick = () => setPlaying(!playing);
$('jump').onclick = () => item.trackCenter ? load(item.id,params.get('date'),'fresh') : seek(center);
$('now').onclick = () => following ? stopFollowing() : load(item?.id || '99942',params.get('date'),'now');
$('prev').onclick = () => seek(time-600);
$('next').onclick = () => seek(time+600);
$('seek').oninput = e => seek(start+(end-start)*e.target.value/10000);
$('plot').onclick = e => {
  const rect = $('plot').getBoundingClientRect();
  if (!e.detail) return $('jump').click();
  seek(start+(end-start)*(e.clientX-rect.left-4)/(rect.width-8));
};
document.addEventListener('visibilitychange',()=>{if (document.hidden) setPlaying(false);else followClock()});

function details(visible, expanded=false) {
  panel.hidden = !visible;
  $('restore').hidden = visible;
  panel.classList.toggle('open',expanded);
  $('mobileExpand').setAttribute('aria-expanded',expanded);
  panel.scrollTop = 0;
  render();
}
$('dismiss').onclick = () => details(false);
$('restore').onclick = $('target').onclick = () => {
  details(true,matchMedia('(max-width:760px)').matches);
  if (innerWidth>760 && !matchMedia('(prefers-reduced-motion:reduce)').matches)
    panel.animate([{opacity:.65},{opacity:1}],240);
};
$('mobileExpand').onclick = () => details(true,!panel.classList.contains('open'));

function select(data, preserve=false) {
  const now=Date.now()/1000;
  if (data.trackCenter && (now<data.samples[0][0] || now>data.samples.at(-1)[0]))
    throw new Error('Current time falls outside the JPL track. Check the device clock.');
  item = data;
  const approach=seconds(item.date);
  center = seconds(item.trackCenter || item.date);
  following=Boolean(item.trackCenter);
  time=following ? now : center;
  retryAt=0;
  $('now').setAttribute('aria-pressed',following);
  $('now').title=following?'Pause current tracking':'Track the current UTC position';
  $('freshness').classList.remove('stale');
  $('freshness').textContent=following ? 'JPL checked '+clock(seconds(item.checkedAt))+' UTC' :
    item.snapshotDate ? 'Replay · Saved '+date(seconds(item.snapshotDate)) : 'Replay · NASA JPL';
  start = item.samples[0][0];
  end = item.samples.at(-1)[0];
  distances = item.samples.map(([,x,y,z])=>Math.hypot(x,y,z));
  $('name').textContent = $('targetName').textContent = $('restore').querySelector('span').textContent = item.name;
  $('name').classList.toggle('long',item.name.length>10);
  $('target').setAttribute('aria-label','Show '+item.name+' details');
  $('designation').textContent = item.id===item.name ? 'Near-Earth asteroid' : [item.id,...item.aliases.slice(0,1)].join('  ·  ');
  $('when').replaceChildren(date(approach),tag('small',clock(approach)+' UTC'));
  $('miss').textContent = km(item.distance)+' km';
  $('speed').textContent = item.speed.toFixed(2)+' km/s';
  $('speedLabel').textContent = following ? 'Relative speed' : 'Speed at pass';
  $('sizeLabel').textContent = item.sizeRange ? 'Est. diameter' : 'Diameter';
  $('diameter').textContent = item.diameter ? (item.diameter>=1000 ? +(item.diameter/1000).toFixed(2)+' km' : +item.diameter.toFixed(1)+' m')
    : item.sizeRange ? item.sizeRange.join('–')+' m' : 'Unknown';
  $('className').textContent = item.className || 'Unknown';
  $('source').href = 'https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr='+encodeURIComponent(item.id);
  $('timeline').inert = false;
  map.setBody(item,center,preserve);
  if (preserve) render();
  else details(true);
}

function stopFollowing() {
  if(!following) return;
  following=false;
  $('now').setAttribute('aria-pressed',false);
  $('now').title='Track the current UTC position';
  $('freshness').textContent='Simulation · JPL checked '+clock(seconds(item.checkedAt))+' UTC';
}

async function followClock() {
  if(!following || document.hidden) return;
  const now=Date.now()/1000;
  if(now>=start && now<=end) {
    time=now;
    render();
  }
  if(refreshing || now<retryAt || now<center+1800) return;
  refreshing=true;
  const revision=request;
  try {
    const args=new URLSearchParams({q:item.id});
    const pass=params.get('date');
    if(pass && seconds(pass)>now) args.set('date',pass);
    let data;
    try {
      data=await get('/api/now?'+args);
    } catch(error) {
      if(!args.has('date') || error.status!==404 || !following || request!==revision) throw error;
      args.delete('date');
      data=await get('/api/now?'+args);
    }
    if(following && request===revision) {
      if(pass && !args.has('date')) {
        params.delete('date');
        history.replaceState(null,'','?'+params);
      }
      select(data,true);
    }
  } catch {
    if(following && request===revision) {
      retryAt=now+300;
      $('freshness').classList.add('stale');
      $('freshness').textContent='Update failed · Last check '+clock(seconds(item.checkedAt))+' UTC';
      if (now>end) {
        stopFollowing();
        $('freshness').textContent='Track expired · Select Now to retry';
      }
    }
  } finally { refreshing=false }
}
setInterval(followClock,1000);

let dustFrame;
function shiftScale(outward) {
  cancelAnimationFrame(dustFrame);
  const canvas=$('dust'), reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const {clientWidth:w,clientHeight:h}=canvas;
  const panel=$('inspector');
  const cx=(w<=760||panel.hidden?w:panel.offsetLeft)/2;
  const bottom=$('timeline').getBoundingClientRect().top-canvas.getBoundingClientRect().top;
  const cy=(bottom-(w<=760&&!panel.hidden?118:0))*.52;
  const radius=Math.hypot(cx,cy);
  canvas.width=w; canvas.height=h;
  const ctx=canvas.getContext('2d');
  if(!ctx||reduced.matches)return;
  const start=performance.now(), count=w<760?240:720;
  function drift(now) {
    const t=Math.max(0,(now-start)/820);
    ctx.clearRect(0,0,w,h);
    if(t>=1||reduced.matches||document.hidden){canvas.width=1;return}
    const flight=outward?t:1-t;
    const scale=radius*(.12+1.45*flight**2);
    const tail=1-.19*Math.sin(Math.PI*t);
    ctx.save();
    ctx.translate(cx,cy);
    ctx.rotate(.35*flight);
    for(let depth=1;depth<=4;depth++){
      ctx.strokeStyle=depth===4?'#ffe0a5':'#9fcbff';
      ctx.globalAlpha=.17*depth*Math.sin(Math.PI*t)**2;
      ctx.lineWidth=.36+.25*depth;
      ctx.beginPath();
      for(let i=depth;i<=count;i+=4){
        const a=i*2.39996,r=(.12+Math.sqrt(i/count))*(.4+.22*depth)*scale;
        const x=r*Math.cos(a),y=r*Math.sin(a);
        ctx.moveTo(x*tail,y*tail);ctx.lineTo(x,y);
      }
      ctx.stroke();
    }
    ctx.restore();
    dustFrame=requestAnimationFrame(drift);
  }
  dustFrame=requestAnimationFrame(drift);
}
function view(solar) {
  if($(solar?'far':'near').getAttribute('aria-pressed')!=='true')shiftScale(solar);
  map.setSolar(solar);
  if(solar) params.set('view','solar');
  else params.delete('view');
  history.replaceState(null,'','?'+params);
}
$('near').onclick = () => view(false);
$('far').onclick = () => view(true);
map.setSolar(params.get('view')==='solar');

let highlight = -1;
function popover(id) {
  for(const [menu, trigger] of [['results','query'],['approaches','upcoming'],['rates','rate']]) {
    $(menu).hidden = menu!==id;
    $(trigger).setAttribute('aria-expanded',menu===id);
  }
}
$('rate').onclick = () => popover($('rates').hidden?'rates':null);
for (const n of [1,60,300,900,1800]) {
  const btn=tag('button',n+'×');
  btn.setAttribute('aria-pressed',n===rate);
  btn.onclick=()=>{
    rate=n;
    for(const b of $('rates').children) b.setAttribute('aria-pressed',b===btn);
    $('rate').firstElementChild.textContent=btn.textContent;
    popover();
    $('rate').focus();
  };
  $('rates').append(btn);
}
$('guide').onclick=()=>{setPlaying(false);$('about').showModal()};
$('about').onclick=e=>{
  const {left,right,top,bottom}=$('about').getBoundingClientRect();
  if(e.clientX<left || e.clientX>right || e.clientY<top || e.clientY>bottom) $('about').close();
};
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#searchBox,#upcoming,#approaches,#rateBox')) popover();
});
document.addEventListener('keydown',e=>{
  if ($('about').open) return;
  if (e.key==='Escape') {popover();query.blur()}
  if (e.key==='/' && e.target!==query && !e.metaKey && !e.ctrlKey) {
    e.preventDefault();query.focus();
  }
});

function options(menu, items, title, live=false) {
  menu.replaceChildren(tag('h3',title));
  for(const entry of items) {
    const btn=tag('button','');
    btn.classList.toggle('current',item?.id===entry.id);
    const left=tag('span','');
    left.append(tag('b',entry.name),tag('small',date(seconds(entry.date))));
    btn.append(left,tag('span',km(entry.distance)+' km'));
    btn.onclick=()=>load(entry.id,live ? entry.date : null,live?'pass':menu===results && online?'now':'saved');
    menu.append(btn);
  }
}
const clean = s=>s.toLowerCase().replace(/\s+/g,'');
function search() {
  const q=clean(query.value);
  const matches=catalog.filter(a=>q ? [a.name,a.id,a.id+a.name,...a.aliases].some(s=>clean(s).includes(q)) : a.featured);
  matches.sort((a,b)=>Number(clean(b.id)===q)-Number(clean(a.id)===q));
  options(results,matches,q ? 'Saved close approaches' : 'Featured · Saved close approaches');
  if (!matches.length) results.append(tag('p',online ? 'Press Enter to search NASA JPL.' : 'No saved match. Try Apophis or Bennu.'));
  highlight=-1;
  popover('results');
}
query.onfocus=query.oninput=query.onclick=search;
query.onkeydown=e=>{
  if (!['ArrowDown','ArrowUp'].includes(e.key)) return;
  e.preventDefault();
  if(results.hidden) search();
  const choices=results.querySelectorAll('button');
  if(!choices.length) return;
  highlight = e.key==='ArrowDown' ? (highlight+1)%choices.length : highlight<=0 ? choices.length-1 : highlight-1;
  choices.forEach((btn,i)=>btn.classList.toggle('active',i===highlight));
  choices[highlight].scrollIntoView({block:'nearest'});
};
$('search').onsubmit=e=>{
  e.preventDefault();
  const buttons=results.querySelectorAll('button');
  const term=query.value.trim();
  if(highlight>=0 && buttons[highlight]) return buttons[highlight].click();
  const exact=catalog.find(a=>[a.name,a.id,a.id+a.name,...a.aliases].some(s=>clean(s)===clean(term)));
  if(exact) return load(exact.id);
  if(term && (online || !buttons.length || /^\d+$/.test(term))) return load(term);
  buttons[0]?.click();
};
let passRequest=0;
$('upcoming').onclick=async()=>{
  if(!$('approaches').hidden) return popover();
  const revision=++passRequest;
  const menu=$('approaches');
  popover('approaches');
  if(online) {
    menu.replaceChildren(tag('p','Checking NASA JPL…'));
    try {
      const data=await get('/api/upcoming');
      if(revision!==passRequest) return;
      options(menu,data.items,'Upcoming approaches',true);
      if(!data.items.length) menu.append(tag('p','No passes within ten lunar distances in the next 30 days.'));
      menu.append(tag('p','JPL data for '+date(seconds(data.asOf))+' · Next 30 days'));
      return;
    } catch {
      if(revision!==passRequest) return;
    }
  }
  const upcoming=catalog.filter(a=>!a.featured && seconds(a.date)>=Date.now()/1000).sort((a,b)=>a.date.localeCompare(b.date));
  options(menu,upcoming,'Upcoming approaches');
  if (online) menu.append(tag('p','Live list unavailable. Showing saved passes.'));
  if (!upcoming.length) menu.append(tag('p','No future passes remain in the saved window.'));
  menu.append(tag('p',$('catalogTime').textContent));
};

const replayOnly=location.hostname.endsWith('.github.io')
let savedDate
async function get(path) {
  if(replayOnly){
    if(path==='/api/catalog'){
      const data=await readJSON('data/catalog.json')
      savedDate=data.asOf
      return {...data,online:false}
    }
    const id=new URL(path,location.origin).searchParams.get('q')
    const entry=catalog.find(a=>a.id===id)
    if(!entry)throw new Error('Choose one of the 14 saved encounters. Live queries require the local server.')
    const data=await readJSON('data/'+entry.id.replaceAll(' ','')+'.json')
    return {...data,snapshotDate:savedDate}
  }
  return readJSON(path)
}
async function readJSON(path) {
  const response = await fetch(path);
  const data=await response.json();
  if(!response.ok) throw Object.assign(new Error(data.error),{status:response.status});
  return data;
}
let request=0, messageTimer;
async function load(id, passDate, mode=online?'now':'saved') {
  const revision=++request;
  clearTimeout(messageTimer);
  setPlaying(false);
  popover();
  query.blur();
  query.value='';
  $('notice').hidden=false;
  $('notice').textContent=mode==='now'?'Checking NASA JPL…':'Loading trajectory…';
  try {
    const args = new URLSearchParams({q:id});
    if(passDate) args.set('date',passDate);
    if(mode==='fresh') args.set('fresh','1');
    const data=await get((mode==='now'?'/api/now?':'/api/asteroid?')+args);
    if (revision!==request) return;
    setPlaying(false);
    select(data);
    params.set('mode',mode);
    params.set('id',item.id);
    if(passDate) params.set('date',passDate);
    else params.delete('date');
    history.replaceState(null,'','?'+params);
    $('notice').hidden=true;
  } catch(error) {
    if(revision!==request) return;
    const fallback=catalog.find(a=>a.id===id);
    if(mode!=='saved' && (!item || (fallback && item.id!==id && (!passDate || passDate===fallback.date)))) {
      await load(fallback?.id || '99942',null,'saved');
      if(request!==revision+1 || !item) return;
      $('freshness').classList.add('stale');
      $('freshness').textContent='Saved replay · '+snapshotDate;
    }
    $('notice').hidden=false;
    $('notice').textContent=error instanceof TypeError ? 'Unable to load data. Check the local server.' : error.message;
    if(item) messageTimer=setTimeout(()=>{$('notice').hidden=true},9000);
  }
}

function resize() {
  query.placeholder=innerWidth<370 ? 'Find asteroid' : 'Search asteroids by name or ID';
  if (innerWidth<=760 && innerWidth>=370) query.placeholder='Search by name or ID';
  render();
}
window.addEventListener('resize',resize);
resize();
document.fonts.ready.then(render);
async function openTracker() {
  let id=params.get('id');
  let passDate=params.get('date');
  try {
    const data=await get('/api/catalog');
    catalog=data.items;
    online=data.online;
    snapshotDate=date(seconds(data.asOf));
    $('now').hidden=!online;
    $('catalogTime').textContent='JPL snapshot from '+snapshotDate+'.';
    if(document.activeElement===query) search();
    if(online && !id) {
      $('notice').textContent='Finding the next Earth approach…';
      const upcoming=await get('/api/upcoming');
      id=upcoming.items[0]?.id;
      passDate=upcoming.items[0]?.date;
    }
  } catch {
    if(!catalog.length) $('catalogTime').textContent='Catalog unavailable. Try a name or ID.';
  }
  if(request) return;
  const mode=params.get('mode') || (params.has('date')?'pass':id && params.has('id')?'saved':undefined);
  load(id || '99942',passDate,replayOnly?'saved':mode);
}
openTracker();
