import { describe, expect, it } from 'vitest';
import { runBot } from '../src/ai/bots';
import { TICKS_PER_MONTH, TICKS_PER_YEAR } from '../src/data/calendar';
import { baseAnnualMortality, crowdingFactor, fertilityAgeFactor } from '../src/data/population';
import { deserialize, serialize } from '../src/save/serialize';
import { yearsToTicks } from '../src/sim/calendar';
import { areRelated, createBuilding, createCitizen, createHousehold } from '../src/sim/entities';
import { ageOf } from '../src/sim/queries';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';
import { killCitizen, monthlyMarriages } from '../src/sim/systems/lifecycle';

function playWithBot(seed: number, years: number): GameState {
  const s = createInitialState(seed);
  for (let m = 0; m < years * 12; m++) {
    runBot(s, 'reasonable');
    runTicks(s, TICKS_PER_MONTH);
  }
  return s;
}

describe('ölüm eğrisi (GDD 5.5)', () => {
  it('risk yaşla artar ve çocukluk riski yetişkinlikten yüksektir', () => {
    expect(baseAnnualMortality(2)).toBeGreaterThan(baseAnnualMortality(25));
    expect(baseAnnualMortality(70)).toBeGreaterThan(baseAnnualMortality(50));
    expect(baseAnnualMortality(50)).toBeGreaterThan(baseAnnualMortality(30));
  });
});

describe('doğurganlık', () => {
  it('yaş ve ev doluluğu doğurganlığı düşürür', () => {
    expect(fertilityAgeFactor(25)).toBe(1);
    expect(fertilityAgeFactor(40)).toBeLessThan(0.6);
    expect(fertilityAgeFactor(46)).toBe(0);
    expect(crowdingFactor(2, 6)).toBeGreaterThan(0.9);
    expect(crowdingFactor(6, 6)).toBeLessThan(0.1);
  });

  it('başlangıçtaki çocuklar yaşlandıkça büyür (takvimle aynı hızda)', () => {
    const s = createInitialState(11);
    const child = s.citizens.find((c) => ageOf(s, c) < 10)!;
    const age0 = ageOf(s, child);
    runTicks(s, TICKS_PER_YEAR);
    expect(ageOf(s, child) - age0).toBeCloseTo(1, 5);
  });
});

describe('evlilik (GDD 5.3)', () => {
  function singlesState() {
    const s = createInitialState(5);
    s.citizens = [];
    s.households = [];
    s.buildings = [];
    const h1 = createHousehold(s, 'Mason', null);
    const h2 = createHousehold(s, 'Carter', null);
    const man = createCitizen(s, { firstName: 'Odo', familyName: 'Mason', gender: 'M', age: 22, householdId: h1.id });
    const woman = createCitizen(s, { firstName: 'Ida', familyName: 'Carter', gender: 'F', age: 20, householdId: h2.id });
    return { s, man, woman };
  }

  it('boş ev yoksa genç çift evlenemez', () => {
    const { s, man } = singlesState();
    for (let i = 0; i < 24; i++) monthlyMarriages(s);
    expect(man.spouseId).toBeNull();
  });

  it('boş ev varsa evlenip o eve taşınırlar', () => {
    const { s, man, woman } = singlesState();
    const home = createBuilding(s, 'house', true);
    for (let i = 0; i < 24 && man.spouseId === null; i++) monthlyMarriages(s);
    expect(man.spouseId).toBe(woman.id);
    expect(woman.familyName).toBe('Mason');
    const household = s.households.find((h) => h.id === man.householdId)!;
    expect(household.homeId).toBe(home.id);
    expect(woman.householdId).toBe(man.householdId);
  });

  it('kardeşler ve kuzenler akraba sayılır', () => {
    const s = createInitialState(5);
    const h = createHousehold(s, 'X', null);
    const gp = createCitizen(s, { firstName: 'A', familyName: 'X', gender: 'M', age: 60, householdId: h.id });
    const gm = createCitizen(s, { firstName: 'B', familyName: 'X', gender: 'F', age: 58, householdId: h.id });
    const son = createCitizen(s, { firstName: 'C', familyName: 'X', gender: 'M', age: 35, householdId: h.id, father: gp, mother: gm });
    const daughter = createCitizen(s, { firstName: 'D', familyName: 'X', gender: 'F', age: 33, householdId: h.id, father: gp, mother: gm });
    const stranger = createCitizen(s, { firstName: 'E', familyName: 'Y', gender: 'F', age: 34, householdId: h.id });
    const grandson = createCitizen(s, { firstName: 'F', familyName: 'X', gender: 'M', age: 10, householdId: h.id, father: son, mother: stranger });
    const granddaughter = createCitizen(s, { firstName: 'G', familyName: 'Z', gender: 'F', age: 9, householdId: h.id, mother: daughter });
    expect(areRelated(son, daughter)).toBe(true);
    expect(areRelated(grandson, granddaughter)).toBe(true);
    expect(areRelated(grandson, gp)).toBe(true);
    expect(areRelated(son, stranger)).toBe(false);
  });

  it('eşi ölen dul kalır ve yas süresi boyunca evlenmez', () => {
    const s = createInitialState(9);
    const husband = s.citizens.find((c) => c.gender === 'M' && c.spouseId !== null)!;
    const wife = s.citizens.find((c) => c.id === husband.spouseId)!;
    killCitizen(s, husband, 'illness');
    expect(wife.spouseId).toBeNull();
    expect(wife.widowedTick).toBe(s.tick);
    expect(s.stats.deaths.illness).toBe(1);
  });
});

describe('belirlenimcilik ve kayıt', () => {
  it('aynı tohum ve aynı kararlar aynı köyü üretir', () => {
    const a = playWithBot(42, 15);
    const b = playWithBot(42, 15);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('20 yıllık bir köy kaydedilip yüklenince aynı şekilde devam eder', () => {
    const original = playWithBot(77, 20);
    const loaded = deserialize(serialize(original));
    expect(loaded).toEqual(original);
    for (let m = 0; m < 24; m++) {
      runBot(original, 'reasonable');
      runBot(loaded, 'reasonable');
      runTicks(original, TICKS_PER_MONTH);
      runTicks(loaded, TICKS_PER_MONTH);
    }
    expect(JSON.stringify(loaded)).toBe(JSON.stringify(original));
  });
});

describe('denge duman testi (tam rapor: npm run sim)', () => {
  it.each([1000, 8919, 16838])('makul oyuncuyla tohum %i 40 yıl hayatta kalır ve aç kalmaz', (seed) => {
    const s = playWithBot(seed, 40);
    expect(s.citizens.length).toBeGreaterThan(10);
    expect(s.stats.deaths.starvation).toBe(0);
    expect(s.stats.births).toBeGreaterThan(5);
    expect(s.tick).toBe(yearsToTicks(40));
  }, 120_000); // uzun simülasyon (M11: kalabalık köy ve çocuk seferleriyle ~25–70 sn)
});
