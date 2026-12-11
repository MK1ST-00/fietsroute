# Fietsroute-website met knooppunten — ontwerp

*11 december 2026*

## Waarom

Je wilt een fietstocht kunnen plannen over het Nederlandse knooppuntennetwerk langs **mooie** stukken. Je wilt zelf kunnen kiezen over welke ondergrond je fietst en wat je vermijdt, zoals lange of saaie stukken. Onderweg moet je zonder gedoe zien **welk bordje je nu moet volgen**. Je moet ook gewoon **van adres naar adres** kunnen: het eerste stuk naar het eerste bordje, dan de bordjes volgen, en het laatste stuk van het laatste bordje naar je bestemming.

## Doelen

1. **Plannen op een kaart**, op twee manieren:
   - **Van A naar B**: van adres naar adres, of van knooppunt naar knooppunt.
   - **Rondje**: je kiest een startpunt en het aantal km (bijvoorbeeld 40). De site maakt een rondje terug naar het startpunt, met zo min mogelijk stukken die je twee keer fietst. Met de knop **"Andere variant"** krijg je een ander rondje van ongeveer dezelfde lengte, zodat je kunt blijven afwisselen.
2. **Voorkeuren** die de route echt veranderen:
   - Ondergrond: *alleen verhard*, *maakt niet uit* of *liefst onverhard/bospaden*.
   - Vermijden: *saaie stukken* (lange rechte stukken, langs drukke wegen, door bedrijventerrein) en **eentonigheid**: niet kilometers lang langs dezelfde weg of hetzelfde kanaal fietsen, ook niet als die over meerdere bordjes doorloopt. Dit is geen grens op de totale lengte van de tocht.
   - Voorkeur: *mooi* (bos, water, natuur, parken).
3. **Bordjes-weergave**: de route als een rij bordjes, bijvoorbeeld `[12] → [34] → [7]`, met de afstand tussen de bordjes. Tik je op een bordje, dan zie je op de kaart waar het staat.
4. **Aanloop en uitloop**: vanaf het beginadres naar het eerste knooppunt en vanaf het laatste knooppunt naar het eindadres, getekend als een apart gekleurde lijn op de kaart.
5. **Onderweg-stand** op de telefoon: groot het volgende bordje, de afstand ernaartoe en het bordje daarna. Je eigen positie komt van de gps. Zodra je bij een bordje bent, schuift hij automatisch door.

## Bewust níet (v1)

- Geen accounts, geen opslag in de cloud. Een route bewaren gebeurt lokaal in de browser.
- Geen gesproken navigatie en geen afslag-voor-afslag-aanwijzingen tussen bordjes. Het idee is juist dat je de bordjes volgt.
- Geen offline-modus.
- Alleen Nederland. Het adreszoeken loopt via PDOK, dat alleen Nederland dekt.
- Geen eigen server (dat is aanpak B/C, voor later).

## Wat het níet mag worden (anti-doelen)

- Een route die je naar een bordje stuurt dat er niet staat. Als de data twijfelachtig is (bijvoorbeeld een knooppunt zonder nummer), dan liever geen route over dat knooppunt.
- Een volgepropt scherm op de telefoon. In de onderweg-stand moet je het bordje met één blik kunnen lezen, ook in de zon.
- Een "mooie route" die alleen maar langer is zonder echt mooier te zijn.

## Beperkingen

- Alleen gratis openbare diensten, met hun gebruikslimieten:
  - **OpenStreetMap / Overpass API** voor knooppunten, verbindingen en de omgeving (natuur, wegen).
  - **PDOK Locatieserver** om adressen op te zoeken.
  - **BRouter** (openbare server) voor de aanloop en de uitloop over gewone wegen.
  - **OSM-kaarttegels** voor de achtergrondkaart.
- Daarom: alles wat is opgehaald, wordt in de browser bewaard (IndexedDB) per gebied. Het plangebied is begrensd tot ongeveer 50 × 50 km per keer.
- De site is statisch (HTML/CSS/JS) en werkt dus overal waar je bestanden kunt neerzetten.

## Aanpakken

| | Aanpak | Voor | Tegen |
|---|---|---|---|
| **A** ✅ | Alles in de browser met openbare diensten | Snel te bouwen, gratis, geen server | Gebruikslimieten, "saai" en "mooi" zijn grove schattingen |
| B | Eigen server die heel NL vooraf een score geeft | Beste route-logica, snel | Veel werk, server huren en onderhouden |
| C | Eerst A, later B | Groeit mee met het echte gebruik | Later een verbouwing |

**Gekozen: A**, met de mogelijkheid om later door te groeien naar C. Zo heb je snel iets om op te fietsen en te leren wat "mooi" en "saai" voor jou betekenen, voordat daar veel werk in gaat.

## Hoe het werkt

### 1. Knooppuntengraaf opbouwen
- Haal via Overpass voor het plangebied op:
  - de OSM-punten met `rcn_ref`: dat zijn de knooppunten met hun bordnummer;
  - de routerelaties met `network=rcn` en hun wegen: dat zijn de verbindingen tussen knooppunten.
- Maak een graaf: **knooppunt = punt**, **verbinding = het stuk weg tussen twee opeenvolgende knooppunten**, met de echte lijn.
- Bereken per verbinding:
  - **lengte**;
  - **ondergrond-mix**: het aandeel verhard en onverhard, op basis van `surface`, `highway` en `tracktype`;
  - **saai-score**: het langste rechte stuk, het aandeel langs grote wegen (`primary`/`secondary`/`trunk`) en het aandeel door `landuse=industrial`;
  - **mooi-score**: het aandeel van de lijn dat door of langs bos, water, natuur of park loopt. Dat wordt bepaald met steekproefpunten langs de lijn tegen de opgehaalde vlakken.

