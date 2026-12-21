import { cropCalendar, harvestMonth, sowingMonth } from '../data/crops';
import { FIELD_TILES_PER_WORKER as SIZE } from '../data/economy';
import { buildingTiles } from './placement';
import { mapSize } from './map';
import type { Building, FieldState } from './state';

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

export function plotProgress(f: FieldState, plot: number, harvest: boolean) {
  const counts = harvest ? f.cutByPlot : f.sownByPlot;
  const total = harvest ? f.harvestedTiles : f.sownTiles;
  return counts?.[plot] ?? Math.min(SIZE, Math.max(0, total - plot * SIZE));
}

export function plotLeft(b: Building, plot: number, harvest: boolean) {
  const target = harvest ? plotProgress(b.field!, plot, false) : Math.min(SIZE, fieldRows(b).length - plot * SIZE);
  return target - plotProgress(b.field!, plot, harvest);
}

export function fieldTask(f: FieldState, month: number) {
  if (f.stage === 'fallow' && sowingMonth(f.crop, month)) return 'sow';
  if (f.stage === 'ripe' && (harvestMonth(f.crop, month) || (f.legacyAutumn && month >= 6 && month < 8))) return 'cut';
  if (f.crop === 'vegetable' && f.stage === 'growing' && month >= 1 && month < 3) return 'tend';
  return undefined;
}

export function fieldIndex(b: Building, plot: number) {
  return plot * SIZE + Math.floor(plotProgress(b.field!, plot, b.field!.stage === 'ripe'));
}

export function pileTile(b: Building) {
  const rows = fieldRows(b);
  return rows[0]!;
}
