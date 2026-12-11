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

## Op je telefoon

Een telefoon geeft de gps-positie alleen door aan een site met **https**. Om de onderweg-stand te gebruiken moet de site dus online staan, bijvoorbeeld gratis op GitHub Pages: zet deze map in een GitHub-repository en zet Pages aan. Er is geen bouwstap nodig.

## Tests

```
npm test
```

(Draai dit in deze map, niet in je gebruikersmap.)

## Bronnen

- Kaart en knooppunten: © OpenStreetMap-bijdragers (ODbL), via Overpass API
- Adressen: PDOK Locatieserver
- Route naar het eerste en vanaf het laatste bordje: BRouter

## Bijstellen

- Hoe zwaar mooi, saai en ondergrond tellen: `js/core/cost.js` (`edgeCost`)
- Wat als mooi en saai telt: `js/core/scores.js`
- Eentonigheid (drempel 5 km): `js/core/cost.js` (`MONOTONY_FREE_M`)
