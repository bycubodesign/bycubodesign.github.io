# DESIGN.md – Cubo Design web

Směr: **švýcarská mřížka + mapa jako navigace**. Čistá typografická mřížka, hodně bílé plochy a jeden červený akcent. Bílá místa místo prázdných ploch nese stínovaný reliéf (bílé hory). Vrstevnice jen střídmě: živé v hero sekci, jinde nanejvýš jako jemná linka.

Světlý režim = denní mapa (papír, tuš). Tmavý režim = noční mapa (reliéf invertovaný a ztlumený).

Hodnoty jsou v `src/styles/tokens.css`. Stránky používají jen názvy tokenů, nikdy přímé hodnoty.

Směr nevychází z porovnání s reálnými weby přes UXKIN (není připojený). Vychází z rešerše portfolií kartografů, z vizuálu Cubo Relief a z principů švýcarského stylu.

## Barvy

| Token | Světlý | Tmavý | Role |
|---|---|---|---|
| `--color-bg` | `#f6f6f3` | `#0f1113` | pozadí stránky (papír / noc) |
| `--color-surface` | `#ffffff` | `#171a1d` | plochy map a karet |
| `--color-text` | `#141414` | `#ecebe6` | text, nadpisy, silné linky |
| `--color-text-muted` | `#5c5c58` | `#9ea29f` | popisky, metadata, perexy karet |
| `--color-border` | `#dadad4` | `#2a2e32` | tenké dělicí linky |
| `--color-border-strong` | `#141414` | `#ecebe6` | silné linky mřížky (2 px) |
| `--color-accent` | `#d52b1e` | `#ff5b4a` | jediný akcent: hover odkazů, aktivní bod mapy, hlavní vrstevnice |
| `--color-focus` | `#1a5fd0` | `#7fb0ff` | obrys fokusu při ovládání klávesnicí |
| `--color-contour` | text 14 % | text 12 % | běžné vrstevnice |
| `--color-contour-index` | akcent 55 % | akcent 60 % | zesílené (každá 5.) vrstevnice |

Kontrast: text i tlumený text splňují 4,5 : 1 na pozadí v obou režimech. Akcent se nepoužívá na delší text, jen na hover a krátké prvky.

Žádné přechody, glassmorphism ani barevné stíny. Barvu do webu přinášejí obrázky projektů.

## Typografie

Jedna rodina: **Schibsted Grotesk** (variabilní, self-hosted přes Fontsource, česká diakritika). Grotesk s charakterem, ne výchozí Inter. Souřadnice a čísla mají tabulkové číslice (`.coords`), ne monospace.

| Token | Velikost | Použití |
|---|---|---|
| `--text-display` | 48–120 px | nadpis v hero |
| `--text-2xl` | 36–64 px | nadpis stránky |
| `--text-xl` | 26–36 px | nadpis sekce |
| `--text-lg` | 22 px | perex, název projektu na kartě |
| `--text-base` | 17 px | běžný text |
| `--text-sm` | 15 px | navigace |
| `--text-xs` | 13 px | štítky (`.label`, verzálky, prostrkané), atribuce |

Řezy 400 / 500 / 700. Velké nadpisy mají řádkování 1,02 a stažené prostrkání −0,035 em. Text je široký nejvýš `--measure` (asi 65 znaků).

## Mřížka a rozměry

- 12 sloupců, mezera 24 px (na mobilu 16 px), okraj stránky 16–48 px, max. šířka 1440 px.
- Škála mezer po 4 px: 4, 8, 12, 16, 24, 32, 48, 64, 96, 128.
- Sekce odděluje silná 2px linka a svislý rytmus `--section-gap` (64–128 px).
- Asymetrie: nadpis sekce vlevo (3 sloupce), obsah vpravo (9 sloupců). Nic není centrované jen ze zvyku.

## Tvar a hloubka

