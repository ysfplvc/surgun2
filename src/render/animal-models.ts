import * as THREE from 'three';
import type { AnimalId } from '../data/livestock';
import type { WildAnimal } from '../data/wildlife';
import { coloredMerge, GEO } from './kit';

/**
 * Hayvan ve harita nesnesi modelleri: yalnızca ŞEKİLLER.
 *
 * Hareket (yürürken bacak sallanması, tavşan sıçraması, balık kavisi) burada DEĞİL,
 * `animals-view.ts`'te. Her hayvan iki parçadır: bacaksız GÖVDE (baş, kuyruk, boynuz
 * dahil) ve tek bir BACAK. Bacak, `hips` listesindeki her kalça noktasına bir kez
 * konur ve oradan ileri-geri sallanır.
 *
 * Koordinatlar: 1 birim = 1 karo, y yukarı, hayvan **+x yönüne bakar**, +z sağ yanı,
 * ayak tabanı y = 0. Ölçek için: yetişkin köylü ~0,66 birim boyunda.
 * Renk köşe rengidir (`coloredMerge`); örnek rengi yoktur.
 */

export interface AnimalModel {
  /** Bacaksız gövde (baş, boyun, kuyruk, boynuz, yele dahil); yere göre koordinat. */
  body: THREE.BufferGeometry;
  /** Tek bacak: orijin KALÇA, -y yönünde `legLength` kadar iner (toynak/pençe dahil). */
  leg: THREE.BufferGeometry;
  /** Kalça noktaları (gövde koordinatı). Sıra: ön sol, ön sağ, arka sol, arka sağ (iki ayaklıda sol, sağ). */
  hips: [number, number, number][];
}

export type AnimalKind = AnimalId | WildAnimal;
export const ANIMAL_KINDS: AnimalKind[] = ['sheep', 'cow', 'pig', 'chicken', 'deer', 'boar', 'rabbit'];

export interface AnimalModels extends Record<AnimalKind, AnimalModel> {
  /** Sıçrayan balık: orijin gövde ortası, +x baş. */
  fish: THREE.BufferGeometry;
}

/** Harita nesneleri (toplanabilir; wild-view.ts yerleştirir). */
export interface WildModels {
  /** Böğürtlen öbekleri: `bushModels()[2]` çalısının üstüne aynı ölçekle oturur (çalı ~0,5 birim yüksek). */
  berries: THREE.BufferGeometry;
  /** Elmalar: `broadleafModels()[0]` ağacının tacına (y ≈ 1,0–1,6) oturur. */
  apples: THREE.BufferGeometry;
  /** Mantar öbeği (orman zemininde, karonun ortasında). */
  mushrooms: THREE.BufferGeometry;
  /** Şifalı ot öbeği (çayırda, çiçekli). */
  herbs: THREE.BufferGeometry;
}

// ---------- Yardımcılar ----------

type Part = Parameters<typeof coloredMerge>[0][number];

/**
 * Toynaklı dört ayaklı bacağı (24 üçgen): taban y = -len, üst uç gövdenin içine
 * `embed` kadar uzanır ki yuvarlak gövdeyle arada boşluk kalmasın.
 */
const OVAL = new THREE.SphereGeometry(0.5, 9, 6).translate(0, 0.5, 0).toNonIndexed();
const SMALL = new THREE.SphereGeometry(0.5, 6, 4).translate(0, 0.5, 0).toNonIndexed();
type JointPart = Part & { joint?: 'head' | 'tail' | 'antler' };
// Boyun kökü, kuyruk kökü, göz merkezleri ve göz çapı. Eklemler gövdeyle
// aynı örnek çağrısında çizilir, gölge geçişinde de aynı açı uygulanır.
const anatomy: Record<AnimalKind, [number, number, number, number, number, number, number, number]> = {
  sheep: [0.16, 0.31, -0.23, 0.306, 0.327, 0.33, 0.054, 0.022],
  cow: [0.205, 0.456, -0.332, 0.556, 0.478, 0.539, 0.092, 0.029],
  pig: [0.163, 0.248, -0.263, 0.274, 0.334, 0.286, 0.089, 0.021],
  chicken: [0.035, 0.128, -0.057, 0.135, 0.095, 0.203, 0.036, 0.014],
  deer: [0.18, 0.498, -0.25, 0.51, 0.374, 0.759, 0.057, 0.021],
  boar: [0.194, 0.272, -0.252, 0.33, 0.376, 0.284, 0.085, 0.024],
  rabbit: [0.053, 0.115, -0.076, 0.118, 0.137, 0.166, 0.039, 0.015],
};

