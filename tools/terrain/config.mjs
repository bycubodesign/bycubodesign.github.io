/**
 * Co se předpočítává z výškových dat. Výšky míst jsou oficiální hodnoty (m n. m.),
 * poloha vrcholů se přichytí k nejvyššímu bodu dat v okolí.
 */

/**
 * Výšky míst jsou oficiální hodnoty (m n. m.), polohy ověřené v OpenStreetMap (Nominatim).
 * Poloha vrcholů se navíc přichytí k nejvyššímu bodu dat v okolí.
 */

/** Hero: Moravskoslezské Beskydy – reliéf, vrstevnice a popisy vrcholů. */
export const HERO = {
  name: 'hero',
  label: 'Lysá hora',
  peak: { lat: 49.5460, lon: 18.4473 },
  anchor: { x: 0.7, y: 0.36 }, // kde ve výřezu leží Lysá hora (0–1); nadpis je vlevo dole
  zoom: 12, // nejvyšší zoom s reálným rozlišením v Evropě
  width: 2048, // vyšší rozlišení = ostrý reliéf i na retina displejích
  height: 1280,
  demScale: 5, // grid pro vrstevnice = výřez / demScale
  exaggeration: 3.4, // Beskydy jsou nižší než Alpy, reliéf potřebuje víc plastičnosti
  contours: { interval: 100, indexEvery: 5, phases: 8, simplify: 0.5 },
  places: [
    { name: 'Lysá hora', elevation: 1323, lat: 49.5460, lon: 18.4473, kind: 'peak' },
    { name: 'Smrk', elevation: 1276, lat: 49.5082, lon: 18.3705, kind: 'peak' },
    { name: 'Kněhyně', elevation: 1257, lat: 49.4958, lon: 18.3126, kind: 'peak' },
    { name: 'Radhošť', elevation: 1129, lat: 49.4916, lon: 18.2231, kind: 'peak' },
    { name: 'Travný', elevation: 1203, lat: 49.5616, lon: 18.5070, kind: 'peak' },
    { name: 'Pustevny', elevation: 1020, lat: 49.4896, lon: 18.2651, kind: 'town' },
    { name: 'Ostravice', elevation: 420, lat: 49.5381, lon: 18.3932, kind: 'town' },
    { name: 'Frenštát p. R.', elevation: 405, lat: 49.5474, lon: 18.2117, kind: 'town' },
  ],
};

/**
 * Výškové profily (řezy terénem) z míst, kde jsem byl: přechody mezi sekcemi a patička.
 * Řez je zadaný buď středem, azimutem a délkou, nebo začátkem a koncem.
 * `seaLevel: true` ořízne batymetrii moře na 0 m.
 * `layers` = hloubka předělu: obzory terénu za řezem (strana s vyšším terénem, nebo `side`:
 * 'left' / 'right' vzhledem ke směru řezu) a stromy pod hranicí lesa `treeline` (null = bez stromů).
 */
