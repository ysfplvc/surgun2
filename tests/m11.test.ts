import { describe, expect, it } from 'vitest';
import { DEPOSIT } from '../src/data/economy';
import { paintField, placeBuilding } from '../src/sim/commands';
import { depositLeft, extractDeposit } from '../src/sim/deposits';
import { createBuilding } from '../src/sim/entities';
import { findSite, buildingRect, buildingTiles, layoutGrids, placementProblem } from '../src/sim/placement';
import { getMap, tileIndex } from '../src/sim/map';
import { findBuilding } from '../src/sim/queries';
import { createInitialState } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';
import { fieldTiles } from '../src/sim/systems/farming';
import { assignWorkers, commuteOf } from '../src/sim/systems/workforce';
import { TERRAIN } from '../src/data/map';

/** Boş (bina, yol, su, kaya olmayan) w×h bir alanın sol üst köşesi. */
function openArea(s: GameState, w: number, h: number) {
  const site = findSite(s, 'field', { size: { w, h }, margin: 3 })!;
  return { x: site.x, y: site.y };
}

describe('modüler tarla (M11 aşama 3)', () => {
  it('tarla çizilir, dikdörtgeni bozmayan ek ona katılır, silinen karolar çıkar', () => {
    const s = createInitialState(11);
    s.resources.logs = 100;
    const o = openArea(s, 12, 12);
    const r = paintField(s, o, { x: o.x + 3, y: o.y + 3 }, false);
    expect(r.ok).toBe(true);
    const id = (r as { id: number }).id;
    const f = findBuilding(s, id)!;
    f.complete = true;
    expect(fieldTiles(f)).toBe(16);
    expect(f.mask).toBeUndefined();

    // Sağ kenarın tamamına 2 sütun ekle: 6×4 dikdörtgen, aynı tarla.
    const r2 = paintField(s, { x: o.x + 4, y: o.y }, { x: o.x + 5, y: o.y + 3 }, false);
    expect((r2 as { id: number }).id).toBe(id);
    expect(fieldTiles(f)).toBe(24);
    expect(f.mask).toBeUndefined();
    expect(layoutGrids(s).occupancy[tileIndex(o.x + 5, o.y + 3)]).toBe(id);

    // Köşeden parça silmek L biçimi bırakırdı: izin yok.
    expect(paintField(s, { x: o.x + 4, y: o.y }, { x: o.x + 5, y: o.y + 1 }, true).ok).toBe(false);
    // Sütunları tam silmek serbest.
    expect(paintField(s, { x: o.x + 4, y: o.y }, { x: o.x + 5, y: o.y + 3 }, true).ok).toBe(true);
    expect(fieldTiles(f)).toBe(16);

    // Yanındaki kısa parça L yapmaz, ayrı tarla olur.
    const r3 = paintField(s, { x: o.x + 4, y: o.y }, { x: o.x + 5, y: o.y + 1 }, false);
    expect(r3.ok).toBe(true);
    expect((r3 as { id: number }).id).not.toBe(id);
    expect(fieldTiles(f)).toBe(16);

    // Hepsini silince tarla yıkılır.
    expect(paintField(s, o, { x: o.x + 3, y: o.y + 3 }, true).ok).toBe(true);
    expect(findBuilding(s, id)).toBeUndefined();
  });

  it('yeni tarla en az 2×2 olmalı', () => {
    const s = createInitialState(11);
    s.resources.logs = 100;
    const o = openArea(s, 12, 12);
    expect(paintField(s, o, { x: o.x + 5, y: o.y }, false).ok).toBe(false);
    expect(paintField(s, o, { x: o.x + 1, y: o.y + 1 }, false).ok).toBe(true);
  });

  it('aynı ürün ve evredeki iki tarla aralarına boyanınca birleşir', () => {
    const s = createInitialState(11);
    s.resources.logs = 100;
    const o = openArea(s, 12, 12);
    const a = findBuilding(s, (paintField(s, o, { x: o.x + 3, y: o.y + 3 }, false) as { id: number }).id)!;
    const b = findBuilding(s, (paintField(s, { x: o.x + 5, y: o.y }, { x: o.x + 8, y: o.y + 3 }, false) as { id: number }).id)!;
    a.complete = true;
    b.complete = true;
    a.desiredWorkers = 1;
    b.desiredWorkers = 1;
    const r = paintField(s, { x: o.x + 4, y: o.y }, { x: o.x + 4, y: o.y + 3 }, false);
    expect(r.ok).toBe(true);
    const merged = s.buildings.filter((x) => x.type === 'field');
    expect(merged.length).toBe(1);
    expect(fieldTiles(merged[0]!)).toBe(36);
    expect(merged[0]!.desiredWorkers).toBe(2);
  });
});

