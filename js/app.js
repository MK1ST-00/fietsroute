// Opstart en koppeling tussen het scherm en de rekenlogica.
import { DEFAULT_PREFS } from './core/cost.js';
import { buildGraph, mergeElements } from './core/network.js';
import { extractAreas } from './core/scores.js';
import { findRoute } from './core/search.js';
import { findLoop } from './core/loop.js';
import { combineRoute, nearestNodes } from './core/combine.js';
import { tilesForCorridor, tilesForCircle, MAX_AB_METERS } from './core/tiles.js';
import { haversine } from './core/geo.js';
import { fetchTiles } from './services/overpass.js';
import { searchAddress } from './services/pdok.js';
import { streetRoute } from './services/brouter.js';
import { createMap, initPlanView } from './ui/planView.js';
import { renderSignBar, km, escapeHtml } from './ui/signBar.js';
import { renderProfile } from './ui/profile.js';
import { initRideView, startRide } from './ui/rideView.js';

const $ = (id) => document.getElementById(id);
const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* vol of geblokkeerd */ } },
};

const BIKES = {
  race: { surface: 'paved', speed: 25 },
  tour: { surface: 'any', speed: 18 },
  gravel: { surface: 'unpaved', speed: 16 },
};
const STRENGTH = ['uit', 'een beetje', 'normaal', 'belangrijk', 'heel belangrijk'];

const app = {
  mode: 'ab',
  places: { from: null, to: null, loopStart: null },
  via: [], avoid: [],
  route: null, meta: null, dest: null,
  loop: { seed: 1, history: [] },
  busy: false,
  lastAction: null,
};

const map = createMap($('map'));
const view = initPlanView(map, { onNodeAction });

// ---------- Netwerk laden ----------
let graphCache = { key: '', graph: null };
let loadSeq = 0;

async function loadGraph(keys, label = 'Knooppunten ophalen') {
  const key = [...keys].sort().join(',');
  if (graphCache.key === key) return graphCache.graph;
  const seq = ++loadSeq;
  const tiles = await fetchTiles(keys, (d, t) => progress(`${label}… ${d} van ${t} gebieden`, d / t));
  progress('Netwerk opbouwen…', 1);
  await tick();
  const merged = mergeElements(...tiles);
  const graph = buildGraph(merged, extractAreas(merged));
  // Een later gestarte lading wint; een oude mag de nieuwe niet overschrijven.
  if (seq === loadSeq) { graphCache = { key, graph }; view.setGraph(graph); }
  return graph;
}

// Knooppunten tonen als je inzoomt, zodat je er een kunt aantikken.
let browseTimer = null;
map.on('moveend', () => {
  clearTimeout(browseTimer);
  if (map.getZoom() < 13 || app.busy) return;
  browseTimer = setTimeout(async () => {
    if (app.busy) return;
    const c = map.getCenter();
    const keys = tilesForCircle({ lat: c.lat, lon: c.lng }, 3000);
    const have = graphCache.key ? graphCache.key.split(',') : [];
    if (keys.every((k) => have.includes(k))) return;
    try {
      await loadGraph([...new Set([...keys, ...have])].slice(0, 12), 'Knooppunten in beeld ophalen');
    } catch { /* stil: bladeren is een extraatje */ }
    if (!app.busy) setStatus('');
  }, 600);
});

// ---------- Status ----------
function setStatus(text, isError = false, retry = false) {
  const el = $('status');
  el.classList.toggle('error', isError);
  el.innerHTML = escapeHtml(text) + (retry ? '<br><button class="secondary" id="retry">Opnieuw proberen</button>' : '');
  if (retry) $('retry').addEventListener('click', () => app.lastAction?.());
}
function progress(text, frac) {
  $('status').classList.remove('error');
  $('status').innerHTML = `${escapeHtml(text)}<div class="progress"><i style="width:${Math.round(frac * 100)}%"></i></div>`;
}

