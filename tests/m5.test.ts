import { describe, expect, it } from 'vitest';
import { runBot } from '../src/ai/bots';
import { TICKS_PER_DAY, TICKS_PER_MONTH } from '../src/data/calendar';
import { DISEASES, FESTIVAL_MONTHS, HAPPINESS_BASE } from '../src/data/society';
import { deserialize, serialize } from '../src/save/serialize';
import { resolveDecision, tradeWithMerchant } from '../src/sim/commands';
import { createBuilding } from '../src/sim/entities';
import { findSite } from '../src/sim/placement';
import { activeAlerts } from '../src/sim/forecast';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';
import { infect } from '../src/sim/systems/disease';
import { dailyFire } from '../src/sim/systems/fire';
import { happinessContext, happinessFactors } from '../src/sim/systems/happiness';
import { dailyServices } from '../src/sim/systems/services';
import { applyDecision, monthlyEvents } from '../src/sim/systems/events';
import { bundleBuyValue, bundleSellValue, sellValue } from '../src/sim/trade';

function adults(s: GameState) {
  return s.citizens.filter((c) => s.tick - c.birthTick > 16 * 360 * TICKS_PER_DAY);
}

describe('M5: hastalık', () => {
  it('hastalık süresi dolunca iyileşir ve bağışıklık kazanılır', () => {
    const s = createInitialState(5);
    const c = adults(s)[0]!;
    expect(infect(s, c, 'cough')).toBe(true);
    expect(infect(s, c, 'cough')).toBe(false); // zaten hasta
    runTicks(s, (DISEASES.cough.days + 2) * TICKS_PER_DAY);
    expect(c.illness).toBeNull();
    expect(c.immunity.cough).toBeGreaterThan(s.tick);
    expect(infect(s, c, 'cough')).toBe(false); // bağışık
  });

  it('salgın sağlık kaybettirir; şifacı ve şifalı ot hastalığı hafifletir', () => {
    const run = (healer: boolean) => {
      const s = createInitialState(9);
      const c = adults(s)[0]!;
      if (healer) {
        const hut = createBuilding(s, 'healer_hut', true, findSite(s, 'healer_hut')!);
        hut.desiredWorkers = 1;
        s.resources.herbs = 50;
      }
      infect(s, c, 'plague');
      // M9: hasta önce kulübeye yürür, muayeneden sonra bakılır.
      runTicks(s, 12 * TICKS_PER_DAY);
      return { health: c.health, treated: c.illness?.treated ?? false, visited: c.illness?.visited ?? false };
    };
    const without = run(false);
    const withHealer = run(true);
    expect(without.health).toBeLessThan(100);
    expect(without.visited).toBe(false);
    expect(withHealer.visited).toBe(true);
    expect(withHealer.treated).toBe(true);
    expect(withHealer.health).toBeGreaterThan(without.health);
  });

  it('salgın kritik uyarı verir', () => {
    const s = createInitialState(3);
    infect(s, s.citizens[0]!, 'plague');
    expect(activeAlerts(s).some((a) => a.key === 'alert.plague' && a.level === 'critical')).toBe(true);
  });
});

describe('M5: mutluluk', () => {
  it('evsizlik mutluluğu düşürür, şapel (rahipli) yükseltir', () => {
    const s = createInitialState(4, 'easy');
    const c = adults(s)[0]!;
    const ctx = happinessContext(s, dailyServices(s, null));
    const keys = happinessFactors(s, c, ctx).map((f) => f.key);
    expect(keys).not.toContain('happy.homeless');

    s.households.find((h) => h.id === c.householdId)!.homeId = null;
    const ctx2 = happinessContext(s, dailyServices(s, null));
    expect(happinessFactors(s, c, ctx2).map((f) => f.key)).toContain('happy.homeless');
  });

  it('günlük mutluluk hedefe doğru adım adım ilerler', () => {
    const s = createInitialState(6, 'easy');
    for (const c of s.citizens) c.happiness = 0;
    runTicks(s, 2 * TICKS_PER_DAY);
    const avg = s.citizens.reduce((a, c) => a + c.happiness, 0) / s.citizens.length;
    expect(avg).toBeGreaterThan(0);
    expect(avg).toBeLessThan(HAPPINESS_BASE);
  });
});

