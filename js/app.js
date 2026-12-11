// Opstart en koppeling tussen het scherm en de rekenlogica.
import { DEFAULT_PREFS } from './core/cost.js';
import { buildGraph, mergeElements } from './core/network.js';
import { extractAreas } from './core/scores.js';
import { findRoute } from './core/search.js';
import { findLoop } from './core/loop.js';
import { combineRoute, nearestNodes } from './core/combine.js';
import { tilesForCorridor, tilesForCircle, tileKey, MAX_AB_METERS } from './core/tiles.js';
import { haversine, polylineLength } from './core/geo.js';
import { fetchTiles } from './services/overpass.js';
import { searchAddress } from './services/pdok.js';
import { streetRoute } from './services/brouter.js';
import { createMap, initPlanView } from './ui/planView.js';
import { renderSignBar, km, escapeHtml } from './ui/signBar.js';
import { initRideView, startRide } from './ui/rideView.js';

const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const app = {
  mode: 'ab',
  places: { from: null, to: null, loopStart: null },
  via: [],     // [{id, ref}]
  avoid: [],   // [{id, ref}]
  route: null,
  loop: { seed: 1, history: [] },
  busy: false,
};

const map = createMap($('map'));
const view = initPlanView(map, { onNodeAction });

// ---------- Netwerk laden ----------
let graphCache = { key: '', graph: null };

async function loadGraph(keys, label = 'Knooppunten ophalen') {
  const key = [...keys].sort().join(',');
  if (graphCache.key === key) return graphCache.graph;
  const tiles = await fetchTiles(keys, (d, t) => setStatus(`${label}… ${d}/${t}`));
  setStatus('Netwerk opbouwen…');
  await tick();
  const merged = mergeElements(...tiles);
  const graph = buildGraph(merged, extractAreas(merged));
  graphCache = { key, graph };
  view.setGraph(graph);
  return graph;
}

// Knooppunten tonen als je inzoomt, zodat je er een kunt aantikken.
let browseTimer = null;
map.on('moveend', () => {
  clearTimeout(browseTimer);
  if (map.getZoom() < 13 || app.busy) return;
  browseTimer = setTimeout(async () => {
    const c = map.getCenter();
    const keys = tilesForCircle({ lat: c.lat, lon: c.lng }, 3000);
    const have = graphCache.key.split(',');
    if (keys.every((k) => have.includes(k))) return;
    try {
      await loadGraph([...new Set([...keys, ...(have[0] ? have : [])])].slice(0, 12), 'Knooppunten in beeld ophalen');
      setStatus('');
    } catch { setStatus(''); }
  }, 600);
});

// ---------- Invoer ----------
function prefs() {
  return {
    ...DEFAULT_PREFS,
    surface: document.querySelector('input[name=surface]:checked').value,
    preferScenic: $('preferScenic').checked,
    avoidBoring: $('avoidBoring').checked,
    avoidMonotony: $('avoidMonotony').checked,
    via: app.mode === 'ab' ? app.via.map((v) => v.id) : [],
    avoid: app.avoid.map((v) => v.id),
  };
}

function setStatus(text, isError = false) {
  $('status').textContent = text;
  $('status').classList.toggle('error', isError);
}

function setPlace(field, place) {
  app.places[field] = place;
  $(field).value = place ? place.label : '';
}

function setupAutocomplete(field) {
  const input = $(field);
  const list = document.querySelector(`.suggest[data-for=${field}]`);
  let timer = null, results = [];
  const close = () => { list.innerHTML = ''; results = []; };
  input.addEventListener('input', () => {
    app.places[field] = null;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { results = await searchAddress(input.value); } catch { results = []; }
      list.innerHTML = results.map((r, i) => `<li data-i="${i}">${escapeHtml(r.label)}</li>`).join('');
    }, 250);
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault();
    setPlace(field, results[Number(li.dataset.i)]);
    close();
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && results[0]) { setPlace(field, results[0]); close(); e.preventDefault(); }
    if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}
['from', 'to', 'loopStart'].forEach(setupAutocomplete);

async function resolvePlace(field, name) {
  if (app.places[field]) return app.places[field];
  const q = $(field).value;
  if (!q.trim()) throw new Error(`Vul ${name} in.`);
  const r = await searchAddress(q);
  if (!r.length) throw new Error(`Adres "${q}" niet gevonden.`);
  setPlace(field, r[0]);
  return r[0];
}

function renderChips() {
  const el = $('viaAvoid');
  const chips = [
    ...app.via.map((v) => ({ kind: 'via', v, text: `Via ${v.ref}` })),
    ...app.avoid.map((v) => ({ kind: 'avoid', v, text: `Vermijd ${v.ref}` })),
  ];
  el.hidden = chips.length === 0;
  el.innerHTML = chips.map((c, i) => `<span class="chip">${escapeHtml(c.text)}<button data-i="${i}" title="Weghalen">✕</button></span>`).join('');
  el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    const c = chips[Number(b.dataset.i)];
    app[c.kind] = app[c.kind].filter((x) => x !== c.v);
    renderChips();
    if (app.route) plan();
  }));
}

