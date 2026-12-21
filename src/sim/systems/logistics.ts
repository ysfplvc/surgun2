import { BUILDINGS } from '../../data/buildings';
import { MIN_TRAVEL_FACTOR, WALK_TILES_PER_DAY } from '../../data/economy';
import { JOBS } from '../../data/jobs';
import { mapSize } from '../map';
import { getMap } from '../map';
import { findRoute } from '../pathfinding';
import { doorTile, layoutGrids, villageCenter } from '../placement';
import { walkGrid } from '../walkgrid';
import type { Building, Citizen, GameState } from '../state';

/**
 * Lojistik (GDD 6, 7.4, 13): yürüme maliyetleri.
 *
 * M9 aşama 3'ten beri mesafenin bedeli gerçek yürüyüştür (köylüler sim/systems/agents.ts
 * içinde yürür, taşır; emek iş başında geçen zamandan gelir). Buradaki eski verim formülü
 *   çarpan = 1 − (2·ev→iş + 2·seferler·iş→depo) / günlük yürüyüş
 * artık üretimi etkilemez: yalnızca "uzun yol" mutsuzluğu ve ulaşılamayan iş yeri uyarısı
 * için kullanılır. walkCost köylü hareketinin de kullandığı ortak maliyet önbelleğidir.
 *
 * Mesafeler A* ile bulunur ve yerleşim değişene kadar önbellekte tutulur.
 * Önbellek durumun parçası değildir: aynı durum her zaman aynı sonucu verir.
 */

const MAX_EXPANDED = 8000;

interface Cache {
  layoutVersion: number;
  pairs: Map<string, number | null>;
  storage: Map<number, number | null>;
}

const caches = new WeakMap<GameState, Cache>();

/**
 * Karo çifti → rota (simetrik; köylü hareketi de kullanır): maliyet, karolar ve yolda geçen
 * payı. Yürüme ızgarasının anahtarına bağlı (yerleşim, ay, patikalar; sim/walkgrid.ts).
 */
export interface Route {
  cost: number;
  /** Küçük dizinli uçtan büyüğe karo dizinleri. */
  tiles: Int32Array;
  /** Adımların yol karolarında geçen payı (0–1; el arabası yükte yavaşlamaz). */
  road: number;
}
const tileCaches = new WeakMap<GameState, { key: string; tiles: Map<number, Route | null> }>();

function tileCache(state: GameState): Map<number, Route | null> {
  const key = walkGrid(state).key;
  let c = tileCaches.get(state);
  if (!c || c.key !== key) {
    c = { key, tiles: new Map() };
    tileCaches.set(state, c);
  }
  return c.tiles;
}

// Bina tamamlanınca da layoutVersion artar (yeni depo mesafeleri değiştirir).
function cacheFor(state: GameState): Cache {
  let c = caches.get(state);
  if (!c || c.layoutVersion !== state.layoutVersion) {
    c = { layoutVersion: state.layoutVersion, pairs: new Map(), storage: new Map() };
    caches.set(state, c);
  }
  return c;
}

type Tile = { x: number; y: number };

function door(state: GameState, b: Building): Tile | null {
  return doorTile(b, getMap(state), layoutGrids(state));
}

/**
 * İki karo arasındaki yürüme maliyeti, yerleşim sürümüne göre önbellekli. Simetriktir:
 * aynı çift için tek arama yapılır (uçlar kapı gibi yürünebilir karolardır).
 * null = ulaşılamaz.
 */
export function walkCost(state: GameState, from: Tile, to: Tile): number | null {
  if (from.x === to.x && from.y === to.y) return 0;
  return walkRoute(state, from, to)?.cost ?? null;
}

/** İki karo çiftinin önbellek anahtarı (simetrik). */
export function pairKey(from: Tile, to: Tile): number {
  const ia = from.y * mapSize() + from.x;
  const ib = to.y * mapSize() + to.x;
  return ia < ib ? ia * mapSize() * mapSize() + ib : ib * mapSize() * mapSize() + ia;
}

/** İki karo arasındaki rota (önbellekli). null = ulaşılamaz. */
export function walkRoute(state: GameState, from: Tile, to: Tile): Route | null {
  const tiles = tileCache(state);
  const key = pairKey(from, to);
  const hit = tiles.get(key);
  if (hit !== undefined) return hit;
  const ia = from.y * mapSize() + from.x;
  const ib = to.y * mapSize() + to.x;
  const [a, b] = ia < ib ? [from, to] : [to, from];
  const grids = layoutGrids(state);
  const r = findRoute(getMap(state), grids, a, b, MAX_EXPANDED, walkGrid(state));
  let route: Route | null = null;
  if (r) {
    let onRoad = 0;
    for (let k = 1; k < r.tiles.length; k++) if (grids.road[r.tiles[k]!] && grids.road[r.tiles[k - 1]!]) onRoad++;
    route = { cost: r.cost, tiles: r.tiles, road: r.tiles.length > 1 ? onRoad / (r.tiles.length - 1) : 0 };
  }
  tiles.set(key, route);
  return route;
}

