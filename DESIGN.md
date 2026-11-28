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
- Kurzory: systémové, vlastní se nepoužívají (nad mapou v hero `crosshair`).
- Karty projektů: malé, obrázek 4 : 3, 4 sloupce na desktopu, 3 na menším desktopu, 2 na tabletu a mobilu.
- Navigační mapa: MapLibre GL, styl OpenFreeMap Positron / Dark (bez API klíče) a nad ním stínovaný reliéf z Terrain Tiles. Body v akcentu se štítkem, propojené se seznamem.
- Ikony: žádná sada, jen pár vlastních SVG s tahem 1,5 px. Žádné emoji.

## Doplňky (28. 11. 2026)

- **Logo**: plná silueta dvou vrcholů s červeným bodem. Hover: bod zapadne za vrchol a vyjde, hora se lehce nadechne. Úvodní animace logo oddálí z celé obrazovky.
- **Hlavička**: nahoře průhledná, mapa se pod ní jen jemně rozpouští do papíru; po odscrollování plná výplň a linka. Bez rozostření pozadí (výkon).
- **Ikony**: vlastní čárová sada (tah 1,6, zaoblené konce) – navigace (plakát, mapa, osoba), fakta v O mně (špendlík, kompas, pero, nástroj, v akcentu). Šipky odkazů jako SVG.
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
