import { describe, expect, it } from 'vitest';
import { runBot } from '../src/ai/bots';
import { BUILDINGS } from '../src/data/buildings';
import { TICKS_PER_MONTH } from '../src/data/calendar';
import { MAP_SIZES, TERRAIN } from '../src/data/map';
import { deserialize, serialize } from '../src/save/serialize';
import { demolishBuilding, placeBuilding } from '../src/sim/commands';
import { generateMap, getMap, tileIndex } from '../src/sim/map';
import { findPath } from '../src/sim/pathfinding';
import { buildingRect, doorTile, findSite, layoutGrids, placementProblem } from '../src/sim/placement';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';

const MAP_SIZE = MAP_SIZES.normal;

function noOverlaps(state: GameState): boolean {
  const seen = new Set<number>();
  for (const b of state.buildings) {
    const r = buildingRect(b);
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const k = tileIndex(x, y);
        if (seen.has(k)) return false;
        seen.add(k);
      }
    }
  }
  return true;
}

describe('harita üretimi (GDD 4)', () => {
  it('aynı tohum aynı haritayı verir, farklı tohum farklı', () => {
    const a = generateMap(42);
    const b = generateMap(42);
    const c = generateMap(43);
    expect(a.terrain).toEqual(b.terrain);
    expect(a.forest).toEqual(b.forest);
    expect(a.start).toEqual(b.start);
    expect(a.terrain).not.toEqual(c.terrain);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('tohum %i: su, orman ve taş var; başlangıç açıklığı boş', (seed) => {
    const m = generateMap(seed * 7919);
    const count = (t: number) => m.terrain.filter((x) => x === t).length;
    expect(count(TERRAIN.water)).toBeGreaterThan(MAP_SIZE * 3);
    expect(count(TERRAIN.rock)).toBeGreaterThan(10);
    expect(m.forest.reduce((s, x) => s + x, 0)).toBeGreaterThan(MAP_SIZE * MAP_SIZE * 0.15);
    const start = tileIndex(m.start.x, m.start.y);
    expect(m.terrain[start]).toBe(TERRAIN.grass);
    expect(m.forest[start]).toBe(0);
    // Başlangıca yakın taş ve su olmalı (taş ocağı ve balıkçı kurulabilsin).
    expect(m.distRock[start]).toBeLessThan(30);
    expect(m.distWater[start]).toBeLessThan(15);
  });

  it('toprak verimi 0–100 aralığında', () => {
    const m = generateMap(99);
    expect(Math.min(...m.fertility)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...m.fertility)).toBeLessThanOrEqual(100);
  });

  it('büyük harita: kenar 1,4 kat, daha çok göl ve kaya; oyun kurulur, kayıttan aynı boyutla döner', () => {
    const big = createInitialState(5, 'normal', MAP_SIZES.large);
    const m = getMap(big);
    expect(m.size).toBe(MAP_SIZES.large);
    expect(m.terrain.length).toBe(MAP_SIZES.large * MAP_SIZES.large);
    expect(m.start.x).toBeGreaterThan(MAP_SIZES.normal / 2);
    expect(noOverlaps(big)).toBe(true);
    for (let k = 0; k < 24; k++) {
      runBot(big, 'reasonable');
      runTicks(big, TICKS_PER_MONTH);
    }
    expect(big.citizens.length).toBeGreaterThan(10);
    const back = deserialize(serialize(big));
    expect(back.mapSize).toBe(MAP_SIZES.large);
    // Ardından normal bir oyun: etkin boyut yeniden 128 olur, aynı tohum aynı harita.
    const small = createInitialState(5, 'normal');
    expect(getMap(small).size).toBe(MAP_SIZES.normal);
    expect(noOverlaps(small)).toBe(true);
    runTicks(small, TICKS_PER_MONTH);
    expect(Array.from(generateMap(5).terrain)).toEqual(Array.from(getMap(small).terrain));
  }, 60_000);

});

describe('bina yerleştirme', () => {
  it('başlangıç binaları haritada, üst üste binmeden yerleşir', () => {
    for (const d of ['easy', 'normal', 'hard'] as const) {
      const s = createInitialState(5, d);
      expect(noOverlaps(s)).toBe(true);
      const m = getMap(s);
      for (const b of s.buildings) {
        const r = buildingRect(b);
        for (let y = r.y; y < r.y + r.h; y++) {
          for (let x = r.x; x < r.x + r.w; x++) expect(m.terrain[tileIndex(x, y)]).toBe(TERRAIN.grass);
        }
      }
    }
  });

  it('dolu yere, suya ve kayaya kurulamaz', () => {
    const s = createInitialState(11);
    const m = getMap(s);
    const square = s.buildings.find((b) => b.type === 'town_square')!;
    expect(placementProblem(s, 'house', { x: square.x, y: square.y, rot: 0 })).toBe('place.occupied');
    const water = m.terrain.findIndex((t) => t === TERRAIN.water);
    expect(placementProblem(s, 'tent', { x: water % MAP_SIZE, y: Math.floor(water / MAP_SIZE), rot: 0 })).toMatch(
      /place\.(water|outOfMap)/,
    );
    const rock = m.terrain.findIndex((t, i) => t === TERRAIN.rock && i % MAP_SIZE > 2 && i > MAP_SIZE * 3);
    expect(placementProblem(s, 'tent', { x: rock % MAP_SIZE, y: Math.floor(rock / MAP_SIZE), rot: 0 })).toBe('place.rock');
    expect(placementProblem(s, 'tent', { x: 0, y: 0, rot: 0 })).toBe('place.outOfMap');
  });

  it('konum şartları: iskele suya, taş ocağı kayaya değmeli', () => {
    const s = createInitialState(12);
    const dock = findSite(s, 'fishing_dock')!;
    expect(dock).not.toBeNull();
    expect(placementProblem(s, 'fishing_dock', dock)).toBeNull();
    // Meydanın yanı nehirden uzaksa iskele kurulamaz.
    const house = findSite(s, 'house')!;
    const problem = placementProblem(s, 'fishing_dock', house);
    if (getMap(s).distWater[tileIndex(house.x, house.y)]! > 4) expect(problem).toBe('place.needsWater');

    const quarry = findSite(s, 'quarry')!;
    expect(quarry).not.toBeNull();
    expect(placementProblem(s, 'quarry', quarry)).toBeNull();
  });

  it('komut: malzeme düşer, aynı yere ikinci bina kurulamaz; yıkınca bitmemiş inşaatın malzemesi döner', () => {
    const s = createInitialState(13);
    const site = findSite(s, 'house')!;
    const logs = s.resources.logs;
    const r = placeBuilding(s, 'house', site);
    expect(r.ok).toBe(true);
    expect(s.resources.logs).toBe(logs - 20);
    expect(placeBuilding(s, 'tent', site)).toEqual({ ok: false, reason: 'place.occupied' });
    expect(placeBuilding(s, 'town_square', findSite(s, 'tent')!)).toEqual({ ok: false, reason: 'cmd.cannotBuild' });
    if (r.ok) demolishBuilding(s, r.id!);
    expect(s.resources.logs).toBe(logs);
  });

  it('yıkılan evdeki aile açıkta kalır ve boş eve taşınır', () => {
    const s = createInitialState(14, 'easy');
    const home = s.buildings.find((b) => b.type === 'house')!;
    const family = s.households.find((h) => h.homeId === home.id)!;
    expect(demolishBuilding(s, home.id).ok).toBe(true);
    expect(family.homeId).toBeNull();
    expect(demolishBuilding(s, s.buildings.find((b) => b.type === 'town_square')!.id).ok).toBe(false);
  });

  it('100 yıllık makul oyunda binalar hiç üst üste binmez', () => {
    const s = createInitialState(3, 'normal');
    for (let m = 0; m < 1200; m++) {
      runBot(s, 'reasonable');
      runTicks(s, TICKS_PER_MONTH);
    }
    expect(s.buildings.length).toBeGreaterThan(15);
    expect(noOverlaps(s)).toBe(true);
  }, 480_000); // uzun simülasyon: köyler kalabalıklaştıkça süre uzadı (M11 aşama 5'te ~260 sn)
});

describe('yol bulma', () => {
  it('evden iş yerine yol bulunur ve yol yalnızca yürünebilir karolardan geçer', () => {
    const s = createInitialState(21);
    const m = getMap(s);
    const grids = layoutGrids(s);
    const blocking = grids.blocking;
    const tent = s.buildings.find((b) => b.type === 'tent')!;
    const hut = s.buildings.find((b) => b.type === 'woodcutter_camp')!;
    const from = doorTile(tent, m, grids)!;
    const to = doorTile(hut, m, grids)!;
    const path = findPath(m, grids, from, to)!;
    expect(path).not.toBeNull();
    expect(path[0]).toEqual(from);
    expect(path[path.length - 1]).toEqual(to);
    for (const p of path) {
      expect(m.terrain[tileIndex(p.x, p.y)]).toBe(TERRAIN.grass);
      expect(blocking[tileIndex(p.x, p.y)]).toBe(0);
    }
    for (let i = 1; i < path.length; i++) {
      expect(Math.max(Math.abs(path[i]!.x - path[i - 1]!.x), Math.abs(path[i]!.y - path[i - 1]!.y))).toBe(1);
    }
  });

  it('köprü yoksa nehrin karşı yakasına yol yoktur', () => {
    const s = createInitialState(22);
    const m = getMap(s);
    const grids = layoutGrids(s);
    // Başlangıçtan yatay olarak en yakın suya git, nehri geç.
    const y = m.start.y;
    const water = (x: number) => m.terrain[tileIndex(x, y)] === TERRAIN.water;
    let dir = 0;
    for (let dx = 1; dx < 30 && dir === 0; dx++) {
      if (water(m.start.x + dx)) dir = 1;
      else if (water(m.start.x - dx)) dir = -1;
    }
    expect(dir).not.toBe(0);
    let x = m.start.x;
    while (!water(x)) x += dir;
    while (water(x)) x += dir;
    x += dir * 2;
    if (m.terrain[tileIndex(x, y)] !== TERRAIN.grass) return;
    expect(findPath(m, grids, m.start, { x, y }, 50_000)).toBeNull();
  });
});

describe('kayıt (M2)', () => {
  it('binaların konumu kaydedilir; yüklenen oyun aynı haritayı kullanır', () => {
    const s = createInitialState(31);
    runBot(s, 'reasonable');
    runTicks(s, TICKS_PER_MONTH * 30);
    const loaded = deserialize(serialize(s));
    expect(loaded.buildings.map((b) => [b.x, b.y, b.rot])).toEqual(s.buildings.map((b) => [b.x, b.y, b.rot]));
    expect(getMap(loaded).terrain).toEqual(getMap(s).terrain);
  });
});
