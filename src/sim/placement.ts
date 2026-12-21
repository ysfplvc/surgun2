import { BUILDINGS, type BuildingType } from '../data/buildings';
import { BUILDING_GAP, DEPOSIT, DOCK_SHORE_WATER, FIELD_MAX_SIZE, FIELD_MIN_SIZE, FIELD_TILES_PER_LOG, FIELD_TILES_PER_WORKER } from '../data/economy';
import { depositLeft, depositTilesUnder } from './deposits';
import { TERRAIN } from '../data/map';
import { mapSize } from './map';
import type { MaterialId } from '../data/resources';
import type { Site } from './entities';
import { getMap, inBounds, tileIndex, type WorldMap } from './map';
import type { Building, GameState } from './state';

/**
 * Bina yerleştirme kuralları (GDD 4 ve 12.4) ve yerleşim ızgaraları. Durumu DEĞİŞTİRMEZ.
 * Arayüz (hayalet önizleme), komutlar ve botlar aynı kuralları kullanır.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function footprintOf(type: BuildingType, site: Site): Rect {
  const w = site.w ?? BUILDINGS[type].size.w;
  const h = site.h ?? BUILDINGS[type].size.h;
  return site.rot === 1 ? { x: site.x, y: site.y, w: h, h: w } : { x: site.x, y: site.y, w, h };
}

export function buildingRect(b: Building): Rect {
  return footprintOf(b.type, b);
}

/** Binanın kapladığı karolar (modüler tarlada boyanan karolar, ötekilerde dikdörtgen). */
export function buildingTiles(b: Building): readonly number[] {
  if (b.mask) return b.mask;
  const r = buildingRect(b);
  const out: number[] = [];
  for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (inBounds(x, y)) out.push(tileIndex(x, y));
  return out;
}

/** Kapladığı karo sayısı. */
export function tileCountOf(b: { w: number; h: number; mask?: readonly number[] }): number {
  return b.mask ? b.mask.length : b.w * b.h;
}

/** İki binanın merkezleri arası Manhattan karo uzaklığı (ev–iş mesafesi, depo yarıçapı). */
export function buildingDistance(a: Building, b: Building): number {
  const ra = buildingRect(a);
  const rb = buildingRect(b);
  return Math.abs(ra.x + ra.w / 2 - (rb.x + rb.w / 2)) + Math.abs(ra.y + ra.h / 2 - (rb.y + rb.h / 2));
}

// ---------- Yerleşim ızgaraları (önbellekli) ----------

/** Yerleşimden türetilen ızgaralar. layoutVersion değişince yeniden hesaplanır. */
export interface Grids {
  /** Her karodaki binanın kimliği (0 = boş). */
  occupancy: Int32Array;
  /** Yürümeyi engelleyen binalar (tarla, meydan, stok alanı engellemez). */
  blocking: Int32Array;
  /** Tarla dışındaki binalar (1 karo boşluk şartı için). */
  nonField: Int32Array;
  /** 1 = yol (su üstünde köprü). */
  road: Uint8Array;
}

const gridCache = new WeakMap<GameState, { version: number; grids: Grids }>();

export function layoutGrids(state: GameState): Grids {
  const cached = gridCache.get(state);
  if (cached && cached.version === state.layoutVersion) return cached.grids;
  const n = mapSize() * mapSize();
  const grids: Grids = { occupancy: new Int32Array(n), blocking: new Int32Array(n), nonField: new Int32Array(n), road: new Uint8Array(n) };
  for (const b of state.buildings) {
    const blocks = !BUILDINGS[b.type].walkable;
    const field = b.type === 'field';
    for (const i of buildingTiles(b)) {
      grids.occupancy[i] = b.id;
      if (blocks) grids.blocking[i] = b.id;
      if (!field) grids.nonField[i] = b.id;
    }
  }
  for (const i of state.roads) grids.road[i] = 1;
  gridCache.set(state, { version: state.layoutVersion, grids });
  return grids;
}

const walkKeys = new WeakMap<Grids, string>();

/**
 * Yürünebilirlik izi: engel ve yol karolarının özeti. Bina tamamlanınca ya da ev
 * yükseltilince yerleşim sürümü artar ama yürünebilirlik değişmez (şantiye de engeldir);
 * yol maliyeti önbellekleri bu ize bağlanır ki boşuna silinmesin.
 */
