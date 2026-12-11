# Fietsroute-knooppunten — bouwplan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Een statische website om over het Nederlandse knooppuntennetwerk fietsroutes te plannen (A→B en rondjes) met voorkeuren voor ondergrond, mooi, saai en eentonigheid, met een bordjesbalk en een onderweg-stand op de telefoon.

**Architecture:** Alles draait in de browser. Ruwe OSM-gegevens komen per tegel van Overpass en worden in IndexedDB bewaard. Een pure module bouwt daaruit een knooppuntengraaf met scores per verbinding. Pure zoekmodules rekenen A→B-routes en rondjes uit. PDOK zoekt adressen op en BRouter berekent de aanloop en de uitloop. De UI-modules (Leaflet) zijn dunne lagen bovenop de pure logica. Die pure logica wordt getest met `node --test`.

**Tech Stack:** HTML/CSS/vanilla JavaScript (ES-modules), Leaflet 1.9.4 (via unpkg-CDN), Node 26 ingebouwde testrunner (`node --test`), `python -m http.server` als lokale server.

**Spec:** `docs/2026-12-11-fietsroute-knooppunten-design.md`

## Global Constraints

- Alle tekst die de gebruiker ziet is Nederlands.
- Alleen gratis openbare diensten: OSM-tegels, Overpass (`https://overpass-api.de/api/interpreter`), PDOK Locatieserver (`https://api.pdok.nl/bzk/locatieserver/search/v3_1/`), BRouter (`https://brouter.de/brouter`). Voeg bronvermelding toe op de kaart ("© OpenStreetMap-bijdragers, BRouter, PDOK").
- Geen build-stap, geen npm-afhankelijkheden in de site zelf. `package.json` bevat alleen `"type": "module"` en een `test`-script.
- Pure modules (`js/core/**`) importeren nooit Leaflet, `fetch`, `window` of `indexedDB`.
- Waarden uit de spec: aankomst bij bordje ≤ **30 m**; "naast de route" > **75 m**; omweg-grens **+30%** (zacht); eentonigheidsdrempel **5 km**; rondje-marge **±10%**; maximale A→B-afstand hemelsbreed **100 km**; tegels ≈ **10×10 km**; **3** kandidaat-knooppunten rond elk adres.
- Alleen Nederland; voor eigen gebruik.

## Review Focus

1. **Een knooppunt met een bordnummer dat in het gebied twee keer voorkomt** (nummers zijn alleen per regio uniek). Verwacht: knooppunten worden op OSM-id geïdentificeerd, nooit op nummer. Test in Task 2.
2. **Een verbinding die over de rand van twee tegels loopt.** Verwacht: na het samenvoegen van de tegels bestaat de verbinding heel. Test in Task 2 (samenvoegen van dubbele elementen) en Task 7.
3. **Een knooppunt zonder `rcn_ref` of een doodlopende routeweg.** Verwacht: er ontstaat geen verbinding naar een "bordje" dat niet bestaat (anti-doel). Test in Task 2.
4. **De gps springt of geeft een onnauwkeurige positie** (accuracy > 50 m). Verwacht: geen doorschuiven en geen "naast de route"-melding op basis van een onnauwkeurige positie. Test in Task 6.
5. **Een rondje van een lengte die in een dun netwerk niet haalbaar is** (bijv. 15 km op het platteland). Verwacht: de site toont het rondje dat er het dichtst bij komt, met de werkelijke lengte, en hangt niet. Test in Task 5.

---

## Bestandsstructuur

```
index.html                 — pagina, Leaflet via CDN, twee schermen (plannen/onderweg)
css/style.css              — opmaak, bordjes, onderweg-stand
js/app.js                  — opstart en koppeling tussen UI en logica
js/core/geo.js             — afstand, peiling, afstand punt↔lijn, lengte van een lijn
js/core/network.js         — Overpass-JSON → graaf met scores per verbinding
js/core/scores.js          — ondergrond-, saai- en mooi-scores, dominante weg
js/core/cost.js            — voorkeuren → kosten per verbinding
js/core/search.js          — A→B-zoeken met eentonigheid, via/vermijd, omweg-grens
js/core/loop.js            — rondjes en varianten
js/core/tiles.js           — tegels voor een strook of cirkel
js/core/ride.js            — onderweg-toestand (doorschuiven, naast route)
js/core/combine.js         — aanloop + knooppuntroute + uitloop combineren
js/services/overpass.js    — ophalen per tegel en cache
js/services/cache.js       — IndexedDB-wrapper
js/services/pdok.js        — adres zoeken
js/services/brouter.js     — straatroute tussen twee punten
js/ui/planView.js          — formulier, kaart, route tekenen
js/ui/signBar.js           — bordjesbalk
js/ui/rideView.js          — onderweg-stand
tests/*.test.js            — tests per core-module
tests/fixtures/*.json      — kleine Overpass-voorbeelden
```

