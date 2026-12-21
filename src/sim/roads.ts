import { BRIDGE_COST, MAX_BRIDGE_LENGTH } from '../data/economy';
import { TERRAIN } from '../data/map';
import type { MaterialId } from '../data/resources';
import { getMap, inBounds, tileIndex } from './map';
import { layoutGrids } from './placement';
import type { GameState } from './state';

/**
 * Toprak yol ve köprü planlama (GDD 4, 13). Durumu DEĞİŞTİRMEZ.
 * Yol ücretsiz ve anında açılır; su üstündeki karolar köprüdür ve malzeme ister.
 */

export type RoadProblem = 'road.rock' | 'road.occupied' | 'road.bridgeTooLong' | 'road.endsInWater' | 'road.outOfMap';

export interface RoadPlan {
  /** Yeni yol olacak karolar (zaten yol olanlar hariç). */
  tiles: number[];
  /** Köprü karosu sayısı. */
  bridges: number;
  cost: Partial<Record<MaterialId, number>>;
  problem: RoadProblem | null;
}

/** İki karo arasında L biçimli yol: önce yatay, sonra dikey. */
export function roadLine(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const sx = Math.sign(b.x - a.x);
  const sy = Math.sign(b.y - a.y);
  let x = a.x;
  let y = a.y;
  out.push({ x, y });
  while (x !== b.x) {
    x += sx;
    out.push({ x, y });
  }
  while (y !== b.y) {
    y += sy;
    out.push({ x, y });
  }
  return out;
}

export function bridgeCost(bridges: number): Partial<Record<MaterialId, number>> {
  const cost: Partial<Record<MaterialId, number>> = {};
  for (const [k, v] of Object.entries(BRIDGE_COST) as [MaterialId, number][]) if (bridges > 0) cost[k] = v * bridges;
  return cost;
}

export function planRoad(state: GameState, path: readonly { x: number; y: number }[]): RoadPlan {
  const map = getMap(state);
  const grids = layoutGrids(state);
  const tiles: number[] = [];
  let bridges = 0;
  let run = 0;
  let problem: RoadProblem | null = null;
  for (const p of path) {
    if (!inBounds(p.x, p.y)) {
      problem ??= 'road.outOfMap';
      continue;
    }
    const i = tileIndex(p.x, p.y);
    const terrain = map.terrain[i];
    if (terrain === TERRAIN.rock) problem ??= 'road.rock';
    if (grids.blocking[i] !== 0 || (grids.occupancy[i] !== 0 && terrain !== TERRAIN.water)) problem ??= 'road.occupied';
    if (terrain === TERRAIN.water) {
      run++;
      if (run > MAX_BRIDGE_LENGTH) problem ??= 'road.bridgeTooLong';
    } else run = 0;
    if (grids.road[i] || tiles.includes(i)) continue;
    tiles.push(i);
    if (terrain === TERRAIN.water) bridges++;
  }
  // Köprü karada bitmeli (yarım köprü olmaz).
  const last = path[path.length - 1];
  const first = path[0];
  for (const p of [first, last]) {
    if (p && inBounds(p.x, p.y) && map.terrain[tileIndex(p.x, p.y)] === TERRAIN.water) problem ??= 'road.endsInWater';
  }
  return { tiles, bridges, cost: bridgeCost(bridges), problem };
}
