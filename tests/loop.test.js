import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findLoop } from '../js/core/loop.js';
import { DEFAULT_PREFS } from '../js/core/cost.js';
import { gridGraph } from './helpers/graph.js';

const neutral = { ...DEFAULT_PREFS, preferScenic: false, avoidBoring: false, avoidMonotony: false };

const repeatedShare = (g, r) => {
  const seen = new Map();
  for (const id of r.edgeIds) seen.set(id, (seen.get(id) ?? 0) + 1);
  let dup = 0;
  for (const [id, n] of seen) if (n > 1) dup += (n - 1) * g.edges.get(id).length;
  return dup / r.length;
};

test('rondje van 20 km begint en eindigt bij de start, binnen ±10%', () => {
  const { graph, id } = gridGraph(10);
  const r = findLoop(graph, id(4, 4), 20000, neutral, { seed: 1 });
  assert.equal(r.nodeIds[0], id(4, 4));
  assert.equal(r.nodeIds.at(-1), id(4, 4));
  assert.ok(Math.abs(r.length - 20000) <= 2000, `lengte ${r.length}`);
  assert.equal(r.withinTolerance, true);
});

test('rondje fietst weinig dubbel (minder dan 20%)', () => {
  const { graph, id } = gridGraph(10);
  const r = findLoop(graph, id(4, 4), 20000, neutral, { seed: 1 });
  assert.ok(repeatedShare(graph, r) < 0.2, `dubbel ${repeatedShare(graph, r)}`);
});

test('zelfde seed geeft hetzelfde rondje; andere variant is echt anders', () => {
  const { graph, id } = gridGraph(10);
  const a = findLoop(graph, id(4, 4), 20000, neutral, { seed: 1 });
  const a2 = findLoop(graph, id(4, 4), 20000, neutral, { seed: 1 });
  assert.deepEqual(a.edgeIds, a2.edgeIds);
  const b = findLoop(graph, id(4, 4), 20000, neutral, { seed: 2, avoidEdges: new Set(a.edgeIds) });
  const shared = b.edgeIds.filter((e) => a.edgeIds.includes(e)).length;
  assert.ok(1 - shared / b.edgeIds.length >= 0.3, `anders: ${1 - shared / b.edgeIds.length}`);
});

test('onhaalbare lengte in een klein netwerk: dichtstbijzijnde rondje, snel', () => {
  const { graph, id } = gridGraph(3);
  const t0 = Date.now();
  const r = findLoop(graph, id(0, 0), 60000, neutral, { seed: 3 });
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(r.withinTolerance, false);
  assert.ok(r.length > 0);
  assert.equal(r.nodeIds[0], id(0, 0));
  assert.equal(r.nodeIds.at(-1), id(0, 0));
});
