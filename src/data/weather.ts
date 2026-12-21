/**
 * Yıl karakteri ve hava (GDD Bölüm 3).
 * Yıl karakteri Mart başında belirlenir; sert kış Ağustos başında duyurulur.
 */

export type YearType = 'normal' | 'dry' | 'wet' | 'bountiful';

export const YEAR_TYPES: Record<YearType, { chance: number; cropMultiplier: number; gatherMultiplier: number }> = {
  normal: { chance: 0.62, cropMultiplier: 1, gatherMultiplier: 1 },
  bountiful: { chance: 0.08, cropMultiplier: 1.2, gatherMultiplier: 1.15 },
  dry: { chance: 0.15, cropMultiplier: 0.65, gatherMultiplier: 0.8 },
  wet: { chance: 0.15, cropMultiplier: 0.85, gatherMultiplier: 1 },
};

/** Hasat verimine eklenen rastgele sapma (±). */
export const CROP_VARIANCE = 0.1;

export const HARSH_WINTER_CHANCE = 0.12;
/** Sert kışın duyurulduğu ay (0 = Mart → 5 = Ağustos). */
export const WINTER_FORECAST_MONTH = 5;
