import { MAP_GEN, MAP_SIZES, TERRAIN } from '../data/map';
import { createRng, nextFloat, nextInt, type RngState } from './rng';
import type { GameState } from './state';

/**
 * Tohumlu harita üretimi (GDD Bölüm 4).
 *
 * Harita GameState'in içinde saklanmaz: aynı tohum her zaman aynı haritayı
 * verdiği için kayıttan yüklerken yeniden üretilir. Böylece kayıt dosyası küçük kalır.
 * Binaların kapladığı alan haritaya yazılmaz; state.buildings'ten hesaplanır.
 */

export interface WorldMap {
  seed: number;
  size: number;
  /** Karo türü (TERRAIN). */
  terrain: Uint8Array;
  /** 1 = karoda ağaç var (başlangıçta; kesilen ve dikilen ağaçlar state.trees'te). */
  forest: Uint8Array;
  /** 1 = kayalık karoda demir yatağı var. */
  ore: Uint8Array;
  /** Toprak verimi 0..100 (M3'te tarla verimine bağlanacak). */
  fertility: Uint8Array;
  /** En yakın su / kaya / ağaç karosuna uzaklık (8 yönlü adım, en fazla 255). */
  distWater: Uint8Array;
  distRock: Uint8Array;
  distForest: Uint8Array;
  distOre: Uint8Array;
  /** Sürgünlerin vadiye vardığı nokta: köy meydanı buraya kurulur. */
  start: { x: number; y: number };
}

/**
 * Etkin haritanın kenar uzunluğu. Aynı anda tek oyun işlendiği için karo indeksleri bu
 * değere göre hesaplanır; `getMap(state)` ve `generateMap` onu durumun boyutuna ayarlar
 * (simülasyon adımı da her tick başında `getMap` çağırır). Durumdan türetilir, kayda girmez.
 */
let activeSize: number = MAP_SIZES.normal;

/** Etkin haritanın bir kenarındaki karo sayısı. */
export function mapSize(): number {
  return activeSize;
}

export function tileIndex(x: number, y: number): number {
  return y * activeSize + x;
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < activeSize && y < activeSize;
}

// ---------- Gürültü ----------

/** Tamsayı koordinat için tohumlu karma → 0..1 */
function hash2(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

/** Değer gürültüsü 0..1 */
function valueNoise(x: number, y: number, salt: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smooth(x - ix);
  const fy = smooth(y - iy);
  const a = hash2(ix, iy, salt);
  const b = hash2(ix + 1, iy, salt);
  const c = hash2(ix, iy + 1, salt);
  const d = hash2(ix + 1, iy + 1, salt);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Katmanlı gürültü 0..1 */
function fbm(x: number, y: number, salt: number, octaves = 3): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x * freq, y * freq, salt + o * 101) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function range(rng: RngState, [min, max]: readonly [number, number]): number {
  return min + nextFloat(rng) * (max - min);
}

// ---------- Üretim ----------

function paintBlob(
  map: WorldMap,
  cx: number,
  cy: number,
  radius: number,
  salt: number,
  paint: (i: number) => void,
): void {
  const r = Math.ceil(radius + 2);
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      if (!inBounds(x, y)) continue;
      const wobble = (fbm(x * 0.25, y * 0.25, salt, 2) - 0.5) * radius * 0.6;
      if (Math.hypot(x - cx, y - cy) <= radius + wobble) paint(tileIndex(x, y));
    }
  }
}

/** Çok kaynaklı genişlik öncelikli arama: her karonun en yakın kaynağa uzaklığı. */
function distanceField(sources: (i: number) => boolean): Uint8Array {
  const S = activeSize;
  const n = S * S;
  const dist = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < n; i++) {
    if (sources(i)) {
      dist[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const i = queue[head++]!;
    const d = dist[i]!;
    if (d >= 254) continue;
    const x = i % S;
    const y = (i - x) / S;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if ((dx === 0 && dy === 0) || !inBounds(nx, ny)) continue;
        const j = tileIndex(nx, ny);
        if (dist[j]! > d + 1) {
          dist[j] = d + 1;
          queue[tail++] = j;
        }
      }
    }
  }
  return dist;
}

