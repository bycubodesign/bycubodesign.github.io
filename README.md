# Cubo Design – web

Osobní web a portfolio značky Cubo Design (@bycubodesign): mapy, GIS a design. Statický web v [Astro](https://astro.build), dvojjazyčný (CS/EN), se světlým a tmavým režimem. Hostuje se zdarma na GitHub Pages.

## Spuštění

Je potřeba Node.js 22 nebo novější.

```bash
npm install        # jednou
npm run dev        # vývojový server → http://localhost:4321
npm run build      # kontrola typů + produkční build do dist/
npm run preview    # náhled produkčního buildu
npm run terrain    # předpočet mapových dat: hero, výškové profily, mapka Olomouce (OSM)
npm run terrain -- profiles   # jen profily (také: hero, city, strips, models)
node tools/brand/icons.mjs     # favicon (SVG, ICO) a ikona pro iPhone z loga
node tools/brand/cursors.mjs   # kurzory webu (src/styles/cursors.css)
```

## Struktura

```
.github/workflows/deploy.yml   build a nasazení na GitHub Pages při pushi do main
public/                        soubory kopírované beze změny (favicon, robots.txt)
  terrain/                     reliéf a vrstevnice hero (generuje npm run terrain)
  maps/                        mapka města z OpenStreetMap (generuje npm run terrain -- city)
  models/                      3D modely míst plakátů: výšky + povrch z OSM (generuje npm run terrain -- models)
src/
  assets/projects/<slug>/      obrázky projektů (optimalizují se při buildu)
  assets/about/                portrét
  components/
    layout/                    hlavička, patička, přepínač jazyka a motivu
    about/                     sekce O mně, odkazy na sítě
    map/                       hero s vrstevnicemi, mapa projektů
    project/                   karta a mřížka projektů
  content/                     upravitelný obsah: settings/, pages/, projects/<cs|en>/ (viz níže)
  lib/                         načítání obsahu a profilů při buildu
  data/                        předpočítané profily a údaje o mapce města (generuje npm run terrain)
  content.config.ts            schéma obsahu (povinná pole, typy)
  i18n/                        jazyky, adresy stránek, texty rozhraní
  layouts/                     základní HTML kostra stránky
  pages/                       routy: jen předají jazyk do view
  scripts/                     logika v prohlížeči: app.ts (vstup), vrstevnice, mapa, profily, motiv, jazyk
  styles/                      design tokeny a globální styly
  views/                       obsah stránek společný pro oba jazyky
tools/terrain/                 předpočet terénu: config.mjs (místa, řezy, modely), lib.mjs, hero/profiles/city/models/city-models.mjs
DESIGN.md                      design systém: barvy, písmo, mřížka, komponenty
docs/3d-modely.md              jak přidat a nasadit 3D model místa plakátu
```

## Upravitelný obsah

Všechny texty, odkazy a obrázky, které se mění, jsou v `src/content/`. V kódu zůstávají jen popisky rozhraní (navigace, tlačítka) v `src/i18n/ui.ts`. Struktura je připravená pro CMS (Sveltia), které se zapojí po založení repozitáře na GitHubu.

| Soubor | Co obsahuje |
|---|---|
| `src/content/settings/site.yaml` | název značky, popis webu (CS/EN), odkaz na obchod, odkazy na sítě (`icon`: gumroad, instagram, x, github, behance, dribbble, pinterest, youtube, threads, facebook, linkedin, email) |
| `src/content/pages/home.yaml` | úvod, sekce Produkty (nadpisy skupin), mapa – blok `cs:` a `en:` |
| `src/content/pages/about.yaml` | O mně: prohlášení, texty, fotka, fakta, nástroje, Odkud jsem – blok `cs:` a `en:` |
| `src/content/projects/<cs\|en>/<slug>.md` | projekty (produkty z Gumroadu) |

Build obsah kontroluje: když pole chybí nebo je prázdné, `npm run build` přesně řekne, ve kterém souboru a jazyce.

## Jak přidat projekt

1. Obrázky dej do `src/assets/projects/<slug>/`.
2. Vytvoř `src/content/projects/cs/<slug>.md` a `src/content/projects/en/<slug>.md` se stejným názvem souboru. Povinná pole hlídá `src/content.config.ts`, build při chybě řekne, co chybí.
3. Pokud má projekt polohu (`location`), objeví se i na mapě.
4. `npm run dev`, zkontroluj, pak commit a push. Web se nasadí sám.

## Administrace (Sveltia CMS)

Web má administraci na **https://bycubodesign.github.io/admin/**. Uložená změna se zapíše do repozitáře a GitHub web za 1–2 minuty znovu sestaví.

**Přihlášení tokenem (jednorázově):**

1. GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → Generate new token.
2. Resource owner: `bycubodesign`, Repository access: **Only select repositories** → `bycubodesign.github.io`.
3. Permissions → Repository permissions → **Contents: Read and write**. Platnost podle sebe (např. 1 rok).
4. Na `/admin/` zvol **Sign In with Token** a token vlož. Prohlížeč si ho pamatuje.

Formuláře: **Projekty** (CS/EN vedle sebe, obrázky, poloha na mapě), **Stránky** (úvod, O mně), **Nastavení** (značka, odkazy). Nastavení administrace: `public/admin/config.yml`. Při uložení CMS soubor znovu naformátuje (zmizí komentáře v YAML), obsah zůstane.

## Nasazení na GitHub Pages

Repozitář: `bycubodesign/bycubodesign.github.io` (organizace, adresa webu **https://bycubodesign.github.io**). Pages běží přes GitHub Actions: každý push do `main` (i uložení v administraci) web sestaví a zveřejní, adresu doplní workflow sám.

Autor commitů je v tomto repozitáři nastavený na `cubodesign` (lokální git config), aby v historii nebylo osobní jméno.

Vlastní doména později: Settings → Pages → Custom domain a u registrátora záznam DNS. Kód se měnit nemusí.