/** Çift anahtarından rota (patika izi için; anahtar pairKey ile üretilmiş olmalı). */
export function routeOfKey(state: GameState, key: number): Route | null {
  const n2 = mapSize() * mapSize();
  const ia = Math.floor(key / n2);
  const ib = key - ia * n2;
  if (ia < 0 || ib >= n2) return null;
  const s = mapSize();
  return walkRoute(state, { x: ia % s, y: Math.floor(ia / s) }, { x: ib % s, y: Math.floor(ib / s) });
}

const cost = walkCost;

/** İki bina (ya da meydan) arasındaki yürüme mesafesi. null = ulaşılamaz. */
function distanceBetween(state: GameState, from: Building | null, to: Building): number | null {
  const c = cacheFor(state);
  const key = `${from?.id ?? 0}>${to.id}`;
  if (c.pairs.has(key)) return c.pairs.get(key)!;
  const a = from ? door(state, from) : villageCenter(state);
  const b = door(state, to);
  const d = a && b ? cost(state, a, b) : null;
  c.pairs.set(key, d);
  return d;
}

/** Binadan en yakın tamamlanmış depoya yürüme mesafesi. Depo yoksa ya da ulaşılamazsa null. */
export function storageDistance(state: GameState, b: Building): number | null {
  const c = cacheFor(state);
  if (c.storage.has(b.id)) return c.storage.get(b.id)!;
  const from = door(state, b);
  let best: number | null = null;
  if (from) {
    // Kuş uçuşu en yakın 3 depo denenir (A* pahalı).
    const stores = state.buildings
      .filter((s) => s.complete && BUILDINGS[s.type].storage)
      .map((s) => ({ s, t: door(state, s) }))
      .filter((x): x is { s: Building; t: Tile } => x.t !== null)
      .sort((p, q) => Math.hypot(p.t.x - from.x, p.t.y - from.y) - Math.hypot(q.t.x - from.x, q.t.y - from.y) || p.s.id - q.s.id)
      .slice(0, 3);
    for (const { t } of stores) {
      const d = cost(state, from, t);
      if (d !== null && (best === null || d < best)) best = d;
    }
  }
  c.storage.set(b.id, best);
  return best;
}

function factor(walked: number): number {
  return Math.max(MIN_TRAVEL_FACTOR, 1 - walked / WALK_TILES_PER_DAY);
}

/**
 * Köylünün iş yerindeki verim çarpanı (0 = ulaşamıyor).
 * `home`: oturduğu konut (evsizse null → meydandan yola çıkar).
 */
export function travelFactor(state: GameState, home: Building | null, job: Building): number {
  const commute = distanceBetween(state, home, job);
  if (commute === null) return 0;
  const jobId = BUILDINGS[job.type].job;
  const trips = jobId ? JOBS[jobId].storageTrips : 0;
  let walked = 2 * commute;
  if (trips > 0) {
    const d = storageDistance(state, job);
    if (d === null) return 0;
    walked += 2 * trips * d;
  }
  return factor(walked);
}

/** Köylünün oturduğu konut binası. */
export function homeOf(state: GameState, c: Citizen, byId?: Map<number, Building>): Building | null {
  if (c.householdId === null) return null;
  const h = state.households.find((x) => x.id === c.householdId);
  if (!h || h.homeId === null) return null;
  return (byId ? byId.get(h.homeId) : state.buildings.find((b) => b.id === h.homeId)) ?? null;
}

/**
 * İş yeri kartındaki "ev yolları" (M11 aşama 3): binada çalışan her köylünün evinden işe
 * yürüdüğü rota (karo dizinleri). Evi olmayan ya da ulaşamayan köylü atlanır.
 */
export function commuteRoutes(state: GameState, b: Building): Int32Array[] {
  const map = getMap(state);
  const grids = layoutGrids(state);
  const work = doorTile(b, map, grids);
  if (!work) return [];
  const byId = new Map(state.buildings.map((x) => [x.id, x]));
  const seen = new Set<number>();
  const routes: Int32Array[] = [];
  for (const c of state.citizens) {
    if (c.jobBuildingId !== b.id) continue;
    const home = homeOf(state, c, byId);
    if (!home || seen.has(home.id)) continue;
    seen.add(home.id);
    const door = doorTile(home, map, grids);
    const r = door ? walkRoute(state, door, work) : null;
    if (r && r.tiles.length > 1) routes.push(r.tiles);
  }
  return routes;
}
