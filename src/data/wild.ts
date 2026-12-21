import type { ResourceId } from './resources';

/**
 * Haritadaki toplanabilir nesneler (M10 aşama 2, GDD 7.8).
 * Yerleri tohumdan üretilir (sim/wild.ts); toplanan miktar durumda (`GameState.wild`) tutulur.
 * Bitkiler mevsiminde olgunlaşır, toplanan bitki o yıl boş kalır, ertesi yıl yine verir.
 * Taş yığını sınırlıdır: biten yığın kaybolur.
 */
export type WildKind = 'berry' | 'apple' | 'mushroom' | 'herb' | 'stones';
export const WILD_KINDS: readonly WildKind[] = ['berry', 'apple', 'mushroom', 'herb', 'stones'];

export interface WildDef {
  nameKey: string;
  res: ResourceId;
  /** Bir yılda (taşta: toplam) verdiği miktar. Mantarın iki mevsimi bu miktarı paylaşır. */
  amount: number;
  /** Olgun olduğu aylar (0 = Mart … 11 = Şubat). Taşta boş: her zaman. */
  months: readonly number[];
  /**
   * Yer: 'edge' orman kenarındaki çimen (ormana en çok 2 karo), 'forest' orman karosu,
   * 'meadow' ormandan uzak çimen (en az 4 karo).
   */
  where: 'edge' | 'forest' | 'meadow';
  /** Uygun karolarda bulunma olasılığı. */
  density: number;
}

export const WILD: Record<WildKind, WildDef> = {
  // Mevsimler kullanıcı kararı (2026-12-11): böğürtlen yazın (Haziran–Ağustos).
  berry: { nameKey: 'wild.berry', res: 'fruit', amount: 45, months: [3, 4, 5], where: 'edge', density: 0.12 },
  // Yabani meyve ağacı: ilkbahar, yaz ve sonbahar (Mart–Kasım).
  apple: { nameKey: 'wild.apple', res: 'fruit', amount: 90, months: [0, 1, 2, 3, 4, 5, 6, 7, 8], where: 'edge', density: 0.03 },
  // Mantar: yaz ve sonbahar (Haziran–Kasım), ağaç altında. Yeni büyüyen ormanda da çıkar.
  mushroom: { nameKey: 'wild.mushroom', res: 'fruit', amount: 32, months: [3, 4, 5, 6, 7, 8], where: 'forest', density: 0.1 },
  // Şifalı ot: ilkbahar–yaz, çayırda. Şifacı kendisi toplar.
  herb: { nameKey: 'wild.herb', res: 'herbs', amount: 1.2, months: [1, 2, 3, 4, 5], where: 'meadow', density: 0.02 },
  // Taş yığını: madensiz toplanır (topla emriyle).
  stones: { nameKey: 'wild.stones', res: 'stone', amount: 24, months: [], where: 'meadow', density: 0.006 },
};

/**
 * Yıkılan binanın yerinde bitkiler kaç yılda geri gelir (orman gibi zamanla; bir anda
 * ortaya çıkmaz). Toplanan bitki ise ertesi yıl mevsiminde yine verir.
 */
export const WILD_RETURN_YEARS = 3;

/** Toplayıcının bitki aradığı yarıçap (karo). */
export const WILD_GATHER_RADIUS = 12;
/** Şifacının ot aradığı yarıçap (karo). */
export const HERB_RADIUS = 16;
/** Bir ağaç karosundan emirle kesilen kütük (oduncunun LOGS_PER_TREE_TILE'ı ile aynı). */
export const ORDER_LOGS_PER_TREE = 30;
/** Emirde bir seferde yapılan iş (tick): kesme, toplama. */
export const ORDER_WORK_TICKS = { tree: 50, stones: 30, plant: 25 } as const;
/** Emir alanının en büyük kenarı (karo). */
export const ORDER_MAX_SIDE = 24;
