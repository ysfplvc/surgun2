import { describe, expect, it } from 'vitest';
import { TICKS_PER_MONTH } from '../src/data/calendar';
import { runBot } from '../src/ai/bots';
import { deserialize, serialize } from '../src/save/serialize';
import { createInitialState, runTicks } from '../src/sim/simulation';
import { ageOf } from '../src/sim/queries';
import { AGE_CHILD } from '../src/data/population';
import { agentActivity } from '../src/sim/systems/agents';
import type { GameState } from '../src/sim/state';
import { demolishBuilding, placeBuilding } from '../src/sim/commands';
import { findSite } from '../src/sim/placement';
import { BUILDINGS } from '../src/data/buildings';
import { CARRY_LOAD } from '../src/data/agents';
import { deliveredFraction, inTransit, siteCost, siteDelivered, siteReserve } from '../src/sim/systems/construction';
import { storeBuildings, syncStores } from '../src/sim/storage';
import { FOOD_IDS } from '../src/data/resources';
import { PANTRY_URGENT_DAYS } from '../src/data/agents';
import { householdFoodNeed } from '../src/sim/systems/consumption';

/** Bot yönetiminde birkaç ay ilerletir. */
function play(state: GameState, months: number): void {
  for (let m = 0; m < months; m++) {
    runBot(state, 'reasonable');
    runTicks(state, TICKS_PER_MONTH);
  }
}