## Gedeelde typen (door alle taken gebruikt)

```js
/** @typedef {{lat:number, lon:number}} LatLon */
/** @typedef {{id:number, ref:string, lat:number, lon:number}} Node   // id = OSM-node-id */
/** @typedef {{
 *   id:string,               // `${a}-${b}` met a<b
 *   a:number, b:number,      // node-ids
 *   coords:LatLon[],         // van a naar b
 *   length:number,           // meters
 *   unpaved:number,          // 0..1 aandeel onverhard
 *   boring:number,           // 0..1
 *   scenic:number,           // 0..1
 *   road:string|null,        // dominante weg/water-naam of ref
 * }} Edge */
/** @typedef {{nodes:Map<number,Node>, edges:Map<string,Edge>, adj:Map<number,string[]>}} Graph */
/** @typedef {{
 *   surface:'paved'|'any'|'unpaved',
 *   avoidBoring:boolean, avoidMonotony:boolean, preferScenic:boolean,
 *   via:number[], avoid:number[],
 * }} Prefs */
/** @typedef {{nodeIds:number[], edgeIds:string[], length:number, cost:number,
 *   overCapPct:number|null, relaxed:boolean}} NodeRoute */
```

---

### Task 1: Projectopzet en geo-hulpfuncties

**Files:**
- Create: `package.json`, `.gitignore`, `js/core/geo.js`, `tests/geo.test.js`

**Interfaces:**
- Produces: `haversine(a:LatLon, b:LatLon): number` (m), `bearing(a,b): number` (graden 0–360), `polylineLength(coords:LatLon[]): number`, `distanceToPolyline(p:LatLon, coords:LatLon[]): {distance:number, along:number}` (along = m vanaf het begin tot het dichtstbijzijnde punt), `straightRuns(coords:LatLon[], maxBendDeg:number): number[]` (lengtes van stukken waarin de richting minder dan `maxBendDeg` afwijkt).

- [ ] **Step 1:** `git init`, `package.json` met `{"type":"module","scripts":{"test":"node --test tests/"}}`, `.gitignore` met `node_modules/`.
- [ ] **Step 2: Write the failing tests** in `tests/geo.test.js`:
  - `haversine({lat:52,lon:5},{lat:52,lon:5.01})` ≈ 684 m (±2)
  - `bearing({lat:52,lon:5},{lat:53,lon:5})` ≈ 0; naar het oosten ≈ 90
  - `polylineLength` van 3 punten = som van de 2 haversines
  - `distanceToPolyline` van een punt 100 m naast het midden van een rechte lijn van 1 km → distance ≈ 100, along ≈ 500
  - `straightRuns` van een L-vorm (2 rechte poten van 1 km en 500 m, hoek 90°) met `maxBendDeg=20` → `[≈1000, ≈500]`
- [ ] **Step 3:** Run `npm test` → FAIL.
- [ ] **Step 4:** Implementeer `js/core/geo.js` (equirectangulaire projectie rond het punt is goed genoeg voor punt↔lijn).
- [ ] **Step 5:** Run `npm test` → PASS.
- [ ] **Step 6:** Commit `feat: projectopzet en geo-hulpfuncties`.

---

### Task 2: Netwerk bouwen uit Overpass-gegevens (met scores)

**Files:**
- Create: `js/core/network.js`, `js/core/scores.js`, `tests/network.test.js`, `tests/scores.test.js`, `tests/fixtures/small-network.json`

