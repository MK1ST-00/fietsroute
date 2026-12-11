import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tileKey, tileBBox, tilesForCorridor, tilesForCircle } from '../js/core/tiles.js';
import { haversine, distanceToPolyline } from '../js/core/geo.js';

const utrecht = { lat: 52.0894, lon: 5.1101 };
const amersfoort = { lat: 52.1532, lon: 5.3730 };
const center = (k) => { const b = tileBBox(k); return { lat: (b.s + b.n) / 2, lon: (b.w + b.e) / 2 }; };

test('tileKey en tileBBox passen bij elkaar', () => {
  const k = tileKey(utrecht.lat, utrecht.lon);
  const b = tileBBox(k);
  assert.ok(b.s <= utrecht.lat && utrecht.lat < b.n && b.w <= utrecht.lon && utrecht.lon < b.e);
  assert.ok(Math.abs(haversine({ lat: b.s, lon: b.w }, { lat: b.n, lon: b.w }) - 10000) < 500);
});

test('strook Utrecht–Amersfoort: dekt de hele lijn en blijft in de buurt', () => {
  const keys = new Set(tilesForCorridor(utrecht, amersfoort));
  for (let t = 0; t <= 1; t += 0.02) {
    const p = { lat: utrecht.lat + t * (amersfoort.lat - utrecht.lat), lon: utrecht.lon + t * (amersfoort.lon - utrecht.lon) };
    assert.ok(keys.has(tileKey(p.lat, p.lon)), `punt ${t} niet gedekt`);
  }
  for (const k of keys) {
    const d = distanceToPolyline(center(k), [utrecht, amersfoort]).distance;
    assert.ok(d <= 8000 + 7500, `tegel ${k} op ${Math.round(d)} m`);
  }
});

test('cirkel bevat de tegel van het middelpunt', () => {
  const keys = tilesForCircle(utrecht, 12000);
  assert.ok(keys.includes(tileKey(utrecht.lat, utrecht.lon)));
  assert.ok(keys.length >= 4);
});