function animalBody(kind: AnimalKind, parts: JointPart[]) {
  const [x, y, tx, ty, ex, ey, ez, d] = anatomy[kind];
  for (const side of [-1, 1]) {
    parts.push({ joint: 'head', geo: SMALL, color: 0x231714, s: [d, d, d], p: [ex, ey - d * 0.5, side * ez] });
    if (kind === 'rabbit')
      parts.push({
        joint: 'head',
        geo: SMALL,
        color: 0xc3918c,
        s: [0.013, 0.084, 0.022],
        p: [0.101, 0.196, 0.028 * side],
        rotZ: 0.22,
        rotX: 0.14 * side,
      });
  }
  if (kind === 'sheep') {
    for (let i = 0; i < 18; i++) {
      const a = i * 2.4;
      parts.push({
        geo: SMALL,
        color: i % 3 ? 0xf8f3e6 : 0xe4dbcb,
        s: [0.144, 0.134, 0.133],
        p: [0.195 * Math.cos(a), 0.245 + 0.083 * Math.sin(i * 1.41), 0.127 * Math.sin(a)],
      });
    }
  }
  if (kind === 'boar')
    for (let i = 0; i < 12; i++)
      parts.push({
        geo: GEO.cone4,
        color: 0x36271c,
        s: [0.033, 0.067 + 0.021 * Math.sin(i), 0.04],
        p: [-0.152 + i * 0.03, 0.465 - 0.001 * (i - 6) ** 2, 0],
        rotZ: 0.48,
      });
  if (kind === 'chicken')
    for (let i = 0; i < 5; i++)
      parts.push({
        joint: 'tail',
        geo: SMALL,
        color: i % 2 ? 0x425049 : 0x7b553a,
        s: [0.022, 0.125, 0.024],
        p: [-0.065, 0.138, (i - 2) * 0.012],
        rotZ: 0.42 + i * 0.14,
      });
  const geo = coloredMerge(parts),
    joints = new THREE.BufferAttribute(new Float32Array(geo.getAttribute('position').count * 3), 3);
  let n = 0;
  for (const part of parts) {
    const end = n + part.geo.getAttribute('position').count;
    for (; n < end; n++) {
      if (part.joint === 'tail') joints.setXYZ(n, tx, ty, -1);
      else if (part.joint) joints.setXYZ(n, x, y, part.joint === 'head' ? 1 : 2);
    }
  }
  geo.setAttribute('aJoint', joints);
  return geo;
}

function hoofedLeg(upperColor: number, hoofColor: number, w: number, len: number, embed: number): THREE.BufferGeometry {
  const hoofH = Math.min(0.04, len * 0.25);
  const upperBottom = -(len - hoofH * 0.7);
  const upperH = len - hoofH * 0.7 + embed;
  return coloredMerge([
    { geo: GEO.cyl6, color: upperColor, s: [w, upperH, w], p: [0, upperBottom, 0] },
    { geo: SMALL, color: hoofColor, s: [w * 1.26, hoofH * 1.28, w * 1.12], p: [w * 0.08, -len, 0] },
  ]);
}

/** Dört ayaklı kalça yerleşimi: ön sol, ön sağ, arka sol, arka sağ. */
const quad = (frontX: number, backX: number, z: number, y: number): [number, number, number][] => [
  [frontX, y, -z],
  [frontX, y, z],
  [-backX, y, -z],
  [-backX, y, z],
];

// ---------- Evcil hayvanlar ----------

/** Koyun: kabarık üç öbekli yün gövde, koyu yüz, sarkık kulaklar ve yünlü kuyruk. */
function sheep(): AnimalModel {
  const wool = 0xf0ebe0;
  const woolShade = 0xe4ddd0;
  const woolLight = 0xf6f2e8;
  const face = 0x38312d;
  const dark = 0x26201d;
  return {
    body: animalBody('sheep', [
      // Kabarık yün gövde (üç katmanlı bulut silueti)
      { geo: OVAL, color: wool, s: [0.46, 0.34, 0.36], p: [0, 0.16, 0] },
      { geo: OVAL, color: woolLight, s: [0.3, 0.28, 0.3], p: [0.14, 0.18, 0], rotY: 0.7 },
      { geo: OVAL, color: woolShade, s: [0.32, 0.28, 0.31], p: [-0.14, 0.17, 0], rotY: 1.2 },
      // Yünlü kuyruk ve alın perçemi
      { joint: 'tail', geo: OVAL, color: woolShade, s: [0.11, 0.11, 0.1], p: [-0.28, 0.23, 0] },
      { joint: 'head', geo: OVAL, color: woolLight, s: [0.11, 0.08, 0.11], p: [0.26, 0.36, 0] },
      // Koyu baş ve burun
      { joint: 'head', geo: OVAL, color: face, s: [0.15, 0.13, 0.12], p: [0.28, 0.26, 0], rotZ: -0.22 },
      { joint: 'head', geo: OVAL, color: dark, s: [0.08, 0.08, 0.09], p: [0.36, 0.24, 0], rotZ: -0.15 },
      // Sarkık kulaklar
      { joint: 'head', geo: OVAL, color: face, s: [0.04, 0.08, 0.05], p: [0.24, 0.35, 0.09], rotX: 2.35 },
      { joint: 'head', geo: OVAL, color: face, s: [0.04, 0.08, 0.05], p: [0.24, 0.35, -0.09], rotX: -2.35 },
    ]),
    leg: hoofedLeg(face, dark, 0.052, 0.18, 0.08),
    hips: quad(0.13, 0.13, 0.082, 0.18),
  };
}

