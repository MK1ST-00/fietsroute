import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGraph, mergeElements } from '../js/core/network.js';
import { extractAreas } from '../js/core/scores.js';
import { elements, nodes, ways, relation } from './fixtures/smallNetwork.js';

const graph = () => buildGraph(elements, extractAreas(elements));

test('buildGraph maakt precies de verwachte verbindingen, op OSM-id', () => {
  const g = graph();
  assert.deepEqual([...g.edges.keys()].sort(), ['1-2', '1-3', '2-3']);
  const e = g.edges.get('1-2');
  assert.equal(e.a, 1);
  assert.equal(e.b, 2);
  assert.ok(Math.abs(e.length - 2000) < 5, `lengte ${e.length}`);
  assert.deepEqual(e.coords[0], { lat: nodes[0].lat, lon: nodes[0].lon });
});

test('twee knooppunten met hetzelfde bordnummer bestaan allebei', () => {
  const g = graph();
  const twaalven = [...g.nodes.values()].filter((n) => n.ref === '12').map((n) => n.id).sort();
  assert.deepEqual(twaalven, [1, 4]);
});

test('een doodlopende tak levert geen verbinding op', () => {
  const g = graph();
  for (const e of g.edges.values()) {
    assert.ok(!e.coords.some((c) => c.lat === ways[4].geometry[1].lat && c.lon === ways[4].geometry[1].lon));
  }
  assert.deepEqual(g.adj.get(1).sort(), ['1-2', '1-3']);
});

test('mergeElements ontdubbelt; netwerk uit twee tegels is gelijk aan het geheel', () => {
  const tegelA = [nodes[0], nodes[1], ways[0], ways[2], ways[3], ways[4], relation];
  const tegelB = [nodes[1], nodes[2], ways[1], ways[3], ways[5], relation];
  const merged = mergeElements(tegelA, tegelB);
  const keys = merged.map((e) => `${e.type}/${e.id}`);
  assert.equal(new Set(keys).size, keys.length);
  const g = buildGraph(merged, extractAreas(merged));
  assert.deepEqual([...g.edges.keys()].sort(), ['1-2', '1-3', '2-3']);
});

test('scores per verbinding: ondergrond, mooi en dominante weg', () => {
  const g = graph();
  const bos = g.edges.get('2-3');
  assert.equal(bos.unpaved, 1);
  assert.ok(bos.scenic > 0.8, `scenic ${bos.scenic}`);
  assert.equal(bos.road, 'Bospad');
  const dijk = g.edges.get('1-2');
  assert.equal(dijk.unpaved, 0);
  assert.equal(dijk.road, 'Dijkweg');
  assert.equal(g.edges.get('1-3').road, null);
});
