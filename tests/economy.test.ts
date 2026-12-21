import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY, TICKS_PER_MONTH } from '../src/data/calendar';
import { FOODS } from '../src/data/resources';
import { setWorkers } from '../src/sim/commands';
import { createBuilding } from '../src/sim/entities';
import { findSite } from '../src/sim/placement';
import { totalFood } from '../src/sim/queries';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';
import { fieldTiles, yieldPerTile } from '../src/sim/systems/farming';
import { runProduction, type WorkDay } from '../src/sim/systems/production';
import { monthlySpoilage } from '../src/sim/systems/spoilage';

function emptyResources(state: GameState): void {
  for (const k of Object.keys(state.resources) as (keyof GameState['resources'])[]) state.resources[k] = 0;
}

describe('kaynak korunumu (GDD 7.3)', () => {
  it('yakacak kesici kütük olmadan yakacak üretemez', () => {
    const s = createInitialState(1);
    emptyResources(s);
    const splitter = createBuilding(s, 'firewood_splitter', true);
    const day: WorkDay = { month: 0, effort: new Map([[splitter.id, 2]]), laborEffort: 0 };
    s.resources.logs = 50; // depodaki kütük atölyede değil
    runProduction(s, day);
    expect(splitter.pile?.firewood ?? 0).toBe(0);
    expect(s.resources.logs).toBe(50);
  });

  it('kütük azsa yalnızca kütük kadar yakacak üretir (1 kütük → 3 yakacak)', () => {
    const s = createInitialState(1);
    emptyResources(s);
    const splitter = createBuilding(s, 'firewood_splitter', true);
    // M9: girdi atölyenin kendi stoğundan gelir, ürün iş yerindeki yığına gider.
    splitter.input = { logs: 0.5 };
    runProduction(s, { month: 0, effort: new Map([[splitter.id, 2]]), laborEffort: 0 });
    expect(splitter.input.logs ?? 0).toBeCloseTo(0);
    expect(splitter.pile?.firewood ?? 0).toBeCloseTo(1.5);
    expect(s.resources.firewood).toBe(0);
  });

  it('toplayıcılar kışın meyve bulamaz', () => {
    const s = createInitialState(1);
    emptyResources(s);
    const hut = s.buildings.find((b) => b.type === 'gatherer_hut')!;
    runProduction(s, { month: 10, effort: new Map([[hut.id, 3]]), laborEffort: 0 }); // Ocak
    expect(hut.pile?.fruit ?? 0).toBe(0);
  });
});

describe('bozulma (GDD 7.5)', () => {
  it('ambarsız meyve ayda %12, tahıl %1 bozulur', () => {
    const s = createInitialState(1);
    emptyResources(s);
    s.resources.fruit = 100;
    s.resources.wheat = 100;
    monthlySpoilage(s);
    expect(s.resources.fruit).toBeCloseTo(100 * (1 - FOODS.fruit.spoilOpen));
    expect(s.resources.wheat).toBeCloseTo(100 * (1 - FOODS.wheat.spoilOpen));
  });

  it('ambar kapasitesi kadar gıda yarı hızla bozulur, önce çabuk bozulanlar korunur', () => {
    const s = createInitialState(1);
    emptyResources(s);
    createBuilding(s, 'granary', true); // 1500 kapasite
    s.resources.fruit = 1000;
    s.resources.wheat = 1000;
    monthlySpoilage(s);
    expect(s.resources.fruit).toBeCloseTo(1000 * (1 - FOODS.fruit.spoilGranary));
    // Tahılın 500'ü ambarda, 500'ü açıkta.
    expect(s.resources.wheat).toBeCloseTo(1000 - 500 * FOODS.wheat.spoilGranary - 500 * FOODS.wheat.spoilOpen);
  });
});

describe('tarım takvimi (GDD 8)', () => {
  function farmState(farmers: number) {
    const s = createInitialState(7);
    s.weather.cropMultiplier = 1;
    // Diğer işleri kapat ki tüm yetişkinler tarlaya gidebilsin.
    for (const b of s.buildings) b.desiredWorkers = 0;
    const field = createBuilding(s, 'field', true, findSite(s, 'field')!);
    // Hasat sığsın diye ambar.
    for (let i = 0; i < 3; i++) createBuilding(s, 'granary', true, findSite(s, 'granary')!);
    setWorkers(s, field.id, farmers);
    return { s, field };
  }

  it('iki çiftçi kışın tarlayı eker, Eylül–Ekim\'de hasat eder', () => {
    const { s, field } = farmState(2);
    s.tick = 9 * TICKS_PER_MONTH;
    runTicks(s, 3 * TICKS_PER_MONTH);
    expect(field.field!.sownTiles).toBeCloseTo(fieldTiles(field));
    runTicks(s, 6 * TICKS_PER_MONTH - 1); // 31 Ağustos'un son adımı
    expect(field.field!.stage).toBe('growing');
    // Köylüler buğdaydan önce sebze yesin ki hasat ölçümü bozulmasın.
    s.resources.vegetable = 1500;
    // Kilerler sebzeyle dolsun ki aileler buğday taşıyıp yemesin; kilere giden buğday da hasattır (M9 aşama 4).
    for (const h of s.households) h.pantry = { ...h.pantry, wheat: 0, vegetable: 400 };
    const wheat = () => s.resources.wheat + s.households.reduce((n, h) => n + (h.pantry?.wheat ?? 0), 0);
    const before = wheat();
    const expected = fieldTiles(field) * yieldPerTile(s, field);
    runTicks(s, 2 * TICKS_PER_MONTH);
    const harvested = wheat() - before;
    expect(harvested).toBeGreaterThan(expected * 0.95);
    expect(field.field!.stage).toBe('fallow');
    expect(s.stats.cropsLost).toBe(0);
  });

  it('çiftçisiz kalan buğday Kasım\'da çürür', () => {
    const { s, field } = farmState(0);
    field.field!.sownTiles = fieldTiles(field);
    field.field!.stage = 'growing';
    runTicks(s, 9 * TICKS_PER_MONTH + TICKS_PER_DAY);
    expect(s.stats.cropsLost).toBeGreaterThan(0);
  });
});

describe('tüketim', () => {
  it('köy her gün yemek yer; gıda olmadan herkes acıkır', () => {
    const s = createInitialState(3);
    const before = totalFood(s);
    runTicks(s, 10 * TICKS_PER_DAY);
    expect(totalFood(s)).toBeLessThan(before);

    emptyResources(s);
    // Ev kilerleri de boşalsın (M9 aşama 4).
    for (const h of s.households) h.pantry = {};
    for (const c of s.citizens) if (c.agent) c.agent.load = null;
    for (const b of s.buildings) { b.desiredWorkers = 0; b.pile = {}; }
    runTicks(s, 20 * TICKS_PER_DAY);
    for (const c of s.citizens) expect(c.nourishment).toBeLessThan(25);
  });
});