function onNodeAction(action, n) {
  const place = { label: `Knooppunt ${n.ref}`, lat: n.lat, lon: n.lon, nodeId: n.id };
  if (action === 'from') setPlace(app.mode === 'loop' ? 'loopStart' : 'from', place);
  else if (action === 'to') { switchMode('ab'); setPlace('to', place); }
  else if (action === 'via' && !app.via.some((v) => v.id === n.id)) { app.via.push({ id: n.id, ref: n.ref }); renderChips(); if (app.route) plan(); }
  else if (action === 'avoid' && !app.avoid.some((v) => v.id === n.id)) { app.avoid.push({ id: n.id, ref: n.ref }); renderChips(); if (app.route) plan(); }
}

function switchMode(mode) {
  app.mode = mode;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.mode === mode));
  document.querySelectorAll('.mode-ab').forEach((e) => { e.hidden = mode !== 'ab'; });
  document.querySelectorAll('.mode-loop').forEach((e) => { e.hidden = mode !== 'loop'; });
  $('variant').hidden = mode !== 'loop' || !app.route;
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchMode(t.dataset.mode)));
$('km').addEventListener('input', () => { $('kmValue').textContent = $('km').value; });

// ---------- Plannen ----------
async function endpoints(graph, place, dir) {
  if (place.nodeId && graph.nodes.has(place.nodeId)) {
    return { ids: [place.nodeId], costs: new Map([[place.nodeId, 0]]), legs: new Map(), fallback: false };
  }
  const ids = nearestNodes(graph, place, 3);
  if (!ids.length) throw new Error('Geen knooppunten gevonden in de buurt.');
  const res = await Promise.all(ids.map((id) => {
    const n = graph.nodes.get(id);
    return dir === 'start' ? streetRoute(place, n) : streetRoute(n, place);
  }));
  return {
    ids,
    costs: new Map(ids.map((id, i) => [id, res[i].length])),
    legs: new Map(ids.map((id, i) => [id, res[i]])),
    fallback: false,
  };
}

async function planAB(from, to) {
  if (haversine(from, to) > MAX_AB_METERS) throw new Error('Begin en eind liggen te ver uit elkaar (max. 100 km hemelsbreed).');
  const graph = await loadGraph(tilesForCorridor(from, to));
  setStatus('Route zoeken…');
  const s = await endpoints(graph, from, 'start');
  const e = await endpoints(graph, to, 'end');
  await tick();
  const p = prefs();
  const r = findRoute(graph, s.ids, e.ids, p, { startCosts: s.costs, endCosts: e.costs });
  if (r.error) return { error: r.error };
  const a = s.legs.get(r.nodeIds[0]);
  const x = e.legs.get(r.nodeIds.at(-1));
  const route = combineRoute(graph, r, a?.coords ?? null, x?.coords ?? null);
  return { route, meta: { overCapPct: r.overCapPct, relaxed: r.relaxed, straightLine: !!(a?.fallback || x?.fallback) } };
}

async function planLoop(start, targetM, seed, avoidEdges) {
  const graph = await loadGraph(tilesForCircle(start, targetM / 3 / 1.25 + 2000));
  setStatus('Rondje zoeken…');
  let startNode = start.nodeId && graph.nodes.has(start.nodeId) ? start.nodeId : null;
  let approach = null;
  if (!startNode) {
    startNode = nearestNodes(graph, start, 1)[0];
    if (!startNode) throw new Error('Geen knooppunten gevonden in de buurt.');
    approach = await streetRoute(start, graph.nodes.get(startNode));
  }
  await tick();
  const approachLen = approach?.length ?? 0;
  const r = findLoop(graph, startNode, Math.max(5000, targetM - 2 * approachLen), prefs(), { seed, avoidEdges });
  if (!r.edgeIds.length) return { error: 'NO_ROUTE' };
  const route = combineRoute(graph, r, approach?.coords ?? null, approach ? [...approach.coords].reverse() : null);
  return { route, meta: { withinTolerance: r.withinTolerance, straightLine: !!approach?.fallback } };
}