// ---------- Voorkeuren ----------
const sliders = ['scenic', 'boring', 'monotony'];
function updateOutputs() {
  for (const id of sliders) $(`${id}Out`).textContent = STRENGTH[Math.round(Number($(id).value) * 2)];
  const d = Number($('detour').value);
  $('detourOut').textContent = d === 0 ? 'kortste route' : `+${d}%`;
  $('kmValue').textContent = `${$('km').value} km`;
}

function prefs() {
  const v = (id) => Number($(id).value);
  return {
    ...DEFAULT_PREFS,
    surface: document.querySelector('input[name=surface]:checked').value,
    preferScenic: v('scenic') > 0, scenicStrength: v('scenic'),
    avoidBoring: v('boring') > 0, boringStrength: v('boring'),
    avoidMonotony: v('monotony') > 0, monotonyStrength: v('monotony'),
    maxDetour: v('detour') / 100,
    via: app.mode === 'ab' ? app.via.map((x) => x.id) : [],
    avoid: app.avoid.map((x) => x.id),
  };
}

function savePrefs() {
  store.set('fietsroute:prefs', {
    bike: document.querySelector('input[name=bike]:checked').value,
    surface: document.querySelector('input[name=surface]:checked').value,
    scenic: $('scenic').value, boring: $('boring').value, monotony: $('monotony').value,
    detour: $('detour').value, km: $('km').value, colorMap: $('colorMap').checked,
  });
}
function loadPrefs() {
  const p = store.get('fietsroute:prefs');
  if (!p) return;
  const check = (name, val) => { const el = document.querySelector(`input[name=${name}][value=${val}]`); if (el) el.checked = true; };
  check('bike', p.bike); check('surface', p.surface);
  for (const id of [...sliders, 'detour', 'km']) if (p[id] != null) $(id).value = p[id];
  if (p.colorMap != null) $('colorMap').checked = p.colorMap;
}

document.querySelectorAll('input[name=bike]').forEach((r) => r.addEventListener('change', () => {
  document.querySelector(`input[name=surface][value=${BIKES[r.value].surface}]`).checked = true;
  savePrefs();
}));
document.querySelectorAll('#panel input[type=range], input[name=surface]').forEach((el) => el.addEventListener('input', () => { updateOutputs(); savePrefs(); }));
document.querySelectorAll('.presets button').forEach((b) => b.addEventListener('click', () => { $('km').value = b.dataset.km; updateOutputs(); savePrefs(); }));
$('colorMap').addEventListener('change', () => { savePrefs(); if (app.route) view.showRoute(app.route, { fit: false, colored: $('colorMap').checked }); });

// ---------- Plaatsen ----------
function setPlace(field, place) {
  app.places[field] = place;
  $(field).value = place ? place.label : '';
}

function setupAutocomplete(field) {
  const input = $(field);
  const list = document.querySelector(`.suggest[data-for=${field}]`);
  let timer = null, results = [], active = -1;
  const draw = () => {
    list.innerHTML = results.map((r, i) => `<li role="option" id="opt-${field}-${i}" data-i="${i}" aria-selected="${i === active}">${escapeHtml(r.label)}</li>`).join('');
    input.setAttribute('aria-expanded', String(results.length > 0));
    if (active >= 0) input.setAttribute('aria-activedescendant', `opt-${field}-${active}`); else input.removeAttribute('aria-activedescendant');
  };
  const close = () => { results = []; active = -1; draw(); };
  const choose = (i) => { if (results[i]) { setPlace(field, results[i]); close(); } };
  input.addEventListener('input', () => {
    app.places[field] = null;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      try { results = await searchAddress(input.value); } catch { results = []; }
      active = -1; draw();
    }, 250);
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li');
    if (!li) return;
    e.preventDefault();
    choose(Number(li.dataset.i));
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' && results.length) { active = (active + 1) % results.length; draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp' && results.length) { active = (active - 1 + results.length) % results.length; draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && results.length) { choose(Math.max(0, active)); e.preventDefault(); }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}
['from', 'to', 'loopStart'].forEach(setupAutocomplete);

