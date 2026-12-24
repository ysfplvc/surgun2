import type { AnimalId } from '../data/livestock';
import type { MaterialId, ResourceId } from '../data/resources';

/** Yalnızca kamera, hız ve kapatma gibi minimal kontrol glifleri için SVG. */
const SVGS = {
  hammerMark: '<svg viewBox="0 0 32 32"><path fill="currentColor" stroke="none" d="m5 8 6-5 5 1 10 9 2-1 2 2-6 7-2-2 .6-2-5-4L6 28q-2 2-4-1L14 11l-3-3z"/><path d="m12 4 11 10M5 27l9-11"/></svg>',
  wheatMark: '<svg viewBox="0 0 32 32"><path d="M16 29V10M12 29 6 13M20 29l6-16M16 11Q11 7 16 2q5 5 0 9Zm0 5Q10 14 10 8q5 2 6 8Zm0 0q6-2 6-8-5 2-6 8Zm0 7q-6-2-6-7 5 1 6 7Zm0 0q6-2 6-7-5 1-6 7ZM8 19Q2 17 2 11q5 1 6 8Zm16 0q6-2 6-8-5 1-6 8Z"/></svg>',
  houseMark: '<svg viewBox="0 0 32 32"><path d="m2 16 14-12 14 12-4-1v12H6V15Zm4-1 10-8 10 8M6 19h20M16 9v10m-7-5 7 5 7-5M13 27v-5h6v5M22 9V5h3v7M4 28h24"/></svg>',
  scaleMark: '<svg viewBox="0 0 32 32"><path d="M16 4v22m-5 2h10M8 30h16M4 9l12-2 12 2M7 9 2 20h10L7 9Zm18 0-5 11h10L25 9Z"/><path fill="currentColor" d="M2 20q5 8 10 0Zm18 0q5 8 10 0Z"/><circle cx="16" cy="6" r="2"/></svg>',
  crownMark: '<svg viewBox="0 0 32 32"><path fill="currentColor" stroke="none" d="m3 9 8 6 5-10 5 10 8-6-3 13H6Z"/><path d="M7 25h18M8 28h16"/><g fill="currentColor"><circle cx="3" cy="8" r="1.5"/><circle cx="16" cy="5" r="1.5"/><circle cx="29" cy="8" r="1.5"/></g></svg>',
  cogMark: '<svg viewBox="0 0 32 32"><path d="m13 3 6 0 1 4 2 1 4-2 3 5-3 3v4l3 3-3 5-4-2-2 1-1 4h-6l-1-4-2-1-4 2-3-5 3-3v-4l-3-3 3-5 4 2 2-1Z"/><circle cx="16" cy="16" r="5"/></svg>',
  bellMark: '<svg viewBox="0 0 32 32"><path d="M14 6V4a2 2 0 0 1 4 0v2M5 23c7-6 0-17 11-17s4 11 11 17ZM13 26q3 6 6 0"/></svg>',
  folderMark: '<svg viewBox="0 0 32 32"><path d="M3 26V6h10l4 4h10v5M3 26l5-11h22l-5 11Z"/></svg>',
  saveMark: '<svg viewBox="0 0 32 32"><path d="M4 27V5h19l5 5v17ZM10 5v8h11V5M9 27V17h14v10M17 8v2"/></svg>',
  pause: `<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>`,
  play: `<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7V5z" fill="currentColor" stroke="none"/></svg>`,
  fast: `<svg viewBox="0 0 24 24"><path d="M5 6l7 6-7 6V6zm8 0l7 6-7 6V6z" fill="currentColor" stroke="none"/></svg>`,
  rotL: `<svg viewBox="0 0 24 24"><path d="M9 5L5 9l4 4"/><path d="M5 9h8a6 6 0 1 1-4.2 10.2"/></svg>`,
  rotR: `<svg viewBox="0 0 24 24"><path d="M15 5l4 4-4 4"/><path d="M19 9h-8a6 6 0 1 0 4.2 10.2"/></svg>`,
  plus: `<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>`,
  minus: `<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>`,
  check: `<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
  close: `<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>`,
  trash: `<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>`,
  pin: `<svg viewBox="0 0 24 24"><path d="M14 4l6 6-4 2-2 4-4-4-6 6M10 10l4 4"/></svg>`,
  user: `<svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M5 20c0-3.8 3.1-6.5 7-6.5s7 2.7 7 6.5"/></svg>`,
  ban: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>`,
  star: `<svg viewBox="0 0 24 24"><path d="M12 2.8l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.6l-5.8 3.1 1.1-6.5-4.7-4.6 6.5-.9z" fill="#f5c542" stroke="#5c380c" stroke-width="1.2"/></svg>`,
  trophy: `<svg viewBox="0 0 24 24"><path d="M7 4h10v5a5 5 0 0 1-10 0V4z" fill="#f2bf3c" stroke="#52320c" stroke-width="1.3"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3" fill="none" stroke="#c98e20" stroke-width="1.8"/><path d="M12 14v5M8 20h8" stroke="#c98e20" stroke-width="2"/></svg>`,
  snowflake: `<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4" stroke="#5da8d9" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" fill="#d9f1ff" stroke="#4287b5" stroke-width="1.2"/></svg>`,
  bag: `<svg viewBox="0 0 24 24"><path d="M8 8V6a4 4 0 0 1 8 0v2" fill="none" stroke="#784b26" stroke-width="1.8"/><path d="M4.5 8.5h15l-1.3 11.5H5.8z" fill="#b8763e" stroke="#4a2b12" stroke-width="1.3"/></svg>`,
} as const;

