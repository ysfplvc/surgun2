import { SAPLING_YEARS, TREE_FREE_RADIUS } from '../data/economy';
import { TERRAIN } from '../data/map';
import { mapSize } from './map';
import { yearsToTicks } from './calendar';
import { inBounds, tileIndex, type WorldMap } from './map';
import { buildingRect, type Grids } from './placement';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import type { GameState } from './state';

/**
 * Ağaç durumu sorguları (GDD 4). Haritanın başlangıç ormanı + state.trees'teki değişiklikler.
 * Bina ya da yol olan karoda kesilebilir ağaç yoktur.
 */

/** Karoda kesilebilir (olgun) ağaç var mı? */
const SAPLING_TICKS = yearsToTicks(SAPLING_YEARS);

export function hasTree(state: GameState, map: WorldMap, grids: Grids, i: number): boolean {
  if (grids.occupancy[i] !== 0 || grids.road[i]) return false;
  if (state.trees.cleared?.[i] !== undefined) return false;
  const planted = state.trees.planted[i];
  if (planted !== undefined) return state.tick - planted >= SAPLING_TICKS;
  if (state.trees.felled[i] !== undefined) return false;
  return map.forest[i] === 1;
}

/** Karoda fidan (henüz olgunlaşmamış dikili ağaç) var mı? */
export function hasSapling(state: GameState, i: number): boolean {
  const planted = state.trees.planted[i];
  return planted !== undefined && state.tick - planted < SAPLING_TICKS;
}

/** Fidan dikilebilir mi? Boş çimen karo: ağaç, fidan, bina, yol yok. */
export function canPlant(state: GameState, map: WorldMap, grids: Grids, i: number): boolean {
  if (map.terrain[i] !== TERRAIN.grass || grids.occupancy[i] !== 0 || grids.road[i]) return false;
  if (state.trees.planted[i] !== undefined || state.trees.cleared?.[i] !== undefined) return false;
  if (nearBuilding(state, grids, i)) return false;
  return map.forest[i] === 0 || state.trees.felled[i] !== undefined;
}

/**
 * Köyün asıl binaları: ev, atölye, depo, hizmet. Orman kulübeleri (oduncu, ormancı, avcı,
 * toplayıcı: ormanın kenarına kurulur) ile tarla, mera ve bahçe sayılmaz; yoksa oduncunun
 * çevresindeki orman hiç geri gelmez ve odun biter (denge koşusu, 2026-12-11).
 */
function isVillageBuilding(type: BuildingType): boolean {
  const def = BUILDINGS[type];
  if (def.placement?.kind === 'nearForest') return false;
  return type !== 'field' && type !== 'pasture' && type !== 'orchard';
}

/** Yerleşim ızgarası başına önbellek: köy binalarına TREE_FREE_RADIUS karodan yakın karolar. */
const villageCache = new WeakMap<Grids, Uint8Array>();

function villageMask(state: GameState, grids: Grids): Uint8Array {
  const hit = villageCache.get(grids);
  if (hit) return hit;
  const size = mapSize();
  const mask = new Uint8Array(size * size);
  const r = TREE_FREE_RADIUS;
  for (const b of state.buildings) {
    if (!isVillageBuilding(b.type)) continue;
    const rect = buildingRect(b);
    for (let y = rect.y - r; y < rect.y + rect.h + r; y++) {
      for (let x = rect.x - r; x < rect.x + rect.w + r; x++) if (inBounds(x, y)) mask[y * size + x] = 1;
    }
  }
  villageCache.set(grids, mask);
  return mask;
}

/** Karo köyün içinde mi (bir köy binasına TREE_FREE_RADIUS karodan yakın)? Orada ağaç kendiliğinden çıkmaz. */
export function nearBuilding(state: GameState, grids: Grids, i: number): boolean {
  return villageMask(state, grids)[i] === 1;
}

/** Karoyu temizler: ağaç, fidan ve kütük kalkar; orada bir daha ağaç ve bitki çıkmaz. */
export function clearTile(state: GameState, i: number): void {
  delete state.trees.planted[i];
  delete state.trees.felled[i];
  (state.trees.cleared ??= {})[i] = state.tick;
}

/** Bir merkezin yarıçapı içindeki karoları uzaklık sırasıyla (deterministik) gezer. */
export function tilesByDistance(cx: number, cy: number, radius: number): readonly number[] {
  const tileKey = (cy * mapSize() + cx) * 64 + radius;
  const hit = tileCache.get(tileKey);
  if (hit) return hit;
  const key = radius;
  let offsets = offsetCache.get(key);
  if (!offsets) {
    offsets = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const d = dx * dx + dy * dy;
        if (d <= radius * radius) offsets.push([dx, dy, d]);
      }
    }
    offsets.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
    offsetCache.set(key, offsets);
  }
  const out: number[] = [];
  for (const [dx, dy] of offsets) {
    const x = cx + dx;
    const y = cy + dy;
    if (inBounds(x, y)) out.push(tileIndex(x, y));
  }
  if (tileCache.size > 512) tileCache.clear();
  tileCache.set(tileKey, out);
  return out;
}
const offsetCache = new Map<number, [number, number, number][]>();
/** Binaların merkezleri sabit olduğundan karo listeleri önbellekte tutulur. */
const tileCache = new Map<number, number[]>();

/** Yarıçap içindeki olgun ağaçlı karo sayısı. */
export function countTrees(state: GameState, map: WorldMap, grids: Grids, cx: number, cy: number, radius: number): number {
  let n = 0;
  for (const i of tilesByDistance(cx, cy, radius)) if (hasTree(state, map, grids, i)) n++;
  return n;
}

/** Yarıçap içindeki su karosu sayısı. */
export function countWater(map: WorldMap, cx: number, cy: number, radius: number): number {
  let n = 0;
  for (const i of tilesByDistance(cx, cy, radius)) if (map.terrain[i] === TERRAIN.water) n++;
  return n;
}

/**
 * Bir merkezden dışa doğru arayıp, `radius` içinde en az `minTrees` olgun ağaç
 * bulunan en yakın çimen karoyu döndürür (oduncu, toplayıcı, avcı yeri için).
 * Bulamazsa en çok ağaç görülen noktayı döndürür.
 */
export function forestAnchor(
  state: GameState,
  map: WorldMap,
  grids: Grids,
  from: { x: number; y: number },
  radius: number,
  minTrees: number,
  maxDistance = 40,
  allowed?: Uint8Array,
): { x: number; y: number } {
  let best = { x: from.x, y: from.y };
  let bestCount = -1;
  for (let ring = 0; ring <= maxDistance; ring += 2) {
    for (let dy = -ring; dy <= ring; dy += 2) {
      for (let dx = -ring; dx <= ring; dx += 2) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const x = from.x + dx;
        const y = from.y + dy;
        if (!inBounds(x, y) || map.terrain[tileIndex(x, y)] !== TERRAIN.grass) continue;
        if (allowed && !allowed[tileIndex(x, y)]) continue;
        const n = countTrees(state, map, grids, x, y, radius);
        if (n >= minTrees) return { x, y };
        if (n > bestCount) {
          bestCount = n;
          best = { x, y };
        }
      }
    }
  }
  return best;
}