**Interfaces:**
- Consumes: geo.js.
- Produces:
  - `mergeElements(...lists: object[][]): object[]`: voegt Overpass-`elements` uit meerdere tegels samen en ontdubbelt op `type+id`.
  - `buildGraph(elements: object[], areas: Area[]): Graph`
  - `scoreSegments(segments: Segment[], areas: Area[]): {unpaved, boring, scenic, road}` in `scores.js`
  - `/** @typedef {{coords:LatLon[], tags:object}} Segment */` (een stuk van één OSM-weg)
  - `/** @typedef {{kind:'scenic'|'industrial'|'water-line'|'major-road', coords:LatLon[], closed:boolean}} Area */`
  - `extractAreas(elements): Area[]`: uit elementen met `landuse=forest|meadow|industrial`, `natural=wood|water|heath`, `leisure=park|nature_reserve`, `waterway=river|canal`, `highway=primary|secondary|trunk`.

**Algoritme `buildGraph`** (beslist, niet aan de bouwer):
1. Knooppunten = OSM-nodes met tag `rcn_ref`. Identificatie altijd op OSM-id.
2. Routeweg-OSM-ways = ways die lid zijn van een relatie met `network=rcn`.
3. Maak een graaf op OSM-node-niveau van die ways (beide richtingen; `oneway` negeren).
4. Loop vanaf elk knooppunt elke uitgaande richting af tot je een ander knooppunt bereikt. Bij een splitsing (graad > 2) zonder knooppunt: vertak en volg elke tak. Een tak die doodloopt of terugkomt bij het startknooppunt levert geen verbinding op.
5. Eén verbinding per knooppuntpaar. Zijn er meerdere, houd dan de kortste.

**Scores** (startwaarden; de bouwer mag ze bijstellen):
- `unpaved`: aandeel lengte met `surface` in {unpaved, gravel, fine_gravel, compacted, dirt, ground, grass, sand, earth} of zonder `surface` maar met `highway=track` en `tracktype≠grade1`.
- `boring`: gemiddelde van drie delen: (a) aandeel lengte in rechte stukken > 1,5 km (`straightRuns`, `maxBendDeg=15`), (b) aandeel binnen 30 m van `major-road`, (c) aandeel binnen een `industrial`-vlak.
- `scenic`: aandeel steekproefpunten (elke 50 m) binnen een `scenic`-vlak of binnen 50 m van `water-line` / de rand van een `natural=water`-vlak.
- `road`: de `name` (of anders de `ref`) van de way met de grootste lengte binnen de verbinding. Is die korter dan 50% van de verbinding, dan `null`.

- [ ] **Step 1:** Maak `tests/fixtures/small-network.json`, met de hand opgebouwd in Overpass-formaat (`out geom`-stijl met `nodes` en `geometry` op de ways): 4 knooppunten (refs `"12"`, `"34"`, `"7"` en een tweede `"12"` ver weg), een rcn-relatie, een verharde en een onverharde weg, een splitsing zonder knooppunt, een doodlopende tak en een bosvlak.
- [ ] **Step 2: Write the failing tests:**
  - `buildGraph` geeft precies de verwachte verbindingen, met `id`'s als `${min}-${max}` op OSM-id.
  - Twee knooppunten met ref `"12"` bestaan allebei, als aparte nodes (Review Focus 1).
  - De doodlopende tak levert geen verbinding op (Review Focus 3).
  - `mergeElements` van twee lijsten met overlap geeft geen dubbele elementen. Een way die in de twee tegels half zichtbaar is, wordt na het samenvoegen één verbinding (Review Focus 2).
  - `scoreSegments`: een volledig onverhard stuk → `unpaved` = 1. Een stuk door het bosvlak → `scenic` > 0,8. Een recht stuk van 3 km langs `primary` → `boring` > 0,6. `road` is de naam van de langste way.
- [ ] **Step 3:** Run `npm test` → FAIL.
- [ ] **Step 4:** Implementeer `scores.js` en daarna `network.js`.
- [ ] **Step 5:** Run `npm test` → PASS.
- [ ] **Step 6:** Commit `feat: knooppuntengraaf met scores`.

---

### Task 3: Kostenfunctie uit voorkeuren

**Files:**
- Create: `js/core/cost.js`, `tests/cost.test.js`

**Interfaces:**
- Produces: `edgeCost(edge: Edge, prefs: Prefs, weight: number): number` (`weight` 0..1 schaalt hoe sterk de zachte voorkeuren meetellen; `Infinity` = verboden), `monotonyPenalty(runMeters: number, addMeters: number): number`, `DEFAULT_PREFS: Prefs`.

