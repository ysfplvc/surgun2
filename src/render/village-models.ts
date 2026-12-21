import type * as THREE from 'three';
import {
  barrelProp,
  basketProp,
  benchProp,
  chopBlock,
  crateProp,
  doorUnit,
  dryingRack,
  grindstone,
  railFence,
  rnd,
  rubble,
  sackProp,
  shingleRoof,
  stick,
  stoneBase,
  stoneChimney,
  stoneWall,
  steppingStones,
  thatchRoof,
  tileRoof,
  timberWalls,
  wheelbarrow,
  windowUnit,
  woodStack,
  type Body,
} from './architecture';
import { GEO, type ModelBuilder } from './kit';
import { M, SEASONAL } from './materials';

/**
 * Köy kademesi (1. kademe) binalarının ayrıntılı modelleri (görsel geliştirme, 2026-12).
 * Görsel paketindeki çizimler referans alındı; ortak parçalar architecture.ts'ten gelir.
 * Yerel koordinat: x sağ, z ön (kameraya bakan yüzler +x ve +z), 1 birim = 1 karo, merkez (0, 0).
 */

type B = ModelBuilder;

// ---------- Köye özgü ortak yardımcılar ----------

/** +x yüzüne bakan tahta kapı (çerçeve, tahtalar, kuşaklar ve halka). */
export function doorUnitX(b: B, x: number, y: number, z: number, h = 0.56): void {
  b.assembly?.section('opening');
  b.add(GEO.box, M.timber, [0.05, h + 0.05, 0.38], [x + 0.01, y, z]);
  b.add(GEO.box, M.door, [0.065, h, 0.3], [x + 0.02, y, z]);
  for (const dz of [-0.075, 0, 0.075]) b.add(GEO.box, M.woodDark, [0.072, h - 0.04, 0.012], [x + 0.025, y + 0.02, z + dz]);
  b.add(GEO.box, M.woodDark, [0.078, 0.032, 0.28], [x + 0.03, y + h * 0.25, z]);
  b.add(GEO.box, M.woodDark, [0.078, 0.032, 0.28], [x + 0.03, y + h * 0.75, z]);
  b.add(GEO.box, M.iron, [0.025, 0.045, 0.035], [x + 0.065, y + h * 0.48, z - 0.09]);
  b.assembly?.section();
}

/** Su kovası (tahta, iki demir kuşak ve su yüzü). */
export function waterBucket(b: B, x: number, z: number, y = 0, s = 0.14): void {
  b.add(GEO.cyl, M.wood, [s, s * 0.9, s], [x, y, z]);
  b.add(GEO.cyl, M.iron, [s * 1.06, 0.018, s * 1.06], [x, y + s * 0.15, z]);
  b.add(GEO.cyl, M.iron, [s * 1.06, 0.018, s * 1.06], [x, y + s * 0.72, z]);
  b.add(GEO.cyl, M.water, [s * 0.86, 0.01, s * 0.86], [x, y + s * 0.82, z]);
}

/** Ağzı açık un çuvalı ve içinde tahta kepçe. */
function flourSack(b: B, x: number, z: number, s = 0.22, rot = 0): void {
  b.add(GEO.cyl, M.burlap, [s, s * 0.88, s * 0.92], [x, 0, z], rot);
  b.add(GEO.cyl, M.burlap, [s * 1.08, s * 0.22, s], [x, s * 0.68, z], rot);
  b.add(GEO.dome, M.whitewash, [s * 0.88, s * 0.32, s * 0.82], [x, s * 0.82, z], rot);
  // Tahta kepçe sapı
  stick(b, M.plank, 0.02, [x, s * 0.85, z], [x + Math.cos(rot) * 0.08, s * 1.35, z + Math.sin(rot) * 0.08]);
}

/** Tuğla baca: kaydırılmış tuğla sıraları, taş başlık ve duman noktası. */
export function brickChimney(b: B, x: number, z: number, from: number, to: number, seed: number, s = 0.26): void {
  b.assembly?.section('chimney');
  const course = 0.18;
  const n = Math.max(2, Math.round((to - from) / course));
  const ch = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const jx = (rnd(seed, 40 + i) - 0.5) * 0.02;
    const jz = (rnd(seed, 60 + i) - 0.5) * 0.02;
    b.add(GEO.box, i % 2 ? M.brick : M.brickDark, [s + 0.015 - (i % 2) * 0.02, ch * 0.94, s + 0.015 - ((i + 1) % 2) * 0.02], [x + jx, from + i * ch, z + jz]);
  }
  b.add(GEO.box, M.stone, [s + 0.09, 0.065, s + 0.09], [x, to, z]);
  b.add(GEO.box, M.charred, [s * 0.55, 0.02, s * 0.55], [x, to + 0.065, z]);
  b.addSmoke(x, to + 0.16, z);
  b.assembly?.section();
}

// ---------- Binalar ----------

/**
 * Fırın (2×2): payandalı ahşap iskelet ve katmanlı saz çatı (çatı penceresiyle),
 * ön-solda (+z) taş kaideli tuğla kubbe fırın, közlü ağız, açık demir kapak ve yüksek tuğla baca,
 * ön-sağda (+x) tahta sundurma altında ekmek tezgâhı, somunlar, sepetler, un çuvalları ve odun yığını.
 */
export function bakery(b: B, seed: number): void {
  const body: Body = { x: -0.28, z: -0.28, w: 0.96, d: 1.16, base: 0.16, wallH: 0.9 };
  const top = body.base + body.wallH;
  const wallX = body.x + body.w / 2; // +x yüzü (0.20)
  const wallZ = body.z + body.d / 2; // +z alınlığı (0.30)

  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 2, sideBays: 3, wall: rnd(seed, 1) > 0.5 ? M.plaster : M.plasterWarm });
  thatchRoof(
    b,
    {
      len: body.d,
      half: body.w / 2,
      top,
      rise: 0.68,
      over: 0.18,
      endOver: 0.13,
      ridgeZ: true,
      x: body.x,
      z: body.z,
      rows: 3,
      crossSticks: true,
    },
    seed,
  );

  b.assembly?.section('dormer');
  // Çatı penceresi (dormer, +x eğiminde, pencere yüzü saçaktan taşar)
  const dz = -0.34;
  const dx = body.x + 0.34;
  const dy = top + 0.1;
  b.add(GEO.box, M.plaster, [0.3, 0.22, 0.28], [dx - 0.04, dy, dz]);
  b.add(GEO.box, M.timber, [0.04, 0.21, 0.23], [dx + 0.11, dy + 0.01, dz]);
  b.add(GEO.box, M.window, [0.05, 0.14, 0.15], [dx + 0.115, dy + 0.04, dz]);
  b.add(GEO.box, M.timber, [0.056, 0.14, 0.02], [dx + 0.118, dy + 0.04, dz]);
  b.add(GEO.box, M.timber, [0.056, 0.02, 0.15], [dx + 0.118, dy + 0.1, dz]);
  thatchRoof(
    b,
    {
      len: 0.34,
      half: 0.16,
      top: dy + 0.21,
      rise: 0.17,
      over: 0.06,
      endOver: 0.05,
      ridgeZ: false,
      x: dx - 0.02,
      z: dz,
      rows: 1,
      crossSticks: false,
      gable: M.plank,
    },
    seed + 9,
  );
  // Küçük sırt çaprazları (dormer boyuna uygun)
  for (const s of [-1, 1]) {
    stick(b, M.woodDark, 0.025, [dx + 0.06, dy + 0.31, dz - s * 0.09], [dx + 0.06, dy + 0.44, dz + s * 0.03]);
  }

  // +x duvarında pencere ve kapı (insan boyunda yüksek kapı, önü açık geçiş yolu)
  windowUnit(b, wallX, body.base + 0.34, 0.1, 'x', 1, 0.72);
  doorUnitX(b, wallX, body.base, -0.22, 0.7);
  // Kapı eşiği taşı
  b.add(GEO.box, M.stone, [0.18, body.base * 0.75, 0.4], [wallX + 0.09, 0, -0.22]);

  // ---------- Taş kaide ve tuğla kubbe fırın (+z alınlığı önünde) ----------
  const ox = -0.34;
  const oz = wallZ + 0.26; // 0.56
  const hearthH = 0.34;
  // Taş kaide ve kenar taşları
  b.add(GEO.box, M.stoneDark, [0.6, hearthH, 0.56], [ox, 0, oz]);
  b.add(GEO.box, M.stone, [0.66, 0.06, 0.62], [ox, hearthH - 0.04, oz]);
  for (let i = 0; i < 4; i++) {
    const sx = ox - 0.22 + i * 0.15;
    b.add(GEO.box, i % 2 ? M.stone : M.rock, [0.13, 0.11, 0.05], [sx, 0.02, oz + 0.28]);
    b.add(GEO.box, i % 2 ? M.rock : M.stone, [0.13, 0.11, 0.05], [sx, 0.15, oz + 0.28]);
  }
  for (let i = 0; i < 3; i++) {
    const sz = oz - 0.18 + i * 0.18;
    b.add(GEO.box, i % 2 ? M.stone : M.rock, [0.05, 0.12, 0.15], [ox - 0.3, 0.02, sz]);
    b.add(GEO.box, i % 2 ? M.rock : M.stone, [0.05, 0.12, 0.15], [ox + 0.3, 0.02, sz]);
  }
  // Kaide altında odunluk nişi ve küçük kütükler
  b.add(GEO.box, M.charred, [0.24, 0.2, 0.04], [ox, 0.01, oz + 0.295]);
  b.add(GEO.box, M.stoneDark, [0.28, 0.04, 0.06], [ox, 0.21, oz + 0.29]);
  for (let i = 0; i < 3; i++) {
    b.add(GEO.log, M.wood, [0.12, 0.055, 0.055], [ox - 0.055 + i * 0.055, 0.015 + (i === 1 ? 0.045 : 0), oz + 0.275], Math.PI / 2);
  }

  // Tuğla kubbe gövdesi
  b.add(GEO.cyl, M.brickDark, [0.58, 0.06, 0.56], [ox, hearthH + 0.01, oz - 0.02]);
  b.add(GEO.cyl, M.brick, [0.55, 0.1, 0.53], [ox, hearthH + 0.06, oz - 0.02]);
  b.add(GEO.dome, M.brick, [0.55, 0.54, 0.53], [ox, hearthH + 0.15, oz - 0.02]);

  // Fırın ağzı: tuğla kemer çerçeve, parlayan iç hazne, içerdeki somunlar ve açık demir kapak
  const mouthZ = oz + 0.24;
  b.add(GEO.box, M.brickDark, [0.28, 0.21, 0.09], [ox, hearthH + 0.02, mouthZ - 0.01]);
  b.add(GEO.box, M.brick, [0.22, 0.06, 0.09], [ox, hearthH + 0.22, mouthZ - 0.01]);
  b.add(GEO.box, M.glow, [0.18, 0.16, 0.05], [ox, hearthH + 0.04, mouthZ + 0.02]);
  // Fırın içinde pişen ekmekler
  b.add(GEO.dome, M.bread, [0.09, 0.06, 0.07], [ox - 0.03, hearthH + 0.04, mouthZ + 0.04]);
  b.add(GEO.dome, M.breadDark, [0.08, 0.055, 0.065], [ox + 0.04, hearthH + 0.04, mouthZ + 0.045]);
  // Açık demir fırın kapağı (sağ kenara menteşeli)
  b.add(GEO.box, M.iron, [0.15, 0.17, 0.024], [ox + 0.16, hearthH + 0.03, mouthZ + 0.06], 0.65);
  b.add(GEO.box, M.woodDark, [0.02, 0.045, 0.03], [ox + 0.21, hearthH + 0.09, mouthZ + 0.1], 0.65);

  // Tuğla baca (kubbenin arkasından çatı üstüne)
  brickChimney(b, ox + 0.02, oz - 0.18, hearthH + 0.34, top + 0.9, seed, 0.25);

  // Duvara yaslı fırın küreği (oven peel)
  const peelX = wallX + 0.08;
  const peelZ = wallZ + 0.06;
  stick(b, M.plank, 0.024, [peelX, 0, peelZ + 0.12], [peelX + 0.01, 0.72, peelZ - 0.02]);
  b.add(GEO.box, M.plank, [0.022, 0.19, 0.14], [peelX + 0.01, 0.68, peelZ - 0.03], 0.4);

  // ---------- Ön-sağda tahta sundurma ve ekmek tezgâhı (+x yüzü) ----------
  const ax0 = wallX;
  const ax1 = 0.88;
  const az0 = -0.84;
  const az1 = -0.06;
  const postH = 0.9;
  // Sundurma direkleri, payandalar ve kiriş
  for (const pz of [az0 + 0.05, az1 - 0.05]) {
    b.add(GEO.box, M.stoneDark, [0.1, 0.06, 0.1], [ax1 - 0.04, 0, pz]);
    stick(b, M.timber, 0.065, [ax1 - 0.04, 0.05, pz], [ax1 - 0.04, postH, pz]);
    stick(b, M.timber, 0.038, [ax1 - 0.04, postH - 0.22, pz], [ax1 - 0.24, postH - 0.02, pz]);
    stick(b, M.woodDark, 0.045, [ax0, postH + 0.18, pz], [ax1 + 0.04, postH - 0.02, pz]);
  }
  stick(b, M.timber, 0.06, [ax1 - 0.04, postH - 0.03, az0 - 0.04], [ax1 - 0.04, postH - 0.03, az1 + 0.04]);

  // Sundurma tahta çatısı (eğimli tek sıra kalaslar)
  const roofW = ax1 - ax0 + 0.12;
  const roofTilt = Math.atan2(0.22, ax1 - ax0);
  const planks = 7;
  const plankLen = (az1 - az0 + 0.14) / planks;
  for (let i = 0; i < planks; i++) {
    const pz = az0 - 0.07 + (i + 0.5) * plankLen;
    const mat = i % 2 === 0 ? M.plank : M.wood;
    b.add(GEO.box, mat, [roofW, 0.035, plankLen - 0.012], [(ax0 + ax1) / 2 + 0.02, postH + 0.09, pz], 0, 0, -roofTilt);
  }

  // Ekmek satış tezgâhı (sundurma altında, kapının sağında — kapı önü tamamen açık)
  const cx = 0.68;
  const cz = -0.62;
  const cw = 0.26;
  const cl = 0.42;
  const ch = 0.34;
  b.add(GEO.box, M.wood, [cw - 0.03, ch - 0.03, cl - 0.03], [cx, 0, cz]);
  b.add(GEO.box, M.plank, [cw + 0.04, 0.04, cl + 0.04], [cx, ch - 0.02, cz]);
  // Köşe ayakları
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.add(GEO.box, M.woodDark, [0.045, ch, 0.045], [cx + sx * (cw / 2 - 0.02), 0, cz + sz * (cl / 2 - 0.02)]);
    }
  }
  // Arka yükseltilmiş ekmek rafı
  b.add(GEO.box, M.plank, [0.13, 0.03, 0.28], [cx - 0.07, ch + 0.13, cz - 0.04]);
  for (const sz of [-0.15, 0.07]) b.add(GEO.box, M.woodDark, [0.03, 0.14, 0.03], [cx - 0.07, ch, cz + sz]);

  // Tezgâh üstündeki ekmekler (somunlar, yuvarlak ekmekler, ekmek sepeti)
  b.add(GEO.dome, M.bread, [0.12, 0.08, 0.15], [cx + 0.02, ch + 0.02, cz + 0.06], 0.15);
  b.add(GEO.dome, M.breadDark, [0.1, 0.075, 0.1], [cx + 0.03, ch + 0.02, cz - 0.08]);
  // Üst rafta küçük somunlar
  b.add(GEO.dome, M.breadDark, [0.085, 0.06, 0.085], [cx - 0.07, ch + 0.16, cz - 0.1]);
  b.add(GEO.dome, M.bread, [0.085, 0.06, 0.085], [cx - 0.07, ch + 0.16, cz + 0.02]);
  // Tezgâh köşesinde ekmek dolu sepet
  basketProp(b, cx + 0.01, cz - 0.16, 0.14, M.bread, ch + 0.02);

  // Tezgâh önünde küçük bank, yerde sepet ve su kovası (kapıdan uzakta)
  benchProp(b, 0.94, cz, true, false);
  basketProp(b, 0.88, -0.02, 0.16, M.bread);
  waterBucket(b, 0.66, 0.28, 0, 0.13);

  // ---------- Çevre eşyaları: un çuvalları (pencere altında), odun yığını, fıçı, basamak taşları ----------
  flourSack(b, 0.36, 0.26, 0.18, 0.3);
  flourSack(b, 0.42, 0.08, 0.16, -0.6);
  woodStack(b, -0.78, 0.56, 3, 2, 0.32);
  barrelProp(b, -0.84, 0.14, 0.24);
  steppingStones(b, ox + 0.05, oz + 0.38, 3, seed);
  steppingStones(b, 0.66, -0.22, 2, seed + 2);
}

/**
 * Demirci (2×2): açık yanlı pedavra çatılı demirhane; arkada tuğla-taş ocak, parlayan köz, körük ve
 * taş baca; ortada kütük üstünde örs, çekiç ve su fıçısı; sağda alet rafı, bileği taşı, kömür sepeti ve odunlar.
 */