export const PROFILES = [
  {
    id: 'olomouc-praded',
    name: { cs: 'Olomouc – Praděd', en: 'Olomouc – Praděd' },
    region: { cs: 'Haná a Hrubý Jeseník', en: 'Haná plain and Hrubý Jeseník' },
    from: { lat: 49.565, lon: 17.255 },
    to: { lat: 50.115, lon: 17.226 },
    zoom: 11,
    marks: [
      { name: 'Olomouc', elevation: 219, lat: 49.5938, lon: 17.2509, kind: 'town' },
      { name: 'Šternberk', elevation: 270, lat: 49.7305, lon: 17.2989, kind: 'town' },
      { name: 'Praděd', elevation: 1491, lat: 50.0832, lon: 17.2309, kind: 'peak' },
    ],
  },
  {
    id: 'mala-fatra',
    name: { cs: 'Veľký Kriváň – Veľký Rozsutec', en: 'Veľký Kriváň – Veľký Rozsutec' },
    region: { cs: 'NP Malá Fatra', en: 'Malá Fatra National Park' },
    from: { lat: 49.171, lon: 19.004 },
    to: { lat: 49.246, lon: 19.122 },
    zoom: 12,
    marks: [
      { name: 'Veľký Kriváň', elevation: 1709, lat: 49.1875, lon: 19.0309, kind: 'peak' },
      { name: 'Veľký Rozsutec', elevation: 1610, lat: 49.2315, lon: 19.0985, kind: 'peak' },
    ],
    layers: { treeline: 1350, side: 'right' }, // za hřebenem Kriváňská a Veľká Fatra; horní hranice lesa (m); nad ní kosodřevina a holé hřebeny
  },
  {
    id: 'tatry',
    name: { cs: 'Morskie Oko – Rysy', en: 'Morskie Oko – Rysy' },
    region: { cs: 'Vysoké Tatry', en: 'High Tatras' },
    from: { lat: 49.232, lon: 20.034 },
    to: { lat: 49.158, lon: 20.11 },
    zoom: 12,
    marks: [
      { name: 'Morskie Oko', elevation: 1395, lat: 49.1974, lon: 20.0707, kind: 'lake' },
      { name: 'Rysy', elevation: 2499, lat: 49.1796, lon: 20.0881, kind: 'peak' },
    ],
    layers: { treeline: 1550 },
  },
  {
    id: 'fronalpstock',
    name: { cs: 'Fronalpstock – Klingenstock', en: 'Fronalpstock – Klingenstock' },
    region: { cs: 'Stoos, Švýcarsko', en: 'Stoos, Switzerland' },
    from: { lat: 46.976, lon: 8.606 },
    to: { lat: 46.951, lon: 8.703 },
    zoom: 12,
    marks: [
      { name: 'Fronalpstock', elevation: 1921, lat: 46.9683, lon: 8.6374, kind: 'peak' },
      { name: 'Klingenstock', elevation: 1935, lat: 46.9574, lon: 8.6746, kind: 'peak' },
    ],
    layers: { treeline: 1850 },
  },
  {
    id: 'moher',
    name: { cs: 'Moherové útesy', en: 'Cliffs of Moher' },
    region: { cs: 'Clare, Irsko', en: 'County Clare, Ireland' },
    center: { lat: 52.9636, lon: -9.432 },
    bearing: 62,
    lengthKm: 5,
    zoom: 12,
    seaLevel: true,
    // výška útesů se v datech (~25 m na pixel) zahladí, proto bez čísla
    layers: { treeline: null, side: 'left' }, // za útesy moře (vnitrozemí by přerostlo hranu útesů); bez stromů
    marks: [{ name: 'Cliffs of Moher', elevation: null, lat: 52.9718, lon: -9.4263, kind: 'peak' }],
  },
];


/**
 * Mapka města do sekce O mně: centrum Olomouce z OpenStreetMap (budovy, ulice, železnice, voda, parky).
 * Střed = Horní náměstí, výřez šířka × výška v km.
 */
export const CITY = {
  name: 'olomouc',
  label: 'Olomouc',
  center: { lat: 49.5937, lon: 17.2508 },
  widthKm: 2.7,
  heightKm: 1.8,
  coreRadius: 200,
  viewBox: { width: 600, height: 400 },
};

/**
 * Městské pásy (předěly sekcí): široký výřez centra města, uprostřed výrazné místo.
 * Jen města, kde Kuba byl. Polohy dominant ověřené v OpenStreetMap.
 */