describe('taş ve maden yatakları (M11 aşama 3)', () => {
  it('taş ocağı kayalığın üstüne kurulur, çimene kurulamaz', () => {
    const s = createInitialState(5);
    const o = openArea(s, 6, 6);
    expect(placementProblem(s, 'quarry', { x: o.x, y: o.y, rot: 0 })).toBe('place.needsStone');
    const site = findSite(s, 'quarry', { maxRadius: 80 });
    expect(site).not.toBeNull();
    const map = getMap(s);
    const q = createBuilding(s, 'quarry', true, site!);
    const under = buildingTiles(q).filter((i) => map.terrain[i] === TERRAIN.rock).length;
    expect(under).toBeGreaterThanOrEqual(DEPOSIT.minRockTiles);
  });

  it('yatak tükenince ocak üretemez ve aynı yere yeni ocak kurulamaz', () => {
    const s = createInitialState(5);
    const site = findSite(s, 'quarry', { maxRadius: 80 })!;
    const q = createBuilding(s, 'quarry', true, site);
    const r = buildingRect(q);
    const total = depositLeft(s, r, 'stone');
    expect(total).toBeGreaterThan(DEPOSIT.stonePerTile * DEPOSIT.minRockTiles - 1);
    expect(extractDeposit(s, q, r, 100)).toBeCloseTo(100);
    expect(depositLeft(s, r, 'stone')).toBeCloseTo(total - 100);
    expect(extractDeposit(s, q, r, total * 2)).toBeCloseTo(total - 100);
    expect(extractDeposit(s, q, r, 5)).toBe(0);
    s.buildings = s.buildings.filter((b) => b.id !== q.id);
    s.layoutVersion++;
    s.resources.logs = 100;
    const again = placeBuilding(s, 'quarry', site);
    expect(again.ok).toBe(false);
  });
});

describe('ev–iş mesafesi (M11 aşama 3)', () => {
  it('boş işçilerden binaya en yakın oturan seçilir', () => {
    const s = createInitialState(3);
    for (const b of s.buildings) b.desiredWorkers = 0;
    assignWorkers(s);
    const camp = createBuilding(s, 'woodcutter_camp', true, findSite(s, 'woodcutter_camp', { margin: 2 })!);
    camp.desiredWorkers = 1;
    assignWorkers(s);
    const chosen = s.citizens.find((c) => c.jobBuildingId === camp.id)!;
    expect(chosen).toBeDefined();
    const d = commuteOf(s, chosen)!;
    camp.desiredWorkers = 0;
    assignWorkers(s);
    // Hiçbir uygun boş işçi seçilenden belirgin yakın oturmamalı (verim payı hariç).
    for (const c of s.citizens) {
      if (c.jobBuildingId !== null || c.householdId === null) continue;
      c.jobBuildingId = camp.id;
      const other = commuteOf(s, c);
      c.jobBuildingId = null;
      if (other !== null) expect(other).toBeGreaterThanOrEqual(d - 40);
    }
  });
});