Vaste regels uit de spec:
- `surface:'paved'` en `edge.unpaved > 0.2` → `Infinity` (harde eis, onafhankelijk van `weight`).
- Een knooppunt in `prefs.avoid` → elke verbinding die het raakt is `Infinity`.
- Eentonigheid: tot 5 km op dezelfde `road` gratis. Daarboven kost elke extra km steeds meer (de vorm kiest de mens, zie Step 3).

- [ ] **Step 1: Write the failing tests:**
  - `edgeCost` met `weight=0` en zonder harde eisen = `edge.length`.
  - `paved` + `unpaved=0.5` → `Infinity`, ook bij `weight=0`.
  - `preferScenic`: een verbinding met `scenic=1` is goedkoper dan dezelfde verbinding met `scenic=0`.
  - `avoidBoring`: een verbinding met `boring=1` is duurder dan met `boring=0`.
  - `surface:'unpaved'`: `unpaved=1` is goedkoper dan `unpaved=0`.
  - `monotonyPenalty(4000, 500) === 0`. `monotonyPenalty(6000, 1000) > monotonyPenalty(5000, 1000) > 0`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Request human input.** Maak `cost.js` af, maar laat in `edgeCost` één `TODO(human)`-blok staan voor de factoren (hoe zwaar mooi, saai en ondergrond wegen). Vraag de gebruiker om die 5–10 regels te schrijven. Wacht op de bijdrage.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: kostenfunctie voor voorkeuren`.

---

### Task 4: A→B-zoeken met eentonigheid, via-punten en omweg-grens

**Files:**
- Create: `js/core/search.js`, `tests/search.test.js`

**Interfaces:**
- Consumes: `edgeCost`, `monotonyPenalty`, `Graph`, `Prefs`.
- Produces:
  - `findRoute(graph, startIds:number[], endIds:number[], prefs, opts?:{penalty?:Map<string,number>, startCosts?:Map<number,number>, endCosts?:Map<number,number>}): NodeRoute | {error:'NO_ROUTE'|'NO_ROUTE_PAVED'}`. Begint bij één van `startIds` en eindigt bij één van `endIds`. `startCosts` en `endCosts` zijn de lengtes (m) van de aanloop en de uitloop per kandidaat-knooppunt. Die tellen mee in de keuze, zodat de combinatie aanloop + knooppunten + uitloop het goedkoopst is (spec §3). `opts.penalty` vermenigvuldigt de kosten per verbinding.
  - `searchCore(graph, from:number, to:number, prefs, weight:number, penalty?): {nodeIds, edgeIds, length, cost} | null` (exporteren voor loop.js).

**Algoritme** (beslist):
- Dijkstra over toestanden `(node, road, runBucket)`, met `runBucket = min(20, floor(runMeters/1000))`. Wisselt de `road` (of is die `null`), dan wordt `run` 0. Kosten = `edgeCost(…, weight) * (penalty.get(id) ?? 1) + monotonyPenalty(run, edge.length)` (dat laatste alleen als `avoidMonotony`).
- Via-punten: route in stukken `start → via1 → … → eind`, aan elkaar geplakt.
- Omweg-grens: bereken eerst `shortest` met `weight=0` en zonder `paved`-verbod. Probeer daarna `weight` in `[1, 0.5, 0.25, 0]` en neem de eerste route met `length ≤ 1.3 × shortest`. Lukt geen enkele, neem dan de route met `weight=1` en zet `overCapPct`. `relaxed = weight < 1`.
- `paved` zonder route → `{error:'NO_ROUTE_PAVED'}`.

- [ ] **Step 1: Write the failing tests** op een met de hand gebouwde graaf (zonder Overpass):
  - Zonder voorkeuren wordt de kortste route gekozen.
  - Met `preferScenic` wordt een iets langere bosroute (≤ +30%) gekozen. Is de bosroute +80%, dan wordt de kortste gekozen en `relaxed=true`.
  - Met `avoidMonotony`: een route van 4 verbindingen van elk 3 km op dezelfde `road` verliest van een even lange route met wisselende wegen. Beide stukken van 3 km apart zijn onder de drempel, dus dit test dat de run over verbindingen heen wordt opgeteld.
  - `via` dwingt een knooppunt af. `avoid` vermijdt een knooppunt.
  - `paved` met alleen een onverharde verbinding → `NO_ROUTE_PAVED`.
  - Meerdere `startIds`: de goedkoopste start wint. Met `startCosts` die de dichtste start 5 km aanloop geeft, wint een start met 200 m aanloop, ook als de knooppuntroute daarvandaan 1 km langer is.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer `search.js` (binaire heap inline in het bestand).
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: route zoeken over knooppunten`.