export function blacksmith(b: B, seed: number): void {
  // Toprak/çakıl atölye zemini
  b.add(GEO.box, M.gravel, [1.86, 0.025, 1.86]);

  // Açık sundurma direkleri ve alçak arka taş duvarlar (-x ve -z)
  const x0 = -0.86;
  const x1 = 0.82;
  const z0 = -0.86;
  const z1 = 0.12;
  const postH = 0.96;
  stoneWall(b, x0, z0, x0, z1 - 0.1, 0.32, seed);
  stoneWall(b, x0 + 0.1, z0, x1 - 0.1, z0, 0.32, seed + 2);
  // Arka tahta perde (ocağın arkasında rüzgâr siperi)
  b.add(GEO.box, M.plank, [x1 - x0 - 0.1, 0.52, 0.04], [(x0 + x1) / 2, 0.32, z0 - 0.04]);

  for (const px of [x0, 0.04, x1]) {
    for (const pz of [z0, z1]) {
      b.add(GEO.box, M.stoneDark, [0.13, 0.12, 0.13], [px, 0, pz]);
      stick(b, M.timber, 0.08, [px, 0.1, pz], [px, postH, pz]);
    }
    stick(b, M.timber, 0.05, [px, postH - 0.24, z1], [px, postH - 0.02, z1 - 0.22]);
    stick(b, M.timber, 0.05, [px, postH - 0.24, z0], [px, postH - 0.02, z0 + 0.22]);
  }
  for (const pz of [z0, z1]) stick(b, M.timber, 0.07, [x0 - 0.06, postH - 0.04, pz], [x1 + 0.06, postH - 0.04, pz]);

  // Pedavra çatı (sırtı x boyunca, alınlıkları açık payandalı)
  shingleRoof(
    b,
    {
      len: x1 - x0,
      half: (z1 - z0) / 2,
      top: postH,
      rise: 0.62,
      over: 0.18,
      endOver: 0.12,
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      rows: 4,
      gable: null,
    },
    seed,
  );
  // Açık alınlık makası (+x ve -x uçlarda)
  for (const px of [x0, x1]) {
    const zm = (z0 + z1) / 2;
    stick(b, M.timber, 0.06, [px, postH - 0.02, z0], [px, postH - 0.02, z1]);
    stick(b, M.timber, 0.055, [px, postH, zm], [px, postH + 0.58, zm]);
    stick(b, M.timber, 0.045, [px, postH, zm - 0.26], [px, postH + 0.34, zm]);
    stick(b, M.timber, 0.045, [px, postH, zm + 0.26], [px, postH + 0.34, zm]);
  }

  // ---------- Demirci ocağı (arka-sol) ve yüksek taş baca ----------
  const fx = -0.42;
  const fz = -0.12;
  // Taş kaide ve altta odunluk
  b.add(GEO.box, M.stone, [0.58, 0.36, 0.56], [fx, 0, fz]);
  b.add(GEO.box, M.stoneDark, [0.64, 0.06, 0.62], [fx, 0.34, fz]);
  b.add(GEO.box, M.charred, [0.26, 0.22, 0.04], [fx, 0.02, fz + 0.285]);
  for (let i = 0; i < 3; i++) b.add(GEO.log, M.wood, [0.14, 0.055, 0.055], [fx - 0.06 + i * 0.06, 0.02 + (i === 1 ? 0.045 : 0), fz + 0.27], Math.PI / 2);
  // Tuğla ocak davlumbazı ve parlayan köz yatağı
  b.add(GEO.box, M.brick, [0.52, 0.48, 0.46], [fx, 0.39, fz - 0.04]);
  b.add(GEO.box, M.brickDark, [0.36, 0.32, 0.06], [fx, 0.41, fz + 0.19]);
  b.add(GEO.box, M.glow, [0.28, 0.2, 0.06], [fx, 0.42, fz + 0.21]);
  b.add(GEO.dodeca, M.charred, [0.1, 0.06, 0.08], [fx - 0.06, 0.41, fz + 0.23]);
  b.add(GEO.dodeca, M.charred, [0.09, 0.06, 0.08], [fx + 0.06, 0.41, fz + 0.23]);
  // Taş baca (çatıdan taşar)
  stoneChimney(b, fx - 0.04, fz - 0.08, 0.85, postH + 0.92, seed, 0.28);

  // Körük (ocağın solunda)
  b.add(GEO.box, M.woodDark, [0.06, 0.34, 0.06], [fx - 0.34, 0, fz + 0.12]);
  b.add(GEO.box, M.plank, [0.22, 0.03, 0.3], [fx - 0.34, 0.32, fz + 0.12], 0, 0.18);
  b.add(GEO.box, M.leather, [0.18, 0.11, 0.24], [fx - 0.34, 0.35, fz + 0.12], 0, 0.12);
  b.add(GEO.box, M.plank, [0.22, 0.03, 0.3], [fx - 0.34, 0.46, fz + 0.12], 0, -0.1);
  stick(b, M.iron, 0.03, [fx - 0.3, 0.4, fz + 0.08], [fx - 0.14, 0.44, fz + 0.08]);

  // ---------- Örs, kütük, çekiç ve su fıçısı (ön-orta) ----------
  const ax = -0.06;
  const az = 0.56;
  b.add(GEO.cyl, M.woodDark, [0.34, 0.28, 0.34], [ax, 0, az]);
  b.add(GEO.cyl, M.lumber, [0.31, 0.015, 0.31], [ax, 0.28, az]);
  b.add(GEO.cyl, M.iron, [0.35, 0.025, 0.35], [ax, 0.16, az]);
  // Örs gövdesi ve boynuzu
  b.add(GEO.box, M.iron, [0.22, 0.07, 0.14], [ax, 0.29, az], 0.2);
  b.add(GEO.box, M.iron, [0.14, 0.08, 0.1], [ax, 0.36, az], 0.2);
  b.add(GEO.box, M.iron, [0.32, 0.08, 0.14], [ax, 0.43, az], 0.2);
  b.add(GEO.cone4, M.iron, [0.11, 0.16, 0.11], [ax - 0.17, 0.47, az + 0.03], 0.2, 0, Math.PI / 2);
  // Örs üstünde çekiç
  stick(b, M.wood, 0.022, [ax - 0.02, 0.52, az + 0.02], [ax + 0.14, 0.54, az - 0.06]);
  b.add(GEO.box, M.iron, [0.055, 0.05, 0.09], [ax - 0.01, 0.51, az + 0.02], 0.2);
  // Su soğutma fıçısı
  barrelProp(b, 0.24, 0.78, 0.24);
  b.add(GEO.cyl, M.water, [0.2, 0.012, 0.2], [0.24, 0.32, 0.78]);

  // ---------- Sağ yanda alet rafı, bileği taşı, kömür ve odun ----------
  // Alet rafı (A-çerçeve)
  const rx = 0.56;
  const rz = -0.28;
  for (const e of [-0.22, 0.22]) {
    stick(b, M.woodDark, 0.032, [rx + e, 0, rz - 0.1], [rx + e, 0.62, rz]);
    stick(b, M.woodDark, 0.032, [rx + e, 0, rz + 0.1], [rx + e, 0.62, rz]);
  }
  stick(b, M.wood, 0.03, [rx - 0.26, 0.54, rz], [rx + 0.26, 0.54, rz]);
  stick(b, M.wood, 0.03, [rx - 0.24, 0.28, rz], [rx + 0.24, 0.28, rz]);
  for (let i = 0; i < 3; i++) {
    const tx = rx - 0.14 + i * 0.14;
    stick(b, M.iron, 0.02, [tx, 0.3, rz + 0.02], [tx, 0.54, rz + 0.02]);
    b.add(GEO.box, M.iron, [0.06, 0.04, 0.03], [tx, 0.48, rz + 0.02]);
  }

  grindstone(b, 0.64, 0.54, -0.5);
  basketProp(b, 0.06, -0.56, 0.22, M.charred);
  woodStack(b, -0.78, 0.68, 3, 2, 0.32);
  woodStack(b, 0.78, -0.02, 2, 2, 0.28);
  steppingStones(b, -0.42, 0.72, 3, seed);
}

/**
 * Tabakhane (2×2): arka-solda açık pedavra çatılı deri işleme sundurması ve tezgâh,
 * ortada deri sıyırma kütüğü, önde iki ahşap çerçeveli tabaklama teknesi, sağda iki deri germe çerçevesi.
 */
export function tannery(b: B, seed: number): void {
  b.add(GEO.box, M.foundation, [1.86, 0.02, 1.86]);

  // Arka-sol açık sundurma
  const x0 = -0.88;
  const x1 = 0.18;
  const z0 = -0.88;
  const z1 = -0.04;
  const postH = 0.84;
  for (const px of [x0, (x0 + x1) / 2, x1]) {
    for (const pz of [z0, z1]) {
      stick(b, M.timber, 0.075, [px, 0, pz], [px, postH, pz]);
    }
    stick(b, M.timber, 0.04, [px, postH - 0.22, z1], [px, postH - 0.02, z1 - 0.2]);
  }
  for (const pz of [z0, z1]) stick(b, M.timber, 0.065, [x0 - 0.06, postH - 0.04, pz], [x1 + 0.06, postH - 0.04, pz]);
  // Alçak arka ve sol korkuluk tahtaları
  b.add(GEO.box, M.plank, [x1 - x0, 0.38, 0.04], [(x0 + x1) / 2, 0, z0 - 0.02]);
  b.add(GEO.box, M.plank, [0.04, 0.38, z1 - z0], [x0 - 0.02, 0, (z0 + z1) / 2]);

  shingleRoof(
    b,
    {
      len: x1 - x0,
      half: (z1 - z0) / 2,
      top: postH,
      rise: 0.48,
      over: 0.16,
      endOver: 0.12,
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      rows: 3,
      gable: null,
    },
    seed,
  );

  // Sundurma içi: çalışma tezgâhı, deri ruloları, sandık ve fıçılar
  const tx = -0.34;
  const tz = -0.24;
  b.add(GEO.box, M.plank, [0.58, 0.045, 0.26], [tx, 0.32, tz]);
  for (const sx of [-0.24, 0.24]) for (const sz of [-0.09, 0.09]) b.add(GEO.box, M.woodDark, [0.04, 0.32, 0.04], [tx + sx, 0, tz + sz]);
  b.add(GEO.log, M.leather, [0.2, 0.07, 0.07], [tx + 0.12, 0.365, tz], Math.PI / 2);
  b.add(GEO.log, M.hide, [0.2, 0.065, 0.065], [tx + 0.2, 0.365, tz], Math.PI / 2);
  b.add(GEO.box, M.hide, [0.22, 0.02, 0.18], [tx - 0.12, 0.365, tz + 0.02]);
  crateProp(b, -0.66, -0.6, 0.28, 0, 0.1);
  barrelProp(b, 0.02, -0.64, 0.24);
  barrelProp(b, -0.78, 0.24, 0.24);
  // Asılı deriler (sundurma direğinde)
  b.add(GEO.box, M.leather, [0.03, 0.22, 0.16], [x0 - 0.03, 0.44, -0.32]);
  b.add(GEO.box, M.hide, [0.03, 0.2, 0.14], [x0 - 0.03, 0.46, -0.56]);

  // ---------- İki kare ahşap tabaklama teknesi (ön-orta ve ön-sağ) ----------
  const vat = (vx: number, vz: number, mat: THREE.Material) => {
    const s = 0.52;
    const h = 0.18;
    b.add(GEO.box, M.charred, [s - 0.06, 0.04, s - 0.06], [vx, 0.02, vz]);
    b.add(GEO.box, mat, [s - 0.1, 0.02, s - 0.1], [vx, h - 0.04, vz]);
    for (const e of [-1, 1]) {
      b.add(GEO.box, M.wood, [s, h, 0.06], [vx, 0, vz + e * (s / 2 - 0.03)]);
      b.add(GEO.box, M.wood, [0.06, h, s], [vx + e * (s / 2 - 0.03), 0, vz]);
      for (const f of [-1, 1]) b.add(GEO.box, M.woodDark, [0.075, h + 0.03, 0.075], [vx + e * (s / 2 - 0.03), 0, vz + f * (s / 2 - 0.03)]);
    }
    // Tekne kenarına asılmış deri
    b.add(GEO.box, M.hide, [0.18, 0.06, 0.14], [vx - 0.08, h - 0.01, vz - s / 2 + 0.04]);
  };
  vat(-0.08, 0.62, M.leather);
  vat(0.54, 0.34, M.soil);

  // Deri sıyırma kütüğü (eğik kütük + ayaklar)
  stick(b, M.wood, 0.11, [0.04, 0.04, 0.22], [0.24, 0.34, -0.02], GEO.cyl6);
  stick(b, M.woodDark, 0.035, [0.18, 0, -0.08], [0.22, 0.3, -0.02]);
  stick(b, M.woodDark, 0.035, [0.28, 0, 0.06], [0.22, 0.3, -0.02]);

  // ---------- Sağ-arkada iki deri germe çerçevesi ----------
  const stretchFrame = (fx: number, fz: number, rot: number, hideMat: THREE.Material) => {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const P = (lx: number, ly: number, lz: number): [number, number, number] => [fx + lx * c + lz * s, ly, fz - lx * s + lz * c];
    const fw = 0.42;
    const fh = 0.66;
    for (const e of [-1, 1]) {
      stick(b, M.woodDark, 0.035, P((e * fw) / 2, 0, 0.08), P((e * fw) / 2, fh, -0.04));
      stick(b, M.woodDark, 0.03, P((e * fw) / 2, 0, -0.18), P((e * fw) / 2, fh * 0.72, -0.02));
    }
    stick(b, M.wood, 0.032, P(-fw / 2 - 0.05, fh - 0.04, -0.03), P(fw / 2 + 0.05, fh - 0.04, -0.03));
    stick(b, M.wood, 0.032, P(-fw / 2 - 0.05, 0.1, 0.06), P(fw / 2 + 0.05, 0.1, 0.06));
    b.add(GEO.box, hideMat, [fw - 0.09, fh - 0.22, 0.025], P(0, 0.14, 0.02), rot, -0.16);
  };
  stretchFrame(0.62, -0.54, -0.55, M.hide);
  stretchFrame(0.8, -0.14, -0.55, M.leather);

  // Palet üstünde katlı deriler, el arabası, kova ve basamak taşları
  b.add(GEO.box, M.plank, [0.34, 0.04, 0.3], [-0.56, 0, 0.62]);
  for (let i = 0; i < 3; i++) b.add(GEO.box, i % 2 ? M.hide : M.leather, [0.28, 0.045, 0.24], [-0.56, 0.04 + i * 0.045, 0.62], (i - 1) * 0.06);
  wheelbarrow(b, -0.78, 0.68, 0.75);
  waterBucket(b, -0.34, 0.42, 0, 0.13);
  steppingStones(b, 0.5, 0.78, 3, seed);
}

/**
 * Terzi (2×2): taş temelli ve payandalı atölye evi, pedavra çatı ve taş baca;
 * ön-solda (+z) pedavra sundurma altında giysi askısı, kesim masası ve manken;
 * ön-sağda (+x) kapı, pancurlu pencere, asılı tabela, kumaş sandığı ve renkli iplik askısı.
 */
