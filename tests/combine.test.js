import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearestNodes, combineRoute } from '../js/core/combine.js';
import { makeGraph, at } from './helpers/graph.js';

const g = makeGraph({ 1: [0, 0], 2: [1, 0], 3: [2, 0], 4: [5, 5] }, [[1, 2, { scenic: 1, road: 'Bospad' }], [2, 3], [3, 4]]);

test('nearestNodes geeft de dichtstbijzijnde, op afstand gesorteerd', () => {
  assert.deepEqual(nearestNodes(g, at(2.2, 0), 3), [3, 2, 1]);
});

test('combineRoute: aanloop → knooppunten → uitloop, bordjes op volgorde', () => {
  const nodeRoute = { nodeIds: [3, 2, 1], edgeIds: ['2-3', '1-2'], length: 2000 };
  const approach = [at(3, 0), at(2, 0)];
  const exit = [at(0, 0), at(-1, 0)];
  const r = combineRoute(g, nodeRoute, approach, exit);
  assert.deepEqual(r.legs.map((l) => l.kind), ['approach', 'nodes', 'exit']);
  assert.deepEqual(r.signs.map((s) => s.ref), ['3', '2', '1']);
  const nodes = r.legs[1].coords;
  assert.deepEqual(nodes[0], { lat: g.nodes.get(3).lat, lon: g.nodes.get(3).lon });
  assert.deepEqual(nodes.at(-1), { lat: g.nodes.get(1).lat, lon: g.nodes.get(1).lon });
  assert.equal(r.parts.length, 2);
  assert.equal(r.parts[1].road, 'Bospad');
  // elk stuk heeft zijn eigen lijn, van bordje naar bordje
  assert.deepEqual(r.parts[0].coords[0], { lat: g.nodes.get(3).lat, lon: g.nodes.get(3).lon });
  assert.deepEqual(r.parts[0].coords.at(-1), { lat: g.nodes.get(2).lat, lon: g.nodes.get(2).lon });
  assert.deepEqual(r.parts[1].coords.at(-1), { lat: g.nodes.get(1).lat, lon: g.nodes.get(1).lon });
});

test('twee punten met hetzelfde nummer vlak na elkaar worden één bordje', () => {
  const h = makeGraph({ 1: [0, 0], 2: [0.05, 0], 3: [1, 0] }, [[1, 2, { length: 50 }], [2, 3, { length: 950 }]]);
  h.nodes.get(1).ref = '86';
  h.nodes.get(2).ref = '86';
  const r = combineRoute(h, { nodeIds: [1, 2, 3], edgeIds: ['1-2', '2-3'], length: 1000 }, null, null);
  assert.deepEqual(r.signs.map((s) => s.ref), ['86', '3']);
  assert.equal(r.parts.length, 1);
  assert.equal(r.parts[0].length, 1000);
});

test('combineRoute zonder aanloop en uitloop', () => {
  const r = combineRoute(g, { nodeIds: [1, 2], edgeIds: ['1-2'], length: 1000 }, null, null);
  assert.deepEqual(r.legs.map((l) => l.kind), ['nodes']);
});