export function walkKey(state: GameState): string {
  const grids = layoutGrids(state);
  let key = walkKeys.get(grids);
  if (key === undefined) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < grids.blocking.length; i++) {
      const v = (grids.blocking[i] !== 0 ? 1 : 0) | (grids.road[i] ? 2 : 0);
      if (v === 0) continue;
      h1 = Math.imul(h1 ^ (i * 4 + v), 0x01000193);
      h2 = Math.imul(h2 ^ (i * 7 + v * 13), 0x5bd1e995) + 0x7f4a7c15;
    }
    key = (h1 >>> 0).toString(36) + ':' + (h2 >>> 0).toString(36);
    walkKeys.set(grids, key);
  }
  return key;
}

/** Her karoda duran binanın kimliği (0 = boş). */
export function occupancyGrid(state: GameState): Int32Array {
  return layoutGrids(state).occupancy;
}

/** Yürümeyi engelleyen binaların ızgarası. */
export function blockingGrid(state: GameState): Int32Array {
  return layoutGrids(state).blocking;
}

/** Yürünebilir karo mu? Çimen (bina engeli yoksa) ya da yol/köprü. */
export function isWalkable(map: WorldMap, grids: Grids, x: number, y: number): boolean {
  if (!inBounds(x, y)) return false;
  const i = tileIndex(x, y);
  if (grids.road[i]) return true;
  return map.terrain[i] === TERRAIN.grass && grids.blocking[i] === 0;
}

export function buildingAt(state: GameState, x: number, y: number): Building | undefined {
  if (!inBounds(x, y)) return undefined;
  const id = occupancyGrid(state)[tileIndex(x, y)];
  return id ? state.buildings.find((b) => b.id === id) : undefined;
}

// ---------- Maliyet ve işçi sınırı ----------

/** Binanın maliyeti. Tarlanın maliyeti alanına göredir. */
export function costOf(type: BuildingType, site?: { w?: number; h?: number; mask?: readonly number[] }): Partial<Record<MaterialId, number>> {
  if (type === 'field' && site?.w && site.h) {
    return { logs: Math.max(1, Math.round(tileCountOf({ w: site.w, h: site.h, mask: site.mask }) / FIELD_TILES_PER_LOG)) };
  }
  return BUILDINGS[type].cost;
}

/** Binanın alabileceği en fazla işçi. Tarlada alanla orantılıdır. */
export function maxWorkersOf(b: Pick<Building, 'type' | 'w' | 'h' | 'mask'>): number {
  if (b.type === 'field') return Math.max(1, Math.ceil(tileCountOf(b) / FIELD_TILES_PER_WORKER));
  return BUILDINGS[b.type].maxWorkers ?? 0;
}

// ---------- Yerleştirme kuralları ----------

/** Yerleştirme engelinin metin anahtarı. */
export type PlacementProblem =
  | 'place.outOfMap'
  | 'place.water'
  | 'place.rock'
  | 'place.occupied'
  | 'place.road'
  | 'place.fieldSize'
  | 'place.needsWater'
  | 'place.needsWaterLong'
  | 'place.tooClose'
  | 'place.needsStone'
  | 'place.needsOre'
  | 'place.needsForest'
  | 'place.needsWaterOrRoad'
  | 'place.depleted'
  | 'place.noAccess';

/**
 * Bina bu yere kurulabilir mi? Kurulabiliyorsa null, kurulamıyorsa sebebi.
 * Ağaçlı karolara kurulabilir (ağaçlar kesilir).
 */
