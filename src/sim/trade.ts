import { isFood, RESOURCE_IDS, type ResourceId } from '../data/resources';
import {
  BUY_RATIO,
  DISCOUNT_BUY_FACTOR,
  DISCOUNT_SELL_FACTOR,
  MIN_PRICE_FACTOR,
  REPUTATION,
  SATURATION_SCALE,
  SELL_RATIO,
  TRADE_VALUE,
} from '../data/trade';
import { ANIMAL_IDS, ANIMALS, type AnimalId } from '../data/livestock';
import type { GameState } from './state';
import { roomFor } from './storage';
import { animalRoom } from './systems/livestock';

/**
 * Takas fiyatları (GDD 15). Köyün sattığı mal, aynı maldan ne kadar çok
 * satılmışsa o kadar ucuza gider (doygunluk). Toplu satışta ortalama doygunluk
 * kullanılır: 100 birim satmak, 100 kez 1 birim satmakla aynı değeri verir.
 */

export type Bundle = Partial<Record<ResourceId, number>>;
/** Tüccardan alınan hayvanlar (2026-12-11). */
export type AnimalBundle = Partial<Record<AnimalId, number>>;

function factorAt(saturation: number): number {
  return Math.max(MIN_PRICE_FACTOR, 1 - saturation / SATURATION_SCALE);
}

/** Depodaki malların takas değeri (gümüş hariç; itibarın zenginlik payı). */
export function stockWealth(state: GameState): number {
  let v = 0;
  for (const r of RESOURCE_IDS) if (r !== 'silver') v += Math.max(0, state.resources[r]) * TRADE_VALUE[r];
  return v;
}

/** Ticaret itibarı 0–100 (M11 aşama 4): alışveriş + zenginlik. */
export function reputation(state: GameState): number {
  const trade = Math.min(REPUTATION.tradeMax, state.trade?.rep ?? 0);
  const wealth = Math.min(REPUTATION.wealthMax, stockWealth(state) / REPUTATION.wealthScale);
  return Math.max(0, Math.min(100, trade + wealth));
}

/** İtibarın fiyat iyileşmesi (0..priceBonus). */
function priceBonus(state: GameState | undefined): number {
  return state ? (reputation(state) / 100) * REPUTATION.priceBonus : 0;
}

/** Lordun indirimi sürüyor mu? (M6) */
function discounted(state: GameState | undefined): boolean {
  return !!state && state.progress.discountUntil > state.tick;
}

/** Köyün `amount` birim `res` satışından aldığı değer. Gümüşün değeri sabittir. */
export function sellValue(state: GameState, res: ResourceId, amount: number): number {
  if (amount <= 0) return 0;
  if (res === 'silver') return amount * TRADE_VALUE.silver;
  const sat = state.saturation[res] ?? 0;
  const ratio = SELL_RATIO * (discounted(state) ? DISCOUNT_SELL_FACTOR : 1) * (1 + priceBonus(state));
  return TRADE_VALUE[res] * ratio * amount * factorAt(sat + amount / 2);
}

/** Tüccardan `amount` birim `res` almanın değeri. */
export function buyValue(res: ResourceId, amount: number, state?: GameState): number {
  if (amount <= 0) return 0;
  if (res === 'silver') return amount * TRADE_VALUE.silver;
  return TRADE_VALUE[res] * BUY_RATIO * (discounted(state) ? DISCOUNT_BUY_FACTOR : 1) * (1 - priceBonus(state)) * amount;
}

/** Tüccardan bir hayvanın alış değeri. */
export function animalBuyPrice(kind: AnimalId, state?: GameState): number {
  return ANIMALS[kind].value * BUY_RATIO * (discounted(state) ? DISCOUNT_BUY_FACTOR : 1) * (1 - priceBonus(state));
}

export function animalBundleValue(animals: AnimalBundle, state?: GameState): number {
  let v = 0;
  for (const k of ANIMAL_IDS) v += animalBuyPrice(k, state) * (animals[k] ?? 0);
  return v;
}

/** Şu anki birim satış fiyatı (arayüz için). */
export function unitSellPrice(state: GameState, res: ResourceId): number {
  return sellValue(state, res, 1e-6) / 1e-6;
}

export function bundleSellValue(state: GameState, give: Bundle): number {
  let v = 0;
  for (const r of RESOURCE_IDS) v += sellValue(state, r, give[r] ?? 0);
  return v;
}

export function bundleBuyValue(take: Bundle, state?: GameState): number {
  let v = 0;
  for (const r of RESOURCE_IDS) v += buyValue(r, take[r] ?? 0, state);
  return v;
}

export type TradeProblem = 'trade.noMerchant' | 'trade.notEnough' | 'trade.merchantShort' | 'trade.unfair' | 'trade.noRoom' | 'trade.empty' | 'trade.noPasture';

/** Takas yapılabilir mi? Yapılamıyorsa sebebi. */
export function tradeProblem(state: GameState, give: Bundle, take: Bundle, animals: AnimalBundle = {}): TradeProblem | null {
  const m = state.merchant;
  if (!m) return 'trade.noMerchant';
  let any = false;
  let foodIn = 0;
  let goodsIn = 0;
  for (const r of RESOURCE_IDS) {
    const g = give[r] ?? 0;
    const t = take[r] ?? 0;
    if (g < 0 || t < 0) return 'trade.empty';
    if (g > 0 || t > 0) any = true;
    if (g > state.resources[r] + 1e-9) return 'trade.notEnough';
    if (t > (m.stock[r] ?? 0) + 1e-9) return 'trade.merchantShort';
    if (isFood(r)) foodIn += t - g;
    else if (r !== 'silver') goodsIn += t - g;
  }
  for (const k of ANIMAL_IDS) {
    const n = animals[k] ?? 0;
    if (n < 0 || !Number.isInteger(n)) return 'trade.empty';
    if (n === 0) continue;
    any = true;
    if (n > (m.animals?.[k] ?? 0)) return 'trade.merchantShort';
    // Hayvanlar otlağa gider: aynı türün otlağında ya da boş otlakta yer olmalı.
    if (n > animalRoom(state, k)) return 'trade.noPasture';
  }
  if (!any) return 'trade.empty';
  if (bundleBuyValue(take, state) + animalBundleValue(animals, state) > bundleSellValue(state, give) + 1e-9) return 'trade.unfair';
  // Yer: giden mal yer açar. Genel alan iki türe de sayıldığından kaba bir denetim yeterli.
  if (foodIn > 0 && foodIn > roomFor(state, 'wheat') + 1e-9) return 'trade.noRoom';
  if (goodsIn > 0 && goodsIn > roomFor(state, 'logs') + 1e-9) return 'trade.noRoom';
  return null;
}
