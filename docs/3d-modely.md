# 3D modely míst plakátů

Modal „Místa ve 3D“ u mapy projektů ukazuje okolí vrcholu z plakátu jako malé diorama. Data se předpočítají jednou na počítači (Node), web je jen vykreslí. Model se zobrazí u každého projektu, který má polohu (`location`) a předpočítaný model.

## Jak to funguje

```
tools/terrain/config.mjs   MODELS – seznam modelů (místo, velikost, pohled)
tools/terrain/models.mjs   stáhne výšky a OSM, zapíše data
        │
        ├─ public/models/<slug>.json   výšky, povrch, cesty, chaty, vrcholy (~100 kB)
        └─ src/data/models.json        seznam modelů pro web (který projekt má model)

src/components/map/ModelDialog.astro   modal (karta s místy, legenda, plocha s modelem)
src/scripts/model-dialog.ts            otevření, mapa v modalu, výběr místa, ovládání
src/scripts/model-viewer.ts            vykreslení modelu do canvasu (paleta, stromy, popisky)
```

Zdroje dat:

- **Výšky**: Terrain Tiles (Mapzen, AWS Open Data), zoom 13 (≈ 30 m). Štíhlé věže a ostré vrcholy jsou v datech nižší (Matterhorn ≈ 4350 m, Tre Cime jen jako hrbol). Popisek hlavního vrcholu proto nese oficiální výšku z konfigurace.
- **Povrch, cesty, chaty, vrcholy**: OpenStreetMap přes Overpass API (ledovce, les, kosodřevina, skála, suť, louky, voda; stezky a cesty; budovy; pojmenované vrcholy s výškou). Plochy, které v OSM nejsou, se dopočítají podle výšky a sklonu (`treeline`, `grassline`).

## Přidání nového modelu

1. **Projekt musí mít polohu.** V `src/content/projects/cs/<slug>.md` i `en/<slug>.md` musí být `location: { lat, lon, label }` (jinak se na mapě neukáže). `<slug>` je název souboru bez `.md`.

2. **Doplň model do `tools/terrain/config.mjs`** do pole `MODELS`:

   ```js
   {
     slug: 'nazev-projektu',                 // stejný jako název souboru projektu
     center: { lat: 46.0000, lon: 7.0000 },  // střed čtverce
     sizeKm: 4,                              // strana čtverce (3–5 km je ideální)
     zoom: 13,                               // výšková data (13 stačí; víc v Evropě nepřidá detail)
     peak: { name: 'Vrchol', elevation: 3000, lat: 46.0000, lon: 7.0000 }, // oficiální výška
     azimuth: 45,                            // odkud se díváme: 0 = od severu, 90 = od východu
     treeline: 2000,                         // horní hranice lesa (m) pro plochy bez značení v OSM
     grassline: 2600,                        // horní hranice luk (m)
     exaggeration: 1.2,                      // převýšení (1 = skutečnost; 1,15–1,3 vypadá přirozeně)
     view: { zoom: 2.2, lat: 46.0, lon: 7.0 }, // nepovinné: výchozí přiblížení a bod, kolem kterého se model otáčí
   },
   ```

   Tipy:
   - Vrchol nemusí být přesně uprostřed. Posuň `center` tak, aby ve čtverci bylo i to, co k místu patří (hřebeny, ledovec, chata, jezero).
   - `azimuth` nastav na pohled, ze kterého místo lidé znají (Matterhorn od Zermattu ≈ 50°, Tre Cime od chaty Locatelli ≈ 0°).
   - Výšku vrcholu ber z oficiálního zdroje (ne z dat), vymyšlená čísla na web nepatří.

3. **Spusť předpočet:**

   ```bash
   npm run terrain -- models
   ```

   Přegenerují se všechny modely (trvá to 1–10 minut, podle vytížení Overpass). Jen jeden model: `npm run terrain -- models <slug>`, ostatní zůstanou beze změny. Výpis ukáže velikost, rozsah výšek, počet ploch z OSM a rozdělení povrchu. Když Overpass neodpoví (`502`, `504`, `TimeoutError`), nástroj zkusí další server. Když selžou všechny, spusť příkaz znovu za pár minut.