// Elipsoitler merkezden, boynuz ve bacak parçaları uç noktalarından tanımlanır.
// Tüm parçalar tür başına bir kez birleştirilir.
const ROUND = new THREE.SphereGeometry(0.5, 12, 8).toNonIndexed();
const TAPER = new THREE.CylinderGeometry(0.31, 0.5, 1, 7).translate(0, 0.5, 0).toNonIndexed();
type XYZ = [number, number, number];
function mass(color: number, p: XYZ, s: XYZ, joint?: JointPart['joint'], rotZ = 0, rotX = 0): JointPart {
  return { geo: s[0] < 0.13 ? SMALL_CENTER : ROUND, color, p, s, rotZ, rotX, joint };
}
const SMALL_CENTER = new THREE.SphereGeometry(0.5, 7, 5).toNonIndexed();
function bone(color: number, start: XYZ, end: XYZ, width: number, joint?: JointPart['joint'], tip = false): JointPart {
  const dx = end[0] - start[0],
    dy = end[1] - start[1],
    dz = end[2] - start[2];
  return {
    geo: tip ? GEO.cone4 : TAPER,
    color,
    s: [width, Math.hypot(dx, dy, dz), width],
    p: start,
    rotZ: Math.atan2(-dx, Math.hypot(dy, dz)),
    rotX: Math.atan2(dz, dy),
    joint,
  };
}

function ungulateLeg(bovine: boolean) {
  const h = bovine ? 0.29 : 0.4,
    w = bovine ? 0.076 : 0.047,
    joint = -h * 0.52;
  const coat = bovine ? 0x76432a : 0x92603d,
    sock = bovine ? 0xdac8a6 : 0x684331;
  return coloredMerge([
    mass(coat, [0, 0.017, 0], [w * 1.74, h * 0.8, w * 1.45]),
    bone(coat, [0.008, 0.055, 0], [-0.021, joint, 0], w * 1.23),
    mass(coat, [-0.02, joint, 0], [w * 0.96, w * 1.14, w * 0.93]),
    bone(sock, [-0.02, joint, 0], [0.006, -h + 0.022, 0], w * 0.77),
    mass(sock, [0.003, -h + 0.047, 0], [w * 0.69, 0.065, w * 0.68]),
    mass(0x392821, [0.016, -h + 0.019, 0], [w * 1.18, 0.043, w * 0.97], undefined, -0.18),
  ]);
}

