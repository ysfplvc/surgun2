import { describe, expect, it } from 'vitest';
import { CARRY_LOAD_FOOD, PILE_LOADS } from '../src/data/agents';
import { TICKS_PER_DAY, TICKS_PER_MONTH } from '../src/data/calendar';
import {
  BRIDGE_COST,
  CLOTHES_LIFE_DAYS,
  FIELD_TILES_PER_WORKER,
  LOGS_PER_TREE_TILE,
  MAX_BRIDGE_LENGTH,
  NO_TOOL_EFFICIENCY,
  SOIL_FALLOW_GAIN,
  SOIL_SAME_CROP_LOSS,
  TOOL_LIFE_DAYS,
} from '../src/data/economy';
import { TERRAIN } from '../src/data/map';
import { FOODS } from '../src/data/resources';
import { buildRoad, demolishBuilding, placeBuilding, removeRoad, setWorkers } from '../src/sim/commands';
import { createBuilding } from '../src/sim/entities';
import { getMap, tileIndex } from '../src/sim/map';
import { findPath, pathCost } from '../src/sim/pathfinding';
import { costOf, findSite, layoutGrids, maxWorkersOf, placementProblem } from '../src/sim/placement';
import { planRoad, roadLine } from '../src/sim/roads';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';
import { depositAt, storageUse, store, storeBuildings } from '../src/sim/storage';
import { dailyConsumption } from '../src/sim/systems/consumption';
import { monthlyFarming } from '../src/sim/systems/farming';
import { travelFactor } from '../src/sim/systems/logistics';
import { cutWood, deplete, monthlyNature, naturalFactor, plantTrees } from '../src/sim/systems/nature';
import { runProduction } from '../src/sim/systems/production';
import { equipCitizens, wearOut } from '../src/sim/systems/wear';
import { efficiency } from '../src/sim/systems/workforce';
import { hasSapling, hasTree, nearBuilding } from '../src/sim/trees';

function emptyResources(state: GameState): void {
  for (const k of Object.keys(state.resources) as (keyof GameState['resources'])[]) state.resources[k] = 0;
}

/** Başlangıçtan bir yöne giderek nehri bulur: [son kara, ilk su, karşı kara] x'leri. */
function riverCrossing(s: GameState): { y: number; landBefore: number; landAfter: number } | null {
  const m = getMap(s);
  for (let y = m.start.y - 10; y <= m.start.y + 10; y++) {
    const water = (x: number) => m.terrain[tileIndex(x, y)] === TERRAIN.water;
    const grass = (x: number) => m.terrain[tileIndex(x, y)] === TERRAIN.grass;
    for (const dir of [1, -1]) {
      let x = m.start.x;
      while (x > 2 && x < 125 && !water(x)) x += dir;
      if (!water(x) || !grass(x - dir)) continue;
      const landBefore = x - dir;
      let width = 0;
      while (water(x)) {
        x += dir;
        width++;
      }
      if (width > MAX_BRIDGE_LENGTH || !grass(x)) continue;
      // Yol çizilebilir olmalı (arada bina yok).
      if (planRoad(s, roadLine({ x: landBefore, y }, { x, y })).problem) continue;
      return { y, landBefore, landAfter: x };
    }
  }
  return null;
}

describe('depolama (GDD 7.4)', () => {
  it('depo doluysa ürün giremez; iş yerindeki yığın dolunca üretim durur, stok silinmez', () => {
    const s = createInitialState(1);
    emptyResources(s);
    const cap = storageUse(s).capacity;
    const total = cap.general + cap.food + cap.goods;
    s.resources.wheat = total; // her yer dolu
    const store = storeBuildings(s)[0]!;
    expect(depositAt(s, store, 'fruit', 10)).toBe(0);
    const hut = s.buildings.find((b) => b.type === 'gatherer_hut')!;
    const full = PILE_LOADS * CARRY_LOAD_FOOD;
    hut.pile = { fruit: full };
    runProduction(s, { month: 4, effort: new Map([[hut.id, 3]]), laborEffort: 0 });
    expect(hut.pile.fruit).toBe(full);
    expect(s.resources.fruit).toBe(0);
    expect(s.resources.wheat).toBe(total);
  });

  it('ambar yalnızca gıda, depo yalnızca mal alır; genel alan ikisine de yeter', () => {
    const s = createInitialState(1);
    emptyResources(s);
    createBuilding(s, 'storehouse', true, findSite(s, 'storehouse')!);
    const before = storageUse(s);
    expect(before.roomGoods - before.roomFood).toBe(1500);
    expect(store(s, 'logs', 10_000)).toBe(before.roomGoods);
    expect(storageUse(s).roomFood).toBe(0);
  });
});

