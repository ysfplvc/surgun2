import { describe, expect, it } from 'vitest';
import {
  REAL_SECONDS_PER_DAY_AT_1X,
  TICKS_PER_DAY,
  TICKS_PER_MONTH,
  TICKS_PER_REAL_SECOND_AT_1X,
  TICKS_PER_YEAR,
} from '../src/data/calendar';
import { dateFromTick, ticksToYears, yearsToTicks } from '../src/sim/calendar';
import { createInitialState, FixedStepClock } from '../src/sim/simulation';

describe('takvim', () => {
  it('oyun 1. yılın 1 Mart\'ında başlar', () => {
    const d = dateFromTick(0);
    expect(d).toMatchObject({ year: 1, month: 0, day: 0, season: 'spring' });
  });

  it('GDD Bölüm 3: 1x hızda 1 ay = 60 sn, 1 yıl = 12 dk', () => {
    expect(TICKS_PER_MONTH / TICKS_PER_REAL_SECOND_AT_1X).toBe(60);
    expect(TICKS_PER_YEAR / TICKS_PER_REAL_SECOND_AT_1X).toBe(12 * 60);
    expect(REAL_SECONDS_PER_DAY_AT_1X).toBe(2);
  });

  it('mevsimler doğru aylara düşer', () => {
    const seasonOfMonth = (m: number) => dateFromTick(m * TICKS_PER_MONTH).season;
    expect([0, 1, 2].map(seasonOfMonth)).toEqual(['spring', 'spring', 'spring']);
    expect([3, 4, 5].map(seasonOfMonth)).toEqual(['summer', 'summer', 'summer']);
    expect([6, 7, 8].map(seasonOfMonth)).toEqual(['autumn', 'autumn', 'autumn']);
    expect([9, 10, 11].map(seasonOfMonth)).toEqual(['winter', 'winter', 'winter']);
  });

  it('yıl dönümü doğru hesaplanır', () => {
    expect(dateFromTick(TICKS_PER_YEAR - 1)).toMatchObject({ year: 1, month: 11, day: 29 });
    expect(dateFromTick(TICKS_PER_YEAR)).toMatchObject({ year: 2, month: 0, day: 0 });
    expect(dateFromTick(TICKS_PER_DAY * 31)).toMatchObject({ month: 1, day: 1 });
  });

  it('yaş dönüşümleri tutarlıdır (prototipteki 7,5 kat hızlı yaşlanma hatası olmasın)', () => {
    expect(ticksToYears(TICKS_PER_YEAR)).toBe(1);
    expect(yearsToTicks(30)).toBe(30 * TICKS_PER_YEAR);
  });
});

describe('sabit adımlı saat', () => {
  it('kare hızından bağımsız olarak aynı sayıda adım çalıştırır', () => {
    const fast = createInitialState(1);
    const slow = createInitialState(1);
    const fastClock = new FixedStepClock();
    const slowClock = new FixedStepClock();
    for (let i = 0; i < 600; i++) fastClock.update(fast, 1 / 60, 1); // 10 sn, 60 FPS
    for (let i = 0; i < 100; i++) slowClock.update(slow, 1 / 10, 1); // 10 sn, 10 FPS
    expect(fast.tick).toBe(10 * TICKS_PER_REAL_SECOND_AT_1X);
    expect(slow.tick).toBe(10 * TICKS_PER_REAL_SECOND_AT_1X);
  });

  it('hız çarpanı uygulanır, duraklatmada ilerlemez', () => {
    const s = createInitialState(1);
    const clock = new FixedStepClock();
    clock.update(s, 1, 4);
    expect(s.tick).toBe(4 * TICKS_PER_REAL_SECOND_AT_1X);
    clock.update(s, 1, 0);
    expect(s.tick).toBe(4 * TICKS_PER_REAL_SECOND_AT_1X);
  });
});
