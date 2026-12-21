import { MAP_SIZES, TERRAIN } from '../data/map';
import type { ResourceId } from '../data/resources';
import {
  FISH_BREED_MONTHS,
  FISH_SCHOOL,
  HERD_MEADOW,
  HERD_SHY,
  HERD_ARRIVAL_CHANCE,
  HERD_ARRIVAL_SIZE,
  HERD_MIN,
  HERD_MOVE_CHANCE,
  HERD_MOVE_RANGE,
  HUNT_QUOTA,
  HUNT_RADIUS,
  WILD_ANIMALS,
  WILDLIFE,
  WILDLIFE_BREED_MONTHS,
  type WildAnimal,
} from '../data/wildlife';
import { getMap, inBounds, mapSize, type WorldMap } from './map';
import { buildingRect, layoutGrids } from './placement';
import { hashFloat } from './rng';
import type { FishSchool, GameState, WildHerd, WildlifeState } from './state';
import { hasTree } from './trees';

/**
 * Yabani hayvanlar ve balık sürüleri (M10 aşama 3, GDD 7.8). Sürüler durumda tutulur
 * (`GameState.wildlife`): konum, sayı. Rastgelelik `hashFloat` ile (GameState.rng sırası
 * bozulmaz). Av ve balık üretimi sürülerden düşülür (production.ts).
 */

interface Habitat {
  seed: number;
  size: number;
  forest: number[];
  water: number[];
}
let habitat: Habitat | null = null;

function habitatOf(map: WorldMap): Habitat {
  if (habitat && habitat.seed === map.seed && habitat.size === map.size) return habitat;
  const forest: number[] = [];
  const water: number[] = [];
  for (let i = 0; i < map.size * map.size; i++) {
    if (map.forest[i] === 1) forest.push(i);
    else if (map.terrain[i] === TERRAIN.water) water.push(i);
  }
  habitat = { seed: map.seed, size: map.size, forest, water };
  return habitat;
}

const areaScale = (map: WorldMap) => (map.size * map.size) / (MAP_SIZES.normal * MAP_SIZES.normal);

/** Karo her binadan `HERD_SHY` karodan uzak mı? Yabani sürüler köye sokulmaz. */
function awayFromVillage(state: GameState, x: number, y: number): boolean {
  for (const b of state.buildings) {
    const r = buildingRect(b);
    const dx = Math.max(r.x - x, 0, x - (r.x + r.w - 1));
    const dy = Math.max(r.y - y, 0, y - (r.y + r.h - 1));
    if (dx * dx + dy * dy < HERD_SHY * HERD_SHY) return false;
  }
  return true;
}

/** Sürüleri ilk kez kurar (yeni oyun ya da eski kayıt). */
export function ensureWildlife(state: GameState): WildlifeState {
  if (state.wildlife) return state.wildlife;
  const map = getMap(state);
  const h = habitatOf(map);
  const w: WildlifeState = { herds: [], fish: [], nextId: 1 };
  const r = (k: number, salt: number) => hashFloat(state.seed, 9001 + salt, k);
  const wild = h.forest.filter((i) => awayFromVillage(state, i % map.size, Math.floor(i / map.size)));
  const home = wild.length > 0 ? wild : h.forest;
  let k = 0;
  if (h.forest.length > 0) {
    for (const kind of WILD_ANIMALS) {
      const def = WILDLIFE[kind];
      const count = Math.round(def.herds * areaScale(map));
      for (let j = 0; j < count; j++, k++) {
        const i = home[Math.floor(r(k, 1) * home.length)]!;
        const n = def.capacity * (def.initial[0] + (def.initial[1] - def.initial[0]) * r(k, 2));
        w.herds.push({ id: w.nextId++, kind, x: i % map.size, y: Math.floor(i / map.size), n });
      }
    }
  }
  const schools = Math.max(4, Math.round(h.water.length / FISH_SCHOOL.perWaterTiles));
  for (let j = 0; j < schools && h.water.length > 0; j++, k++) {
    const i = h.water[Math.floor(r(k, 3) * h.water.length)]!;
    const n = FISH_SCHOOL.capacity * (FISH_SCHOOL.initial[0] + (FISH_SCHOOL.initial[1] - FISH_SCHOOL.initial[0]) * r(k, 4));
    w.fish.push({ id: w.nextId++, x: i % map.size, y: Math.floor(i / map.size), n });
  }
  state.wildlife = w;
  return w;
}

