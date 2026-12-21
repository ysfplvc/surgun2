import { BUILDINGS, type BuildingType } from '../data/buildings';
import { yearsToTicks } from './calendar';
import type { Building, Citizen, GameState, Gender, Household } from './state';

/** Varlık oluşturucular. Kimlikler state.nextId'den verilir (deterministik). */

export function newId(state: GameState): number {
  return state.nextId++;
}

/** Binanın haritadaki yeri. w/h verilmezse tanımdaki boyut kullanılır (tarlayı oyuncu çizer). */
export interface Site {
  x: number;
  y: number;
  rot: 0 | 1;
  w?: number;
  h?: number;
}

export function createBuilding(
  state: GameState,
  type: BuildingType,
  complete: boolean,
  site: Site = { x: 0, y: 0, rot: 0 },
): Building {
  const def = BUILDINGS[type];
  const b: Building = {
    id: newId(state),
    type,
    x: site.x,
    y: site.y,
    rot: site.rot,
    w: site.w ?? def.size.w,
    h: site.h ?? def.size.h,
    stock: def.job === 'hunter' || def.job === 'fisher' ? 1 : 0,
    cut: null,
    nearTrees: -1,
    complete,
    buildProgress: complete ? def.buildWork : 0,
    // Okul bir öğretmenle açılır; yoksa hiçbir çocuk okuyamaz ve oyuncu nedenini göremez.
    desiredWorkers: type === 'school' ? 1 : 0,
    field:
      type === 'field'
        ? { crop: 'wheat', stage: 'fallow', sownTiles: 0, harvestedTiles: 0, soil: 1, lastCrop: null }
        : null,
    burning: 0,
    // Otlak boş kurulur; ilk hayvanlar tüccardan alınır (2026-12-11).
    herd: type === 'pasture' ? { kind: 'sheep', animals: [] } : null,
    upgrade: null,
  };
  state.buildings.push(b);
  state.layoutVersion++;
  return b;
}

export function createHousehold(state: GameState, familyName: string, homeId: number | null): Household {
  const h: Household = { id: newId(state), familyName, homeId };
  state.households.push(h);
  return h;
}

export interface CitizenInit {
  firstName: string;
  familyName: string;
  gender: Gender;
  /** Şu anki yaş (yıl). */
  age: number;
  householdId: number | null;
  father?: Citizen | null;
  mother?: Citizen | null;
}

export function createCitizen(state: GameState, init: CitizenInit): Citizen {
  const f = init.father ?? null;
  const m = init.mother ?? null;
  const c: Citizen = {
    id: newId(state),
    firstName: init.firstName,
    familyName: init.familyName,
    gender: init.gender,
    birthTick: state.tick - yearsToTicks(init.age),
    householdId: init.householdId,
    ancestors: [
      f?.id ?? null,
      m?.id ?? null,
      f?.ancestors[0] ?? null,
      f?.ancestors[1] ?? null,
      m?.ancestors[0] ?? null,
      m?.ancestors[1] ?? null,
    ],
    spouseId: null,
    health: 100,
    nourishment: 100,
    jobBuildingId: null,
    pregnancy: null,
    lastBirthTick: null,
    widowedTick: null,
    lastHarm: null,
    tool: 0,
    clothes: 0,
    happiness: 60,
    memory: 0,
    illness: null,
    immunity: {},
    schooling: 0,
    educated: false,
  };
  state.citizens.push(c);
  return c;
}

/** İki kişi evlenemeyecek kadar yakın akraba mı? (kardeş, kuzen, ebeveyn, büyükanne/baba) */
export function areRelated(a: Citizen, b: Citizen): boolean {
  if (a.ancestors.includes(b.id) || b.ancestors.includes(a.id)) return true;
  const set = new Set(a.ancestors.filter((x): x is number => x !== null));
  return b.ancestors.some((x) => x !== null && set.has(x));
}
