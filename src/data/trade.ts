import type { ResourceId } from './resources';

/**
 * Ticaret (GDD 15): takas. Her malın bir değeri vardır; tüccar köyden aldığı
 * malı değerinin altında sayar, sattığını üstünde. Aynı malı çok satmak
 * fiyatını düşürür (doygunluk) ve fiyat aylar içinde toparlanır.
 */

/** Malın takas değeri (birim başına). */
export const TRADE_VALUE: Record<ResourceId, number> = {
  wheat: 1,
  vegetable: 1,
  fruit: 1.2,
  meat: 1.6,
  fish: 1.5,
  bread: 2,
  logs: 1,
  firewood: 0.8,
  stone: 1.5,
  flour: 1.3,
  iron_ore: 2,
  coal: 1.5,
  iron: 6,
  hide: 2,
  leather: 4,
  tools: 14,
  clothes: 12,
  beer: 3,
  herbs: 5,
  smoked: 2.2,
  milk: 1.2,
  eggs: 1.4,
  cheese: 2.5,
  barley: 1,
  wool: 2.5,
  cloth: 5,
  lumber: 2,
  clay: 0.6,
  bricks: 2,
  // Gümüş: kasaba kademesinin parası; değeri sabittir (oran ve doygunluk uygulanmaz).
  silver: 1,
};

/** Tüccar köyden aldığını değerinin bu oranıyla sayar. */
export const SELL_RATIO = 0.75;
/** Tüccar sattığını değerinin bu katına verir. */
export const BUY_RATIO = 1.25;
/** Doygunluk: köyün sattığı her birim, fiyatı (1 − doygunluk / ölçek) kadar düşürür. */
export const SATURATION_SCALE = 400;
/** Fiyat en fazla bu orana kadar düşer. */
export const MIN_PRICE_FACTOR = 0.25;
/** Doygunluk her ay bu oranda azalır (toparlanma). */
export const SATURATION_MONTHLY_RECOVERY = 0.15;

/** Tüccarların gelebileceği aylar: Nisan, Temmuz, Ekim (0 = Mart). */
export const MERCHANT_MONTHS: readonly number[] = [1, 4, 7];
/** Tüccarın gelme olasılığı (karakol varsa) ve kalış süresi. */
export const MERCHANT_CHANCE = 0.85;
export const MERCHANT_STAY_DAYS = 30;
/** Tüccarın salgın taşıma olasılığı; takas yapılırsa birine bulaşma olasılığı. */
export const MERCHANT_PLAGUE_CHANCE = 0.06;
export const MERCHANT_INFECT_CHANCE = 0.6;

export type MerchantKind = 'smith' | 'grocer' | 'herbalist' | 'builder' | 'clothier';
export const MERCHANT_KINDS: readonly MerchantKind[] = ['smith', 'grocer', 'herbalist', 'builder', 'clothier'];

/** Tüccar türlerinin getirdiği mallar: [en az, en çok] adet. */
export const MERCHANT_GOODS: Record<MerchantKind, Partial<Record<ResourceId, [number, number]>>> = {
  smith: { tools: [10, 25], iron: [10, 30], iron_ore: [20, 60] },
  grocer: { meat: [80, 200], fish: [80, 200], fruit: [60, 160], vegetable: [100, 250] },
  herbalist: { herbs: [30, 80], clothes: [10, 25], leather: [10, 30] },
  builder: { stone: [100, 250], logs: [100, 250], tools: [4, 10], lumber: [20, 60], bricks: [20, 60] },
  // M11 aşama 4: kumaşçı (giysi ve dokuma girdileri).
  clothier: { clothes: [15, 40], cloth: [20, 60], wool: [30, 90], leather: [10, 30] },
};

/** Kasaba kademesinde tüccarlar mal karşılığı gümüş de öder: kesesindeki gümüş [en az, en çok]. */
export const MERCHANT_SILVER: [number, number] = [60, 160];
/** Lordun indirimi: tüccar fiyatları bu oranlarla değişir. */
export const DISCOUNT_BUY_FACTOR = 0.85;
export const DISCOUNT_SELL_FACTOR = 1.1;
/** Lordun gözünden düşen köye (iyilik puanı < 0) tüccar daha az gelir. */
export const MERCHANT_DISFAVOR_FACTOR = 0.5;

// ---------- M11 aşama 4: ticaret itibarı (GDD 15, 22.1) ----------

/**
 * Ticaret itibarı 0–100. İki parçadan oluşur:
 *  - Alışveriş itibarı (`GameState.trade.rep`): her takasın değeri × `perValue` kadar artar,
 *    her ay `monthlyDecay` oranında söner (tüccarla iş yapmayan köy unutulur).
 *  - Zenginlik: depodaki malların takas değeri / `wealthScale` (en çok `wealthMax`).
 * İtibar arttıkça tüccar daha sık gelir, daha çok mal getirir, fiyatlar biraz iyileşir.
 */
export const REPUTATION = {
  perValue: 0.04,
  /** Alışveriş itibarının üst sınırı. */
  tradeMax: 70,
  monthlyDecay: 0.03,
  wealthScale: 400,
  wealthMax: 30,
  /** Tam itibarda tüccarın getirdiği mal çarpanı (1 → 1 + stockBonus). */
  stockBonus: 1,
  /** Tam itibarda alış ve satış fiyatı bu oranda iyileşir. */
  priceBonus: 0.12,
  /** Ek ziyaret ayları (0 = Mart): tam itibarda gelme olasılığı MERCHANT_CHANCE. */
  extraMonths: [2, 5, 8] as readonly number[],
  /** Ek aylar ancak bu itibarın üstünde açılır. */
  extraMinRep: 20,
} as const;