export function tailor(b: B, seed: number): void {
  const body: Body = { x: -0.1, z: -0.34, w: 1.24, d: 0.92, base: 0.16, wallH: 0.78 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.12
  const sideX = body.x + body.w / 2; // 0.52

  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 3, sideBays: 2, wall: rnd(seed, 1) > 0.5 ? M.plaster : M.plasterWarm });
  shingleRoof(
    b,
    {
      len: body.w,
      half: body.d / 2,
      top,
      rise: 0.64,
      over: 0.18,
      endOver: 0.14,
      x: body.x,
      z: body.z,
      rows: 4,
    },
    seed,
  );
  stoneChimney(b, body.x - 0.2, body.z - 0.24, 0.2, top + 0.86, seed, 0.24);

  // +x alınlık yüzünde kapı, pencere ve asılı terzi tabelası
  doorUnitX(b, sideX, body.base, body.z + 0.14, 0.56);
  b.add(GEO.box, M.stone, [0.18, body.base * 0.65, 0.4], [sideX + 0.1, 0, body.z + 0.14]);
  windowUnit(b, sideX, body.base + 0.26, body.z - 0.24, 'x', 1, 0.72);
  // Alınlıkta asılı tabela
  stick(b, M.woodDark, 0.035, [sideX, top + 0.18, body.z + 0.04], [sideX + 0.24, top + 0.18, body.z + 0.04]);
  b.add(GEO.box, M.plank, [0.03, 0.2, 0.2], [sideX + 0.18, top - 0.04, body.z + 0.04]);
  b.add(GEO.box, M.iron, [0.04, 0.1, 0.025], [sideX + 0.18, top + 0.01, body.z + 0.04], 0, 0.5);
  b.add(GEO.box, M.iron, [0.04, 0.1, 0.025], [sideX + 0.18, top + 0.01, body.z + 0.04], 0, -0.5);

  // +z duvarında pencere
  windowUnit(b, body.x + 0.24, body.base + 0.26, frontZ, 'z', 1, 0.72);

  // ---------- Ön-solda (+z) pedavra çatılı açık atölye sundurması ----------
  const sx0 = body.x - body.w / 2 - 0.08; // -0.80
  const sx1 = body.x + 0.44; // 0.34
  const sz0 = frontZ;
  const sz1 = 0.88;
  const deckY = 0.1;
  const postH = 0.66;
  // Tahta veranda zemini
  b.add(GEO.box, M.stoneDark, [sx1 - sx0 + 0.04, deckY, sz1 - sz0], [(sx0 + sx1) / 2, 0, (sz0 + sz1) / 2]);
  b.add(GEO.box, M.plank, [sx1 - sx0 + 0.06, 0.035, sz1 - sz0 + 0.04], [(sx0 + sx1) / 2, deckY, (sz0 + sz1) / 2]);
  for (const px of [sx0 + 0.05, sx1 - 0.05]) {
    stick(b, M.timber, 0.065, [px, deckY, sz1 - 0.05], [px, deckY + postH, sz1 - 0.05]);
    stick(b, M.timber, 0.035, [px, deckY + postH - 0.2, sz1 - 0.05], [px, deckY + postH - 0.02, sz1 - 0.24]);
  }
  stick(b, M.timber, 0.06, [sx0, deckY + postH - 0.03, sz1 - 0.05], [sx1, deckY + postH - 0.03, sz1 - 0.05]);
  shingleRoof(
    b,
    {
      len: sx1 - sx0,
      half: sz1 - sz0,
      top: deckY + postH,
      rise: 0.24,
      over: 0.14,
      endOver: 0.08,
      x: (sx0 + sx1) / 2,
      z: sz0 - 0.02,
      oneSide: 1,
      rows: 3,
      gable: null,
    },
    seed + 7,
  );

  // Giysi askısı (solda, renkli tunikler)
  const rx = sx0 + 0.22;
  const rz = sz0 + 0.38;
  for (const dz of [-0.24, 0.24]) stick(b, M.woodDark, 0.03, [rx, deckY + 0.03, rz + dz], [rx, deckY + 0.54, rz + dz]);
  stick(b, M.wood, 0.028, [rx, deckY + 0.52, rz - 0.28], [rx, deckY + 0.52, rz + 0.28]);
  const tunics = [M.canvasRed, M.cheese, M.vegGreen, M.canvasBlue];
  for (let i = 0; i < tunics.length; i++) {
    b.add(GEO.box, tunics[i]!, [0.09, 0.28, 0.075], [rx, deckY + 0.22, rz - 0.15 + i * 0.1]);
  }

  // Kesim masası ve katlı kumaşlar (ortada)
  const tx = -0.14;
  const tz = sz0 + 0.44;
  b.add(GEO.box, M.plank, [0.46, 0.04, 0.24], [tx, deckY + 0.28, tz]);
  for (const ex of [-0.19, 0.19]) for (const ez of [-0.08, 0.08]) b.add(GEO.box, M.woodDark, [0.035, 0.28, 0.035], [tx + ex, deckY + 0.03, tz + ez]);
  b.add(GEO.box, M.canvasBlue, [0.15, 0.04, 0.14], [tx - 0.12, deckY + 0.32, tz]);
  b.add(GEO.box, M.canvasRed, [0.13, 0.035, 0.12], [tx - 0.12, deckY + 0.36, tz]);
  b.add(GEO.box, M.canvas, [0.16, 0.02, 0.22], [tx + 0.1, deckY + 0.32, tz + 0.02]);

  // Terzi mankeni (sağ köşede)
  const mx = sx1 - 0.14;
  const mz = sz0 + 0.44;
  b.add(GEO.cyl6, M.woodDark, [0.12, 0.025, 0.12], [mx, deckY + 0.03, mz]);
  stick(b, M.woodDark, 0.025, [mx, deckY + 0.04, mz], [mx, deckY + 0.54, mz]);
  b.add(GEO.cyl6, M.burlap, [0.13, 0.24, 0.1], [mx, deckY + 0.26, mz]);

  // ---------- Sağ (+x) ve ön çevre eşyaları (kapı önü tamamen açık) ----------
  // Kumaş sandığı (+x duvarında pencerenin altında, kapıdan uzakta)
  b.add(GEO.box, M.woodDark, [0.22, 0.18, 0.28], [sideX + 0.16, 0, body.z - 0.34]);
  b.add(GEO.box, M.canvasRed, [0.16, 0.05, 0.11], [sideX + 0.16, 0.17, body.z - 0.28]);
  b.add(GEO.box, M.canvasBlue, [0.16, 0.05, 0.11], [sideX + 0.16, 0.17, body.z - 0.4]);
  // Renkli iplik askısı (arka-sağ köşede, kapı yolundan uzakta)
  const yx = 0.84;
  const yz = -0.76;
  stick(b, M.woodDark, 0.035, [yx, 0, yz], [yx, 0.58, yz]);
  b.add(GEO.box, M.woodDark, [0.16, 0.03, 0.16], [yx, 0, yz]);
  for (const yy of [0.3, 0.5]) {
    stick(b, M.wood, 0.025, [yx, yy, yz - 0.16], [yx, yy, yz + 0.16]);
    b.add(GEO.cyl6, M.canvasRed, [0.05, 0.14, 0.05], [yx, yy - 0.12, yz - 0.09]);
    b.add(GEO.cyl6, M.cheese, [0.05, 0.14, 0.05], [yx, yy - 0.12, yz + 0.09]);
  }
  basketProp(b, 0.54, 0.62, 0.18, M.canvasBlue);
  basketProp(b, -0.84, 0.68, 0.18, M.canvasRed);
  barrelProp(b, -0.88, 0.36, 0.22);
  steppingStones(b, 0.78, body.z + 0.14, 2, seed);
}

/**
 * Dokumacı (2×2): açık yanlı pedavra çatılı dokuma pavyonu; ortada büyük ahşap dokuma tezgâhı ve
 * çizgili kumaş, solda çıkrık ve yün sepeti, sağda renkli kumaş rafları ve masa, üst kirişlerde boyalı iplikler.
 */
export function weaver(b: B, seed: number): void {
  b.add(GEO.box, M.foundation, [1.86, 0.02, 1.86]);

  // Açık pavyon iskeleti
  const x0 = -0.82;
  const x1 = 0.82;
  const z0 = -0.82;
  const z1 = 0.56;
  const postH = 0.88;
  // Arka alçak duvarlar
  b.add(GEO.box, M.plank, [x1 - x0, 0.42, 0.04], [(x0 + x1) / 2, 0, z0 - 0.02]);
  b.add(GEO.box, M.plank, [0.04, 0.42, z1 - z0 - 0.4], [x0 - 0.02, 0, z0 + (z1 - z0 - 0.4) / 2]);

  for (const px of [x0, 0.18, x1]) {
    for (const pz of [z0, z1]) {
      stick(b, M.timber, 0.075, [px, 0, pz], [px, postH, pz]);
    }
    stick(b, M.timber, 0.04, [px, postH - 0.22, z1], [px, postH - 0.02, z1 - 0.2]);
  }
  for (const pz of [z0, z1]) stick(b, M.timber, 0.065, [x0 - 0.06, postH - 0.04, pz], [x1 + 0.06, postH - 0.04, pz]);

  shingleRoof(
    b,
    {
      len: x1 - x0,
      half: (z1 - z0) / 2,
      top: postH,
      rise: 0.56,
      over: 0.16,
      endOver: 0.12,
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      rows: 4,
      gable: null,
    },
    seed,
  );
  // Açık alınlık makası
  for (const px of [x0, x1]) {
    const zm = (z0 + z1) / 2;
    stick(b, M.timber, 0.055, [px, postH - 0.02, z0], [px, postH - 0.02, z1]);
    stick(b, M.timber, 0.05, [px, postH, zm], [px, postH + 0.52, zm]);
  }

  // ---------- Büyük ahşap dokuma tezgâhı (ortada) ----------
  const lx = -0.1;
  const lz = -0.06;
  const lw = 0.62;
  const ld = 0.52;
  const lh = 0.68;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.add(GEO.box, M.woodDark, [0.05, lh, 0.05], [lx + sx * (lw / 2), 0, lz + sz * (ld / 2)]);
    }
    stick(b, M.wood, 0.04, [lx + sx * (lw / 2), 0.3, lz - ld / 2], [lx + sx * (lw / 2), 0.3, lz + ld / 2]);
    stick(b, M.wood, 0.04, [lx + sx * (lw / 2), lh - 0.04, lz - ld / 2], [lx + sx * (lw / 2), lh - 0.04, lz + ld / 2]);
  }
  // Üst kiriş, çözgü ipleri ve dokunmakta olan çizgili kumaş
  stick(b, M.wood, 0.045, [lx - lw / 2 - 0.04, lh - 0.04, lz], [lx + lw / 2 + 0.04, lh - 0.04, lz]);
  b.add(GEO.box, M.wool, [lw - 0.1, 0.34, 0.02], [lx, 0.32, lz - 0.04]);
  b.add(GEO.box, M.canvasBlue, [lw - 0.1, 0.03, 0.24], [lx, 0.31, lz + 0.1]);
  b.add(GEO.box, M.canvasRed, [lw - 0.1, 0.034, 0.06], [lx, 0.312, lz + 0.12]);
  b.add(GEO.box, M.cheese, [lw - 0.1, 0.034, 0.04], [lx, 0.312, lz + 0.04]);
  // Dokumacı bankı (tezgâh önünde)
  benchProp(b, lx, lz + ld / 2 + 0.14, false, false);

  // ---------- Sağda renkli kumaş rafı ve çalışma masası ----------
  const sx = 0.56;
  const sz = -0.44;
  for (const ex of [-0.18, 0.18]) for (const ez of [-0.1, 0.1]) b.add(GEO.box, M.woodDark, [0.035, 0.62, 0.035], [sx + ex, 0, sz + ez]);
  const bolts = [M.canvasBlue, M.canvasRed, M.cheese, M.wool];
  for (let r = 0; r < 3; r++) {
    const ry = 0.14 + r * 0.2;
    b.add(GEO.box, M.plank, [0.4, 0.025, 0.22], [sx, ry, sz]);
    b.add(GEO.log, bolts[r % bolts.length]!, [0.16, 0.08, 0.08], [sx - 0.09, ry + 0.025, sz], Math.PI / 2);
    b.add(GEO.log, bolts[(r + 1) % bolts.length]!, [0.16, 0.08, 0.08], [sx + 0.09, ry + 0.025, sz], Math.PI / 2);
  }
  // Sağ-önde küçük masa ve iplik yumağı
  b.add(GEO.box, M.plank, [0.34, 0.035, 0.22], [0.56, 0.26, 0.24]);
  for (const ex of [-0.14, 0.14]) for (const ez of [-0.08, 0.08]) b.add(GEO.box, M.woodDark, [0.03, 0.26, 0.03], [0.56 + ex, 0, 0.24 + ez]);
  b.add(GEO.dodeca, M.canvasRed, [0.1, 0.09, 0.1], [0.5, 0.295, 0.24]);

  // ---------- Solda çıkrık (spinning wheel) ve yün sepetleri ----------
  const wx = -0.62;
  const wz = 0.22;
  b.add(GEO.box, M.wood, [0.28, 0.035, 0.12], [wx, 0.18, wz], 0.3);
  for (const ex of [-0.1, 0.1]) b.add(GEO.box, M.woodDark, [0.03, 0.18, 0.03], [wx + ex, 0, wz]);
  b.add(GEO.cyl, M.woodDark, [0.28, 0.035, 0.28], [wx - 0.06, 0.34, wz], 0.3, Math.PI / 2);
  stick(b, M.woodDark, 0.022, [wx + 0.09, 0.2, wz], [wx + 0.11, 0.44, wz]);
  b.add(GEO.dodeca, M.wool, [0.08, 0.12, 0.08], [wx + 0.11, 0.34, wz]);

  // Kirişlerden sarkan boyalı iplik çileleri
  const skeins: [number, number, THREE.Material][] = [
    [-0.64, -0.34, M.canvasBlue],
    [-0.5, -0.34, M.canvasRed],
    [0.12, -0.62, M.cheese],
    [0.26, -0.62, M.canvasBlue],
  ];
  for (const [kx, kz, km] of skeins) b.add(GEO.cyl6, km, [0.06, 0.2, 0.06], [kx, postH - 0.26, kz]);

  // Boya tekneleri, yün sepetleri ve basamak taşları
  barrelProp(b, -0.58, -0.58, 0.22);
  b.add(GEO.cyl, M.canvasRed, [0.18, 0.01, 0.18], [-0.58, 0.29, -0.58]);
  basketProp(b, -0.82, 0.68, 0.2, M.wool);
  basketProp(b, 0.36, 0.72, 0.2, M.wool);
  basketProp(b, -0.26, 0.78, 0.18, M.canvasRed);
  steppingStones(b, 0.04, 0.76, 3, seed);
}

/**
 * Şifacı kulübesi (2×2): beyaz sıvalı payandalı kulübe, çiçekli-yosunlu pedavra çatı ve taş baca;
 * ön-solda (+z) sundurma altında iksir tezgâhı, havan, kurutulmuş ot demetleri ve renkli şişeler;
 * önde yükseltilmiş şifalı bitki yatağı, sağda kurutma sehpası, yağmur fıçısı ve tabela.
 */
export function healerHut(b: B, seed: number): void {
  const body: Body = { x: -0.14, z: -0.34, w: 1.16, d: 0.88, base: 0.16, wallH: 0.74 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.10
  const sideX = body.x + body.w / 2; // 0.44

  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 3, sideBays: 2, wall: M.whitewash });
  shingleRoof(
    b,
    {
      len: body.w,
      half: body.d / 2,
      top,
      rise: 0.62,
      over: 0.18,
      endOver: 0.14,
      x: body.x,
      z: body.z,
      rows: 4,
    },
    seed,
  );
  stoneChimney(b, body.x - 0.18, body.z - 0.22, 0.2, top + 0.84, seed, 0.22);

  // Çatı üstünde çiçekli sarmaşık kümeleri
  for (const [vx, vy, vz, fm] of [
    [body.x + 0.34, top + 0.42, body.z + 0.18, M.cheese],
    [body.x - 0.42, top + 0.24, body.z + 0.28, M.blossom],
    [body.x + 0.12, top + 0.18, body.z + 0.44, M.blossom],
  ] as const) {
    b.add(GEO.ico, M.vegGreen, [0.22, 0.12, 0.18], [vx, vy, vz]);
    b.add(GEO.box, fm, [0.055, 0.055, 0.055], [vx + 0.05, vy + 0.08, vz + 0.04]);
    b.add(GEO.box, M.whitewash, [0.045, 0.045, 0.045], [vx - 0.05, vy + 0.07, vz - 0.03]);
  }

  // +x yüzünde kapı, basamak, tabela ve yağmur fıçısı
  doorUnitX(b, sideX, body.base, body.z + 0.08, 0.54);
  b.add(GEO.box, M.stone, [0.18, body.base * 0.65, 0.38], [sideX + 0.1, 0, body.z + 0.08]);
  // Asılı havan tabelası
  stick(b, M.woodDark, 0.03, [sideX, body.base + 0.58, body.z + 0.34], [sideX + 0.2, body.base + 0.58, body.z + 0.34]);
  b.add(GEO.box, M.plank, [0.03, 0.18, 0.18], [sideX + 0.15, body.base + 0.38, body.z + 0.34]);
  b.add(GEO.box, M.herb, [0.04, 0.08, 0.08], [sideX + 0.15, body.base + 0.43, body.z + 0.34]);
  barrelProp(b, sideX + 0.16, body.z - 0.42, 0.2);

  // ---------- Ön-solda (+z) pedavra çatılı şifacı sundurması ----------
  const sx0 = body.x - body.w / 2 - 0.06;
  const sx1 = body.x + 0.44;
  const sz0 = frontZ;
  const sz1 = 0.72;
  const deckY = 0.1;
  const postH = 0.64;
  b.add(GEO.box, M.stoneDark, [sx1 - sx0 + 0.04, deckY, sz1 - sz0], [(sx0 + sx1) / 2, 0, (sz0 + sz1) / 2]);
  b.add(GEO.box, M.plank, [sx1 - sx0 + 0.06, 0.035, sz1 - sz0 + 0.04], [(sx0 + sx1) / 2, deckY, (sz0 + sz1) / 2]);
  for (const px of [sx0 + 0.05, sx1 - 0.05]) {
    stick(b, M.timber, 0.06, [px, deckY, sz1 - 0.05], [px, deckY + postH, sz1 - 0.05]);
  }
  stick(b, M.timber, 0.055, [sx0, deckY + postH - 0.03, sz1 - 0.05], [sx1, deckY + postH - 0.03, sz1 - 0.05]);
  shingleRoof(
    b,
    {
      len: sx1 - sx0,
      half: sz1 - sz0,
      top: deckY + postH,
      rise: 0.22,
      over: 0.12,
      endOver: 0.08,
      x: (sx0 + sx1) / 2,
      z: sz0 - 0.02,
      oneSide: 1,
      rows: 3,
      gable: null,
    },
    seed + 5,
  );

  // Sundurmada iksir masası, havan ve kurutulmuş otlar
  const tx = -0.34;
  const tz = sz0 + 0.3;
  b.add(GEO.box, M.plank, [0.44, 0.035, 0.22], [tx, deckY + 0.26, tz]);
  for (const ex of [-0.18, 0.18]) for (const ez of [-0.08, 0.08]) b.add(GEO.box, M.woodDark, [0.03, 0.26, 0.03], [tx + ex, deckY + 0.03, tz + ez]);
  b.add(GEO.cyl, M.stone, [0.09, 0.07, 0.09], [tx + 0.1, deckY + 0.295, tz]);
  b.add(GEO.box, M.herb, [0.14, 0.03, 0.1], [tx - 0.08, deckY + 0.295, tz]);
  // Kirişten sarkan ot demetleri
  for (let i = 0; i < 4; i++) {
    const hx = sx0 + 0.18 + i * 0.22;
    b.add(GEO.cyl6, i % 2 ? M.herb : M.blossom, [0.05, 0.16, 0.05], [hx, deckY + postH - 0.22, sz1 - 0.08]);
  }
  // Renkli iksir şişeleri (küçük sehpa üstünde)
  b.add(GEO.box, M.plank, [0.3, 0.03, 0.12], [0.22, 0.14, sz1 + 0.08]);
  for (const [bx, bm] of [[0.13, M.vegGreen], [0.22, M.cheese], [0.31, M.canvasBlue]] as const) {
    b.add(GEO.cyl6, bm, [0.055, 0.11, 0.055], [bx, 0.17, sz1 + 0.08]);
  }

  // ---------- Yükseltilmiş şifalı bitki yatağı, kurutma sehpası ve sepetler ----------
  const gx = 0.42;
  const gz = 0.62;
  b.add(GEO.box, M.plank, [0.68, 0.1, 0.36], [gx, 0, gz], -0.35);
  b.add(GEO.box, M.soil, [0.6, 0.08, 0.28], [gx, 0.03, gz], -0.35);
  for (let i = 0; i < 4; i++) {
    const off = (i - 1.5) * 0.14;
    const bx = gx + off * Math.cos(-0.35);
    const bz = gz - off * Math.sin(-0.35);
    b.add(GEO.ico, i % 2 ? M.vegGreen : M.herb, [0.13, 0.12, 0.13], [bx, 0.1, bz]);
    if (i % 2 === 0) b.add(GEO.box, M.blossom, [0.05, 0.06, 0.05], [bx, 0.2, bz]);
  }
  // Kurutma sehpası arka-sağ köşede (kapı önü tamamen açık)
  dryingRack(b, 0.8, -0.78, 0.15, 0.46, M.herb, 4, seed, [0.055, 0.16, 0.04]);
  basketProp(b, -0.84, 0.62, 0.18, M.herb);
  basketProp(b, -0.62, 0.78, 0.18, M.blossom);
  steppingStones(b, 0.76, body.z + 0.08, 2, seed);
}

