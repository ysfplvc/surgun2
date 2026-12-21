/**
 * Takvim tanımları (GDD Bölüm 3).
 *
 * Oyun yılı Mart ayında başlar: ay indeksi 0 = Mart, 11 = Şubat.
 * Tüm süreler (yaşlanma, gebelik, bozulma, aşınma) bu takvime bağlıdır.
 */

export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;
export const DAYS_PER_YEAR = DAYS_PER_MONTH * MONTHS_PER_YEAR;

/** Simülasyon adımı (tick) sayısı / oyun günü. */
export const TICKS_PER_DAY = 20;
export const TICKS_PER_MONTH = TICKS_PER_DAY * DAYS_PER_MONTH;
export const TICKS_PER_YEAR = TICKS_PER_DAY * DAYS_PER_YEAR;

/** Saat ve animasyonların ortak zaman birimi. Normal oyun bu birimin yarı hızında çalışır. */
export const REAL_SECONDS_PER_DAY_AT_1X = 2;
export const TICKS_PER_REAL_SECOND_AT_1X = TICKS_PER_DAY / REAL_SECONDS_PER_DAY_AT_1X;

/** 1× düğmesinde bir gün 4 saniye sürer. Diğer kademeler eski sürelerini korur. */
export function playbackRate(speed: number): number {
  return speed === 1 ? 0.5 : speed;
}

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

export interface SeasonDef {
  id: SeasonId;
  /** Dil dosyasındaki anahtar. */
  nameKey: string;
  icon: string;
}

export const SEASONS: Record<SeasonId, SeasonDef> = {
  spring: { id: 'spring', nameKey: 'season.spring', icon: '🌱' },
  summer: { id: 'summer', nameKey: 'season.summer', icon: '☀️' },
  autumn: { id: 'autumn', nameKey: 'season.autumn', icon: '🍂' },
  winter: { id: 'winter', nameKey: 'season.winter', icon: '❄️' },
};

export interface MonthDef {
  nameKey: string;
  season: SeasonId;
  /** Soğuk katsayısı 0..1 (yakacak tüketimi ve üşüme için). */
  cold: number;
}

/** İndeks 0 = Mart. */
export const MONTHS: readonly MonthDef[] = [
  { nameKey: 'month.march', season: 'spring', cold: 0.2 },
  { nameKey: 'month.april', season: 'spring', cold: 0 },
  { nameKey: 'month.may', season: 'spring', cold: 0 },
  { nameKey: 'month.june', season: 'summer', cold: 0 },
  { nameKey: 'month.july', season: 'summer', cold: 0 },
  { nameKey: 'month.august', season: 'summer', cold: 0 },
  { nameKey: 'month.september', season: 'autumn', cold: 0 },
  { nameKey: 'month.october', season: 'autumn', cold: 0.2 },
  { nameKey: 'month.november', season: 'autumn', cold: 0.5 },
  { nameKey: 'month.december', season: 'winter', cold: 1 },
  { nameKey: 'month.january', season: 'winter', cold: 1 },
  { nameKey: 'month.february', season: 'winter', cold: 1 },
];
