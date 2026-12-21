import type { ResourceId } from './resources';

/**
 * Tarım (GDD Bölüm 8). Tarla alanını oyuncu çizer (4–12 karo kenar);
 * verim haritadaki toprak verimine ve toprak yorgunluğuna bağlıdır (sim/systems/farming.ts).
 */

export type CropId = 'wheat' | 'vegetable' | 'barley';
export const CROP_IDS: readonly CropId[] = ['wheat', 'vegetable', 'barley'];

export interface CropDef {
  nameKey: string;
  /** Hasatta çıkan ürün (arpa gıda değildir: bira ve hayvan yemi). */
  food: ResourceId;
  /** Normal bir yılda karo başına hasat. */
  yieldPerTile: number;
  /** Bu üründen ekmek için gereken köy kademesi (M6). */
  minTier: number;
}

export const CROPS: Record<CropId, CropDef> = {
  wheat: { nameKey: 'crop.wheat', food: 'wheat', yieldPerTile: 15, minTier: 0 },
  vegetable: { nameKey: 'crop.vegetable', food: 'vegetable', yieldPerTile: 13, minTier: 0 },
  barley: { nameKey: 'crop.barley', food: 'barley', yieldPerTile: 15, minTier: 1 },
};


/** Bir karoyu ekmek / hasat etmek için gereken işçi-günü. */
export const SOW_WORK_PER_TILE = 0.5;
export const HARVEST_WORK_PER_TILE = 1.0;

// Yıl Mart (0) ile başlar. Kış ekimi yıl sınırında silinmez.
const grain = { sow: 9, sprout: 0, ripe: 6, end: 8 };
const greens = { sow: 0, sprout: 1, ripe: 3, end: 6 };
export function cropCalendar(crop: CropId) {
  return crop === 'vegetable' ? greens : grain;
}

export function sowingMonth(crop: CropId, month: number) {
  const { sow, sprout } = cropCalendar(crop);
  return month >= sow && month < (sprout || 12);
}

export function harvestMonth(crop: CropId, month: number) {
  const { ripe, end } = cropCalendar(crop);
  return month >= ripe && month < end;
}