export const CITY_STRIPS = [
  {
    name: 'olomouc-strip',
    label: { cs: 'Olomouc', en: 'Olomouc' },
    landmark: { cs: 'Horní náměstí', en: 'Upper Square' },
    center: { lat: 49.5937, lon: 17.2508 },
    widthKm: 4.8,
    heightKm: 0.8,
    coreRadius: 280,
    viewBox: { width: 1800, height: 300 },
  },
  {
    name: 'viden',
    label: { cs: 'Vídeň', en: 'Vienna' },
    landmark: { cs: 'Stephansplatz', en: 'Stephansplatz' },
    center: { lat: 48.2085, lon: 16.3725 },
    widthKm: 4.8,
    heightKm: 0.8,
    coreRadius: 280,
    viewBox: { width: 1800, height: 300 },
  },
  {
    name: 'luzern',
    label: { cs: 'Lucern', en: 'Lucerne' },
    landmark: { cs: 'Kapellbrücke', en: 'Chapel Bridge' },
    center: { lat: 47.0518, lon: 8.3077 },
    widthKm: 4.8,
    heightKm: 0.8,
    coreRadius: 280,
    viewBox: { width: 1800, height: 300 },
  },
];

/**
 * 3D modely míst plakátů (modal u mapy projektů) → public/models/<slug>.json.
 * Klíč = slug projektu (název souboru v src/content/projects/<jazyk>/).
 *   center   střed čtverce, sizeKm jeho strana
 *   peak     hlavní vrchol (popisek, výška z oficiálního zdroje)
 *   azimuth  odkud se na model díváme na začátku (0 = od severu, 90 = od východu)
 *   treeline, grassline  kde končí les a alpínské louky (jen pro plochy bez značení v OSM)
 *   view     volitelný výchozí pohled: přiblížení a bod, kolem kterého se model otáčí
 *   exaggeration  převýšení (1 = skutečný poměr; mírné převýšení jako u plastických map)
 */
