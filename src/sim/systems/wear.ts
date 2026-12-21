import { CHILD_CLOTHES_WEAR, CLOTHES_LIFE_DAYS, TOOL_LIFE_DAYS } from '../../data/economy';
import { SHOP_RENEW_FRACTION } from '../../data/agents';
import { canWork } from './workforce';
import { AGE_ADULT } from '../../data/population';
import { ageOf } from '../queries';
import { IRONWORKING_TOOL_LIFE_FACTOR } from '../../data/tech';
import { hasTech } from '../progress';
import type { Citizen, GameState } from '../state';

/**
 * Alet ve giysi aşınması (GDD 7.6).
 * Her köylünün aletinin ve giysisinin kalan ömrü (gün) vardır. M10'dan beri eşya
 * kendiliğinden stoktan düşmez: eskiyince hanenin bir üyesi pazara ya da depoya yürüyüp
 * yenisini alır (sim/systems/agents.ts, `shopTrip`). Alınamayan köylü aletsiz (yarı verim)
 * ya da giysisiz (soğukta üşür) kalır.
 */

/** Yeni bir aletin ömrü (gün). */
export function toolLife(state: GameState): number {
  return TOOL_LIFE_DAYS * (hasTech(state, 'ironworking') ? IRONWORKING_TOOL_LIFE_FACTOR : 1);
}

/** Eşya yenilenmeli mi? Ömrünün %5'i kalınca (alet yalnızca çalışabilenlerde); sıfır beklenmez. */
export function needsItem(state: GameState, c: Citizen, item: 'tools' | 'clothes'): boolean {
  if (item === 'tools') return c.tool <= toolLife(state) * SHOP_RENEW_FRACTION && canWork(state, c);
  return c.clothes <= CLOTHES_LIFE_DAYS * SHOP_RENEW_FRACTION;
}

/**
 * Gün başı: eşyası yenilenecek köylü evdeki yedeği alır (eve uğradığında değiştirir; yedek
 * evde eskimez). Yedek yoksa alışverişe gider (agents.ts `shopTrip`).
 */
export function equipFromHome(state: GameState): void {
  const homes = new Map(state.households.map((h) => [h.id, h]));
  for (const c of state.citizens) {
    if (c.householdId === null) continue;
    const h = homes.get(c.householdId);
    if (!h?.pantry || h.homeId === null) continue;
    for (const item of ['clothes', 'tools'] as const) {
      if ((h.pantry[item] ?? 0) < 1 || !needsItem(state, c, item)) continue;
      h.pantry[item]! -= 1;
      equip(state, c, item);
    }
  }
}

/** Köylüye yeni bir alet ya da giysi verir (malı çağıran düşmüştür). */
export function equip(state: GameState, c: Citizen, item: 'tools' | 'clothes'): void {
  if (item === 'tools') {
    c.tool = toolLife(state);
    state.stats.toolsUsed += 1;
  } else {
    c.clothes = CLOTHES_LIFE_DAYS;
    state.stats.clothesUsed += 1;
  }
}

/**
 * Gün başı: alışverişe gidecek kimsesi olmayanlar (hanesinde haritada yaşayan köylü yoksa:
 * eski kayıt, ilk gün, testler) eşyasını doğrudan stoktan alır. Kimlik sırasıyla (deterministik).
 */
export function equipCitizens(state: GameState, workers: readonly Citizen[]): void {
  const walkers = new Set<number>();
  for (const c of state.citizens) if (c.agent && c.householdId !== null) walkers.add(c.householdId);
  const fallback = (c: Citizen) => !c.agent && (c.householdId === null || !walkers.has(c.householdId));
  for (const c of workers) {
    if (c.tool > 0 || state.resources.tools < 1 || !fallback(c)) continue;
    state.resources.tools -= 1;
    equip(state, c, 'tools');
  }
  for (const c of state.citizens) {
    if (c.clothes > 0 || state.resources.clothes < 1 || !fallback(c)) continue;
    state.resources.clothes -= 1;
    equip(state, c, 'clothes');
  }
}

/** Gün sonu: çalışanların aleti, herkesin giysisi bir gün eskir. */
export function wearOut(state: GameState, workers: readonly Citizen[]): void {
  for (const c of workers) if (c.tool > 0) c.tool = Math.max(0, c.tool - 1);
  for (const c of state.citizens) {
    if (c.clothes <= 0) continue;
    const rate = ageOf(state, c) < AGE_ADULT ? CHILD_CLOTHES_WEAR : 1;
    c.clothes = Math.max(0, c.clothes - rate);
  }
}
