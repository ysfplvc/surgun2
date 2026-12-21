import { BUILDINGS } from '../../data/buildings';
import { DAYS_PER_MONTH } from '../../data/calendar';
import { PANTRY_FALLBACK } from '../../data/agents';
import {
  consumptionFactor,
  DIET_MEMORY_DAYS,
  FIREWOOD_PER_HOUSE_PER_COLD_MONTH,
  FOOD_PER_ADULT_PER_MONTH,
  HARSH_WINTER_FIREWOOD_MULTIPLIER,
  RAW_LOG_HEAT_VALUE,
} from '../../data/population';
import { FOOD_EAT_ORDER, FOOD_GROUPS, FOODS, type FoodGroup, type ResourceId } from '../../data/resources';
import { monthDef } from '../calendar';
import { ageOf } from '../queries';
import type { Building, GameState, Household } from '../state';

export interface ConsumptionResult {
  /** Köyün geneli: gıdanın karşılanma oranı 0..1. */
  foodRatio: number;
  /** Hane başına karşılanma oranı (M9 aşama 4: kilerden yer). */
  householdRatio: Map<number, number>;
  /** Yakacağı yetmeyen konutlar (o gün üşüyenler). */
  coldHomes: Set<number>;
  /** Bugünün soğuk katsayısı. */
  cold: number;
}

type Stock = Partial<Record<ResourceId, number>>;

/** Hanenin günlük gıda ihtiyacı (doyuruculuk birimi). */
export function householdFoodNeed(state: GameState, h: Household, members?: number[]): number {
  const perAdultPerDay = FOOD_PER_ADULT_PER_MONTH / DAYS_PER_MONTH;
  let need = 0;
  if (members) for (const f of members) need += f * perAdultPerDay;
  else for (const c of state.citizens) if (c.householdId === h.id) need += consumptionFactor(ageOf(state, c)) * perAdultPerDay;
  return need;
}

/** Hanenin soğuk bir günde yaktığı yakacak (evi başka ailelerle paylaşıyorsa payı). */
export function householdWoodNeed(state: GameState, h: Household, home?: Building, sharing = 1): number {
  const b = home ?? state.buildings.find((x) => x.id === h.homeId);
  if (!b) return 0;
  const heat = BUILDINGS[b.type].housing?.heatMultiplier ?? 1;
  return ((FIREWOOD_PER_HOUSE_PER_COLD_MONTH / DAYS_PER_MONTH) * heat) / Math.max(1, sharing);
}

/** Stoktan (kiler ya da köy deposu) en fazla `want` doyuruculuk birimi yer; yenen miktarı döndürür. */
function eatFrom(stock: Stock, want: number, byGroup: Record<FoodGroup, number>): number {
  let remaining = want;
  for (const id of FOOD_EAT_ORDER) {
    if (remaining <= 1e-12) break;
    const have = stock[id] ?? 0;
    if (have <= 0) continue;
    // İhtiyaç doyuruculuk birimiyle ölçülür: ekmek (1,4) daha az birimle doyurur.
    const value = FOODS[id].nutrition;
    const take = Math.min(have, remaining / value);
    stock[id] = have - take;
    byGroup[FOODS[id].group] += take * value;
    remaining -= take * value;
  }
  return want - remaining;
}

/**
 * Günlük gıda ve yakacak tüketimi.
 *  - M9 aşama 4: evi olan aile önce kendi kilerinden yer ve yakar (ev halkı depodan taşır,
 *    sim/systems/agents.ts). Kiler yetmezse eksiği köy deposundan aceleyle karşılar: gıdanın
 *    yalnızca PANTRY_FALLBACK kadarını; yakacağın tamamını. İkisinde de mutluluk azalır.
 *  - Evsiz aileler ortak stoktan yer. Yetmezse herkes eşit oranda az yer.
 *    Önce çabuk bozulan gıdalar tüketilir.
 *  - Yakacak: soğuk aylarda her konut yakar; hiçbir yerden yetmezse ev üşür.
 */
