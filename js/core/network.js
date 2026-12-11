// Overpass-elementen → knooppuntengraaf met scores per verbinding. Puur.
import { haversine } from './geo.js';
import { scoreSegments, indexAreas } from './scores.js';

const MAX_EDGE_M = 30000; // een verbinding tussen twee bordjes is nooit langer

function heapPush(h, item) {
  h.push(item);
  let i = h.length - 1;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (h[p][0] <= h[i][0]) break;
    [h[p], h[i]] = [h[i], h[p]]; i = p;
  }
}
function heapPop(h) {
  const top = h[0], last = h.pop();
  if (h.length) {
    h[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < h.length && h[l][0] < h[m][0]) m = l;
      if (r < h.length && h[r][0] < h[m][0]) m = r;
      if (m === i) break;
      [h[m], h[i]] = [h[i], h[m]]; i = m;
    }
  }
  return top;
}

/** Voegt elementen uit meerdere tegels samen en ontdubbelt op type+id. */
export function mergeElements(...lists) {
  const map = new Map();
  for (const list of lists) {
    for (const el of list) {
      const key = `${el.type}/${el.id}`;
      const prev = map.get(key);
      const size = (x) => (x.geometry?.length ?? 0) + (x.members?.length ?? 0);
      if (!prev || size(el) > size(prev)) map.set(key, el);
    }
  }
  return [...map.values()];
}

/**
 * Knooppunten = OSM-nodes met rcn_ref (op OSM-id, nooit op bordnummer).
 * Verbinding = pad over rcn-routewegen tussen twee knooppunten zonder ander
 * knooppunt ertussen. Doodlopende takken leveren niets op.
 * @returns {{nodes:Map<number,object>, edges:Map<string,object>, adj:Map<number,string[]>}}
 */
export function buildGraph(elements, areas) {
  const index = indexAreas(areas);
  const pos = new Map();
  const knoop = new Map();
  const ways = new Map();
  const rcnWays = new Set();

  for (const el of elements) {
    if (el.type === 'node') {
      pos.set(el.id, { lat: el.lat, lon: el.lon });
      if (el.tags?.rcn_ref) knoop.set(el.id, el.tags.rcn_ref);
    } else if (el.type === 'way') {
      ways.set(el.id, el);
    } else if (el.type === 'relation' && el.tags?.network === 'rcn') {
      for (const m of el.members ?? []) if (m.type === 'way') rcnWays.add(m.ref);
    }
  }

  // Graaf op OSM-node-niveau van de routewegen.
  const osmAdj = new Map();
  const link = (a, b, wayId) => {
    if (!osmAdj.has(a)) osmAdj.set(a, []);
    osmAdj.get(a).push({ to: b, wayId });
  };
  for (const id of rcnWays) {
    const w = ways.get(id);
    if (!w?.nodes || !w.geometry) continue;
    w.nodes.forEach((n, i) => { if (!pos.has(n)) pos.set(n, { lat: w.geometry[i].lat, lon: w.geometry[i].lon }); });
    for (let i = 1; i < w.nodes.length; i++) {
      link(w.nodes[i - 1], w.nodes[i], id);
      link(w.nodes[i], w.nodes[i - 1], id);
    }
  }

  const graph = { nodes: new Map(), edges: new Map(), adj: new Map() };
  for (const [id, ref] of knoop) {
    const p = pos.get(id);
    if (!p) continue;
    graph.nodes.set(id, { id, ref, lat: p.lat, lon: p.lon });
    graph.adj.set(id, []);
  }

  const record = (start, path) => {
    // path: [{to, wayId}] vanaf start
    const ids = [start, ...path.map((s) => s.to)];
    const end = ids[ids.length - 1];
    const a = Math.min(start, end), b = Math.max(start, end);
    const id = `${a}-${b}`;
    let length = 0;
    for (let i = 1; i < ids.length; i++) length += haversine(pos.get(ids[i - 1]), pos.get(ids[i]));
    const prev = graph.edges.get(id);
    if (prev && prev.length <= length) return;

    let nodeIds = ids, steps = path.map((s) => s.wayId);
    if (start !== a) { nodeIds = [...ids].reverse(); steps = [...steps].reverse(); }
    const coords = nodeIds.map((n) => ({ ...pos.get(n) }));
    const segments = [];
    for (let i = 0; i < steps.length; i++) {
      const last = segments[segments.length - 1];
      if (last && last.wayId === steps[i]) last.coords.push(coords[i + 1]);
      else segments.push({ wayId: steps[i], tags: ways.get(steps[i])?.tags ?? {}, coords: [coords[i], coords[i + 1]] });
    }
    graph.edges.set(id, { id, a, b, coords, length, ...scoreSegments(segments, index) });
  };

  // Per knooppunt een kortste-pad-zoektocht over de routewegen die stopt bij
  // elk ander knooppunt. Zo vinden we elke buur via de kortste weg, zonder
  // alle mogelijke paden bij splitsingen af te lopen.
  for (const start of graph.nodes.keys()) {
    const dist = new Map([[start, 0]]);
    const prev = new Map();
    const heap = [[0, start]];
    const done = new Set();
    while (heap.length) {
      const [d, cur] = heapPop(heap);
      if (done.has(cur)) continue;
      done.add(cur);
      if (cur !== start && graph.nodes.has(cur)) {
        const path = [];
        for (let n = cur; n !== start; n = prev.get(n).from) path.push({ to: n, wayId: prev.get(n).wayId });
        record(start, path.reverse());
        continue; // niet voorbij een ander knooppunt
      }
      for (const step of osmAdj.get(cur) ?? []) {
        const nd = d + haversine(pos.get(cur), pos.get(step.to));
        if (nd > MAX_EDGE_M || nd >= (dist.get(step.to) ?? Infinity)) continue;
        dist.set(step.to, nd);
        prev.set(step.to, { from: cur, wayId: step.wayId });
        heapPush(heap, [nd, step.to]);
      }
    }
  }

  for (const e of graph.edges.values()) {
    graph.adj.get(e.a).push(e.id);
    graph.adj.get(e.b).push(e.id);
  }
  return graph;
}
