import * as THREE from 'three';
import { coloredMerge, GEO, lambert } from './kit';

/**
 * Köprü modelleri: su üstündeki yol karolarına konan parçalar (InstancedMesh).
 *
 * Bu dosya parça GEOMETRİSİNİ ve parçaların hangi karoya, hangi yönde konacağını üretir;
 * çizim terrain-view.ts'te (ve vitrinde, ?b=bridge) yapılır.
 * Kurallar:
 * - Parçalar köşe renklidir (`coloredMerge`), köşe rengi GERÇEK renktir; tek malzeme `BRIDGE_MATERIAL`.
 * - Yükseklikler: kara y = 0, su yüzü y = -0,14, nehir yatağı y = -0,55. Döşemenin üstü
 *   y ≈ 0,08–0,12'de kalmalı (köylüler köprüde y = 0 civarında yürür).
 * - Her parça yerel koordinatta, aşağıda yazan yöne göre tasarlanır; döndürme yerleştirmede yapılır.
 * - Üçgen bütçeleri (örnek başına): döşeme ≤ 160, köşe ≤ 200, uç ≤ 160, ayak ≤ 80.
 *   Köprüler azdır (her biri en çok 8 karo), bütçe bu yüzden ağaçlardan geniştir.
 */

export interface BridgeModels {
  /** Düz döşeme: merkez (0,0), yerel x boyunca 1 karo (x -0,5…0,5), korkuluklar ±z kenarında (yaklaşık 0,8 genişlik). */
  deck: THREE.BufferGeometry;
  /** Dönüş karosu: merkez (0,0), yolu yerel -x kenarından +z kenarına bağlar; dış köşede korkuluk. */
  corner: THREE.BufferGeometry;
  /**
   * Kıyı ucu (köprü başı): orijin karonun su tarafı kenarındadır; yerel -x KARA, +x köprü.
   * Kara üstünde ~0,5 birim uzanan rampa/taş ayak ve korkuluk başı direkleri.
   */
  end: THREE.BufferGeometry;
  /** Ayak: merkez (0,0), nehir yatağından (y -0,55) döşeme altına çıkan direkler; yerel z boyunca dizilir. */
  pier: THREE.BufferGeometry;
}

const WOOD = 0x8a6038;
const WOOD_DARK = 0x5e4128;
const PLANK = 0xa87d4b;
const PLANK_LIGHT = 0xb68b58;
const PLANK_DARK = 0x976e3f;
const STONE = 0xaba79d;
const STONE_DARK = 0x8a867d;
const BED_Y = -0.55;

