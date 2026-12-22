import { FOOD_IDS, FOODS } from '../../data/resources';
import { shrinkHeaps } from '../heaps';
import type { GameState } from '../state';
import { granaryProtected } from '../storage';

/**
 * Ay başı bozulma (GDD 7.5). Ambar kapasitesi kadar gıda yarı hızla bozulur.
 * Ambar, en çabuk bozulan gıdalara öncelik verir. Hane kilerleri de ambar hızında bozulur.
 */
export function monthlySpoilage(state: GameState): void {
  let granaryLeft = granaryProtected(state);
  const byPerishability = [...FOOD_IDS].sort((a, b) => FOODS[b].spoilOpen - FOODS[a].spoilOpen);
  for (const id of byPerishability) {
    const amount = state.resources[id];
    if (amount <= 0) continue;
    const protectedAmount = Math.min(amount, granaryLeft);
    granaryLeft -= protectedAmount;
    const def = FOODS[id];
    const lost = protectedAmount * def.spoilGranary + (amount - protectedAmount) * def.spoilOpen;
    state.resources[id] = amount - lost;
    state.stats.foodSpoiled += lost;
  }
  // İş yerlerindeki yığınlar açıktadır: açık hızda bozulur (M9 aşama 5).
  for (const b of state.buildings) {
    const p = b.pile;
    if (!p) continue;
    for (const id of FOOD_IDS) {
      const amount = p[id] ?? 0;
      if (amount <= 0) continue;
      const lost = amount * FOODS[id].spoilOpen;
      p[id] = amount - lost;
      shrinkHeaps(b, id, 1 - FOODS[id].spoilOpen);
      state.stats.foodSpoiled += lost;
    }
  }
  // Ev kilerleri serin ve küçüktür: ambar hızında bozulur (M9 aşama 4). Pazar tezgâhı da (M10).
  const stalls = state.buildings.flatMap((b) => (b.stall ? [{ pantry: b.stall }] : []));
  for (const h of [...state.households, ...stalls]) {
    const p = h.pantry;
    if (!p) continue;
    for (const id of FOOD_IDS) {
      const amount = p[id] ?? 0;
      if (amount <= 0) continue;
      const lost = amount * FOODS[id].spoilGranary;
      p[id] = amount - lost;
      state.stats.foodSpoiled += lost;
    }
  }
}
