import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findRoute } from '../js/core/search.js';
import { DEFAULT_PREFS } from '../js/core/cost.js';
import { makeGraph } from './helpers/graph.js';

const neutral = { ...DEFAULT_PREFS, preferScenic: false, avoidBoring: false, avoidMonotony: false };

test('zonder voorkeuren wordt de kortste route gekozen', () => {
  const g = makeGraph({ 1: [0, 0], 2: [10, 0], 3: [5, 3] }, [
    [1, 2, { length: 10000 }], [1, 3, { length: 6000 }], [3, 2, { length: 6000 }],
  ]);
  const r = findRoute(g, [1], [2], neutral);
  assert.deepEqual(r.nodeIds, [1, 2]);
  assert.equal(r.length, 10000);
  assert.equal(r.relaxed, false);
});

test('liefst mooi kiest een iets langere bosroute binnen +30%', () => {
  const g = makeGraph({ 1: [0, 0], 2: [10, 0], 3: [5, 3] }, [
    [1, 2, { length: 10000 }], [1, 3, { length: 6000, scenic: 1 }], [3, 2, { length: 6000, scenic: 1 }],
  ]);
  const r = findRoute(g, [1], [2], { ...neutral, preferScenic: true });
  assert.deepEqual(r.nodeIds, [1, 3, 2]);
  assert.equal(r.overCapPct, null);
});

test('een bosroute van +50% valt buiten de grens: dan de kortere, en relaxed', () => {
  const g = makeGraph({ 1: [0, 0], 2: [10, 0], 3: [5, 6] }, [
    [1, 2, { length: 10000 }], [1, 3, { length: 7500, scenic: 1 }], [3, 2, { length: 7500, scenic: 1 }],
  ]);
  const r = findRoute(g, [1], [2], { ...neutral, preferScenic: true });
  assert.deepEqual(r.nodeIds, [1, 2]);
  assert.equal(r.relaxed, true);
});

test('instelbare omweg: met +60% mag de bosroute van +50% wel', () => {
  const g = makeGraph({ 1: [0, 0], 2: [10, 0], 3: [5, 6] }, [
    [1, 2, { length: 10000 }], [1, 3, { length: 7500, scenic: 1 }], [3, 2, { length: 7500, scenic: 1 }],
  ]);
  const r = findRoute(g, [1], [2], { ...neutral, preferScenic: true, scenicStrength: 2, maxDetour: 0.6 });
  assert.deepEqual(r.nodeIds, [1, 3, 2]);
  assert.equal(r.relaxed, false);
});

test('eentonigheid telt op over meerdere verbindingen', () => {
  // Boven: 4 × 3 km langs "Kanaal" (12 km). Onder: 4 × 3,1 km, steeds een andere weg.
  const g = makeGraph(
    { 1: [0, 0], 2: [3, 1], 3: [6, 1], 4: [9, 1], 5: [12, 0], 6: [3, -1], 7: [6, -1], 8: [9, -1] },
    [
      [1, 2, { length: 3000, road: 'Kanaal' }], [2, 3, { length: 3000, road: 'Kanaal' }],
      [3, 4, { length: 3000, road: 'Kanaal' }], [4, 5, { length: 3000, road: 'Kanaal' }],
      [1, 6, { length: 3100, road: 'A' }], [6, 7, { length: 3100, road: 'B' }],
      [7, 8, { length: 3100, road: 'C' }], [8, 5, { length: 3100, road: 'D' }],
    ],
  );
  assert.deepEqual(findRoute(g, [1], [5], neutral).nodeIds, [1, 2, 3, 4, 5]);
  assert.deepEqual(findRoute(g, [1], [5], { ...neutral, avoidMonotony: true }).nodeIds, [1, 6, 7, 8, 5]);
});

test('eentonigheid leidt niet tot keren of een rondje om een zijpad', () => {
  const g = makeGraph({ 1: [0, 0], 2: [2, 0], 3: [4, 0], 4: [6, 0], 5: [8, 0], 6: [10, 0], 7: [6, 0.5], 8: [6.5, 0.5] }, [
    [1, 2, { length: 2000, road: 'Dijk' }], [2, 3, { length: 2000, road: 'Dijk' }], [3, 4, { length: 2000, road: 'Dijk' }],
    [4, 5, { length: 2000, road: 'Dijk' }], [5, 6, { length: 2000, road: 'Dijk' }],
    [4, 7, { length: 700 }], [7, 8, { length: 700 }], [8, 4, { length: 700 }],
  ]);
  const r = findRoute(g, [1], [6], { ...DEFAULT_PREFS });
  assert.equal(new Set(r.nodeIds).size, r.nodeIds.length, `route ${r.nodeIds}`);
});

test('via dwingt een knooppunt af, vermijd ontwijkt er een', () => {
  const g = makeGraph({ 1: [0, 0], 2: [2, 0], 3: [1, 1], 4: [1, -1] }, [
    [1, 3, { length: 1500 }], [3, 2, { length: 1500 }], [1, 4, { length: 1600 }], [4, 2, { length: 1600 }],
  ]);
  assert.deepEqual(findRoute(g, [1], [2], { ...neutral, via: [4] }).nodeIds, [1, 4, 2]);
  assert.deepEqual(findRoute(g, [1], [2], { ...neutral, avoid: [3] }).nodeIds, [1, 4, 2]);
});

test('alleen verhard zonder verharde route geeft NO_ROUTE_PAVED', () => {
  const g = makeGraph({ 1: [0, 0], 2: [1, 0] }, [[1, 2, { unpaved: 1 }]]);
  assert.deepEqual(findRoute(g, [1], [2], { ...neutral, surface: 'paved' }), { error: 'NO_ROUTE_PAVED' });
});

test('geen verbinding geeft NO_ROUTE', () => {
  const g = makeGraph({ 1: [0, 0], 2: [1, 0] }, []);
  assert.deepEqual(findRoute(g, [1], [2], neutral), { error: 'NO_ROUTE' });
});

test('meerdere starts: aanloopkosten tellen mee in de keuze', () => {
  const g = makeGraph({ 1: [0, 0], 2: [0, 1], 9: [5, 0] }, [
    [1, 9, { length: 5000 }], [2, 9, { length: 6000 }],
  ]);
  assert.deepEqual(findRoute(g, [1, 2], [9], neutral).nodeIds, [1, 9]);
  const r = findRoute(g, [1, 2], [9], neutral, { startCosts: new Map([[1, 5000], [2, 200]]) });
  assert.deepEqual(r.nodeIds, [2, 9]);
});
