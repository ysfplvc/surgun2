import * as THREE from 'three';
import { meadow, flowerPatch } from './botany';
import { naturalMaterial } from './materials';
import { coloredMerge, GEO, lambert } from './kit';

/**
 * Doğa modelleri: arazide yüzlerce/binlerce kez örneklenen (InstancedMesh) şekiller.
 *
 * Bu dosya yalnızca GEOMETRİ üretir; yerleştirme, mevsim rengi ve büyüme `terrain-view.ts`'tedir.
 * Kurallar:
 * - Her geometri köşe rengi (`color` özniteliği) taşır; `coloredMerge` bunu kendisi ekler.
 *   Taç ve ot geometrilerinde köşe rengi mevsim rengiyle ÇARPILIR: beyaz = tam mevsim rengi,
 *   koyu gri = gölgeli iç kısım. Gövde, kütük ve kayada köşe rengi gerçek renktir.
 * - Model tabanı y = 0'da, merkezi (0, 0)'dadır; boyutlar tam büyümüş hal için (1 birim = 1 karo).
 *   Büyüme ve çeşitlilik ölçekle yapılır (fidan ~0,3 kat).
 * - Çeşit dizileri boş olamaz; terrain-view her karoya karo karmasıyla bir çeşit seçer
 *   (her çeşit ayrı bir çizim çağrısıdır, o yüzden türe 2–4 çeşit yeter).
 */

export interface TreeModel {
  /** Gövde ve dallar: gerçek renkli, mevsimle değişmez. */
  trunk: THREE.BufferGeometry;
  /** Taç: köşe rengi mevsim rengiyle çarpılır, rüzgârda sallanır. */
  crown: THREE.BufferGeometry;
}

/** Normalleri ortak köşelerde yumuşat, alt kapakların gölgesini koru.
 * Siluet ve iç gölge kurulumda çeşitlenir, üçgen sayısı değişmez.
 */