/**
 * Birahane (2×2): taş alt duvarlı ve payandalı ana bina, pedavra çatı ve tuğla baca;
 * sağda (+x) açık sundurma altında tuğla kaideli bakır bira kazanı ve buhar borusu;
 * önde istifli bira fıçıları, arpa çuvalları, karıştırma kürekleri ve fıçı el arabası.
 */
export function brewery(b: B, seed: number): void {
  // Ana bina (sol-arka, alınlık +z'ye bakar)
  const body: Body = { x: -0.34, z: -0.22, w: 0.96, d: 1.14, base: 0.16, wallH: 0.74 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.35
  const sideX = body.x + body.w / 2; // 0.14

  stoneBase(b, body, seed);
  // Taş gövde ve köşe dikmeleri
  b.assembly?.section('wall');
  b.add(GEO.box, M.stone, [body.w, body.wallH, body.d], [body.x, body.base, body.z]);
  b.assembly?.section();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(GEO.box, M.timber, [0.075, body.wallH, 0.075], [body.x + sx * body.w / 2, body.base, body.z + sz * body.d / 2]);
  shingleRoof(
    b,
    {
      len: body.d,
      half: body.w / 2,
      top,
      rise: 0.62,
      over: 0.18,
      endOver: 0.14,
      ridgeZ: true,
      x: body.x,
      z: body.z,
      rows: 4,
      gable: M.plaster,
    },
    seed,
  );
  brickChimney(b, body.x - 0.16, body.z - 0.24, top + 0.1, top + 0.9, seed, 0.22);

  // +z alınlık yüzünde kapı, pancurlu pencere ve basamak
  doorUnit(b, body.x + 0.18, body.base, frontZ, 0.56);
  b.add(GEO.box, M.stone, [0.4, body.base * 0.65, 0.18], [body.x + 0.18, 0, frontZ + 0.1]);
  windowUnit(b, body.x - 0.22, body.base + 0.26, frontZ, 'z', 1, 0.72);

  // ---------- Sağda (+x) açık kazan sundurması ----------
  const ax0 = sideX;
  const ax1 = 0.88;
  const az0 = -0.68;
  const az1 = 0.24;
  const postH = 0.8;
  for (const pz of [az0 + 0.05, az1 - 0.05]) {
    b.add(GEO.box, M.stoneDark, [0.1, 0.08, 0.1], [ax1 - 0.04, 0, pz]);
    stick(b, M.timber, 0.07, [ax1 - 0.04, 0.06, pz], [ax1 - 0.04, postH, pz]);
    stick(b, M.timber, 0.04, [ax1 - 0.04, postH - 0.22, pz], [ax1 - 0.26, postH - 0.02, pz]);
  }
  stick(b, M.timber, 0.065, [ax1 - 0.04, postH - 0.03, az0 - 0.04], [ax1 - 0.04, postH - 0.03, az1 + 0.04]);
  shingleRoof(
    b,
    {
      len: ax1 - ax0 + 0.08,
      half: (az1 - az0) / 2,
      top: postH,
      rise: 0.44,
      over: 0.14,
      endOver: 0.1,
      x: (ax0 + ax1) / 2,
      z: (az0 + az1) / 2,
      rows: 3,
      gable: null,
    },
    seed + 11,
  );
  // Açık alınlık makası (+x)
  stick(b, M.timber, 0.05, [ax1 - 0.04, postH - 0.02, az0], [ax1 - 0.04, postH - 0.02, az1]);
  stick(b, M.timber, 0.045, [ax1 - 0.04, postH, (az0 + az1) / 2], [ax1 - 0.04, postH + 0.4, (az0 + az1) / 2]);

  // Tuğla kaideli büyük bakır bira kazanı (sundurma altında)
  const kx = 0.56;
  const kz = -0.22;
  b.add(GEO.cyl, M.stoneDark, [0.56, 0.08, 0.56], [kx, 0, kz]);
  b.add(GEO.cyl, M.brick, [0.52, 0.28, 0.52], [kx, 0.07, kz]);
  b.add(GEO.box, M.charred, [0.16, 0.16, 0.06], [kx, 0.07, kz + 0.25]);
  b.add(GEO.box, M.glow, [0.1, 0.08, 0.04], [kx, 0.08, kz + 0.265]);
  // Bakır kazan gövdesi, kubbesi ve buhar borusu
  b.add(GEO.cyl, M.copper, [0.52, 0.12, 0.52], [kx, 0.34, kz]);
  b.add(GEO.dome, M.copper, [0.52, 0.42, 0.52], [kx, 0.45, kz]);
  b.add(GEO.cyl6, M.copper, [0.12, 0.36, 0.12], [kx, 0.62, kz]);
  stick(b, M.copper, 0.045, [kx + 0.05, 0.78, kz], [kx + 0.26, 0.78, kz - 0.06], GEO.cyl6);
  stick(b, M.copper, 0.045, [kx + 0.26, 0.78, kz - 0.06], [kx + 0.26, 0.42, kz - 0.06], GEO.cyl6);
  b.addSmoke(kx, 1.05, kz);
  // Karıştırma küreği
  stick(b, M.plank, 0.025, [kx - 0.24, 0, kz + 0.24], [kx - 0.22, 0.58, kz + 0.18]);
  // Asılı yeşil şerbetçiotu salkımları
  for (let i = 0; i < 3; i++) b.add(GEO.ico, M.vegGreen, [0.09, 0.14, 0.09], [sideX + 0.16 + i * 0.14, postH - 0.16, az1 - 0.04]);

  // ---------- Fıçı istifleri, arpa çuvalları ve basamak taşları (kapı önü açık) ----------
  // Sol-önde yatay bira fıçısı piramidi (pencerenin soluna çekili)
  const fx = -0.86;
  const fz = 0.62;
  b.add(GEO.box, M.woodDark, [0.42, 0.04, 0.28], [fx + 0.08, 0, fz]);
  for (const [bx, by, bz] of [[fx, 0.04, fz], [fx + 0.2, 0.04, fz], [fx + 0.1, 0.22, fz]] as const) {
    b.add(GEO.log, M.barrel, [0.26, 0.19, 0.19], [bx, by, bz], Math.PI / 2);
  }
  barrelProp(b, 0.84, 0.18, 0.22);
  barrelProp(b, 0.44, 0.58, 0.22);
  barrelProp(b, 0.68, 0.68, 0.22);
  // Açık arpa/malt çuvalları (pencere altında, kapının solunda)
  for (const [sx, sz] of [[-0.56, 0.52], [-0.42, 0.68]] as const) {
    b.add(GEO.cyl, M.burlap, [0.16, 0.17, 0.16], [sx, 0, sz]);
    b.add(GEO.dome, M.hay, [0.14, 0.065, 0.14], [sx, 0.16, sz]);
  }
  waterBucket(b, 0.82, 0.48, 0, 0.14);
  steppingStones(b, body.x + 0.18, frontZ + 0.28, 3, seed);
}

/**
 * İzabe ocağı (2×2): ortada yüksek taş-tuğla yüksek fırın (demir kuşaklı, parlayan ağız ve cüruf oluğu),
 * solda saz çatılı kömür ve cevher sundurması, sağda büyük körük düzeneği, önde demir külçe istifi.
 */
export function smelter(b: B, seed: number): void {
  b.add(GEO.box, M.gravel, [1.86, 0.025, 1.86]);

  // ---------- Ortada taş-tuğla yüksek fırın ----------
  const fx = -0.02;
  const fz = -0.14;
  // Geniş taş taban ve orta tuğla gövde
  b.add(GEO.cyl, M.stoneDark, [0.92, 0.26, 0.92], [fx, 0, fz]);
  b.add(GEO.cyl, M.stone, [0.84, 0.4, 0.84], [fx, 0.24, fz]);
  b.add(GEO.cyl, M.brick, [0.76, 0.44, 0.76], [fx, 0.62, fz]);
  // İki demir kuşak
  b.add(GEO.cyl, M.iron, [0.81, 0.04, 0.81], [fx, 0.62, fz]);
  b.add(GEO.cyl, M.iron, [0.75, 0.04, 0.75], [fx, 0.92, fz]);
  // Daralan baca konisi ve üst taş-tuğla baca
  b.add(GEO.cyl6, M.brickDark, [0.58, 0.36, 0.58], [fx, 1.04, fz]);
  b.add(GEO.cyl6, M.stone, [0.4, 0.56, 0.4], [fx, 1.38, fz]);
  b.add(GEO.box, M.stoneDark, [0.46, 0.08, 0.46], [fx, 1.92, fz]);
  b.add(GEO.box, M.glow, [0.24, 0.03, 0.24], [fx, 1.99, fz]);
  b.addSmoke(fx, 2.15, fz);

  // Fırın ağzı (+z): taş kemer, parlayan ateş ve eriyik oluğu
  b.add(GEO.box, M.stoneDark, [0.38, 0.34, 0.14], [fx, 0.22, fz + 0.38]);
  b.add(GEO.box, M.glow, [0.26, 0.24, 0.08], [fx, 0.24, fz + 0.42]);
  b.add(GEO.box, M.stone, [0.16, 0.14, 0.22], [fx, 0.04, fz + 0.48]);
  b.add(GEO.box, M.glow, [0.08, 0.05, 0.16], [fx, 0.16, fz + 0.5]);

  // ---------- Solda (-x) kiremit çatılı kömür ve cevher sundurması ----------
  const sx0 = -0.9;
  const sx1 = -0.44;
  const sz0 = -0.82;
  const sz1 = 0.26;
  const postH = 0.8;
  for (const px of [sx0, sx1]) {
    for (const pz of [sz0, sz1]) stick(b, M.timber, 0.065, [px, 0, pz], [px, postH, pz]);
  }
  stick(b, M.timber, 0.055, [sx0, postH - 0.03, sz0], [sx0, postH - 0.03, sz1]);
  tileRoof(
    b,
    {
      len: sz1 - sz0,
      half: (sx1 - sx0) / 2,
      top: postH,
      rise: 0.38,
      over: 0.14,
      endOver: 0.1,
      ridgeZ: true,
      x: (sx0 + sx1) / 2,
      z: (sz0 + sz1) / 2,
      rows: 3,
      gable: null,
    },
    seed,
  );
  // Kömür sepetleri, sandık ve demir cevheri yığını
  basketProp(b, -0.78, 0.42, 0.2, M.charred);
  basketProp(b, -0.62, 0.56, 0.18, M.charred);
  crateProp(b, -0.66, -0.1, 0.26, 0, 0.1);
  b.add(GEO.dodeca, M.brickDark, [0.24, 0.16, 0.2], [-0.74, 0, 0.08], 0.4);
  b.add(GEO.dodeca, M.iron, [0.18, 0.14, 0.16], [-0.62, 0, 0.16], 1.2);

  // ---------- Sağda (+x) büyük körük düzeneği ----------
  const bx = 0.66;
  const bz = 0.08;
  for (const dz of [-0.22, 0.22]) stick(b, M.woodDark, 0.05, [bx, 0, bz + dz], [bx, 0.72, bz + dz]);
  stick(b, M.wood, 0.045, [bx, 0.68, bz - 0.26], [bx, 0.68, bz + 0.26]);
  // Körük gövdesi ve fırına giden üfleme borusu
  b.add(GEO.cyl6, M.leather, [0.34, 0.24, 0.34], [bx, 0.16, bz]);
  b.add(GEO.cyl6, M.plank, [0.38, 0.04, 0.38], [bx, 0.39, bz]);
  b.add(GEO.cyl6, M.plank, [0.38, 0.04, 0.38], [bx, 0.14, bz]);
  stick(b, M.iron, 0.07, [bx - 0.14, 0.26, bz - 0.04], [fx + 0.34, 0.32, fz + 0.06], GEO.cyl6);
  // Körük kolu
  stick(b, M.wood, 0.035, [fx + 0.24, 0.88, fz + 0.04], [bx + 0.18, 0.64, bz + 0.1]);

  // ---------- Önde (+z) palet üstünde demir külçe istifi, el arabası ve kova ----------
  const ix = 0.04;
  const iz = 0.74;
  b.add(GEO.box, M.plank, [0.46, 0.05, 0.34], [ix, 0, iz], -0.2);
  for (let row = 0; row < 2; row++) {
    const n = 3 - row;
    for (let i = 0; i < n; i++) {
      const off = (i - (n - 1) / 2) * 0.12;
      b.add(GEO.box, M.iron, [0.1, 0.075, 0.24], [ix + off, 0.05 + row * 0.075, iz], -0.2);
    }
  }
  wheelbarrow(b, 0.62, 0.64, -0.6, M.brickDark);
  waterBucket(b, 0.36, 0.32, 0, 0.14);
  steppingStones(b, -0.34, 0.72, 3, seed);
}

/**
 * Kömür ocağı (2×2): arka-solda saz çatılı odunluk kulübesi; sağda çitle çevrili toprak örtülü
 * iki kömür yığını (biri tüten, biri açılmış ve kömür dökülen); önde kömür çuvalları, sepetler, su fıçısı ve kesme kütüğü.
 */
export function charcoalKiln(b: B, seed: number): void {
  b.add(GEO.box, M.foundation, [1.86, 0.02, 1.86]);
  // Ortada koyu kömür tozu lekesi
  b.add(GEO.cyl6, M.charred, [0.85, 0.015, 0.78], [0.1, 0.015, 0.06]);

  // ---------- Arka-solda saz çatılı küçük odunluk sundurması ----------
  const sx0 = -0.88;
  const sx1 = -0.2;
  const sz0 = -0.86;
  const sz1 = -0.24;
  const postH = 0.68;
  for (const px of [sx0, sx1]) {
    for (const pz of [sz0, sz1]) stick(b, M.timber, 0.06, [px, 0, pz], [px, postH, pz]);
  }
  for (const pz of [sz0, sz1]) stick(b, M.timber, 0.05, [sx0 - 0.04, postH - 0.03, pz], [sx1 + 0.04, postH - 0.03, pz]);
  thatchRoof(
    b,
    {
      len: sx1 - sx0,
      half: (sz1 - sz0) / 2,
      top: postH,
      rise: 0.38,
      over: 0.14,
      endOver: 0.1,
      x: (sx0 + sx1) / 2,
      z: (sz0 + sz1) / 2,
      rows: 2,
      gable: null,
    },
    seed,
  );
  woodStack(b, (sx0 + sx1) / 2, sz0 + 0.2, 3, 2, 0.44);

  // ---------- İki toprak örtülü kömür yığını (sağ-arka ve sağ-ön) ----------
  const mound = (mx: number, mz: number, s: number, open: boolean) => {
    b.add(GEO.dome, M.soil, [s, s * 0.82, s], [mx, 0, mz]);
    b.add(GEO.cyl6, M.charred, [s * 0.24, 0.05, s * 0.24], [mx, s * 0.4, mz]);
    // Çevresinde kısa kazıklı tahta çember
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      if (open && Math.cos(a - 2.3) > 0.55) continue;
      b.add(GEO.box, M.woodDark, [0.04, 0.22, 0.04], [mx + Math.cos(a) * s * 0.52, 0, mz + Math.sin(a) * s * 0.52]);
      b.add(GEO.box, M.wood, [0.22, 0.04, 0.03], [mx + Math.cos(a) * s * 0.51, 0.12, mz + Math.sin(a) * s * 0.51], -a + Math.PI / 2);
    }
    if (open) {
      // Açılmış ağız ve dökülen kömürler
      b.add(GEO.box, M.charred, [0.28, 0.28, 0.14], [mx - s * 0.34, 0, mz + s * 0.26], -0.7);
      for (let i = 0; i < 4; i++) {
        b.add(GEO.dodeca, M.charred, [0.1, 0.07, 0.1], [mx - s * 0.42 - i * 0.06, 0, mz + s * 0.24 + (i % 2) * 0.08], i);
      }
    } else {
      // Tüten baca deliği ve odun kapısı
      b.add(GEO.box, M.wood, [0.2, 0.24, 0.08], [mx - s * 0.34, 0, mz + s * 0.3], -0.7);
      b.add(GEO.box, M.glow, [0.13, 0.05, 0.04], [mx - s * 0.38, 0.025, mz + s * 0.34], -0.7);
      b.addSmoke(mx, s * 0.48, mz);
    }
  };
  mound(0.28, -0.34, 0.84, false);
  mound(0.56, 0.34, 0.72, true);

  // ---------- Çevre: kömür sepetleri, açık kömür çuvalları, odun istifi, su fıçısı, kesme kütüğü ----------
  woodStack(b, -0.72, 0.1, 3, 2, 0.38);
  basketProp(b, -0.58, 0.46, 0.18, M.charred);
  basketProp(b, -0.34, 0.42, 0.18, M.charred);
  // Palet üstünde kömür çuvalları
  b.add(GEO.box, M.plank, [0.42, 0.035, 0.32], [-0.14, 0, 0.74], 0.2);
  for (const [cx, cz] of [[-0.22, 0.72], [-0.04, 0.76]] as const) {
    b.add(GEO.cyl, M.burlap, [0.16, 0.18, 0.16], [cx, 0.035, cz]);
    b.add(GEO.dome, M.charred, [0.14, 0.07, 0.14], [cx, 0.205, cz]);
  }
  barrelProp(b, 0.22, 0.72, 0.22);
  b.add(GEO.cyl, M.water, [0.18, 0.01, 0.18], [0.22, 0.29, 0.72]);
  chopBlock(b, 0.56, 0.8, true, 0.24);
}