function cow(): AnimalModel {
  const hide = 0x864327,
    dark = 0x613422,
    cream = 0xf0e6ce,
    horn = 0xd5bf90;
  const parts: JointPart[] = [
    mass(hide, [0, 0.458, 0], [0.76, 0.38, 0.373]),
    mass(hide, [-0.232, 0.471, 0], [0.339, 0.384, 0.367]),
    mass(hide, [0.218, 0.455, 0], [0.32, 0.373, 0.326]),
    mass(cream, [-0.055, 0.313, 0], [0.369, 0.118, 0.237]),
    mass(0xd89d88, [-0.162, 0.272, 0], [0.155, 0.1, 0.15]),
    mass(hide, [0.335, 0.494, 0], [0.353, 0.258, 0.223], 'head', 0.28),
    mass(dark, [0.346, 0.417, 0], [0.142, 0.185, 0.145], 'head', 0.48),
    mass(hide, [0.464, 0.525, 0], [0.218, 0.223, 0.205], 'head', -0.38),
    mass(cream, [0.524, 0.5, 0], [0.167, 0.132, 0.108], 'head', -0.56),
    mass(0xc78e79, [0.583, 0.439, 0], [0.125, 0.105, 0.166], 'head', -0.31),
    bone(dark, [-0.331, 0.566, 0], [-0.429, 0.229, 0], 0.041, 'tail'),
    mass(0x362723, [-0.43, 0.211, 0], [0.051, 0.111, 0.053], 'tail', -0.19),
  ];
  for (const side of [-1, 1]) {
    parts.push(
      mass(0x442925, [0.626, 0.448, side * 0.044], [0.027, 0.024, 0.022], 'head'),
      mass(dark, [0.405, 0.571, 0.126 * side], [0.075, 0.05, 0.147], 'head', 0.2, 0.19 * side),
      bone(horn, [0.426, 0.582, side * 0.057], [0.426, 0.632, side * 0.145], 0.05, 'head'),
      bone(horn, [0.426, 0.63, side * 0.142], [0.47, 0.702, side * 0.175], 0.032, 'head', true),
      mass(0xc98574, [-0.157, 0.217, side * 0.035], [0.026, 0.064, 0.025]),
    );
  }
  const body = animalBody('cow', parts);
  // Asimetrik alacalar post yüzeyine boyanır. Ayrı beyaz halkalar yoktur.
  const pos = body.getAttribute('position'),
    color = body.getAttribute('color'),
    ivory = new THREE.Color(cream);
  for (let i = 0; i < pos.count; i++) {
    if (body.getAttribute('aJoint').getZ(i) !== 0 || pos.getY(i) < 0.29) continue;
    const x = pos.getX(i),
      y = pos.getY(i),
      z = pos.getZ(i);
    const edge = 0.033 * Math.sin(y * 37 + z * 24) + 0.027 * Math.cos(x * 26 + y * 17);
    if (
      Math.hypot(x + 0.04 + z * 0.38, (y - 0.558) * 0.72) < 0.132 + edge ||
      Math.hypot(x + 0.29, (y - 0.413) * 0.68) < 0.08 - edge ||
      (x > 0.225 && y > 0.53 + edge && z < 0)
    )
      color.setXYZ(i, ivory.r, ivory.g, ivory.b);
  }
  return { body, leg: ungulateLeg(true), hips: quad(0.226, 0.238, 0.103, 0.29) };
}

/** Domuz: pembe, tıknaz gövde, yassı burun, öne düşen kulaklar ve kıvrık kuyruk. */
function pig(): AnimalModel {
  const skin = 0xe4a29a;
  const shade = 0xd28a82;
  const snout = 0xc97b74;
  const hoof = 0x4a3430;
  return {
    body: animalBody('pig', [
      // Tıknaz yuvarlak gövde
      { geo: OVAL, color: skin, s: [0.54, 0.33, 0.35], p: [0.02, 0.12, 0] },
      { geo: OVAL, color: shade, s: [0.32, 0.28, 0.31], p: [-0.14, 0.13, 0], rotY: 0.8 },
      // Baş ve yassı burun
      { joint: 'head', geo: OVAL, color: skin, s: [0.22, 0.2, 0.22], p: [0.28, 0.17, 0] },
      { joint: 'head', geo: OVAL, color: snout, s: [0.07, 0.095, 0.11], p: [0.4, 0.18, 0] },
      // Öne yatık kulaklar
      { joint: 'head', geo: OVAL, color: shade, s: [0.055, 0.085, 0.055], p: [0.28, 0.32, 0.075], rotZ: -0.55, rotX: 0.35 },
      { joint: 'head', geo: OVAL, color: shade, s: [0.055, 0.085, 0.055], p: [0.28, 0.32, -0.075], rotZ: -0.55, rotX: -0.35 },
      // Kıvrık kuyruk (iki açılı parça)
      { joint: 'tail', geo: GEO.cyl6, color: snout, s: [0.055, 0.03, 0.03], p: [-0.29, 0.25, 0], rotZ: 0.65 },
      { joint: 'tail', geo: GEO.cyl6, color: snout, s: [0.045, 0.028, 0.028], p: [-0.31, 0.29, 0.015], rotZ: -0.7 },
    ]),
    leg: hoofedLeg(shade, hoof, 0.064, 0.13, 0.075),
    hips: quad(0.14, 0.14, 0.086, 0.13),
  };
}

