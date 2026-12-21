import { describe, expect, it } from 'vitest';
import { chance, createRng, nextFloat, nextInt } from '../src/sim/rng';

describe('rastgele sayı üreteci', () => {
  it('aynı tohum aynı diziyi üretir', () => {
    const a = createRng(1234);
    const b = createRng(1234);
    for (let i = 0; i < 1000; i++) expect(nextFloat(a)).toBe(nextFloat(b));
  });

  it('farklı tohumlar farklı dizi üretir', () => {
    const a = createRng(1);
    const b = createRng(2);
    const sa = Array.from({ length: 10 }, () => nextFloat(a));
    const sb = Array.from({ length: 10 }, () => nextFloat(b));
    expect(sa).not.toEqual(sb);
  });

  it('JSON üzerinden kopyalanan durum kaldığı yerden devam eder', () => {
    const a = createRng(99);
    for (let i = 0; i < 50; i++) nextFloat(a);
    const copy = JSON.parse(JSON.stringify(a));
    expect(nextFloat(copy)).toBe(nextFloat(a));
  });

  it('değerler aralık içinde ve dağılım kabaca düzgün', () => {
    const rng = createRng(7);
    const buckets = new Array<number>(10).fill(0);
    for (let i = 0; i < 100_000; i++) {
      const v = nextFloat(rng);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      buckets[Math.floor(v * 10)]!++;
    }
    for (const count of buckets) expect(count).toBeGreaterThan(9_500);
  });

  it('nextInt iki ucu da kapsar, chance olasılığa uyar', () => {
    const rng = createRng(5);
    const seen = new Set<number>();
    for (let i = 0; i < 1000; i++) seen.add(nextInt(rng, 1, 3));
    expect([...seen].sort()).toEqual([1, 2, 3]);

    let hits = 0;
    for (let i = 0; i < 100_000; i++) if (chance(rng, 0.25)) hits++;
    expect(hits / 100_000).toBeCloseTo(0.25, 2);
  });
});