export const MODELS = [
  {
    slug: 'matterhorn',
    center: { lat: 45.9790, lon: 7.6650 },
    sizeKm: 4,
    zoom: 13,
    peak: { name: 'Matterhorn', elevation: 4478, lat: 45.9763, lon: 7.6586 },
    azimuth: 50,
    treeline: 2200,
    grassline: 2800,
    exaggeration: 1.15,
  },
  {
    slug: 'high-tatras',
    center: { lat: 49.1620, lon: 20.1340 },
    sizeKm: 4.5,
    zoom: 13,
    peak: { name: 'Gerlachovský štít', elevation: 2655, lat: 49.1640, lon: 20.1340 },
    azimuth: 170,
    treeline: 1550,
    grassline: 2100,
    exaggeration: 1.25,
  },
  {
    slug: 'tre-cime-di-lavaredo',
    center: { lat: 46.6225, lon: 12.3020 },
    sizeKm: 4,
    zoom: 13,
    peak: { name: 'Cima Grande', elevation: 2999, lat: 46.6194, lon: 12.3025 },
    azimuth: 5,
    view: { zoom: 2.2, lat: 46.6192, lon: 12.3020 }, // výchozí pohled přiblížený na věže
    treeline: 2000,
    grassline: 2500,
    exaggeration: 1.2,
    /**
     * Věže jsou v datech (~30 m) jen hrbol, proto se dostaví ručně (tools/terrain/models.mjs,
     * buildLandmark). Výšky oficiální, polohy z OSM, rx/ry = poloosy půdorysu v metrech
     * (přibližně podle fotografií), rot = natočení hřbetu (° od východu proti směru hodinek).
     */
    landmark: {
      plinth: { center: { lat: 46.6187, lon: 12.3020 }, rx: 600, ry: 170, rot: 12, level: 2560 },
      towers: [
        { name: 'Cima Ovest', ele: 2973, lat: 46.61877, lon: 12.29723, rx: 150, ry: 120 },
        { name: 'Cima Grande', ele: 2999, lat: 46.61944, lon: 12.30254, rx: 135, ry: 115 },
        { name: 'Cima Piccola', ele: 2857, lat: 46.61939, lon: 12.30613, rx: 70, ry: 62 },
        { name: 'Punta di Frida', ele: 2789, lat: 46.62037, lon: 12.30769, rx: 48, ry: 42 },
        { name: 'Cima Piccolissima', ele: 2699, lat: 46.62076, lon: 12.30838, rx: 42, ry: 36 },
        // jižní předvrcholy (v datech splynuly s věžemi do jednoho valu)
        { name: 'Anticima Sud', ele: 2819, lat: 46.61893, lon: 12.30681, rx: 50, ry: 40 },
        { name: 'Croda degli Alpini', ele: 2865, lat: 46.61769, lon: 12.29707, rx: 70, ry: 55 },
        { name: 'Croda Longeres', ele: 2827, lat: 46.61778, lon: 12.29546, rx: 55, ry: 45 },
        { name: 'Torre Comici', ele: 2798, lat: 46.61807, lon: 12.29536, rx: 32, ry: 28 },
      ],
    },
  },

  // --- Městské plakáty (kind: 'city', tools/terrain/city-models.mjs) ---------------------------
  // labels: vzory jmen v OSM (první = hlavní popisek), palette: barvy fasád a střech (náhodně
  // podle budovy), roofs: 'pitched' = menší domy bez značení dostanou šikmou střechu,
  // defaultLevels: počet podlaží u budov bez výšky v OSM (odhad, uvedeno v dokumentaci).
  {
    slug: 'lisbon',
    kind: 'city',
    center: { lat: 38.7110, lon: -9.1365 },
    sizeKm: 1.4,
    zoom: 14,
    azimuth: 190, // od Teja k Baixe a hradu
    peak: { name: 'Lisboa' },
    labels: [
      '^Castelo de São Jorge$', '^Praça do Comércio$', '^Arco do Triunfo da Rua Augusta$', '^Sé de Lisboa$',
      '^Elevador de Santa Justa$', '^Praça Dom Pedro IV$', '^Igreja do Convento de Santa Maria do Carmo$',
    ],
    roofs: 'pitched',
    defaultLevels: 4,
    palette: {
      walls: ['#f4e9d2', '#efd8a6', '#ecc8a9', '#f7f2e8', '#e6d3c0', '#f1dfb8'],
      roofs: ['#c3643f', '#b4553a', '#cf7a52', '#a94f36'],
    },
  },
  {
    slug: 'innsbruck',
    kind: 'city',
    center: { lat: 47.2685, lon: 11.3950 },
    sizeKm: 1.4,
    zoom: 14,
    azimuth: 185, // od jihu ke Starému Městu, Innu a Nordkette
    peak: { name: 'Innsbruck' },
    labels: [
      '^Goldenes Dachl$', '^Dom (zu )?St[.]? ?Jakob', 'Hofburg', '^Stadtturm$', '^Hofkirche$', '^Annasäule$',
    ],
    roofs: 'pitched',
    defaultLevels: 4,
    palette: {
      walls: ['#f3e6c8', '#f0d68a', '#ebc0a8', '#f7f1e4', '#dfe2c6', '#eed9b0'],
      roofs: ['#8e8984', '#a8573f', '#7b7672', '#b46a4a'],
    },
  },
  {
    slug: 'san-francisco',
    kind: 'city',
    center: { lat: 37.7935, lon: -122.3985 },
    sizeKm: 1.4,
    zoom: 14,
    azimuth: 60, // ze zálivu na mrakodrapy Financial District
    peak: { name: 'San Francisco' },
    labels: [
      '^Transamerica Pyramid$', '^Salesforce Tower$', '^San Francisco Ferry Building$', '^555 California Street$', '^Embarcadero Center 1$',
    ],
    roofs: 'flat',
    defaultLevels: 4,
    // Transamerica Pyramid je v OSM jen z kvádrů – dostavěna ručně (výšky z OSM: střecha 212 m,
    // špička do 260 m; šířka u země 53 m z půdorysu v OSM, u střechy přibližně)
    solids: [{ name: 'Transamerica Pyramid', lat: 37.79519, lon: -122.40279, base: 53, top: 14, roof: 212, spire: 48 }],
    palette: {
      walls: ['#ece8e0', '#d9d5cd', '#cfd3d4', '#f1ebdf', '#c2bdb4', '#e3dccf'],
      roofs: ['#a9a49c', '#918d87', '#b7b1a6'],
    },
  },
];
