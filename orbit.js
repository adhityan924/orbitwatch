export const AU = 149597870.7;
export const LD = 384400;
export const EARTH_RADIUS = 6371;
const rad = Math.PI / 180;
export const norm = p => Math.hypot(...p);
export const unit = p => p.map(n => n / (norm(p) || 1));
export const dot = (p, q) => p.reduce((sum, v, i) => sum + v * q[i], 0);
export const diff = (p, q) => p.map((v, i) => v - q[i]);
export const cross = ([a,b,c], [x,y,z]) => [b*z-c*y, c*x-a*z, a*y-b*x];

// Local cubic interpolation keeps the path smooth at the sharpest part of a close pass.
export function position(rows, t) {
  let lo = 0, hi = rows.length - 1;
  if (t <= rows[0][0]) return rows[0].slice(1);
  if (t >= rows[hi][0]) return rows[hi].slice(1);
  while (hi - lo > 1) {
    const mid = (hi + lo) >> 1;
    if (rows[mid][0] > t) hi = mid;
    else lo = mid;
  }
  const a = rows[Math.max(0, lo - 1)], b = rows[lo], c = rows[hi], d = rows[Math.min(hi + 1, rows.length - 1)];
  const dt = c[0] - b[0], f = (t - b[0]) / dt;
  return [1,2,3].map(i => {
    const m = dt * (c[i] - a[i]) / (c[0] - a[0]);
    const n = dt * (d[i] - b[i]) / (d[0] - b[0]);
    return b[i] + (c[i] - b[i]) * f*f*(3-2*f) + f*(1-f)*(m*(1-f)-n*f);
  });
}

// JPL tables 2a and 2b cover the later encounters beyond the short-range table's 2050 cutoff.
const elements = {
  Mercury: [[0.38709843,0.20563661,7.00559432,252.25166724,77.45771895,48.33961819],
    [0,0.00002123,-0.00590158,149472.67486623,0.15940013,-0.12214182]],
  Venus: [[0.72332102,0.00676399,3.39777545,181.9797085,131.76755713,76.67261496],
    [-2.6e-7,-0.00005107,0.00043494,58517.8156026,0.05679648,-0.27274174]],
  Earth: [[1.00000018,0.01673163,-0.00054346,100.46691572,102.93005885,-5.11260389],
    [-3e-8,-0.00003661,-0.01337178,35999.37306329,0.3179526,-0.24123856]],
  Mars: [[1.52371243,0.09336511,1.85181869,-4.56813164,-23.91744784,49.71320984],
    [9.7e-7,0.00009149,-0.00724757,19140.29934243,0.45223625,-0.26852431]],
  Jupiter: [[5.20248019,0.0485359,1.29861416,34.33479152,14.27495244,100.29282654],
    [-0.00002864,0.00018026,-0.00322699,3034.90371757,0.18199196,0.13024619], [-0.00012452,0.0606406,-0.35635438,38.35125]],
  Saturn: [[9.54149883,0.05550825,2.49424102,50.07571329,92.86136063,113.63998702],
    [-0.00003065,-0.00032044,0.00451969,1222.11494724,0.54179478,-0.25015002], [0.00025899,-0.13434469,0.87320147,38.35125]],
  Uranus: [[19.18797948,0.0468574,0.77298127,314.20276625,172.43404441,73.96250215],
    [-0.00020455,-0.0000155,-0.00180155,428.49512595,0.09266985,0.05739699], [0.00058331,-0.97731848,0.17689245,7.67025]],
  Neptune: [[30.06952752,0.00895439,1.7700552,304.22289287,46.68158724,131.78635853],
    [0.00006447,0.00000818,0.000224,218.46515314,0.01009938,-0.00606302], [-0.00041348,0.68346318,-0.10162547,7.67025]],
};
export const planets = Object.keys(elements);
export const jd = seconds => seconds / 86400 + 2440587.5;

export function planetOrbit(name, t) {
  const [base, rate, [b,c,s,f]=[0,0,0,0]] = elements[name];
  const epoch = jd(t);
  const T = (epoch - 2451545)/36525;
  const [a,e,i,L,peri,om] = base.map((x,k) => x + rate[k]*T);
  const ma = L-peri + b*T*T + c*Math.cos(f*T*rad) + s*Math.sin(f*T*rad);
  return {a,e,i,om,w:peri-om,ma,epoch};
}

export function skyDirection([x,y,z]) {
  const tilt = 23.43928*rad;
  const north = Math.sin(tilt)*y + Math.cos(tilt)*z;
  const east = Math.cos(tilt)*y - Math.sin(tilt)*z;
  const ra = (Math.atan2(east,x)/rad + 360)%360;
  const dec = Math.atan2(north,Math.hypot(x,east))/rad;
  return {ra,dec};
}

function cartesian({a,e,i,om,w}, E) {
  const x = a*(Math.cos(E)-e), y = a*Math.sqrt(1-e*e)*Math.sin(E);
  const u = x*Math.cos(w*rad) - y*Math.sin(w*rad);
  const v = x*Math.sin(w*rad) + y*Math.cos(w*rad);
  return [u*Math.cos(om*rad) - v*Math.cos(i*rad)*Math.sin(om*rad),
          u*Math.sin(om*rad) + v*Math.cos(i*rad)*Math.cos(om*rad),
          v*Math.sin(i*rad)];
}

export function orbitalPoint(orbit, seconds) {
  const {e, ma, epoch, a} = orbit;
  const m = (ma*rad + (jd(seconds)-epoch)*0.01720209895 / a**1.5) % (2*Math.PI);
  let E = e < 0.8 ? m : Math.sign(m)*Math.PI;
  for (let k=0; k<20; k++) {
    const step = (E-e*Math.sin(E)-m)/(1-e*Math.cos(E));
    E -= step;
    if (Math.abs(step)<1e-10) break;
  }
  return cartesian(orbit, E);
}

export function orbitLine(orbit) {
  return Array.from({length:361}, (_, i) => cartesian(orbit, i*rad));
}

export function encounterFrame(rows, center) {
  const x = unit(position(rows, center));
  const v = diff(position(rows, center+5), position(rows, center-5));
  const z = unit(cross(x, v)), y = cross(z, x);
  return point => [dot(point,x), dot(point,y), dot(point,z)];
}
