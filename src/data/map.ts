/**
 * Harita üretimi ayarları (GDD Bölüm 4).
 * 1 karo ≈ 2 m. Oynanan arazi düzdür; çevredeki tepeler ve dağlar yalnızca görseldir.
 */

/**
 * Haritanın bir kenarındaki karo sayısı, harita boyutuna göre (oyun başında seçilir).
 * Büyük harita normalin 1,4 katı kenarlıdır (alanı ~2 kat); göl ve kaya yatağı sayısı alanla artar.
 */
export const MAP_SIZES = { normal: 128, large: 180 } as const;
export type MapSizeId = keyof typeof MAP_SIZES;

/** Karo türleri. Sayısal değerler sim/map.ts'deki Uint8Array'de saklanır. */
export const TERRAIN = {
  grass: 0,
  water: 1,
  /** Kayalık: üzerine bina yapılamaz, yürünemez; taş ocağı yanına kurulur. */
  rock: 2,
} as const;
export type TerrainId = (typeof TERRAIN)[keyof typeof TERRAIN];

export const MAP_GEN = {
  /** Nehrin yarı genişliği (karo). */
  riverHalfWidth: 2.2,
  /** Nehrin kıvrım genliği (karo). */
  riverMeander: 14,
  /** Göl sayısı aralığı. */
  lakes: [1, 2] as const,
  lakeRadius: [5, 9] as const,
  /** Orman gürültüsü bu eşiğin üstündeyse karoda ağaç vardır (0..1). */
  forestThreshold: 0.52,
  /** Kayalık yatak sayısı ve yarıçapı. */
  rockDeposits: [5, 8] as const,
  rockRadius: [2, 4] as const,
  /** Başlangıç noktasının nehre uzaklığı (karo). */
  startRiverDistance: 9,
  /** Başlangıç çevresinde ağaç ve kaya olmayan açıklığın yarıçapı. */
  startClearing: 13,
  /** Başlangıç noktasından bu uzaklıkta en az bir taş yatağı garanti edilir. */
  startRockMaxDistance: 26,
  /** Başlangıca yakın (aynı yakada) demir yatağının uzaklık aralığı ve yarıçapı. */
  oreNearDistance: [20, 32] as const,
  oreRadius: 2.5,
} as const;