export function placementProblem(
  state: GameState,
  type: BuildingType,
  site: Site,
  grids: Grids = layoutGrids(state),
  map: WorldMap = getMap(state),
): PlacementProblem | null {
  const r = footprintOf(type, site);
  if (type === 'field') {
    const ok = (n: number) => Number.isInteger(n) && n >= FIELD_MIN_SIZE && n <= FIELD_MAX_SIZE;
    if (!ok(r.w) || !ok(r.h)) return 'place.fieldSize';
  }
  if (r.x < 1 || r.y < 1 || r.x + r.w > mapSize() - 1 || r.y + r.h > mapSize() - 1) return 'place.outOfMap';

  const rule = BUILDINGS[type].placement;
  const onDeposit = rule?.kind === 'onStone' || rule?.kind === 'onOre';
  let minForest = 255;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      const i = tileIndex(x, y);
      if (map.terrain[i] === TERRAIN.water) return 'place.water';
      if (map.terrain[i] === TERRAIN.rock && !onDeposit) return 'place.rock';
      if (grids.occupancy[i] !== 0) return 'place.occupied';
      if (grids.road[i]) return 'place.road';
      minForest = Math.min(minForest, map.distForest[i]!);
    }
  }

  // Tarla dışındaki yapılar arasında (çaprazlar dahil) en az 1 boş karo kalır (GDD 23, 2026-12-12).
  if (type !== 'field' && hasNeighbour(grids.nonField, r, BUILDING_GAP)) return 'place.tooClose';

  if (!rule) return null;
  switch (rule.kind) {
    case 'waterEdge':
      // Balıkçı iskelesi uzun kenarıyla kıyıya oturur.
      if (type === 'fishing_dock') {
        if (longWaterEdgeCount(map, r) >= DOCK_SHORE_WATER) return null;
        return touchesWater(map, r) ? 'place.needsWaterLong' : 'place.needsWater';
      }
      return touchesWater(map, r) ? null : 'place.needsWater';
    case 'onStone':
    case 'onOre': {
      // M11 aşama 3: taş ocağı ve maden yatağın üstüne kurulur, bir kenarı yürünebilir olmalı.
      const kind = rule.kind === 'onStone' ? 'stone' : 'ore';
      const under = depositTilesUnder(map, r, kind);
      if (under.length < (kind === 'stone' ? DEPOSIT.minRockTiles : DEPOSIT.minOreTiles)) return kind === 'stone' ? 'place.needsStone' : 'place.needsOre';
      if (!touchesWalkable(map, grids, r)) return 'place.noAccess';
      return depositLeft(state, r, kind) >= 1 ? null : 'place.depleted';
    }
    case 'nearForest':
      return minForest <= rule.distance ? null : 'place.needsForest';
    case 'waterOrRoad':
      return touchesWater(map, r) || touchesRoad(grids, r) ? null : 'place.needsWaterOrRoad';
  }
}

/**
 * Uzun kenara komşu su karosu sayısı (yatay binada üst/alt, dikeyde sol/sağ kenar).
 * Kare yapılarda dört kenarın en çoğu.
 */
export function longWaterEdgeCount(map: WorldMap, r: Rect): number {
  const row = (y: number) => {
    let n = 0;
    for (let x = r.x; x < r.x + r.w; x++) if (isWater(map, x, y)) n++;
    return n;
  };
  const col = (x: number) => {
    let n = 0;
    for (let y = r.y; y < r.y + r.h; y++) if (isWater(map, x, y)) n++;
    return n;
  };
  if (r.w > r.h) return Math.max(row(r.y - 1), row(r.y + r.h));
  if (r.h > r.w) return Math.max(col(r.x - 1), col(r.x + r.w));
  return Math.max(row(r.y - 1), row(r.y + r.h), col(r.x - 1), col(r.x + r.w));
}

function touchesWalkable(map: WorldMap, grids: Grids, r: Rect): boolean {
  for (let x = r.x; x < r.x + r.w; x++) if (isWalkable(map, grids, x, r.y - 1) || isWalkable(map, grids, x, r.y + r.h)) return true;
  for (let y = r.y; y < r.y + r.h; y++) if (isWalkable(map, grids, r.x - 1, y) || isWalkable(map, grids, r.x + r.w, y)) return true;
  return false;
}

function touchesRoad(grids: Grids, r: Rect): boolean {
  const road = (x: number, y: number) => inBounds(x, y) && grids.road[tileIndex(x, y)] !== 0;
  for (let x = r.x; x < r.x + r.w; x++) if (road(x, r.y - 1) || road(x, r.y + r.h)) return true;
  for (let y = r.y; y < r.y + r.h; y++) if (road(r.x - 1, y) || road(r.x + r.w, y)) return true;
  return false;
}

function touchesWater(map: WorldMap, r: Rect): boolean {
  for (let x = r.x; x < r.x + r.w; x++) {
    if (isWater(map, x, r.y - 1) || isWater(map, x, r.y + r.h)) return true;
  }
  for (let y = r.y; y < r.y + r.h; y++) {
    if (isWater(map, r.x - 1, y) || isWater(map, r.x + r.w, y)) return true;
  }
  return false;
}

function isWater(map: WorldMap, x: number, y: number): boolean {
  return inBounds(x, y) && map.terrain[tileIndex(x, y)] === TERRAIN.water;
}

