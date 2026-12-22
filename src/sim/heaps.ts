import { CARRY_LOAD_FOOD } from '../data/agents';
import type { ResourceId } from '../data/resources';
import { fieldRows, plotLeft } from './field-rows';
import type { Building, FieldHeap } from './state';

/**
 * Tarlada biriken hasat. Çiftçi biçtikçe ürün o bölümün açık öbeğine eklenir; bir taşıma yükü
 * dolunca öbek kapanır ve biçildiği yerde sepet olarak bekler. Toplam miktar her zaman
 * `Building.pile`'dadır; öbekler yalnızca bu miktarın tarlanın neresinde durduğunu söyler.
 */
export const HEAP_LOAD = CARRY_LOAD_FOOD;
const EPS = 1e-6;

/** Biçilen ürünü bölümün açık öbeğine yazar; dolan öbek o anki karoda sepete dönüşür. */
export function addToHeap(b: Building, res: ResourceId, n: number, plot: number, tile: number, at: number): void {
  const heaps = (b.heaps ??= []);
  while (n > EPS) {
    let h = heaps.find((o) => o.plot === plot && !o.full && o.res === res);
    if (!h) heaps.push((h = { tile, res, n: 0, plot, from: at }));
    const take = Math.min(n, HEAP_LOAD - h.n);
    h.n += take;
    h.tile = tile;
    n -= take;
    if (h.n >= HEAP_LOAD - EPS) h.full = true;
  }
  // Bölüm bittiyse yarım kalan öbek de sepete konur.
  if (b.field && plotLeft(b, plot, true) <= 1e-8) closeHeaps(b, plot);
}

/** Açık öbekleri kapatır (bölüm ya da hasat bitti, tarlanın biçimi değişti). */
export function closeHeaps(b: Building, plot?: number): void {
  for (const h of b.heaps ?? []) if (plot === undefined || h.plot === plot) h.full = true;
}

/** Öbeklerin yığınla uyumlu görünümü. Yeri bilinmeyen ürün (eski kayıt) ilk karoda durur. Durumu değiştirmez. */
export function heapsOf(b: Building): FieldHeap[] {
  const out: FieldHeap[] = [];
  const left = { ...b.pile };
  for (const h of b.heaps ?? []) {
    const n = Math.min(h.n, left[h.res] ?? 0);
    if (n <= EPS) continue;
    left[h.res] = left[h.res]! - n;
    out.push(n === h.n ? h : { ...h, n });
  }
  const first = fieldRows(b)[0]!;
  for (const k in left) {
    const res = k as ResourceId;
    for (let n = left[res] ?? 0; n > EPS; n -= HEAP_LOAD) out.push({ tile: first, res, n: Math.min(n, HEAP_LOAD), plot: -1, from: 0, full: true });
  }
  return out;
}

/** Depo dolu olduğu için geri dönen ürün, alındığı karoda yine sepete konur. */
export function returnToHeap(b: Building, res: ResourceId, n: number, tile: number): void {
  const heaps = (b.heaps ??= []);
  for (const h of heaps) {
    if (h.res !== res || h.tile !== tile || !h.full) continue;
    const add = Math.min(n, Math.max(0, HEAP_LOAD - h.n));
    h.n += add;
    n -= add;
  }
  // `plot: -1` hiçbir bölümün açık öbeği değildir; yalnızca sepettir.
  for (; n > EPS; n -= HEAP_LOAD) heaps.push({ tile, res, n: Math.min(n, HEAP_LOAD), plot: -1, from: 0, full: true });
  if (!heaps.length) delete b.heaps;
}

/** Yığındaki ürün aynı oranda azaldı (bozulma). */
export function shrinkHeaps(b: Building, res: ResourceId, share: number): void {
  for (const h of b.heaps ?? []) if (h.res === res) h.n *= share;
}

/** Yığından alınan miktarı öbeklerden düşer: önce gidilen karodakinden, sonra öteki sepetlerden. */
export function takeFromHeaps(b: Building, res: ResourceId, n: number, tile: number): void {
  if (!b.heaps) return;
  const rank = (h: FieldHeap) => (h.tile === tile ? 0 : h.full ? 1 : 2);
  for (const h of [...b.heaps].sort((x, y) => rank(x) - rank(y))) {
    if (h.res !== res || n <= EPS) continue;
    const take = Math.min(n, h.n);
    h.n -= take;
    n -= take;
  }
  b.heaps = b.heaps.filter((h) => h.n > EPS);
  if (!b.heaps.length) delete b.heaps;
}
