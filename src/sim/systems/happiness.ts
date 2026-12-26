import { BUILDINGS } from '../../data/buildings';
import { AGE_ADULT } from '../../data/population';
import { DIET_GROUP_MIN_SHARE, STARVING_THRESHOLD } from '../../data/population';
import {
  CEMETERY_GRIEF_DECAY,
  CHAPEL_EXPECTED_POPULATION,
  FUNERAL_GRIEF_FACTOR,
  GRIEF_CLOSE,
  GRIEF_RELATIVE,
  HAPPINESS,
  HAPPINESS_BASE,
  HAPPINESS_DAILY_STEP,
  LONG_WALK_FACTOR,
  MEMORY_DECAY_PER_DAY,
  WEDDING_JOY,
} from '../../data/society';
import { ageOf, occupancyByHome } from '../queries';
import type { Building, Citizen, GameState } from '../state';
import { dietVariety } from './consumption';
import type { ServiceCoverage } from './services';

/**
 * Mutluluk (GDD 11). Her köylünün mutluluğu, etkenlerin toplamından oluşan
 * bir hedefe her gün biraz yaklaşır. Anılar (yas, düğün sevinci) zamanla söner.
 */

export interface HappinessFactor {
  /** Metin anahtarı (happy.*). */
  key: string;
  value: number;
}

export interface HappinessContext {
  variety: number;
  coverage: ServiceCoverage;
  coldHomes: ReadonlySet<number>;
  homeOf: Map<number, number | null>;
  buildings: Map<number, Building>;
  occupancy: Map<number, number>;
  /** Köylü kimliği → bugünkü yürüme verimi (yalnızca çalışanlar). */
  travel: Map<number, number>;
  population: number;
  /** Hane kimliği → kilerin dünkü eksik oranı. */
  shortfall: Map<number, number>;
}

export function happinessContext(
  state: GameState,
  coverage: ServiceCoverage,
  coldHomes: ReadonlySet<number> = new Set(),
  travel: Map<number, number> = new Map(),
): HappinessContext {
  return {
    variety: dietVariety(state, DIET_GROUP_MIN_SHARE),
    coverage,
    coldHomes,
    homeOf: new Map(state.households.map((h) => [h.id, h.homeId])),
    buildings: new Map(state.buildings.map((b) => [b.id, b])),
    occupancy: occupancyByHome(state),
    travel,
    population: state.citizens.length,
    shortfall: new Map(state.households.map((h) => [h.id, h.shortfall ?? 0])),
  };
}

/** Köylünün mutluluğunu oluşturan etkenler (0 olanlar listelenmez). */
export function happinessFactors(state: GameState, c: Citizen, ctx: HappinessContext): HappinessFactor[] {
  const f: HappinessFactor[] = [];
  const add = (key: string, value: number) => {
    if (Math.abs(value) >= 0.5) f.push({ key, value: Math.round(value) });
  };
  if (ctx.variety <= 1) add('happy.dietPoor', HAPPINESS.dietPoor);
  else if (ctx.variety >= 4) add('happy.dietFeast', HAPPINESS.dietFeast);
  else if (ctx.variety >= 3) add('happy.dietRich', HAPPINESS.dietRich);
  if (c.nourishment < STARVING_THRESHOLD) add('happy.hungry', HAPPINESS.hungry);

  const homeId = c.householdId !== null ? ctx.homeOf.get(c.householdId) ?? null : null;
  const home = homeId !== null ? ctx.buildings.get(homeId) : undefined;
  if (!home) add('happy.homeless', HAPPINESS.homeless);
  else {
    if (home.type === 'tent') add('happy.tent', HAPPINESS.tent);
    const cap = BUILDINGS[home.type].housing?.capacity ?? 1;
    if ((ctx.occupancy.get(home.id) ?? 0) > cap) add('happy.crowded', HAPPINESS.crowded);
    if (ctx.coldHomes.has(home.id)) add('happy.cold', HAPPINESS.cold);
    const short = c.householdId !== null ? ctx.shortfall.get(c.householdId) ?? 0 : 0;
    if (short > 0) add('happy.emptyPantry', HAPPINESS.emptyPantry * Math.min(1, short));
    if (ctx.coverage.well.has(home.id)) add('happy.well', HAPPINESS.well);
    if (ctx.coverage.chapel.has(home.id)) add('happy.chapel', HAPPINESS.chapel);
    if (ctx.coverage.tavern.has(home.id)) add('happy.tavern', HAPPINESS.tavern);
    if (home.type === 'stone_house') add('happy.stoneHouse', HAPPINESS.stoneHouse);
    if (ctx.coverage.church.has(home.id)) add('happy.church', HAPPINESS.church);
    if (ctx.coverage.market.has(home.id)) add('happy.market', HAPPINESS.market);
    if (ctx.coverage.bath.has(home.id)) add('happy.bath', HAPPINESS.bath);
  }
  if ((!home || !ctx.coverage.chapel.has(home.id)) && ctx.population >= CHAPEL_EXPECTED_POPULATION && ageOf(state, c) >= AGE_ADULT) {
    add('happy.noChapel', HAPPINESS.noChapel);
  }

  if (c.illness) add('happy.sick', HAPPINESS.sick);
  if (c.health < 70) add('happy.lowHealth', (HAPPINESS.lowHealthPer10 * (70 - c.health)) / 10);
  const travel = ctx.travel.get(c.id);
  if (travel !== undefined && travel < LONG_WALK_FACTOR) add('happy.longWalk', HAPPINESS.longWalk);
  if (state.events.festivalUntil > state.tick) add('happy.festival', state.events.feast?.joy ?? HAPPINESS.festival);
  else if (state.events.festivalSkippedUntil > state.tick) add('happy.festivalSkipped', HAPPINESS.festivalSkipped);
  if (c.memory <= -0.5) add('happy.grief', c.memory);
  else if (c.memory >= 0.5) add('happy.joy', c.memory);
  return f;
}