function weather(geo: THREE.BufferGeometry, kind: 'crown' | 'bark' | 'rock'): THREE.BufferGeometry {
  const pos = geo.getAttribute('position'),
    colors = geo.getAttribute('color');
  const sums = new Map<string, THREE.Vector3>();
  const key = (i: number) => [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => Math.round(v * 1000)).join(',');
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const wave = Math.sin(x * 17 + z * 3 + y * 6) * Math.cos(z * 14 - y * 5);
    const scale = 1 + wave * (kind === 'crown' ? 0.16 : 0.075);
    const bend = kind === 'crown' ? 0.055 * Math.sin(y * 4) : kind === 'bark' ? 0.041 * Math.sin(y * 4.8) : 0;
    const lift = kind === 'crown' ? 0.17 * wave * Math.hypot(x, z) : 0;
    const taper = kind === 'bark' ? 1.24 - 0.36 * Math.min(1, y) : 1;
    pos.setXYZ(i, x * scale * taper + bend, y + lift, z * scale * taper);
    const foot = THREE.MathUtils.smoothstep(y, 0, kind === 'crown' ? 1.6 : 0.5);
    const tint = (0.72 + 0.56 * foot) * (1 + wave * 0.15);
    const moss = kind === 'rock' && y < 0.29 ? Math.max(0, 0.53 + wave * 0.65) : 0;
    colors.setXYZ(i, colors.getX(i) * tint * (1 - 0.39 * moss), colors.getY(i) * tint, colors.getZ(i) * tint * (1 - 0.51 * moss));
  }
  geo.computeVertexNormals();
  const normals = geo.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(normals, i);
    if (n.y < -0.6) continue;
    const k = key(i);
    const sum = sums.get(k);
    if (sum) sum.add(n);
    else sums.set(k, n.clone());
  }
  for (let i = 0; i < pos.count; i++) {
    n.fromBufferAttribute(normals, i);
    const sum = sums.get(key(i));
    if (n.y < -0.6 || !sum) continue;
    n.lerp(sum.normalize(), kind === 'rock' ? 0.48 : 0.69).normalize();
    normals.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

function softenTree(tree: TreeModel): TreeModel {
  weather(tree.trunk, 'bark');
  weather(tree.crown, 'crown');
  return tree;
}

const BARK = 0x6b4a2b;
const BARK_DARK = 0x52361f;
const PINE_BARK = 0x7c4e30;
const BIRCH_BARK = 0xb8afa0;

/** Altı sarkık dal ucu ve aralarındaki oyuklar. Üst ve alt yüzlerin normalleri ayrıdır. */
function boughLayer(): THREE.BufferGeometry {
  const pos: number[] = [],
    uv: number[] = [];
  const rim = (i: number): [number, number, number] => {
    const angle = (i * Math.PI) / 6;
    const radius = i % 2 ? 0.33 : 0.54;
    return [Math.cos(angle) * radius, i % 2 ? 0.23 : -0.035, Math.sin(angle) * radius];
  };
  for (let i = 0; i < 12; i++) {
    const a = rim(i),
      b = rim(i + 1);
    pos.push(...b, ...a, 0, 1, 0, ...a, ...b, 0, 0.085, 0);
    uv.push((i + 1) / 12, b[1] + 0.05, i / 12, a[1] + 0.05, (i + 0.5) / 12, 1, i / 12, 0, (i + 1) / 12, 0, (i + 0.5) / 12, 0.12);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

const BOUGHS = boughLayer();

/**
 * İğne yapraklı ağaç çeşitleri (her biri gövde + taç ≤ 150 üçgen):
 * 1) Sivri ladin (4 katlı dar külah), 2) Katmanlı köknar (geniş, 5 katlı), 3) Seyrek/uzun çam (yüksek gövde + üst öbekler).
 */
export function coniferModels(): TreeModel[] {
  // 1. Sivri ladin (130 üçgen: gövde 34 + taç 96)
  const spruce: TreeModel = {
    trunk: coloredMerge([
      { geo: GEO.cyl6, color: BARK, s: [0.18, 0.68, 0.18], p: [0, 0, 0] },
      { geo: GEO.cone4, color: BARK_DARK, s: [0.28, 0.22, 0.28], p: [0, 0, 0] },
    ]),
    crown: coloredMerge([
      { geo: BOUGHS, color: 0x9e9e9e, s: [1.12, 0.72, 1.12], p: [0, 0.42, 0], rotY: 0 },
      { geo: BOUGHS, color: 0xbcbcbc, s: [0.92, 0.68, 0.92], p: [0, 0.84, 0], rotY: 0.45 },
      { geo: BOUGHS, color: 0xdedede, s: [0.7, 0.62, 0.7], p: [0, 1.24, 0], rotY: 0.9 },
      { geo: BOUGHS, color: 0xffffff, s: [0.46, 0.64, 0.46], p: [0, 1.6, 0], rotY: 1.35 },
    ]),
  };

  // 2. Katmanlı köknar (144 üçgen: gövde 34 + taç 110)
  const fir: TreeModel = {
    trunk: coloredMerge([
      { geo: GEO.cyl6, color: 0x5e4026, s: [0.22, 0.78, 0.22], p: [0, 0, 0] },
      { geo: GEO.cone4, color: BARK_DARK, s: [0.32, 0.24, 0.32], p: [0, 0, 0] },
    ]),
    crown: coloredMerge([
      { geo: BOUGHS, color: 0x989898, s: [1.32, 0.56, 1.32], p: [0, 0.44, 0], rotY: 0.1 },
      { geo: BOUGHS, color: 0xb8b8b8, s: [1.1, 0.54, 1.1], p: [0, 0.78, 0], rotY: 0.6 },
      { geo: BOUGHS, color: 0xd8d8d8, s: [0.84, 0.52, 0.84], p: [0, 1.12, 0], rotY: 1.1 },
      { geo: BOUGHS, color: 0xf0f0f0, s: [0.58, 0.48, 0.58], p: [0, 1.44, 0], rotY: 0.3 },
      { geo: GEO.cone, color: 0xffffff, s: [0.34, 0.4, 0.34], p: [0, 1.72, 0], rotY: 0.8 },
    ]),
  };

  // 3. Seyrek / uzun çam (142 üçgen: gövde 58 + taç 84)
  const pine: TreeModel = {
    trunk: coloredMerge([
      { geo: GEO.cyl6, color: PINE_BARK, s: [0.18, 1.32, 0.18], p: [0, 0, 0], rotZ: 0.04 },
      { geo: GEO.cone4, color: BARK_DARK, s: [0.28, 0.22, 0.28], p: [0, 0, 0] },
      { geo: GEO.box, color: BARK, s: [0.06, 0.44, 0.06], p: [-0.04, 0.96, 0.03], rotY: 0.3, rotZ: 0.75 },
      { geo: GEO.box, color: BARK, s: [0.06, 0.42, 0.06], p: [0.04, 1.12, -0.04], rotY: -0.4, rotZ: -0.7 },
    ]),
    crown: coloredMerge([
      { geo: GEO.ico, color: 0xa4a4a4, s: [0.66, 0.34, 0.62], p: [-0.34, 1.12, 0.12], rotY: 0.4 },
      { geo: GEO.ico, color: 0xc8c8c8, s: [0.68, 0.36, 0.64], p: [0.32, 1.32, -0.14], rotY: 1.2 },
      { geo: GEO.ico, color: 0xe6e6e6, s: [0.92, 0.44, 0.88], p: [0, 1.54, 0.02], rotY: 0.7 },
      { geo: BOUGHS, color: 0xffffff, s: [0.68, 0.36, 0.68], p: [0.02, 1.8, 0] },
    ]),
  };

  return [spruce, fir, pine].map(softenTree);
}

/**
 * Geniş yapraklı ağaç çeşitleri (her biri gövde + taç ≤ 150 üçgen):
 * 1) Yuvarlak meşe, 2) Uzun kavak / huş, 3) Geniş ıhlamur.
 */
export function broadleafModels(): TreeModel[] {
  // 1. Yuvarlak meşe (138 üçgen: gövde 58 + taç 80)
  const oak: TreeModel = {
    trunk: coloredMerge([
      { geo: GEO.cyl6, color: 0x66462a, s: [0.24, 0.88, 0.24], p: [0, 0, 0] },
      { geo: GEO.cone4, color: BARK_DARK, s: [0.36, 0.24, 0.36], p: [0, 0, 0] },
      { geo: GEO.box, color: 0x5a3d24, s: [0.08, 0.46, 0.08], p: [-0.04, 0.56, 0.04], rotY: 0.4, rotZ: 0.62 },
      { geo: GEO.box, color: 0x5a3d24, s: [0.08, 0.46, 0.08], p: [0.04, 0.62, -0.04], rotY: -0.5, rotZ: -0.58 },
    ]),
    crown: coloredMerge([
      { geo: GEO.ico, color: 0x9c9c9c, s: [0.92, 0.68, 0.9], p: [0, 0.62, 0] },
      { geo: GEO.ico, color: 0xc8c8c8, s: [0.76, 0.64, 0.74], p: [-0.3, 0.82, 0.22], rotY: 0.7 },
      { geo: GEO.ico, color: 0xdcdcdc, s: [0.78, 0.66, 0.76], p: [0.3, 0.88, -0.18], rotY: 1.9 },
      { geo: GEO.ico, color: 0xffffff, s: [0.86, 0.68, 0.84], p: [0.02, 1.12, 0.04], rotY: 0.3 },
    ]),
  };

  // 2. Uzun kavak / huş (118 üçgen: gövde 58 + taç 60)
  const birch: TreeModel = {
    trunk: coloredMerge([
      { geo: GEO.cyl6, color: BIRCH_BARK, s: [0.15, 0.96, 0.15], p: [0, 0, 0] },
      { geo: GEO.cone4, color: 0x5c5348, s: [0.22, 0.22, 0.22], p: [0, 0, 0] },
      { geo: GEO.box, color: 0x9c9284, s: [0.055, 0.42, 0.055], p: [0.02, 0.66, -0.02], rotZ: -0.35 },
      { geo: GEO.box, color: 0x9c9284, s: [0.055, 0.38, 0.055], p: [-0.02, 0.72, 0.02], rotZ: 0.35 },
    ]),
    crown: coloredMerge([
      { geo: GEO.ico, color: 0xa4a4a4, s: [0.74, 0.84, 0.72], p: [0, 0.64, 0] },
      { geo: GEO.ico, color: 0xd4d4d4, s: [0.7, 0.86, 0.68], p: [0.06, 1.12, -0.05], rotY: 1.1 },
      { geo: GEO.ico, color: 0xffffff, s: [0.52, 0.74, 0.52], p: [-0.04, 1.56, 0.04], rotY: 2.3 },
    ]),
  };

  // 3. Geniş ıhlamur (138 üçgen: gövde 58 + taç 80)
  const linden: TreeModel = {
    trunk: coloredMerge([
      { geo: GEO.cyl6, color: 0x704e32, s: [0.21, 0.92, 0.21], p: [0, 0, 0] },
      { geo: GEO.cone4, color: BARK_DARK, s: [0.32, 0.22, 0.32], p: [0, 0, 0] },
      { geo: GEO.box, color: 0x634328, s: [0.075, 0.44, 0.075], p: [0.04, 0.6, 0.04], rotY: 0.6, rotZ: -0.55 },
      { geo: GEO.box, color: 0x634328, s: [0.075, 0.44, 0.075], p: [-0.04, 0.64, -0.04], rotY: -0.6, rotZ: 0.55 },
    ]),
    crown: coloredMerge([
      { geo: GEO.ico, color: 0x9a9a9a, s: [1.08, 0.64, 1.04], p: [0, 0.66, 0] },
      { geo: GEO.ico, color: 0xc6c6c6, s: [0.76, 0.6, 0.74], p: [0.28, 0.84, 0.24], rotY: 0.9 },
      { geo: GEO.ico, color: 0xd6d6d6, s: [0.78, 0.62, 0.76], p: [-0.26, 0.88, -0.22], rotY: 2.1 },
      { geo: GEO.ico, color: 0xffffff, s: [0.82, 0.64, 0.8], p: [0, 1.16, 0], rotY: 0.4 },
    ]),
  };

  return [oak, birch, linden].map(softenTree);
}

/** Vadiyi çevreleyen tepelerdeki uzak orman: üç katlı basık piramit, 24 üçgen (binlercesi çizilir). */
export function hillConiferGeometry(): THREE.BufferGeometry {
  return coloredMerge([
    // Vadi içindeki iğne yapraklılarla aynı parlaklıkta; basık katlar kışın kar tutar.
    { geo: GEO.pyramid, color: 0xc8c8c8, s: [1.15, 0.75, 1.15], p: [0, 0.35, 0] },
    { geo: GEO.pyramid, color: 0xe6e6e6, s: [0.92, 0.72, 0.92], p: [0, 0.8, 0], rotY: Math.PI / 4 },
    { geo: GEO.pyramid, color: 0xffffff, s: [0.66, 0.75, 0.66], p: [0, 1.25, 0] },
  ]);
}

/** Altıgen düz kesit diski (6 üçgen): kütük üstü açık kesit halkası için. */
function makeDisk6(): THREE.BufferGeometry {
  const verts: number[] = [];
  for (let i = 0; i < 6; i++) {
    const a0 = (i / 6) * Math.PI * 2;
    const a1 = ((i + 1) / 6) * Math.PI * 2;
    verts.push(0, 0, 0, Math.cos(a1) * 0.5, 0, Math.sin(a1) * 0.5, Math.cos(a0) * 0.5, 0, Math.sin(a0) * 0.5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((verts.length / 3) * 2), 2));
  g.computeVertexNormals();
  return g;
}

const DISK6 = makeDisk6();

/**
 * Kesilmiş ağaç kütükleri (her biri ≤ 40 üçgen):
 * 1) Düz kesik kütük (kök genişlemeli, açık kesit halkalı), 2) Kırık / çentikli kütük.
 */
export function stumpModels(): THREE.BufferGeometry[] {
  // 1. Düz kesik kütük (40 üçgen: 24 + 10 + 6)
  const clean = coloredMerge([
    { geo: GEO.cyl6, color: BARK, s: [0.24, 0.16, 0.24], p: [0, 0, 0] },
    { geo: GEO.cone4, color: BARK_DARK, s: [0.34, 0.1, 0.34], p: [0, 0, 0] },
    { geo: DISK6, color: 0xd2ac74, s: [0.21, 1, 0.21], p: [0, 0.162, 0] },
  ]);

  // 2. Kırık / çentikli kütük (38 üçgen: 24 + 6 + 8)
  const jagged = coloredMerge([
    { geo: GEO.cyl6, color: 0x5e4026, s: [0.23, 0.14, 0.23], p: [0, 0, 0] },
    { geo: DISK6, color: 0xc8a068, s: [0.2, 1, 0.2], p: [0, 0.142, 0] },
    { geo: GEO.pyramid, color: 0xbc945e, s: [0.13, 0.15, 0.12], p: [0.04, 0.13, 0.02], rotY: 0.4, rotZ: -0.25 },
  ]);

  return [clean, jagged];
}

/**
 * Kaya karolarındaki kayalar (her biri ≤ 60 üçgen, ~1 karo genişliğinde).
 * Örnek rengi (demirli kayada pas tonu) köşe rengiyle çarpılır.
 * 1) Yassı kaya, 2) İri köşeli blok, 3) 3 taşlık küme.
 */
export function oreOutcrop() {
  const parts: Parameters<typeof coloredMerge>[0] = [];
  for (let i = 0; i < 4; i++) {
    parts.push({
      geo: GEO.dodeca,
      color: i % 2 ? 0x96817a : 0x655655,
      s: [1.04 - 0.114 * i, 0.47, 0.83 - i * 0.09],
      p: [0.038 * i, 0.166 * i - 0.164, 0.01 * i],
      rotZ: 0.18,
      rotY: 0.12 * i,
    });
    parts.push({
      geo: GEO.dodeca,
      color: i % 2 ? 0xe49353 : 0xa94c28,
      s: [1.014 - 0.115 * i, 0.185, 0.85 - i * 0.09],
      p: [0.038 * i, 0.166 * i - 0.033, 0.01 * i],
      rotZ: 0.18,
      rotY: 0.12 * i,
    });
  }
  return weather(coloredMerge(parts), 'rock');
}

export function rockModels(): THREE.BufferGeometry[] {
  // 1. Yassı kaya (56 üçgen: 36 + 20)
  const flat = coloredMerge([
    { geo: GEO.dodeca, color: 0x96928a, s: [1.18, 0.62, 1.02], p: [0, -0.18, 0] },
    { geo: GEO.ico, color: 0xa6a29a, s: [0.72, 0.42, 0.64], p: [0.14, 0.06, -0.08], rotY: 0.7 },
  ]);

  // 2. İri köşeli blok (56 üçgen: 36 + 20)
  const boulder = coloredMerge([
    { geo: GEO.dodeca, color: 0x8c8880, s: [1.02, 1.08, 0.94], p: [0, -0.28, 0], rotY: 0.4 },
    { geo: GEO.ico, color: 0x7c7870, s: [0.66, 0.68, 0.62], p: [-0.28, -0.18, 0.18], rotY: 1.5 },
  ]);

  // 3. 3 taşlık küme (60 üçgen: 20 + 20 + 20)
  const cluster = coloredMerge([
    { geo: GEO.ico, color: 0x96928a, s: [0.78, 0.74, 0.72], p: [-0.16, -0.18, -0.1], rotY: 0.2 },
    { geo: GEO.ico, color: 0x827e76, s: [0.58, 0.54, 0.56], p: [0.28, -0.14, 0.16], rotY: 1.4 },
    { geo: GEO.ico, color: 0xa4a098, s: [0.42, 0.36, 0.4], p: [-0.22, -0.08, 0.32], rotY: 2.3 },
  ]);

  return [flat, boulder, cluster].map((g) => weather(g, 'rock'));
}

/**
 * Çalılar (her biri ≤ 80 üçgen): orman kenarı ve kıyıda seyrek.
 * Köşe rengi mevsim (ot/yaprak) rengiyle çarpılır:
 * 1) Yuvarlak çalı, 2) Yayvan çalı, 3) Böğürtlenli çalı.
 */
export function bushModels(): THREE.BufferGeometry[] {
  // 1. Yuvarlak çalı
  const round = coloredMerge([
    { geo: GEO.ico, color: 0x9e9e9e, s: [0.54, 0.38, 0.52], p: [0, 0, 0] },
    { geo: GEO.ico, color: 0xd4d4d4, s: [0.38, 0.32, 0.38], p: [-0.14, 0.08, 0.1], rotY: 0.8 },
    { geo: GEO.ico, color: 0xffffff, s: [0.4, 0.34, 0.38], p: [0.12, 0.14, -0.06], rotY: 1.9 },
  ]);

  // 2. Yayvan çalı (60 üçgen)
  const wide = coloredMerge([
    { geo: GEO.ico, color: 0x9a9a9a, s: [0.72, 0.28, 0.64], p: [0, -0.02, 0] },
    { geo: GEO.ico, color: 0xd0d0d0, s: [0.44, 0.26, 0.42], p: [0.22, 0.04, 0.14], rotY: 0.5 },
    { geo: GEO.ico, color: 0xffffff, s: [0.46, 0.28, 0.44], p: [-0.1, 0.1, -0.06], rotY: 1.6 },
  ]);

  // 3. Meyveler yalnız olgunlaşınca WildView üzerinden eklenir.
  const berry = coloredMerge([
    { geo: GEO.ico, color: 0xa4a4a4, s: [0.58, 0.38, 0.56], p: [0, 0, 0] },
    { geo: GEO.ico, color: 0xf2f2f2, s: [0.42, 0.32, 0.42], p: [0.08, 0.12, 0.04], rotY: 1.1 },
    { geo: GEO.ico, color: 0xc1d4af, s: [0.37, 0.24, 0.37], p: [-0.109, 0.098, -0.07] },
    { geo: GEO.ico, color: 0xe3ecb4, s: [0.31, 0.28, 0.3], p: [0.076, 0.14, -0.089] },
  ]);

  return [round, wide, berry].map((g) => weather(g, 'crown'));
}

export function tuftGeometry() {
  return meadow();
}
export function flowerGeometry() {
  return flowerPatch();
}

/** Yakın planda kökler ve gövdenin çevresindeki ince dallar. */
export function orchardWood() {
  const parts: Parameters<typeof coloredMerge>[0] = [];
  const segment = (x: number, y: number, z: number, length: number, width: number, a: number, bend: number, tip = false) => {
    parts.push({
      geo: tip ? GEO.cone4 : GEO.cyl6,
      color: tip ? 0x735037 : 0x674027,
      s: [width, length, width],
      p: [x, y, z],
      rotZ: -bend,
      rotY: a,
    });
    const radius = Math.sin(bend) * length;
    return [x + radius * Math.cos(a), y + length * Math.cos(bend), z - radius * Math.sin(a)] as const;
  };
  segment(0, 0, 0, 0.42, 0.173, 0, 0.087);
  segment(0.035, 0.39, 0, 0.38, 0.132, 0, -0.18);
  for (let i = 0; i < 6; i++) {
    const a = i * 2.4;
    segment(0, 0.14, 0, 0.29, 0.13, a, 2.13, true);
    const elbow = segment(0.018, 0.43 + i * 0.044, 0, 0.383, 0.078, a, 0.68 + 0.21 * Math.cos(a));
    const fork = segment(...elbow, 0.32, 0.047, a + 0.5, 0.15 + 0.5 * Math.sin(a));
    segment(...elbow, 0.31, 0.049, a - 0.41, 1.08, true);
    segment(...fork, 0.31, 0.042, a, 0.38, true);
    segment(...fork, 0.235, 0.029, a + 1.76, 0.87, true);
  }
  return weather(coloredMerge(parts), 'bark');
}
export function rootsAndLimbs() {
  const parts: Parameters<typeof coloredMerge>[0] = [];
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    parts.push({
      geo: GEO.cone4,
      color: BARK_DARK,
      s: [0.119, 0.27 + 0.025 * (i % 3), 0.11],
      p: [0.027 * Math.cos(a), 0.108, -0.027 * Math.sin(a)],
      rotZ: -1.96,
      rotY: a,
    });
    parts.push({ geo: GEO.cone4, color: BARK, s: [0.064, 0.43, 0.063], p: [0.02, 0.42 + i * 0.062, 0], rotY: a, rotZ: -0.68 - i * 0.095 });
  }
  return coloredMerge(parts);
}
export function crownTips(pine: boolean) {
  const parts: Parameters<typeof coloredMerge>[0] = [];
  for (let i = 0; i < (pine ? 14 : 8); i++) {
    const a = i * 2.4,
      y = pine ? 0.51 + i * 0.072 : 0.765 + (i % 4) * 0.108;
    const radius = pine ? 0.455 - i * 0.018 : 0.45 - i * 0.012;
    const width = pine ? 0.32 - i * 0.007 : 0.426;
    parts.push({
      geo: pine ? GEO.cone4 : GEO.ico,
      color: i % 2 ? 0xbcc5a9 : 0xe1e7cb,
      s: [width, pine ? 0.425 : 0.42, width * 0.97],
      p: [radius * Math.cos(a), y, -radius * Math.sin(a)],
      rotY: a,
      rotZ: pine ? 0.48 : 0,
    });
  }
  return weather(coloredMerge(parts), 'crown');
}
export function fallenWood() {
  return coloredMerge([
    { geo: GEO.log, color: 0x513c27, s: [0.73, 0.146, 0.142], p: [0, 0, 0] },
    { geo: GEO.log, color: 0xb18c61, s: [0.745, 0.105, 0.109], p: [0, 0.018, 0] },
    { geo: GEO.ico, color: 0x627331, s: [0.42, 0.058, 0.096], p: [-0.103, 0.116, 0.019] },
    { geo: GEO.cone4, color: 0x534225, s: [0.086, 0.205, 0.071], p: [0.155, 0.06, 0], rotX: 0.7, rotZ: -0.46 },
  ]);
}

/**
 * Arazinin doğa malzemeleri: hepsi köşe renkli. Mevsimlik olanların rengini TerrainView
 * (ve vitrin) her karede ayarlar; bina modellerindeki `SEASONAL` malzemelerinden ayrıdır
 * çünkü onlar köşe rengi kullanmaz.
 */
export const NATURE = {
  leaves: naturalMaterial('foliage', 0x5d9a3e, { snow: true, vertexColors: true, wind: { amp: 0.035, base: 0.5 } }),
  needles: naturalMaterial('foliage', 0x3f6f3a, { snow: true, vertexColors: true, wind: { amp: 0.025, base: 0.4 } }),
  bush: naturalMaterial('foliage', 0x6a9a40, { snow: true, vertexColors: true, wind: { amp: 0.04, base: 0.1 } }),
  tuft: naturalMaterial('blade', 0x829c46, { snow: true, wind: { amp: 0.27, base: 0, speed: 2.25 } }),
  bark: naturalMaterial('bark', 0xffffff, { vertexColors: true }),
  stump: naturalMaterial('bark', 0xffffff, { snow: true, vertexColors: true }),
  ore: Object.assign(naturalMaterial('rock', 0xffffff, { snow: true }), { metalness: 0.39, roughness: 0.61 }),
  rock: naturalMaterial('rock', 0xffffff, { snow: true, vertexColors: true }),
  flower: naturalMaterial('blade', 0xffffff, { snow: true, wind: { amp: 0.21, base: 0, speed: 2.25 } }),
};
