import { TERRAIN } from '../data/map';
import { SAPLING_YEARS } from '../data/economy';
import { WILD, WILD_KINDS, WILD_RETURN_YEARS, type WildKind } from '../data/wild';
import { dateFromTick, yearsToTicks } from './calendar';
import { getMap, mapSize, type WorldMap } from './map';
import { layoutGrids } from './placement';
import { hashFloat } from './rng';
import type { GameState, WildState } from './state';
import { hasTree, tilesByDistance } from './trees';

/**
 * Toplanabilir harita nesneleri (M10 aşama 2, GDD 7.8): böğürtlen, yabani elma, mantar,
 * şifalı ot ve taş yığını. Yerleri haritadan ve tohumdan üretilir (kayda girmez); toplanan
 * miktar `GameState.wild`'dadır. Bina ya da yol altında kalan nesne yok sayılır.
 */

export interface WildSpot {
  i: number;
  x: number;
  y: number;
  kind: WildKind;
}

interface WildLayout {
  seed: number;
  size: number;
  spots: WildSpot[];
  /** Karo → tür sırası (WILD_KINDS dizini), -1 = yok. */
  kindAt: Int8Array;
}

let cached: WildLayout | null = null;

function generate(map: WorldMap): WildLayout {
  const size = map.size;
  const kindAt = new Int8Array(size * size).fill(-1);
  const spots: WildSpot[] = [];
  for (let y = 1; y < size - 1; y++) {
    for (let x = 1; x < size - 1; x++) {
      const i = y * size + x;
      if (map.terrain[i] !== TERRAIN.grass) continue;
      const forest = map.forest[i] === 1;
      const df = map.distForest[i]!;
      // Suya bitişik karolar kıyı süsüne kalsın.
      if (map.distWater[i]! < 2) continue;
      const r = hashFloat(map.seed, i, 7151);
      let acc = 0;
      for (let k = 0; k < WILD_KINDS.length; k++) {
        const def = WILD[WILD_KINDS[k]!];
        const ok = def.where === 'forest' ? forest : def.where === 'edge' ? !forest && df <= 2 : !forest && df >= 4;
        if (!ok) continue;
        acc += def.density;
        if (r < acc) {
          kindAt[i] = k;
          spots.push({ i, x, y, kind: WILD_KINDS[k]! });
          break;
        }
      }
    }
  }
  return { seed: map.seed, size, spots, kindAt };
}

function layoutOf(state: GameState): WildLayout {
  const map = getMap(state);
  if (!cached || cached.seed !== map.seed || cached.size !== map.size) cached = generate(map);
  return cached;
}

/** Haritadaki bütün toplanabilir nesneler (bina altındakiler dahil). */
export function wildSpots(state: GameState): readonly WildSpot[] {
  return layoutOf(state).spots;
}

const MATURE = yearsToTicks(SAPLING_YEARS);

/** Yeni büyüyen (dikilmiş, olgunlaşmış) ormanda mantar çıkar mı? Tohumdan. */
function newForestMushroom(state: GameState, i: number): boolean {
  const p = state.trees.planted[i];
  return p !== undefined && state.tick - p >= MATURE && hashFloat(state.seed, i, 7152) < WILD.mushroom.density;
}

/** Haritanın bitkileri + yeni ormandaki mantarlar (görüntü için). */
export function liveWildSpots(state: GameState): WildSpot[] {
  const size = mapSize();
  const out = [...layoutOf(state).spots];
  for (const k of Object.keys(state.trees.planted)) {
    const i = Number(k);
    if (layoutOf(state).kindAt[i]! < 0 && newForestMushroom(state, i)) out.push({ i, x: i % size, y: Math.floor(i / size), kind: 'mushroom' });
  }
  return out;
}

/** Bu karodaki nesnenin türü (yoksa null). Orman büyüdükçe yeni yerlerde mantar çıkar. */
export function wildKindAt(state: GameState, i: number): WildKind | null {
  const k = layoutOf(state).kindAt[i] ?? -1;
  if (k >= 0) return WILD_KINDS[k]!;
  return newForestMushroom(state, i) ? 'mushroom' : null;
}

/**
 * Üstündeki bina kalkan karolar: ağaç ve bitki bir anda ortaya çıkmaz, zamanla yenilenir
 * (orman NATURAL_REGROWTH_YEARS, bitki WILD_RETURN_YEARS).
 */
export function afterRemoval(state: GameState, tiles: readonly number[]): void {
  const map = getMap(state);
  const w = wildState(state);
  const gone = (w.gone ??= {});
  for (const i of tiles) {
    if (map.forest[i] === 1 || state.trees.planted[i] !== undefined) {
      delete state.trees.planted[i];
      state.trees.felled[i] = state.tick;
    }
    if (layoutOf(state).kindAt[i]! >= 0) gone[i] = state.tick;
  }
  w.rev++;
}