document.querySelectorAll('[data-locate]').forEach((b) => b.addEventListener('click', () => {
  const field = b.dataset.locate;
  if (!('geolocation' in navigator)) { setStatus('Locatie is niet beschikbaar in deze browser.', true); return; }
  setStatus('Locatie bepalen…');
  navigator.geolocation.getCurrentPosition(
    (pos) => { setPlace(field, { label: 'Mijn locatie', lat: pos.coords.latitude, lon: pos.coords.longitude }); setStatus(''); },
    () => setStatus('Je locatie kon niet worden bepaald. Geef toestemming of typ een adres.', true),
    { enableHighAccuracy: true, timeout: 15000 },
  );
}));

$('swap').addEventListener('click', () => {
  const a = app.places.from, b = app.places.to, va = $('from').value, vb = $('to').value;
  app.places.from = b; app.places.to = a; $('from').value = vb; $('to').value = va;
});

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
  el.innerHTML = chips.map((c, i) => `<span class="chip">${escapeHtml(c.text)}<button data-i="${i}" aria-label="${escapeHtml(c.text)} weghalen">✕</button></span>`).join('');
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
  document.querySelectorAll('.tab').forEach((t) => {
    t.classList.toggle('active', t.dataset.mode === mode);
    t.setAttribute('aria-selected', String(t.dataset.mode === mode));
  });
  document.querySelectorAll('.mode-ab').forEach((e) => { e.hidden = mode !== 'ab'; });
  document.querySelectorAll('.mode-loop').forEach((e) => { e.hidden = mode !== 'loop'; });
  $('variant').hidden = mode !== 'loop' || !app.route;
}
document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => switchMode(t.dataset.mode)));

// ---------- Plannen ----------
async function endpoints(graph, place, dir) {
  if (place.nodeId && graph.nodes.has(place.nodeId)) {
    return { ids: [place.nodeId], costs: new Map([[place.nodeId, 0]]), legs: new Map() };
  }
  const ids = nearestNodes(graph, place, 3);
  if (!ids.length) throw new Error('Geen knooppunten gevonden in de buurt.');
  const res = await Promise.all(ids.map((id) => {
    const n = graph.nodes.get(id);
    return dir === 'start' ? streetRoute(place, n) : streetRoute(n, place);
  }));
  return { ids, costs: new Map(ids.map((id, i) => [id, res[i].length])), legs: new Map(ids.map((id, i) => [id, res[i]])) };
}

async function planAB(from, to) {
  if (haversine(from, to) > MAX_AB_METERS) throw new Error('Begin en eind liggen te ver uit elkaar (max. 100 km hemelsbreed).');
  const graph = await loadGraph(tilesForCorridor(from, to));
  progress('Route zoeken…', 1);
  const s = await endpoints(graph, from, 'start');
  const e = await endpoints(graph, to, 'end');
  await tick();
  const r = findRoute(graph, s.ids, e.ids, prefs(), { startCosts: s.costs, endCosts: e.costs });
  if (r.error) return { error: r.error };
  const a = s.legs.get(r.nodeIds[0]);
  const x = e.legs.get(r.nodeIds.at(-1));
  const route = combineRoute(graph, r, a?.coords ?? null, x?.coords ?? null);
  return { route, meta: { overCapPct: r.overCapPct, relaxed: r.relaxed, straightLine: !!(a?.fallback || x?.fallback) } };
}

async function planLoop(start, targetM, seed, avoidEdges) {
  const graph = await loadGraph(tilesForCircle(start, targetM / 3 / 1.25 + 2000));
  progress('Rondje zoeken…', 1);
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
  return { route, meta: { withinTolerance: r.withinTolerance, straightLine: !!approach?.fallback, targetKm: targetM / 1000 } };
}

