import { runBot, type BotId } from '../../src/ai/bots';
import { TICKS_PER_MONTH } from '../../src/data/calendar';
import type { Difficulty } from '../../src/data/difficulty';
import { DIET_GROUP_MIN_SHARE } from '../../src/data/population';
import { ticksToYears } from '../../src/sim/calendar';
import { ageOf, averageHealth, foodMonthsLeft, housingCapacity, totalFood } from '../../src/sim/queries';
import { createInitialState, runTicks } from '../../src/sim/simulation';
import { DEATH_CAUSES, type DeathCause, type GameState } from '../../src/sim/state';
import { dietVariety } from '../../src/sim/systems/consumption';
import { averageHappiness } from '../../src/sim/systems/happiness';

/** Bir aylık ölçüm. */
export interface Sample {
  year: number;
  population: number;
  children: number;
  adults: number;
  elders: number;
  food: number;
  foodMonths: number;
  firewood: number;
  logs: number;
  avgHealth: number;
  housing: number;
  variety: number;
  births: number;
  deaths: Record<DeathCause, number>;
  /** Çalışanlardan aletsiz olanların oranı. */
  noTools: number;
  /** Köylülerden giysisiz olanların oranı. */
  noClothes: number;
  bread: number;
  storageBlocked: number;
  /** Ortalama mutluluk (M5). */
  happiness: number;
  /** Hasta köylü sayısı. */
  sick: number;
  /** M6: kademe, açılan teknoloji, lord istekleri (yerine getirilen / ihmal). */
  tier: number;
  techs: number;
  requestsDone: number;
  requestsFailed: number;
}

export interface RunResult {
  seed: number;
  bot: BotId;
  difficulty: Difficulty;
  samples: Sample[];
  final: GameState;
  /** 16 yaşını görenlerin ortalama ölüm yaşı. */
  adultLifeExpectancy: number;
  extinctAtYear: number | null;
  ageHistogram: number[];
}

function sample(state: GameState): Sample {
  let children = 0;
  let adults = 0;
  let elders = 0;
  for (const c of state.citizens) {
    const a = ageOf(state, c);
    if (a < 16) children++;
    else if (a < 55) adults++;
    else elders++;
  }
  const workers = state.citizens.filter((c) => c.jobBuildingId !== null).length;
  return {
    year: ticksToYears(state.tick),
    population: state.citizens.length,
    children,
    adults,
    elders,
    food: totalFood(state),
    foodMonths: Math.min(60, foodMonthsLeft(state)),
    firewood: state.resources.firewood,
    logs: state.resources.logs,
    avgHealth: averageHealth(state),
    housing: housingCapacity(state),
    variety: dietVariety(state, DIET_GROUP_MIN_SHARE),
    births: state.stats.births,
    deaths: { ...state.stats.deaths },
    noTools: workers > 0 ? state.citizens.filter((c) => c.jobBuildingId !== null && c.tool <= 0).length / workers : 0,
    noClothes: state.citizens.length > 0 ? state.citizens.filter((c) => c.clothes <= 0).length / state.citizens.length : 0,
    bread: state.resources.bread,
    storageBlocked: state.stats.storageBlocked,
    happiness: averageHappiness(state),
    sick: state.citizens.filter((c) => c.illness).length,
    tier: state.progress.tier,
    techs: state.progress.techs.length,
    requestsDone: state.progress.requestsDone,
    requestsFailed: state.progress.requestsFailed,
  };
}

export function runOne(seed: number, bot: BotId, years: number, difficulty: Difficulty = 'normal'): RunResult {
  const state = createInitialState(seed, difficulty);
  const samples: Sample[] = [sample(state)];
  let extinctAtYear: number | null = null;
  const months = years * 12;
  for (let m = 0; m < months; m++) {
    runBot(state, bot);
    runTicks(state, TICKS_PER_MONTH);
    samples.push(sample(state));
    if (state.citizens.length === 0) {
      extinctAtYear = ticksToYears(state.tick);
      break;
    }
  }
  const ageHistogram = new Array<number>(20).fill(0); // 5 yıllık dilimler
  for (const c of state.citizens) ageHistogram[Math.min(19, Math.floor(ageOf(state, c) / 5))]!++;
  return {
    seed,
    bot,
    difficulty,
    samples,
    final: state,
    adultLifeExpectancy: state.stats.adultDeaths > 0 ? state.stats.adultDeathAgeSum / state.stats.adultDeaths : NaN,
    extinctAtYear,
    ageHistogram,
  };
}

export const ALL_CAUSES = DEATH_CAUSES;
