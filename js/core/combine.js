// Aanloop + knooppuntroute + uitloop → één route voor kaart, bordjes en onderweg. Puur.
import { haversine } from './geo.js';

/** De k dichtstbijzijnde knooppunten die minstens één verbinding hebben. */
export function nearestNodes(graph, p, k = 3) {
  return [...graph.nodes.values()]
    .filter((n) => graph.adj.get(n.id)?.length)
    .map((n) => ({ id: n.id, d: haversine(p, n) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, k)
    .map((x) => x.id);
}

/**
 * @returns {{legs:{kind:string, coords:{lat:number,lon:number}[]}[],
 *   signs:{nodeId:number, ref:string, lat:number, lon:number}[],
 *   parts:{edgeId:string, length:number, unpaved:number, scenic:number, boring:number, road:string|null}[]}}
 */
export function combineRoute(graph, nodeRoute, approach, exit) {
  const legs = [];
  if (approach?.length > 1) legs.push({ kind: 'approach', coords: approach });

  const coords = [];
  const parts = [];
  nodeRoute.edgeIds.forEach((id, i) => {
    const e = graph.edges.get(id);
    const forward = e.a === nodeRoute.nodeIds[i];
    const c = forward ? e.coords : [...e.coords].reverse();
    for (const p of c) {
      const last = coords[coords.length - 1];
      if (!last || last.lat !== p.lat || last.lon !== p.lon) coords.push({ lat: p.lat, lon: p.lon });
    }
    parts.push({ edgeId: id, length: e.length, unpaved: e.unpaved, scenic: e.scenic, boring: e.boring, road: e.road });
  });
  if (coords.length === 0 && nodeRoute.nodeIds.length) {
    const n = graph.nodes.get(nodeRoute.nodeIds[0]);
    coords.push({ lat: n.lat, lon: n.lon });
  }
  legs.push({ kind: 'nodes', coords });

  if (exit?.length > 1) legs.push({ kind: 'exit', coords: exit });

  const signs = nodeRoute.nodeIds.map((id) => {
    const n = graph.nodes.get(id);
    return { nodeId: id, ref: n.ref, lat: n.lat, lon: n.lon };
  });
  return { legs, signs, parts };
}