describe('ticaret itibarı (M11 aşama 4)', () => {
  it('takas itibarı artırır, fiyatı iyileştirir; itibar aylar içinde söner', async () => {
    const { merchantArrives, applyTrade, monthlyEvents } = await import('../src/sim/systems/events');
    const { reputation, buyValue } = await import('../src/sim/trade');
    const s = createInitialState(9);
    for (const k of Object.keys(s.resources) as (keyof typeof s.resources)[]) s.resources[k] = 0;
    const before = reputation(s);
    const priceBefore = buyValue('tools', 10, s);
    merchantArrives(s);
    s.merchant!.plague = false;
    s.merchant!.stock.tools = 50;
    s.resources.stone = 2000;
    expect(applyTrade(s, { stone: 1000 }, { tools: 10 })).toBeNull();
    const after = reputation(s);
    expect(after).toBeGreaterThan(before + 10);
    expect(s.trade!.imported.tools).toBe(10);
    expect(s.trade!.exported.stone).toBe(1000);
    expect(buyValue('tools', 10, s)).toBeLessThan(priceBefore);
    const rep = s.trade!.rep;
    monthlyEvents(s, 11);
    expect(s.trade!.rep).toBeLessThan(rep);
  });

  it('itibarlı köye tüccar daha çok mal getirir', async () => {
    const { merchantArrives } = await import('../src/sim/systems/events');
    const total = (rep: number) => {
      const s = createInitialState(9);
      for (const k of Object.keys(s.resources) as (keyof typeof s.resources)[]) s.resources[k] = 0;
      s.trade = { rep, volume: 0, imported: {}, exported: {} };
      merchantArrives(s);
      return Object.values(s.merchant!.stock).reduce((a, b) => a + (b ?? 0), 0);
    };
    expect(total(70)).toBeGreaterThan(total(0) * 1.5);
  });
});

describe('bina kartı: işçi seçimi ve üretim geçmişi (M11 aşama 6)', () => {
  it('seçilen köylü işe girer, otomatik atama onu çıkarmaz, takasa girmez', async () => {
    const { assignCitizen, releaseCitizen } = await import('../src/sim/commands');
    const { monthlyCommute, workerCandidates } = await import('../src/sim/systems/workforce');
    const s = createInitialState(3);
    const camp = createBuilding(s, 'woodcutter_camp', true, findSite(s, 'woodcutter_camp', { margin: 2 })!);
    assignWorkers(s);
    const list = workerCandidates(s, camp);
    expect(list.length).toBeGreaterThan(1);
    // Adaylar eve yakınlığa göre sıralı; en uzaktakini seç.
    const far = list[list.length - 1]!.citizen;
    expect(assignCitizen(s, far.id, camp.id).ok).toBe(true);
    expect(far.jobBuildingId).toBe(camp.id);
    expect(far.pinned).toBe(true);
    expect(camp.desiredWorkers).toBeGreaterThanOrEqual(1);
    camp.desiredWorkers = 1;
    assignWorkers(s);
    monthlyCommute(s);
    expect(far.jobBuildingId).toBe(camp.id);
    // Çıkarınca istenen sayı azalır, yerine kimse gelmez.
    expect(releaseCitizen(s, far.id).ok).toBe(true);
    assignWorkers(s);
    expect(far.jobBuildingId).toBeNull();
    expect(far.pinned).toBeUndefined();
    expect(s.citizens.filter((c) => c.jobBuildingId === camp.id).length).toBe(0);
  });

  it('üretim yığına konunca ay sonunda geçmişe yazılır, en çok 12 ay tutulur', async () => {
    const { toPile, monthlyOutputLog } = await import('../src/sim/systems/production');
    const s = createInitialState(3);
    const camp = createBuilding(s, 'woodcutter_camp', true, findSite(s, 'woodcutter_camp', { margin: 2 })!);
    for (let m = 0; m < 14; m++) {
      toPile(camp, 'logs', m + 1);
      monthlyOutputLog(s);
    }
    expect(camp.madeLog?.length).toBe(12);
    expect(camp.madeLog![11]!.logs).toBe(14);
    expect(camp.made).toBeUndefined();
    expect(JSON.parse(JSON.stringify(s)).buildings.find((b: { id: number }) => b.id === camp.id).madeLog.length).toBe(12);
  });

  it('üretim ağacı: ekmek fırından, un değirmenden gelir; buğday değirmende kullanılır', async () => {
    const { sourcesOf, usesOf } = await import('../src/ui/guide-panel');
    expect(sourcesOf('bread').map((l) => l.building)).toContain('bakery');
    expect(sourcesOf('wheat').map((l) => l.building)).toContain('field');
    expect(sourcesOf('wool').map((l) => l.building)).toContain('pasture');
    expect(usesOf('wheat').map((l) => l.building)).toEqual(expect.arrayContaining(['mill', 'pasture']));
    expect(usesOf('coal').map((l) => l.building)).toContain('smelter');
  });
});
