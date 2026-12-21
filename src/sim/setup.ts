import { BUILDINGS } from '../data/buildings';
import { START_FAMILIES, START_SETUPS, type Difficulty } from '../data/difficulty';
import { FAMILY_NAMES, FEMALE_NAMES, MALE_NAMES } from '../data/names';
import { FOOD_IDS, FOODS, RESOURCE_IDS, type ResourceId } from '../data/resources';
import { PANTRY_DAYS } from '../data/agents';
import { householdFoodNeed } from './systems/consumption';
import { SAVE_VERSION } from '../save/version';
import { CLOTHES_LIFE_DAYS, TOOL_LIFE_DAYS } from '../data/economy';
import { AGE_WORK } from '../data/population';
import { yearsToTicks } from './calendar';
import { createBuilding, createCitizen, createHousehold, type Site } from './entities';
import { getMap } from './map';
import { MAP_SIZES } from '../data/map';
import { maxWorkersOf } from './placement';
import { suggestSite } from './siting';
import { addLog } from './log';
import { createRng, nextFloat } from './rng';
import type { GameState, ProgressState } from './state';
import { recordHistory } from './systems/history';
import { rollYearWeather } from './systems/weather';

/** Diziden tekrar etmeden isim seçer. */
function takeName(state: GameState, pool: readonly string[], used: Set<string>): string {
  for (let i = 0; i < 50; i++) {
    const name = pool[Math.floor(nextFloat(state.rng) * pool.length)]!;
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  return pool[0]!;
}

export function newProgress(): ProgressState {
  return {
    tier: 0,
    knowledge: 0,
    knowledgeTotal: 0,
    techs: [],
    favor: 0,
    townRights: false,
    request: null,
    requestsDone: 0,
    requestsFailed: 0,
    neglect: 0,
    discountUntil: 0,
    achievements: {},
  };
}

export function createInitialState(seed: number, difficulty: Difficulty = 'normal', mapSize: number = MAP_SIZES.normal): GameState {
  const resources = Object.fromEntries(RESOURCE_IDS.map((id) => [id, 0])) as Record<ResourceId, number>;
  const state: GameState = {
    saveVersion: SAVE_VERSION,
    seed,
    mapSize,
    difficulty,
    rng: createRng(seed),
    tick: 0,
    nextId: 1,
    citizens: [],
    households: [],
    buildings: [],
    resources,
    weather: { yearType: 'normal', cropMultiplier: 1, harshWinter: false, winterForecastDone: false },
    diet: { grain: 0.6, produce: 0.25, protein: 0.15, dairy: 0 },
    stats: {
      births: 0,
      marriages: 0,
      deaths: { oldAge: 0, illness: 0, infant: 0, starvation: 0, cold: 0, childbirth: 0, disease: 0 },
      adultDeathAgeSum: 0,
      adultDeaths: 0,
      foodSpoiled: 0,
      cropsLost: 0,
      storageBlocked: 0,
      toolsUsed: 0,
      clothesUsed: 0,
      illnesses: 0,
      migrants: 0,
      leavers: 0,
      fires: 0,
      buildingsBurned: 0,
      trades: 0,
      festivals: 0,
    },
    decisions: [],
    merchant: null,
    saturation: {},
    events: { festivalUntil: 0, festivalSkippedUntil: 0, lastMigrationTick: 0 },
    progress: newProgress(),
    history: { monthly: [], yearly: [] },
    layoutVersion: 0,
    roads: [],
    trees: { felled: {}, planted: {} },
    log: [],
  };

  const setup = START_SETUPS[difficulty];
  for (const [id, amount] of Object.entries(setup.resources) as [ResourceId, number][]) {
    state.resources[id] = amount;
  }

  // Köy meydanı haritanın başlangıç noktasına, diğer başlangıç binaları çevresine kurulur.
  const map = getMap(state);
  const buildings = setup.buildings.map((type) => {
    const { w, h } = BUILDINGS[type].size;
    const site: Site =
      type === 'town_square'
        ? { x: map.start.x - Math.floor(w / 2), y: map.start.y - Math.floor(h / 2), rot: 0 }
        : suggestSite(state, type) ?? { x: map.start.x, y: map.start.y, rot: 0 };
    return createBuilding(state, type, true, site);
  });
  const workersLeft = { ...setup.workers };
  for (const b of buildings) {
    const want = workersLeft[b.type];
    if (want) {
      b.desiredWorkers = Math.min(want, maxWorkersOf(b));
      delete workersLeft[b.type]; // Aynı tipten ikinci binaya tekrar verilmesin.
    }
  }

  const homes = setup.familyHousing ? buildings.filter((b) => b.type === setup.familyHousing) : [];
  const usedFirst = new Set<string>();
  const usedFamily = new Set<string>();

  START_FAMILIES.forEach(([fatherAge, motherAge, children], i) => {
    const familyName = takeName(state, FAMILY_NAMES, usedFamily);
    const household = createHousehold(state, familyName, homes[i]?.id ?? null);
    const father = createCitizen(state, {
      firstName: takeName(state, MALE_NAMES, usedFirst),
      familyName,
      gender: 'M',
      age: fatherAge,
      householdId: household.id,
    });
    const mother = createCitizen(state, {
      firstName: takeName(state, FEMALE_NAMES, usedFirst),
      familyName,
      gender: 'F',
      age: motherAge,
      householdId: household.id,
    });
    father.spouseId = mother.id;
    mother.spouseId = father.id;
    for (const childAge of children) {
      const gender = nextFloat(state.rng) < 0.5 ? 'M' : 'F';
      createCitizen(state, {
        firstName: takeName(state, gender === 'M' ? MALE_NAMES : FEMALE_NAMES, usedFirst),
        familyName,
        gender,
        age: childAge,
        householdId: household.id,
        father,
        mother,
      });
    }
    // En küçük çocuğun doğumu "son doğum" sayılır.
    const youngest = Math.min(...children);
    mother.lastBirthTick = state.tick - yearsToTicks(youngest);
  });

  // Sürgünler yanlarında eskimiş alet ve giysilerle gelir (GDD 7.6).
  for (const c of state.citizens) {
    c.clothes = Math.round(200 + nextFloat(state.rng) * (CLOTHES_LIFE_DAYS - 200));
    if (state.tick - c.birthTick >= yearsToTicks(AGE_WORK)) {
      c.tool = Math.round(200 + nextFloat(state.rng) * (TOOL_LIFE_DAYS - 200));
    }
  }

  // Sürgünler ilk ayın erzağını yanlarında getirir: kilerler dolu başlar (M9 aşama 4).
  let stock = 0;
  for (const id of FOOD_IDS) stock += state.resources[id] * FOODS[id].nutrition;
  for (const h of state.households) {
    const want = householdFoodNeed(state, h) * PANTRY_DAYS;
    const share = stock > 0 ? Math.min(1, want / stock) : 0;
    const pantry = (h.pantry ??= {});
    for (const id of FOOD_IDS) {
      const n = state.resources[id] * share;
      if (n <= 0) continue;
      pantry[id] = n;
      state.resources[id] -= n;
    }
    stock -= Math.min(stock, want);
  }

  rollYearWeather(state);
  addLog(state, 'log.arrival', 'info', { families: START_FAMILIES.length, people: state.citizens.length });
  recordHistory(state);
  return state;
}
