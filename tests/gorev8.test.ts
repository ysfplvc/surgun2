import { describe, expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { HAPPINESS } from '../src/data/society';
import { placeBuilding } from '../src/sim/commands';
import { getMap } from '../src/sim/map';
import {
  buildingRect,
  footprintOf,
  layoutGrids,
  longWaterEdgeCount,
  placementProblem,
} from '../src/sim/placement';
import { createInitialState } from '../src/sim/simulation';
import { suggestSite } from '../src/sim/siting';
import { happinessContext, happinessFactors } from '../src/sim/systems/happiness';
import { dailyServices } from '../src/sim/systems/services';

describe('Görev 8 — oyun kuralları (B1, B2, B4)', () => {
  it('B1: balıkçı iskelesi uzun kenarı suya gelecek şekilde kurulur, kısa kenar reddedilir', () => {
    const state = createInitialState(424242, 'normal');
    state.resources.logs = 500;
    const site = suggestSite(state, 'fishing_dock');
    expect(site).not.toBeNull();
    const map = getMap(state);
    const rect = footprintOf('fishing_dock', site!);
    expect(placementProblem(state, 'fishing_dock', site!)).toBeNull();
    expect(longWaterEdgeCount(map, rect)).toBeGreaterThanOrEqual(2);

    // Kısa kenarı suya gelen (uzun kenarında <2 su olan) bir yerleştirme reddedilmeli.
    const grids = layoutGrids(state);
    let foundShortRejection = false;
    for (let y = 4; y < 80 && !foundShortRejection; y++) {
      for (let x = 4; x < 80 && !foundShortRejection; x++) {
        for (const rot of [0, 1] as const) {
          const prob = placementProblem(state, 'fishing_dock', { x, y, rot }, grids, map);
          if (prob === 'place.needsWaterLong') {
            foundShortRejection = true;
            break;
          }
        }
      }
    }
    expect(foundShortRejection).toBe(true);
  });

  it('B2: tarla dışındaki binalar arasında en az 1 karo boşluk gerekir; tarla muaftır', () => {
    const state = createInitialState(13579, 'normal');
    state.resources.logs = 500;
    const first = suggestSite(state, 'tent');
    expect(first).not.toBeNull();
    expect(placeBuilding(state, 'tent', first!).ok).toBe(true);
    const r = footprintOf('tent', first!);

    // Çevresindeki adaylar: bitişik (çapraz dahil) olan hiçbir çadır kabul edilmez.
    const gapOf = (f: { x: number; y: number; w: number; h: number }) =>
      Math.max(f.x - (r.x + r.w), r.x - (f.x + f.w), f.y - (r.y + r.h), r.y - (f.y + f.h));
    let tooClose = 0;
    let fieldOk = 0;
    for (let dy = -6; dy <= 6; dy++) {
      for (let dx = -6; dx <= 6; dx++) {
        const s = { x: first!.x + dx, y: first!.y + dy, rot: 0 as const };
        const f = footprintOf('tent', s);
        const gap = gapOf(f);
        const prob = placementProblem(state, 'tent', s);
        if (gap === 0) {
          expect(prob).not.toBeNull();
          if (prob === 'place.tooClose') tooClose++;
        }
        // Tarla muaf: bitişik 2×2 tarla kabul edilebilir.
        const fs = { ...s, w: 2, h: 2 };
        if (gapOf(footprintOf('field', fs)) === 0 && placementProblem(state, 'field', fs) === null) fieldOk++;
      }
    }
    expect(tooClose).toBeGreaterThan(0);
    expect(fieldOk).toBeGreaterThan(0);
  });

  it('B4: kuyu yarıçapındaki evde yaşayan köylü +5 Suya Erişim mutluluğu alır', () => {
    const state = createInitialState(112233, 'normal');
    state.resources.logs = 500;
    state.resources.stone = 500;
    const houseSite = suggestSite(state, 'house');
    expect(houseSite).not.toBeNull();
    expect(placeBuilding(state, 'house', houseSite!).ok).toBe(true);
    const house = state.buildings[state.buildings.length - 1]!;
    house.complete = true;
    state.layoutVersion++;

    const hh = state.households[0]!;
    hh.homeId = house.id;
    const citizen = state.citizens.find((c) => c.householdId === hh.id)!;

    // Kuyu yokken Suya Erişim yok.
    const before = happinessFactors(state, citizen, happinessContext(state, dailyServices(state, null)));
    expect(before.some((f) => f.key === 'happy.well')).toBe(false);

    // Evin yakınına kuyu eklenince +5 Suya Erişim gelir.
    const hr = buildingRect(house);
    const wellSite = suggestSite(state, 'well', { near: { x: hr.x + 1, y: hr.y + 1 }, maxRadius: Math.floor((BUILDINGS.well.radius ?? 14) - 2) });
    expect(wellSite).not.toBeNull();
    expect(placeBuilding(state, 'well', wellSite!).ok).toBe(true);
    const well = state.buildings[state.buildings.length - 1]!;
    well.complete = true;
    state.layoutVersion++;

    const after = happinessFactors(state, citizen, happinessContext(state, dailyServices(state, null)));
    expect(after).toContainEqual({ key: 'happy.well', value: HAPPINESS.well });
  });
});