Jemné zaoblení: 4 px (štítky), 8 px (tlačítka, čipy), 12 px (karty, mapky, ikony), 18 px (fotka, velká mapa). Stíny jen jako červené podsvícení (--shadow-glow) při najetí a u fotky.

## Komponenty

- **Hlavička**: lepivá, poloprůhledné pozadí, značka vlevo, navigace vpravo, přepínač jazyka (CS/EN) a motivu.
- **Karta projektu**: obrázek 16 : 10 s tenkým rámem, pod ním silná linka, pořadové číslo, název, rok. Hover: název do akcentu.
- **Odkaz**: podtržený 1 px, hover do akcentu.
- **Fokus**: modrý obrys 2 px s odsazením 3 px na všem, co jde ovládat.
- **Mapa projektů**: mapa (8 sloupců) a seznam projektů se souřadnicemi (4 sloupce). Seznam funguje i bez JavaScriptu a pro čtečky obrazovky.
- **Patička**: silná linka, copyright a atribuce výškových dat.

## Interakce

- Odkazy v textu (`.link`, `.prose a`): tenké podtržení, při najetí se zleva přebarví do akcentu.
- Odkazy ven mají šipku `↗` (`.arrow`), která při najetí poodletí.
- Řádkové odkazy (sítě, seznam míst u mapy, `.row-link`): řádek se zleva zaplní tuší a text se obrátí.
- Navigace: nad odkazem vyroste červený trojúhelník vrcholu a podtržení.
- Karty: ořezové značky v rozích jako na tiskovém archu, linka se přebarví do akcentu, mírný zoom obrázku.
- Tlačítka: akcent se nalije zleva.
- Vše respektuje `prefers-reduced-motion`.

## Obrázky a mapy

- Mockupy a plakáty z Cubo Relief, převáděné při buildu do WebP v několika šířkách.
- Hero: reliéf Moravskoslezských Beskyd (Lysá hora) z reálných dat přes celou výšku úvodu, dole se rozpouští do papíru. Nadpis „cubodesign“ leží přímo v mapě. Vrstevnice po 100 m (každá 500 m v akcentu) se pomalu prolínají. Pevné tlumené popisy vrcholů bez hala. Hover: zaměřovač a jen souřadnice.
- Přechody mezi sekcemi: výškové profily z míst, kde jsem byl (Malá Fatra, Tatry; v detailu projektu Moherové útesy). Popisky leží v pásu nad hřebenem a k bodu vede vodicí čára, výplň i okraje se pozvolna rozpouštějí do pozadí. Kreslení svázané se scrollem oběma směry. Mezi plakáty a komponenty předěl není – jsou to jedna sekce Produkty.
- Patička: statická silueta hřebene Olomouc–Praděd vyplněná tuší (`--color-footer-bg`), velký nápis cubodesign a odkazy přímo v hoře.
- Texty v pozadí (popisy vrcholů v hero, popisky profilů) jsou tlumené, aby nerušily.
- O mně: velké prohlášení, portrét s ořezovými značkami, fakta, malá mapka centra Olomouce (OSM, figure-ground: zástavba plochami, hlavní ulice tuší, Morava modře, pulzující bod na Horním náměstí, měřítko 500 m) a sítě jako ikony.
- Mapa projektů: jen projekty (červené body se štítkem), popisky podkladu ztlumené.
- Kurzory (jen myš, `pointer: fine`): jedna sada odvozená z plného hrotu se zaoblenými rohy a lemem (světlý režim tuš s bílým lemem, tmavý papír s tmavým lemem). Výchozí hrot tuší; odkazy a tlačítka hrot v akcentu; text svislá čára s patkami; hero mapa zaměřovač (kruh, rysky, červený střed); 3D model a mapa projektů posun (čtyři hroty, při tažení přitažené s červeným středem); načítání hrot s obloukem; nedostupné hrot s přeškrtnutým kroužkem. Plátno 24 px, zaměřovač a posun 32 px, kresba o 5 % menší. Zdroj `tools/brand/cursors.mjs`, v komponentách jen `var(--cursor-*)`.
- Karty projektů: malé, obrázek 4 : 3, 4 sloupce na desktopu, 3 na menším desktopu, 2 na tabletu a mobilu.
- Navigační mapa: MapLibre GL, styl OpenFreeMap Positron / Dark (bez API klíče) a nad ním stínovaný reliéf z Terrain Tiles. Body v akcentu se štítkem, propojené se seznamem.
- Ikony: žádná sada, jen pár vlastních SVG s tahem 1,5 px. Žádné emoji.

