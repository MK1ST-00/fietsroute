import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeCost, monotonyPenalty, DEFAULT_PREFS } from '../js/core/cost.js';

const edge = (over = {}) => ({ id: '1-2', a: 1, b: 2, coords: [], length: 1000, unpaved: 0, boring: 0, scenic: 0, road: null, ...over });
const prefs = (over = {}) => ({ ...DEFAULT_PREFS, ...over });

test('weight 0 zonder harde eisen = lengte', () => {
  assert.equal(edgeCost(edge({ scenic: 1, boring: 1, unpaved: 1 }), prefs(), 0), 1000);
});

test('alleen verhard verbiedt onverharde verbindingen, ook bij weight 0', () => {
  assert.equal(edgeCost(edge({ unpaved: 0.5 }), prefs({ surface: 'paved' }), 0), Infinity);
  assert.equal(edgeCost(edge({ unpaved: 0.1 }), prefs({ surface: 'paved' }), 0), 1000);
});

test('vermijd-knooppunt verbiedt elke verbinding die het raakt', () => {
  assert.equal(edgeCost(edge(), prefs({ avoid: [2] }), 1), Infinity);
});

test('liefst mooi: mooie verbinding is goedkoper', () => {
  const p = prefs({ preferScenic: true, avoidBoring: false });
  assert.ok(edgeCost(edge({ scenic: 1 }), p, 1) < edgeCost(edge({ scenic: 0 }), p, 1));
});

test('vermijd saai: saaie verbinding is duurder', () => {
  const p = prefs({ preferScenic: false, avoidBoring: true });
  assert.ok(edgeCost(edge({ boring: 1 }), p, 1) > edgeCost(edge({ boring: 0 }), p, 1));
});

test('liefst onverhard: onverharde verbinding is goedkoper', () => {
  const p = prefs({ surface: 'unpaved', preferScenic: false, avoidBoring: false });
  assert.ok(edgeCost(edge({ unpaved: 1 }), p, 1) < edgeCost(edge({ unpaved: 0 }), p, 1));
});

test('kosten blijven positief, ook bij de mooiste verbinding', () => {
  const p = prefs({ surface: 'unpaved', preferScenic: true, avoidBoring: true });
  assert.ok(edgeCost(edge({ scenic: 1, unpaved: 1 }), p, 1) > 0);
});

test('sterkte-schuifjes: 0 is neutraal, hoger weegt zwaarder', () => {
  const e = edge({ scenic: 1, boring: 1 });
  const base = { ...DEFAULT_PREFS, avoidBoring: false };
  assert.equal(edgeCost(e, { ...base, scenicStrength: 0 }, 1), 1000);
  assert.ok(edgeCost(e, { ...base, scenicStrength: 2 }, 1) < edgeCost(e, { ...base, scenicStrength: 1 }, 1));
  const b = { ...DEFAULT_PREFS, preferScenic: false };
  assert.ok(edgeCost(e, { ...b, boringStrength: 2 }, 1) > edgeCost(e, { ...b, boringStrength: 1 }, 1));
  assert.ok(edgeCost(e, { ...base, scenicStrength: 2 }, 1) > 0);
});

test('eentonigheid: tot 5 km gratis, daarna steeds duurder', () => {
  assert.equal(monotonyPenalty(4000, 500), 0);
  const a = monotonyPenalty(5000, 1000);
  const b = monotonyPenalty(6000, 1000);
  assert.ok(a > 0);
  assert.ok(b > a);
});
