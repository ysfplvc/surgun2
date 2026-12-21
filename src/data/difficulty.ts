import type { BuildingType } from './buildings';
import type { ResourceId } from './resources';

/**
 * Başlangıç ve zorluk seviyeleri (GDD 12.0).
 * 4 sürgün aile: her birinde anne, baba ve iki çocuk.
 */

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface StartSetup {
  nameKey: string;
  /** Başlangıçta hazır duran binalar. Konut tipi ailelerin yerleşeceği yeri belirler. */
  buildings: BuildingType[];
  /** Ailelerin yerleşeceği konut tipi; yoksa aileler açıkta başlar (zor). */
  familyHousing: BuildingType | null;
  resources: Partial<Record<ResourceId, number>>;
  /** Başlangıç işçi dağılımı (bina tipi → işçi sayısı). */
  workers: Partial<Record<BuildingType, number>>;
}

// 16 kişilik başlangıç nüfusunun yıllık gıda ihtiyacı ≈ 1.500.
export const START_SETUPS: Record<Difficulty, StartSetup> = {
  easy: {
    nameKey: 'difficulty.easy',
    buildings: ['town_square', 'granary', 'house', 'house', 'house', 'house', 'gatherer_hut', 'woodcutter_camp', 'field'],
    familyHousing: 'house',
    resources: { wheat: 1800, vegetable: 300, meat: 150, logs: 120, stone: 40, firewood: 120, tools: 12, clothes: 12 },
    workers: { gatherer_hut: 2, woodcutter_camp: 2, field: 2 },
  },
  normal: {
    nameKey: 'difficulty.normal',
    buildings: ['town_square', 'stockpile', 'tent', 'tent', 'tent', 'tent', 'gatherer_hut', 'woodcutter_camp'],
    familyHousing: 'tent',
    resources: { wheat: 1300, vegetable: 150, meat: 100, logs: 80, stone: 20, firewood: 60, tools: 6, clothes: 6 },
    workers: { gatherer_hut: 2, woodcutter_camp: 2 },
  },
  hard: {
    nameKey: 'difficulty.hard',
    buildings: ['town_square'],
    familyHousing: null,
    resources: { wheat: 700, meat: 50, logs: 30, firewood: 20, tools: 2 },
    workers: {},
  },
};

/** Başlangıç aileleri: [baba yaşı, anne yaşı, çocuk yaşları]. */
export const START_FAMILIES: readonly [number, number, number[]][] = [
  [30, 28, [7, 4]],
  [32, 29, [8, 5]],
  [34, 31, [9, 6]],
  [29, 27, [5, 3]],
];
