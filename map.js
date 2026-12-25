import {createGlobe} from './globe.js';
import {AU, EARTH_RADIUS, encounterFrame, norm, position, orbitLine, orbitalPoint, planets, planetOrbit} from './orbit.js';

const $ = id => document.getElementById(id);
const amber = '#ffb552';
const tau = 2 * Math.PI;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

export function surface(canvas) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  const ctx = canvas.getContext('2d');
  if (canvas.width !== Math.round(w*ratio) || canvas.height !== Math.round(h*ratio)) {
    canvas.width = Math.round(w*ratio);
    canvas.height = Math.round(h*ratio);
  }
  ctx.setTransform(ratio,0,0,ratio,0,0);
  ctx.clearRect(0,0,w,h);
  return [ctx,w,h];
}

function line(ctx, points, color, width = 1, dash = []) {
  ctx.beginPath();
  for (const p of points) ctx.lineTo(...p);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.setLineDash(dash);
  ctx.stroke();
}

function dot(ctx, x, y, r, color) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,tau);
  ctx.fillStyle = color;
  ctx.fill();
}

function label(ctx, text, x, y, color='#dee8fc') {
  ctx.save();
  ctx.shadowColor = '#02050a';
  ctx.shadowBlur = 6;
  ctx.font = '500 13px Geist, sans-serif';
  ctx.fillStyle = color;
  ctx.fillText(text,x,y);
  ctx.restore();
}

function track(ctx, points, marker, index) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = '#ff9300';
  ctx.shadowBlur = 10;
  line(ctx, [...points.slice(0,index),marker], '#ffbc61', 2.1);
  line(ctx, [marker,...points.slice(index)], '#ffbd65', 1.7,[7,8]);
  const dx = points.at(-1)[0]-points[0][0], dy = points.at(-1)[1]-points[0][1];
  if (Math.hypot(dx,dy)<70) {
    ctx.save();
    ctx.translate(...marker);
    ctx.rotate(Math.atan2(dy,dx));
    line(ctx,[[23,0],[44,0],[38,-4],[44,0],[38,4]],amber,1.6);
    ctx.restore();
  }
  for (const step of [-1,1]) {
    let [x,y] = marker, length = 0;
    for (let i = step < 0 ? index-1 : index; points[i]; i+=step) {
      const [a,b] = points[i];
      length += Math.hypot(a-x,b-y);
      if (length > 132) {
        ctx.save();
        ctx.translate(a,b);
        ctx.rotate(Math.atan2((b-y)*step, (a-x)*step));
        line(ctx,[[-6,-4],[0,0],[-6,4]],'#ffcf8b',2);
        ctx.restore();
        length = -105;
      }
      x = a; y = b;
    }
  }
  ctx.restore();
}

const colors = ['#acabb0','#eac193','#528dff','#db7251','#d0a380','#ebd3a1','#8fd5dc','#7296fc'];
const sizes = [4,6,8,5,12,10,8,8];
function sphere(ctx, x, y, r, color, glow = 0) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = glow;
  const g = ctx.createRadialGradient(x-r*.38,y-r*.4,0,x,y,r);
  g.addColorStop(0,'#fff4de');
  g.addColorStop(.48,color);
  g.addColorStop(1,glow ? '#ff9f23' : '#16203a');
  dot(ctx,x,y,r,g);
  ctx.restore();
}