/** Bir karodan `range` içinde, koşulu sağlayan rastgele bir karo (birkaç denemede). */
function nearTile(state: GameState, x: number, y: number, range: number, ok: (i: number) => boolean, salt: number): { x: number; y: number } | null {
  const size = mapSize();
  for (let t = 0; t < 12; t++) {
    const nx = x + Math.round((hashFloat(state.seed, salt, state.tick, t * 2) * 2 - 1) * range);
    const ny = y + Math.round((hashFloat(state.seed, salt, state.tick, t * 2 + 1) * 2 - 1) * range);
    if (inBounds(nx, ny) && ok(ny * size + nx)) return { x: nx, y: ny };
  }
  return null;
}

/** Ay başı: sürüler ürer, göçer, dağılır; ormana yeni sürü gelir. Balık sürüleri büyür ve sürüklenir. */
export function monthlyWildlife(state: GameState, month: number): void {
  const w = ensureWildlife(state);
  const map = getMap(state);
  const grids = layoutGrids(state);
  const h = habitatOf(map);
  const forestOk = (i: number) => hasTree(state, map, grids, i);
  const calmOk = (i: number) => forestOk(i) && awayFromVillage(state, i % map.size, Math.floor(i / map.size));
  const meadowOk = (i: number) =>
    map.terrain[i] === TERRAIN.grass && !forestOk(i) && grids.occupancy[i] === 0 && !grids.road[i] &&
    map.distForest[i]! <= HERD_MEADOW.maxForestDist && map.distWater[i]! >= 2 && awayFromVillage(state, i % map.size, Math.floor(i / map.size));
  for (const herd of w.herds) {
    const def = WILDLIFE[herd.kind];
    if (WILDLIFE_BREED_MONTHS.includes(month)) herd.n = Math.min(def.capacity, herd.n + def.growth * herd.n * (1 - herd.n / def.capacity));
    // Ormanı kesilen ya da yanına bina kurulan sürü mutlaka göçer; öteki ara sıra.
    const here = herd.y * mapSize() + herd.x;
    const disturbed = !calmOk(here);
    if (disturbed || hashFloat(state.seed, herd.id, state.tick, 1) < HERD_MOVE_CHANCE) {
      // Rahatsız sürü köyün hemen dışına çekilir (en yakın sakin yer), uzağa kaçıp avcısız kalmaz.
      let to: { x: number; y: number } | null = null;
      const ranges = disturbed ? [HERD_SHY + 2, HERD_MOVE_RANGE, HERD_MOVE_RANGE * 2] : [HERD_MOVE_RANGE];
      // Ormandaki sürü ara sıra açık çayıra iner (ertesi ay ormana döner).
      const inForest = forestOk(here);
      if (inForest && hashFloat(state.seed, herd.id, state.tick, 2) < HERD_MEADOW.chance) to = nearTile(state, herd.x, herd.y, HERD_MOVE_RANGE, meadowOk, herd.id * 7 + 5);
      for (let k = 0; k < ranges.length && !to; k++) to = nearTile(state, herd.x, herd.y, ranges[k]!, calmOk, herd.id * 7 + 3 + k * 13);
      if (to) {
        herd.x = to.x;
        herd.y = to.y;
      }
    }
  }
  w.herds = w.herds.filter((x) => x.n >= HERD_MIN);
  // Yeni sürü: hedefin altındaki türler için ormanın rastgele bir yerine.
  for (const kind of WILD_ANIMALS) {
    const def = WILDLIFE[kind];
    const target = Math.round(def.herds * areaScale(map));
    const have = w.herds.filter((x) => x.kind === kind).length;
    if (have >= target || h.forest.length === 0) continue;
    if (hashFloat(state.seed, 7300 + WILD_ANIMALS.indexOf(kind), state.tick) >= HERD_ARRIVAL_CHANCE) continue;
    const i = h.forest[Math.floor(hashFloat(state.seed, 7400 + WILD_ANIMALS.indexOf(kind), state.tick) * h.forest.length)]!;
    if (!calmOk(i)) continue;
    w.herds.push({ id: w.nextId++, kind, x: i % map.size, y: Math.floor(i / map.size), n: def.capacity * HERD_ARRIVAL_SIZE });
  }
  const waterOk = (i: number) => map.terrain[i] === TERRAIN.water;
  for (const s of w.fish) {
    if (FISH_BREED_MONTHS.includes(month)) s.n = Math.min(FISH_SCHOOL.capacity, s.n + FISH_SCHOOL.growth * Math.max(s.n, FISH_SCHOOL.min) * (1 - s.n / FISH_SCHOOL.capacity));
    const to = nearTile(state, s.x, s.y, FISH_SCHOOL.drift, waterOk, s.id * 11 + 5);
    if (to) {
      s.x = to.x;
      s.y = to.y;
    }
  }
}

