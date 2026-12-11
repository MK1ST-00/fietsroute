// Rondjes van een gekozen lengte, met varianten. Puur.
import { searchCore } from './search.js';
import { haversine, offset } from './geo.js';

const TOLERANCE = 0.1;      // ±10%
const DIRECTIONS = 8;       // richtingen, 45° uit elkaar
const REFINES = 3;          // pogingen per richting om de lengte bij te stellen
const DETOUR = 1.25;        // wegen zijn ~25% langer dan hemelsbreed
const USED_PENALTY = 5;     // al gefietste verbinding: veel duurder
const VARIANT_PENALTY = 2;  // verbinding uit een eerdere variant: duurder

function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function nearestNode(graph, p, exclude) {
  let best = null, bestD = Infinity;
  for (const n of graph.nodes.values()) {
    if (n.id === exclude || !(graph.adj.get(n.id)?.length)) continue;
    const d = haversine(p, n);
    if (d < bestD) { bestD = d; best = n.id; }
  }
  return best;
}

/**
 * @returns {{nodeIds:number[], edgeIds:string[], length:number, cost:number, overCapPct:null, relaxed:boolean, withinTolerance:boolean}}
 */
export function findLoop(graph, startId, targetMeters, prefs, { seed = 1, avoidEdges } = {}) {
  const rng = mulberry32(seed);
  const theta0 = rng() * 360;
  const start = graph.nodes.get(startId);
  const base = new Map();
  for (const id of avoidEdges ?? []) base.set(id, VARIANT_PENALTY);
  const p = { ...prefs, via: [] };

  const attempt = (theta, d) => {
    const k1 = nearestNode(graph, offset(start, theta, d), startId);
    const k2 = nearestNode(graph, offset(start, theta + 60, d), startId);
    if (k1 == null || k2 == null || k1 === k2) return null;
    const penalty = new Map(base);
    const parts = [];
    for (const [from, to] of [[startId, k1], [k1, k2], [k2, startId]]) {
      const r = searchCore(graph, from, to, p, 1, penalty);
      if (!r) return null;
      for (const id of r.edgeIds) penalty.set(id, (penalty.get(id) ?? 1) * USED_PENALTY);
      parts.push(r);
    }
    const out = { nodeIds: [startId], edgeIds: [], length: 0, cost: 0 };
    for (const r of parts) {
      out.nodeIds.push(...r.nodeIds.slice(1));
      out.edgeIds.push(...r.edgeIds);
      out.length += r.length;
      out.cost += r.cost;
    }
    return out;
  };

  const candidates = [];
  for (let k = 0; k < DIRECTIONS; k++) {
    const theta = theta0 + k * (360 / DIRECTIONS);
    let d = targetMeters / 3 / DETOUR;
    for (let i = 0; i < REFINES; i++) {
      const r = attempt(theta, d);
      if (!r || r.length === 0) break;
      candidates.push(r);
      const ratio = targetMeters / r.length;
      if (Math.abs(ratio - 1) <= TOLERANCE) break;
      d *= ratio;
    }
  }

  const fits = (r) => Math.abs(r.length - targetMeters) <= TOLERANCE * targetMeters;
  const within = candidates.filter(fits);
  let best;
  if (within.length) {
    best = within.reduce((a, b) => (b.cost / b.length < a.cost / a.length ? b : a));
  } else if (candidates.length) {
    best = candidates.reduce((a, b) => (Math.abs(b.length - targetMeters) < Math.abs(a.length - targetMeters) ? b : a));
  } else {
    best = { nodeIds: [startId], edgeIds: [], length: 0, cost: 0 };
  }
  return { ...best, overCapPct: null, relaxed: false, withinTolerance: within.length > 0 };
}
