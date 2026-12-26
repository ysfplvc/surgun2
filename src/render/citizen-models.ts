import * as THREE from 'three';
import type { Act, Carry } from '../sim/state';
import { GEO } from './kit';

/**
 * Köylü modelleri: yalnızca ŞEKİLLER (gövde, baş, kollar, bacaklar, aletler, yükler).
 *
 * Hareket (yürüme, alet sallama, eğilme, yük tutuşu) burada DEĞİL, `citizen-rig.ts`'te.
 * Bu dosya parçaları "iskeletin" eklem noktalarına göre kurar; iskelet her karede
 * parçaları bu eklemlerden döndürür. Eklem noktaları `RIG` içindedir: oranları
 * değiştirirsen `RIG`'i de buna uydur, hareket kodu yeni değerleri okur.
 *
 * Koordinatlar: 1 birim = 1 karo, y yukarı, köylü **+x yönüne bakar**, +z sağ yanı,
 * ayak tabanı y = 0. Yetişkin boyu ~0,66 birim. Çocuklar aynı parçaların 0,68 katı
 * küçültülmüş hâlidir (çocuk başları kendi oranında ayrı çizilir).
 *
 * Renk: her parça köşe rengiyle (`tinted` ile) kurulur. `tint: 1` olan parçalar
 * köylüye özgü renkle (giysi ya da saç rengi) ÇARPILIR; bu yüzden onları beyaza yakın
 * yap. `tint: 0` olanlar (ten, kemer, ayakkabı, alet) kendi renginde kalır.
 */

import { FIBRE } from './citizen-materials';
export { citizenMaterial } from './citizen-materials';

export const RIG = {
  hip: 0.309,
  legSide: 0.042,
  thigh: 0.143,
  shin: 0.14,
  ankle: 0.036,
  shoulder: { x: 0, y: 0.491, z: 0.094 },
  upper: 0.115,
  fore: 0.114,
  neck: 0.534,
};

/** Köylü görünümleri. Hangi köylünün hangisi olduğuna `citizen-rig.ts` karar verir. */
export type Look = 'man' | 'woman' | 'boy' | 'girl' | 'oldMan' | 'oldWoman';
export const LOOKS: Look[] = ['man', 'woman', 'boy', 'girl', 'oldMan', 'oldWoman'];

/** Gövde biçimi: erkek (tunik) ve kadın (elbise üstü). */
export type Torso = 'male' | 'female';

/** Soluk, toprak tonlu ortaçağ köylü giysi paleti (tint: 1 parçalarla çarpılır). */
export const CLOTH_COLORS: Record<Torso, number[]> = {
  male: [0x586b7d, 0x6f5b46, 0x4f6648, 0x7d513d, 0x87785c, 0x565e66],
  female: [0x9c4f41, 0x8e6e3f, 0x6d5273, 0xa8784d, 0x587364, 0x8f5963],
};
/** Saç renkleri; yaşlılarda `GREY_HAIR`. */
export const HAIR_COLORS = [0x38281c, 0x593b22, 0x846438, 0x26201c, 0xa67e48];
export const GREY_HAIR = [0xb6b2aa, 0xcac6be, 0x96928a];

type Vec3 = [number, number, number];
interface Part {
  geo: THREE.BufferGeometry;
  color: number;
  s: Vec3;
  p: Vec3;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  /** 1: köylüye özgü renkle çarpılır (giysi/saç); 0 ya da yok: kendi renginde kalır. */
  tint?: number;
}

/**
 * Parçaları tek geometride birleştirir: köşe rengi (`color`) ve boyama payı (`aTint`).
 * kit.ts'teki `coloredMerge`'in köylülere özgü hâli.
 */
export function tinted(parts: Part[]): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const geos = parts.map((p) => {
    q.setFromEuler(new THREE.Euler(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0));
    m.compose(new THREE.Vector3(...p.p), q, new THREE.Vector3(...p.s));
    const g = (p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()).applyMatrix4(m);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    c.setHex(p.color);
    const n = g.getAttribute('position').count;
    const atlas = surface(p.color);
    const uv = g.getAttribute('uv');
    for (let i = 0; i < n; i++) {
      uv.setXY(i, ((atlas % 4) + 0.035 + uv.getX(i) * 0.93) / 4, ((atlas >> 2) + 0.035 + uv.getY(i) * 0.93) / 2);
    }
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.setAttribute('aTint', new THREE.Float32BufferAttribute(new Float32Array(n).fill(p.tint ?? 0), 1));
    return g;
  });
  const out = mergeAll(geos);
  geos.forEach((g) => g.dispose());
  return out;
}