/** @returns {Promise<boolean>} true als er een nieuwe route is */
async function plan({ variant = false } = {}) {
  if (app.busy) return false;
  app.busy = true;
  $('plan').disabled = true;
  setStatus('Bezig…');
  try {
    let res;
    if (app.mode === 'ab') {
      const from = await resolvePlace('from', '"Van"');
      const to = await resolvePlace('to', '"Naar"');
      res = await planAB(from, to);
      app.dest = to;
    } else {
      const start = await resolvePlace('loopStart', 'een startpunt');
      if (variant) {
        app.loop.seed += 1;
        if (app.route) app.loop.history.push(app.route.parts.flatMap((p) => p.edgeIds ?? [p.edgeId]));
      } else {
        app.loop.history = [];
      }
      const avoidEdges = new Set(app.loop.history.slice(-3).flat());
      res = await planLoop(start, Number($('km').value) * 1000, app.loop.seed, avoidEdges);
      app.dest = start;
    }
    if (res.error) { showError(res.error); return false; }
    app.route = res.route;
    app.meta = res.meta;
    showResult();
    localStorage.setItem('fietsroute:last', JSON.stringify({ route: app.route, meta: app.meta, mode: app.mode, dest: app.dest, places: app.places, km: $('km').value }));
    setStatus('');
    return true;
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'Er ging iets mis.', true);
    return false;
  } finally {
    app.busy = false;
    $('plan').disabled = false;
  }
}

function showError(code) {
  if (code === 'NO_ROUTE_PAVED') {
    setStatus('');
    $('result').hidden = false;
    $('summary').innerHTML = '';
    $('signBar').innerHTML = '';
    $('startRide').hidden = true;
    $('warnings').innerHTML = `<div class="warn">Er is geen route die helemaal verhard is.<br>
      <button class="secondary" id="tryAny">Probeer met 'maakt niet uit'</button></div>`;
    $('tryAny').addEventListener('click', () => { document.querySelector('input[name=surface][value=any]').checked = true; plan(); });
  } else {
    setStatus('Geen route gevonden tussen deze punten over het knooppuntennetwerk.', true);
  }
}

function showResult() {
  const route = app.route, meta = app.meta ?? {};
  const total = route.legs.reduce((s, l) => s + polylineLength(l.coords), 0);
  const nodesLen = route.parts.reduce((s, p) => s + p.length, 0) || 1;
  const unpaved = route.parts.reduce((s, p) => s + p.unpaved * p.length, 0) / nodesLen;
  const scenic = route.parts.reduce((s, p) => s + p.scenic * p.length, 0) / nodesLen;
  $('result').hidden = false;
  $('startRide').hidden = false;
  $('summary').innerHTML = `<strong>${km(total)}</strong> · ${route.signs.length} bordjes · ${Math.round(unpaved * 100)}% onverhard · ${Math.round(scenic * 100)}% mooi`;
  const w = [];
  if (meta.overCapPct != null) w.push(`Deze route is ${meta.overCapPct}% langer dan de kortste.`);
  if (meta.relaxed) w.push('Je voorkeuren zijn iets losser genomen, anders werd de route te lang.');
  if (meta.withinTolerance === false) w.push(`Dichtstbijzijnde rondje: ${km(total)} (gevraagd ${$('km').value} km).`);
  if (meta.straightLine) w.push('De route naar het eerste of laatste bordje is als rechte lijn getekend (routeplanner niet bereikbaar).');
  $('warnings').innerHTML = w.map((t) => `<div class="warn">${escapeHtml(t)}</div>`).join('');
  renderSignBar($('signBar'), route, (i) => view.focusSign(i));
  view.showRoute(route);
  $('variant').hidden = app.mode !== 'loop';
}

$('plan').addEventListener('click', () => plan());
$('variant').addEventListener('click', () => plan({ variant: true }));
$('startRide').addEventListener('click', () => {
  if (app.route) startRide(app.route, { createMap, onReplan: replanFrom });
});

async function replanFrom(pos) {
  if (!app.dest) return;
  const from = { label: 'Huidige positie', lat: pos.lat, lon: pos.lon };
  switchMode('ab');
  setPlace('from', from);
  setPlace('to', app.dest);
  // Alleen terug naar onderweg met een nieuwe route; anders blijft het planscherm
  // met de foutmelding staan, in plaats van stilletjes de oude route te tonen.
  if (await plan()) startRide(app.route, { createMap, onReplan: replanFrom });
}

initRideView();

// Laatste route terugzetten.
try {
  const saved = JSON.parse(localStorage.getItem('fietsroute:last') ?? 'null');
  if (saved?.route) {
    app.route = saved.route;
    app.meta = saved.meta;
    app.dest = saved.dest;
    for (const f of ['from', 'to', 'loopStart']) if (saved.places?.[f]) setPlace(f, saved.places[f]);
    if (saved.km) { $('km').value = saved.km; $('kmValue').textContent = saved.km; }
    switchMode(saved.mode ?? 'ab');
    showResult();
    setStatus('Je laatste route.');
  }
} catch { /* niets bewaard */ }

// Voor debuggen in de console.
window.__app = { app, map, tileKey };
