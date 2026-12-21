/**
 * Tohumlu, deterministik rastgele sayı üreteci (mulberry32).
 *
 * Simülasyon içinde Math.random() KULLANILMAZ. Tüm rastgelelik buradan gelir
 * ve üreteç durumu GameState içinde saklanır. Böylece:
 *  - aynı tohum + aynı oyuncu kararları = aynı sonuç (denge testi için şart),
 *  - kayıt dosyası yüklendiğinde rastgelelik kaldığı yerden devam eder.
 */
export interface RngState {
  /** 32 bit işaretsiz tamsayı. */
  s: number;
}

export function createRng(seed: number): RngState {
  return { s: seed >>> 0 };
}

/** [0, 1) aralığında sayı döndürür ve durumu ilerletir. */
export function nextFloat(rng: RngState): number {
  rng.s = (rng.s + 0x6d2b79f5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** [min, max] aralığında tamsayı (iki uç dahil). */
export function nextInt(rng: RngState, min: number, max: number): number {
  return min + Math.floor(nextFloat(rng) * (max - min + 1));
}

/** Verilen olasılıkla true döner (0..1). */
export function chance(rng: RngState, probability: number): boolean {
  return nextFloat(rng) < probability;
}

/** Diziden rastgele bir eleman seçer. Dizi boşsa undefined. */
export function pick<T>(rng: RngState, items: readonly T[]): T | undefined {
  if (items.length === 0) return undefined;
  return items[Math.floor(nextFloat(rng) * items.length)];
}

/**
 * Durumsuz, deterministik [0, 1) sayı: aynı girdiler hep aynı sonucu verir.
 * Üreteç durumunu ilerletmez; köylü hareketi gibi sık ve sonucu etkilemeyen
 * seçimler için (GameState.rng sırası bozulmasın diye).
 */
export function hashFloat(a: number, b: number, c = 0, d = 0): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (b + 0x632be5ab), 0xc2b2ae35);
  h = Math.imul(h ^ (c + 0x165667b1), 0x27d4eb2f);
  h = Math.imul(h ^ (d + 0x7f4a7c15), 0x85ebca6b);
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