/**
 * Meyhane (3×2, uzun kenar x boyunca, giriş +z'de): taş alt kat, çıkmalı payandalı üst kat,
 * pedavra çatı ve çatı penceresi, taş baca; önde korkuluklu ahşap veranda, masalar, bira kupaları,
 * at bağlama direği ve yalak; sağ yanda sundurma altında istifli fıçılar ve asılı meyhane tabelası.
 */
export function tavern(b: B, seed: number): void {
  // Alt kat (taş duvarlı, insan boyunda kapı için yükseltildi) ve üst kat (çıkmalı Fachwerk)
  const lower: Body = { x: -0.22, z: -0.34, w: 1.82, d: 1.02, base: 0.16, wallH: 0.84 };
  const upper: Body = { x: -0.22, z: -0.34, w: 1.94, d: 1.12, base: 1.0, wallH: 0.66 };
  const top = upper.base + upper.wallH;
  const frontZ = lower.z + lower.d / 2; // 0.17
  const sideX = lower.x + lower.w / 2; // 0.69

  stoneBase(b, lower, seed);
  b.assembly?.section('wall');
  b.add(GEO.box, M.stone, [lower.w, lower.wallH, lower.d], [lower.x, lower.base, lower.z]);
  b.assembly?.section('frame');
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(GEO.box, M.timber, [0.08, lower.wallH, 0.08], [lower.x + sx * lower.w / 2, lower.base, lower.z + sz * lower.d / 2]);

  b.assembly?.section();
  // Çıkma üst kat
  timberWalls(b, upper, { bays: 4, sideBays: 2, wall: rnd(seed, 1) > 0.5 ? M.plaster : M.plasterWarm });
  shingleRoof(
    b,
    {
      len: upper.w,
      half: upper.d / 2,
      top,
      rise: 0.68,
      over: 0.18,
      endOver: 0.14,
      x: upper.x,
      z: upper.z,
      rows: 4,
    },
    seed,
  );
  stoneChimney(b, upper.x - 0.54, upper.z - 0.24, top + 0.1, top + 0.92, seed, 0.26);

  b.assembly?.section('dormer');
  // Çatı penceresi (dormer, +z eğiminde)
  const dx = upper.x + 0.36;
  const dy = top + 0.08;
  const dz = upper.z + 0.34;
  b.add(GEO.box, M.plaster, [0.34, 0.28, 0.32], [dx, dy, dz]);
  b.add(GEO.box, M.door, [0.22, 0.22, 0.04], [dx, dy + 0.03, dz + 0.16]);
  shingleRoof(b, { len: 0.36, half: 0.18, top: dy + 0.28, rise: 0.18, over: 0.06, endOver: 0.05, ridgeZ: true, x: dx, z: dz + 0.02, rows: 2, gable: M.plank }, seed + 4);

  // Alt ve üst kat pencereleri + kapı (kapı ortalı ve insan boyunda, giriş kat penceresi solda)
  doorUnit(b, lower.x, lower.base, frontZ, 0.72);
  windowUnit(b, lower.x - 0.56, lower.base + 0.3, frontZ, 'z', 1, 0.72);
  windowUnit(b, upper.x - 0.48, upper.base + 0.22, upper.z + upper.d / 2, 'z', 1, 0.76);
  windowUnit(b, upper.x + 0.02, upper.base + 0.22, upper.z + upper.d / 2, 'z', 1, 0.76);
  windowUnit(b, upper.x + upper.w / 2, upper.base + 0.22, upper.z + 0.12, 'x', 1, 0.76);

  // Asılı meyhane tabelası (ön-sağ köşede)
  const sgx = upper.x + upper.w / 2;
  const sgz = upper.z + upper.d / 2;
  stick(b, M.iron, 0.028, [sgx, upper.base + 0.08, sgz], [sgx + 0.28, upper.base + 0.08, sgz + 0.14]);
  b.add(GEO.box, M.plank, [0.2, 0.22, 0.03], [sgx + 0.22, upper.base - 0.16, sgz + 0.11], -0.45);
  b.add(GEO.box, M.cheese, [0.09, 0.11, 0.04], [sgx + 0.22, upper.base - 0.11, sgz + 0.11], -0.45);

  // ---------- Ön veranda (+z): ahşap güverte, korkuluk, kapıyla hizalı basamak, masalar ----------
  const vx0 = -1.24;
  const vx1 = 0.56;
  const vz0 = frontZ;
  const vz1 = 0.84;
  const deckY = 0.16;
  b.add(GEO.box, M.stoneDark, [vx1 - vx0, deckY, vz1 - vz0], [(vx0 + vx1) / 2, 0, (vz0 + vz1) / 2]);
  b.add(GEO.box, M.plank, [vx1 - vx0 + 0.04, 0.035, vz1 - vz0 + 0.04], [(vx0 + vx1) / 2, deckY, (vz0 + vz1) / 2]);
  // Taş basamaklar (ortalı kapıyla tam hizalı)
  b.add(GEO.box, M.stone, [0.46, deckY * 0.65, 0.14], [lower.x, 0, vz1 + 0.07]);
  b.add(GEO.box, M.stoneDark, [0.46, deckY * 0.32, 0.12], [lower.x, 0, vz1 + 0.19]);
  // Veranda korkulukları (kapı hizasında açık geçiş)
  const rail = (x0: number, z0: number, x1: number, z1: number) => {
    stick(b, M.woodDark, 0.045, [x0, deckY, z0], [x0, deckY + 0.3, z0]);
    stick(b, M.woodDark, 0.045, [x1, deckY, z1], [x1, deckY + 0.3, z1]);
    stick(b, M.wood, 0.038, [x0, deckY + 0.28, z0], [x1, deckY + 0.28, z1]);
    stick(b, M.wood, 0.03, [x0, deckY + 0.14, z0], [x1, deckY + 0.14, z1]);
  };
  rail(vx0 + 0.04, vz0 + 0.04, vx0 + 0.04, vz1 - 0.04);
  rail(vx0 + 0.04, vz1 - 0.04, lower.x - 0.26, vz1 - 0.04);
  rail(lower.x + 0.26, vz1 - 0.04, vx1 - 0.04, vz1 - 0.04);

  // Verandada iki masa, tabureler, ekmek ve bira kupaları (kapının iki yanında)
  const table = (tx: number, tz: number) => {
    b.add(GEO.box, M.plank, [0.42, 0.035, 0.24], [tx, deckY + 0.25, tz]);
    for (const ex of [-0.17, 0.17]) for (const ez of [-0.08, 0.08]) b.add(GEO.box, M.woodDark, [0.03, 0.25, 0.03], [tx + ex, deckY + 0.03, tz + ez]);
    b.add(GEO.dome, M.bread, [0.09, 0.05, 0.07], [tx - 0.06, deckY + 0.285, tz]);
    b.add(GEO.cyl6, M.cheese, [0.045, 0.07, 0.045], [tx + 0.08, deckY + 0.285, tz + 0.03]);
    b.add(GEO.cyl6, M.woodDark, [0.1, 0.14, 0.1], [tx - 0.1, deckY + 0.03, tz + 0.18]);
    b.add(GEO.cyl6, M.woodDark, [0.1, 0.14, 0.1], [tx + 0.12, deckY + 0.03, tz + 0.18]);
  };
  table(-0.9, 0.48);
  table(0.32, 0.5);

  // ---------- Sağda (+x) kapalı fıçı sundurması ----------
  const px0 = sideX;
  const px1 = 1.38;
  const pz0 = -0.8;
  const pz1 = 0.56;
  const pH = 0.86;
  b.add(GEO.box, M.stoneDark, [px1 - px0, deckY, pz1 - pz0], [(px0 + px1) / 2, 0, (pz0 + pz1) / 2]);
  b.add(GEO.box, M.plank, [px1 - px0 + 0.04, 0.035, pz1 - pz0 + 0.04], [(px0 + px1) / 2, deckY, (pz0 + pz1) / 2]);
  for (const pz of [pz0 + 0.06, pz1 - 0.06]) {
    stick(b, M.timber, 0.065, [px1 - 0.05, deckY, pz], [px1 - 0.05, deckY + pH, pz]);
  }
  stick(b, M.timber, 0.06, [px1 - 0.05, deckY + pH - 0.03, pz0], [px1 - 0.05, deckY + pH - 0.03, pz1]);
  // Tahta eğimli sundurma çatısı
  const tilt = Math.atan2(0.24, px1 - px0);
  const planks = 7;
  const pl = (pz1 - pz0 + 0.12) / planks;
  for (let i = 0; i < planks; i++) {
    b.add(GEO.box, i % 2 ? M.wood : M.plank, [px1 - px0 + 0.14, 0.035, pl - 0.012], [(px0 + px1) / 2 + 0.02, deckY + pH + 0.1, pz0 - 0.06 + (i + 0.5) * pl], 0, 0, -tilt);
  }
  // Sundurma altında istifli yatay bira fıçıları
  for (let i = 0; i < 3; i++) {
    b.add(GEO.log, M.barrel, [0.3, 0.22, 0.22], [px0 + 0.34, deckY + 0.04, pz0 + 0.24 + i * 0.28]);
  }
  barrelProp(b, px0 + 0.38, pz1 - 0.22, 0.24);
  barrelProp(b, -1.36, 0.56, 0.24);

  // At yalağı ve bağlama direği (ön-sağ, basamaktan uzakta)
  const trx = 0.92;
  const trz = 0.82;
  b.add(GEO.box, M.wood, [0.46, 0.15, 0.2], [trx, 0.05, trz]);
  b.add(GEO.box, M.water, [0.38, 0.015, 0.14], [trx, 0.19, trz]);
  for (const e of [-0.2, 0.2]) stick(b, M.woodDark, 0.04, [0.36 + e, 0, 0.94], [0.36 + e, 0.34, 0.94]);
  stick(b, M.wood, 0.035, [0.14, 0.3, 0.94], [0.58, 0.3, 0.94]);
}

/**
 * Yel değirmeni (3×3): sekizgen taş alt kule, ahşap kaplamalı üst gövde, konik pedavra başlık,
 * ön kapı sundurması ve dayalı değirmen taşı, sağda yükseltilmiş yükleme iskelesi, un çuvalları ve el arabası.
 * Dönen kanat grubu (`userData.anim = 'spin'`) buildings-view.ts tarafından ayrıca eklenir.
 */
export function mill(b: B, seed: number): void {
  b.assembly?.section('foundation');
  // Geniş taş alt kule (iki kademeli, daralan)
  b.add(GEO.cyl, M.stoneDark, [1.56, 0.18, 1.56]);
  b.add(GEO.cyl, M.stone, [1.46, 0.78, 1.46], [0, 0.16, 0]);
  // Taş dokusu çıkıntıları
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    b.add(GEO.box, i % 2 ? M.rock : M.stoneDark, [0.28, 0.16, 0.1], [Math.cos(a) * 0.7, 0.36 + (i % 2) * 0.22, Math.sin(a) * 0.7], -a + Math.PI / 2);
  }
  b.add(GEO.cyl, M.stoneDark, [1.42, 0.08, 1.42], [0, 0.92, 0]);

  b.assembly?.section('wall');
  // Ahşap kaplamalı sekizgen üst gövde (rüzgar mili çatı altında kalacak şekilde yükseltildi)
  b.add(GEO.cyl, M.plank, [1.26, 1.54, 1.26], [0, 0.98, 0]);
  b.assembly?.section('frame');
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    stick(b, M.timber, 0.065, [Math.cos(a) * 0.64, 0.96, Math.sin(a) * 0.64], [Math.cos(a) * 0.58, 2.52, Math.sin(a) * 0.58]);
  }
  b.add(GEO.cyl, M.timber, [1.3, 0.07, 1.3], [0, 2.48, 0]);
  b.assembly?.section();
  // Yan pencereler (milin olduğu +z yüzünde pencere yok; yanlarda +x ve -x)
  windowUnit(b, 0.62, 1.56, 0, 'x', 1, 0.66);
  windowUnit(b, -0.62, 1.56, 0, 'x', -1, 0.66);

  b.assembly?.section('roof');
  // Konik pedavra çatı başlığı (üst gövdenin tepesinde, y = 2.50'den başlar)
  b.add(GEO.cone, M.shingleDark, [1.56, 0.52, 1.56], [0, 2.5, 0]);
  b.add(GEO.cone, M.shingle, [1.32, 0.52, 1.32], [0, 2.8, 0]);
  b.add(GEO.cone, M.shingleDark, [0.96, 0.44, 0.96], [0, 3.1, 0]);
  b.add(GEO.cone, M.iron, [0.24, 0.22, 0.24], [0, 3.48, 0]);
  b.assembly?.section();
  // Kanat mili yatağı (+z üst gövde duvarında, çatı saçağının altında)
  b.add(GEO.box, M.timber, [0.34, 0.34, 0.38], [0, 2.12, 0.6]);
  // Arka yönlendirme direği (kuyruk kirişi)
  stick(b, M.timber, 0.06, [0, 2.68, -0.56], [0, 2.82, -1.24]);
  stick(b, M.rope, 0.015, [0, 2.8, -1.2], [0, 1.0, -1.0]);

  // ---------- Ön kapı sundurması (insan boyunda kapı, kanatlardan açıkta) ve değirmen taşı ----------
  doorUnit(b, -0.26, 0.14, 0.72, 0.68);
  b.add(GEO.box, M.stone, [0.46, 0.12, 0.24], [-0.26, 0, 0.84]);
  b.add(GEO.box, M.plank, [0.56, 0.04, 0.26], [-0.26, 0.88, 0.8], 0, 0.32);
  for (const e of [-0.24, 0.24]) stick(b, M.timber, 0.036, [-0.26 + e, 0.68, 0.72], [-0.26 + e, 0.87, 0.9]);
  b.assembly?.section('prop');
  // Duvara dayalı büyük yuvarlak değirmen taşı
  b.add(GEO.cyl, M.stone, [0.58, 0.13, 0.58], [0.34, 0.29, 0.84], 0.25, Math.PI / 2);
  b.add(GEO.cyl, M.charred, [0.16, 0.15, 0.16], [0.34, 0.29, 0.84], 0.25, Math.PI / 2);

  b.assembly?.section();
  // ---------- Sağda (+x) yükseltilmiş yükleme iskelesi (üst pencereyi engellemez) ----------
  const px0 = 0.64;
  const px1 = 1.36;
  const pz0 = -0.34;
  const pz1 = 0.58;
  const deckY = 0.32;
  const postH = 0.72;
  b.add(GEO.box, M.plank, [px1 - px0, 0.05, pz1 - pz0], [(px0 + px1) / 2, deckY, (pz0 + pz1) / 2]);
  for (const px of [px0 + 0.06, px1 - 0.06]) {
    for (const pz of [pz0 + 0.06, pz1 - 0.06]) {
      b.add(GEO.box, M.woodDark, [0.07, deckY, 0.07], [px, 0, pz]);
      stick(b, M.timber, 0.065, [px, deckY, pz], [px, deckY + postH, pz]);
    }
  }
  b.add(GEO.box, M.plank, [px1 - px0 + 0.18, 0.04, pz1 - pz0 + 0.16], [(px0 + px1) / 2 + 0.04, deckY + postH + 0.06, (pz0 + pz1) / 2], 0, 0, -0.25);
  // Merdiven (+z ucunda)
  for (let i = 0; i < 3; i++) b.add(GEO.box, M.plank, [0.38, 0.035, 0.1], [px0 + 0.32, deckY - 0.09 - i * 0.1, pz1 + 0.08 + i * 0.11]);
  // İskele üstünde un çuvalları, sepet ve fıçı
  sackProp(b, px0 + 0.38, pz0 + 0.34, 0.22, 0.3, deckY + 0.05);
  sackProp(b, px0 + 0.52, pz0 + 0.44, 0.2, 1.4, deckY + 0.05);
  sackProp(b, px0 + 0.44, pz0 + 0.38, 0.2, 0.8, deckY + 0.22);
  basketProp(b, px0 + 0.22, pz1 - 0.18, 0.18, M.whitewash, deckY + 0.05);
  barrelProp(b, px1 - 0.18, pz0 + 0.2, 0.22);

  // Çevre: sol fıçılar, el arabası, çuvallar ve basamak taşları
  barrelProp(b, -0.96, 0.56, 0.24);
  barrelProp(b, -1.04, 0.84, 0.24);
  crateProp(b, 1.24, -0.58, 0.3, 0, 0.2);
  wheelbarrow(b, 0.86, 1.12, -0.7, M.whitewash);
  sackProp(b, 1.18, 0.92, 0.22, 0.5);
  steppingStones(b, -0.34, 1.1, 3, seed);
}

