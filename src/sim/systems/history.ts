import { HISTORY_MONTHS } from '../../data/economy';
import { AGE_ADULT, AGE_ELDER } from '../../data/population';
import { DEATH_CAUSES, type GameState, type HistorySample } from '../state';
import { ageOf, averageHealth, totalFood } from '../queries';
import { dateFromTick } from '../calendar';
import { averageHappiness } from './happiness';

/**
 * Grafikler için geçmiş (GDD 18): her ay başında bir örnek, her yıl başında
 * bir yıllık örnek. Aylık örneklerden yalnızca son HISTORY_MONTHS tutulur.
 */
export function historySample(state: GameState): HistorySample {
  let children = 0;
  let elders = 0;
  for (const c of state.citizens) {
    const age = ageOf(state, c);
    if (age < AGE_ADULT) children++;
    else if (age >= AGE_ELDER) elders++;
  }
  const r = state.resources;
  const round = (x: number) => Math.round(x * 10) / 10;
  return {
    tick: state.tick,
    population: state.citizens.length,
    children,
    elders,
    food: round(totalFood(state)),
    firewood: round(r.firewood),
    logs: round(r.logs),
    stone: round(r.stone),
    tools: round(r.tools),
    clothes: round(r.clothes),
    health: round(averageHealth(state)),
    happiness: round(averageHappiness(state)),
    births: state.stats.births,
    deaths: DEATH_CAUSES.reduce((s, c) => s + state.stats.deaths[c], 0),
  };
}

export function recordHistory(state: GameState): void {
  const sample = historySample(state);
  const h = state.history;
  h.monthly.push(sample);
  if (h.monthly.length > HISTORY_MONTHS) h.monthly.splice(0, h.monthly.length - HISTORY_MONTHS);
  const last = h.yearly[h.yearly.length - 1];
  if (!last || dateFromTick(last.tick).year !== dateFromTick(state.tick).year) h.yearly.push(sample);
}
