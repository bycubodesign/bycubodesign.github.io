import type { Locale } from './config';

/**
 * Popisky rozhraní (navigace, tlačítka, přístupnost). Upravitelný obsah je v src/content/:
 * settings/site.yaml, pages/home.yaml, pages/about.yaml, projects/<jazyk>/.
 */
export const ui = {
  cs: {
    'nav.products': 'Produkty',
    'nav.map': 'Mapa',
    'nav.about': 'O mně',
    'nav.skip': 'Přeskočit na obsah',
    'nav.menu': 'Hlavní navigace',
    'nav.top': 'Zpět nahoru',
    'theme.toggle': 'Přepnout světlý a tmavý režim',
    'lang.label': 'Přepnout jazyk',
    'profile.label': 'Výškový profil',
    'project.back': 'Zpět na projekty',
    'project.buy': 'Na Gumroadu',
    'project.demo': 'Živé demo',
    'project.coordinates': 'Souřadnice',
    'footer.data': 'Reliéf: Terrain Tiles (Mapzen, AWS Open Data). Mapa: OpenFreeMap © OpenMapTiles © přispěvatelé OpenStreetMap.',
  },
  en: {
    'nav.products': 'Products',
    'nav.map': 'Map',
    'nav.about': 'About',
    'nav.skip': 'Skip to content',
    'nav.menu': 'Main navigation',
    'nav.top': 'Back to top',
    'theme.toggle': 'Toggle light and dark mode',
    'lang.label': 'Switch language',
    'profile.label': 'Elevation profile',
    'project.back': 'Back to projects',
    'project.buy': 'On Gumroad',
    'project.demo': 'Live demo',
    'project.coordinates': 'Coordinates',
    'footer.data': 'Relief: Terrain Tiles (Mapzen, AWS Open Data). Map: OpenFreeMap © OpenMapTiles © OpenStreetMap contributors.',
  },
} as const satisfies Record<Locale, Record<string, string>>;

export type UiKey = keyof (typeof ui)['cs'];
