import { describe, expect, it } from 'vitest';
import { TICKS_PER_MONTH, TICKS_PER_YEAR } from '../src/data/calendar';
import { HISTORY_MONTHS } from '../src/data/economy';
import { FOOD_IDS } from '../src/data/resources';
import { deserialize, serialize } from '../src/save/serialize';
import { setJobWorkers } from '../src/sim/commands';
import { createBuilding } from '../src/sim/entities';
import { activeAlerts, forecast } from '../src/sim/forecast';
import { maxWorkersOf } from '../src/sim/placement';
import { annualFoodNeed } from '../src/sim/queries';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';

/** Haritadan bağımsız, tamamlanmış bir iş binası ekler (yalnızca sayım testleri için). */
function addBuilding(state: GameState, type: 'gatherer_hut' | 'hunter_cabin', x: number): number {
  const b = createBuilding(state, type, true, { x, y: 1, rot: 0 });
  b.desiredWorkers = 0;
  return b.id;
}

describe('M4: geçmiş (grafikler)', () => {
  it('başlangıçta bir örnek, sonra her ay bir örnek; yıllık örnek yılda bir', () => {
    const s = createInitialState(7);
    expect(s.history.monthly).toHaveLength(1);
    expect(s.history.monthly[0]!.population).toBe(s.citizens.length);
    runTicks(s, TICKS_PER_YEAR * 2 + TICKS_PER_MONTH);
    expect(s.history.monthly).toHaveLength(1 + 25);
    expect(s.history.yearly).toHaveLength(3);
  });

  it('aylık geçmiş HISTORY_MONTHS ile sınırlı ve kayıttan sonra da korunur', () => {
    const s = createInitialState(8);
    runTicks(s, TICKS_PER_MONTH * (HISTORY_MONTHS + 5));
    expect(s.history.monthly).toHaveLength(HISTORY_MONTHS);
    const back = deserialize(serialize(s));
    expect(back.history).toEqual(s.history);
  });
});

describe('M4: meslek bazında işçi atama', () => {
  it('artışı en boş binaya, azalışı en kalabalık binaya dağıtır; sınırı aşmaz', () => {
    const s = createInitialState(11);
    s.buildings = s.buildings.filter((b) => b.type !== 'gatherer_hut');
    const a = addBuilding(s, 'gatherer_hut', 1);
    const b = addBuilding(s, 'gatherer_hut', 4);
    const get = (id: number) => s.buildings.find((x) => x.id === id)!.desiredWorkers;
    const max = maxWorkersOf(s.buildings.find((x) => x.id === a)!);

    expect(setJobWorkers(s, 'gatherer_hut', 3).ok).toBe(true);
    expect(get(a) + get(b)).toBe(3);
    expect(Math.abs(get(a) - get(b))).toBeLessThanOrEqual(1);

    setJobWorkers(s, 'gatherer_hut', 999);
    expect(get(a)).toBe(max);
    expect(get(b)).toBe(max);

    setJobWorkers(s, 'gatherer_hut', 1);
    expect(get(a) + get(b)).toBe(1);
    setJobWorkers(s, 'gatherer_hut', -5);
    expect(get(a) + get(b)).toBe(0);
  });

  it('bu türde bina yoksa reddeder', () => {
    const s = createInitialState(12);
    expect(setJobWorkers(s, 'blacksmith', 2).ok).toBe(false);
  });
});

describe('M4: tahminler ve uyarılar', () => {
  it('gıda bitince kritik uyarı, azalınca uyarı verir', () => {
    const s = createInitialState(21);
    for (const id of FOOD_IDS) s.resources[id] = 0;
    for (const h of s.households) h.pantry = {};
    const alerts = activeAlerts(s);
    expect(alerts[0]!.level).toBe('critical');
    expect(alerts.some((a) => a.key === 'alert.foodCritical')).toBe(true);

    const need = forecast(s).foodMonths;
    expect(need).toBe(0);
    // ~4 aylık gıda: kritik değil ama uyarı.
    s.resources.wheat = (annualFoodNeed(s) / 12) * 4;
    const keys = activeAlerts(s).map((a) => a.key);
    expect(keys).toContain('alert.foodLow');
    expect(keys).not.toContain('alert.foodCritical');
  });

  it('aç köylü ve evsiz aile uyarıları', () => {
    const s = createInitialState(22);
    s.citizens[0]!.nourishment = 0;
    s.households[0]!.homeId = null;
    const keys = activeAlerts(s).map((a) => a.key);
    expect(keys).toContain('alert.starving');
    expect(keys).toContain('alert.homeless');
  });

  it('yakacak tahmini: bir kışlık ihtiyaç ve karşılama oranı', () => {
    const s = createInitialState(23);
    s.resources.logs = 0;
    s.resources.firewood = 0;
    const f = forecast(s);
    expect(f.firewoodNeeded).toBeGreaterThan(0);
    expect(f.firewoodCoverage).toBe(0);
    s.resources.firewood = f.firewoodNeeded * 2;
    expect(forecast(s).firewoodCoverage).toBeCloseTo(2);
  });

  it('alet ve emeklilik tahminleri durumla tutarlı', () => {
    const s = createInitialState(24);
    const f = forecast(s);
    const holders = s.citizens.filter((c) => c.jobBuildingId !== null && c.tool > 0).length;
    expect(f.toolHolders).toBe(holders);
    expect(f.toolsExpiring).toBeLessThanOrEqual(holders);
    expect(f.workforce).toBeGreaterThan(0);
  });

  it('tahmin ve uyarılar durumu değiştirmez', () => {
    const s = createInitialState(25);
    runTicks(s, TICKS_PER_MONTH * 3);
    const before = JSON.stringify(s);
    forecast(s);
    activeAlerts(s);
    expect(JSON.stringify(s)).toBe(before);
  });
});
