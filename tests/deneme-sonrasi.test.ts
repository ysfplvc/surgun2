import { describe, expect, it } from 'vitest';
import { CLOTHES_LIFE_DAYS } from '../src/data/economy';
import { TERRAIN } from '../src/data/map';
import { addGatherOrder, demolishBuilding } from '../src/sim/commands';
import { getMap, mapSize } from '../src/sim/map';
import { buildingTiles, layoutGrids } from '../src/sim/placement';
import { createInitialState } from '../src/sim/simulation';
import { canPlant, hasTree, nearBuilding } from '../src/sim/trees';
import { equipFromHome, needsItem } from '../src/sim/systems/wear';
import { isRipe, wildLeft, wildSpots } from '../src/sim/wild';

// Deneme sonrası istekler (kontrol listesi 86–94, 2026-12-11).
describe('deneme sonrası istekler', () => {
  it('temizleme emri: boş karo hemen temizlenir, orada ağaç dikilemez', () => {
    const s = createInitialState(21);
    const map = getMap(s);
    const grids = layoutGrids(s);
    const size = mapSize();
    let tile = -1;
    for (let i = 0; i < size * size && tile < 0; i++) if (canPlant(s, map, grids, i) && map.terrain[i] === TERRAIN.grass) tile = i;
    const x = tile % size;
    const y = Math.floor(tile / size);
    expect(addGatherOrder(s, { x, y }, { x, y }, true).ok).toBe(true);
    expect(s.trees.cleared?.[tile]).toBeDefined();
    expect(canPlant(s, map, grids, tile)).toBe(false);
    expect(hasTree(s, map, grids, tile)).toBe(false);
  });

  it('binaya 2 karodan yakın yerde ağaç kendiliğinden çıkmaz', () => {
    const s = createInitialState(22);
    const grids = layoutGrids(s);
    const b = s.buildings.find((x) => x.type === 'town_square')!;
    const i = buildingTiles(b)[0]!;
    expect(nearBuilding(s, grids, i)).toBe(true);
    expect(canPlant(s, getMap(s), grids, i)).toBe(false);
  });

  it('yıkılan binanın yerinde bitki bir anda çıkmaz', () => {
    const s = createInitialState(23);
    const b = s.buildings.find((x) => x.type !== 'town_square')!;
    const tiles = buildingTiles(b);
    expect(demolishBuilding(s, b.id).ok).toBe(true);
    for (const i of tiles) expect(s.wild?.gone?.[i] === undefined || wildLeft(s, i) === 0).toBe(true);
  });

  it('toplayıcı mevsimleri: böğürtlen yazın, mantar yaz ve sonbaharda, meyve ağacı ilkbahardan sonbahara', () => {
    expect(isRipe('berry', 4)).toBe(true); // Temmuz
    expect(isRipe('berry', 1)).toBe(false); // Nisan
    expect(isRipe('mushroom', 1)).toBe(false);
    expect(isRipe('mushroom', 7)).toBe(true); // Ekim
    expect(isRipe('apple', 0)).toBe(true); // Mart
    expect(isRipe('apple', 10)).toBe(false); // Ocak
    expect(wildSpots(createInitialState(24)).length).toBeGreaterThan(0);
  });

  it("giysi %5'in altına inince evdeki yedekle değişir", () => {
    const s = createInitialState(25);
    const h = s.households.find((x) => x.homeId !== null)!;
    const c = s.citizens.find((x) => x.householdId === h.id)!;
    c.clothes = CLOTHES_LIFE_DAYS * 0.04;
    expect(needsItem(s, c, 'clothes')).toBe(true);
    h.pantry = { ...h.pantry, clothes: 1 };
    equipFromHome(s);
    expect(c.clothes).toBe(CLOTHES_LIFE_DAYS);
    expect(h.pantry.clothes).toBe(0);
  });
});