/** Köprü parçaları: döşeme (156), köşe (192), köprü başı (160) ve nehir ayağı (72 üçgen). */
export function bridgeModels(): BridgeModels {
  // 1. Düz döşeme (≤ 160): 5 enine yıpranmış kalas, 2 boyuna kiriş, 2 yanda çift tırabzanlı korkuluk ve direkler.
  const deckPlanks = [PLANK, PLANK_DARK, PLANK_LIGHT, PLANK, WOOD];
  const deck = coloredMerge([
    ...deckPlanks.map((color, i) => ({
      geo: GEO.box,
      color,
      s: [0.182, 0.05, 0.8] as [number, number, number],
      p: [-0.4 + i * 0.2, 0.05, 0] as [number, number, number],
    })),
    // Altta iki boyuna kiriş (bitişik karolarla kesintisiz birleşir)
    { geo: GEO.box, color: WOOD_DARK, s: [1, 0.07, 0.09], p: [0, -0.02, 0.28] },
    { geo: GEO.box, color: WOOD_DARK, s: [1, 0.07, 0.09], p: [0, -0.02, -0.28] },
    // İki yanda üst tırabzan, ara kuşak ve dikme direkler
    { geo: GEO.box, color: WOOD, s: [1, 0.05, 0.06], p: [0, 0.31, 0.37] },
    { geo: GEO.box, color: WOOD, s: [1, 0.05, 0.06], p: [0, 0.31, -0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [1, 0.035, 0.035], p: [0, 0.19, 0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [1, 0.035, 0.035], p: [0, 0.19, -0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.065, 0.34, 0.065], p: [0, 0.03, 0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.065, 0.34, 0.065], p: [0, 0.03, -0.37] },
  ]);

  // 2. Dönüş karosu (≤ 200): -x kenarını +z kenarına bağlar; dış köşede (+x ve -z) korkuluk, iç köşe açık.
  const cornerPlanks = [PLANK, PLANK_LIGHT, PLANK_DARK, PLANK];
  const corner = coloredMerge([
    // Orta 0,8×0,8 alanda 4 kalas + iki bağlantı kenarına tam oturan uç kalaslar
    ...cornerPlanks.map((color, i) => ({
      geo: GEO.box,
      color,
      s: [0.184, 0.05, 0.8] as [number, number, number],
      p: [-0.3 + i * 0.2, 0.05, 0] as [number, number, number],
    })),
    { geo: GEO.box, color: PLANK_DARK, s: [0.1, 0.05, 0.8], p: [-0.45, 0.05, 0] },
    { geo: GEO.box, color: WOOD, s: [0.8, 0.05, 0.1], p: [0, 0.05, 0.45] },
    // Altta iki kesişen kiriş
    { geo: GEO.box, color: WOOD_DARK, s: [0.82, 0.07, 0.09], p: [-0.09, -0.02, -0.28] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.09, 0.07, 0.82], p: [0.28, -0.02, 0.09] },
    // Dış köşe korkulukları (-z ve +x kenarları)
    { geo: GEO.box, color: WOOD, s: [0.9, 0.05, 0.06], p: [-0.05, 0.31, -0.37] },
    { geo: GEO.box, color: WOOD, s: [0.06, 0.05, 0.9], p: [0.37, 0.31, 0.05] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.9, 0.035, 0.035], p: [-0.05, 0.19, -0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.035, 0.035, 0.9], p: [0.37, 0.19, 0.05] },
    // Dış köşe direği, iki yan ara direk ve iç köşe bitiş babası
    { geo: GEO.box, color: WOOD_DARK, s: [0.08, 0.36, 0.08], p: [0.37, 0.03, -0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.065, 0.34, 0.065], p: [-0.14, 0.03, -0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.065, 0.34, 0.065], p: [0.37, 0.03, 0.14] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.085, 0.35, 0.085], p: [-0.41, 0.03, 0.41] },
  ]);

  // 3. Köprü başı (≤ 160): orijin su/kara kenarında (-x kara, +x köprü); taş ayak, kısa rampa ve kalın baba direkler.
  const end = coloredMerge([
    // Kıyıya oturan taş temel ve iki yan taş başlık
    { geo: GEO.box, color: STONE_DARK, s: [0.28, 0.3, 0.94], p: [-0.08, -0.24, 0] },
    { geo: GEO.box, color: STONE, s: [0.24, 0.14, 0.16], p: [-0.08, 0, 0.39] },
    { geo: GEO.box, color: STONE, s: [0.24, 0.14, 0.16], p: [-0.08, 0, -0.39] },
    // Karaya inen eğimli ahşap rampa kalasları ve yan kirişler
    { geo: GEO.box, color: PLANK, s: [0.16, 0.045, 0.78], p: [-0.1, 0.045, 0], rotZ: 0.15 },
    { geo: GEO.box, color: PLANK_LIGHT, s: [0.16, 0.045, 0.78], p: [-0.27, 0.02, 0], rotZ: 0.15 },
    { geo: GEO.box, color: PLANK_DARK, s: [0.16, 0.045, 0.78], p: [-0.44, -0.005, 0], rotZ: 0.15 },
    { geo: GEO.box, color: WOOD_DARK, s: [0.5, 0.05, 0.07], p: [-0.25, 0.015, 0.35], rotZ: 0.15 },
    { geo: GEO.box, color: WOOD_DARK, s: [0.5, 0.05, 0.07], p: [-0.25, 0.015, -0.35], rotZ: 0.15 },
    // Korkuluk başında kalın direkler, taş şapkalar ve eğimli giriş tırabzanları
    { geo: GEO.box, color: WOOD_DARK, s: [0.1, 0.42, 0.1], p: [0, 0, 0.37] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.1, 0.42, 0.1], p: [0, 0, -0.37] },
    { geo: GEO.pyramid, color: STONE, s: [0.12, 0.06, 0.12], p: [0, 0.42, 0.37] },
    { geo: GEO.pyramid, color: STONE, s: [0.12, 0.06, 0.12], p: [0, 0.42, -0.37] },
    { geo: GEO.box, color: WOOD, s: [0.34, 0.045, 0.055], p: [-0.17, 0.26, 0.37], rotZ: 0.35 },
    { geo: GEO.box, color: WOOD, s: [0.34, 0.045, 0.055], p: [-0.17, 0.26, -0.37], rotZ: 0.35 },
  ]);

  // 4. Nehir ayağı (≤ 80): yataktan (y -0,55) döşeme altına çıkan 2 kazık, üst kiriş başlığı ve çapraz bağ.
  const pier = coloredMerge([
    { geo: GEO.cyl6, color: WOOD_DARK, s: [0.13, 0.62, 0.13], p: [0, BED_Y, 0.3] },
    { geo: GEO.cyl6, color: WOOD_DARK, s: [0.13, 0.62, 0.13], p: [0, BED_Y, -0.3] },
    { geo: GEO.box, color: WOOD, s: [0.14, 0.09, 0.8], p: [0, -0.07, 0] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.06, 0.06, 0.66], p: [0, -0.26, 0], rotX: 0.52 },
  ]);

  return { deck, corner, end, pier };
}

