// Route zoeken over de knooppuntengraaf. Puur.
import { edgeCost, monotonyPenalty } from './cost.js';

const DETOUR_CAP = 1.3;             // hooguit +30% langer dan de kortste
const WEIGHTS = [1, 0.5, 0.25, 0];  // steeds minder zwaar wegende voorkeuren
const MAX_RUN_BUCKET = 20;          // km; daarboven maakt de toestand niet meer uit

class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item) {
    const a = this.a; a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]]; i = p;
    }
  }
  pop() {
    const a = this.a; const top = a[0]; const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

function onPath(state, node) {
  for (let s = state; s; s = s.parent) if (s.node === node) return true;
  return false;
}

/**
 * Dijkstra over toestanden (knooppunt, weg, km-op-die-weg) zodat eentonigheid
 * over meerdere verbindingen heen meetelt.
 * @param {Map<number,number>} starts  knooppunt → beginkosten
 * @param {Map<number,number>} targets knooppunt → eindkosten
 */
function dijkstra(graph, starts, targets, prefs, weight, penalty) {
  const mono = prefs.avoidMonotony && weight > 0;
  const best = new Map();
  const heap = new Heap();
  for (const [node, c] of starts) {
    if (!graph.nodes.has(node)) continue;
    heap.push({ f: c, node, road: null, run: 0, len: 0, edge: null, parent: null });
  }
  let found = null;
  while (heap.size) {
    const s = heap.pop();
    if (found && s.f >= found.total) break;
    const key = mono ? `${s.node}|${s.road}|${Math.min(MAX_RUN_BUCKET, Math.floor(s.run / 1000))}` : `${s.node}`;
    if (best.has(key)) continue;
    best.set(key, s);
    if (targets.has(s.node)) {
      const total = s.f + targets.get(s.node);
      if (!found || total < found.total) found = { total, state: s };
    }
    for (const id of graph.adj.get(s.node) ?? []) {
      const e = graph.edges.get(id);
      let c = edgeCost(e, prefs, weight);
      if (!Number.isFinite(c)) continue;
      c *= penalty?.get(id) ?? 1;
      let road = null, run = 0;
      if (mono && e.road) {
        run = (e.road === s.road ? s.run : 0);
        c += weight * (prefs.monotonyStrength ?? 1) * monotonyPenalty(run, e.length);
        run += e.length;
        road = e.road;
      }
      const next = e.a === s.node ? e.b : e.a;
      // Nooit een knooppunt twee keer: geen keren of rondjes om eentonigheid te ontlopen.
      if (mono && onPath(s, next)) continue;
      heap.push({ f: s.f + c, node: next, road, run, len: s.len + e.length, edge: id, parent: s });
    }
  }
  if (!found) return null;
  const nodeIds = [], edgeIds = [];
  for (let s = found.state; s; s = s.parent) {
    nodeIds.push(s.node);
    if (s.edge) edgeIds.push(s.edge);
  }
  nodeIds.reverse(); edgeIds.reverse();
  return { nodeIds, edgeIds, length: found.state.len, cost: found.total };
}

const single = (id, c = 0) => new Map([[id, c]]);

/** Eén zoekactie van `from` naar `to` (voor rondjes). */
export function searchCore(graph, from, to, prefs, weight, penalty) {
  return dijkstra(graph, single(from), single(to), prefs, weight, penalty);
}

function concat(parts) {
  const out = { nodeIds: [], edgeIds: [], length: 0, cost: 0 };
  for (const p of parts) {
    out.nodeIds.push(...(out.nodeIds.length ? p.nodeIds.slice(1) : p.nodeIds));
    out.edgeIds.push(...p.edgeIds);
    out.length += p.length;
    out.cost += p.cost;
  }
  return out;
}

/**
 * Route van één van startIds naar één van endIds, eventueel via prefs.via.
 * @returns {{nodeIds:number[], edgeIds:string[], length:number, cost:number, overCapPct:number|null, relaxed:boolean} | {error:'NO_ROUTE'|'NO_ROUTE_PAVED'}}
 */
export function findRoute(graph, startIds, endIds, prefs, opts = {}) {
  const startMap = new Map(startIds.map((id) => [id, opts.startCosts?.get(id) ?? 0]));
  const endMap = new Map(endIds.map((id) => [id, opts.endCosts?.get(id) ?? 0]));
  const via = (prefs.via ?? []).filter((id) => graph.nodes.has(id));

  const run = (p, weight) => {
    const stops = [startMap, ...via.map((v) => single(v)), endMap];
    const parts = [];
    for (let i = 1; i < stops.length; i++) {
      const r = dijkstra(graph, i === 1 ? stops[0] : single(parts[parts.length - 1].nodeIds.at(-1)), stops[i], p, weight, opts.penalty);
      if (!r) return null;
      parts.push(r);
    }
    return concat(parts);
  };

  const shortest = run({ ...prefs, surface: 'any' }, 0);
  if (!shortest) return { error: 'NO_ROUTE' };

  const cap = 1 + Math.max(0, prefs.maxDetour ?? DETOUR_CAP - 1);
  let first = null;
  for (const w of WEIGHTS) {
    const r = run(prefs, w);
    if (!r) {
      if (prefs.surface === 'paved') return { error: 'NO_ROUTE_PAVED' };
      continue;
    }
    first ??= r;
    if (r.length <= cap * shortest.length) return { ...r, overCapPct: null, relaxed: w < 1 };
  }
  if (!first) return { error: prefs.surface === 'paved' ? 'NO_ROUTE_PAVED' : 'NO_ROUTE' };
  return { ...first, overCapPct: Math.round((first.length / shortest.length - 1) * 100), relaxed: false };
}
