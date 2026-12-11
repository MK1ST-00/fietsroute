import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scoreSegments, indexAreas, extractAreas } from '../js/core/scores.js';
import { offset } from '../js/core/geo.js';

const O = { lat: 52.2, lon: 5.3 };
const line = (from, bearingDeg, meters, step = 100) => {
  const pts = [];
  for (let d = 0; d <= meters; d += step) pts.push(offset(from, bearingDeg, d));
  return pts;
};

test('recht stuk van 3 km langs een provinciale weg is saai', () => {
  const pad = line(O, 90, 3000);
  const weg = line(offset(O, 0, 10), 90, 3000).map(({ lat, lon }) => ({ lat, lon }));
  const areas = extractAreas([{ type: 'way', id: 1, tags: { highway: 'primary' }, geometry: weg, nodes: weg.map((_, i) => i) }]);
  const s = scoreSegments([{ coords: pad, tags: { highway: 'cycleway', surface: 'asphalt' } }], indexAreas(areas));
  assert.ok(s.boring > 0.6, `boring ${s.boring}`);
  assert.equal(s.unpaved, 0);
});

test('bochtig pad zonder grote weg is niet saai', () => {
  const pts = [];
  let p = O;
  for (let i = 0; i < 30; i++) { p = offset(p, i % 2 ? 45 : 135, 100); pts.push(p); }
  const s = scoreSegments([{ coords: pts, tags: { highway: 'path' } }], indexAreas([]));
  assert.ok(s.boring < 0.1, `boring ${s.boring}`);
});

test('track zonder surface en niet grade1 telt als onverhard', () => {
  const s = scoreSegments([{ coords: line(O, 0, 500), tags: { highway: 'track', tracktype: 'grade3' } }], indexAreas([]));
  assert.equal(s.unpaved, 1);
});

test('langs een kanaal (binnen 50 m) is mooi', () => {
  const pad = line(O, 90, 2000);
  const kanaal = line(offset(O, 180, 30), 90, 2000);
  const areas = extractAreas([{ type: 'way', id: 2, tags: { waterway: 'canal' }, geometry: kanaal, nodes: kanaal.map((_, i) => i) }]);
  const s = scoreSegments([{ coords: pad, tags: {} }], indexAreas(areas));
  assert.ok(s.scenic > 0.8, `scenic ${s.scenic}`);
});

test('lang kanaal (in stukjes geknipt) telt nog steeds als mooi', () => {
  const pad = line(O, 90, 5000);
  const kanaal = line(offset(O, 180, 30), 90, 5000, 25);
  const areas = extractAreas([{ type: 'way', id: 3, tags: { waterway: 'canal' }, geometry: kanaal, nodes: kanaal.map((_, i) => i) }]);
  const s = scoreSegments([{ coords: pad, tags: {} }], indexAreas(areas));
  assert.ok(s.scenic > 0.95, `scenic ${s.scenic}`);
});

test('road is null als geen enkele weg de helft van de lengte heeft', () => {
  const s = scoreSegments([
    { coords: line(O, 0, 400), tags: { name: 'A' } },
    { coords: line(offset(O, 0, 400), 0, 400), tags: { name: 'B' } },
    { coords: line(offset(O, 0, 800), 0, 400), tags: { ref: 'N225' } },
  ], indexAreas([]));
  assert.equal(s.road, null);
});