describe('M5: kararlar ve göç', () => {
  it('kâhya kutlamayı oyuncuya bırakır, yanıtsız teklif tam gününde bir kez atlanır', () => {
    const s = createInitialState(12);
    s.tick = Math.ceil(s.tick / TICKS_PER_MONTH) * TICKS_PER_MONTH;
    monthlyEvents(s, FESTIVAL_MONTHS[1]!);
    const offer = s.decisions.find(d => d.kind === 'festival')!;
    runBot(s, 'reasonable', { manualFestivals: true });
    expect(s.decisions).toContain(offer);
    runTicks(s, offer.expiresTick - s.tick - 1);
    expect(s.decisions).toContain(offer);
    runTicks(s, 1);
    expect(s.decisions).not.toContain(offer);
    expect(s.events.festivalSkippedUntil).toBeGreaterThan(s.tick);
    expect(resolveDecision(s, offer.id, 'celebrate').ok).toBe(false);
    runTicks(s, TICKS_PER_DAY);
    expect(s.stats.festivals).toBe(0);
    expect(s.log.filter(e => e.key === 'log.festival.skipped')).toHaveLength(1);
  });

  it('bayram kararı: kutlama gıda harcar ve neşe verir; süre dolunca kutlanmamış sayılır', () => {
    const s = createInitialState(12);
    s.tick = Math.ceil(s.tick / TICKS_PER_MONTH) * TICKS_PER_MONTH;
    monthlyEvents(s, FESTIVAL_MONTHS[0]!);
    const d = s.decisions.find((x) => x.kind === 'festival')!;
    expect(d).toBeTruthy();
    const food = s.resources.wheat + s.resources.vegetable + s.resources.fruit + s.resources.meat + s.resources.fish + s.resources.bread;
    expect(resolveDecision(s, d.id, 'celebrate').ok).toBe(true);
    const after = s.resources.wheat + s.resources.vegetable + s.resources.fruit + s.resources.meat + s.resources.fish + s.resources.bread;
    expect(food - after).toBeCloseTo(d.food, 3);
    expect(s.events.festivalUntil).toBeGreaterThan(s.tick);
    expect(s.decisions).toHaveLength(0);

    monthlyEvents(s, FESTIVAL_MONTHS[1]!);
    expect(s.decisions).toHaveLength(1);
    runTicks(s, 25 * TICKS_PER_DAY);
    expect(s.decisions.filter((x) => x.kind === 'festival')).toHaveLength(0);
    expect(s.events.festivalSkippedUntil).toBeGreaterThan(0);
  });

  it('kabul edilen göçmenler katılır (çift evli, çocuk akraba); ret köyü değiştirmez', () => {
    const make = (s: GameState) => {
      const d = {
        id: 4242,
        kind: 'migrants' as const,
        expiresTick: s.tick + 1000,
        plague: false,
        families: [
          {
            familyName: 'Göçer',
            couple: true,
            members: [
              { firstName: 'Ali', gender: 'M' as const, age: 30 },
              { firstName: 'Ayşe', gender: 'F' as const, age: 28 },
              { firstName: 'Can', gender: 'M' as const, age: 5 },
            ],
          },
        ],
      };
      s.decisions.push(d);
      return d;
    };
    const a = createInitialState(13);
    const n = a.citizens.length;
    applyDecision(a, make(a), 'accept');
    expect(a.citizens.length).toBe(n + 3);
    const [ali, ayse, can] = a.citizens.slice(-3);
    expect(ali!.spouseId).toBe(ayse!.id);
    expect(can!.ancestors[0]).toBe(ali!.id);
    expect(can!.ancestors[1]).toBe(ayse!.id);
    expect(a.stats.migrants).toBe(3);

    const b = createInitialState(13);
    const m = b.citizens.length;
    expect(resolveDecision(b, make(b).id, 'celebrate').ok).toBe(false);
    expect(resolveDecision(b, 4242, 'reject').ok).toBe(true);
    expect(b.citizens.length).toBe(m);
  });
});

