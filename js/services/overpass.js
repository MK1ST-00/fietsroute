// Knooppunten, routewegen en omgeving per tegel ophalen bij Overpass, met cache.
import { tileBBox } from '../core/tiles.js';
import * as cache from './cache.js';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';

function query({ s, w, n, e }) {
  const bb = `${s},${w},${n},${e}`;
  return `[out:json][timeout:120];
relation["network"="rcn"]["type"="route"](${bb})->.r;
way(r.r)->.rw;
(
  node["rcn_ref"](${bb});
  .r;
  .rw;
  way["landuse"~"^(forest|meadow|industrial)$"](${bb});
  way["natural"~"^(wood|water|heath|scrub|wetland)$"](${bb});
  way["leisure"~"^(park|nature_reserve)$"](${bb});
  way["waterway"~"^(river|canal)$"](${bb});
  way["highway"~"^(primary|secondary|trunk)$"](${bb});
  relation["type"="multipolygon"]["landuse"~"^(forest|industrial)$"](${bb});
  relation["type"="multipolygon"]["natural"~"^(wood|water|heath)$"](${bb});
  relation["leisure"="nature_reserve"](${bb});
);
out geom;`;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fetchTile(key) {
  const body = 'data=' + encodeURIComponent(query(tileBBox(key)));
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (res.ok) return (await res.json()).elements;
    if ((res.status === 429 || res.status === 504) && attempt === 0) { await sleep(5000); continue; }
    throw new Error(`Overpass gaf fout ${res.status}`);
  }
}

// Velden die we niet nodig hebben weggooien, zodat de cache klein blijft.
function slim(el) {
  if (el.type === 'relation' && el.tags?.network !== 'rcn') return el;
  if (el.type === 'relation') return { type: el.type, id: el.id, tags: el.tags, members: el.members.map(({ type, ref, role }) => ({ type, ref, role })) };
  return el;
}

/**
 * Haalt de tegels één voor één op (de Overpass-limiet), uit de cache waar het kan.
 * @param {string[]} keys
 * @param {(done:number, total:number) => void} [onProgress]
 * @returns {Promise<object[][]>} per tegel de elementen
 */
export async function fetchTiles(keys, onProgress) {
  const out = [];
  let done = 0;
  for (const key of keys) {
    let els = await cache.get(key);
    if (!els) {
      els = (await fetchTile(key)).map(slim);
      await cache.put(key, els);
    }
    out.push(els);
    onProgress?.(++done, keys.length);
  }
  return out;
}