---

### Task 5: Rondjes en varianten

**Files:**
- Create: `js/core/loop.js`, `tests/loop.test.js`

**Interfaces:**
- Consumes: `searchCore`, geo.js.
- Produces: `findLoop(graph, startId:number, targetMeters:number, prefs, opts:{seed:number, avoidEdges?:Set<string>}): NodeRoute & {withinTolerance:boolean}`. `avoidEdges` = de verbindingen van eerdere varianten.

**Algoritme** (beslist):
- Seeded RNG (mulberry32 op `seed`). Begin-richting `θ0 = rng()*360`.
- Probeer 8 richtingen `θ = θ0 + k*45°`. Elke poging gebruikt 2 keerpunten op peiling θ en θ+60°, op afstand `d = targetMeters / 3 / 1.25` hemelsbreed van de start. Neem het dichtstbijzijnde knooppunt bij elk doelpunt.
- Route: start → K1 → K2 → start met `searchCore`. Na elk stuk krijgen de gebruikte verbindingen penalty ×5 (niet dubbel fietsen). `avoidEdges` krijgen vanaf het begin penalty ×2.
- Kies de poging met de laagste kosten waarvan `|length − target| ≤ 10%`. Is er geen, kies dan de poging die het dichtst bij de doellengte komt en zet `withinTolerance=false`.
- Hooguit 8 pogingen × 3 zoekacties. Nooit eindeloos doorgaan.

- [ ] **Step 1: Write the failing tests** op een rasternetwerk van 10×10 knooppunten (1 km uit elkaar), gemaakt in een testhulpfunctie:
  - `findLoop(…, 20000, …)` begint en eindigt bij `startId`, met een lengte binnen ±10%.
  - Minder dan 20% van de lengte gaat twee keer over dezelfde verbinding.
  - Dezelfde `seed` geeft hetzelfde resultaat. Een andere `seed` met `avoidEdges` van de eerste geeft minstens 30% andere verbindingen.
  - In een klein netwerk (3×3) met een doel van 60 km komt er wel een resultaat met `withinTolerance=false`, binnen 1 s (Review Focus 5).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer `loop.js`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: rondjes met varianten`.

---

### Task 6: Onderweg-toestand

**Files:**
- Create: `js/core/ride.js`, `tests/ride.test.js`

**Interfaces:**
- Produces:
  - `/** @typedef {{legs: {kind:'approach'|'nodes'|'exit', coords:LatLon[]}[], signs:{nodeId:number, ref:string, lat:number, lon:number}[]}} FullRoute */` (gemaakt in Task 7)
  - `initRide(route: FullRoute): RideState`
  - `updateRide(state: RideState, fix:{lat, lon, accuracy:number}): RideState`
  - `RideState = {nextSignIdx:number, phase:'approach'|'nodes'|'exit'|'done', distanceToNext:number, bearingToNext:number, offRoute:boolean, lastGoodFix:LatLon|null}`

Regels (uit de spec en de reviewbeslissingen):
- Binnen 30 m van het volgende bordje → `nextSignIdx++`.
- Dichter bij bordje `i+1` dan bij bordje `i`, en de positie langs de route voorbij bordje `i` → ook doorschuiven.
- `offRoute` als de afstand tot de hele route > 75 m.
- Een fix met `accuracy > 50` verandert `nextSignIdx` en `offRoute` niet (Review Focus 4).
- Fase: `approach` voor het eerste bordje, `exit` na het laatste, `done` binnen 30 m van het eindpunt.

- [ ] **Step 1: Write the failing tests** voor elke regel hierboven, plus: een fix met accuracy 120 m die 200 m naast de route ligt, geeft geen `offRoute`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer `ride.js`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: onderweg-logica`.

---

### Task 7: Tegels, diensten en het combineren van routes

**Files:**
- Create: `js/core/tiles.js`, `js/core/combine.js`, `js/services/cache.js`, `js/services/overpass.js`, `js/services/pdok.js`, `js/services/brouter.js`, `tests/tiles.test.js`, `tests/combine.test.js`

