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

/**
 * Tarım takvimi (ay indeksleri, 0 = Mart):
 *  - Ekim penceresi: Mart–Nisan. Mayıs başında ekilmemiş karolar o yıl boş kalır.
 *  - Ekinler Eylül başında olgunlaşır.
 *  - Hasat penceresi: Eylül–Ekim. Kasım başında hasat edilmemiş ürün çürür.
 */
export const SOW_MONTHS: readonly number[] = [0, 1];
export const GROWTH_START_MONTH = 2;
export const RIPE_MONTH = 6;
export const HARVEST_MONTHS: readonly number[] = [6, 7];
export const ROT_MONTH = 8;