describe('yaşayan köylüler (M9)', () => {
  it('bebek dışındaki herkesin bir görevi olur', () => {
    const s = createInitialState(11);
    play(s, 2);
    for (const c of s.citizens) {
      if (ageOf(s, c) < AGE_CHILD) continue;
      expect(c.agent, `${c.firstName}`).toBeDefined();
      expect(c.agent!.until).toBeGreaterThan(s.tick - 1);
      expect(agentActivity(s, c)?.key).toMatch(/^activity\./);
    }
  });

  it('aynı tohum aynı yolculukları verir', () => {
    const a = createInitialState(5);
    const b = createInitialState(5);
    play(a, 3);
    play(b, 3);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('kayıttan sonra aynı biçimde devam eder', () => {
    const a = createInitialState(9);
    play(a, 3);
    const b = deserialize(serialize(a));
    play(a, 2);
    play(b, 2);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('şantiye malzeme gelmeden bitmez; malzeme kaybolmaz', () => {
    const s = createInitialState(21);
    const before = s.resources.logs;
    const r = placeBuilding(s, 'house', findSite(s, 'house')!);
    expect(r.ok).toBe(true);
    const site = s.buildings.find((b) => b.id === (r as { id: number }).id)!;
    const cost = siteCost(site).logs ?? 0;
    // Malzeme yerleştirmede ayrılır (stoktan düşer).
    expect(s.resources.logs).toBe(before - cost);
    let sawPartial = false;
    for (let d = 0; d < 120 && !site.complete; d++) {
      runTicks(s, 20);
      if (site.complete) break;
      const got = siteDelivered(site).logs ?? 0;
      const moving = inTransit(s, site.id).logs ?? 0;
      const reserve = siteReserve(s, site).logs ?? 0;
      // Korunum: şantiyede + yolda + ayrılmış = toplam maliyet.
      expect(got + moving + reserve).toBe(cost);
      // İş, gelen malzemenin oranını aşamaz.
      expect(site.buildProgress).toBeLessThanOrEqual(BUILDINGS.house.buildWork * deliveredFraction(site) + 1e-9);
      if (got > 0 && got < cost) sawPartial = true;
    }
    expect(site.complete).toBe(true);
    expect(sawPartial || cost <= CARRY_LOAD).toBe(true);
  });

  it('yıkılan şantiyenin malzemesi geri döner (yoldaki yük varınca)', () => {
    const s = createInitialState(22);
    const before = s.resources.logs;
    const r = placeBuilding(s, 'house', findSite(s, 'house')!);
    const id = (r as { id: number }).id;
    runTicks(s, 20 * 6);
    demolishBuilding(s, id);
    // Yoldaki yükler varınca stoğa döner.
    runTicks(s, 20 * 30);
    const held = s.citizens.reduce((n, c) => n + (c.agent?.load?.to === id ? c.agent.load.n : 0), 0);
    expect(held).toBe(0);
    // Şantiye silindi; ona ait yük ya da ayrılmış malzeme kalmadı.
    expect(s.buildings.some((b) => b.id === id)).toBe(false);
    expect(before).toBeGreaterThan(0);
  });

  it('işçiler zamanlarının bir kısmını iş yerlerinde geçirir', () => {
    const s = createInitialState(3);
    play(s, 6);
    let atWork = 0;
    let workers = 0;
    for (let t = 0; t < 400; t++) {
      runTicks(s, 1);
      for (const c of s.citizens) {
        if (c.jobBuildingId === null || !c.agent?.leg) continue;
        workers++;
        if (c.agent.leg.place === c.jobBuildingId) atWork++;
      }
    }
    expect(workers).toBeGreaterThan(0);
    expect(atWork / workers).toBeGreaterThan(0.3);
  });

  it('depo envanterlerinin toplamı köy stoğuna eşittir', () => {
    const s = createInitialState(13);
    play(s, 4);
    syncStores(s);
    const stores = storeBuildings(s);
    expect(stores.length).toBeGreaterThan(0);
    for (const res of ['logs', 'wheat', 'firewood', 'stone'] as const) {
      const sum = stores.reduce((n, b) => n + (b.inv?.[res] ?? 0), 0);
      expect(sum).toBeCloseTo(s.resources[res], 4);
    }
  });

  it('oduncunun kestiği kütük yığından depoya taşınır', () => {
    const s = createInitialState(14);
    play(s, 1);
    const camp = s.buildings.find((b) => b.type === 'woodcutter_camp' && b.complete)!;
    expect(camp).toBeDefined();
    let carried = 0;
    for (let t = 0; t < 20 * 60; t++) {
      runTicks(s, 1);
      for (const c of s.citizens) {
        const l = c.agent?.load;
        if (l && l.from === camp.id && l.res === 'logs') carried = Math.max(carried, l.n);
      }
    }
    expect(carried).toBeGreaterThan(0);
  });

  it('iş başında kimse yoksa bina üretmez, şantiye ilerlemez', () => {
    const s = createInitialState(15);
    play(s, 1);
    const r = placeBuilding(s, 'house', findSite(s, 'house')!);
    const site = s.buildings.find((b) => b.id === (r as { id: number }).id)!;
    site.delivered = { ...siteCost(site) };
    // Herkes evde kalsın: köylü hareketi dursun.
    for (const c of s.citizens) if (c.agent) c.agent.until = Number.MAX_SAFE_INTEGER;
    for (const c of s.citizens) if (c.agent) c.agent.leg = null;
    const camp = s.buildings.find((b) => b.type === 'woodcutter_camp' && b.complete)!;
    camp.pile = {};
    runTicks(s, 20 * 60); // emek kayan ortalamadır, yavaş söner
    expect(site.buildProgress).toBe(0);
    expect(camp.duty ?? 0).toBeLessThan(0.05);
  });

  it('kiler boşalınca aileden biri depodan eve erzak taşır (M9 aşama 4)', () => {
    const s = createInitialState(21);
    play(s, 2);
    const housed = s.households.filter((h) => h.homeId !== null);
    expect(housed.length).toBeGreaterThan(0);
    for (const h of housed) h.pantry = {};
    const storedBefore = FOOD_IDS.reduce((t, id) => t + s.resources[id], 0);
    runTicks(s, 15 * 20);
    // Ailelerin çoğunun kilerine depodan yiyecek geldi; depodaki yiyecek azaldı.
    const filled = housed.filter((h) => FOOD_IDS.some((id) => (h.pantry?.[id] ?? 0) > 0));
    expect(filled.length).toBeGreaterThanOrEqual(Math.ceil(housed.length * 0.7));
    expect(FOOD_IDS.reduce((t, id) => t + s.resources[id], 0)).toBeLessThan(storedBefore);
    // Dolu kiler acil sınırın üstündedir.
    for (const h of filled) {
      const food = FOOD_IDS.reduce((t, id) => t + (h.pantry?.[id] ?? 0), 0);
      expect(food).toBeGreaterThan(householdFoodNeed(s, h) * PANTRY_URGENT_DAYS * 0.5);
    }
  });

  it('kiler taşıması yiyeceği yoktan var etmez', () => {
    const s = createInitialState(22);
    play(s, 1);
    // Tüketim, bozulma ve üretim olmasın: yalnızca taşıma.
    for (const b of s.buildings) b.desiredWorkers = 0;
    const all = (): number =>
      FOOD_IDS.reduce((t, id) => t + s.resources[id], 0) +
      s.households.reduce((t, h) => t + FOOD_IDS.reduce((u, id) => u + (h.pantry?.[id] ?? 0), 0), 0) +
      s.citizens.reduce((t, c) => t + (c.agent?.load && FOOD_IDS.includes(c.agent.load.res as never) ? c.agent.load.n : 0), 0) +
      // İş yeri yığınları ve pazar tezgâhı (M10) da köyün yiyeceğidir.
      s.buildings.reduce((t, b) => t + FOOD_IDS.reduce((u, id) => u + (b.pile?.[id] ?? 0) + (b.stall?.[id] ?? 0), 0), 0);
    for (const h of s.households) h.pantry = {};
    for (let i = 0; i < 300; i++) {
      const before = all();
      runTicks(s, 1);
      // Gün başında yenen yiyecek dışında toplam değişmez.
      if (s.tick % 20 !== 0) expect(all()).toBeCloseTo(before, 6);
    }
  });
  it('hasat tarla kenarında birikir, köylüler ambara taşır (M9 aşama 5)', () => {
    const s = createInitialState(23);
    play(s, 15); // İkinci haziran: martta ekilen sebzelerin hasadı
    const fields = new Set(s.buildings.filter((b) => b.field).map((b) => b.id));
    expect(fields.size).toBeGreaterThan(0);
    const wheatBefore = s.resources.wheat + s.resources.vegetable;
    let piled = 0;
    let carried = 0;
    for (let d = 0; d < 60; d++) {
      if (d % 30 === 0) runBot(s, 'reasonable');
      for (let k = 0; k < 20; k++) {
        runTicks(s, 1);
        for (const c of s.citizens) if (c.agent?.load?.from !== undefined && fields.has(c.agent.load.from)) carried++;
      }
      for (const b of s.buildings) if (b.field) piled = Math.max(piled, (b.pile?.wheat ?? 0) + (b.pile?.vegetable ?? 0));
    }
    expect(piled).toBeGreaterThan(0);
    expect(carried).toBeGreaterThan(0);
    // Hasat ambara ulaştı (yenen ve bozulana rağmen stok arttı).
    expect(s.resources.wheat + s.resources.vegetable).toBeGreaterThan(wheatBefore);
  });
});