**Interfaces:**
- Produces:
  - `tileKey(lat, lon): string`: tegels van 0,09° lat × 0,15° lon (≈10×10 km). Sleutel `"${i}_${j}"`.
  - `tilesForCorridor(a:LatLon, b:LatLon, marginM=8000): string[]`: tegels met hun middelpunt binnen `marginM` van het lijnstuk AB.
  - `tilesForCircle(c:LatLon, radiusM): string[]`. Voor rondjes geldt `radiusM = target/3/1.25 + 5000`.
  - `tileBBox(key): {s,w,n,e}`
  - `MAX_AB_METERS = 100000`
  - `nearestNodes(graph, p:LatLon, k=3): number[]` (in combine.js)
  - `combineRoute(graph, nodeRoute:NodeRoute, approach:LatLon[]|null, exit:LatLon[]|null): FullRoute`
  - `fetchTiles(keys:string[], onProgress?): Promise<object[]>`: Overpass per tegel, gecachet in IndexedDB (`cache.js`: `get(key)`, `put(key, value)`). Tegels worden één voor één opgehaald (de Overpass-limiet). Bij HTTP 429/504: 1× opnieuw proberen na 5 s.
  - Overpass-query per tegel (één request): `relation["network"="rcn"](bbox); way(r); node(w); ` + `node["rcn_ref"](bbox);` + de gebiedstypen uit Task 2, met `out geom;` (rcn-ways ook met `out body;` voor de `nodes`-lijsten).
  - `searchAddress(q): Promise<{label, lat, lon}[]>` via PDOK `free?q=…&rows=5&fq=type:(adres OR weg OR woonplaats)`. `centroide_ll` "POINT(lon lat)" ontleden.
  - `streetRoute(a:LatLon, b:LatLon): Promise<LatLon[]>` via BRouter `?lonlats=lon,lat|lon,lat&profile=trekking&alternativeidx=0&format=geojson`. Valt dit weg, dan een rechte lijn met een `fallback: true`-markering.

- [ ] **Step 1: Write the failing tests:**
  - `tilesForCorridor` van Utrecht naar Amersfoort (≈20 km) geeft een aaneengesloten strook, en alle tegels liggen binnen 8 km + een halve tegel.
  - `tilesForCircle` bevat de tegel van het middelpunt.
  - `nearestNodes` geeft de 3 dichtstbijzijnde op afstand gesorteerd.
  - `combineRoute` maakt `legs` in de volgorde approach→nodes→exit (zonder approach of exit als die `null` zijn), en `signs` in de routevolgorde met de juiste `ref`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implementeer `tiles.js` en `combine.js`. Daarna de services. Die zijn dunne `fetch`-wrappers, dus geen unit-tests; ze worden in Task 9 met de hand geprobeerd.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `feat: tegels, diensten en route combineren`.

---

### Task 8: Planscherm, kaart en bordjesbalk

**Files:**
- Create: `index.html`, `css/style.css`, `js/app.js`, `js/ui/planView.js`, `js/ui/signBar.js`

**Interfaces:**
- Consumes: alles uit Tasks 2–7.
- Produces: `renderSignBar(el, route:FullRoute, edgesInfo, onSignClick(idx))`, `initPlanView(map, handlers)`.

Wat er op het scherm moet staan (uit de spec):
- Een modus-schakelaar **"Van A naar B" / "Rondje"**.
- A→B: twee invoervelden (adres met PDOK-suggesties, of een knooppuntnummer na tikken op de kaart).
- Rondje: een startveld en **"Aantal km"** (10–150, standaard 40) en een knop **"Andere variant"**.
- Voorkeuren: ondergrond (3 keuzes: "Alleen verhard", "Maakt niet uit", "Liefst onverhard") en de vinkjes "Vermijd saaie stukken", "Vermijd eentonigheid", "Liefst mooie stukken".
- De knop "Plan route" met een voortgangstekst ("Knooppunten ophalen… 3/7").
- Kaart: de route in groen, aanloop en uitloop gestippeld blauw, knooppunten als ronde bordjes met hun nummer (stijl: wit nummer op groene cirkel). Tikken op een knooppunt opent een popup met **"Via dit knooppunt"** en **"Vermijd dit knooppunt"**.
- Bordjesbalk: `[12] 2,3 km → [34] …` met per stuk een korte uitleg (bijvoorbeeld "bos", "onverhard", "langs N-weg" uit de scores). Tikken op een bordje zoomt naar dat bordje.
- Totaal: km, aandeel onverhard. Bij `overCapPct`: "Deze route is X% langer dan de kortste". Bij `NO_ROUTE_PAVED`: melding plus de knop "Probeer met 'maakt niet uit'". Bij A→B > 100 km: "Begin en eind liggen te ver uit elkaar (max. 100 km)". Bij `withinTolerance=false`: "Dichtstbijzijnde rondje: X km".
- Route bewaren in `localStorage` (laatste route) en de knop **"Start onderweg"**.

