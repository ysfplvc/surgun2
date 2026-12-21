import { NO_CLOTHES_COLD_EXPOSURE, NO_CLOTHES_EXTRA_EXPOSURE } from '../../data/economy';
import {
  AGE_CHILD,
  COLD_HEALTH_LOSS_PER_DAY,
  DIET_GROUP_MIN_SHARE,
  HEALTH_RECOVERY_PER_DAY,
  MONOTONOUS_DIET_PENALTY_PER_DAY,
  NOURISHMENT_GAIN_PER_DAY,
  NOURISHMENT_LOSS_PER_DAY,
  STARVATION_HEALTH_LOSS_PER_DAY,
  STARVING_THRESHOLD,
  VARIED_DIET_BONUS_PER_DAY,
  VULNERABLE_MULTIPLIER,
} from '../../data/population';
import { DISEASES, FOUR_GROUP_HEALTH_FACTOR, TREATED_HEALTH_LOSS } from '../../data/society';
import { ageOf } from '../queries';
import type { Citizen, GameState } from '../state';
import { dietVariety, type ConsumptionResult } from './consumption';
import { killCitizen } from './lifecycle';

/** Evsiz (açıkta kalan) hanelerin soğuktan etkilenme çarpanı. */
const HOMELESS_COLD_MULTIPLIER = 1.5;

/** Günlük tokluk ve sağlık güncellemesi; sağlığı tükenen ölür. */
export function dailyHealth(state: GameState, food: ConsumptionResult): void {
  const variety = dietVariety(state, DIET_GROUP_MIN_SHARE);
  const homeOf = new Map(state.households.map((h) => [h.id, h.homeId]));
  const dead: Citizen[] = [];

  for (const c of state.citizens) {
    const age = ageOf(state, c);
    const vulnerable = age < AGE_CHILD || age >= 60 ? VULNERABLE_MULTIPLIER : 1;

    // Tokluk (M9 aşama 4: hane kendi kilerinden yer; oran haneye göre)
    const ratio = (c.householdId !== null ? food.householdRatio?.get(c.householdId) : undefined) ?? food.foodRatio;
    if (ratio >= 0.999) c.nourishment = Math.min(100, c.nourishment + NOURISHMENT_GAIN_PER_DAY);
    else c.nourishment = Math.max(0, c.nourishment - NOURISHMENT_LOSS_PER_DAY * (1 - ratio));

    // Zararlar
    let harmed = false;
    if (c.nourishment < STARVING_THRESHOLD) {
      c.health -= STARVATION_HEALTH_LOSS_PER_DAY * (1 - c.nourishment / STARVING_THRESHOLD) * vulnerable;
      c.lastHarm = 'starvation';
      harmed = true;
    }
    if (food.cold > 0) {
      const home = c.householdId !== null ? homeOf.get(c.householdId) ?? null : null;
      let exposure = home === null ? HOMELESS_COLD_MULTIPLIER : food.coldHomes.has(home) ? 1 : 0;
      // Giysisiz köylü ısınan evde de üşür (GDD 7.6).
      if (c.clothes <= 0) exposure = exposure > 0 ? exposure + NO_CLOTHES_EXTRA_EXPOSURE : NO_CLOTHES_COLD_EXPOSURE;
      if (exposure > 0) {
        c.health -= COLD_HEALTH_LOSS_PER_DAY * food.cold * exposure * vulnerable;
        c.lastHarm = 'cold';
        harmed = true;
      }
    }

    if (c.illness) {
      const loss = DISEASES[c.illness.disease].healthLoss * (c.illness.treated ? TREATED_HEALTH_LOSS : 1);
      c.health -= loss * vulnerable;
      c.lastHarm = 'disease';
      harmed = true;
    }

    // Toparlanma ve beslenme çeşitliliği
    if (!harmed) {
      if (c.nourishment >= 60) c.health += HEALTH_RECOVERY_PER_DAY;
      if (variety <= 1) c.health -= MONOTONOUS_DIET_PENALTY_PER_DAY;
      else if (variety >= 4) c.health += VARIED_DIET_BONUS_PER_DAY * FOUR_GROUP_HEALTH_FACTOR;
      else if (variety >= 3) c.health += VARIED_DIET_BONUS_PER_DAY;
      if (c.health >= 50) c.lastHarm = null;
    }

    c.health = Math.min(100, c.health);
    if (c.health <= 0) dead.push(c);
  }

  for (const c of dead) killCitizen(state, c, c.lastHarm ?? 'illness');
}