describe('aşınma (GDD 7.6)', () => {
  it('aleti biten köylü stoktan yenisini alır; stok yoksa yarı verimle çalışır', () => {
    const s = createInitialState(2);
    const worker = s.citizens.find((c) => c.tool > 0)!;
    const full = efficiency(s, worker);
    worker.tool = 0;
    s.resources.tools = 0;
    expect(efficiency(s, worker)).toBeCloseTo(full * NO_TOOL_EFFICIENCY);
    s.resources.tools = 1;
    equipCitizens(s, [worker]);
    expect(worker.tool).toBe(TOOL_LIFE_DAYS);
    expect(s.resources.tools).toBe(0);
    expect(s.stats.toolsUsed).toBe(1);
    wearOut(s, [worker]);
    expect(worker.tool).toBe(TOOL_LIFE_DAYS - 1);
  });

  it('giysisiz köylü ısınan evde de soğuktan zarar görür', () => {
    const s = createInitialState(3);
    s.resources.firewood = 1000;
    s.resources.clothes = 0;
    const [a, b] = s.citizens.filter((c) => c.householdId !== null);
    a!.clothes = 0;
    b!.clothes = CLOTHES_LIFE_DAYS;
    a!.health = 100;
    b!.health = 100;
    // Ocak ayına git (soğuk), herkes evinde.
    runTicks(s, 10 * TICKS_PER_MONTH + TICKS_PER_DAY);
    a!.clothes = 0;
    a!.health = 100;
    b!.health = 100;
    runTicks(s, 10 * TICKS_PER_DAY);
    expect(a!.health).toBeLessThan(b!.health);
  });
});

describe('orman (GDD 4)', () => {
  it('oduncu ağaçları keser; karo bitince ağaç kalmaz', () => {
    const s = createInitialState(4);
    const camp = s.buildings.find((b) => b.type === 'woodcutter_camp')!;
    const got = cutWood(s, camp, LOGS_PER_TREE_TILE);
    expect(got).toBeCloseTo(LOGS_PER_TREE_TILE);
    const felled = Object.keys(s.trees.felled).map(Number);
    expect(felled.length).toBe(1);
    expect(hasTree(s, getMap(s), layoutGrids(s), felled[0]!)).toBe(false);
  });

  it('ormancı kesilen yere fidan diker; fidan 5 yılda kesilebilir ağaç olur', () => {
    const s = createInitialState(4);
    const camp = s.buildings.find((b) => b.type === 'woodcutter_camp')!;
    cutWood(s, camp, LOGS_PER_TREE_TILE * 3);
    const lodge = createBuilding(s, 'forester_lodge', true, findSite(s, 'forester_lodge', { near: { x: camp.x, y: camp.y } })!);
    for (let i = 0; i < 20; i++) plantTrees(s, lodge, 1);
    const planted = Object.keys(s.trees.planted).map(Number);
    expect(planted.length).toBeGreaterThanOrEqual(3);
    // Önce kesilmiş karolar dikilir; köyün içinde (binaya 2 karodan yakın) dikilmez.
    const grids = layoutGrids(s);
    expect(Object.keys(s.trees.felled).map(Number).every((i) => nearBuilding(s, grids, i))).toBe(true);
    expect(planted.some((i) => nearBuilding(s, grids, i))).toBe(false);
    const tile = planted[0]!;
    expect(hasSapling(s, tile)).toBe(true);
    expect(hasTree(s, getMap(s), layoutGrids(s), tile)).toBe(false);
    s.tick += 5 * 12 * TICKS_PER_MONTH;
    expect(hasTree(s, getMap(s), layoutGrids(s), tile)).toBe(true);
  });
});