export function generateMap(seed: number, size: number = MAP_SIZES.normal): WorldMap {
  activeSize = size;
  const S = size;
  /** Alan oranı: büyük haritada göl ve kaya yatağı sayısı bununla çarpılır (normalde 1). */
  const area = (S * S) / (MAP_SIZES.normal * MAP_SIZES.normal);
  const rng = createRng((seed ^ 0x5bd1e995) >>> 0);
  const salt = nextInt(rng, 0, 1_000_000);
  const n = S * S;
  const map: WorldMap = {
    seed,
    size: S,
    terrain: new Uint8Array(n),
    forest: new Uint8Array(n),
    ore: new Uint8Array(n),
    fertility: new Uint8Array(n),
    distWater: new Uint8Array(n),
    distRock: new Uint8Array(n),
    distForest: new Uint8Array(n),
    distOre: new Uint8Array(n),
    start: { x: 0, y: 0 },
  };

  // Nehir: haritayı kuzeyden güneye (y ekseni boyunca) kıvrılarak geçer.
  const riverBase = S / 2 + (nextFloat(rng) - 0.5) * S * 0.3;
  const riverX = (y: number) => riverBase + (fbm(y * 0.025, 0.5, salt + 7, 2) - 0.5) * 2 * MAP_GEN.riverMeander;
  for (let y = 0; y < S; y++) {
    const rx = riverX(y);
    const half = MAP_GEN.riverHalfWidth + fbm(y * 0.1, 3.3, salt + 9, 2) * 1.2;
    for (let x = 0; x < S; x++) {
      if (Math.abs(x + 0.5 - rx) <= half) map.terrain[tileIndex(x, y)] = TERRAIN.water;
    }
  }

  // Başlangıç noktası: haritanın ortasına yakın, nehrin bir yakasında.
  const side = nextFloat(rng) < 0.5 ? -1 : 1;
  const sy = Math.round(S / 2 + (nextFloat(rng) - 0.5) * 16);
  const sx = Math.round(riverX(sy) + side * MAP_GEN.startRiverDistance);
  map.start = { x: Math.max(16, Math.min(S - 16, sx)), y: sy };
  const { x: stx, y: sty } = map.start;
  const nearStart = (x: number, y: number, r: number) => Math.hypot(x - stx, y - sty) < r;

  // Göller: başlangıçtan uzakta.
  const lakeCount = Math.round(range(rng, MAP_GEN.lakes) * area);
  for (let l = 0; l < lakeCount; l++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const cx = nextInt(rng, 12, S - 12);
      const cy = nextInt(rng, 12, S - 12);
      const r = range(rng, MAP_GEN.lakeRadius);
      if (nearStart(cx, cy, MAP_GEN.startClearing + r + 6)) continue;
      paintBlob(map, cx, cy, r, salt + 30 + l, (i) => (map.terrain[i] = TERRAIN.water));
      break;
    }
  }

  // Kayalık yataklar: kara üstünde, başlangıç açıklığının dışında.
  const deposits: { x: number; y: number }[] = [];
  const rockCount = Math.round(range(rng, MAP_GEN.rockDeposits) * area);
  for (let k = 0; k < rockCount; k++) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const cx = nextInt(rng, 6, S - 6);
      const cy = nextInt(rng, 6, S - 6);
      if (map.terrain[tileIndex(cx, cy)] !== TERRAIN.grass) continue;
      if (nearStart(cx, cy, MAP_GEN.startClearing + 5)) continue;
      paintRock(map, cx, cy, range(rng, MAP_GEN.rockRadius), salt + 60 + k);
      deposits.push({ x: cx, y: cy });
      break;
    }
  }
  // Başlangıca yakın en az bir taş yatağı olsun (taş ocağı kurulabilsin).
  if (!deposits.some((d) => nearStart(d.x, d.y, MAP_GEN.startRockMaxDistance))) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = nextFloat(rng) * Math.PI * 2;
      const dist = MAP_GEN.startClearing + 5 + nextFloat(rng) * 6;
      const cx = Math.round(stx + Math.cos(angle) * dist);
      const cy = Math.round(sty + Math.sin(angle) * dist);
      if (!inBounds(cx, cy) || map.terrain[tileIndex(cx, cy)] !== TERRAIN.grass) continue;
      paintRock(map, cx, cy, MAP_GEN.rockRadius[0] + 0.5, salt + 99);
      break;
    }
  }

  // Demir yatakları: biri başlangıçla aynı yakada ve yakında (köprü gerekmeden), biri rastgele.
  const startSide = Math.sign(stx + 0.5 - riverX(sty));
  const placeOre = (near: boolean, k: number) => {
    for (let attempt = 0; attempt < 60; attempt++) {
      let cx: number;
      let cy: number;
      if (near) {
        const angle = nextFloat(rng) * Math.PI * 2;
        const dist = MAP_GEN.oreNearDistance[0] + nextFloat(rng) * (MAP_GEN.oreNearDistance[1] - MAP_GEN.oreNearDistance[0]);
        cx = Math.round(stx + Math.cos(angle) * dist);
        cy = Math.round(sty + Math.sin(angle) * dist);
      } else {
        cx = nextInt(rng, 8, S - 8);
        cy = nextInt(rng, 8, S - 8);
      }
      if (cx < 4 || cy < 4 || cx >= S - 4 || cy >= S - 4) continue;
      if (map.terrain[tileIndex(cx, cy)] !== TERRAIN.grass) continue;
      if (near && Math.sign(cx + 0.5 - riverX(cy)) !== startSide) continue;
      if (nearStart(cx, cy, MAP_GEN.startClearing + 3)) continue;
      paintBlob(map, cx, cy, MAP_GEN.oreRadius, salt + 150 + k, (i) => {
        if (map.terrain[i] === TERRAIN.grass || map.terrain[i] === TERRAIN.rock) {
          map.terrain[i] = TERRAIN.rock;
          map.ore[i] = 1;
        }
      });
      return;
    }
  };
  placeOre(true, 0);
  placeOre(false, 1);
  // Büyük haritada uzakta bir demir yatağı daha.
  if (area > 1.5) placeOre(false, 2);

  // Orman ve toprak verimi.
  const waterDist = distanceField((i) => map.terrain[i] === TERRAIN.water);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = tileIndex(x, y);
      const fert = 35 + fbm(x * 0.05, y * 0.05, salt + 200) * 45 + (waterDist[i]! < 7 ? 15 : 0);
      map.fertility[i] = Math.max(0, Math.min(100, Math.round(fert)));
      if (map.terrain[i] !== TERRAIN.grass || waterDist[i]! < 2) continue;
      // Açıklığın kenarına doğru orman yavaşça başlar.
      const d = Math.hypot(x - stx, y - sty);
      const clearingPenalty = d < MAP_GEN.startClearing ? 1 : d < MAP_GEN.startClearing + 6 ? 0.12 : 0;
      if (fbm(x * 0.07, y * 0.07, salt + 300) - clearingPenalty > MAP_GEN.forestThreshold) map.forest[i] = 1;
    }
  }

  map.distWater = waterDist;
  map.distRock = distanceField((i) => map.terrain[i] === TERRAIN.rock);
  map.distForest = distanceField((i) => map.forest[i] === 1);
  map.distOre = distanceField((i) => map.ore[i] === 1);
  return map;
}

function paintRock(map: WorldMap, cx: number, cy: number, r: number, salt: number): void {
  paintBlob(map, cx, cy, r, salt, (i) => {
    if (map.terrain[i] === TERRAIN.grass) map.terrain[i] = TERRAIN.rock;
  });
}

// Aynı tohumu tekrar tekrar üretmemek için küçük önbellek (durum değil; aynı girdi aynı çıktı).
const cache: WorldMap[] = [];

/** Durumun haritası (tohumdan üretilir, önbelleğe alınır). */
/** Etkin harita boyutunu durumunkine ayarlar (her simülasyon adımının başında). */
export function useMapOf(state: Pick<GameState, 'mapSize'>): void {
  activeSize = state.mapSize ?? MAP_SIZES.normal;
}

export function getMap(state: Pick<GameState, 'seed' | 'mapSize'>): WorldMap {
  const size = state.mapSize ?? MAP_SIZES.normal;
  activeSize = size;
  let map = cache.find((m) => m.seed === state.seed && m.size === size);
  if (!map) {
    map = generateMap(state.seed, size);
    cache.unshift(map);
    if (cache.length > 4) cache.pop();
  }
  return map;
}