## Doplňky (28. 11. 2026)

- **Logo**: plná silueta dvou vrcholů s červeným bodem. Hover: bod zapadne za vrchol a vyjde, hora se lehce nadechne. Úvodní animace logo oddálí z celé obrazovky.
- **Hlavička**: nahoře průhledná, mapa se pod ní jen jemně rozpouští do papíru; po odscrollování plná výplň a linka. Bez rozostření pozadí (výkon).
- **Ikony**: vlastní čárová sada (tah 1,6, zaoblené konce) – navigace (plakát, mapa, osoba), fakta v O mně (špendlík, kompas, pero, nástroj, v akcentu). Šipky odkazů jako SVG.
- **Předěly – hloubka**: za hřebenem tři skutečné obzory terénu (čím dál, tím světlejší výplň a tenčí čára: tuš 10 / 6,5 / 4 % v papíru), úpatí halí mlha v barvě pozadí, pod hranicí lesa řídké smrky (tuš 32 %, vzadu 16 %) s pasekami. Hřebeny nad hranicí lesa holé, u moře bez stromů. Statické SVG bez filtrů, stromy v px (nedeformují se). Patička a městské pásy bez hloubky.
- **Předěly – hover na vrcholu**: bod se zvětší s prstencem, název do akcentu a od okraje k vrcholu se natáhne čárkovaná výšková hladina s hodnotou.
- **Červené světlo**: z portrétu se do stránky jemně rozlévá červený odlesk (ve tmavém režimu výraznější), odkaz na podsvícení fotky.
- **Šipka nahoru**: čtverec s linkou, objeví se po odscrollování o výšku okna, výplň v akcentu stoupá zdola.

## Doplňky (28. 11. 2026, odpoledne)

- **Hover**: světlo pod kurzorem – v prvku se rozsvítí měkká červená skvrna, která sleduje kurzor, a prvek dostane jemnou červenou záři a zvedne se o 1–2 px. Platí pro tlačítka, ikony sítí, šipku nahoru a řádky u mapy. Karty: zvednutí a červené podsvícení obrázku.
- **Červené světlo** jako podpis značky: nad Lysou horou v úvodu (pomalu dýchá), za Pradědem v patičce (slunce zapadající za hřeben), u fotky, u bodu v městském pásu.
- **Městské pásy**: výřez centra města z OSM (úvodní stránka Olomouc, v detailech Vídeň a Lucern) ve figure-ground stylu v paletě webu – zástavba šedá na papíře, voda a zeleň jen tónovaný papír, historické jádro kolem hlavního místa s jemným červeným nádechem, okraje rozpuštěné do pozadí, při scrollu pomalu ujíždí do strany, červený bod se září u dominanty.
- Ikona Nástroje: `</>`.

## Úprava 28. 11. 2026 (večer)

- Hover bez vyjíždějících linek: navigace se rozsvítí měkkou červenou září, textové odkazy mají stálé tenké podtržení a při najetí zčervenají se září, vrchol v předělu se rozzáří (bez výškové hladiny), karty bez linky nad popisem.
- Červené světlo: z patičky odstraněno, nově podsvícení pod mapou projektů.

## 3D modely míst (29. 11. 2026)