export function happinessTarget(state: GameState, c: Citizen, ctx: HappinessContext): number {
  const sum = happinessFactors(state, c, ctx).reduce((s, x) => s + x.value, 0);
  return Math.max(0, Math.min(100, HAPPINESS_BASE + sum));
}

/** Günlük: mutluluk hedefe yaklaşır, anılar söner. */
export function dailyHappiness(state: GameState, ctx: HappinessContext): void {
  const cemetery = state.buildings.some((b) => b.type === 'cemetery' && b.complete);
  for (const c of state.citizens) {
    const target = happinessTarget(state, c, ctx);
    const d = target - c.happiness;
    c.happiness += Math.max(-HAPPINESS_DAILY_STEP, Math.min(HAPPINESS_DAILY_STEP, d));
    // Anı söner; mezarlık yası hızlandırır.
    const decay = MEMORY_DECAY_PER_DAY * (c.memory < 0 && cemetery ? CEMETERY_GRIEF_DECAY : 1);
    c.memory = c.memory > 0 ? Math.max(0, c.memory - decay) : Math.min(0, c.memory + decay);
  }
}

/** Ortalama mutluluk (köy itibarı). */
export function averageHappiness(state: GameState): number {
  if (state.citizens.length === 0) return 0;
  return state.citizens.reduce((s, c) => s + c.happiness, 0) / state.citizens.length;
}

/** Ölen köylünün yakınları yas tutar. Rahip cenazeyi kaldırırsa yas hafifler. */
export function mourn(state: GameState, dead: Citizen, priest: boolean): void {
  const factor = priest ? FUNERAL_GRIEF_FACTOR : 1;
  for (const c of state.citizens) {
    let grief = 0;
    const close = c.spouseId === dead.id || c.ancestors[0] === dead.id || c.ancestors[1] === dead.id || dead.ancestors[0] === c.id || dead.ancestors[1] === c.id;
    if (close) grief = GRIEF_CLOSE;
    else if (
      (dead.ancestors[0] !== null && (c.ancestors[0] === dead.ancestors[0] || c.ancestors[1] === dead.ancestors[1])) ||
      c.ancestors.slice(2).includes(dead.id) ||
      dead.ancestors.slice(2).includes(c.id)
    ) {
      grief = GRIEF_RELATIVE;
    }
    if (grief) c.memory = Math.max(GRIEF_CLOSE * 1.5, c.memory + grief * factor);
  }
}

/** Rahipli düğün: çift sevinir. */
export function weddingJoy(bride: Citizen, groom: Citizen): void {
  bride.memory += WEDDING_JOY;
  groom.memory += WEDDING_JOY;
}