/**
 * Demir madeni (3×3): arkada basamaklı kayalık yamaç, ortada kalas takviyeli karanlık maden galerisi,
 * üstte ahşap vinç ve makara, raylar üstünde cevher yüklü maden arabası, solda cevher sandığı, sağda saz çatılı alet sundurması.
 */
export function ironMine(b: B, seed: number): void {
  b.add(GEO.box, M.gravel, [2.76, 0.025, 2.76]);

  // ---------- Arkada yüksek kayalık yamaç ----------
  const rocks: [number, number, number, number, number, number][] = [
    [-0.1, -0.78, 2.2, 1.68, 1.15, 0.1],
    [-1.02, -0.42, 0.82, 1.12, 0.95, 0.5],
    [0.98, -0.52, 0.86, 1.18, 0.92, -0.4],
    [-1.12, 0.2, 0.58, 0.62, 0.64, 0.8],
    [1.14, 0.12, 0.56, 0.58, 0.6, -0.6],
    [-0.45, -1.05, 1.1, 1.92, 0.85, 0.3],
    [0.42, -1.0, 1.05, 1.84, 0.82, -0.2],
  ];
  for (let i = 0; i < rocks.length; i++) {
    const [rx, rz, rw, rh, rd, rot] = rocks[i]!;
    b.add(GEO.dodeca, i % 2 ? M.rock : M.rockDark, [rw, rh, rd], [rx, 0, rz], rot);
  }
  // Kayalık tepesinde yosun parçaları
  b.add(GEO.dodeca, M.moss, [0.55, 0.14, 0.45], [-0.55, 1.56, -0.95]);
  b.add(GEO.dodeca, M.moss, [0.48, 0.12, 0.4], [0.52, 1.48, -0.88]);

  // ---------- Maden galerisi girişi ve ahşap destek çerçevesi ----------
  const gx = -0.14;
  const gz = -0.12;
  b.add(GEO.box, M.charred, [0.84, 0.86, 0.55], [gx, 0, gz - 0.14]);
  for (const e of [-0.46, 0.46]) {
    stick(b, M.timber, 0.1, [gx + e, 0, gz + 0.12], [gx + e, 0.94, gz + 0.12]);
    stick(b, M.timber, 0.06, [gx + e, 0.62, gz + 0.12], [gx + e * 0.6, 0.92, gz + 0.12]);
  }
  b.add(GEO.box, M.timber, [1.14, 0.11, 0.14], [gx, 0.88, gz + 0.12]);
  // Giriş üstünde ahşap vinç platformu ve makara
  b.add(GEO.box, M.plank, [1.12, 0.06, 0.66], [gx, 0.99, gz - 0.1]);
  for (const e of [-0.34, 0.34]) {
    stick(b, M.timber, 0.065, [gx + e, 1.04, gz - 0.12], [gx + e, 1.72, gz - 0.12]);
    stick(b, M.woodDark, 0.04, [gx + e, 1.04, gz + 0.12], [gx + e, 1.56, gz - 0.12]);
  }
  stick(b, M.timber, 0.07, [gx - 0.42, 1.7, gz - 0.12], [gx + 0.42, 1.7, gz - 0.12]);
  stick(b, M.rope, 0.015, [gx + 0.06, 1.68, gz - 0.12], [gx + 0.06, 1.24, gz - 0.12]);
  b.add(GEO.box, M.iron, [0.06, 0.1, 0.04], [gx + 0.06, 1.15, gz - 0.12]);
  // Giriş direğinde asılı fener
  stick(b, M.iron, 0.02, [gx + 0.48, 0.78, gz + 0.14], [gx + 0.6, 0.78, gz + 0.14]);
  b.add(GEO.box, M.glow, [0.07, 0.1, 0.07], [gx + 0.6, 0.66, gz + 0.14]);

  // ---------- Raylar ve cevher yüklü maden arabası ----------
  const railLen = 1.62;
  const railZ = gz + 0.76;
  for (const rx of [gx - 0.18, gx + 0.18]) b.add(GEO.box, M.iron, [0.035, 0.03, railLen], [rx, 0.03, railZ]);
  for (let i = 0; i < 8; i++) b.add(GEO.box, M.woodDark, [0.54, 0.025, 0.06], [gx, 0.015, gz + 0.1 + i * 0.21]);
  // Maden arabası
  const cz = gz + 0.92;
  b.add(GEO.box, M.woodDark, [0.42, 0.24, 0.5], [gx, 0.14, cz]);
  b.add(GEO.box, M.iron, [0.44, 0.03, 0.52], [gx, 0.36, cz]);
  for (const ex of [-0.18, 0.18]) {
    for (const ez of [-0.15, 0.15]) b.add(GEO.cyl, M.iron, [0.14, 0.04, 0.14], [gx + ex, 0.07, cz + ez], 0, 0, Math.PI / 2);
  }
  for (let i = 0; i < 4; i++) {
    b.add(GEO.dodeca, i % 2 ? M.brickDark : M.iron, [0.16, 0.13, 0.16], [gx - 0.08 + (i % 2) * 0.16, 0.34, cz - 0.1 + Math.floor(i / 2) * 0.18], i);
  }

  // ---------- Solda cevher ambarı ve paletler, sağda saz çatılı alet sundurması ----------
  const bx = -0.92;
  const bz = 0.24;
  b.add(GEO.box, M.wood, [0.56, 0.52, 0.54], [bx, 0, bz]);
  b.add(GEO.dodeca, M.brickDark, [0.48, 0.28, 0.44], [bx, 0.44, bz], 0.4);
  b.add(GEO.dodeca, M.iron, [0.32, 0.2, 0.3], [bx + 0.06, 0.54, bz - 0.04], 1.1);
  // Palet üstünde cevher yığını
  b.add(GEO.box, M.plank, [0.44, 0.04, 0.38], [-0.76, 0, 0.98], 0.2);
  b.add(GEO.dodeca, M.brickDark, [0.34, 0.22, 0.3], [-0.76, 0.04, 0.98], 0.6);
  crateProp(b, -0.78, 0.6, 0.28, 0, 0.1);
  barrelProp(b, -0.52, 0.58, 0.24);

  // Sağda saz çatılı küçük alet sundurması
  const sx0 = 0.48;
  const sx1 = 1.24;
  const sz0 = -0.22;
  const sz1 = 0.48;
  const sH = 0.74;
  for (const px of [sx0, sx1]) for (const pz of [sz0, sz1]) stick(b, M.timber, 0.06, [px, 0, pz], [px, sH, pz]);
  thatchRoof(b, { len: sx1 - sx0, half: (sz1 - sz0) / 2, top: sH, rise: 0.38, over: 0.12, endOver: 0.1, x: (sx0 + sx1) / 2, z: (sz0 + sz1) / 2, rows: 2, gable: null }, seed);
  // Kazma ve kürek
  stick(b, M.woodDark, 0.03, [0.72, 0, 0.48], [0.66, 0.58, 0.38]);
  b.add(GEO.box, M.iron, [0.24, 0.04, 0.04], [0.66, 0.56, 0.38], 0.4);
  rubble(b, 0.96, 0.96, 6, 0.32, seed, 0.12);
}

/**
 * Şapel (3×3): taş duvarlı ve payandalı nef, kiremit çatı, ön alınlıkta taş kemerli çift kapı,
 * gül pencere ve taş fener direği; yanlarda vitray pencereler ve taş payandalar; çatıda altın çanlı ve haçlı çan kulesi.
 */
export function chapel(b: B, seed: number): void {
  const body: Body = { x: 0, z: -0.06, w: 1.46, d: 1.94, base: 0.2, wallH: 1.14 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.91

  stoneBase(b, body, seed);
  b.assembly?.section('wall');
  b.add(GEO.box, M.stone, [body.w, body.wallH, body.d], [body.x, body.base, body.z]);
  b.assembly?.section();
  // Köşe ve alınlık ahşap çerçeveleri
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.add(GEO.box, M.timber, [0.09, body.wallH, 0.09], [sx * (body.w / 2 + 0.01), body.base, body.z + sz * (body.d / 2 + 0.01)]);
    // Yan taş payandalar
    b.add(GEO.box, M.stoneDark, [0.16, body.wallH * 0.85, 0.22], [sx * (body.w / 2 + 0.08), body.base, body.z]);
    b.add(GEO.box, M.stone, [0.22, 0.28, 0.26], [sx * (body.w / 2 + 0.1), 0, body.z]);
  }
  b.add(GEO.box, M.timber, [body.w + 0.08, 0.08, 0.08], [0, top - 0.06, frontZ + 0.02]);

  // Kiremit çatı (sırtı z boyunca)
  shingleRoof(
    b,
    {
      len: body.d,
      half: body.w / 2,
      top,
      rise: 0.82,
      over: 0.18,
      endOver: 0.14,
      ridgeZ: true,
      x: body.x,
      z: body.z,
      rows: 5,
      mat: M.roofTile,
      dark: M.roofTileDark,
      gable: M.stone,
    },
    seed,
  );

  // ---------- Ön alınlık (+z): taş kemerli çift kapı, gül pencere ve basamaklar ----------
  b.add(GEO.box, M.stoneDark, [0.76, 0.82, 0.08], [0, body.base, frontZ + 0.02]);
  b.add(GEO.box, M.door, [0.58, 0.72, 0.09], [0, body.base, frontZ + 0.03]);
  b.add(GEO.box, M.woodDark, [0.02, 0.72, 0.1], [0, body.base, frontZ + 0.035]);
  for (const yy of [0.2, 0.52]) b.add(GEO.box, M.iron, [0.54, 0.03, 0.105], [0, body.base + yy, frontZ + 0.035]);
  // Taş basamaklar
  b.add(GEO.box, M.stone, [0.84, body.base * 0.72, 0.18], [0, 0, frontZ + 0.12]);
  b.add(GEO.box, M.stoneDark, [0.88, body.base * 0.36, 0.16], [0, 0, frontZ + 0.28]);
  // Gül pencere (alınlıkta)
  b.add(GEO.cyl, M.stoneDark, [0.36, 0.06, 0.36], [0, top + 0.3, frontZ + 0.03], 0, Math.PI / 2);
  b.add(GEO.cyl, M.window, [0.26, 0.075, 0.26], [0, top + 0.3, frontZ + 0.03], 0, Math.PI / 2);
  b.add(GEO.box, M.stone, [0.26, 0.03, 0.085], [0, top + 0.285, frontZ + 0.03]);
  b.add(GEO.box, M.stone, [0.03, 0.26, 0.085], [0, top + 0.17, frontZ + 0.03]);

  // Yan duvarlarda kemerli vitray pencereler (+x ve -x)
  for (const sx of [-1, 1]) {
    for (const wz of [-0.62, 0.44]) {
      const wx = sx * (body.w / 2 + 0.02);
      b.add(GEO.box, M.stoneDark, [0.06, 0.54, 0.32], [wx, body.base + 0.32, body.z + wz]);
      b.add(GEO.box, M.window, [0.075, 0.44, 0.22], [wx, body.base + 0.37, body.z + wz]);
      b.add(GEO.box, M.cheese, [0.08, 0.1, 0.1], [wx, body.base + 0.62, body.z + wz]);
      b.add(GEO.box, M.canvasBlue, [0.08, 0.12, 0.1], [wx, body.base + 0.46, body.z + wz]);
    }
  }

  // ---------- Çan kulesi (ön sırt üstünde) ----------
  const tz = body.z + 0.54;
  const tBase = top + 0.62;
  b.add(GEO.box, M.stone, [0.54, 0.34, 0.54], [0, tBase - 0.12, tz]);
  b.add(GEO.box, M.timber, [0.58, 0.06, 0.58], [0, tBase + 0.2, tz]);
  for (const sx of [-0.22, 0.22]) {
    for (const sz of [-0.22, 0.22]) b.add(GEO.box, M.timber, [0.07, 0.52, 0.07], [sx, tBase + 0.24, tz + sz]);
  }
  // Altın çan
  b.add(GEO.cone, M.gold, [0.22, 0.24, 0.22], [0, tBase + 0.42, tz]);
  // Kiremit kule çatısı ve altın haç
  b.add(GEO.pyramid, M.roofTile, [0.74, 0.56, 0.74], [0, tBase + 0.74, tz]);
  b.add(GEO.box, M.gold, [0.055, 0.44, 0.055], [0, tBase + 1.28, tz]);
  b.add(GEO.box, M.gold, [0.26, 0.055, 0.055], [0, tBase + 1.54, tz]);

  // Taş fener direği (kapı sağında), yan bank, fıçılar ve basamak taşları
  const lx = 0.68;
  const lz = frontZ + 0.24;
  b.add(GEO.box, M.stoneDark, [0.16, 0.14, 0.16], [lx, 0, lz]);
  b.add(GEO.cyl6, M.stone, [0.09, 0.68, 0.09], [lx, 0.12, lz]);
  b.add(GEO.box, M.glow, [0.11, 0.14, 0.11], [lx, 0.8, lz]);
  b.add(GEO.pyramid, M.iron, [0.18, 0.1, 0.18], [lx, 0.94, lz]);

  benchProp(b, 1.04, 0.12, true, false);
  barrelProp(b, -1.04, 0.62, 0.24);
  barrelProp(b, 1.04, -0.78, 0.24);
  steppingStones(b, 0, frontZ + 0.48, 2, seed);
}

/**
 * Ticaret noktası (3×3): taş alt katlı ve payandalı depo evi, pedavra çatı ve çatı üstü vinç,
 * ön (+z) yükleme iskelesinde sandıklar, çuvallar ve kumaş balyaları; sağ (+x) sundurma altında
 * terazi ve ticaret tezgâhı, ön-sağda tenteli tüccar arabası ve terazi tabelası.
 */