export function dailyConsumption(state: GameState, month: number): ConsumptionResult {
  // ---- Gıda ----
  const members = new Map<number, number[]>();
  for (const c of state.citizens) {
    if (c.householdId === null) continue;
    let list = members.get(c.householdId);
    if (!list) members.set(c.householdId, (list = []));
    list.push(consumptionFactor(ageOf(state, c)));
  }
  const eatenByGroup: Record<FoodGroup, number> = { grain: 0, produce: 0, protein: 0, dairy: 0 };
  const village = state.resources as Stock;
  const householdRatio = new Map<number, number>();
  let needAll = 0;
  let eatenAll = 0;
  // Evsizlerin ve hanesiz köylülerin ihtiyacı birlikte ortak stoktan (eşit paylaşım).
  let commonNeed = 0;
  const commonIds: number[] = [];
  for (const h of state.households) {
    const need = householdFoodNeed(state, h, members.get(h.id) ?? []);
    if (need <= 0) continue;
    if (h.homeId === null) {
      // Evini kaybetmiş aile önce kilerinde kalanı yer, kalan ihtiyaç ortak stoktan.
      const left = h.pantry ? need - eatFrom(h.pantry, need, eatenByGroup) : need;
      eatenAll += need - left;
      needAll += need - left;
      commonNeed += left;
      commonIds.push(h.id);
      continue;
    }
    needAll += need;
    const pantry = (h.pantry ??= {});
    const fromPantry = eatFrom(pantry, need, eatenByGroup);
    const short = need - fromPantry;
    const fromVillage = short > 1e-9 ? eatFrom(village, short * PANTRY_FALLBACK, eatenByGroup) : 0;
    h.shortfall = short / need;
    const eaten = fromPantry + fromVillage;
    eatenAll += eaten;
    householdRatio.set(h.id, eaten / need);
  }
  const perAdultPerDay = FOOD_PER_ADULT_PER_MONTH / DAYS_PER_MONTH;
  for (const c of state.citizens) if (c.householdId === null) commonNeed += consumptionFactor(ageOf(state, c)) * perAdultPerDay;
  if (commonNeed > 0) {
    const eaten = eatFrom(village, commonNeed, eatenByGroup);
    eatenAll += eaten;
    const ratio = eaten / commonNeed;
    for (const id of commonIds) householdRatio.set(id, ratio);
    needAll += commonNeed;
  }
  const foodRatio = needAll > 0 ? Math.min(1, eatenAll / needAll) : 1;

  // Çeşitlilik hafızası: üstel hareketli ortalama (~90 gün).
  const alpha = 1 / DIET_MEMORY_DAYS;
  for (const g of FOOD_GROUPS) {
    const todayShare = eatenAll > 0 ? eatenByGroup[g] / eatenAll : 0;
    state.diet[g] = state.diet[g] * (1 - alpha) + todayShare * alpha;
  }

  // ---- Yakacak ----
  const cold = monthDef(month).cold;
  const coldHomes = new Set<number>();
  if (cold > 0) {
    const byHome = new Map<number, Household[]>();
    for (const h of state.households) {
      if (h.homeId === null) continue;
      let list = byHome.get(h.homeId);
      if (!list) byHome.set(h.homeId, (list = []));
      list.push(h);
    }
    const harsh = state.weather.harshWinter ? HARSH_WINTER_FIREWOOD_MULTIPLIER : 1;
    for (const home of state.buildings) {
      const families = byHome.get(home.id);
      if (!families) continue;
      const heat = BUILDINGS[home.type].housing?.heatMultiplier ?? 1;
      const burn = (FIREWOOD_PER_HOUSE_PER_COLD_MONTH / DAYS_PER_MONTH) * cold * harsh * heat;
      // Önce ailelerin kilerindeki yakacak (eşit pay), sonra köy deposu.
      let left = burn;
      for (const h of families) {
        const share = burn / families.length;
        const have = h.pantry?.firewood ?? 0;
        const use = Math.min(have, share);
        if (use > 0) h.pantry!.firewood = have - use;
        left -= use;
        if (use < share - 1e-9) h.shortfall = Math.max(h.shortfall ?? 0, 1 - use / share);
      }
      if (left <= 1e-9) continue;
      if (state.resources.firewood >= left) {
        state.resources.firewood -= left;
        continue;
      }
      // Yakacak yetmedi: kalanı ham kütükle tamamlanır (verimsiz).
      const missing = left - state.resources.firewood;
      state.resources.firewood = 0;
      const logsNeeded = missing / RAW_LOG_HEAT_VALUE;
      if (state.resources.logs >= logsNeeded) state.resources.logs -= logsNeeded;
      else {
        state.resources.logs = 0;
        coldHomes.add(home.id);
      }
    }
  }

  return { foodRatio, householdRatio, coldHomes, cold };
}

/** Çeşitliliğe sayılan gıda grubu sayısı (0..4). */
export function dietVariety(state: GameState, minShare: number): number {
  return FOOD_GROUPS.filter((g) => state.diet[g] >= minShare).length;
}