describe('av ve balık stoğu', () => {
  it('avlandıkça stok azalır, ay başında toparlanır; az stokta av zorlaşır', () => {
    const s = createInitialState(5);
    const cabin = createBuilding(s, 'hunter_cabin', true, findSite(s, 'hunter_cabin')!);
    expect(naturalFactor(s, cabin)).toBe(1);
    deplete(s, cabin, 100_000);
    const low = cabin.stock;
    expect(naturalFactor(s, cabin)).toBeLessThan(0.1);
    monthlyNature(s);
    expect(cabin.stock).toBeGreaterThan(low);
  });
});

describe('toprak (GDD 8)', () => {
  it('aynı ürün toprağı yorar, nadas dinlendirir', () => {
    const s = createInitialState(6);
    const field = createBuilding(s, 'field', true, findSite(s, 'field')!);
    const f = field.field!;
    f.lastCrop = 'wheat';
    f.crop = 'wheat';
    f.sownTiles = 10;
    monthlyFarming(s, 2);
    expect(f.soil).toBeCloseTo(1 - SOIL_SAME_CROP_LOSS);
    f.stage = 'fallow';
    f.sownTiles = 0;
    monthlyFarming(s, 2);
    expect(f.soil).toBeCloseTo(Math.min(1, 1 - SOIL_SAME_CROP_LOSS + SOIL_FALLOW_GAIN));
    expect(f.lastCrop).toBeNull();
  });

  it('tarla alanı oyuncu çizer: maliyet ve işçi sınırı alanla büyür', () => {
    const s = createInitialState(6);
    const site = findSite(s, 'field', { size: { w: 12, h: 12 } })!;
    expect(site).not.toBeNull();
    expect(costOf('field', site).logs).toBe(9);
    expect(placementProblem(s, 'field', { ...site, w: 1, h: 12 })).toBe('place.fieldSize');
    expect(placementProblem(s, 'field', { ...site, w: 13, h: 4 })).toBe('place.fieldSize');
    s.resources.logs = 100;
    const r = placeBuilding(s, 'field', site);
    expect(r.ok).toBe(true);
    const field = s.buildings.find((b) => b.id === (r as { id: number }).id)!;
    expect(field.w * field.h).toBe(144);
    expect(maxWorkersOf(field)).toBe(Math.ceil(144 / FIELD_TILES_PER_WORKER));
    expect(s.resources.logs).toBe(91);
    demolishBuilding(s, field.id);
    expect(s.resources.logs).toBe(100);
  });
});

describe('ekmek', () => {
  it('ekmek daha doyurucudur: aynı ihtiyaç daha az ekmekle karşılanır', () => {
    const a = createInitialState(8);
    const b = createInitialState(8);
    emptyResources(a);
    emptyResources(b);
    a.resources.wheat = 1000;
    b.resources.bread = 1000;
    dailyConsumption(a, 4);
    dailyConsumption(b, 4);
    const ateWheat = 1000 - a.resources.wheat;
    const ateBread = 1000 - b.resources.bread;
    expect(ateBread * FOODS.bread.nutrition).toBeCloseTo(ateWheat);
  });

  it('fırıncı un ve yakacak olmadan ekmek yapamaz (kaynak korunumu)', () => {
    const s = createInitialState(8);
    emptyResources(s);
    const bakery = createBuilding(s, 'bakery', true, findSite(s, 'bakery')!);
    bakery.input = { flour: 100 };
    runProduction(s, { month: 4, effort: new Map([[bakery.id, 1]]), laborEffort: 0 });
    expect(bakery.pile?.bread ?? 0).toBe(0);
    bakery.input.firewood = 100;
    runProduction(s, { month: 4, effort: new Map([[bakery.id, 1]]), laborEffort: 0 });
    const bread = bakery.pile?.bread ?? 0;
    expect(bread).toBeGreaterThan(0);
    expect((bakery.input.flour ?? 0) + bread).toBeCloseTo(100);
  });
});

