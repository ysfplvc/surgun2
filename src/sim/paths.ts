import { PATH_MIN_TRIP, PATH_WEAR } from '../data/agents';
import { TERRAIN } from '../data/map';
import { getMap, mapSize } from './map';
import { layoutGrids } from './placement';
import type { GameState, PathState } from './state';
import { pairKey, routeOfKey, type Route } from './systems/logistics';

/**
 * Patikalar (M10 aşama 4, GDD 7.8). Köylü her yola çıktığında kapı çifti bu ayın
 * kullanımına yazılır (tek sayı; ucuz). Ay başında her çiftin rotası bulunur, karolarına
 * iz eklenir; eski iz `decay` ile söner. İzi yüksek çimen karo patika olur, sönen
 * patika çimene döner. Patika küçük hız kazancı verir (sim/walkgrid.ts, pathfinding.ts).
 */

export function pathState(state: GameState): PathState {
  return (state.paths ??= { use: {}, wear: {}, on: [], rev: 0 });
}

/** Bir yürüyüşü bu ayın izine yazar (rota çapalar arasıdır; kısa yollar iz bırakmaz). */
export function recordWalk(state: GameState, from: { x: number; y: number }, to: { x: number; y: number }, route: Route | null): void {
  if (!route || route.tiles.length <= PATH_MIN_TRIP) return;
  const p = pathState(state);
  const key = pairKey(from, to);
  p.use[key] = (p.use[key] ?? 0) + 1;
}

/** Ay başı: kullanımı ize çevir, izleri söndür, patikaları güncelle. */
export function monthlyPaths(state: GameState): void {
  const p = state.paths;
  if (!p) return;
  const map = getMap(state);
  const grids = layoutGrids(state);
  const wear: Record<number, number> = {};
  for (const k in p.wear) {
    const v = p.wear[k]! * PATH_WEAR.decay;
    if (v >= PATH_WEAR.min) wear[k] = Math.round(v * 10) / 10;
  }
  // Rotalar bu ayın ızgarasıyla bulunur (patikalar henüz değişmedi): sıra deterministik.
  const keys = Object.keys(p.use).map(Number).sort((a, b) => a - b);
  for (const key of keys) {
    const route = routeOfKey(state, key);
    if (!route) continue;
    const n = p.use[key]!;
    for (const i of route.tiles) {
      if (grids.road[i] || grids.occupancy[i] !== 0 || map.terrain[i] !== TERRAIN.grass) continue;
      wear[i] = (wear[i] ?? 0) + n;
    }
  }
  const was = new Set(p.on);
  const on: number[] = [];
  const n2 = mapSize() * mapSize();
  for (const k in wear) {
    const i = Number(k);
    if (i >= n2) continue;
    const w = wear[k]!;
    if (w >= PATH_WEAR.on || (was.has(i) && w >= PATH_WEAR.off)) on.push(i);
  }
  on.sort((a, b) => a - b);
  const changed = on.length !== p.on.length || on.some((v, k) => v !== p.on[k]);
  p.use = {};
  p.wear = wear;
  if (changed) {
    p.on = on;
    p.rev++;
  }
}