export function createMap(redraw) {
  const space = $('space'), planet = $('planet'), target = $('target');
  const globe = createGlobe($('earth'));
  let frame, path, ellipse, worlds, samples, referenceDistance;
  let yaw=0, pitch=0, zoom=1, solar=false, actual=false;

  function setBody(item, center, preserveCamera=false) {
    samples = item.samples;
    referenceDistance = norm(position(samples,center));
    frame = encounterFrame(samples, center);
    path = samples.map(row => frame(row.slice(1)));
    ellipse = orbitLine(item.orbit);
    worlds = planets.map(name => orbitLine(planetOrbit(name,center)));
    if (!preserveCamera) reset();
  }

  function draw(time, vector) {
    const [grid,w,h] = surface($('grid'));
    const [ctx] = surface($('paths'));
    const mobile = w <= 760;
    const panel = $('inspector');
    const width = panel.hidden || mobile ? w : panel.getBoundingClientRect().left - 6;
    const height = $('timeline').getBoundingClientRect().top-space.getBoundingClientRect().top -
      (mobile && !panel.hidden ? 118 : 0);
    if (width<=0 || height<=0) return;
    let cx = width * (solar ? .5 : .44), cy = height*.52 + (mobile ? 10 : 6);
    let marker;
    if (solar) {
      const scale = Math.min(width*.29, height*.382)*zoom;
      const a = yaw + .64, b = pitch + .8;
      const project = ([x,y,z]) => [
        cx + scale*(x*Math.cos(a)+y*Math.sin(a)),
        cy - scale*((y*Math.cos(a)-x*Math.sin(a))*Math.cos(b) + z*Math.sin(b))
      ];
      const earth = orbitalPoint(planetOrbit('Earth',time),time);
      const asteroid = earth.map((n,i) => n+vector[i]/AU);
      const [mx,my] = project(asteroid);
      cx += clamp(mx,32,width-32)-mx;
      cy += clamp(my,mobile?74:97,Math.max(97,height-52))-my;
      marker = project(asteroid);
      const bodies = planets.map((name,i) => {
        line(grid,worlds[i].map(project),i===2?'#7caeff99':'#9eb2d64d');
        return project(orbitalPoint(planetOrbit(name,time), time));
      });
      line(grid,ellipse.map(project),amber,1.6);
      const light = ctx.createRadialGradient(cx,cy,10,cx,cy,100);
      light.addColorStop(0,'#ffac4066');
      light.addColorStop(.4,'#ff8e2717');
      light.addColorStop(1,'#ff882200');
      dot(ctx,cx,cy,100,light);
      sphere(ctx,cx,cy,zoom>.3 ? 16 : 5,'#ffcb5b',35);
      if (zoom > .3) label(ctx,'Sun',cx-12,cy+36);
      bodies.forEach(([x,y],i) => {
        if (i===2) {
          const side = x<94 ? 1 : -1;
          const ly = y + (y>height-90 ? -1 : 1)*35;
          line(ctx,[[x,y],[x+side*26,ly],[x+side*44,ly]],'#91c1ffb0');
          label(ctx,'Earth',x+(side===1?48:-80),ly+5,'#abd5ff');
          sphere(ctx,x,y,9,'#6198ff');
        } else {
          if (i===5) {
            ctx.beginPath();
            ctx.ellipse(x,y,18,5,-.36,0,tau);
            ctx.strokeStyle='#d4b482aa';
            ctx.lineWidth=3;
            ctx.stroke();
          }
          sphere(ctx,x,y,Math.min(sizes[i],scale*planetOrbit(planets[i],time).a*.11),colors[i]);
          const separation=Math.hypot(x-marker[0],y-marker[1]);
          if (zoom*planetOrbit(planets[i],time).a > .18 && separation>(i>=4?30:55)) {
            const left = x>width-72 || (i>=4 && x<marker[0]);
            label(ctx,planets[i],left?x-62:x+9,y-12);
          }
        }
      });
    } else {
      const radius = Math.max(28,Math.min(width*.232,height*.343));
      const angle = -.52, tilt = .58 + pitch;
      const project = ([x,y,z]) => {
        const u = x*Math.cos(yaw) + y*Math.sin(yaw);
        const v = (-x*Math.sin(yaw)+y*Math.cos(yaw))*Math.cos(tilt) + z*Math.sin(tilt);
        return [u*Math.cos(angle)-v*Math.sin(angle),u*Math.sin(angle)+v*Math.cos(angle)];
      };
      const [dx,dy] = project(frame(vector));
      const base = Math.min(radius*1.6/referenceDistance,
        (dx>0 ? width-cx-36 : cx-38)/Math.abs(dx || 1),
        (dy>0 ? height-cy-(mobile?65:50) : cy-(mobile?91:116))/Math.abs(dy || 1));
      const scale = Math.max(.001*radius/referenceDistance,base)*zoom;
      const r = scale*(actual ? EARTH_RADIUS : referenceDistance/1.6);
      cx -= dx*(scale-base);
      cy -= dy*(scale-base);
      const screen = ([x,y]) => [cx+x*scale,cy+y*scale];
      marker = screen([dx,dy]);
      const step = 10**Math.floor(Math.log10(125/scale));
      const interval = [1,2,5,10].find(n => n*step*scale>=88)*step;
      for (let i=1; i<=12; i++) {
        const size = interval*i*scale;
        grid.beginPath();
        grid.ellipse(cx,cy,size,size*Math.max(.06, Math.abs(Math.cos(tilt))),angle,0,tau);
        grid.strokeStyle = '#a5c8ff33';
        grid.lineWidth = .85;
        grid.stroke();
        for (let j=0;j<12;j++) {
          const [x,y]=screen(project([interval*i*Math.cos(j*tau/12),interval*i*Math.sin(j*tau/12),0]));
          dot(grid,x,y,1.3,'#abc6ee66');
        }
      }
      const size = r*2/.93;
      planet.style.cssText = 'width:'+size+'px;height:'+size+'px;left:'+(cx-size/2)+'px;top:'+(cy-size/2)+'px';
      globe.draw(yaw,pitch);
      const anchor = [cx-r*.59,cy+r*.74];
      const lx = anchor[0]-30, ly = anchor[1]+28;
      if (lx>65 && ly<height-14) {
        line(ctx,[anchor,[lx,ly],[lx-17,ly]],'#deebff9c');
        dot(ctx,...anchor,2.5,'#fff');
        label(ctx,'Earth',lx-58,ly+4);
      } else if (r<4) dot(ctx,cx,cy,2,'#fff');
      const next = samples.findIndex(row => row[0]>=time);
      track(ctx,path.map(p => screen(project(p))),marker,next<0 ? path.length : next);
    }
    target.hidden = false;
    target.style.left = marker[0]+'px';
    target.style.top = marker[1]+'px';
    target.classList.toggle('outer',solar && zoom<.3);
    target.classList.toggle('left',marker[0]+target.offsetWidth-14 > width);
  }

  function updateScale() {
    const button = $('scale');
    button.setAttribute('aria-pressed',solar ? zoom<.3 : actual);
    button.title = solar ? 'Switch between inner and outer planets' : 'Switch between enlarged Earth and true scale';
    button.querySelector('span').textContent = solar ? (zoom<.3 ? 'Inner planets' : 'All planets') :
      actual ? 'True scale' : 'Earth enlarged';
  }
  function reset() {
    zoom = 1; yaw = pitch = 0;
    updateScale();
    redraw();
  }
  function setSolar(value) {
    solar = value;
    planet.hidden = solar;
    $('near').setAttribute('aria-pressed', !solar);
    $('far').setAttribute('aria-pressed', solar);
    reset();
  }
  function magnify(factor) {
    zoom = clamp(zoom*factor,solar ? .042 : .3,solar ? 1.45 : 2.6);
    updateScale();
    redraw();
  }
  $('scale').onclick = () => {
    if (solar) zoom = zoom<.3 ? 1 : .042;
    else actual = !actual;
    updateScale();
    redraw();
  };
  $('closer').onclick = () => magnify(1.3);
  $('further').onclick = () => magnify(1/1.3);
  $('home').onclick = reset;
  space.onwheel = e => {e.preventDefault();magnify(Math.exp(-e.deltaY*.0018))};
  const pointers = new Map();
  const spread = () => {
    const [a,b] = pointers.values();
    return Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  };
  space.onpointerdown = e => {
    if(e.target !== space) return;
    space.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId,e);
  };
  space.onpointermove = e => {
    const old = pointers.get(e.pointerId);
    if (!old) return;
    const pinch = pointers.size===2 ? spread() : 0;
    pointers.set(e.pointerId,e);
    if (pinch) return magnify(spread()/pinch);
    yaw += (e.clientX-old.clientX)*.006;
    pitch = clamp(pitch+(e.clientY-old.clientY)*.006,-1.4,1.4);
    redraw();
  };
  space.onlostpointercapture = e => pointers.delete(e.pointerId);
  document.addEventListener('keydown', e => {
    if (e.target.matches('input') || e.ctrlKey || e.metaKey || $('about').open) return;
    if (e.key==='+' || e.key==='=') magnify(1.3);
    if (e.key==='-') magnify(1/1.3);
    if (e.key.toLowerCase()==='r') reset();
  });
  return {draw,setBody,setSolar};
}