/** Bütün köprü parçalarının malzemesi: köşe rengi gerçek renk, kar tutar. */
export const BRIDGE_MATERIAL = lambert(0xffffff, { snow: true, vertexColors: true });

// ---------------------------------------------------------------------------
// Yerleştirme (Antigravity bu bölüme dokunmaz)

export type BridgePieceId = keyof BridgeModels;

export interface BridgePiece {
  piece: BridgePieceId;
  /** Karo koordinatında parça orijini (karo merkezi x + 0,5 / y + 0,5; uçta kenar). */
  x: number;
  y: number;
  /** Y ekseni etrafında dönüş (radyan). */
  rotY: number;
}

/** Dört komşu yönü: karo (dx, dy). Dünyada x = karo x, z = karo y. */
const DIRS: [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];
const ROTS = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

/** Yerel (x, z) yönünü rotY ile döndürür (THREE'nin Y dönüşüyle aynı). */
function rotate(x: number, z: number, r: number): [number, number] {
  const c = Math.round(Math.cos(r));
  const s = Math.round(Math.sin(r));
  return [x * c + z * s, -x * s + z * c];
}

/** Yerel yönleri verilen dünya yönlerine çeviren dönüş (bulunamazsa 0). */
function rotFor(local: [number, number][], world: [number, number][]): number {
  for (const r of ROTS) {
    const ok = local.every(([lx, lz]) => {
      const [wx, wz] = rotate(lx, lz, r);
      return world.some(([dx, dy]) => dx === wx && dy === wz);
    });
    if (ok) return r;
  }
  return 0;
}

/**
 * Su üstündeki yol karolarından köprü parçalarını çıkarır.
 * `tiles`: su üstündeki yol karoları (x, y); `isRoad`/`isWater`: komşuları sorar.
 */
export function bridgePieces(
  tiles: Iterable<[number, number]>,
  isRoad: (x: number, y: number) => boolean,
  isWater: (x: number, y: number) => boolean,
): BridgePiece[] {
  const out: BridgePiece[] = [];
  for (const [x, y] of tiles) {
    const links = DIRS.filter(([dx, dy]) => isRoad(x + dx, y + dy));
    const cx = x + 0.5;
    const cy = y + 0.5;
    const has = (dx: number, dy: number) => links.some((l) => l[0] === dx && l[1] === dy);
    const alongX = has(1, 0) || has(-1, 0);
    const alongY = has(0, 1) || has(0, -1);
    if (links.length === 2 && alongX && alongY) {
      out.push({ piece: 'corner', x: cx, y: cy, rotY: rotFor([[-1, 0], [0, 1]], links) });
    } else {
      // Düz döşeme (tek bağlantı, kavşak ve bağlantısız karoda da bağlantı eksenine göre).
      const rotY = alongY && !alongX ? Math.PI / 2 : 0;
      out.push({ piece: 'deck', x: cx, y: cy, rotY });
      if ((x + y) % 2 === 0) out.push({ piece: 'pier', x: cx, y: cy, rotY });
    }
    // Kıyıya bağlanan her kenara köprü başı.
    for (const [dx, dy] of links) {
      if (isWater(x + dx, y + dy)) continue;
      out.push({ piece: 'end', x: cx + dx * 0.5, y: cy + dy * 0.5, rotY: rotFor([[-1, 0]], [[dx, dy]]) });
    }
  }
  return out;
}
