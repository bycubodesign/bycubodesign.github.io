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

   Přegenerují se všechny modely (trvá to 1–10 minut, podle vytížení Overpass). Výpis ukáže velikost, rozsah výšek, počet ploch z OSM a rozdělení povrchu. Když Overpass neodpoví (`502`, `504`, `TimeoutError`), nástroj zkusí další server. Když selžou všechny, spusť příkaz znovu za pár minut.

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

## Texty

- Text tlačítka, nadpis a úvod modalu: `src/content/pages/home.yaml` → `map.model` (upravitelné i v CMS: Stránky → Úvodní stránka → Mapa projektů → 3D modely míst).
- Popisky ovládání, legendy a zdrojů: `src/i18n/ui.ts` (klíče `model.*`).

## Úprava vzhledu

- Barvy povrchu: `PALETTE` v `src/scripts/model-viewer.ts` (světlá a stinná barva, mezi nimi `TONES` plochých tónů). Legenda v modalu bere barvy odsud.
- Stěny bloku, střechy, stromy, cesty: konstanty `WALL`, `ROOF`, `HOUSE`, `TREE`, `SCRUB`, `ROAD`, `STREAM` tamtéž.
- Velikost mřížky (detail vs. velikost dat a rychlost): `CELLS` v `tools/terrain/models.mjs` (144 buněk ≈ 100 kB a ~20 ms na snímek).

## Licence a zdroje

Výšky: Terrain Tiles (Mapzen, AWS Open Data). Data OSM jsou pod licencí ODbL, kredit „© přispěvatelé OpenStreetMap“ musí zůstat v modalu (`model.credits`). Kód modelu je vlastní, z projektu Pocket City (April Zhu, MIT) je převzatý jen výtvarný styl. Zmínka ve zdrojích je zdvořilost, ne povinnost.