function dist2(a: { x: number; y: number }, x: number, y: number): number {
  return (a.x - x) ** 2 + (a.y - y) ** 2;
}

/** Yarıçaptaki sürüler, yakından uzağa. */
export function herdsNear(state: GameState, x: number, y: number, radius = HUNT_RADIUS): WildHerd[] {
  const w = ensureWildlife(state);
  return w.herds.filter((h) => dist2(h, x, y) <= radius * radius).sort((a, b) => dist2(a, x, y) - dist2(b, x, y) || a.id - b.id);
}

/** Kotanın üstünde avlanabilecek hayvan sayısı (M11: sürü yarı doluluğun altına inmez). */
export function huntableCount(herd: WildHerd): number {
  return Math.max(0, herd.n - WILDLIFE[herd.kind].capacity * HUNT_QUOTA);
}

/** Kotanın üstünde en az bir hayvanı olan yakın sürüler (en yakın önce); avcı bunlara yürür. */
export function huntableHerdsNear(state: GameState, x: number, y: number, radius = HUNT_RADIUS): WildHerd[] {
  return herdsNear(state, x, y, radius).filter((h) => huntableCount(h) >= 1);
}

export function fishNear(state: GameState, x: number, y: number, radius: number = FISH_SCHOOL.radius): FishSchool[] {
  const w = ensureWildlife(state);
  return w.fish.filter((s) => dist2(s, x, y) <= radius * radius).sort((a, b) => dist2(a, x, y) - dist2(b, x, y) || a.id - b.id);
}

/**
 * Avcının günlük avı: yakın sürülerden toplam en fazla `meat` et karşılığı hayvan avlar.
 * Avlanan hayvanların bütün ürünü (et, post) döner.
 */
export function hunt(state: GameState, x: number, y: number, meat: number): Partial<Record<ResourceId, number>> {
  const out: Partial<Record<ResourceId, number>> = {};
  let left = meat;
  for (const herd of herdsNear(state, x, y)) {
    if (left <= 1e-9) break;
    const def = WILDLIFE[herd.kind];
    const per = def.yield.meat ?? 1;
    const k = Math.min(huntableCount(herd), left / per);
    if (k <= 0) continue;
    herd.n -= k;
    left -= k * per;
    for (const [res, v] of Object.entries(def.yield) as [ResourceId, number][]) out[res] = (out[res] ?? 0) + v * k;
  }
  return out;
}

/** Balıkçının günlük avı: yakın balık sürülerinden en fazla `amount`. */
export function catchFish(state: GameState, x: number, y: number, amount: number): number {
  let got = 0;
  for (const s of fishNear(state, x, y)) {
    if (got >= amount - 1e-9) break;
    const k = Math.min(Math.max(0, s.n - FISH_SCHOOL.capacity * FISH_SCHOOL.quota), amount - got);
    s.n -= k;
    got += k;
  }
  return got;
}

/** Arayüz için: yakındaki sürülerin türlere göre hayvan sayısı. */
export function animalsNear(state: GameState, x: number, y: number): Partial<Record<WildAnimal, number>> {
  const out: Partial<Record<WildAnimal, number>> = {};
  for (const h of herdsNear(state, x, y)) out[h.kind] = (out[h.kind] ?? 0) + h.n;
  return out;
}