export function tradingPost(b: B, seed: number): void {
  const body: Body = { x: -0.42, z: -0.44, w: 1.38, d: 1.28, base: 0.2, wallH: 1.14 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.20
  const sideX = body.x + body.w / 2; // 0.27

  stoneBase(b, body, seed);
  // Alt kat taş (insan boyunda kapı için yükseltildi), üst kat payandalı sıva
  b.assembly?.section('wall');
  b.add(GEO.box, M.stone, [body.w, 0.74, body.d], [body.x, body.base, body.z]);
  b.assembly?.section();
  timberWalls(b, { x: body.x, z: body.z, w: body.w, d: body.d, base: body.base + 0.72, wallH: 0.42 }, { bays: 2, sideBays: 2, wall: M.plaster });
  shingleRoof(
    b,
    {
      len: body.d,
      half: body.w / 2,
      top,
      rise: 0.72,
      over: 0.18,
      endOver: 0.14,
      ridgeZ: true,
      x: body.x,
      z: body.z,
      rows: 4,
      gable: M.plasterWarm,
    },
    seed,
  );

  // Ön (+z) kapı (insan boyunda, üst kirişten açıkta), pencere ve çatı katı yük kapağı
  doorUnit(b, body.x, body.base + 0.02, frontZ, 0.68);
  windowUnit(b, body.x - 0.42, body.base + 0.3, frontZ, 'z', 1, 0.62);
  windowUnit(b, body.x + 0.42, body.base + 0.3, frontZ, 'z', 1, 0.62);
  // Çatı katı çift kapağı ve yük kirişi
  b.add(GEO.box, M.door, [0.36, 0.36, 0.05], [body.x, top + 0.06, frontZ + 0.02]);
  b.add(GEO.box, M.plank, [0.46, 0.04, 0.14], [body.x, top + 0.03, frontZ + 0.08]);
  stick(b, M.timber, 0.055, [body.x, top + 0.52, frontZ - 0.1], [body.x, top + 0.52, frontZ + 0.36]);
  stick(b, M.rope, 0.014, [body.x, top + 0.5, frontZ + 0.32], [body.x, top + 0.2, frontZ + 0.32]);

  // Çatı üstü vinç (+x eğiminde, sarkan yük sandığı)
  const cx = sideX + 0.08;
  const cz = body.z - 0.04;
  stick(b, M.timber, 0.08, [cx, top + 0.04, cz], [cx, top + 1.08, cz]);
  stick(b, M.timber, 0.055, [cx - 0.34, top + 0.34, cz], [cx, top + 0.88, cz]);
  stick(b, M.timber, 0.06, [cx, top + 0.44, cz], [cx + 0.58, top + 1.12, cz]);
  stick(b, M.rope, 0.015, [cx, top + 1.04, cz], [cx + 0.56, top + 1.1, cz]);
  stick(b, M.rope, 0.015, [cx + 0.56, top + 1.1, cz], [cx + 0.56, top + 0.44, cz]);
  crateProp(b, cx + 0.56, cz, 0.28, top + 0.16, 0.2);

  // ---------- Ön yükleme iskelesi (+z, kapı önü ve merdiven hizası tamamen açık) ----------
  const dx0 = -1.24;
  const dx1 = 0.26;
  const dz0 = frontZ;
  const dz1 = 0.88;
  const deckY = 0.22;
  b.add(GEO.box, M.plank, [dx1 - dx0, 0.05, dz1 - dz0], [(dx0 + dx1) / 2, deckY, (dz0 + dz1) / 2]);
  for (const px of [dx0 + 0.06, (dx0 + dx1) / 2, dx1 - 0.06]) b.add(GEO.box, M.woodDark, [0.07, deckY, 0.07], [px, 0, dz1 - 0.06]);
  // Merdiven (kapıyla tam hizalı)
  for (let i = 0; i < 3; i++) b.add(GEO.box, M.plank, [0.42, 0.035, 0.1], [body.x, deckY - 0.06 - i * 0.07, dz1 + 0.06 + i * 0.1]);
  // İskele üstünde ve önünde mallar: kapının sol ve sağ yanlarına toplanmış
  crateProp(b, -1.04, dz0 + 0.22, 0.26, deckY + 0.05, 0.1);
  crateProp(b, -1.02, dz1 - 0.2, 0.24, deckY + 0.05, -0.15);
  sackProp(b, -0.82, dz0 + 0.46, 0.18, 0.4, deckY + 0.05);
  barrelProp(b, 0.06, dz0 + 0.24, 0.2);
  barrelProp(b, 0.08, dz1 - 0.22, 0.2);
  // Renkli kumaş balyaları (ön-sol yerde)
  b.add(GEO.box, M.canvasRed, [0.32, 0.14, 0.24], [-1.02, 0, 1.04], 0.1);
  b.add(GEO.box, M.cheese, [0.28, 0.13, 0.22], [-1.02, 0.14, 1.04], -0.1);
  b.add(GEO.box, M.canvasBlue, [0.26, 0.14, 0.22], [-1.24, 0, 0.94], 0.3);
  wheelbarrow(b, -0.96, 1.24, 0.6);
  // Fener direği
  stick(b, M.woodDark, 0.04, [-1.24, 0, dz1 - 0.06], [-1.24, 0.88, dz1 - 0.06]);
  stick(b, M.woodDark, 0.03, [-1.24, 0.84, dz1 - 0.06], [-1.08, 0.84, dz1 - 0.06]);
  b.add(GEO.box, M.glow, [0.07, 0.1, 0.07], [-1.08, 0.72, dz1 - 0.06]);

  // ---------- Sağda (+x) kapalı ticaret tezgâhı sundurması ----------
  const sx0 = sideX;
  const sx1 = 1.22;
  const sz0 = -1.04;
  const sz1 = 0.26;
  const sH = 0.84;
  for (const pz of [sz0 + 0.06, (sz0 + sz1) / 2, sz1 - 0.06]) stick(b, M.timber, 0.065, [sx1 - 0.05, 0, pz], [sx1 - 0.05, sH, pz]);
  stick(b, M.timber, 0.06, [sx1 - 0.05, sH - 0.03, sz0], [sx1 - 0.05, sH - 0.03, sz1]);
  const tilt = Math.atan2(0.28, sx1 - sx0);
  const planks = 7;
  const pl = (sz1 - sz0 + 0.12) / planks;
  for (let i = 0; i < planks; i++) {
    b.add(GEO.box, i % 2 ? M.wood : M.plank, [sx1 - sx0 + 0.14, 0.038, pl - 0.012], [(sx0 + sx1) / 2 + 0.02, sH + 0.12, sz0 - 0.06 + (i + 0.5) * pl], 0, 0, -tilt);
  }
  // Tezgâh ve altın terazi
  b.add(GEO.box, M.wood, [0.34, 0.4, sz1 - sz0 - 0.14], [sx1 - 0.24, 0, (sz0 + sz1) / 2]);
  b.add(GEO.box, M.plank, [0.4, 0.04, sz1 - sz0 - 0.1], [sx1 - 0.24, 0.39, (sz0 + sz1) / 2]);
  // Altın terazi
  const scx = sx1 - 0.22;
  const scz = -0.34;
  stick(b, M.gold, 0.022, [scx, 0.43, scz], [scx, 0.68, scz]);
  stick(b, M.gold, 0.018, [scx, 0.65, scz - 0.14], [scx, 0.65, scz + 0.14]);
  for (const e of [-0.14, 0.14]) b.add(GEO.cyl6, M.gold, [0.09, 0.02, 0.09], [scx, 0.52, scz + e]);
  // Renkli lonca flamaları
  for (const [fz, fm] of [[-0.02, M.canvasRed], [0.1, M.cheese], [-0.14, M.canvasBlue]] as const) {
    b.add(GEO.box, fm, [0.02, 0.18, 0.09], [sx1 - 0.05, sH - 0.22, fz]);
  }
  // Ayaklı terazi tabelası (sağ köşede)
  stick(b, M.woodDark, 0.045, [1.34, 0, 0.12], [1.34, 0.96, 0.12]);
  stick(b, M.woodDark, 0.035, [1.34, 0.9, 0.12], [1.34, 0.9, 0.42]);
  b.add(GEO.box, M.plank, [0.03, 0.22, 0.22], [1.34, 0.64, 0.3]);

  // ---------- Ön-sağda tenteli tüccar arabası ----------
  const wx = 0.72;
  const wz = 0.88;
  const wRot = 0.35;
  const c = Math.cos(wRot);
  const s = Math.sin(wRot);
  const P = (lx: number, ly: number, lz: number): [number, number, number] => [wx + lx * c + lz * s, ly, wz - lx * s + lz * c];
  b.add(GEO.box, M.wood, [0.52, 0.18, 0.84], P(0, 0.22, 0), wRot);
  // Tenteli üst örtü (kemerli kanvas)
  b.add(GEO.log, M.canvas, [0.84, 0.54, 0.5], P(0, 0.36, 0), wRot + Math.PI / 2);
  // 4 tekerlek ve çekme kolları
  for (const ex of [-0.29, 0.29]) {
    for (const ez of [-0.26, 0.26]) b.add(GEO.cyl, M.woodDark, [0.3, 0.045, 0.3], P(ex, 0.15, ez), wRot, 0, Math.PI / 2);
    stick(b, M.woodDark, 0.03, P(ex * 0.6, 0.22, 0.4), P(ex * 0.6, 0.08, 0.86));
  }
  steppingStones(b, 0.22, 0.94, 3, seed);
}

/**
 * Okul (3×3): taş temelli ve payandalı okul binası, pedavra çatı ve sırt ortasında altın çanlı çan kulesi;
 * ön (+z) pedavra sundurma altında öğrenci sıraları, kitaplar ve öğretmen kürsüsü;
 * sağ (+x) yanda alfabe tahtası, kum yazı masası, bank ve yazı tahtası fıçısı.
 */
export function school(b: B, seed: number): void {
  const body: Body = { x: -0.1, z: -0.32, w: 1.96, d: 1.24, base: 0.2, wallH: 1.06 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.30
  const sideX = body.x + body.w / 2; // 0.88

  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 4, sideBays: 2, wall: M.whitewash });
  shingleRoof(
    b,
    {
      len: body.w,
      half: body.d / 2,
      top,
      rise: 0.78,
      over: 0.18,
      endOver: 0.14,
      x: body.x,
      z: body.z,
      rows: 4,
    },
    seed,
  );

  // Pencereler ve kapı (insan boyunda kapı, veranda merdiveniyle hizalı)
  const doorX = body.x + 0.12;
  doorUnit(b, doorX, body.base, frontZ, 0.72);
  windowUnit(b, body.x - 0.48, body.base + 0.36, frontZ, 'z', 1, 0.78);
  windowUnit(b, sideX, body.base + 0.36, body.z - 0.28, 'x', 1, 0.78);
  windowUnit(b, sideX, body.base + 0.36, body.z + 0.28, 'x', 1, 0.78);

  // ---------- Sırt ortasında çan kulesi ----------
  const bx = body.x;
  const bz = body.z;
  const bBase = top + 0.64;
  b.add(GEO.box, M.plank, [0.46, 0.34, 0.46], [bx, bBase - 0.08, bz]);
  for (const sx of [-0.18, 0.18]) {
    for (const sz of [-0.18, 0.18]) b.add(GEO.box, M.timber, [0.06, 0.46, 0.06], [bx + sx, bBase + 0.24, bz + sz]);
  }
  b.add(GEO.cone, M.gold, [0.2, 0.22, 0.2], [bx, bBase + 0.38, bz]);
  stick(b, M.rope, 0.015, [bx, bBase + 0.38, bz + 0.1], [bx, bBase - 0.06, bz + 0.24]);
  b.add(GEO.pyramid, M.shingleDark, [0.64, 0.48, 0.64], [bx, bBase + 0.68, bz]);

  // ---------- Ön (+z) boydan boya pedavra veranda ----------
  const vx0 = body.x - body.w / 2 - 0.04;
  const vx1 = body.x + body.w / 2 + 0.04;
  const vz0 = frontZ;
  const vz1 = 0.98;
  const deckY = 0.18;
  const postH = 0.88;
  b.add(GEO.box, M.stoneDark, [vx1 - vx0, deckY, vz1 - vz0], [(vx0 + vx1) / 2, 0, (vz0 + vz1) / 2]);
  b.add(GEO.box, M.plank, [vx1 - vx0 + 0.04, 0.035, vz1 - vz0 + 0.04], [(vx0 + vx1) / 2, deckY, (vz0 + vz1) / 2]);
  // Taş basamaklar (kapıyla tam hizalı)
  b.add(GEO.box, M.stone, [0.52, deckY * 0.68, 0.15], [doorX, 0, vz1 + 0.075]);
  b.add(GEO.box, M.stoneDark, [0.52, deckY * 0.34, 0.14], [doorX, 0, vz1 + 0.21]);
  // Veranda direkleri (kapının iki yanında) ve kiriş
  for (const px of [vx0 + 0.06, doorX - 0.32, doorX + 0.32, vx1 - 0.06]) {
    stick(b, M.timber, 0.065, [px, deckY, vz1 - 0.05], [px, deckY + postH, vz1 - 0.05]);
  }
  stick(b, M.timber, 0.06, [vx0, deckY + postH - 0.03, vz1 - 0.05], [vx1, deckY + postH - 0.03, vz1 - 0.05]);
  shingleRoof(
    b,
    {
      len: vx1 - vx0,
      half: vz1 - vz0,
      top: deckY + postH,
      rise: 0.26,
      over: 0.12,
      endOver: 0.08,
      x: (vx0 + vx1) / 2,
      z: vz0 - 0.02,
      oneSide: 1,
      rows: 3,
      gable: null,
    },
    seed + 6,
  );

  // Verandada iki öğrenci sırası (solda) ve öğretmen kürsüsü (sağda — kapı önü tamamen açık)
  for (const dx of [-0.84, -0.44]) {
    b.add(GEO.box, M.plank, [0.34, 0.035, 0.22], [dx, deckY + 0.26, vz0 + 0.34]);
    for (const e of [-0.13, 0.13]) b.add(GEO.box, M.woodDark, [0.035, 0.26, 0.18], [dx + e, deckY + 0.03, vz0 + 0.34]);
    b.add(GEO.box, M.wood, [0.32, 0.14, 0.12], [dx, deckY + 0.03, vz0 + 0.52]);
    // Kitaplar ve parşömen
    b.add(GEO.box, M.canvasRed, [0.11, 0.035, 0.09], [dx + 0.07, deckY + 0.295, vz0 + 0.34]);
    b.add(GEO.box, M.whitewash, [0.13, 0.02, 0.1], [dx - 0.07, deckY + 0.295, vz0 + 0.34]);
  }
  // Öğretmen kürsüsü (sağda, kapıdan açıkta)
  b.add(GEO.box, M.wood, [0.22, 0.36, 0.2], [0.66, deckY + 0.03, vz0 + 0.44]);
  b.add(GEO.box, M.plank, [0.28, 0.035, 0.24], [0.66, deckY + 0.39, vz0 + 0.44], 0, 0.2);
  b.add(GEO.box, M.whitewash, [0.16, 0.02, 0.12], [0.66, deckY + 0.43, vz0 + 0.44], 0, 0.2);

  // ---------- Sağ bahçe (+x): alfabe tahtası, kum masası, bank ve fıçı ----------
  const ex = 1.14;
  const ez = 0.56;
  stick(b, M.woodDark, 0.03, [ex - 0.12, 0, ez + 0.08], [ex - 0.06, 0.62, ez - 0.06]);
  stick(b, M.woodDark, 0.03, [ex + 0.12, 0, ez + 0.08], [ex + 0.06, 0.62, ez - 0.06]);
  stick(b, M.woodDark, 0.03, [ex, 0, ez - 0.18], [ex, 0.58, ez - 0.06]);
  b.add(GEO.box, M.woodDark, [0.34, 0.38, 0.035], [ex, 0.2, ez + 0.02], 0.3, -0.2);
  b.add(GEO.box, M.plasterWarm, [0.28, 0.32, 0.042], [ex, 0.23, ez + 0.025], 0.3, -0.2);
  // Kum yazı masası
  b.add(GEO.box, M.wood, [0.38, 0.08, 0.32], [1.18, 0.22, -0.26]);
  b.add(GEO.box, M.plaster, [0.3, 0.03, 0.24], [1.18, 0.28, -0.26]);
  for (const sx of [-0.15, 0.15]) for (const sz of [-0.12, 0.12]) b.add(GEO.box, M.woodDark, [0.035, 0.22, 0.035], [1.18 + sx, 0, -0.26 + sz]);
  benchProp(b, 1.16, 0.16, true, false);
  barrelProp(b, 1.14, -0.78, 0.24);
  waterBucket(b, 0.88, 1.14, 0, 0.13);
  steppingStones(b, body.x + 0.04, vz1 + 0.4, 2, seed);
}

/**
 * Kil ocağı (3×3): basamaklı kil kazı çukuru ve su birikintisi, arka-solda saz çatılı kurutma sundurması ve
 * kil tuğla rafları, ahşap kalas rampa, kil yüklü el arabası, kalıplanmış kil blokları, kürek ve su fıçısı.
 */
export function clayPit(b: B, seed: number): void {
  // Taban kil zemini ve ortada çamurlu su birikintisi
  b.add(GEO.box, M.clay, [2.74, 0.03, 2.74]);
  b.add(GEO.cyl, M.water, [1.05, 0.02, 0.88], [0.24, 0.025, 0.04]);
  b.add(GEO.cyl6, M.soil, [1.22, 0.015, 1.02], [0.24, 0.018, 0.04]);

  // Basamaklı kazı setleri (arka -z ve sağ-arka kenar)
  const banks: [number, number, number, number, number][] = [
    [-0.2, -1.16, 2.35, 0.56, 0.42],
    [1.14, -0.28, 0.44, 0.5, 1.85],
    [0.54, -0.82, 1.0, 0.28, 0.36],
  ];
  for (let i = 0; i < banks.length; i++) {
    const [bx, bz, bw, bh, bd] = banks[i]!;
    b.add(GEO.box, i % 2 ? M.soil : M.clay, [bw, bh, bd], [bx, 0, bz]);
    b.add(GEO.box, M.moss, [bw - 0.06, 0.04, bd - 0.06], [bx, bh, bz]);
  }
  // Kenarlarda kil öbekleri
  b.add(GEO.dodeca, M.clay, [0.56, 0.42, 0.52], [-1.04, 0, -0.96], 0.4);
  b.add(GEO.dodeca, M.soil, [0.46, 0.34, 0.44], [0.98, 0, -1.04], 1.1);
  b.add(GEO.dodeca, M.clay, [0.44, 0.3, 0.4], [1.02, 0, 0.62], 2.0);

  // ---------- Sol-arkada saz çatılı kil kurutma sundurması ----------
  const sx0 = -1.24;
  const sx1 = -0.34;
  const sz0 = -0.92;
  const sz1 = 0.08;
  const postH = 0.82;
  for (const px of [sx0, sx1]) for (const pz of [sz0, sz1]) stick(b, M.timber, 0.065, [px, 0, pz], [px, postH, pz]);
  for (const pz of [sz0, sz1]) stick(b, M.timber, 0.055, [sx0 - 0.04, postH - 0.03, pz], [sx1 + 0.04, postH - 0.03, pz]);
  thatchRoof(
    b,
    {
      len: sx1 - sx0,
      half: (sz1 - sz0) / 2,
      top: postH,
      rise: 0.44,
      over: 0.16,
      endOver: 0.12,
      x: (sx0 + sx1) / 2,
      z: (sz0 + sz1) / 2,
      rows: 3,
      gable: null,
    },
    seed,
  );
  // Sundurma altında iki katlı kil kurutma rafı
  const rx = (sx0 + sx1) / 2;
  const rz = (sz0 + sz1) / 2;
  for (const ex of [-0.3, 0.3]) for (const ez of [-0.14, 0.14]) b.add(GEO.box, M.woodDark, [0.035, 0.52, 0.035], [rx + ex, 0, rz + ez]);
  for (const ry of [0.22, 0.44]) {
    b.add(GEO.box, M.plank, [0.66, 0.03, 0.32], [rx, ry, rz]);
    for (let i = 0; i < 4; i++) b.add(GEO.box, M.clay, [0.12, 0.075, 0.2], [rx - 0.22 + i * 0.145, ry + 0.03, rz]);
  }

  // ---------- Ahşap kalas rampa, el arabası, kil blokları, kürek ve fıçı ----------
  b.add(GEO.box, M.plank, [0.42, 0.04, 1.15], [-0.42, 0.04, 0.72], 0.35);
  wheelbarrow(b, -0.58, 0.92, -0.5, M.clay);
  // Kalıplanmış yaş kil blok istifi (ön-sağ)
  b.add(GEO.box, M.plank, [0.66, 0.04, 0.52], [0.46, 0, 0.94]);
  for (let l = 0; l < 2; l++) {
    for (let i = 0; i < 3; i++) {
      b.add(GEO.box, l % 2 ? M.brickDark : M.clay, [0.16, 0.11, 0.34], [0.26 + i * 0.2, 0.04 + l * 0.11, 0.94]);
    }
  }
  // Kürek (kile saplı), su fıçısı, sepetler ve çakıllar
  stick(b, M.woodDark, 0.03, [-0.08, 0.04, 0.88], [-0.14, 0.62, 0.82]);
  b.add(GEO.box, M.iron, [0.12, 0.15, 0.02], [-0.08, 0, 0.88], 0.2);
  barrelProp(b, -1.06, 0.68, 0.26);
  b.add(GEO.cyl, M.water, [0.21, 0.012, 0.21], [-1.06, 0.34, 0.68]);
  basketProp(b, 0.98, 0.98, 0.22, M.clay);
  rubble(b, 0.04, 0.62, 6, 0.4, seed, 0.1);
}

