// Scores per verbinding: ondergrond, saai, mooi, dominante weg. Puur.
import { haversine, polylineLength, distanceToPolyline, straightRuns } from './geo.js';

/** @typedef {{kind:'scenic'|'industrial'|'water-line'|'major-road', coords:{lat:number,lon:number}[], closed:boolean}} Area */
/** @typedef {{coords:{lat:number,lon:number}[], tags:object}} Segment */

const UNPAVED = new Set(['unpaved', 'gravel', 'fine_gravel', 'compacted', 'dirt', 'ground', 'grass', 'sand', 'earth', 'mud', 'pebblestone', 'woodchips']);

// Startwaarden; bijstellen op echte routes.
const SAMPLE_M = 50;
const SCENIC_WATER_M = 50;
const MAJOR_ROAD_M = 30;
const LONG_STRAIGHT_M = 1500;
const STRAIGHT_BEND_DEG = 15;

export function isUnpaved(tags = {}) {
  if (tags.surface) return UNPAVED.has(tags.surface);
  return tags.highway === 'track' && tags.tracktype !== 'grade1';
}

function classify(tags = {}) {
  // Geen weiland: dat is in NL bijna overal, en maakt dan alles "mooi".
  if (tags.landuse === 'forest' || ['wood', 'heath', 'scrub', 'wetland'].includes(tags.natural)
    || ['park', 'nature_reserve'].includes(tags.leisure)) return 'scenic';
  if (tags.landuse === 'industrial') return 'industrial';
  if (['river', 'canal'].includes(tags.waterway) || tags.natural === 'water') return 'water-line';
  if (['primary', 'secondary', 'trunk'].includes(tags.highway)) return 'major-road';
  return null;
}

const isClosed = (c) => c.length > 3 && c[0].lat === c[c.length - 1].lat && c[0].lon === c[c.length - 1].lon;

/** Haalt de gebieden en lijnen die voor de scores tellen uit Overpass-elementen. */
export function extractAreas(elements) {
  /** @type {Area[]} */
  const out = [];
  for (const el of elements) {
    if (el.type === 'way' && el.geometry) {
      const kind = classify(el.tags);
      if (kind) out.push({ kind, coords: el.geometry.map(({ lat, lon }) => ({ lat, lon })), closed: isClosed(el.geometry) });
    } else if (el.type === 'relation' && el.members) {
      const kind = classify(el.tags);
      if (!kind) continue;
      for (const m of el.members) {
        if (m.type === 'way' && m.geometry && m.role !== 'inner') {
          out.push({ kind, coords: m.geometry.map(({ lat, lon }) => ({ lat, lon })), closed: isClosed(m.geometry) });
        }
      }
    }
  }
  return out;
}

const CELL = 0.01; // graden
const PAD = 0.001; // ~70–110 m marge rond elk gebied
const cellKey = (i, j) => `${i}_${j}`;

/** Rasterindex zodat een punt alleen tegen nabije gebieden getest wordt. */
export function indexAreas(input) {
  const cells = new Map();
  // Lijnen (en oevers) alleen voor afstand: knip in stukjes zodat een lange
  // rivier niet bij elk punt helemaal doorgerekend wordt. Vlakken voor
  // "erin of niet" blijven heel.
  const CHUNK = 32;
  const areas = [];
  for (const a of input) {
    const forDistance = a.kind === 'water-line' || a.kind === 'major-road';
    if (forDistance && a.coords.length > CHUNK) {
      for (let i = 0; i < a.coords.length - 1; i += CHUNK - 1) {
        areas.push({ kind: a.kind, closed: false, coords: a.coords.slice(i, i + CHUNK) });
      }
    } else {
      areas.push(a);
    }
  }
  areas.forEach((a, idx) => {
    let s = Infinity, w = Infinity, n = -Infinity, e = -Infinity;
    for (const c of a.coords) { s = Math.min(s, c.lat); n = Math.max(n, c.lat); w = Math.min(w, c.lon); e = Math.max(e, c.lon); }
    a.bb = [s - PAD, w - PAD, n + PAD, e + PAD];
    for (let i = Math.floor((s - PAD) / CELL); i <= Math.floor((n + PAD) / CELL); i++) {
      for (let j = Math.floor((w - PAD) / CELL); j <= Math.floor((e + PAD) / CELL); j++) {
        const k = cellKey(i, j);
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push(idx);
      }
    }
  });
  return { areas, cells };
}

function nearby(index, p) {
  return (index.cells.get(cellKey(Math.floor(p.lat / CELL), Math.floor(p.lon / CELL))) ?? []).map((i) => index.areas[i]);
}

function pointInRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i], b = ring[j];
    if ((a.lat > p.lat) !== (b.lat > p.lat) && p.lon < ((b.lon - a.lon) * (p.lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

/** Punten om de SAMPLE_M meter langs een lijn, inclusief het begin. */
function samples(coords) {
  const out = [];
  if (coords.length === 0) return out;
  out.push(coords[0]);
  let carry = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1], b = coords[i];
    const len = haversine(a, b);
    let d = SAMPLE_M - carry;
    while (d <= len) {
      const t = d / len;
      out.push({ lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) });
      d += SAMPLE_M;
    }
    carry = (carry + len) % SAMPLE_M;
  }
  return out;
}

/**
 * @param {Segment[]} segments  aaneengesloten stukken van één verbinding, op volgorde
 * @param {{areas:Area[], cells:Map}} index  uit indexAreas()
 */
export function scoreSegments(segments, index) {
  let total = 0, unpavedLen = 0;
  const byRoad = new Map();
  const line = [];
  for (const seg of segments) {
    const len = polylineLength(seg.coords);
    total += len;
    if (isUnpaved(seg.tags)) unpavedLen += len;
    const key = seg.tags?.name ?? seg.tags?.ref ?? null;
    if (key) byRoad.set(key, (byRoad.get(key) ?? 0) + len);
    for (const c of seg.coords) {
      const last = line[line.length - 1];
      if (!last || last.lat !== c.lat || last.lon !== c.lon) line.push(c);
    }
  }
  if (total === 0) return { unpaved: 0, boring: 0, scenic: 0, road: null };

  let road = null, best = 0;
  for (const [k, v] of byRoad) if (v > best) { best = v; road = k; }
  if (best < 0.5 * total) road = null;

  const pts = samples(line);
  let scenic = 0, major = 0, industrial = 0;
  for (const p of pts) {
    let isScenic = false, isMajor = false, isInd = false;
    for (const a of nearby(index, p)) {
      if (p.lat < a.bb[0] || p.lon < a.bb[1] || p.lat > a.bb[2] || p.lon > a.bb[3]) continue;
      if (a.kind === 'scenic' && !isScenic && a.closed && pointInRing(p, a.coords)) isScenic = true;
      else if (a.kind === 'water-line' && !isScenic && distanceToPolyline(p, a.coords).distance <= SCENIC_WATER_M) isScenic = true;
      else if (a.kind === 'major-road' && !isMajor && distanceToPolyline(p, a.coords).distance <= MAJOR_ROAD_M) isMajor = true;
      else if (a.kind === 'industrial' && !isInd && a.closed && pointInRing(p, a.coords)) isInd = true;
    }
    scenic += isScenic; major += isMajor; industrial += isInd;
  }
  const n = pts.length;
  const straight = straightRuns(line, STRAIGHT_BEND_DEG).filter((r) => r > LONG_STRAIGHT_M).reduce((s, r) => s + r, 0) / total;
  const boring = (Math.min(1, straight) + major / n + industrial / n) / 3;

  return { unpaved: unpavedLen / total, boring, scenic: scenic / n, road };
}
