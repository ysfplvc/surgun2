import {
  MONTHS,
  MONTHS_PER_YEAR,
  TICKS_PER_DAY,
  TICKS_PER_MONTH,
  TICKS_PER_YEAR,
  type MonthDef,
  type SeasonId,
} from '../data/calendar';

export interface GameDate {
  /** 1'den başlar. */
  year: number;
  /** 0 = Mart ... 11 = Şubat. */
  month: number;
  /** 0..29 */
  day: number;
  season: SeasonId;
  /** Ay içindeki ilerleme 0..1 */
  monthProgress: number;
  /** Mevsim içindeki ilerleme 0..1 */
  seasonProgress: number;
}

export function monthDef(month: number): MonthDef {
  const def = MONTHS[((month % MONTHS_PER_YEAR) + MONTHS_PER_YEAR) % MONTHS_PER_YEAR];
  if (!def) throw new Error(`Geçersiz ay indeksi: ${month}`);
  return def;
}

/** Tick sayısından takvim tarihini hesaplar. Takvim durumu ayrıca saklanmaz. */
export function dateFromTick(tick: number): GameDate {
  const year = Math.floor(tick / TICKS_PER_YEAR) + 1;
  const inYear = tick % TICKS_PER_YEAR;
  const month = Math.floor(inYear / TICKS_PER_MONTH);
  const inMonth = inYear % TICKS_PER_MONTH;
  const day = Math.floor(inMonth / TICKS_PER_DAY);
  const season = monthDef(month).season;
  // Her mevsim 3 ay sürer ve ay 0'dan (Mart) itibaren üçerli gruplanır.
  const monthInSeason = month % 3;
  return {
    year,
    month,
    day,
    season,
    monthProgress: inMonth / TICKS_PER_MONTH,
    seasonProgress: (monthInSeason * TICKS_PER_MONTH + inMonth) / (3 * TICKS_PER_MONTH),
  };
}

/** Bir günün ilk tick'i mi? (Günlük işlemleri tetiklemek için.) */
export function isDayStart(tick: number): boolean {
  return tick % TICKS_PER_DAY === 0;
}

/** Bir ayın ilk tick'i mi? (Aylık işlemleri tetiklemek için.) */
export function isMonthStart(tick: number): boolean {
  return tick % TICKS_PER_MONTH === 0;
}

/** Yılları tick'e çevirir (ör. yaş hesabı için). */
export function yearsToTicks(years: number): number {
  return Math.round(years * TICKS_PER_YEAR);
}

/** Tick farkını yıla çevirir (ör. doğum tick'inden yaş). */
export function ticksToYears(ticks: number): number {
  return ticks / TICKS_PER_YEAR;
}
