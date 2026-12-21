import { BUILDINGS } from '../../data/buildings';
import { FOOD_IDS, MATERIAL_IDS } from '../../data/resources';
import {
  FIRE_BURN_DAYS,
  FIRE_DAILY_CHANCE,
  FIRE_NEIGHBOR_DISTANCE,
  FIRE_NEIGHBOR_FACTOR,
  FIRE_PUT_OUT_BUCKETS,
  FIRE_PUT_OUT_WELL,
  FIRE_SPREAD_CHANCE,
  FIRE_WINTER_FACTOR,
} from '../../data/society';
import { afterRemoval } from '../wild';
import { buildingTiles } from '../placement';
import { addLog } from '../log';
import { chance } from '../rng';
import type { Building, GameState } from '../state';
import { storageCapacity } from '../storage';
import { inServiceRange } from './services';

/**
 * Yangın (GDD 16). Ahşap binalar nadiren tutuşur; sık yerleşim riski artırır
 * ve ateş komşulara sıçrayabilir. Köylüler kovayla, yakında kuyu varsa çok
 * daha kolay söndürür. Yanan bina ve (depoysa) içindeki payı yok olur.
 */

export function isFlammable(b: Building): boolean {
  return b.complete && !BUILDINGS[b.type].fireproof;
}

/** Kenar boşluğu (karo) — iki binanın birbirine en yakın noktaları arası. */
function gap(a: Building, b: Building): number {
  const aw = a.rot ? a.h : a.w;
  const ah = a.rot ? a.w : a.h;
  const bw = b.rot ? b.h : b.w;
  const bh = b.rot ? b.w : b.h;
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + aw, b.x + bw));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + ah, b.y + bh));
  return Math.max(dx, dy);
}

const neighborCache = new WeakMap<GameState, { version: number; map: Map<number, number[]> }>();

/** Bina kimliği → yakınındaki tutuşabilir binalar (yerleşim sürümüyle önbellekte). */
function neighbors(state: GameState): Map<number, number[]> {
  const cached = neighborCache.get(state);
  if (cached && cached.version === state.layoutVersion) return cached.map;
  const map = new Map<number, number[]>();
  const list = state.buildings.filter(isFlammable);
  for (const a of list) {
    const ids: number[] = [];
    for (const b of list) if (a !== b && gap(a, b) <= FIRE_NEIGHBOR_DISTANCE) ids.push(b.id);
    map.set(a.id, ids);
  }
  neighborCache.set(state, { version: state.layoutVersion, map });
  return map;
}

/** Yanan binayı yok eder. */
function burnDown(state: GameState, b: Building): void {
  const storage = BUILDINGS[b.type].storage;
  if (storage) {
    // Ortak stoktan bu deponun kapasite payı kadar mal yanar.
    const cap = storageCapacity(state);
    const total = storage.kind === 'food' ? cap.food + cap.general : storage.kind === 'goods' ? cap.goods + cap.general : cap.general + cap.food + cap.goods;
    const share = total > 0 ? Math.min(1, storage.capacity / total) : 0;
    const ids = storage.kind === 'food' ? FOOD_IDS : storage.kind === 'goods' ? MATERIAL_IDS : [...FOOD_IDS, ...MATERIAL_IDS];
    for (const id of ids) state.resources[id] *= 1 - share;
  }
  for (const h of state.households) if (h.homeId === b.id) h.homeId = null;
  for (const c of state.citizens) if (c.jobBuildingId === b.id) c.jobBuildingId = null;
  afterRemoval(state, buildingTiles(b));
  state.buildings = state.buildings.filter((x) => x.id !== b.id);
  state.layoutVersion += 1;
  state.stats.buildingsBurned++;
  addLog(state, 'log.fire.burned', 'bad', { building: BUILDINGS[b.type].nameKey });
}

function ignite(state: GameState, b: Building): void {
  b.burning = FIRE_BURN_DAYS;
  state.stats.fires++;
}

/** Günlük: tutuşma, söndürme, sıçrama, yanıp yıkılma. */
export function dailyFire(state: GameState, cold: number): void {
  const nb = neighbors(state);
  const byId = new Map(state.buildings.map((b) => [b.id, b]));

  // Tutuşma
  const winter = cold > 0 ? FIRE_WINTER_FACTOR : 1;
  for (const b of state.buildings) {
    if (!isFlammable(b) || b.burning > 0) continue;
    const crowd = 1 + FIRE_NEIGHBOR_FACTOR * (nb.get(b.id)?.length ?? 0);
    if (chance(state.rng, FIRE_DAILY_CHANCE * winter * crowd)) {
      ignite(state, b);
      addLog(state, 'log.fire.started', 'bad', { building: BUILDINGS[b.type].nameKey });
    }
  }

  // Yanan binalar
  const burning = state.buildings.filter((b) => b.burning > 0).sort((a, b) => a.id - b.id);
  if (burning.length === 0) return;
  const hands = state.citizens.length > 0;
  const burnedOut: Building[] = [];
  for (const b of burning) {
    const putOut = (hands ? FIRE_PUT_OUT_BUCKETS : 0) + (hands && inServiceRange(state, b, 'well') ? FIRE_PUT_OUT_WELL : 0);
    if (chance(state.rng, putOut)) {
      b.burning = 0;
      addLog(state, 'log.fire.putOut', 'good', { building: BUILDINGS[b.type].nameKey });
      continue;
    }
    for (const id of nb.get(b.id) ?? []) {
      const other = byId.get(id);
      if (other && other.burning === 0 && chance(state.rng, FIRE_SPREAD_CHANCE)) {
        ignite(state, other);
        addLog(state, 'log.fire.spread', 'bad', { building: BUILDINGS[other.type].nameKey });
      }
    }
    b.burning -= 1;
    if (b.burning <= 0) burnedOut.push(b);
  }
  for (const b of burnedOut) burnDown(state, b);
}