/** Dikdörtgenin çevresinde `margin` karo içinde başka bina var mı? */
function hasNeighbour(occupancy: Int32Array, r: Rect, margin: number): boolean {
  for (let y = r.y - margin; y < r.y + r.h + margin; y++) {
    for (let x = r.x - margin; x < r.x + r.w + margin; x++) {
      if (inBounds(x, y) && occupancy[tileIndex(x, y)] !== 0) return true;
    }
  }
  return false;
}

function forestShare(map: WorldMap, r: Rect): number {
  let trees = 0;
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) trees += map.forest[tileIndex(x, y)]!;
  }
  return trees / (r.w * r.h);
}

export interface SiteSearch {
  /** Aramanın merkezi (karo). Varsayılan: köy meydanı. */
  near?: { x: number; y: number };
  /** Diğer binalarla arada bırakılacak boşluk (yürüme yolu). */
  margin?: number;
  maxRadius?: number;
  /** Tarla gibi boyutu değişen binalar için boyut. */
  size?: { w: number; h: number };
  /** Ormanın içine kurmaktan kaçınma (oduncu, toplayıcı, avcı ormanda olmalı). */
  inForest?: boolean;
  /** Ek şart (ör. köyden ulaşılabilir olmak). */
  accept?: (site: Site) => boolean;
}

/**
 * Merkezden dışa doğru halka halka arayarak ilk uygun yeri bulur (botlar ve
 * başlangıç yerleşimi için). Önce ormansız yerleri dener, bulamazsa ormana kurar.
 */
export function findSite(state: GameState, type: BuildingType, opts: SiteSearch = {}): Site | null {
  const map = getMap(state);
  const grids = layoutGrids(state);
  const center = opts.near ?? villageCenter(state, map);
  const margin = opts.margin ?? 1;
  const maxRadius = opts.maxRadius ?? 60;
  const { w, h } = opts.size ?? BUILDINGS[type].size;
  const rots: (0 | 1)[] = w === h ? [0] : [0, 1];
  const sized = opts.size !== undefined;

  for (const maxForest of opts.inForest ? [1] : [0.2, 1]) {
    for (let radius = 0; radius <= maxRadius; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          for (const rot of rots) {
            const fw = rot === 1 ? h : w;
            const fh = rot === 1 ? w : h;
            const site: Site = { x: center.x + dx - Math.floor(fw / 2), y: center.y + dy - Math.floor(fh / 2), rot };
            if (sized) {
              site.w = w;
              site.h = h;
            }
            if (placementProblem(state, type, site, grids, map)) continue;
            const r = footprintOf(type, site);
            if (hasNeighbour(grids.occupancy, r, margin)) continue;
            if (forestShare(map, r) > maxForest) continue;
            if (opts.accept && !opts.accept(site)) continue;
            return site;
          }
        }
      }
    }
  }
  return null;
}

/** Köy meydanının ortası; meydan yoksa haritanın başlangıç noktası. */
export function villageCenter(state: GameState, map: WorldMap = getMap(state)): { x: number; y: number } {
  const square = state.buildings.find((b) => b.type === 'town_square');
  if (!square) return map.start;
  const r = buildingRect(square);
  return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
}

/**
 * Binanın kapısının önündeki yürünebilir karo. Önce ön (güney) kenarın ortası,
 * olmazsa çevredeki ilk yürünebilir karo. Üzerine yürünebilen binalarda (tarla,
 * meydan) binanın ortası.
 */
export function doorTile(b: Building, map: WorldMap, grids: Grids): { x: number; y: number } | null {
  const r = buildingRect(b);
  if (BUILDINGS[b.type].walkable) {
    const mid = { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
    if (isWalkable(map, grids, mid.x, mid.y)) return mid;
  }
  const front = { x: r.x + Math.floor(r.w / 2), y: r.y + r.h };
  if (isWalkable(map, grids, front.x, front.y)) return front;
  for (let ring = 1; ring <= 3; ring++) {
    for (let y = r.y - ring; y < r.y + r.h + ring; y++) {
      for (let x = r.x - ring; x < r.x + r.w + ring; x++) {
        const onEdge = y === r.y - ring || y === r.y + r.h + ring - 1 || x === r.x - ring || x === r.x + r.w + ring - 1;
        if (onEdge && isWalkable(map, grids, x, y)) return { x, y };
      }
    }
  }
  return null;
}
