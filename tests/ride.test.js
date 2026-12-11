import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initRide, updateRide } from '../js/core/ride.js';
import { offset } from '../js/core/geo.js';

// Rechte route naar het oosten: 500 m aanloop, bordjes S1–S2–S3 (elk 1 km), 300 m uitloop.
const P0 = { lat: 52.0, lon: 5.0 };
const east = (m) => offset(P0, 90, m);
const line = (from, to) => { const o = []; for (let m = from; m <= to; m += 100) o.push(east(m)); return o; };
const sign = (id, m) => ({ nodeId: id, ref: String(id), ...east(m) });
const route = {
  legs: [
    { kind: 'approach', coords: line(0, 500) },
    { kind: 'nodes', coords: line(500, 2500) },
    { kind: 'exit', coords: [...line(2500, 2800)] },
  ],
  signs: [sign(1, 500), sign(2, 1500), sign(3, 2500)],
};
const fix = (m, northM = 0, accuracy = 10, time) => ({ ...offset(east(m), 0, northM), accuracy, ...(time != null ? { time } : {}) });

test('begin: aanloop naar het eerste bordje', () => {
  const s = initRide(route);
  assert.equal(s.nextSignIdx, 0);
  assert.equal(s.phase, 'approach');
  const s2 = updateRide(s, fix(100));
  assert.ok(Math.abs(s2.distanceToNext - 400) < 5);
  assert.ok(Math.abs(s2.bearingToNext - 90) < 1);
});

test('binnen 30 m van een bordje schuift hij door', () => {
  const s = updateRide(initRide(route), fix(480));
  assert.equal(s.nextSignIdx, 1);
  assert.equal(s.phase, 'nodes');
});

test('bordje gemist: verder langs de route en dichter bij het volgende', () => {
  let s = updateRide(initRide(route), fix(500));
  s = updateRide(s, fix(2100));
  assert.equal(s.nextSignIdx, 2);
});

test('naast de route: twee keer achter elkaar meer dan 75 m', () => {
  const s = initRide(route);
  const once = updateRide(s, fix(1000, 100));
  assert.equal(once.offRoute, false, 'één uitschieter is nog geen melding');
  assert.equal(updateRide(once, fix(1010, 100)).offRoute, true);
  assert.equal(updateRide(updateRide(s, fix(1000, 60)), fix(1010, 60)).offRoute, false);
});

test('een sprong die sneller is dan fietsen wordt genegeerd', () => {
  let s = updateRide(initRide(route), fix(480, 0, 10, 0));
  assert.equal(s.nextSignIdx, 1);
  // 2 km verder binnen 5 s = 400 m/s: onmogelijk
  const s2 = updateRide(s, fix(2490, 0, 10, 5000));
  assert.equal(s2.nextSignIdx, 1);
  // na 5 minuten is dezelfde plek wel geloofwaardig
  assert.equal(updateRide(s, fix(2490, 0, 10, 300000)).nextSignIdx, 3);
});

test('onnauwkeurige gps verandert niets', () => {
  const s = initRide(route);
  const s2 = updateRide(s, fix(1000, 200, 120));
  assert.equal(s2.offRoute, false);
  assert.equal(s2.nextSignIdx, 0);
  const s3 = updateRide(s, fix(490, 0, 120));
  assert.equal(s3.nextSignIdx, 0);
});

test('na het laatste bordje: uitloop, en aangekomen bij het eind', () => {
  let s = updateRide(initRide(route), fix(500));
  s = updateRide(s, fix(1500));
  s = updateRide(s, fix(2500));
  assert.equal(s.phase, 'exit');
  s = updateRide(s, fix(2790));
  assert.equal(s.phase, 'done');
});

test('rondje: start- en eindbordje zijn hetzelfde knooppunt', () => {
  const loopRoute = {
    legs: [{ kind: 'nodes', coords: [...line(0, 1000), ...line(0, 900).reverse()] }],
    signs: [sign(1, 0), sign(2, 1000), sign(1, 0)],
  };
  let s = updateRide(initRide(loopRoute), fix(0));
  assert.equal(s.nextSignIdx, 1);
  s = updateRide(s, fix(300));
  assert.equal(s.nextSignIdx, 1, 'niet meteen doorschuiven naar het eindbordje');
  s = updateRide(s, fix(1000));
  assert.equal(s.nextSignIdx, 2);
});
