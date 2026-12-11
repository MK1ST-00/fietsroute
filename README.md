# Knooppuntenplanner

Fietsroutes plannen over het Nederlandse knooppuntennetwerk, langs mooie stukken, met je eigen voorkeuren. Onderweg volg je de bordjes.

## Starten

In deze map:

```
python -m http.server 8080
```

Open daarna http://localhost:8080.

## Gebruiken

- **Van A naar B**: vul twee adressen in, of zoom in op de kaart, tik op een knooppunt en kies "Start hier" of "Eindig hier".
- **Rondje**: kies een startpunt en het aantal km. Met **Andere variant** krijg je een ander rondje van ongeveer dezelfde lengte.
- **Voorkeuren**: ondergrond, mooie stukken, saaie stukken vermijden en eentonigheid vermijden (niet kilometers langs dezelfde weg).
- **Via / vermijd**: tik op een knooppunt op de kaart.
- **Onderweg**: druk op "Start onderweg". Je ziet groot het volgende bordje, de afstand en de richting.

De eerste keer in een gebied haalt de site de kaartgegevens op bij OpenStreetMap. Dat kan bij drukte een paar minuten duren. Daarna staan ze 30 dagen in je browser en gaat het snel.

## Online zetten (GitHub Pages)

De site draait gratis op GitHub Pages, ook met https (nodig voor gps op je telefoon).

1. Maak op github.com een nieuwe, lege repository, bijvoorbeeld `fietsroute`.
2. Zet deze map erin: `git remote add origin https://github.com/<jouw-naam>/fietsroute.git` en daarna `git push -u origin main`.
3. Ga in de repository naar **Settings → Pages** en kies bij *Source* voor **GitHub Actions**.
4. Kijk bij **Actions**: de workflow *Site en kaartgegevens publiceren* draait (eerste keer ~10–15 minuten). Daarna staat de site op `https://<jouw-naam>.github.io/fietsroute/`.

De workflow haalt elke maandag de kaart van Nederland op bij Geofabrik en zet alle knooppunten als kleine bestanden naast de site (`data/tiles/`). De site hoeft dan niet meer bij de drukke Overpass-servers aan te kloppen. Ontbreekt die map (zoals lokaal), dan valt de site terug op Overpass.

## Tests

```
npm test
```

(Draai dit in deze map, niet in je gebruikersmap.)

Het bouwscript voor de kaartgegevens: `cd scripts && python -m unittest test_tiling test_build_tiles`

## Bronnen

- Kaart en knooppunten: © OpenStreetMap-bijdragers (ODbL), via Overpass API
- Adressen: PDOK Locatieserver
- Route naar het eerste en vanaf het laatste bordje: BRouter

## Bijstellen

- Hoe zwaar mooi, saai en ondergrond tellen: `js/core/cost.js` (`edgeCost`)
- Wat als mooi en saai telt: `js/core/scores.js`
- Eentonigheid (drempel 5 km): `js/core/cost.js` (`MONOTONY_FREE_M`)
