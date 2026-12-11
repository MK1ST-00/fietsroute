// Bouwt een graaf met de hand, zonder Overpass. Posities in een raster van 1 km.
import { offset } from '../../js/core/geo.js';

const O = { lat: 52.0, lon: 5.0 };
export const at = (x, y) => offset(offset(O, 90, x * 1000), 0, y * 1000);

/**
 * @param {Record<number,[number,number]>} nodes  id → [x km, y km]
 * @param {Array<[number,number,object?]>} edges   [a, b, {length, scenic, boring, unpaved, road}]
 */
export function makeGraph(nodes, edges) {
  const g = { nodes: new Map(), edges: new Map(), adj: new Map() };
  for (const [id, [x, y]] of Object.entries(nodes)) {
    const n = Number(id);
    g.nodes.set(n, { id: n, ref: String(n), ...at(x, y) });
    g.adj.set(n, []);
  }
  for (const [p, q, props = {}] of edges) {
    const a = Math.min(p, q), b = Math.max(p, q);
    const id = `${a}-${b}`;
    const A = g.nodes.get(a), B = g.nodes.get(b);
    g.edges.set(id, {
      id, a, b,
      coords: [{ lat: A.lat, lon: A.lon }, { lat: B.lat, lon: B.lon }],
      length: 1000, unpaved: 0, boring: 0, scenic: 0, road: null,
      ...props,
    });
    g.adj.get(a).push(id);
    g.adj.get(b).push(id);
  }
  return g;
}

/** Raster van n×n knooppunten, 1 km uit elkaar. id = y*n + x + 1. */
export function gridGraph(n) {
  const nodes = {};
  const edges = [];
  const id = (x, y) => y * n + x + 1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    nodes[id(x, y)] = [x, y];
    if (x > 0) edges.push([id(x - 1, y), id(x, y)]);
    if (y > 0) edges.push([id(x, y - 1), id(x, y)]);
  }
  return { graph: makeGraph(nodes, edges), id };
}