4. **Zkontroluj model v prohlížeči:**

   ```bash
   npm run dev
   ```

   Na http://localhost:4321 klikni u mapy projektů na „Místa ve 3D“ a vyber místo. Zkontroluj:
   - je vrchol poznat a není useknutý okrajem čtverce,
   - sedí barvy povrchu (ledovec, les, louky) s fotkami místa,
   - popisky se nepřekrývají a nejsou mimo model,
   - světlý i tmavý režim, mobil i desktop, ovládání klávesnicí.

   Když něco nesedí, uprav `center`, `sizeKm`, `azimuth` nebo `exaggeration` a spusť krok 3 znovu.

5. **Build a nasazení:**

   ```bash
   npm run build
   git add tools/terrain/config.mjs public/models src/data/models.json
   git commit -m "Model: <místo>"
   git push
   ```

   GitHub Actions web nasadí za 1–2 minuty. Před prací v repu nejdřív `git pull` (CMS commituje přímo do main).

## Ručně dostavěné útvary (landmark)

Štíhlé věže a skalní jehly mají v datech s rozlišením ~30 m jen podobu hrbolu. Stejně jako Pocket City dostavuje slavné budovy, model je umí dostavět ručně: klíč `landmark` u modelu v `config.mjs` (příklad: Tre Cime di Lavaredo).

```js
landmark: {
  // sokl: terén uvnitř elipsy se sníží na úroveň sedel mezi věžemi
  plinth: { center: { lat, lon }, rx: 600, ry: 170, rot: 12, level: 2560 },
  towers: [
    // vrchol z OSM (lat, lon), oficiální výška, poloosy půdorysu v metrech
    { name: 'Cima Grande', ele: 2999, lat: 46.61944, lon: 12.30254, rx: 135, ry: 115 },
  ],
},
```

Jak to funguje:

- Nástroj sníží terén v soklu na úroveň sedel a pod věžemi ho srovná. Věže samotné zapíše do dat jako seznam `landmarks` (střed, poloosy, pata, vrchol).
- Prohlížeč je kreslí jako tělesa: pět ustupujících stupňů (stěna, římsy, klenutý vrchol), hranatý nepravidelný obrys, ploché tóny skály podle světla a obrys tuší. Kreslí se ve správném pořadí s terénem, takže se dají obejít dokola.
- Popisky vrcholů, které leží na věži, sedí na její výšce.

Zásady:

- Polohy vrcholů ber z OSM (`natural=peak`), výšky z oficiálních zdrojů, půdorysy (`rx`, `ry`) odhadni z fotek a ortofota.
- `rot` je natočení hřbetu ve stupních od východu proti směru hodinek, `level` výška sedel mezi věžemi.
- Do soklu spadnou i vedlejší vrcholy. Ty, které k útvaru patří, přidej jako menší věže (u Tre Cime Anticima Sud, Croda degli Alpini, Croda Longeres, Torre Comici), jinak elipsu zmenši.
- Model obejdi dokola v modalu a zkontroluj, že věže sedí na sobě i na terénu a popisky se nepřekrývají.
- Vzhled věží (počet stupňů, nepravidelnost obrysu): `prepareTowers` v `src/scripts/model-viewer.ts`.

## Městské modely (kind: 'city')

Městské plakáty (Lisabon, Innsbruck, San Francisco) mají model centra města: čtverec 1,4 km se zástavbou. Postaví ho `tools/terrain/city-models.mjs`, záznam je ve stejném poli `MODELS`:

```js
{
  slug: 'lisbon',
  kind: 'city',
  center: { lat: 38.7110, lon: -9.1365 },
  sizeKm: 1.4,                       // víc = víc budov, větší soubor a pomalejší otáčení
  zoom: 14,
  azimuth: 190,                      // odkud se díváme (Lisabon od Teja)
  peak: { name: 'Lisboa' },          // záloha, kdyby se nenašel žádný popisek
  labels: ['^Castelo de São Jorge$', '^Praça do Comércio$'], // vzory jmen v OSM, první = hlavní popisek
  roofs: 'pitched',                  // 'pitched' = menší domy bez značení dostanou šikmou střechu; 'flat'
  defaultLevels: 4,                  // podlaží u budov bez výšky v OSM (odhad)
  palette: { walls: ['#f4e9d2', …], roofs: ['#c3643f', …] }, // barvy fasád a střech, náhodně podle budovy
  solids: [ … ],                     // nepovinné: ručně dostavěné stavby (níže)
},
```

Co nástroj dělá:

- **Budovy** z OSM: výška z `height`, jinak z `building:levels` × 3,2 m, jinak odhad `defaultLevels`. Výpis ukáže, kolik výšek je odhadnutých. Části budov (`building:part`) nahradí obrys budovy. Části vnořené do sebe (mrakodrapy) postaví na sebe. Střecha podle `roof:shape`, bez značení podle `roofs`.
- **Ulice** jako pásy ve skutečné šířce (hlavní 14 m, ostatní 8 m, pěší 3 m), tramvaje a železnice tenkou tuší. Tunely se vynechají.
- **Povrch**: zástavba (dlažba), náměstí, parky (se stromy), les, voda. Moře a řeka podle výšky ≤ 0 m (data obsahují batymetrii) a ploch `natural=water`.
- **Stromy** z OSM (`natural=tree`) a v parcích.
- **Popisky**: ke každému vzoru jména nejlepší shoda v OSM (s wikidata, plocha před bodem). Zobrazí se skutečné jméno bez nadmořské výšky a štítek sedí na střeše budovy. Nenalezené vzory nástroj vypíše.

Ruční dostavba stavby, kterou OSM popisuje jen kvádry (Transamerica Pyramid):

```js
solids: [{ name: 'Transamerica Pyramid', lat: 37.79519, lon: -122.40279, base: 53, top: 14, roof: 212, spire: 48 }],
```

Je to komolý jehlan (šířka u země a u střechy v metrech, výška střechy) se špičkou (`spire`). Budovy z OSM v jeho půdorysu se vynechají.

Výkon: Lisabon má přes 3 000 budov (~440 kB dat, po kompresi na serveru zhruba čtvrtina). Při otáčení se kreslí zjednodušeně (bez tuše na budovách, stromů a vrstevnic, poloviční rozlišení) a plná kresba se doplní 0,2 s po zastavení.

## Texty

- Text tlačítka, nadpis a úvod modalu: `src/content/pages/home.yaml` → `map.model` (upravitelné i v CMS: Stránky → Úvodní stránka → Mapa projektů → 3D modely míst).
- Popisky ovládání, legendy a zdrojů: `src/i18n/ui.ts` (klíče `model.*`).

## Úprava vzhledu

- Barvy povrchu: `PALETTE` v `src/scripts/model-viewer.ts` (světlá a stinná barva, mezi nimi `TONES` plochých tónů). Legenda v modalu bere barvy odsud.
- Stěny bloku, střechy, stromy, cesty: konstanty `WALL`, `ROOF`, `HOUSE`, `TREE`, `SCRUB`, `ROAD`, `STREAM` tamtéž.
- Velikost mřížky (detail vs. velikost dat a rychlost): `CELLS` v `tools/terrain/models.mjs` (144 buněk ≈ 100 kB a ~20 ms na snímek).

## Licence a zdroje

Výšky: Terrain Tiles (Mapzen, AWS Open Data). Data OSM jsou pod licencí ODbL, kredit „© přispěvatelé OpenStreetMap“ musí zůstat v modalu (`model.credits`). Kód modelu je vlastní, z projektu Pocket City (April Zhu, MIT) je převzatý jen výtvarný styl. Zmínka ve zdrojích je zdvořilost, ne povinnost.