- [ ] **Step 1:** Bouw de pagina en de koppeling. Flow van A→B in `app.js`: adressen opzoeken → afstand-check (`MAX_AB_METERS`) → `fetchTiles(tilesForCorridor)` → `mergeElements` → `buildGraph` → `nearestNodes` (3 per kant) → `streetRoute` voor de 3 aanlopen en de 3 uitlopen → `findRoute` met `startCosts`/`endCosts` → `combineRoute`. Rondje vanaf een adres: het dichtstbijzijnde knooppunt plus de aanloop heen en terug, en `findLoop` met `target − 2×aanloop`.
- [ ] **Step 2:** Start `python -m http.server 8080` en open `http://localhost:8080` in de browser.
- [ ] **Step 3:** Controleer met de hand: (a) A→B van "Utrecht Centraal" naar "Amersfoort Centraal" geeft een route met bordjes; (b) een rondje van 40 km vanaf een adres in Utrecht geeft binnen ±10%; (c) "Andere variant" geeft een zichtbaar ander rondje; (d) "Alleen verhard" verandert de route of geeft de melding; (e) "Vermijd dit knooppunt" werkt; (f) geen fouten in de console.
- [ ] **Step 4:** Commit `feat: planscherm met kaart en bordjes`.

---

### Task 9: Onderweg-stand

**Files:**
- Create: `js/ui/rideView.js`
- Modify: `index.html`, `css/style.css`, `js/app.js`

**Interfaces:**
- Consumes: `initRide`, `updateRide`, `FullRoute`.
- Produces: `startRide(route: FullRoute)`, `stopRide()`.

Wat er op het scherm moet staan:
- Een heel groot bordje met het volgende nummer (minstens 40% van de schermbreedte), een draaiende pijl (`bearingToNext` min de kompasrichting als die er is, anders de rijrichting uit de laatste twee fixes), de afstand ("350 m") en klein het bordje daarna.
- Tijdens de aanloop: "Naar startpunt [12]". Tijdens de uitloop: "Naar bestemming". Bij `done`: "Aangekomen 🎉".
- `offRoute`: een oranje balk "Je zit naast de route" plus de knop **"Plan vanaf hier"**. Die plant opnieuw vanaf de huidige positie naar dezelfde bestemming (bij een rondje: terug naar het startpunt).
- Een kleine kaart met de eigen positie. Hoog contrast en grote letters; scherm-aan via de Wake Lock API als die beschikbaar is.
- Gps via `navigator.geolocation.watchPosition` met `enableHighAccuracy: true`.

- [ ] **Step 1:** Bouw het scherm.
- [ ] **Step 2:** Controleer in de browser met de mobiele weergave (375×812) en gesimuleerde posities (via de console `updateRide` aanroepen met punten langs de route): doorschuiven bij een bordje, overslaan, de melding "naast de route", en geen melding bij een slechte accuracy.
- [ ] **Step 3:** Commit `feat: onderweg-stand`.

---

### Task 10: Eindcontrole

- [ ] **Step 1:** `npm test` → alles PASS.
- [ ] **Step 2:** Loop de doelen 1–5 uit de spec langs in de browser (desktop en mobiel) en noteer wat werkt en wat niet.
- [ ] **Step 3:** Schrijf `README.md` (Nederlands): hoe je de site start (`python -m http.server 8080`), hoe je hem op de telefoon gebruikt (zelfde wifi, `http://<pc-ip>:8080`; let op: gps in de browser vraagt https, behalve op localhost, dus voor de telefoon is hosting op bijvoorbeeld GitHub Pages nodig), en de bronvermelding.
- [ ] **Step 4:** Commit `docs: README`.
