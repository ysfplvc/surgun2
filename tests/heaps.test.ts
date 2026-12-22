import { expect, it } from 'vitest';
import { TICKS_PER_MONTH } from '../src/data/calendar';
import { createBuilding } from '../src/sim/entities';
import { fieldRows } from '../src/sim/field-rows';
import { addToHeap, HEAP_LOAD, heapsOf, returnToHeap, shrinkHeaps, takeFromHeaps } from '../src/sim/heaps';
import { createInitialState } from '../src/sim/setup';
import { monthlyFarming, workField, yieldPerTile } from '../src/sim/systems/farming';
import { deserialize, serialize } from '../src/save/serialize';
import type { Building } from '../src/sim/state';

const total = (b: Building) => heapsOf(b).reduce((n, h) => n + h.n, 0);

function ripeField(sown = 32) {
  const s = createInitialState(31);
  s.buildings = [];
  const b = createBuilding(s, 'field', true, { x: 10, y: 10, rot: 0, w: 8, h: 4 });
  Object.assign(b.field!, { crop: 'wheat', stage: 'ripe', sownTiles: sown, harvestedTiles: 0 });
  s.tick = 6 * TICKS_PER_MONTH;
  return { s, b };
}

it('biçilen ürün biçildiği karolarda birikir, dolan yük sepet olur', () => {
  const { s, b } = ripeField();
  const rows = fieldRows(b);
  for (let i = 0; i < 2000 && b.field!.stage === 'ripe'; i++) for (const plot of [0, 1]) workField(s, b, 6, 0.1, plot);
  expect(b.field!.stage).toBe('fallow');
  expect(b.pile!.wheat).toBeCloseTo(32 * yieldPerTile(s, b), 0);
  expect(total(b)).toBeCloseTo(b.pile!.wheat!);
  // Kenara taşınmaz: sepetler tarlanın farklı karolarındadır, hiçbiri bir yükü aşmaz.
  expect(new Set(b.heaps!.map((h) => h.tile)).size).toBeGreaterThan(2);
  for (const h of b.heaps!) {
    expect(rows).toContain(h.tile);
    expect(h.n).toBeLessThanOrEqual(HEAP_LOAD + 1e-6);
    expect(h.full).toBe(true);
  }
});

it('taşıma önce gidilen sepeti boşaltır, kalan toplam yığınla aynıdır', () => {
  const { b } = ripeField();
  const rows = fieldRows(b);
  b.pile = { wheat: 200 };
  addToHeap(b, 'wheat', 80, 0, rows[3]!, 0);
  addToHeap(b, 'wheat', 80, 1, rows[20]!, 0);
  addToHeap(b, 'wheat', 40, 0, rows[6]!, 4);
  takeFromHeaps(b, 'wheat', 80, rows[20]!);
  b.pile.wheat = 120;
  expect(b.heaps!.map((h) => h.tile)).toEqual([rows[3], rows[6]]);
  expect(total(b)).toBeCloseTo(120);
});

it('yeri kayıtlı olmayan eski ürün kaybolmaz, kayıt öbekleri ve anızı korur', () => {
  const { s, b } = ripeField();
  b.pile = { wheat: 190 };
  expect(total(b)).toBeCloseTo(190);
  expect(b.heaps).toBeUndefined();
  addToHeap(b, 'wheat', 90, 0, fieldRows(b)[5]!, 0);
  b.field!.stubble = [3, 0];
  const back = deserialize(serialize(s)).buildings[0]!;
  expect(back.heaps).toEqual(b.heaps);
  expect(back.field!.stubble).toEqual([3, 0]);
});

it('hasat bitince anız yalnız ekilmiş karolarda kalır', () => {
  const { s, b } = ripeField(20);
  s.tick = 8 * TICKS_PER_MONTH;
  monthlyFarming(s, 8);
  expect(b.field!.stage).toBe('fallow');
  expect(b.field!.stubble!.reduce((a, n) => a + n, 0)).toBeCloseTo(20);
});

it('depo dolunca geri dönen ürün alındığı karodaki sepete konur, bozulma sepetlere de işler', () => {
  const { b } = ripeField();
  const tile = fieldRows(b)[9]!;
  b.pile = { wheat: 100 };
  returnToHeap(b, 'wheat', 100, tile);
  expect(b.heaps!.map((h) => [h.tile, h.n])).toEqual([[tile, HEAP_LOAD], [tile, 20]]);
  returnToHeap(b, 'wheat', 30, tile);
  expect(b.heaps!.map((h) => h.n)).toEqual([HEAP_LOAD, 50]);
  shrinkHeaps(b, 'wheat', 0.5);
  expect(b.heaps!.reduce((n, h) => n + h.n, 0)).toBeCloseTo(65);
});
