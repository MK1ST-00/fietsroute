// Onderweg: welk bordje is het volgende, en zit je nog op de route? Puur.
import { haversine, bearing, distanceToPolyline } from './geo.js';

const ARRIVE_M = 30;
const OFF_ROUTE_M = 75;
const MAX_ACCURACY_M = 50;
const MAX_SPEED_MS = 15; // ~54 km/u; sneller is een gps-sprong

/**
 * @typedef {{legs:{kind:'approach'|'nodes'|'exit', coords:{lat:number,lon:number}[]}[],
 *            signs:{nodeId:number, ref:string, lat:number, lon:number}[]}} FullRoute
 * @typedef {{nextSignIdx:number, phase:'approach'|'nodes'|'exit'|'done', distanceToNext:number,
 *            bearingToNext:number, offRoute:boolean, lastGoodFix:{lat:number,lon:number}|null}} RideState
 */

/** @returns {RideState & {route:object}} */
export function initRide(route) {
  const coords = [];
  for (const leg of route.legs) {
    for (const c of leg.coords) {
      const last = coords[coords.length - 1];
      if (!last || last.lat !== c.lat || last.lon !== c.lon) coords.push(c);
    }
  }
  const cum = [0];
  for (let i = 1; i < coords.length; i++) cum.push(cum[i - 1] + haversine(coords[i - 1], coords[i]));

  // Plaats van elk bordje langs de route, op volgorde (een rondje komt twee keer langs de start).
  const signVertex = [];
  let from = 0;
  for (const s of route.signs) {
    let found = -1;
    for (let i = from; i < coords.length; i++) if (haversine(coords[i], s) < 5) { found = i; break; }
    if (found < 0) {
      let bestD = Infinity;
      for (let i = from; i < coords.length; i++) { const d = haversine(coords[i], s); if (d < bestD) { bestD = d; found = i; } }
    }
    signVertex.push(Math.max(found, from));
    from = Math.max(found, from);
  }

  const hasApproach = route.legs.some((l) => l.kind === 'approach' && l.coords.length > 1);
  const path = { coords, cum, signVertex, hasApproach, end: coords[coords.length - 1] };
  const first = route.signs[0] ?? path.end;
  return {
    route, path,
    nextSignIdx: 0,
    phase: hasApproach ? 'approach' : 'nodes',
    distanceToNext: coords.length ? haversine(coords[0], first) : 0,
    bearingToNext: coords.length ? bearing(coords[0], first) : 0,
    offRoute: false,
    lastGoodFix: null,
  };
}

function alongFrom(path, fix, vertex) {
  const sub = path.coords.slice(vertex);
  return path.cum[vertex] + distanceToPolyline(fix, sub).along;
}

/** Verwerkt een gps-positie {lat, lon, accuracy}. */
export function updateRide(state, fix) {
  if (!(fix.accuracy <= MAX_ACCURACY_M)) return state;
  // Sprongen die sneller zijn dan fietsen kan: gps-uitschieter, negeren.
  if (state.lastGoodFix?.time != null && fix.time != null) {
    const dt = (fix.time - state.lastGoodFix.time) / 1000;
    if (dt > 0 && haversine(state.lastGoodFix, fix) / dt > MAX_SPEED_MS) return state;
  }
  const { route, path } = state;
  const signs = route.signs;
  let idx = state.nextSignIdx;

  while (idx < signs.length) {
    if (haversine(fix, signs[idx]) <= ARRIVE_M) { idx++; continue; }
    if (idx + 1 < signs.length) {
      const startVertex = idx > 0 ? path.signVertex[idx - 1] : 0;
      const along = alongFrom(path, fix, startVertex);
      const passed = along > path.cum[path.signVertex[idx]];
      if (passed && haversine(fix, signs[idx + 1]) < haversine(fix, signs[idx])) { idx++; continue; }
    }
    break;
  }

  const off = distanceToPolyline(fix, path.coords).distance > OFF_ROUTE_M;
  const target = idx < signs.length ? signs[idx] : path.end;
  let phase;
  if (idx >= signs.length) phase = haversine(fix, path.end) <= ARRIVE_M ? 'done' : 'exit';
  else if (idx === 0 && path.hasApproach) phase = 'approach';
  else phase = 'nodes';

  return {
    ...state,
    nextSignIdx: idx,
    phase,
    distanceToNext: haversine(fix, target),
    bearingToNext: bearing(fix, target),
    offCount: off ? (state.offCount ?? 0) + 1 : 0,
    offRoute: off && (state.offCount ?? 0) + 1 >= 2,
    lastGoodFix: { lat: fix.lat, lon: fix.lon, ...(fix.time != null ? { time: fix.time } : {}) },
  };
}
