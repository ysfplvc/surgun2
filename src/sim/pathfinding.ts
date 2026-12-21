import { PATH_SPEED } from '../data/agents';
import { ROAD_SPEED } from '../data/economy';
import { mapSize } from './map';
import { inBounds, tileIndex, type WorldMap } from './map';
import { isWalkable, type Grids } from './placement';
import type { WalkGrid } from './walkgrid';

/**
 * Karo ızgarasında A* yol bulma (GDD 13). 8 yönlü; köşeden kesmez.
 * Yol karoları daha ucuzdur (ROAD_SPEED kat hızlı yürünür); köprüler suyu geçer.
 * Hem lojistik (sim/systems/logistics.ts) hem görsel köylü yürüyüşü kullanır.
 */

export interface Tile {
  x: number;
  y: number;
}

const SQRT2 = Math.SQRT2;
// Tekrar tekrar ayırmamak için paylaşılan çalışma dizileri (yol bulma eşzamanlı çağrılmaz).
// Harita boyutu değişince yeniden ayrılır.
let gScore = new Float32Array(0);
let parent = new Int32Array(0);
let visitStamp = new Uint32Array(0);
let closedStamp = new Uint32Array(0);
let stamp = 0;

function ensureWork(): void {
  const n = mapSize() * mapSize();
  if (gScore.length === n) return;
  gScore = new Float32Array(n);
  parent = new Int32Array(n);
  visitStamp = new Uint32Array(n);
  closedStamp = new Uint32Array(n);
  stamp = 0;
}

/** İkili yığın (öncelik kuyruğu): [f, düğüm] çiftleri. */
class Heap {
  private f: number[] = [];
  private node: number[] = [];
  get size(): number {
    return this.node.length;
  }
  push(f: number, node: number): void {
    this.f.push(f);
    this.node.push(node);
    let i = this.node.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.f[p]! <= this.f[i]!) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.node[0]!;
    const lastF = this.f.pop()!;
    const lastN = this.node.pop()!;
    if (this.node.length > 0) {
      this.f[0] = lastF;
      this.node[0] = lastN;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.node.length && this.f[l]! < this.f[m]!) m = l;
        if (r < this.node.length && this.f[r]! < this.f[m]!) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number): void {
    const f = this.f[a]!;
    this.f[a] = this.f[b]!;
    this.f[b] = f;
    const n = this.node[a]!;
    this.node[a] = this.node[b]!;
    this.node[b] = n;
  }
}

/**
 * Sezgisel: çimende yürüyüşle kuş uçuşu (octile) mesafe. Yol karoları daha ucuz olduğu için
 * tam kabul edilebilir değildir (bulunan yol en kötü durumda %30, pratikte çok az uzun
 * olabilir), ama yolla bölünen tahmin aramayı çok geniş alana yayıyordu (M9'da köylü
 * hareketiyle arama sayısı arttı). Sonuç yine deterministiktir.
 */
function heuristic(x: number, y: number, tx: number, ty: number): number {
  const dx = Math.abs(x - tx);
  const dy = Math.abs(y - ty);
  return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
}

/**
 * `from`'dan `to`'ya karo yolu (iki uç dahil). Yol yoksa null.
 * Başlangıç ve hedef karosu engelli olsa bile kabul edilir (köylü bina kapısında olabilir).
 */
export function findPath(map: WorldMap, grids: Grids, from: Tile, to: Tile, maxExpanded = 20_000, walk?: WalkGrid): Tile[] | null {
  return search(map, grids, from, to, maxExpanded, walk) ? reconstruct(tileIndex(to.x, to.y)) : null;
}

/** Yol ve maliyeti birlikte (tek arama). Rota karo dizinleridir. */
export function findRoute(
  map: WorldMap,
  grids: Grids,
  from: Tile,
  to: Tile,
  maxExpanded: number,
  walk?: WalkGrid,
): { cost: number; tiles: Int32Array } | null {
  if (!search(map, grids, from, to, maxExpanded, walk)) return null;
  const goal = tileIndex(to.x, to.y);
  let len = 0;
  for (let i = goal; i !== -1; i = parent[i]!) len++;
  const tiles = new Int32Array(len);
  for (let i = goal, k = len - 1; i !== -1; i = parent[i]!, k--) tiles[k] = i;
  return { cost: gScore[goal]!, tiles };
}

/**
 * Bir adımın yürüme maliyeti (a → b komşu karolar). Yol: iki karo da yolsa ROAD_SPEED kat hızlı;
 * patika: iki karo da patika ya da yolsa PATH_SPEED kat; ağaç ve çalıya girmek pahalı (walkgrid.ts).
 */