/** public/icons/game/*.webp içinde bulunan el boyaması oyun ikonları. */
const IMG_ICONS = {
  // Malzemeler & Eşyalar
  logs: 'logs',
  firewood: 'firewood',
  fire: 'firewood',
  stone: 'stone',
  iron_ore: 'iron_ore',
  coal: 'coal',
  iron: 'iron',
  clay: 'clay',
  bricks: 'bricks',
  lumber: 'lumber',
  hide: 'hide',
  leather: 'leather',
  wool: 'wool',
  cloth: 'cloth',
  tools: 'tools',
  clothes: 'clothes',
  silver: 'silver',
  // Gıdalar & Kilit
  wheat: 'wheat',
  barley: 'barley',
  flour: 'flour',
  bread: 'bread',
  vegetable: 'vegetable',
  fruit: 'fruit',
  meat: 'meat',
  smoked: 'smoked',
  fish: 'fish',
  milk: 'milk',
  eggs: 'eggs',
  cheese: 'cheese',
  beer: 'beer',
  herbs: 'herbs',
  food: 'food',
  lock: 'lock',
  // Hayvanlar & HUD rozetleri
  sheep: 'sheep',
  cow: 'cow',
  chicken: 'chicken',
  pig: 'pig',
  pop: 'pop',
  trade: 'trade',
  scroll: 'scroll',
  crown: 'crown',
  castle: 'crown',
  progress: 'crown',
  // Ana ekran butonları, sekmeler, sağlık ve 3 mutluluk yüzü
  build: 'build',
  jobs: 'jobs',
  village: 'village',
  home: 'home',
  economy: 'economy',
  alerts: 'alerts',
  menu: 'menu',
  book: 'book',
  health: 'health',
  mood: 'mood_happy',
  mood_sad: 'mood_sad',
  mood_neutral: 'mood_neutral',
  mood_happy: 'mood_happy',
  axe: 'axe',
  crafts: 'crafts',
  storage: 'storage',
  service: 'service',
  road: 'road',
  // Yollar, emirler ve durumlar
  road_tile: 'road_tile',
  road_remove: 'road_remove',
  order_gather: 'order_gather',
  order_clear: 'order_clear',
  order_remove: 'order_remove',
  broom: 'order_clear',
  tree: 'tree',
  arrowUp: 'arrowUp',
  warn: 'warn',
  danger: 'danger',
} as const;

export type UiIconId = keyof typeof SVGS | keyof typeof IMG_ICONS;

/** Mutluluk yüzdesine göre mutsuz (<40), normal (40-70) veya mutlu (>70) yüz ikonu döner. */
export function moodIconId(mood: number): UiIconId {
  if (mood < 40) return 'mood_sad';
  if (mood <= 70) return 'mood_neutral';
  return 'mood_happy';
}

export function svgIcon(id: UiIconId, className = 'ui-svg'): HTMLElement {
  const span = document.createElement('span');
  span.className = className;
  span.setAttribute('aria-hidden', 'true');
  if (id in IMG_ICONS) {
    const img = document.createElement('img');
    img.className = 'ui-img';
    img.src = `./icons/game/${IMG_ICONS[id as keyof typeof IMG_ICONS]}.webp`;
    img.alt = '';
    img.draggable = false;
    span.append(img);
  } else {
    span.innerHTML = SVGS[id as keyof typeof SVGS];
  }
  return span;
}

export function resourceSvg(res: ResourceId, className = 'ui-svg res-svg'): HTMLElement {
  return svgIcon(res, className);
}

export function animalSvg(kind: AnimalId, className = 'ui-svg res-svg'): HTMLElement {
  return svgIcon(kind, className);
}

/** Malzeme maliyetini boyalı oyun ikonu + sayı listesi olarak kurar. */
export function materialsEl(cost: Partial<Record<MaterialId, number>>): HTMLElement {
  const wrap = document.createElement('span');
  wrap.className = 'cost-list';
  const keys = Object.keys(cost) as MaterialId[];
  if (keys.length === 0) {
    wrap.textContent = '—';
    return wrap;
  }
  for (const k of keys) {
    const item = document.createElement('span');
    item.className = 'cost-item';
    item.append(resourceSvg(k, 'ui-svg cost-svg'), document.createTextNode(String(cost[k] ?? 0)));
    wrap.append(item);
  }
  return wrap;
}