/** Tavuk: küçük iki ayaklı; ibik, gaga, katlı kanatlar ve dik kuyruk tüyleri. */
function chicken(): AnimalModel {
  const feather = 0xf2ece0;
  const wing = 0xe3dac8;
  const tail = 0xd6cbb6;
  const comb = 0xc4362a;
  const beak = 0xdf9e2c;
  return {
    body: animalBody('chicken', [
      // Gövde
      { geo: OVAL, color: feather, s: [0.18, 0.14, 0.13], p: [0, 0.06, 0] },
      // Yan kanatlar
      { geo: OVAL, color: wing, s: [0.11, 0.07, 0.03], p: [-0.01, 0.09, 0.065], rotX: 0.2 },
      { geo: OVAL, color: wing, s: [0.11, 0.07, 0.03], p: [-0.01, 0.09, -0.065], rotX: -0.2 },
      // Boyun ve baş
      { joint: 'head', geo: OVAL, color: feather, s: [0.085, 0.095, 0.08], p: [0.075, 0.15, 0] },
      // İbik ve sakal (gaga altı)
      { joint: 'head', geo: OVAL, color: comb, s: [0.03, 0.045, 0.018], p: [0.085, 0.23, 0] },
      { joint: 'head', geo: OVAL, color: comb, s: [0.026, 0.038, 0.016], p: [0.062, 0.225, 0], rotZ: 0.25 },
      { joint: 'head', geo: OVAL, color: comb, s: [0.018, 0.022, 0.018], p: [0.105, 0.152, 0] },
      // Gaga
      { joint: 'head', geo: GEO.cone4, color: beak, s: [0.024, 0.045, 0.024], p: [0.112, 0.19, 0], rotZ: -Math.PI / 2 },
      // Dik kuyruk tüyleri
      { joint: 'tail', geo: OVAL, color: tail, s: [0.07, 0.095, 0.035], p: [-0.095, 0.12, 0], rotZ: 0.55 },
      { joint: 'tail', geo: OVAL, color: wing, s: [0.06, 0.08, 0.028], p: [-0.085, 0.11, 0.024], rotZ: 0.45, rotX: 0.2 },
      { joint: 'tail', geo: OVAL, color: wing, s: [0.06, 0.08, 0.028], p: [-0.085, 0.11, -0.024], rotZ: 0.45, rotX: -0.2 },
    ]),
    // İki ince ayak ve pençe (üst ucu gövdeye gömülü, 20 üçgen)
    leg: coloredMerge([
      { geo: GEO.box, color: beak, s: [0.015, 0.108, 0.015], p: [0, -0.068, 0] },
      { geo: GEO.pyramid, color: beak, s: [0.038, 0.014, 0.032], p: [0.008, -0.07, 0] },
    ]),
    hips: [
      [0, 0.07, -0.028],
      [0, 0.07, 0.028],
    ],
  };
}

// ---------- Yabani hayvanlar ve balık ----------

/** Geyik: ince uzun bacaklı, zarif boyunlu, dallı boynuzlu ve beyaz kuyruk altlı. */
function deer(): AnimalModel {
  const hide = 0xa3693b,
    dark = 0x74412a,
    buff = 0xe4c59b,
    antler = 0x795737;
  const parts: JointPart[] = [
    mass(hide, [0, 0.514, 0], [0.622, 0.266, 0.246]),
    mass(hide, [-0.184, 0.493, 0], [0.24, 0.29, 0.238]),
    mass(hide, [0.17, 0.501, 0], [0.242, 0.282, 0.212]),
    mass(buff, [0.005, 0.414, 0], [0.38, 0.086, 0.164]),
    mass(0xf4e9d5, [-0.282, 0.479, 0], [0.086, 0.139, 0.167]),
    mass(dark, [-0.312, 0.513, 0], [0.07, 0.118, 0.067], 'tail', -0.52),
    mass(hide, [0.25, 0.614, 0], [0.155, 0.372, 0.15], 'head', -0.426),
    mass(buff, [0.314, 0.626, 0], [0.052, 0.195, 0.097], 'head', -0.39),
    mass(hide, [0.353, 0.752, 0], [0.17, 0.14, 0.123], 'head', -0.23),
    mass(hide, [0.432, 0.727, 0], [0.168, 0.085, 0.084], 'head', -0.32),
    mass(buff, [0.429, 0.7, 0], [0.139, 0.046, 0.067], 'head', -0.26),
    mass(0x2d211c, [0.506, 0.701, 0], [0.052, 0.053, 0.072], 'head', -0.21),
  ];
  for (const side of [-1, 1]) {
    const a: XYZ = [0.349, 0.791, side * 0.03],
      b: XYZ = [0.322, 0.91, side * 0.105],
      c: XYZ = [0.263, 1.012, side * 0.144];
    parts.push(
      mass(dark, [0.299, 0.817, side * 0.075], [0.057, 0.151, 0.064], 'head', 0.57, side * 0.72),
      mass(buff, [0.318, 0.823, side * 0.08], [0.027, 0.096, 0.04], 'head', 0.57, side * 0.72),
      bone(antler, a, b, 0.028, 'antler'),
      bone(antler, b, c, 0.023, 'antler'),
      bone(antler, c, [0.229, 1.085, side * 0.162], 0.016, 'antler', true),
      bone(antler, [0.328, 0.883, side * 0.087], [0.401, 0.956, side * 0.106], 0.021, 'antler', true),
      bone(antler, [0.281, 0.981, side * 0.132], [0.317, 1.071, side * 0.156], 0.017, 'antler', true),
    );
  }
  return { body: animalBody('deer', parts), leg: ungulateLeg(false), hips: quad(0.172, 0.187, 0.069, 0.4) };
}