export function stepCost(grids: Grids, walk: WalkGrid | undefined, a: number, b: number, diagonal: boolean): number {
  const base = diagonal ? SQRT2 : 1;
  if (grids.road[a] && grids.road[b]) return base / ROAD_SPEED;
  if (!walk) return base;
  const speed = walk.fast[a] && walk.fast[b] ? PATH_SPEED : 1;
  return (base / speed) * walk.enter[b]!;
}

/**
 * İki karo arasındaki yürüme maliyeti (düz karo = 1, yol = 1/ROAD_SPEED). Yol yoksa null.
 */
export function pathCost(map: WorldMap, grids: Grids, from: Tile, to: Tile, maxExpanded = 20_000, walk?: WalkGrid): number | null {
  return search(map, grids, from, to, maxExpanded, walk) ? gScore[tileIndex(to.x, to.y)]! : null;
}

function search(map: WorldMap, grids: Grids, from: Tile, to: Tile, maxExpanded: number, walk?: WalkGrid): boolean {
  if (!inBounds(from.x, from.y) || !inBounds(to.x, to.y)) return false;
  ensureWork();
  stamp++;
  const start = tileIndex(from.x, from.y);
  const goal = tileIndex(to.x, to.y);
  const open = new Heap();
  gScore[start] = 0;
  parent[start] = -1;
  visitStamp[start] = stamp;
  open.push(heuristic(from.x, from.y, to.x, to.y), start);

  let expanded = 0;
  while (open.size > 0) {
    const cur = open.pop();
    if (cur === goal) return true;
    if (closedStamp[cur] === stamp) continue;
    closedStamp[cur] = stamp;
    if (++expanded > maxExpanded) return false;

    const cx = cur % mapSize();
    const cy = (cur - cx) / mapSize();
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = cx + dx;
        const ny = cy + dy;
        if (!inBounds(nx, ny)) continue;
        const ni = tileIndex(nx, ny);
        if (grids.blocking[ni] || (ni !== goal && !isWalkable(map, grids, nx, ny))) continue;
        // Çaprazda köşe kesme yok: iki yan karo da açık olmalı.
        if (dx !== 0 && dy !== 0 && (!isWalkable(map, grids, cx + dx, cy) || !isWalkable(map, grids, cx, cy + dy))) {
          continue;
        }
        if (closedStamp[ni] === stamp) continue;
        // Adımın maliyeti: iki karonun da yol (patika) olması gerekir ki hızlı yürünsün.
        const g = gScore[cur]! + stepCost(grids, walk, cur, ni, dx !== 0 && dy !== 0);
        if (visitStamp[ni] !== stamp || g < gScore[ni]!) {
          visitStamp[ni] = stamp;
          gScore[ni] = g;
          parent[ni] = cur;
          open.push(g + heuristic(nx, ny, to.x, to.y), ni);
        }
      }
    }
  }
  return false;
}

function reconstruct(goal: number): Tile[] {
  const path: Tile[] = [];
  for (let i = goal; i !== -1; i = parent[i]!) {
    const x = i % mapSize();
    path.push({ x, y: (i - x) / mapSize() });
  }
  return path.reverse();
}

const reachCache = new WeakMap<object, { key: string; grid: Uint8Array }>();

/**
 * Bir karodan yürüyerek ulaşılabilen tüm karolar (1 = ulaşılır). Çapraz adım
 * yalnızca iki yanı da açıksa atıldığı için 4 komşulu taşma yeterlidir.
 * Sonuç `cacheOwner` + `version` için önbelleğe alınır.
 */
export function reachableFrom(
  map: WorldMap,
  grids: Grids,
  from: Tile,
  cacheOwner?: object,
  version?: number,
): Uint8Array {
  const key = `${version}:${from.x},${from.y}`;
  if (cacheOwner) {
    const c = reachCache.get(cacheOwner);
    if (c && c.key === key) return c.grid;
  }
  const n = mapSize() * mapSize();
  const grid = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  if (isWalkable(map, grids, from.x, from.y)) {
    const s = from.y * mapSize() + from.x;
    grid[s] = 1;
    queue[tail++] = s;
  }
  while (head < tail) {
    const i = queue[head++]!;
    const x = i % mapSize();
    const y = (i - x) / mapSize();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (!isWalkable(map, grids, nx, ny)) continue;
      const j = ny * mapSize() + nx;
      if (grid[j]) continue;
      grid[j] = 1;
      queue[tail++] = j;
    }
  }
  if (cacheOwner) reachCache.set(cacheOwner, { key, grid });
  return grid;
}
