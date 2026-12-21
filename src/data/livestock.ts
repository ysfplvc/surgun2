import type { ResourceId } from './resources';

/**
 * Hayvancılık (GDD 7.2, 7.8, 8): otlakta koyun, inek, tavuk ya da domuz.
 * Hayvanlar tek tek yaşar (2026-12-11): yaşı ve cinsiyeti vardır; ilk hayvanlar tüccardan
 * alınır. Erişkin bir erkek varsa erişkin dişiler ilkbahar ve yazda doğurur; yavrular
 * büyür, hayvanlar yaşlanıp ölür. Otlak dolunca fazlası kesilir (et, post).
 * Kışın her hayvan yem yer (önce arpa, sonra buğday); yem yetmezse sürü küçülür.
 * Ürün, çobanın bakabildiği hayvan sayısıyla sınırlıdır.
 */

export type AnimalId = 'sheep' | 'cow' | 'chicken' | 'pig';
export const ANIMAL_IDS: readonly AnimalId[] = ['sheep', 'cow', 'chicken', 'pig'];

export interface AnimalDef {
  nameKey: string;
  /** Bir otlağın alabileceği hayvan. */
  capacity: number;
  /** Botun tüccardan almaya çalıştığı ilk sürü. */
  initial: number;
  /** Erişkinlik yaşı (ay): doğurur, yavru çizilmez. */
  adultMonths: number;
  /** Ömür (yıl): bu yaşta yaşlılıktan ölür. */
  lifespanYears: number;
  /** Doğum aylarında erişkin dişinin bir ayda doğurma olasılığı. */
  birth: number;
  /** Bir doğumdaki yavru sayısı [en az, en çok]. */
  litter: readonly [number, number];
  /** Tüccardan alım değeri (takas birimi, alış oranından önce). */
  value: number;
  /** Tüccarın bir gelişte getirdiği hayvan [en az, en çok]. */
  merchant: readonly [number, number];
  /** Hayvan başı günlük ürün (bakımı tam ise). */
  produce: Partial<Record<ResourceId, number>>;
  /** Kesilen hayvan başı et ve post. */
  slaughter: Partial<Record<ResourceId, number>>;
  /** Bir çobanın tam bakabildiği hayvan sayısı. */
  perHerder: number;
  /** Soğuk katsayısı 1 olan bir günde hayvan başı yem. */
  fodder: number;
}

export const ANIMALS: Record<AnimalId, AnimalDef> = {
  sheep: { nameKey: 'animal.sheep', capacity: 12, initial: 4, adultMonths: 12, lifespanYears: 10, birth: 0.1, litter: [1, 2], value: 25, merchant: [2, 6], produce: { wool: 0.025 }, slaughter: { meat: 12, hide: 1 }, perHerder: 8, fodder: 0.08 },
  cow: { nameKey: 'animal.cow', capacity: 6, initial: 2, adultMonths: 24, lifespanYears: 15, birth: 0.08, litter: [1, 1], value: 60, merchant: [1, 3], produce: { milk: 0.3 }, slaughter: { meat: 30, hide: 2 }, perHerder: 4, fodder: 0.25 },
  chicken: { nameKey: 'animal.chicken', capacity: 30, initial: 8, adultMonths: 6, lifespanYears: 5, birth: 0.08, litter: [2, 4], value: 3, merchant: [4, 12], produce: { eggs: 0.05 }, slaughter: { meat: 2 }, perHerder: 20, fodder: 0.015 },
  // Domuz (M10): süt ve yün vermez; kesimde çok et ve post. İnekten hızlı ürer, tavuktan çok yem yer.
  pig: { nameKey: 'animal.pig', capacity: 8, initial: 2, adultMonths: 10, lifespanYears: 10, birth: 0.04, litter: [2, 6], value: 20, merchant: [1, 4], produce: {}, slaughter: { meat: 22, hide: 1 }, perHerder: 6, fodder: 0.14 },
};

/** Sürünün doğum ayları (0 = Mart): Mart–Ağustos. */
export const BREEDING_MONTHS: readonly number[] = [0, 1, 2, 3, 4, 5];
/** Yemsiz bir kış ayında sürünün kaybettiği pay (aç kalan oranla çarpılır). */
export const STARVING_HERD_LOSS = 0.2;
/** Yem: önce bunlar, sırayla. */
export const FODDER: readonly ResourceId[] = ['barley', 'wheat'];
/** Kış aylarında otlak başı aylık kurt saldırısı olasılığı ve kaybettirdiği pay. */
export const WOLF_MONTHLY_CHANCE = 0.03;
export const WOLF_LOSS = 0.3;

// ---------- Meyve bahçesi ----------
/** Bahçe kurulduktan kaç ay sonra tam verime ulaşır (fidanlar büyür). */
export const ORCHARD_MATURE_MONTHS = 36;
