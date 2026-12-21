import { BUILDINGS, type BuildingType } from '../data/buildings';
import { DEPOSIT } from '../data/economy';
import { TERRAIN } from '../data/map';
import { getMap, inBounds, tileIndex, type WorldMap } from './map';
import type { Rect } from './placement';
import type { Building, GameState } from './state';

/**
 * Taş ve maden yatakları (M11 aşama 3, GDD 22.1). Kaya ve damar karoları haritadan gelir
 * (tohumdan üretilir); çıkarılan miktar `GameState.deposits`'te karo başına tutulur.
 */

export type DepositKind = 'stone' | 'ore';

/** Binanın yatak türü (taş ocağı → taş, maden → cevher); öteki binalar için null. */
export function depositKind(type: BuildingType): DepositKind | null {
  const rule = BUILDINGS[type].placement?.kind;
  return rule === 'onStone' ? 'stone' : rule === 'onOre' ? 'ore' : null;
}

function isDeposit(map: WorldMap, i: number, kind: DepositKind): boolean {
  return kind === 'ore' ? map.ore[i] === 1 : map.terrain[i] === TERRAIN.rock && map.ore[i] !== 1;
}

/** Bir karodaki başlangıç miktarı. */
export function perTile(kind: DepositKind): number {
  return kind === 'ore' ? DEPOSIT.orePerTile : DEPOSIT.stonePerTile;
}

/** Karoda kalan taş/cevher. */
export function tileLeft(state: GameState, i: number, kind: DepositKind): number {
  return Math.max(0, perTile(kind) - (state.deposits?.[i] ?? 0));
}

/** Dikdörtgenin altındaki yatak karoları (yerleştirme kuralı için). */
export function depositTilesUnder(map: WorldMap, r: Rect, kind: DepositKind): number[] {
  const out: number[] = [];
  for (let y = r.y; y < r.y + r.h; y++) {
    for (let x = r.x; x < r.x + r.w; x++) {
      if (!inBounds(x, y)) continue;
      const i = tileIndex(x, y);
      if (isDeposit(map, i, kind)) out.push(i);
    }
  }
  return out;
}

/**
 * Binanın kazdığı karolar: altındakiler ve kenarından `DEPOSIT.reach` karo öteye kadar olanlar.
 * Önce binanın altındakiler, sonra merkeze yakın olanlar kazılır (deterministik sıra).
 */
export function depositTilesOf(state: GameState, r: Rect, kind: DepositKind): number[] {
  const map = getMap(state);
  const k = DEPOSIT.reach;
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  const list: { i: number; d: number }[] = [];
  for (let y = r.y - k; y < r.y + r.h + k; y++) {
    for (let x = r.x - k; x < r.x + r.w + k; x++) {
      if (!inBounds(x, y)) continue;
      const i = tileIndex(x, y);
      if (!isDeposit(map, i, kind)) continue;
      const under = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
      list.push({ i, d: (under ? 0 : 1000) + Math.abs(x + 0.5 - cx) + Math.abs(y + 0.5 - cy) });
    }
  }
  list.sort((a, b) => a.d - b.d || a.i - b.i);
  return list.map((e) => e.i);
}

/** Yatakta kalan toplam taş/cevher. */
export function depositLeft(state: GameState, r: Rect, kind: DepositKind): number {
  let sum = 0;
  for (const i of depositTilesOf(state, r, kind)) sum += tileLeft(state, i, kind);
  return sum;
}

/** Binanın yatağından en çok `amount` çıkarır; çıkarılanı döndürür. */
export function extractDeposit(state: GameState, b: Building, r: Rect, amount: number): number {
  const kind = depositKind(b.type);
  if (!kind || amount <= 0) return 0;
  const dep = (state.deposits ??= {});
  let got = 0;
  for (const i of depositTilesOf(state, r, kind)) {
    const left = tileLeft(state, i, kind);
    if (left <= 0) continue;
    const take = Math.min(left, amount - got);
    dep[i] = (dep[i] ?? 0) + take;
    got += take;
    if (got >= amount - 1e-9) break;
  }
  return got;
}
