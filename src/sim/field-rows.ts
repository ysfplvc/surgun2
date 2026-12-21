import { TICKS_PER_DAY, TICKS_PER_MONTH, TICKS_PER_YEAR } from '../data/calendar';
import { RIPE_MONTH } from '../data/crops';
import { buildingTiles } from './placement';
import { mapSize } from './map';
import type { Building } from './state';

// Tarla biçimi değişene kadar ekim, hasat ve yürüyüş aynı sırayı kullanır.
const cache = new WeakMap<Building, { mask: Building['mask']; size: number; x: number; y: number; w: number; h: number; tiles: number[] }>();
export function fieldRows(b: Building): readonly number[] {
  const n = mapSize(),
    old = cache.get(b);
  if (old && old.size === n && old.mask === b.mask && old.x === b.x && old.y === b.y && old.w === b.w && old.h === b.h) return old.tiles;
  const tiles = [...buildingTiles(b)].sort((a, b) => a - b);
  // Girintili tarlada yeni sıraya önceki bitişe en yakın uçtan başla.
  for (let i = 0; i < tiles.length; ) {
    const row = Math.floor(tiles[i]! / n);
    let end = i;
    while (end + 1 < tiles.length && Math.floor(tiles[end + 1]! / n) === row) end++;
    if (i && tiles[i - 1]! % n > ((tiles[i]! % n) + (tiles[end]! % n)) * 0.5) {
      for (let l = i, h = end; l < h; l++, h--) [tiles[l], tiles[h]] = [tiles[h]!, tiles[l]!];
    }
    i = end + 1;
  }
  cache.set(b, { mask: b.mask, size: n, x: b.x, y: b.y, w: b.w, h: b.h, tiles });
  return tiles;
}

export function fieldIndex(b: Building): number {
  const f = b.field!;
  return Math.floor(f.stage === 'ripe' ? f.harvestedTiles : f.sownTiles);
}

/** Eylül başında tarlanın öteki ucunda kalmamak için son vardiyada ilk sıraya dön. */
export function beforeHarvest(tick: number) {
  const remaining = RIPE_MONTH * TICKS_PER_MONTH - (tick % TICKS_PER_YEAR);
  return remaining > 0 && remaining <= 6 * TICKS_PER_DAY;
}