/** @returns {Promise<boolean>} true als er een nieuwe route is */
async function plan({ variant = false } = {}) {
  if (app.busy) return false;
  app.lastAction = () => plan({ variant });
  app.busy = true;
  $('plan').disabled = true;
  progress('Bezig…', 0);
  try {
    let res;
    if (app.mode === 'ab') {
      const from = await resolvePlace('from', 'een vertrekpunt');
      const to = await resolvePlace('to', 'een bestemming');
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
    store.set('fietsroute:last', { route: app.route, meta: app.meta, mode: app.mode, dest: app.dest, places: app.places });
    setStatus('');
    return true;
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'Er ging iets mis.', true, true);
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
    $('stats').innerHTML = '';
    $('band').innerHTML = ''; $('bars').innerHTML = ''; $('signBar').innerHTML = '';
    $('startRide').hidden = true;
    $('warnings').innerHTML = `<div class="warn">Er is geen route die helemaal verhard is.<br>
      <button class="secondary" id="tryAny">Probeer met 'maakt niet uit'</button></div>`;
    $('tryAny').addEventListener('click', () => { document.querySelector('input[name=surface][value=any]').checked = true; savePrefs(); plan(); });
  } else {
    setStatus('Geen route gevonden tussen deze punten over het knooppuntennetwerk.', true);
  }
}

function speed() { return BIKES[document.querySelector('input[name=bike]:checked').value].speed; }

function showResult() {
  const route = app.route, meta = app.meta ?? {};
  $('result').hidden = false;
  $('startRide').hidden = false;
  const { total, scenic } = renderProfile($('band'), $('bars'), route);
  const mins = Math.round((total / 1000 / speed()) * 60);
  const time = mins >= 60 ? `${Math.floor(mins / 60)}u ${String(mins % 60).padStart(2, '0')}` : `${mins} min`;
  $('stats').innerHTML = [
    [km(total), 'afstand'], [time, `bij ${speed()} km/u`], [`${route.signs.length}`, `bordjes · ${Math.round(scenic * 100)}% mooi`],
  ].map(([b, s]) => `<div class="stat"><b>${escapeHtml(b)}</b><span>${escapeHtml(s)}</span></div>`).join('');
  const w = [];
  if (meta.overCapPct != null) w.push(`Deze route is ${meta.overCapPct}% langer dan de kortste.`);
  if (meta.relaxed) w.push('Je voorkeuren zijn iets losser genomen, anders werd de route langer dan je toestaat.');
  if (meta.withinTolerance === false) w.push(`Dichtstbijzijnde rondje: ${km(total)} (gevraagd ${meta.targetKm ?? $('km').value} km).`);
  if (meta.straightLine) w.push('De route naar het eerste of laatste bordje is als rechte lijn getekend (routeplanner niet bereikbaar).');
  $('warnings').innerHTML = w.map((t) => `<div class="warn">${escapeHtml(t)}</div>`).join('');
  renderSignBar($('signBar'), route, (i) => view.focusSign(i));
  view.showRoute(route, { colored: $('colorMap').checked });
  $('variant').hidden = app.mode !== 'loop';
}

$('plan').addEventListener('click', () => plan());
$('variant').addEventListener('click', () => plan({ variant: true }));
$('startRide').addEventListener('click', () => {
  if (app.route) startRide(app.route, { createMap, onReplan: replanFrom });
});

async function replanFrom(pos) {
  if (!app.dest) return;
  switchMode('ab');
  setPlace('from', { label: 'Huidige positie', lat: pos.lat, lon: pos.lon });
  setPlace('to', app.dest);
  // Alleen terug naar onderweg met een nieuwe route; anders blijft het planscherm
  // met de foutmelding staan, in plaats van stilletjes de oude route te tonen.
  if (await plan()) startRide(app.route, { createMap, onReplan: replanFrom });
}

initRideView();
loadPrefs();
updateOutputs();

// Laatste route terugzetten.
const saved = store.get('fietsroute:last');
if (saved?.route) {
  app.route = saved.route;
  app.meta = saved.meta;
  app.dest = saved.dest;
  for (const f of ['from', 'to', 'loopStart']) if (saved.places?.[f]) setPlace(f, saved.places[f]);
  switchMode(saved.mode ?? 'ab');
  showResult();
  setStatus('Je laatste route.');
}

// Voor debuggen in de console.
window.__app = { app, map };
