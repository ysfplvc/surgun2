import { FESTIVAL_DAYS, HAPPINESS } from '../data/society';
import { dateFromTick } from './calendar';
import { annualFoodNeed, storedFood, totalFood } from './queries';
import type { Decision, FeastSize, GameState } from './state';

export const FEASTS = {
  small:  { scale: 0.5, joy: 7, days: 10, seats: 5 },
  normal: { scale: 1, joy: HAPPINESS.festival, days: 14, seats: 8 },
  grand:  { scale: 1.5, joy: 17, days: 18, seats: 12 },
} as const;

// 4×4 meydanda ateş, kütük oturaklar, sofralar ve sancak arasında kalan yerler.
export const PLACES = [
  [-0.45,-1.46], [0.77,-0.65], [-0.75,0.63], [0.47,1.49], [-1.42,-0.05],
  [1.43,0.05], [-0.22,-0.83], [0.24,0.81], [0.91,1.21], [-0.96,-0.96],
  [1.38,-0.63], [-1.35,0.73],
] as const;

export function feastPreview(s: GameState, d: Extract<Decision, {kind:'festival'}>, size: FeastSize) {
  const spec = FEASTS[size];
  const food = Math.ceil(d.food * spec.scale);
  const wanted = Math.ceil(d.beer * spec.scale);
  const beer = Math.min(wanted, s.resources.beer);
  const days = Math.round(FESTIVAL_DAYS * (wanted ? 0.5 + 0.5 * beer / wanted : 1));
  const old = s.events.traditions?.[d.festival];
  const year = dateFromTick(s.tick).year;
  const streak = old?.year === year - 1 ? old.streak + 1 : 1;
  const bonus = Math.min(3, streak - 1);
  const months = Math.max(0, totalFood(s) - food) * 12 / Math.max(1, annualFoodNeed(s));
  return { food, wanted, beer, days, months, affordable: storedFood(s) >= food,
    joy: spec.joy + bonus, bonus, year, streak, count: (old?.count ?? 0) + 1 };
}
