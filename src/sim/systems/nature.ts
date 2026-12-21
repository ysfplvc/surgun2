import { BUILDINGS } from '../../data/buildings';
import {
  FISH_CAPACITY,
  FISH_FULL_WATER,
  FISH_RADIUS,
  FISH_REGROWTH,
  FOREST_SPREAD,
  FORESTER_RADIUS,
  FORESTER_TILES_PER_DAY,
  GAME_CAPACITY,
  GAME_FULL_TREES,
  GAME_RADIUS,
  GAME_REGROWTH,
  GATHER_FULL_TREES,
  GATHER_RADIUS,
  LOGS_PER_TREE_TILE,
  MIN_NATURAL_STOCK,
  NATURAL_REGROWTH_YEARS,
  SCARCITY_THRESHOLD,
  WOODCUTTER_RADIUS,
} from '../../data/economy';
import { yearsToTicks } from '../calendar';
import { getMap, inBounds } from '../map';
import { hashFloat } from '../rng';
import { buildingRect, layoutGrids } from '../placement';
import type { Building, GameState } from '../state';
import { canPlant, countTrees, countWater, hasTree, nearBuilding, tilesByDistance } from '../trees';

/**
 * Doğal kaynaklar (GDD 4): orman kesilir ve ormancı diker; av ve balık
 * stoğu avlandıkça azalır, kendiliğinden yavaşça toparlanır; yabani meyve
 * çevredeki ağaç sayısına bağlıdır.
 */

function center(b: Building): { x: number; y: number } {
  const r = buildingRect(b);
  return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
}

/** Toplayıcı / avcı binasının çevresindeki ağaç sayısı (ay başında sayılır). */
function nearTrees(state: GameState, b: Building): number {
  if (b.nearTrees < 0) {
    const job = BUILDINGS[b.type].job;
    const c = center(b);
    const radius = job === 'hunter' ? GAME_RADIUS : GATHER_RADIUS;
    b.nearTrees = countTrees(state, getMap(state), layoutGrids(state), c.x, c.y, radius);
  }
  return b.nearTrees;
}

/** Av / balık alanının kapasitesi (birim): çevredeki ormana / suya bağlı. */
export function habitatCapacity(state: GameState, b: Building): number {
  const map = getMap(state);
  const c = center(b);
  const job = BUILDINGS[b.type].job;
  if (job === 'hunter') {
    return GAME_CAPACITY * Math.max(0.1, Math.min(1, nearTrees(state, b) / GAME_FULL_TREES));
  }
  if (job === 'fisher') {
    return FISH_CAPACITY * Math.max(0.1, Math.min(1, countWater(map, c.x, c.y, FISH_RADIUS) / FISH_FULL_WATER));
  }
  return 0;
}

/** Toplayıcı / avcı / balıkçının bugünkü doğa çarpanı (0..1). */
export function naturalFactor(state: GameState, b: Building): number {
  const job = BUILDINGS[b.type].job;
  if (job === 'gatherer') return Math.min(1, nearTrees(state, b) / GATHER_FULL_TREES);
  if (job === 'hunter' || job === 'fisher') return Math.min(1, b.stock / SCARCITY_THRESHOLD);
  return 1;
}

/** Avlanan / tutulan miktar kadar stoğu azaltır. */
export function deplete(state: GameState, b: Building, caught: number): void {
  const cap = habitatCapacity(state, b);
  if (cap <= 0) return;
  b.stock = Math.max(MIN_NATURAL_STOCK, b.stock - caught / cap);
}

/**
 * Oduncu: istenen kadar kütüğü en yakın ağaçlardan keser. Bir karo bitince
 * ağaçlar kesilmiş sayılır. Gerçekten kesilen kütüğü döndürür.
 */
export function cutWood(state: GameState, b: Building, wanted: number): number {
  const map = getMap(state);
  const grids = layoutGrids(state);
  let got = 0;
  let guard = 0;
  while (got < wanted - 1e-9 && guard++ < 50) {
    if (!b.cut || !hasTree(state, map, grids, b.cut.tile)) {
      const c = center(b);
      const next = tilesByDistance(c.x, c.y, WOODCUTTER_RADIUS).find((i) => hasTree(state, map, grids, i));
      if (next === undefined) {
        b.cut = null;
        break;
      }
      b.cut = { tile: next, logs: 0 };
    }
    const take = Math.min(wanted - got, LOGS_PER_TREE_TILE - b.cut.logs);
    b.cut.logs += take;
    got += take;
    if (b.cut.logs >= LOGS_PER_TREE_TILE - 1e-9) {
      delete state.trees.planted[b.cut.tile];
      state.trees.felled[b.cut.tile] = state.tick;
      b.cut = null;
    }
  }
  return got;
}