/**
 * Pazar (4×3, uzun kenar x boyunca): taş döşeli meydan, ortada yön tabelası,
 * dört köşede çizgili tenteli pazar tezgâhları (meyve-sebze, kumaş, ekmek, peynir),
 * sandıklar, fıçılar, çuvallar, bank ve el arabası.
 */
export function market(b: B, seed: number): void {
  // Meydan tabanı ve taş döşeme izleri
  b.add(GEO.box, M.foundation, [3.84, 0.025, 2.84]);
  b.add(GEO.box, M.cobble, [3.48, 0.03, 0.86], [0, 0.005, 0]);
  b.add(GEO.box, M.cobble, [1.04, 0.03, 2.52], [0, 0.005, 0]);
  for (let i = 0; i < 14; i++) {
    const px = (rnd(seed, 10 + i) - 0.5) * 3.1;
    const pz = (rnd(seed, 30 + i) - 0.5) * 2.2;
    if (Math.abs(px) > 0.6 && Math.abs(pz) > 0.45) continue;
    const s = 0.16 + rnd(seed, 50 + i) * 0.08;
    b.add(GEO.cyl6, i % 2 ? M.stone : M.stoneDark, [s, 0.032, s * 0.85], [px, 0.01, pz], rnd(seed, 70 + i) * 3);
  }

  // Ortada yön tabelası
  stick(b, M.woodDark, 0.065, [0, 0, 0], [0, 0.84, 0]);
  b.add(GEO.box, M.plank, [0.34, 0.075, 0.03], [0.1, 0.68, 0], 0.25);
  b.add(GEO.box, M.plank, [0.32, 0.075, 0.03], [-0.08, 0.56, 0], -0.4);
  b.add(GEO.box, M.plank, [0.3, 0.07, 0.03], [0.06, 0.44, 0], 1.2);

  // Çizgili tenteli tezgâh yardımcısı
  const stall = (sx: number, sz: number, stripe: THREE.Material, goods: 'produce' | 'cloth' | 'bread' | 'cheese') => {
    const sw = 1.18;
    const sd = 0.66;
    const ph = 0.9;
    // 4 köşe direği ve arka tahta perde
    for (const ex of [-sw / 2 + 0.05, sw / 2 - 0.05]) {
      for (const ez of [-sd / 2 + 0.05, sd / 2 - 0.05]) stick(b, M.timber, 0.055, [sx + ex, 0, sz + ez], [sx + ex, ph, sz + ez]);
    }
    b.add(GEO.box, M.plank, [sw - 0.1, 0.42, 0.03], [sx, 0, sz - sd / 2 + 0.04]);
    // Ön satış tezgâhı
    b.add(GEO.box, M.wood, [sw - 0.14, 0.36, 0.34], [sx, 0, sz + 0.08]);
    b.add(GEO.box, M.plank, [sw - 0.08, 0.04, 0.4], [sx, 0.35, sz + 0.08]);
    b.assembly?.section('roof');
    // Çizgili bez tente (7 şerit, eğimli)
    const stripes = 7;
    const stW = (sw + 0.12) / stripes;
    for (let i = 0; i < stripes; i++) {
      const m = i % 2 === 0 ? stripe : M.canvas;
      b.add(GEO.box, m, [stW - 0.006, 0.03, sd + 0.2], [sx - (sw + 0.12) / 2 + (i + 0.5) * stW, ph + 0.08, sz], 0, 0.24);
    }
    b.assembly?.section();
    // Tezgâha özgü ürünler
    if (goods === 'produce') {
      basketProp(b, sx - 0.34, sz + 0.1, 0.17, M.apple, 0.39);
      basketProp(b, sx, sz + 0.1, 0.17, M.vegGreen, 0.39);
      basketProp(b, sx + 0.34, sz + 0.1, 0.17, M.bread, 0.39);
    } else if (goods === 'cloth') {
      b.add(GEO.box, M.canvasRed, [0.24, 0.09, 0.22], [sx - 0.3, 0.39, sz + 0.08]);
      b.add(GEO.box, M.canvasBlue, [0.22, 0.08, 0.2], [sx - 0.3, 0.48, sz + 0.08]);
      b.add(GEO.box, M.cheese, [0.24, 0.09, 0.22], [sx + 0.04, 0.39, sz + 0.08]);
      b.add(GEO.box, M.wool, [0.22, 0.08, 0.2], [sx + 0.34, 0.39, sz + 0.08]);
    } else if (goods === 'bread') {
      b.add(GEO.dome, M.bread, [0.16, 0.09, 0.2], [sx - 0.3, 0.39, sz + 0.08]);
      b.add(GEO.dome, M.breadDark, [0.15, 0.085, 0.16], [sx - 0.04, 0.39, sz + 0.1]);
      basketProp(b, sx + 0.28, sz + 0.08, 0.18, M.bread, 0.39);
    } else {
      b.add(GEO.cyl, M.cheese, [0.22, 0.1, 0.22], [sx - 0.28, 0.39, sz + 0.08]);
      b.add(GEO.cyl, M.cheese, [0.18, 0.09, 0.18], [sx - 0.28, 0.49, sz + 0.08]);
      b.add(GEO.cyl, M.cheese, [0.22, 0.1, 0.22], [sx + 0.04, 0.39, sz + 0.08]);
      b.add(GEO.log, M.barrel, [0.26, 0.18, 0.18], [sx + 0.34, 0.39, sz + 0.08]);
    }
  };

  stall(-1.08, -0.78, M.canvasRed, 'produce');
  stall(1.08, -0.78, M.vegGreen, 'cloth');
  stall(-1.08, 0.78, M.cheese, 'bread');
  stall(1.08, 0.78, M.canvasBlue, 'cheese');

  // Çevre eşyaları: sandıklar, fıçılar, çuvallar, bank ve el arabası
  crateProp(b, -1.78, -0.42, 0.3, 0, 0.15);
  barrelProp(b, -1.78, -0.84, 0.24);
  sackProp(b, -1.72, 0.94, 0.22, 0.4);
  crateProp(b, 1.78, -0.44, 0.3, 0, -0.2);
  barrelProp(b, 1.76, 0.44, 0.24);
  barrelProp(b, 0.42, 1.18, 0.24);
  benchProp(b, -0.18, 1.18, false, false);
  wheelbarrow(b, -0.32, -0.26, 0.55, M.apple);
}

/**
 * Meyve bahçesi (5×5): çitle ve kapılı girişle çevrili çimen bahçe, ortada toprak patika,
 * 3×3 meyve ağaçları (`stock` ile büyür ve olgunlaşınca kırmızı elma verir),
 * önde hasat merdiveni, elma sepetleri, sandıklar ve el arabası.
 */
export function orchard(b: B, w: number, d: number, complete: boolean, stock: number, seed: number, live=false): void {
  const hw = w / 2 - 0.14;
  const hd = d / 2 - 0.14;
  if(!live)b.add(GEO.box, SEASONAL.grass, [w - 0.16, 0.03, d - 0.16]);

  // Çevre çiti ve ön kapı (+z)
  railFence(
    b,
    [
      [-0.58, hd],
      [-hw, hd],
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [0.24, hd],
    ],
    seed,
    0.44,
    0.76,
  );
  // Kapı kemeri direkleri ve üst kiriş
  for (const gx of [-0.58, 0.24]) stick(b, M.timber, 0.09, [gx, 0, hd], [gx, 0.92, hd]);
  stick(b, M.timber, 0.08, [-0.66, 0.88, hd], [0.32, 0.88, hd]);
  // Yarı açık bahçe kapısı kanadı
  b.add(GEO.box, M.wood, [0.36, 0.4, 0.04], [-0.42, 0.04, hd - 0.14], 0.9);

  // 3×3 meyve ağaçları (`stock` ile boy atar ve meyve verir)
  if(!live){
  const grow = complete ? 0.45 + 0.55 * stock : 0.3;
  const fruit = stock > 0.6 ? M.apple : null;
  let k = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const tx = (i - 1) * (w / 3.35) + (rnd(seed, 100 + k++) - 0.5) * 0.14;
      const tz = (j - 1) * (d / 3.35) - 0.12 + (rnd(seed, 100 + k++) - 0.5) * 0.14;
      const s = (0.95 + rnd(seed, 100 + k++) * 0.16) * grow;
      // Gövde ve dal
      stick(b, M.woodDark, 0.14 * s, [tx, 0, tz], [tx + 0.03 * s, 0.72 * s, tz - 0.02 * s], GEO.cyl6);
      stick(b, M.woodDark, 0.065 * s, [tx, 0.48 * s, tz], [tx + 0.22 * s, 0.72 * s, tz + 0.12 * s], GEO.cyl6);
      // İki yaprak kümesi (mevsimlik)
      b.add(GEO.ico, SEASONAL.leaves, [0.84 * s, 0.72 * s, 0.84 * s], [tx, 0.52 * s, tz], i + j);
      b.add(GEO.ico, SEASONAL.leaves, [0.58 * s, 0.5 * s, 0.58 * s], [tx + 0.18 * s, 0.68 * s, tz + 0.12 * s], i * 2 + j);
      if (fruit) {
        for (let f = 0; f < 5; f++) {
          const a = f * 1.26 + i + j;
          b.add(GEO.box, fruit, [0.09, 0.09, 0.09], [tx + Math.cos(a) * 0.36 * s, (0.68 + (f % 2) * 0.18) * s, tz + Math.sin(a) * 0.36 * s]);
        }
      }
    }
  }

  }
  // Hasat eşyaları: merdiven, elma sepetleri, sandıklar ve el arabası
  const lx = 0.65;
  const lz = 0.28;
  for (const e of [-0.1, 0.1]) stick(b, M.woodDark, 0.03, [lx + e, 0, lz + 0.55], [lx + e, 1.05, lz]);
  for (let r = 0; r < 5; r++) stick(b, M.wood, 0.022, [lx - 0.1, 0.16 + r * 0.2, lz + 0.46 - r * 0.1], [lx + 0.1, 0.16 + r * 0.2, lz + 0.46 - r * 0.1]);

  benchProp(b, -1.05, 1.48, false, false);
  basketProp(b, -1.16, 1.48, 0.18, M.apple, 0.24);
  basketProp(b, -0.9, 1.48, 0.18, M.apple, 0.24);
  basketProp(b, -0.18, 1.72, 0.2, M.apple);
  crateProp(b, -0.98, 1.98, 0.32, 0, 0.2);
  wheelbarrow(b, 0.86, 1.74, -0.5, M.apple);
  waterBucket(b, 0.42, 1.94, 0, 0.14);
}

/**
 * Mera (6×6): geniş çitle çevrili çimen otlak (hayvanları animals-view.ts çizer),
 * arka-solda açık saz çatılı hayvan barınağı ve saman tabanı, sağ-arkada yemlik, su yalağı ve saman balyaları,
 * önde yarı açık ahşap kapı.
 */
export function pasture(b: B, w: number, d: number, seed: number): void {
  const hw = w / 2 - 0.16;
  const hd = d / 2 - 0.16;
  // Kapı ve barınak önünde çiğnenmiş toprak
  b.add(GEO.cyl6, M.foundation, [1.5, 0.032, 1.2], [-0.4, 0, hd - 0.55]);
  b.add(GEO.cyl6, M.foundation, [1.8, 0.032, 1.4], [-hw + 1.1, 0, -hd + 1.2]);

  // Çevre çiti ve ön kapı (+z)
  railFence(
    b,
    [
      [-0.7, hd],
      [-hw, hd],
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [0.2, hd],
    ],
    seed,
    0.48,
    0.85,
  );
  // Yarı açık mera kapısı
  for (const gx of [-0.7, 0.2]) stick(b, M.timber, 0.09, [gx, 0, hd], [gx, 0.62, hd]);
  b.add(GEO.box, M.wood, [0.46, 0.42, 0.045], [-0.52, 0.04, hd - 0.18], 0.85);
  steppingStones(b, -0.25, hd + 0.1, 2, seed);

  // ---------- Arka-solda açık saz çatılı hayvan barınağı ----------
  const sx0 = -hw + 0.34;
  const sx1 = -hw + 2.1;
  const sz0 = -hd + 0.3;
  const sz1 = -hd + 1.5;
  const postH = 1.02;
  for (const px of [sx0, (sx0 + sx1) / 2, sx1]) {
    for (const pz of [sz0, sz1]) stick(b, M.timber, 0.085, [px, 0, pz], [px, postH, pz]);
  }
  for (const pz of [sz0, sz1]) stick(b, M.timber, 0.07, [sx0 - 0.06, postH - 0.04, pz], [sx1 + 0.06, postH - 0.04, pz]);
  // Arka ve yan tahta rüzgâr duvarları
  b.add(GEO.box, M.plank, [sx1 - sx0, 0.72, 0.05], [(sx0 + sx1) / 2, 0, sz0 - 0.02]);
  b.add(GEO.box, M.plank, [0.05, 0.72, sz1 - sz0], [sx0 - 0.02, 0, (sz0 + sz1) / 2]);
  b.add(GEO.box, M.plank, [0.05, 0.56, sz1 - sz0], [sx1 + 0.02, 0, (sz0 + sz1) / 2]);
  // Saman döşeme
  b.add(GEO.box, M.hay, [sx1 - sx0 - 0.16, 0.06, sz1 - sz0 - 0.16], [(sx0 + sx1) / 2, 0.02, (sz0 + sz1) / 2]);
  thatchRoof(
    b,
    {
      len: sx1 - sx0,
      half: (sz1 - sz0) / 2,
      top: postH,
      rise: 0.58,
      over: 0.2,
      endOver: 0.14,
      x: (sx0 + sx1) / 2,
      z: (sz0 + sz1) / 2,
      rows: 3,
      gable: null,
    },
    seed,
  );

  // ---------- Sağ-arkada yemlik, su yalağı ve saman balyaları ----------
  // Ahşap saman yemliği
  const mx = 0.65;
  const mz = -hd + 0.56;
  b.add(GEO.box, M.wood, [0.96, 0.22, 0.36], [mx, 0.14, mz]);
  b.add(GEO.box, M.hay, [0.84, 0.12, 0.26], [mx, 0.3, mz]);
  for (const ex of [-0.4, 0.4]) for (const ez of [-0.14, 0.14]) b.add(GEO.box, M.woodDark, [0.045, 0.2, 0.045], [mx + ex, 0, mz + ez]);

  // Su yalağı
  const tx = 1.85;
  const tz = -hd + 0.62;
  b.add(GEO.box, M.wood, [0.88, 0.22, 0.34], [tx, 0.08, tz]);
  b.add(GEO.box, M.water, [0.76, 0.02, 0.24], [tx, 0.285, tz]);
  for (const ex of [-0.34, 0.34]) b.add(GEO.box, M.woodDark, [0.06, 0.1, 0.38], [tx + ex, 0, tz]);

  // Saman balyaları (+x kenarı yakınında)
  const hx = hw - 0.56;
  const hz = -0.78;
  for (const [bx, by, bz] of [[hx, 0, hz], [hx, 0, hz + 0.44], [hx, 0.28, hz + 0.22]] as const) {
    b.add(GEO.box, M.hay, [0.48, 0.28, 0.38], [bx, by, bz]);
    b.add(GEO.box, M.rope, [0.5, 0.03, 0.03], [bx, by + 0.14, bz - 0.1]);
    b.add(GEO.box, M.rope, [0.5, 0.03, 0.03], [bx, by + 0.14, bz + 0.1]);
  }
}