export function wildState(state: GameState): WildState {
  return (state.wild ??= { picked: {}, stones: {}, cut: {}, rev: 0 });
}

/** Bitki bu ay olgun mu? */
export function isRipe(kind: WildKind, month: number): boolean {
  const months = WILD[kind].months;
  return months.length === 0 || months.includes(month);
}

/** Nesnede şu an alınabilecek miktar (olgun değilse, bittiyse ya da bina altındaysa 0). */
export function wildLeft(state: GameState, i: number, month = dateFromTick(state.tick).month): number {
  const kind = wildKindAt(state, i);
  if (!kind) return 0;
  const grids = layoutGrids(state);
  if (grids.occupancy[i] !== 0 || grids.road[i]) return 0;
  // Temizlenen yerde hiç, yıkılan binanın yerinde birkaç yıl çıkmaz.
  if (state.trees.cleared?.[i] !== undefined) return 0;
  const w = state.wild;
  const gone = w?.gone?.[i];
  if (gone !== undefined && state.tick - gone < yearsToTicks(WILD_RETURN_YEARS)) return 0;
  const def = WILD[kind];
  // Mantar ağaç altında yetişir: ağacı kesilince biter.
  if (kind === 'mushroom' && !hasTree(state, getMap(state), grids, i)) return 0;
  if (kind === 'stones') return Math.max(0, def.amount - (w?.stones[i] ?? 0));
  if (!isRipe(kind, month)) return 0;
  return Math.max(0, def.amount - (w?.picked[i] ?? 0));
}

/** Nesneden en fazla n alır; alınanı döndürür. */
export function takeWild(state: GameState, i: number, n: number): number {
  const left = wildLeft(state, i);
  const take = Math.max(0, Math.min(n, left));
  if (take <= 0) return 0;
  const w = wildState(state);
  const book = wildKindAt(state, i) === 'stones' ? w.stones : w.picked;
  book[i] = (book[i] ?? 0) + take;
  w.rev++;
  return take;
}

/**
 * Bir merkezin yarıçapındaki olgun nesnelerden (yakından uzağa) toplam en fazla `amount`
 * toplar. Toplayıcı ve şifacının günlük ürünü bununla sınırlıdır.
 */
export function gatherAround(state: GameState, cx: number, cy: number, radius: number, kinds: readonly WildKind[], amount: number): number {
  if (amount <= 0) return 0;
  const L = layoutOf(state);
  const month = dateFromTick(state.tick).month;
  let got = 0;
  for (const i of tilesByDistance(cx, cy, radius)) {
    const k = wildKindAt(state, i);
    if (!k || !kinds.includes(k)) continue;
    if (wildLeft(state, i, month) <= 0) continue;
    got += takeWild(state, i, amount - got);
    if (got >= amount - 1e-9) break;
  }
  return got;
}

/** Yarıçaptaki olgun nesnelerin toplam miktarı (arayüz ve doğa çarpanı için). */
export function wildAround(state: GameState, cx: number, cy: number, radius: number, kinds: readonly WildKind[]): number {
  const L = layoutOf(state);
  const month = dateFromTick(state.tick).month;
  let n = 0;
  for (const i of tilesByDistance(cx, cy, radius)) {
    const k = wildKindAt(state, i);
    if (k && kinds.includes(k)) n += wildLeft(state, i, month);
  }
  return n;
}

/** Yarıçaptaki olgun nesnelerden biri (en yakın birkaç taneden `pick` ile): köylünün yürüyeceği yer. */
export function ripeSpotNear(state: GameState, cx: number, cy: number, radius: number, kinds: readonly WildKind[], pick: number): { x: number; y: number } | null {
  const L = layoutOf(state);
  const month = dateFromTick(state.tick).month;
  const found: number[] = [];
  for (const i of tilesByDistance(cx, cy, radius)) {
    const k = wildKindAt(state, i);
    if (!k || !kinds.includes(k) || wildLeft(state, i, month) <= 0) continue;
    found.push(i);
    if (found.length >= 6) break;
  }
  if (found.length === 0) return null;
  const i = found[Math.min(found.length - 1, Math.floor(pick * found.length))]!;
  const size = mapSize();
  return { x: i % size, y: Math.floor(i / size) };
}

/** Kış başında (Aralık) bitkiler yeniden verecek: bu yılın toplananı silinir. */
export function monthlyWild(state: GameState, month: number): void {
  if (month !== 9 || !state.wild) return;
  state.wild.picked = {};
  state.wild.rev++;
}