/** Yaban domuzu: koyu kıllı, omuzları iri, dik sırt yelesi ve kıvrık fildişi dişler. */
function boar(): AnimalModel {
  const fur = 0x4c3c30;
  const dark = 0x2c221b;
  const mane = 0x221a15;
  const tusk = 0xf0e8d4;
  return {
    body: animalBody('boar', [
      // Omuzu yüksek koyu gövde
      { geo: OVAL, color: fur, s: [0.58, 0.36, 0.34], p: [0.02, 0.14, 0] },
      // Kıllı sırt yelesi (üç dişli sırt şeridi)
      { geo: OVAL, color: mane, s: [0.16, 0.085, 0.06], p: [0.14, 0.44, 0], rotZ: -0.08 },
      { geo: OVAL, color: mane, s: [0.17, 0.08, 0.055], p: [-0.01, 0.45, 0] },
      { geo: OVAL, color: mane, s: [0.14, 0.065, 0.05], p: [-0.15, 0.42, 0], rotZ: 0.12 },
      // Ağır baş ve uzun yaban domuzu burnu
      { joint: 'head', geo: OVAL, color: fur, s: [0.2, 0.19, 0.19], p: [0.33, 0.19, 0], rotZ: -0.18 },
      { joint: 'head', geo: OVAL, color: dark, s: [0.11, 0.13, 0.12], p: [0.41, 0.22, 0], rotZ: -Math.PI / 2 - 0.12 },
      // Yukarı kıvrık dişler
      { joint: 'head', geo: GEO.cone4, color: tusk, s: [0.026, 0.095, 0.026], p: [0.44, 0.19, 0.065], rotZ: -0.35, rotX: 0.3 },
      { joint: 'head', geo: GEO.cone4, color: tusk, s: [0.026, 0.095, 0.026], p: [0.44, 0.19, -0.065], rotZ: -0.35, rotX: -0.3 },
      // Sivri kulaklar
      { joint: 'head', geo: OVAL, color: dark, s: [0.05, 0.08, 0.045], p: [0.31, 0.36, 0.075], rotX: 0.3 },
      { joint: 'head', geo: OVAL, color: dark, s: [0.05, 0.08, 0.045], p: [0.31, 0.36, -0.075], rotX: -0.3 },
      // Kısa koyu kuyruk
      { joint: 'tail', geo: GEO.cyl6, color: dark, s: [0.032, 0.11, 0.032], p: [-0.29, 0.22, 0], rotZ: 0.35 },
    ]),
    leg: hoofedLeg(dark, mane, 0.066, 0.15, 0.08),
    hips: quad(0.155, 0.155, 0.084, 0.15),
  };
}

/** Tavşan: küçük, uzun kulaklı, kabarık beyaz kuyruklu ve sıçramaya uygun kısa ayaklı. */
function rabbit(): AnimalModel {
  const fur = 0x8c7b68;
  const furDark = 0x766654;
  const chest = 0xc6baa6;
  const tail = 0xf4f0e8;
  const nose = 0xd89894;
  return {
    body: animalBody('rabbit', [
      // Kambur yumuşak gövde ve açık göğüs
      { geo: OVAL, color: fur, s: [0.21, 0.145, 0.14], p: [0, 0.03, 0] },
      { geo: OVAL, color: chest, s: [0.125, 0.095, 0.11], p: [0.05, 0.028, 0] },
      // Baş ve burun
      { joint: 'head', geo: OVAL, color: fur, s: [0.105, 0.1, 0.1], p: [0.105, 0.105, 0] },
      { joint: 'head', geo: OVAL, color: nose, s: [0.02, 0.018, 0.02], p: [0.155, 0.142, 0] },
      // Uzun kulaklar
      { joint: 'head', geo: OVAL, color: furDark, s: [0.024, 0.12, 0.034], p: [0.095, 0.185, 0.026], rotZ: 0.22, rotX: 0.14 },
      { joint: 'head', geo: OVAL, color: furDark, s: [0.024, 0.12, 0.034], p: [0.095, 0.185, -0.026], rotZ: 0.22, rotX: -0.14 },
      // Kabarık beyaz kuyruk
      { joint: 'tail', geo: OVAL, color: tail, s: [0.065, 0.065, 0.065], p: [-0.11, 0.065, 0] },
    ]),
    // Tavşan sıçrar: kısa ayaklar (üst ucu gövdeye gömülü, 12 üçgen)
    leg: coloredMerge([{ geo: SMALL, color: furDark, s: [0.058, 0.068, 0.038], p: [0.005, -0.035, 0] }]),
    hips: quad(0.055, 0.06, 0.036, 0.035),
  };
}

