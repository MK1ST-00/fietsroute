// Knooppunten, routewegen en omgeving per tegel ophalen bij Overpass, met cache.
import { tileBBox } from '../core/tiles.js';
import * as cache from './cache.js';

const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

function query({ s, w, n, e }) {
  const bb = `${s},${w},${n},${e}`;
  return `[out:json][timeout:120];
relation["network"="rcn"]["type"="route"](${bb})->.r;
way(r.r)->.rw;
(
  node["rcn_ref"](${bb});
  node(w.rw)["rcn_ref"];
  .r;
  .rw;
  way["landuse"~"^(forest|industrial)$"](${bb});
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

let preferred = 0;
// Ophoging als de query verandert, zodat oude tegels opnieuw worden opgehaald.
// v2: ook knooppunten op routewegen buiten de tegel (anders verdwijnt een bordje aan de rand).
const CACHE_VERSION = 'v2';

async function fetchTile(key) {
  const body = 'data=' + encodeURIComponent(query(tileBBox(key)));
  let lastError = '';
  // Probeer de servers om de beurt; bij drukte even wachten.
  for (let attempt = 0; attempt < ENDPOINTS.length * 2; attempt++) {
    const idx = (preferred + attempt) % ENDPOINTS.length;
    try {
      const res = await fetch(ENDPOINTS[idx], {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
      });
      const text = await res.text();
      if (res.ok && text.trimStart().startsWith('{')) {
        const data = JSON.parse(text);
        if (!data.remark || !/error/i.test(data.remark)) { preferred = idx; return data.elements; }
        lastError = 'time-out';
      } else {
        lastError = res.ok ? 'serverfout' : `fout ${res.status}`;
      }
    } catch (e) {
      lastError = 'niet bereikbaar';
    }
    if (attempt >= ENDPOINTS.length - 1) await sleep(3000 * (attempt - ENDPOINTS.length + 2));
  }
  throw new Error(`Kaartgegevens ophalen lukt nu niet (Overpass ${lastError}). Probeer het zo nog eens.`);
}

// Velden die we niet nodig hebben weggooien, zodat de cache klein blijft.
function slim(el) {
  if (el.type === 'relation' && el.tags?.network !== 'rcn') return el;
  if (el.type === 'relation') return { type: el.type, id: el.id, tags: el.tags, members: el.members.map(({ type, ref, role }) => ({ type, ref, role })) };
  return el;
}

// Voorbewerkte tegels die de GitHub-workflow wekelijks naast de site zet.
// Bestaat de map niet (lokaal ontwikkelen), dan valt de site terug op Overpass.
let staticAvailable = null; // null = nog onbekend
async function fetchStatic(key) {
  if (staticAvailable === false) return null;
  try {
    if (staticAvailable === null) {
      const idx = await fetch('data/index.json', { cache: 'no-cache' });
      // Alleen vertrouwen als er echt verbindingen in zitten; anders terug naar Overpass.
      staticAvailable = idx.ok && ((await idx.json()).verbindingswegen ?? 0) > 0;
      if (!staticAvailable) return null;
    }
    const res = await fetch(`data/tiles/${key}.json`);
    if (res.status === 404) return []; // tegel zonder knooppunten (zee, buitenland)
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Haalt de tegels één voor één op (de Overpass-limiet), uit de cache waar het kan.
 * @param {string[]} keys
 * @param {(done:number, total:number) => void} [onProgress]
 * @returns {Promise<object[][]>} per tegel de elementen
 */
export async function fetchTiles(keys, onProgress) {
  const out = new Array(keys.length);
  let done = 0, next = 0;
  // Twee tegelijk: meer laten de openbare servers per gebruiker niet toe.
  const worker = async () => {
    while (next < keys.length) {
      const i = next++;
      const cacheKey = `${CACHE_VERSION}:${keys[i]}`;
      let els = await fetchStatic(keys[i]);
      if (!els) els = await cache.get(cacheKey);
      if (!els) {
        els = (await fetchTile(keys[i])).map(slim);
        await cache.put(cacheKey, els);
      }
      out[i] = els;
      onProgress?.(++done, keys.length);
    }
  };
  await Promise.all([worker(), worker()]);
  return out;
}