function mergeAll(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const total = geos.reduce((s, g) => s + g.getAttribute('position').count, 0);
  const out = new THREE.BufferGeometry();
  for (const [name, size] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 3],
    ['aTint', 1],
  ] as const) {
    const arr = new Float32Array(total * size);
    let o = 0;
    for (const g of geos) {
      const a = g.getAttribute(name).array as Float32Array;
      arr.set(a, o);
      o += a.length;
    }
    out.setAttribute(name, new THREE.Float32BufferAttribute(arr, size));
  }
  return out;
}

// ---------- Köylü şekilleri (ortaçağ silueti, düşük üçgen bütçeli) ----------

const SKIN = 0xe8c49e;
const SKIN_DARK = 0xd6ac82;
const EYE = 0x261e18;
const MOUTH = 0xbd8468;
const LINEN = 0xebe3d3;
const APRON = 0xf0e9da;
const SCARF = 0xefe7d6;
const SCARF_ELDER = 0xdcd4c6;
const CAP_WOOL = 0x5c4d3c;
const RIBBON = 0xb84a3c;
const LEATHER = 0x5b402c;
const LEATHER_DARK = 0x422d1e;
const BRASS = 0xc8a44e;
const HOSE = 0x4c4036;
const SHOE = 0x2c231c;
const WOOD = 0x865d36;
const WOOD_DARK = 0x5c3e24;
const IRON = 0x8a9098;
const IRON_DARK = 0x545860;
const ROPE = 0xc2a676;