/** Sıçrayan balık: orijin gövde ortası, +x baş; gümüşi gövde, sırt/karın yüzgeci ve çatal kuyruk. */
function fish(): THREE.BufferGeometry {
  return coloredMerge([
    // Gümüşi-mavi gövde (dikeyde y = 0 merkezli)
    mass(0x799397, [0.016, 0, 0], [0.253, 0.074, 0.054]),
    mass(0x536d74, [-0.077, 0, 0], [0.134, 0.047, 0.034]),
    mass(0x253337, [0.093, 0.008, 0.018], [0.014, 0.014, 0.014]),
    mass(0x253337, [0.093, 0.008, -0.018], [0.014, 0.014, 0.014]),
    // Sırt ve karın yüzgeçleri
    { geo: GEO.prism, color: 0x647f92, s: [0.095, 0.042, 0.014], p: [-0.01, 0.032, 0] },
    { geo: GEO.prism, color: 0x7e99aa, s: [0.065, 0.03, 0.012], p: [-0.03, -0.032, 0], rotX: Math.PI },
    // Çatal kuyruk yüzgeci
    { geo: GEO.pyramid, color: 0x6b8496, s: [0.055, 0.095, 0.018], p: [-0.115, 0.012, 0], rotZ: Math.PI / 2 - 0.35 },
    { geo: GEO.pyramid, color: 0x6b8496, s: [0.055, 0.095, 0.018], p: [-0.115, -0.012, 0], rotZ: Math.PI / 2 + 0.35 },
  ]);
}

/** Bütün hayvan geometrileri (bir kez kurulur, örnekli çizimde paylaşılır). */
export function animalModels(): AnimalModels {
  return { sheep: sheep(), cow: cow(), pig: pig(), chicken: chicken(), deer: deer(), boar: boar(), rabbit: rabbit(), fish: fish() };
}

// ---------- Harita nesneleri ----------

/**
 * Böğürtlen öbekleri (72 üçgen ≤ 80): `bushModels()[2]` çalısının dış yüzeyine serpilir.
 * Alt öbek (merkez y=0,19; r≈0,29) ve üst öbek (merkez x=0,08, y=0,28, z=0,04; r≈0,21) üstüne oturur.
 */
function berries(): THREE.BufferGeometry {
  const b1 = 0xcc263e;
  const b2 = 0xff4e41;
  const b3 = 0x952149;
  const dot = (x: number, y: number, z: number, color: number, s = 0.088, rotY = 0): Part => ({
    geo: GEO.ico,
    color,
    s: [s, s * 0.9, s],
    p: [x, y, z],
    rotY,
  });
  return coloredMerge([
    dot(0.25, 0.19, 0.14, b1, 0.092, 0.2),
    dot(-0.24, 0.18, 0.13, b2, 0.088, 1.1),
    dot(0.21, 0.16, -0.18, b3, 0.086, 2.0),
    dot(-0.22, 0.21, -0.15, b1, 0.09, 0.6),
    dot(0.02, 0.22, 0.26, b2, 0.088, 1.7),
    dot(-0.04, 0.15, -0.26, b3, 0.084, 2.5),
    dot(0.2, 0.34, 0.14, b2, 0.088, 0.9),
    dot(-0.06, 0.36, 0.1, b1, 0.09, 1.4),
    dot(0.1, 0.39, -0.09, b2, 0.086, 2.2),
  ]);
}

/**
 * Kırmızı elmalar (140 üçgen ≤ 150): `broadleafModels()[0]` (meşe) tacının dış öbeklerine yayılır.
 * `wild-view.ts` ağaçla aynı 0,75 ölçeği uygular; koordinatlar meşe tacının kendi uzayındadır.
 */
function apples(): THREE.BufferGeometry {
  const red1 = 0xc63228;
  const red2 = 0xf4aa34;
  const red3 = 0xb82c24;
  const a = (x: number, y: number, z: number, color: number, s = 0.13): Part => ({
    geo: GEO.ico,
    color,
    s: [s, s * 0.96, s],
    p: [x, y, z],
  });
  return coloredMerge([
    a(-0.56, 1.1, 0.38, red1, 0.135),
    a(0.56, 1.2, -0.34, red2, 0.13),
    a(0.34, 0.88, 0.28, red3, 0.125),
    a(-0.28, 0.86, -0.34, red1, 0.13),
    a(0.12, 1.54, 0.36, red2, 0.135),
    a(-0.28, 1.52, -0.24, red3, 0.125),
    a(0.32, 1.6, 0.06, red1, 0.13),
  ]);
}