describe('yollar ve köprüler (GDD 13)', () => {
  it('toprak yol ücretsizdir ve yürüyüşü hızlandırır', () => {
    const s = createInitialState(9);
    const m = getMap(s);
    const a = { x: m.start.x - 10, y: m.start.y + 6 };
    const b = { x: m.start.x + 10, y: m.start.y + 6 };
    const plan = planRoad(s, roadLine(a, b));
    if (plan.problem) return; // bu tohumda düz yol yok
    const before = pathCost(m, layoutGrids(s), a, b)!;
    const logs = s.resources.logs;
    expect(buildRoad(s, a, b).ok).toBe(true);
    expect(s.resources.logs).toBe(logs);
    const after = pathCost(m, layoutGrids(s), a, b)!;
    expect(after).toBeLessThan(before);
    // Yol üstüne bina kurulamaz.
    expect(placementProblem(s, 'tent', { x: a.x + 3, y: a.y - 1, rot: 0 })).toBe('place.road');
    expect(removeRoad(s, a, b).ok).toBe(true);
    expect(s.roads.length).toBe(0);
  });

  it('köprü nehri geçirir, malzeme ister; yarım köprü kurulamaz', () => {
    for (const seed of [10, 11, 12, 13, 14]) {
      const s = createInitialState(seed);
      const cross = riverCrossing(s);
      if (!cross) continue;
      const m = getMap(s);
      const from = { x: cross.landBefore, y: cross.y };
      const to = { x: cross.landAfter, y: cross.y };
      const half = { x: (from.x + to.x) >> 1, y: cross.y };
      expect(planRoad(s, roadLine(from, half)).problem).toBe('road.endsInWater');

      s.resources.logs = 0;
      expect(buildRoad(s, from, to)).toEqual({ ok: false, reason: 'cmd.notEnoughMaterials' });
      s.resources.logs = 1000;
      s.resources.stone = 1000;
      const width = Math.abs(to.x - from.x) - 1;
      expect(buildRoad(s, from, to).ok).toBe(true);
      expect(s.resources.logs).toBe(1000 - width * BRIDGE_COST.logs!);
      expect(findPath(m, layoutGrids(s), from, to)).not.toBeNull();
      expect(removeRoad(s, from, to).ok).toBe(true);
      expect(s.resources.logs).toBe(1000);
      return;
    }
    throw new Error('köprü kurulacak nehir bulunamadı');
  });
});

describe('lojistik', () => {
  it('uzaktaki iş yerinde verim düşer; ulaşılamayan iş yerinde çalışılamaz', () => {
    const s = createInitialState(9);
    const near = createBuilding(s, 'quarry', true, { x: 0, y: 0, rot: 0 });
    // Yakın: meydanın yanı; uzak: 40 karo ötesi.
    const m = getMap(s);
    const nearSite = findSite(s, 'stockpile')!;
    const farSite = findSite(s, 'stockpile', { near: { x: m.start.x, y: Math.min(120, m.start.y + 40) } })!;
    Object.assign(near, { type: 'tannery', x: nearSite.x, y: nearSite.y, w: 2, h: 2 });
    const far = createBuilding(s, 'tannery', true, farSite);
    const fNear = travelFactor(s, null, near);
    const fFar = travelFactor(s, null, far);
    expect(fNear).toBeGreaterThan(fFar);
    expect(fNear).toBeLessThanOrEqual(1);

    const cross = riverCrossing(s);
    if (!cross) return;
    const across = createBuilding(s, 'tannery', true, { x: cross.landAfter + (cross.landAfter > cross.landBefore ? 2 : -3), y: cross.y - 1, rot: 0 });
    if (placementProblem(s, 'tent', { x: across.x, y: across.y, rot: 0 }) === 'place.water') return;
    expect(travelFactor(s, null, across)).toBe(0);
  });

  it('işçi aletiyle ve yürüyerek çalışır; köy 3 yıl boyunca deterministiktir', () => {
    const a = createInitialState(15);
    const b = createInitialState(15);
    for (const s of [a, b]) {
      const camp = s.buildings.find((x) => x.type === 'woodcutter_camp')!;
      setWorkers(s, camp.id, 3);
      runTicks(s, 3 * 12 * TICKS_PER_MONTH);
    }
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.stats.clothesUsed).toBeGreaterThan(0);
  });
});