### 2. Route zoeken
- Kortste pad (Dijkstra/A*) over de knooppuntengraaf. De kosten van een verbinding zijn de lengte maal factoren uit de voorkeuren:
  - ondergrond die niet past: duurder (bij *alleen verhard* zelfs verboden);
  - saai: duurder als je "vermijd saai" aanzet;
  - mooi: goedkoper als je "voorkeur mooi" aanzet.
- Er komt een grens op hoeveel langer een route door voorkeuren mag worden dan de kortste (standaard +30%), zodat "mooi" niet ontspoort.
- **Eentonigheid**: elke verbinding krijgt de naam of het nummer van de weg/het water waar hij het langst langs loopt. Tijdens het zoeken onthoudt het algoritme hoeveel km je al achter elkaar langs dezelfde weg rijdt. Boven een drempel (startwaarde 5 km) wordt elke extra km steeds duurder.

### 2b. Rondje zoeken
- Invoer: startpunt (adres of knooppunt) en gewenste lengte in km (marge ±10%).
- Aanpak (keuze van de bouwer, als voorstel): kies 2–3 "keerpunt"-knooppunten op ongeveer de juiste afstand in verschillende richtingen. Verbind start → keerpunt(en) → start met dezelfde kostenfunctie, waarbij verbindingen die al gebruikt zijn veel duurder worden. Probeer meerdere kandidaten en houd de beste.
- **"Andere variant"**: kies andere keerpunten (een andere richting of willekeur met een seed), en maak de verbindingen van eerdere varianten iets duurder, zodat de nieuwe echt anders is.

### 3. Van adres naar adres
- Zoek beide adressen op via PDOK.
- Neem rond het beginadres en rond het eindadres de 3 dichtstbijzijnde knooppunten en bereken de aanloop en de uitloop via BRouter.
- Kies de combinatie met de laagste totale kosten (aanloop + knooppunten + uitloop).

### 4. Scherm: plannen
- **Links/boven**: begin en eind (adres of knooppuntnummer), de voorkeuren en een knop "Plan route".
- **Kaart**: de route, de knooppunten als ronde bordjes met hun nummer, en de aanloop en uitloop gestippeld.
- **Bordjesbalk**: `[12] 2,3 km → [34] 4,1 km → [7] …`. Tik je op een bordje, dan zoomt de kaart erheen.
- Een korte uitleg per stuk ("bos, onverhard", "langs N-weg") zodat je ziet waarom deze route gekozen is.

### 5. Scherm: onderweg
- Een groot bordje met het volgende nummer, de afstand en de richting (pijl) ernaartoe, en klein het bordje daarna.
- Onder het bordje een kleine kaart met je eigen positie.
- Je bent "bij een bordje" zodra je binnen 30 m bent. Dan schuift hij door.
- Op de aanloop en de uitloop toont hij geen bordje maar "naar startpunt [12]" of "naar bestemming".

### Techniek (keuze van de bouwer)
- Gewone HTML/CSS/JavaScript (ES-modules) en **Leaflet** voor de kaart. Geen framework nodig.
- De tekst op de site is Nederlands.
- De rekenlogica (graaf bouwen, scores, route zoeken) staat in losse modules zonder kaartcode, zodat die te testen is.

## Open voor de bouwer
- De precieze gewichten van de factoren en de drempels (wat "lang recht" is, enzovoort). Begin met verstandige waarden en stel ze bij op echte routes.
- De vormgeving van de bordjes: de Nederlandse stijl (groen/wit met rond nummer) mag als inspiratie dienen.
- De cache-strategie en hoe het plangebied wordt bepaald.

## Beslissingen van de ontwerper (na review, te controleren)
- **Lange afstanden**: geen vast 50×50 km-vak. Het ophalen gebeurt in tegels van ongeveer 10×10 km langs een strook tussen A en B (plus marge). In v1 is de maximale afstand tussen A en B in rechte lijn 100 km. Daarboven geeft de site een duidelijke melding.
- **Van de route af in de onderweg-stand**: de site blijft rustig. Ben je meer dan 75 m van de route, dan verschijnt een melding "Je zit naast de route". Rijd je een bordje voorbij zonder dat hij doorschoof, dan schuift hij door zodra je dichter bij het bordje daarna bent. Er wordt niet automatisch opnieuw gepland (wel via een knop "Plan vanaf hier").
- **Route aanpassen**: je kunt op een knooppunt op de kaart tikken met "Via dit knooppunt" of "Vermijd dit knooppunt", en dan wordt de route opnieuw berekend. Slepen of handmatig bordjes invoegen komt niet in v1.
- **Voorkeuren niet haalbaar**: "alleen verhard" is een harde eis. Lukt die niet, dan krijg je een melding met de optie om het toch te proberen met "maakt niet uit". De grens van +30% is zacht: als niets binnen die grens valt, toont de site de beste route en zegt hij hoeveel langer die is.

## Gebruik
- **Voor eigen gebruik.** De gratis openbare diensten (OSM-tegels, Overpass, BRouter, PDOK) zijn daarvoor prima, mits met bronvermelding en caching. Een openbare site met veel bezoekers valt buiten v1.