/**
 * Orman mantarı öbeği: 4 farklı boyda hafif eğik mantar.
 * Yuvarlak şapka ve eğik sap.
 */
function mushrooms(): THREE.BufferGeometry {
  const stem = 0xeadec4;
  const m = (x: number, z: number, k: number, capColor: number, tiltX: number, tiltZ: number): Part[] => [
    { geo: GEO.cyl6, color: stem, s: [0.06 * k, 0.12 * k, 0.06 * k], p: [x, 0, z], rotX: tiltX, rotZ: tiltZ },
    {
      geo: GEO.dome,
      color: capColor,
      s: [0.21 * k, 0.105 * k, 0.21 * k],
      p: [x - tiltZ * 0.08 * k, 0.085 * k, z + tiltX * 0.08 * k],
      rotX: tiltX,
      rotZ: tiltZ,
    },
  ];
  return coloredMerge([
    ...m(0, 0, 1.0, 0x9c5a2c, 0.05, -0.06),
    ...m(0.17, 0.11, 0.76, 0xb26d38, -0.12, -0.14),
    ...m(-0.15, 0.14, 0.84, 0x864a24, 0.14, 0.12),
    ...m(0.05, -0.16, 0.62, 0xc27c42, -0.16, 0.08),
  ]);
}

/**
 * Şifalı ot öbeği: dışa açılan adaçayı/lavanta yeşili yapraklar ve mor çiçek başakları.
 */
function herbs(): THREE.BufferGeometry {
  const leaf1 = 0x4b7838;
  const leaf2 = 0x5c8a44;
  const bloom1 = 0x8e5ec8;
  const bloom2 = 0xa676de;
  const bloom3 = 0x7a4cb6;
  const stalk = (x: number, z: number, h: number, color: number, rotX: number, rotZ: number): Part => ({
    geo: GEO.cone4,
    color,
    s: [0.095, h, 0.095],
    p: [x, 0, z],
    rotX,
    rotZ,
  });
  const spike = (x: number, y: number, z: number, color: number, s: number, rotX: number, rotZ: number): Part => ({
    geo: GEO.cone4,
    color,
    s: [s, s * 1.45, s],
    p: [x, y, z],
    rotX,
    rotZ,
  });
  return coloredMerge([
    ...Array.from(
      { length: 9 },
      (_, i): Part => ({
        geo: GEO.ico,
        color: i % 2 ? leaf1 : leaf2,
        s: [0.058, 0.19, 0.045],
        p: [0, 0.01, 0],
        rotZ: -0.94,
        rotY: 2.4 * i,
      }),
    ),
    stalk(0, 0, 0.24, leaf1, 0.04, -0.04),
    stalk(0.11, 0.07, 0.21, leaf2, 0.18, -0.22),
    stalk(-0.11, 0.08, 0.22, leaf1, 0.2, 0.22),
    stalk(0.06, -0.11, 0.2, leaf2, -0.22, -0.15),
    stalk(-0.08, -0.09, 0.19, leaf1, -0.18, 0.2),
    ...Array.from(
      { length: 6 },
      (_, i): Part => ({
        geo: GEO.ico,
        color: i % 2 ? bloom1 : bloom2,
        s: [0.048, 0.045, 0.042],
        p: [0.04 * Math.cos(i * 2.4), 0.22 + i * 0.016, 0.035 * Math.sin(i * 2.4)],
      }),
    ),
    spike(0.01, 0.21, 0.01, bloom1, 0.078, 0.04, -0.04),
    spike(0.15, 0.18, 0.1, bloom2, 0.072, 0.18, -0.22),
    spike(-0.15, 0.19, 0.11, bloom3, 0.074, 0.2, 0.22),
    spike(0.09, 0.17, -0.14, bloom2, 0.068, -0.22, -0.15),
    spike(-0.11, 0.16, -0.12, bloom1, 0.068, -0.18, 0.2),
    // 2 yan tomurcuk (16 üçgen)
    { geo: GEO.pyramid, color: bloom2, s: [0.055, 0.065, 0.055], p: [0.06, 0.15, 0.14], rotX: 0.35 },
    { geo: GEO.pyramid, color: bloom3, s: [0.055, 0.065, 0.055], p: [-0.03, 0.14, -0.14], rotX: -0.35 },
  ]);
}

export function wildModels(): WildModels {
  return { berries: berries(), apples: apples(), mushrooms: mushrooms(), herbs: herbs() };
}