- **Tlačítko „Místa ve 3D“** u mapy projektů (tiché tlačítko: rámeček tuší, světlo pod kurzorem) otevře modal. V něm nejdřív mapa s body plakátů, po kliknutí na bod (nebo výběru v seznamu) model místa. „Zpět na mapu“ vrací výběr.
- **Modal**: papír s jemnou tečkovou mřížkou, vlevo karta (místa, souřadnice, výřez, odkaz na plakát, legenda, zdroje), vpravo model. Na mobilu přes celou obrazovku, model nahoře, karta pod ním.
- **Model jako diorama** (vzhled podle ilustrací Pocket City): čtvercový blok terénu s bočními stěnami (řez horninou s vrstvami po 200 m a tenkým pásem půdy), měkký stín pod blokem. Povrch v plochých tónech (5 stupňů světla zleva shora), žádné přechody ani záře. Tenká tuš: obrys bloku, vrstevnice po 100 m (po 500 m silnější, lze vypnout), chaty.
- **Paleta povrchu** (stejná ve světlém i tmavém režimu – model je „předmět na stole“): ledovec bílá s modrošedým stínem, skála teplá šedá, suť světlý písek, louky žlutozelená, kosodřevina a les tmavší zelená, voda tyrkysová. Turistické stezky čárkovaně v rezavé, cesty světlým pásem s tuší, potoky modře. Chaty: světlé stěny, červená střecha.
- **Stromy** jako jednoduché jehličnany ze dvou polovin (světlá a stinná) s obrysem, kosodřevina jako nízké keře; kreslí se zvětšené, jinak by v měřítku zmizely (uvedeno ve zdrojích).
- **Popisky vrcholů**: štítek nad vodicí čarou (jako u profilů). Hlavní vrchol v akcentu s oficiální výškou, ostatní tlumeně, nepřekrývají se.
- **Ovládání**: tažení otáčí a naklání, kolečko nebo dva prsty přibližují, pravé tlačítko nebo Shift posouvá, dvojklik vrátí výchozí pohled. Klávesnice: šipky, + / −, 0. Kompas se otáčí s modelem, měřítko se mění se zoomem. Nic se samo nehýbe.
- **Tlačítka v modalu** používají vzory webu: ikonová tlačítka jako šipka nahoru (rámeček tuší, zaoblení 12 px, při najetí akcent a zvednutí), zapnutý přepínač (vrstevnice) vyplněný tuší jako hlavní tlačítko. **Výběr místa** je stejný řádek jako seznam u mapy projektů (`.row-link`): vybrané místo trvale svítí (červené světlo + záře, název v akcentu). Žádné boční proužky ani šedé podbarvení.
- **Ručně dostavěné útvary** (Tre Cime di Lavaredo): štíhlé věže, které výšková data nezachytí, se kreslí jako tělesa jako landmarky v Pocket City. Mají kolmé stěny z ustupujících stupňů (římsy a klenutý vrchol), hranatý nepravidelný obrys, ploché tóny skály podle světla, svislé spáry a obrys tuší. Sedí na soklu se sedly mezi věžemi. Výchozí pohled je přiblížený na věže od chaty Locatelli (Piccola – Grande – Ovest zleva doprava).
- **Městské modely** (Lisabon, Innsbruck, San Francisco): centrum města 1,4 km jako diorama v duchu Pocket City. Budovy jsou tělesa s fasádami v pastelových barvách města, které svítí zepředu zleva, a se šikmými terakotovými, šedými nebo plochými střechami. Ulice jsou světlé pásy ve skutečné šířce, parky zelené s listnatými stromy (kmen a koruna ze dvou tónů), voda tyrkysová, podstavec tenký. Popisky známých míst jsou bez výšky a sedí na střeše. Transamerica Pyramid je dostavěná ručně jako jehlan. Výchozí pohled je odtud, odkud lidé město znají: Lisabon od Teja, Innsbruck od jihu, San Francisco ze zálivu. Legenda se přepíná podle druhu modelu.
