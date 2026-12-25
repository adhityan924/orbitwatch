import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {norm, position, encounterFrame, planetOrbit, planets, orbitLine, orbitalPoint, diff, skyDirection} from './orbit.js';

test('the equinox and solstices map to their equatorial directions', () => {
  assert.deepEqual(skyDirection([1,0,0]),{ra:0,dec:0});
  for (const sign of [-1,1]) {
    const {ra,dec}=skyDirection([0,sign,0]);
    assert.equal(ra,sign===1 ? 90 : 270);
    assert.ok(Math.abs(dec-sign*23.43928)<1e-6);
  }
});

const read = id => JSON.parse(readFileSync(new URL('./data/'+id+'.json',import.meta.url)));
const apophis = read('99942');
const t = Date.parse(apophis.date)/1000;

test('Apophis matches the Horizons centre sample and approach speed', () => {
  const p = position(apophis.samples,t);
  assert.deepEqual(p,[-19103.717,32303.589,6032.277]);
  assert.ok(Math.abs(norm(p)-38011.34)<.01);
  const v = diff(position(apophis.samples,t+1),position(apophis.samples,t-1));
  assert.ok(Math.abs(norm(v)/2-7.422539)<.001);
});

test('the clock clamps to track boundaries and reproduces JPL positions', () => {
  const rows = apophis.samples;
  for (const [s,...xyz] of rows) assert.deepEqual(position(rows,s),xyz);
  assert.deepEqual(position(rows,t-50000),rows[0].slice(1));
  assert.deepEqual(position(rows,t+50000),rows.at(-1).slice(1));
});

test('cubic interpolation beats a linear baseline on withheld JPL positions', t => {
  const rms = errors => Math.sqrt(errors.reduce((total,n)=>total+n*n,0)/errors.length);
  const linear=[], cubic=[];
  for (const {id,name} of read('catalog').items) {
    const {samples} = read(id.replaceAll(' ',''));
    const sparse = samples.filter((_,i)=>i%2===0);
    const start = cubic.length;
    for(let i=1;i<samples.length;i+=2) {
      const [s,...xyz] = samples[i];
      const midpoint = samples[i-1].slice(1).map((n,j)=>(n+samples[i+1][j+1])/2);
      linear.push(1000*norm(diff(midpoint,xyz)));
      cubic.push(1000*norm(diff(position(sparse,s),xyz)));
    }
    const baseline=rms(linear.slice(start)), actual=rms(cubic.slice(start));
    assert.ok(actual<baseline, name+' failed to improve on linear interpolation');
    if(id==='99942') {
      assert.ok(Math.max(...cubic.slice(start))<100);
      t.diagnostic(name+' RMS error in metres, linear '+baseline.toFixed(2)+', cubic '+actual.toFixed(2));
    }
  }
  t.diagnostic(cubic.length+' withheld positions, RMS error in metres, linear '+rms(linear).toFixed(2)+', cubic '+rms(cubic).toFixed(2));
});

test('the rotated encounter basis preserves range and forward direction for every pass', () => {
  for(const {id,date} of read('catalog').items) {
    const {samples} = read(id.replaceAll(' ',''));
    const center=Date.parse(date)/1000;
    const local=encounterFrame(samples,center);
    assert.ok(local(position(samples,center-30))[1]<0);
    assert.ok(local(position(samples,center+30))[1]>0);
    for (const [, ...xyz] of samples) assert.ok(Math.abs(norm(xyz)-norm(local(xyz)))<1e-6);
  }
});

test('solar paths close and obey each orbit’s perihelion and aphelion bounds', () => {
  for (const orbit of [apophis.orbit, ...planets.map(p=>planetOrbit(p,t))]) {
    const points = orbitLine(orbit);
    assert.ok(norm(diff(points[0],points.at(-1)))<1e-10);
    assert.ok(Math.abs(norm(points[0])-orbit.a*(1-orbit.e))<1e-9);
    assert.ok(Math.abs(norm(points[180])-orbit.a*(1+orbit.e))<1e-9);
    const r = norm(orbitalPoint(orbit,t));
    assert.ok(r>=orbit.a*(1-orbit.e) && r<=orbit.a*(1+orbit.e));
  }
});