/** Oduncunun yarıçapında kalan olgun ağaçlı karo. */
export function treesAround(state: GameState, b: Building, radius = WOODCUTTER_RADIUS): number {
  const c = center(b);
  return countTrees(state, getMap(state), layoutGrids(state), c.x, c.y, radius);
}

/**
 * Ormancı: verimine göre fidan diker. Önce kesilmiş orman karolarını, sonra
 * çevredeki boş çimenleri doldurur. İlerleme `stock` alanında birikir.
 */
export function plantTrees(state: GameState, b: Building, effort: number): number {
  b.stock += effort * FORESTER_TILES_PER_DAY;
  if (b.stock < 1) return 0;
  const map = getMap(state);
  const grids = layoutGrids(state);
  const c = center(b);
  const tiles = tilesByDistance(c.x, c.y, FORESTER_RADIUS);
  let planted = 0;
  const plant = (i: number) => {
    delete state.trees.felled[i];
    state.trees.planted[i] = state.tick;
    b.stock -= 1;
    planted++;
  };
  // Önce kesilmiş orman, sonra yeni alan.
  for (const preferFelled of [true, false]) {
    for (const i of tiles) {
      if (b.stock < 1) break;
      if (preferFelled !== (state.trees.felled[i] !== undefined)) continue;
      if (canPlant(state, map, grids, i)) plant(i);
    }
  }
  // Dikecek yer yoksa ilerleme birikmesin (ve her gün boşuna aranmasın).
  b.stock = planted === 0 ? 0 : Math.min(b.stock, 1);
  return planted;
}

/** Ay başı: av ve balık stoğu toparlanır; kesilen orman geri gelir, ilkbaharda orman yayılır. */
export function monthlyNature(state: GameState, month = -1): void {
  for (const b of state.buildings) {
    const job = BUILDINGS[b.type].job;
    if (job === 'gatherer' || job === 'hunter') b.nearTrees = -1;
    if (!b.complete || (job !== 'hunter' && job !== 'fisher')) continue;
    const r = job === 'hunter' ? GAME_REGROWTH : FISH_REGROWTH;
    b.stock = Math.min(1, b.stock + r * b.stock * (1 - b.stock));
  }
  const [minYears, maxYears] = NATURAL_REGROWTH_YEARS;
  const grids = layoutGrids(state);
  for (const key of Object.keys(state.trees.felled)) {
    const i = Number(key);
    const felled = state.trees.felled[i]!;
    const years = minYears + (maxYears - minYears) * hashFloat(state.seed, 8100, i, felled);
    // Köyün içinde (binaya yakın) kesilen orman geri gelmez.
    if (state.tick - felled >= yearsToTicks(years) && !nearBuilding(state, grids, i)) delete state.trees.felled[i];
  }
  if (month === 0) spreadForest(state);
}

/**
 * Orman yayılması (M11): olgun ağaçlara komşu boş ya da kesik çimen karolar kendiliğinden
 * fidanlanır. Patika karolarına tohum tutmaz (sürekli çiğnenir).
 */
function spreadForest(state: GameState): void {
  const map = getMap(state);
  const grids = layoutGrids(state);
  const size = map.size;
  const trodden = new Set(state.paths?.on ?? []);
  const seeded: number[] = [];
  for (let i = 0; i < size * size; i++) {
    if (!canPlant(state, map, grids, i) || trodden.has(i)) continue;
    const x = i % size;
    const y = (i - x) / size;
    let n = 0;
    for (let dy = -1; dy <= 1 && n < FOREST_SPREAD.neighbors; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && inBounds(x + dx, y + dy) && hasTree(state, map, grids, i + dy * size + dx)) n++;
      }
    }
    if (n < FOREST_SPREAD.neighbors) continue;
    if (hashFloat(state.seed, 8200, i, state.tick) < FOREST_SPREAD.chance) seeded.push(i);
  }
  // Önce hepsi seçilir, sonra dikilir: aynı baharda yeni fidan komşusunu tohumlamaz.
  for (const i of seeded) {
    delete state.trees.felled[i];
    state.trees.planted[i] = state.tick;
  }
}