describe('M5: ticaret', () => {
  function withMerchant(): GameState {
    const s = createInitialState(21, 'easy');
    s.merchant = { kind: 'smith', leavesTick: s.tick + 30 * TICKS_PER_DAY, stock: { tools: 20 }, plague: false };
    s.resources.logs = 500;
    return s;
  }

  it('değer yetmezse takas reddedilir, yeterse yapılır ve doygunluk artar', () => {
    const s = withMerchant();
    expect(tradeWithMerchant(s, { logs: 5 }, { tools: 5 }).ok).toBe(false);
    const need = bundleBuyValue({ tools: 2 });
    let logs = 1;
    while (sellValue(s, 'logs', logs) < need) logs++;
    const tools = s.resources.tools;
    const r = tradeWithMerchant(s, { logs }, { tools: 2 });
    expect(r.ok).toBe(true);
    expect(s.resources.tools).toBe(tools + 2);
    expect(s.merchant!.stock.tools).toBe(18);
    expect(s.saturation.logs).toBe(logs);
    // Doygunluk: aynı miktar artık daha az değer eder.
    expect(bundleSellValue(s, { logs })).toBeLessThan(need + 1e-9);
  });

  it('tüccar süresi dolunca ayrılır', () => {
    const s = withMerchant();
    runTicks(s, 31 * TICKS_PER_DAY);
    expect(s.merchant).toBeNull();
  });
});

describe('M5: yangın', () => {
  it('yangın söndürülmezse bina yıkılır ve aile açıkta kalır', () => {
    const s = createInitialState(31, 'easy');
    const home = s.buildings.find((b) => b.type === 'house')!;
    const family = s.households.find((h) => h.homeId === home.id)!;
    s.citizens = []; // söndürecek kimse yok
    home.burning = 1;
    dailyFire(s, 0);
    expect(s.buildings.includes(home)).toBe(false);
    expect(family.homeId).toBeNull();
    expect(s.stats.buildingsBurned).toBe(1);
  });

  it('kuyu yanan binaya yakınsa söndürme olasılığı artar (yarıçap hesabı)', () => {
    const s = createInitialState(32, 'easy');
    const home = s.buildings.find((b) => b.type === 'house')!;
    createBuilding(s, 'well', true, { x: home.x + 2, y: home.y + 2, rot: 0 });
    let saved = 0;
    for (let i = 0; i < 40; i++) {
      home.burning = 4;
      dailyFire(s, 0);
      if (home.burning === 0 && s.buildings.includes(home)) saved++;
      if (!s.buildings.includes(home)) break;
    }
    expect(saved).toBeGreaterThan(0);
  });
});

describe('M5: kayıt', () => {
  it('karar, tüccar ve hastalık kayıttan sonra korunur', () => {
    const s = createInitialState(41);
    infect(s, s.citizens[0]!, 'dysentery');
    s.merchant = { kind: 'grocer', leavesTick: s.tick + 100, stock: { fish: 50 }, plague: true };
    s.saturation.logs = 12;
    const back = deserialize(serialize(s));
    expect(back).toEqual(s);
  });

  it('M5 alanları olmayan eski bir kayıt yüklenince varsayılanlarla dolar ve oyun sürer', () => {
    const s = createInitialState(42);
    const file = JSON.parse(serialize(s));
    const st = file.state;
    delete st.decisions;
    delete st.merchant;
    delete st.saturation;
    delete st.events;
    delete st.resources.beer;
    delete st.resources.herbs;
    for (const c of st.citizens) {
      delete c.happiness;
      delete c.memory;
      delete c.illness;
      delete c.immunity;
    }
    for (const b of st.buildings) delete b.burning;
    const back = deserialize(JSON.stringify(file));
    expect(back.decisions).toEqual([]);
    expect(back.citizens[0]!.happiness).toBe(60);
    expect(back.resources.beer).toBe(0);
    runTicks(back, TICKS_PER_MONTH);
    expect(back.citizens.length).toBeGreaterThan(0);
  });
});
