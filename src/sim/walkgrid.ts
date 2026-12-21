import { OBSTACLE_COST } from '../data/agents';
import { TICKS_PER_MONTH } from '../data/calendar';
import { SAPLING_YEARS } from '../data/economy';
import { yearsToTicks } from './calendar';
import { getMap, mapSize } from './map';
import { layoutGrids, walkKey } from './placement';
import type { GameState } from './state';
import { wildSpots } from './wild';

/**
 * Yürüme maliyeti ızgarası (M10 aşama 4, GDD 7.8): yerleşimin üstüne binen karo maliyetleri.
 *  - `enter`: karoya girmenin maliyet katı (ağaç, çalı: köylü açık yer varsa dolanır).
 *  - `fast`: patika ya da yol karosu (iki karo da öyleyse patika hızıyla yürünür).
 *
 * Ağaçlar ay içinde kesilir; her kesimde yol önbellekleri silinmesin diye ızgara AYIN
 * BAŞINDAKİ ağaçlara göre kurulur (kesim tick'i durumdadır). Böylece kayıttan sonra da
 * aynı ızgara çıkar. Patikalar ayda bir değişir (`paths.rev`). Anahtar değişince
 * (yerleşim, ay, patika) yeniden kurulur; yol maliyeti önbellekleri bu anahtara bağlıdır.
 */
export interface WalkGrid {
  key: string;
  enter: Float32Array;
  fast: Uint8Array;
}

/** 'sim': yürüme süreleri; 'view': ekrandaki yol (engellerden daha çok kaçar). */
export type WalkUse = keyof typeof OBSTACLE_COST;

const SAPLING_TICKS = yearsToTicks(SAPLING_YEARS);
const caches: Record<WalkUse, WeakMap<GameState, WalkGrid>> = { sim: new WeakMap(), view: new WeakMap() };

export function walkGridKey(state: GameState): string {
  return `${walkKey(state)}|${Math.floor(state.tick / TICKS_PER_MONTH)}|${state.paths?.rev ?? 0}`;
}

export function walkGrid(state: GameState, use: WalkUse = 'sim'): WalkGrid {
  const key = walkGridKey(state);
  const cache = caches[use];
  const cost = OBSTACLE_COST[use];
  const hit = cache.get(state);
  if (hit && hit.key === key) return hit;
  const map = getMap(state);
  const grids = layoutGrids(state);
  const n = mapSize() * mapSize();
  const enter = new Float32Array(n).fill(1);
  const fast = new Uint8Array(n);
  const monthStart = Math.floor(state.tick / TICKS_PER_MONTH) * TICKS_PER_MONTH;
  const { felled, planted } = state.trees;
  for (let i = 0; i < n; i++) {
    if (grids.road[i]) {
      fast[i] = 1;
      continue;
    }
    if (grids.occupancy[i] !== 0) {
      enter[i] = cost.building;
      continue;
    }
    // Ay başında burada olgun ağaç var mıydı?
    const p = planted[i];
    let tree: boolean;
    if (p !== undefined) tree = monthStart - p >= SAPLING_TICKS;
    else {
      const f = felled[i];
      tree = map.forest[i] === 1 && (f === undefined || f >= monthStart);
    }
    if (tree && state.trees.cleared?.[i] === undefined) enter[i] = cost.tree;
  }
  // Ormanın içi kenarından pahalı (yalnızca görüntü): köylü birkaç ağacın arasından geçer
  // ama büyük ağaç kümesinin içinden değil, etrafından dolaşır (2026-12-11).
  if (cost.cluster > 0) {
    const size = mapSize();
    const base = enter.slice();
    for (let i = 0; i < n; i++) {
      if (base[i] !== cost.tree) continue;
      const x = i % size;
      const y = (i - x) / size;
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if ((dx || dy) && x + dx >= 0 && y + dy >= 0 && x + dx < size && y + dy < size && base[i + dy * size + dx] === cost.tree) k++;
      }
      enter[i] = cost.tree * (1 + (cost.cluster * k) / 8);
    }
  }
  for (const s of wildSpots(state)) {
    if (grids.occupancy[s.i] !== 0 || grids.road[s.i] || state.trees.cleared?.[s.i] !== undefined) continue;
    if (s.kind === 'berry') enter[s.i] = Math.max(enter[s.i]!, cost.bush);
    else if (s.kind === 'apple') enter[s.i] = Math.max(enter[s.i]!, cost.tree);
  }
  if (state.paths) for (const i of state.paths.on) if (i < n) fast[i] = 1;
  const g: WalkGrid = { key, enter, fast };
  cache.set(state, g);
  return g;
}
