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
npm run terrain -- profiles   # jen profily (také: hero, city)
```

## Struktura

```
.github/workflows/deploy.yml   build a nasazení na GitHub Pages při pushi do main
public/                        soubory kopírované beze změny (favicon, robots.txt)
  terrain/                     reliéf a vrstevnice hero (generuje npm run terrain)
  maps/                        mapka města z OpenStreetMap (generuje npm run terrain -- city)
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
tools/terrain/                 předpočet terénu: config.mjs (místa a řezy), lib.mjs, hero/profiles/city.mjs
DESIGN.md                      design systém: barvy, písmo, mřížka, komponenty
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

## Nasazení na GitHub Pages

1. Vytvoř na GitHubu repozitář a nahraj do něj projekt (větev `main`).
2. V repozitáři: **Settings → Pages → Source: GitHub Actions**.
3. Každý push do `main` web sestaví a zveřejní. Adresu a cestu doplní workflow sám.

Vlastní doména později: Settings → Pages → Custom domain a u registrátora záznam DNS. Kód se měnit nemusí.