/** Gövde: erkekte kemerli ve keseli tunik; kadında omuz atkılı elbise üstü ve önlük üstü. */
// Yatay kesitler [yükseklik, ön-arka yarıçap, en yarıçapı, öne kayma].
// Omuz, bel, çene ve etek kıvrımları aynı sürekli yüzeyden çıkar.
type Row = [number, number, number, number?];
function loft(rows: Row[], folds = 0, sides = 16): THREE.BufferGeometry {
  const xyz: number[] = [],
    uv: number[] = [],
    faces: number[] = [];
  const stride = sides + 1;
  for (let j = 0; j < rows.length; j++) {
    const [y, depth, width, x = 0] = rows[j]!;
    for (let i = 0; i <= sides; i++) {
      const a = 2 * Math.PI * (i / sides - 0.5);
      const r = 1 + folds * Math.sin(7 * a + y * 5);
      xyz.push(x + r * Math.cos(a) * depth, y, r * Math.sin(a) * width);
      uv.push(i / sides, 1 - j / (rows.length - 1));
      if (i === sides || j === rows.length - 1) continue;
      const k = j * stride + i;
      faces.push(k, k + stride, k + 1, k + 1, k + stride, k + stride + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

const oval = new THREE.SphereGeometry(0.5, 10, 7);
const bead = new THREE.SphereGeometry(0.5, 6, 4);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const unit: Vec3 = [1, 1, 1];
const origin: Vec3 = [0, 0, 0];
function part(geo: THREE.BufferGeometry, color: number, s: Vec3 = unit, p: Vec3 = origin, tint = 0, rotZ = 0): Part {
  return { geo, color, s, p, tint, rotZ };
}

function surface(color: number): number {
  switch (color) {
    case SKIN:
    case SKIN_DARK:
    case MOUTH:
      return FIBRE.skin;
    case HAIR:
      return FIBRE.hair;
    case WOOD:
    case WOOD_DARK:
      return FIBRE.wood;
    case BRASS:
    case IRON:
    case IRON_DARK:
      return FIBRE.iron;
    case SHOE:
    case LEATHER:
    case LEATHER_DARK:
    case SOOT:
      return FIBRE.leather;
    case LINEN:
    case ROPE:
    case APRON:
    case SCARF:
      return FIBRE.linen;
    case 0x9a968c:
    case 0xb0aca2:
      return FIBRE.stone;
    default:
      return FIBRE.wool;
  }
}

function torso(female: boolean, simple = false) {
  const waist = female ? 0.054 : 0.062;
  const parts = [
    part(
      loft(
        [
          [0.243, 0, 0],
          [0.245, 0.076, 0.09],
          [0.26, 0.073, 0.086],
          [0.33, waist, waist + 0.008],
          [0.362, waist - 0.006, waist + 0.003],
          [0.415, 0.063, 0.076, 0.003],
          [0.47, 0.063, female ? 0.082 : 0.091],
          [0.498, 0.05, 0.087],
          [0.519, 0.035, 0.044],
          [0.52, 0, 0],
        ],
        0.025,
        simple ? 8 : 16,
      ),
      0xffffff,
      unit,
      origin,
      1,
    ),
    part(cylinder, LEATHER, [waist * 2 + 0.017, 0.025, waist * 2 + 0.031], [0, 0.351, 0]),
    part(GEO.box, BRASS, [0.011, 0.018, 0.027], [waist + 0.008, 0.342, 0]),
    part(oval, LEATHER_DARK, [0.057, 0.064, 0.038], [-0.016, 0.327, waist + 0.025]),
    part(bead, BRASS, [0.008, 0.008, 0.008], [-0.012, 0.332, waist + 0.044]),
    part(cylinder, LINEN, [0.08, 0.016, 0.093], [0, 0.512, 0]),
    part(oval, LINEN, [0.026, 0.053, 0.032], [0.049, 0.49, 0], 0, 0.36),
  ];
  if (simple) return tinted([parts[0]!, parts[1]!, parts[5]!]);
  for (const sign of [-1, 1])
    parts.push(part(oval, female ? SCARF : LEATHER, [0.021, 0.093, 0.022], [0.054, 0.468, sign * 0.024], 0, 0.24));
  if (female) parts.push(part(oval, SCARF, [0.077, 0.125, 0.208], [-0.029, 0.46, 0]));
  return tinted(parts);
}

function skirt() {
  return tinted([
    part(
      loft(
        [
          [0.066, 0, 0],
          [0.068, 0.122, 0.113],
          [0.085, 0.119, 0.109],
          [0.22, 0.084, 0.091],
          [0.308, 0.068, 0.08],
          [0.348, 0.055, 0.06],
        ],
        0.075,
        24,
      ),
      0xffffff,
      unit,
      origin,
      1,
    ),
    part(
      loft(
        [
          [0.106, 0.022, 0.076, 0.097],
          [0.119, 0.023, 0.076, 0.093],
          [0.26, 0.021, 0.062, 0.064],
          [0.341, 0.016, 0.042, 0.047],
        ],
        0.046,
      ),
      APRON,
    ),
  ]);
}

function head(look: Look, simple = false) {
  const child = look === 'boy' || look === 'girl';
  const woman = look === 'woman' || look === 'oldWoman' || look === 'girl';
  const old = look === 'oldMan' || look === 'oldWoman';
  // Uzakta tek tek saç bukleleri ve yüz çizgileri yerine aynı dış hat.
  if (simple) {
    const pieces = [
      part(oval, SKIN, [0.105, 0.127, 0.102], [0, 0.061, 0]),
      part(bead, HAIR, [0.122, 0.09, 0.123], [-0.006, 0.094, 0], 1),
      part(bead, HAIR, [0.08, 0.11, 0.105], [-0.024, 0.075, 0], 1),
      part(bead, SKIN_DARK, [0.018, 0.03, 0.016], [0.052, 0.048, 0]),
    ];
    if (woman) pieces.push(part(bead, HAIR, [0.038, 0.15, 0.039], [-0.066, 0.01, 0], 1, -0.12));
    else if (!child) pieces.push(part(bead, HAIR, [0.063, old ? 0.082 : 0.05, 0.084], [0.03, 0.01, 0], 1));
    const mesh = tinted(pieces);
    if (child) mesh.scale(1.12, 1.12, 1.12);
    return mesh;
  }
  const parts: Part[] = [
    part(
      loft(
        [
          [0.004, 0, 0, 0.02],
          [0.011, 0.031, 0.031, 0.014],
          [0.026, 0.044, 0.041, 0.007],
          [0.048, 0.053, 0.049],
          [0.065, 0.054, 0.048, -0.002],
          [0.087, 0.052, 0.048, -0.004],
          [0.108, 0.041, 0.04, -0.006],
          [0.12, 0.021, 0.024, -0.007],
          [0.124, 0, 0],
        ],
        0,
        20,
      ),
      SKIN,
    ),
    part(oval, SKIN_DARK, [0.019, 0.028, 0.014], [0.053, 0.046, 0], 0, 0.21),
    part(oval, MOUTH, [0.005, 0.005, 0.022], [0.051, 0.03, 0]),
    part(oval, HAIR, [0.084, 0.113, 0.102], [-0.023, 0.077, 0], 1),
    part(oval, HAIR, [0.109, 0.065, 0.107], [-0.003, 0.097, 0], 1),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      part(bead, SKIN_DARK, [0.019, 0.029, 0.014], [-0.005, 0.05, side * 0.049]),
      part(bead, EYE, [0.006, 0.007, 0.009], [0.0485, 0.057, side * 0.019]),
      part(bead, HAIR, [0.007, 0.004, 0.019], [0.048, 0.066, side * 0.02], 1),
      part(oval, HAIR, [0.041, 0.06, 0.019], [0.006, 0.081, side * 0.044], 1, 0.27),
    );
  }
  // Alnı izleyen asimetrik perçemler ve kulak önü tutamları.
  for (let i = 0; i < 8; i++) {
    const z = (i - 3.5) * 0.0115;
    const x = 0.045 * Math.sqrt(1 - (z / 0.054) ** 2);
    const h = 0.028 + 0.009 * Math.cos(1.71 * i);
    const lock = part(bead, HAIR, [0.021, h, 0.019], [x, 0.09 + 0.003 * Math.sin(i), z], 1, -0.23);
    lock.rotX = 0.48;
    parts.push(lock);
  }
  if (!woman && !child) {
    parts.push(part(oval, HAIR, [0.045, old ? 0.08 : 0.044, 0.08], [0.03, old ? 0.002 : 0.015, 0], 1, -0.19));
    for (let i = -3; i <= 3; i++)
      parts.push(part(bead, HAIR, [0.019, old ? 0.076 : 0.033, 0.015], [0.044 - 0.002 * i * i, old ? 0.003 : 0.012, i * 0.01], 1, -0.18));
    for (const side of [-1, 1]) parts.push(part(oval, HAIR, [0.014, 0.011, 0.033], [0.052, 0.035, side * 0.013], 1));
  }
  if (woman) {
    for (let i = 0; i < 6; i++)
      parts.push(part(oval, HAIR, [0.036 - i * 0.003, 0.04, 0.034], [-0.057 - i * 0.004, 0.048 - i * 0.021, 0.006 * (i % 2)], 1));
    parts.push(part(bead, RIBBON, [0.022, 0.012, 0.03], [-0.076, -0.061, 0]));
    if (old) parts.push(part(oval, SCARF, [0.127, 0.104, 0.128], [-0.019, 0.089, 0], 0, 0.35));
  }
  const g = tinted(parts);
  if (child) g.scale(1.12, 1.12, 1.12);
  return g;
}

export type Role = 'builder' | 'farmer' | 'forester' | 'miner' | 'smith' | 'hunter' | 'cleric' | 'trader';
export const ROLES: Role[] = ['builder', 'farmer', 'forester', 'miner', 'smith', 'hunter', 'cleric', 'trader'];
const HAIR = 0xfffafa,
  SOOT = 0x382f2a;

function outfit(role: Role) {
  const parts: Part[] = [];
  if (role === 'builder' || role === 'smith') {
    parts.push(
      part(
        loft(
          [
            [0.2, 0.019, 0.075, 0.073],
            [0.244, 0.022, 0.076, 0.065],
            [0.353, 0.018, 0.065, 0.056],
            [0.407, 0.016, 0.055, 0.059],
            [0.482, 0.014, 0.051, 0.057],
          ],
          0.025,
        ),
        role === 'smith' ? SOOT : LEATHER,
      ),
      part(GEO.box, LEATHER_DARK, [0.018, 0.027, 0.143], [0.072, 0.34, 0]),
      part(GEO.box, BRASS, [0.006, 0.02, 0.027], [0.084, 0.344, 0]),
    );
    for (const side of [-1, 1]) {
      parts.push(part(GEO.box, LEATHER, [0.015, 0.057, 0.015], [0.058, 0.467, side * 0.04], 0, 0.44));
      parts.push(part(bead, BRASS, [0.009, 0.009, 0.009], [0.069, 0.469, side * 0.04]));
      parts.push(part(GEO.box, role === 'smith' ? IRON_DARK : WOOD, [0.012, 0.119, 0.012], [0, 0.26, 0.092], 0, side * 0.23));
    }
    if (role === 'builder') parts.push(part(GEO.box, IRON_DARK, [0.061, 0.025, 0.03], [0, 0.365, 0.094]));
  } else if (role === 'farmer') {
    parts.push(
      part(oval, 0xc09a57, [0.094, 0.101, 0.066], [0.046, 0.313, -0.071]),
      part(cylinder, ROPE, [0.06, 0.015, 0.049], [0.045, 0.35, -0.069]),
    );
  } else if (role === 'hunter' || role === 'cleric') {
    parts.push(
      part(
        loft(
          [
            [role === 'cleric' ? 0.083 : 0.208, 0.065, 0.106, -0.076],
            [0.29, 0.056, 0.102, -0.06],
            [0.47, 0.061, 0.116, -0.028],
            [0.514, 0.054, 0.097],
            [0.531, 0.033, 0.042],
          ],
          0.055,
          20,
        ),
        role === 'cleric' ? 0x634c38 : 0x42513a,
      ),
    );
    if (role === 'hunter') {
      parts.push(part(cylinder, LEATHER, [0.055, 0.216, 0.055], [-0.101, 0.437, 0.045], 0, 0.15));
      for (let i = 0; i < 3; i++) parts.push(part(cylinder, WOOD, [0.008, 0.125, 0.008], [-0.12, 0.53, 0.03 + i * 0.014], 0, 0.14));
      for (let i = 0; i < 10; i++) {
        const a = (i - 4.5) * 0.227;
        parts.push(part(cylinder, WOOD, [0.011, 0.051, 0.011], [-0.041 - 0.21 * Math.cos(a), 0.37 + 0.21 * Math.sin(a), 0], 0, -a));
      }
      parts.push(part(cylinder, ROPE, [0.003, 0.38, 0.003], [-0.13, 0.37, 0]));
    } else
      parts.push(
        part(GEO.box, BRASS, [0.011, 0.06, 0.01], [0.069, 0.426, 0]),
        part(GEO.box, BRASS, [0.011, 0.009, 0.036], [0.07, 0.46, 0]),
      );
  } else if (role === 'trader') {
    parts.push(
      part(oval, LEATHER, [0.14, 0.21, 0.162], [-0.101, 0.406, 0]),
      part(cylinder, LINEN, [0.072, 0.188, 0.072], [-0.109, 0.514, 0]),
    );
    parts[1]!.rotX = Math.PI / 2;
    for (const side of [-1, 1]) parts.push(part(oval, LEATHER, [0.03, 0.16, 0.016], [0.053, 0.438, side * 0.038]));
  } else {
    parts.push(
      part(
        loft(
          [
            [0.364, 0.067, 0.079],
            [0.434, 0.078, 0.092],
            [0.482, 0.074, 0.096],
            [0.515, 0.049, 0.075],
          ],
          0.016,
        ),
        role === 'miner' ? SOOT : LEATHER,
      ),
      part(cylinder, LINEN, [0.13, 0.027, 0.18], [0, 0.5, 0]),
    );
  }
  return tinted(parts);
}

function cap(style: 'hat' | 'hood' | 'coif') {
  if (style === 'hat')
    return tinted([
      part(cylinder, 0xe0ba66, [0.24, 0.011, 0.233], [0, 0.097, 0]),
      part(oval, 0xd7a851, [0.15, 0.109, 0.151], [0, 0.106, 0]),
      part(cylinder, LEATHER, [0.152, 0.018, 0.153], [0, 0.114, 0]),
    ]);
  if (style === 'hood')
    return tinted([
      part(oval, 0x494338, [0.13, 0.156, 0.14], [-0.031, 0.074, 0]),
      part(oval, 0x554f40, [0.156, 0.079, 0.14], [-0.009, 0.108, 0], 0, 0.15),
      ...[-1, 1].map((s) => part(oval, 0x494338, [0.074, 0.12, 0.041], [0, 0.051, s * 0.056])),
    ]);
  return tinted([
    part(oval, SCARF, [0.138, 0.093, 0.131], [-0.014, 0.094, 0], 0, 0.27),
    part(oval, LINEN, [0.075, 0.09, 0.115], [-0.044, 0.07, 0]),
  ]);
}

function arm() {
  return tinted([
    part(
      loft(
        [
          [-0.124, 0.023, 0.022],
          [-0.11, 0.029, 0.026],
          [-0.06, 0.032, 0.032],
          [-0.018, 0.04, 0.037],
          [0.017, 0.03, 0.028],
          [0.028, 0, 0],
        ],
        0.04,
        10,
      ),
      0xffffff,
      unit,
      origin,
      1,
    ),
    part(cylinder, LINEN, [0.061, 0.023, 0.057], [0, -0.105, 0]),
  ]);
}
function forearm(rolled: boolean) {
  return tinted([
    part(
      loft(
        [
          [-0.103, 0.017, 0.017],
          [-0.06, 0.021, 0.021],
          [-0.025, 0.026, 0.023],
          [0, 0.024, 0.023],
          [0.018, 0, 0],
        ],
        0,
        10,
      ),
      rolled ? SKIN : 0xffffff,
      unit,
      origin,
      rolled ? 0 : 1,
    ),
    part(cylinder, rolled ? LINEN : LEATHER, [0.051, 0.023, 0.05], [0, rolled ? -0.018 : -0.085, 0]),
  ]);
}
function leg() {
  return tinted([part(oval, HOSE, [0.078, 0.192, 0.074], [0, -0.065, 0])]);
}
function shin() {
  return tinted([
    part(oval, HOSE, [0.061, 0.168, 0.054], [0, -0.062, 0]),
    part(cylinder, LEATHER_DARK, [0.059, 0.091, 0.059], [0, -0.095, 0]),
    part(cylinder, LEATHER, [0.068, 0.021, 0.064], [0, -0.055, 0]),
  ]);
}
function boot() {
  return tinted([
    part(oval, SHOE, [0.118, 0.055, 0.066], [0.021, -0.009, 0]),
    part(oval, LEATHER_DARK, [0.113, 0.019, 0.062], [0.021, -0.027, 0]),
  ]);
}

function tools(): Record<Act, THREE.BufferGeometry> {
  return {
    // Balta: insan boyuna oranlı ahşap sap, demir baş ve kama ağız
    chop: tinted([
      { geo: GEO.cyl, color: WOOD, s: [0.022, 0.35, 0.028], p: [0, -0.28, 0] },
      { geo: GEO.box, color: IRON_DARK, s: [0.045, 0.065, 0.038], p: [0.008, -0.285, 0] },
      { geo: GEO.prism, color: IRON, s: [0.088, 0.082, 0.024], p: [0.022, -0.252, 0], rotZ: -Math.PI / 2 },
    ]),
    // Çekiç: kompakt sap, dengeli demir baş ve arka kama
    hammer: tinted([
      { geo: GEO.cyl, color: WOOD, s: [0.019, 0.27, 0.019], p: [0, -0.21, 0] },
      { geo: GEO.box, color: IRON_DARK, s: [0.1, 0.058, 0.058], p: [0.01, -0.22, 0] },
      { geo: GEO.box, color: IRON, s: [0.018, 0.062, 0.062], p: [0.06, -0.222, 0] },
      { geo: GEO.prism, color: IRON_DARK, s: [0.055, 0.038, 0.05], p: [-0.04, -0.19, 0], rotZ: Math.PI / 2 },
    ]),
    // Çapa: kayın sapın ucunda içe açılı, dövme demir ağız.
    dig: tinted([
      { geo: GEO.cyl, color: WOOD, s: [0.023, 0.43, 0.023], p: [0, -0.312, 0] },
      { geo: GEO.cyl, color: IRON_DARK, s: [0.034, 0.052, 0.034], p: [0, -0.316, 0] },
      { geo: GEO.box, color: IRON, s: [0.103, 0.018, 0.083], p: [0.049, -0.292, 0], rotZ: -0.21 },
      { geo: GEO.box, color: IRON_DARK, s: [0.019, 0.015, 0.089], p: [0.095, -0.304, 0], rotZ: -0.21 },
    ]),
    // Kazma: dengeli sap ve çift sivri demir uç
    mine: tinted([
      { geo: GEO.cyl, color: WOOD, s: [0.022, 0.38, 0.028], p: [0, -0.31, 0] },
      { geo: GEO.box, color: IRON_DARK, s: [0.055, 0.048, 0.048], p: [0, -0.315, 0] },
      { geo: GEO.cone4, color: IRON, s: [0.036, 0.13, 0.034], p: [0.018, -0.295, 0], rotZ: -Math.PI / 2 + 0.22 },
      { geo: GEO.cone4, color: IRON, s: [0.036, 0.115, 0.034], p: [-0.018, -0.295, 0], rotZ: Math.PI / 2 - 0.22 },
    ]),
    // Olta: insan boyuna uyumlu kamış, suya dik sarkan misina ve şamandıra
    fish: tinted([
      { geo: GEO.cone4, color: WOOD, s: [0.028, 0.76, 0.028], p: [0, 0.07, 0], rotZ: Math.PI },
      { geo: GEO.box, color: 0xe6e0d0, s: [0.007, 0.44, 0.007], p: [0, -0.69, 0], rotZ: Math.PI - 1.9 },
      { geo: GEO.box, color: 0xc84838, s: [0.026, 0.032, 0.026], p: [-0.416, -0.548, 0] },
    ]),
    // Orak: ahşap kabza ve kavisli demir bıçak
    gather: tinted([
      { geo: GEO.box, color: WOOD, s: [0.028, 0.12, 0.028], p: [0, -0.09, 0] },
      { geo: GEO.box, color: IRON, s: [0.11, 0.028, 0.015], p: [0.052, -0.11, 0], rotZ: 0.25 },
      { geo: GEO.prism, color: IRON, s: [0.028, 0.1, 0.015], p: [0.1, -0.085, 0], rotZ: -0.55 },
    ]),
  };
}

/** Yükler: yere göre koordinatta, gövdeyle birlikte eğilir. */
function carries(): Record<Carry, THREE.BufferGeometry> {
  return {
    // Omuzda kabuklu kütük ve kesik uçları
    log: tinted([
      { geo: GEO.log, color: 0x6b472a, s: [0.64, 0.125, 0.125], p: [0.02, 0.48, 0.11], rotZ: 0.06 },
      { geo: GEO.box, color: 0xc8a472, s: [0.015, 0.085, 0.085], p: [0.34, 0.52, 0.11], rotZ: 0.06 },
      { geo: GEO.box, color: 0xc8a472, s: [0.015, 0.085, 0.085], p: [-0.3, 0.48, 0.11], rotZ: 0.06 },
    ]),
    // Sırtta ağzı iple bağlı çuval
    sack: tinted([
      { geo: oval, color: 0xc8b288, s: [0.196, 0.26, 0.188], p: [-0.14, 0.4, 0], rotZ: 0.15 },
      { geo: GEO.box, color: ROPE, s: [0.08, 0.03, 0.08], p: [-0.17, 0.51, 0], rotZ: 0.15 },
      { geo: GEO.cone4, color: 0xd4be94, s: [0.11, 0.07, 0.11], p: [-0.18, 0.58, 0], rotZ: Math.PI + 0.15 },
    ]),
    // Kucakta iki parçalı kaya kütlesi
    stone: tinted([
      { geo: GEO.dodeca, color: 0x9a968c, s: [0.18, 0.15, 0.19], p: [0.16, 0.28, 0], rotY: 0.4 },
      { geo: GEO.ico, color: 0xb0aca2, s: [0.11, 0.09, 0.11], p: [0.15, 0.39, 0.03] },
    ]),
    // Sağ elde demir çemberli ahşap su kovası
    bucket: tinted([
      { geo: GEO.cyl6, color: WOOD, s: [0.12, 0.13, 0.12], p: [0.03, 0.09, 0.15] },
      { geo: GEO.cyl6, color: IRON_DARK, s: [0.126, 0.022, 0.126], p: [0.03, 0.14, 0.15] },
      { geo: GEO.plane, color: 0x4a86b0, s: [0.1, 1, 0.1], p: [0.03, 0.215, 0.15] },
      { geo: GEO.box, color: IRON_DARK, s: [0.014, 0.014, 0.12], p: [0.03, 0.24, 0.15] },
    ]),
    // Başta hasır sepet ve ürün yığını
    basket: tinted([
      { geo: GEO.cyl6, color: 0xb89054, s: [0.22, 0.095, 0.22], p: [0, 0.66, 0] },
      { geo: GEO.cyl6, color: 0x9c763e, s: [0.24, 0.022, 0.24], p: [0, 0.74, 0] },
      { geo: GEO.ico, color: 0x729848, s: [0.18, 0.08, 0.18], p: [0, 0.73, 0] },
      { geo: GEO.pyramid, color: 0xc44838, s: [0.05, 0.045, 0.05], p: [0.04, 0.78, 0.03] },
    ]),
    // Omuzda iple sarılı yakacak odun demeti
    bundle: tinted([
      { geo: GEO.log, color: 0x926840, s: [0.44, 0.075, 0.075], p: [-0.04, 0.48, 0.135] },
      { geo: GEO.log, color: 0x7a5430, s: [0.44, 0.075, 0.075], p: [-0.04, 0.48, 0.07] },
      { geo: GEO.box, color: 0x9e744a, s: [0.42, 0.065, 0.07], p: [-0.04, 0.535, 0.102] },
      { geo: GEO.box, color: ROPE, s: [0.04, 0.135, 0.155], p: [-0.04, 0.475, 0.102] },
    ]),
  };
}

/** Önde itilen ahşap el arabası: eğimli yan tahtalar, destek ayakları, tekerlek ve el hizasında saplar. */
function barrow(): THREE.BufferGeometry {
  return tinted([
    // Tekne tabanı
    { geo: GEO.box, color: 0x946b42, s: [0.36, 0.03, 0.26], p: [0.49, 0.18, 0] },
    // Dışa eğimli sağ ve sol yan tahtalar
    { geo: GEO.box, color: 0x845c36, s: [0.36, 0.12, 0.028], p: [0.49, 0.2, 0.135], rotX: 0.18 },
    { geo: GEO.box, color: 0x845c36, s: [0.36, 0.12, 0.028], p: [0.49, 0.2, -0.135], rotX: -0.18 },
    // Ön ve arka tahtalar
    { geo: GEO.box, color: 0x7a5430, s: [0.028, 0.14, 0.28], p: [0.68, 0.2, 0], rotZ: -0.22 },
    { geo: GEO.box, color: 0x7a5430, s: [0.028, 0.1, 0.25], p: [0.31, 0.2, 0], rotZ: 0.15 },
    // Ellere doğru yükselen itme sapları
    { geo: GEO.box, color: WOOD_DARK, s: [0.56, 0.028, 0.028], p: [0.43, 0.25, 0.125], rotZ: -0.22 },
    { geo: GEO.box, color: WOOD_DARK, s: [0.56, 0.028, 0.028], p: [0.43, 0.25, -0.125], rotZ: -0.22 },
    // Destek ayakları
    { geo: GEO.box, color: WOOD_DARK, s: [0.026, 0.16, 0.026], p: [0.35, 0.03, 0.115] },
    { geo: GEO.box, color: WOOD_DARK, s: [0.026, 0.16, 0.026], p: [0.35, 0.03, -0.115] },
    // Tekerlek ve demir göbeği (z=0 merkezli, y=0'da yere değer)
    { geo: GEO.cyl, color: 0x4c3a28, s: [0.18, 0.038, 0.18], p: [0.71, 0.09, -0.019], rotX: Math.PI / 2 },
    { geo: GEO.box, color: IRON_DARK, s: [0.05, 0.05, 0.055], p: [0.71, 0.065, 0] },
  ]);
}

/** El arabasındaki yük yığını (tint: 1, yük türüne göre boyanır). */
function barrowLoad(): THREE.BufferGeometry {
  return tinted([
    { geo: GEO.ico, color: 0xffffff, s: [0.3, 0.14, 0.23], p: [0.5, 0.2, 0], tint: 1 },
    { geo: GEO.ico, color: 0xeae6de, s: [0.2, 0.11, 0.18], p: [0.46, 0.25, 0.02], tint: 1 },
  ]);
}

/** Bütün köylü geometrileri (bir kez kurulur, örnekli çizimde paylaşılır). */
export function citizenModels() {
  return {
    torso: { male: torso(false), female: torso(true) },
    midBody: { male: torso(false, true), female: torso(true, true) },
    midHead: Object.fromEntries(LOOKS.map((l) => [l, head(l, true)])) as Record<Look, THREE.BufferGeometry>,
    midHand: tinted([part(bead, SKIN, [0.046, 0.054, 0.039])]),
    midBoot: tinted([part(bead, SHOE, [0.123, 0.069, 0.071], [0.021, -0.009, 0])]),
    skirt: skirt(),
    head: Object.fromEntries(LOOKS.map((l) => [l, head(l)])) as Record<Look, THREE.BufferGeometry>,
    gear: Object.fromEntries(ROLES.map((k) => [k, outfit(k)])) as Record<Role, THREE.BufferGeometry>,
    hat: cap('hat'),
    hood: cap('hood'),
    coif: cap('coif'),
    arm: arm(),
    forearm: forearm(false),
    rolled: forearm(true),
    hand: tinted([part(oval, SKIN, [0.042, 0.054, 0.039], origin), part(bead, SKIN_DARK, [0.019, 0.031, 0.018], [0.015, 0.004, 0.011])]),
    neck: tinted([part(cylinder, SKIN_DARK, [0.061, 0.063, 0.062], [0, 0.002, 0])]),
    leg: leg(),
    shin: shin(),
    boot: boot(),
    gaiter: tinted([part(cylinder, LEATHER_DARK, [0.051, 0.072, 0.051], [0, 0.025, 0])]),
    tools: tools(),
    drum: tinted([
      part(cylinder, WOOD, [0.156, 0.12, 0.156], [0.154, 0.325, 0]),
      part(cylinder, 0xeac88e, [0.16, 0.014, 0.16], [0.154, 0.388, 0]),
      part(cylinder, LEATHER_DARK, [0.162, 0.018, 0.162], [0.154, 0.276, 0]),
      part(cylinder, LEATHER_DARK, [0.162, 0.014, 0.162], [0.154, 0.374, 0]),
    ]),
    carries: carries(),
    crate: tinted([
      part(GEO.box, WOOD, [0.165, 0.145, 0.186], [0.151, 0.297, 0]),
      ...[0.299, 0.412].map((y) => part(GEO.box, WOOD_DARK, [0.176, 0.023, 0.196], [0.151, y, 0])),
    ]),
    barrow: barrow(),
    barrowLoad: barrowLoad(),
    simpleBody: tinted([
      part(oval, 0xffffff, [0.151, 0.294, 0.194], [0, 0.393, 0], 1),
      part(bead, SKIN, [0.11, 0.136, 0.112], [0, 0.585, 0]),
      part(bead, LEATHER_DARK, [0.119, 0.092, 0.125], [-0.012, 0.624, 0]),
    ]),
    simpleArm: tinted([part(bead, 0xffffff, [0.07, 0.279, 0.063], [0, -0.105, 0], 1)]),
    simpleLeg: tinted([part(bead, HOSE, [0.08, 0.329, 0.072], [0, -0.148, 0])]),
  };
}

export type CitizenModels = ReturnType<typeof citizenModels>;
