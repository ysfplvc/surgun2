import type * as THREE from 'three';
import {
  archWindow,
  ashlarWalls,
  barrelProp,
  basketProp,
  benchProp,
  chopBlock,
  crateProp,
  doorUnit,
  rnd,
  sawhorse,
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
import { brickChimney, doorUnitX, waterBucket } from './village-models';

/**
 * Kasaba kademesi (2. kademe) binalarının ayrıntılı modelleri (görsel geliştirme, 2026-12).
 * Görsel paketindeki çizimler referans alındı; ortak parçalar architecture.ts'ten gelir.
 * Yerel koordinat: x sağ, z ön (kameraya bakan yüzler +x ve +z), 1 birim = 1 karo, merkez (0, 0).
 */

type B = ModelBuilder;

/**
 * Kereste atölyesi (3×2, uzun kenar x boyunca): pedavra çatılı açık bıçkı sundurması,
 * içinde kütük kızağı ve dikey çerçeve testeresi; sağ yanda taş kanallı büyük ahşap çark,
 * dişli ve su oluğu; solda düzgün kereste istifleri, sağ-önde tomruk yığını, önde testere tezgâhı,
 * talaş yüklü el arabası ve kereste arabası.
 */
export function sawmill(b: B, seed: number): void {
  // Toprak/talaş atölye zemini
  b.add(GEO.box, M.foundation, [2.82, 0.02, 1.84]);
  // Talaş lekeleri (testere altında)
  b.add(GEO.cyl6, M.lumber, [0.82, 0.012, 0.56], [-0.26, 0.018, 0.08]);

  // ---------- Açık pedavra çatılı bıçkı sundurması (orta-arka) ----------
  const x0 = -0.74;
  const x1 = 0.54;
  const z0 = -0.86;
  const z1 = 0.16;
  const postH = 0.96;

  for (const px of [x0, x1]) {
    for (const pz of [z0, z1]) {
      b.add(GEO.box, M.stoneDark, [0.12, 0.08, 0.12], [px, 0, pz]);
      stick(b, M.timber, 0.08, [px, 0.06, pz], [px, postH, pz]);
    }
    // Alınlık makası
    const zm = (z0 + z1) / 2;
    stick(b, M.timber, 0.065, [px, postH - 0.03, z0], [px, postH - 0.03, z1]);
    stick(b, M.timber, 0.055, [px, postH, zm], [px, postH + 0.54, zm]);
    stick(b, M.timber, 0.045, [px, postH, zm - 0.24], [px, postH + 0.3, zm]);
    stick(b, M.timber, 0.045, [px, postH, zm + 0.24], [px, postH + 0.3, zm]);
  }
  for (const pz of [z0, z1]) {
    stick(b, M.timber, 0.07, [x0 - 0.06, postH - 0.04, pz], [x1 + 0.06, postH - 0.04, pz]);
    stick(b, M.timber, 0.045, [x0, postH - 0.24, pz], [x0 + 0.22, postH - 0.03, pz]);
    stick(b, M.timber, 0.045, [x1, postH - 0.24, pz], [x1 - 0.22, postH - 0.03, pz]);
  }
  // Alçak yan korkuluk
  stick(b, M.wood, 0.04, [x0, 0.36, z0], [x1, 0.36, z0]);

  shingleRoof(
    b,
    {
      len: x1 - x0,
      half: (z1 - z0) / 2,
      top: postH,
      rise: 0.58,
      over: 0.16,
      endOver: 0.12,
      x: (x0 + x1) / 2,
      z: (z0 + z1) / 2,
      rows: 4,
      gable: null,
    },
    seed,
  );

  // ---------- Kütük kızağı ve dikey çerçeve testeresi (sundurma altında) ----------
  const cx = -0.14;
  const cz = -0.34;
  // Kızak rayları ve ayaklar (x boyunca)
  for (const ez of [-0.14, 0.14]) {
    b.add(GEO.box, M.woodDark, [1.26, 0.06, 0.06], [cx, 0.26, cz + ez]);
    for (const ex of [-0.52, 0, 0.52]) b.add(GEO.box, M.woodDark, [0.06, 0.26, 0.06], [cx + ex, 0, cz + ez]);
  }
  // Kızak üstünde biçilen kalın tomruk ve parlak kesik ucu
  b.add(GEO.log, M.wood, [1.14, 0.26, 0.26], [cx + 0.04, 0.32, cz]);
  b.add(GEO.cyl6, M.lumber, [0.22, 0.015, 0.22], [cx - 0.53, 0.45, cz], 0, 0, Math.PI / 2);
  // Dikey testere çerçevesi ve çelik testere bıçağı
  const sx = cx - 0.22;
  for (const ez of [-0.22, 0.22]) stick(b, M.timber, 0.055, [sx, 0.18, cz + ez], [sx, 0.86, cz + ez]);
  b.add(GEO.box, M.timber, [0.06, 0.06, 0.52], [sx, 0.82, cz]);
  b.add(GEO.box, M.iron, [0.02, 0.1, 0.42], [sx, 0.54, cz]);

  // ---------- Sağ yanda (+x) taş kanallı büyük ahşap çark ve su oluğu ----------
  const wx = 0.72;
  const wz = -0.36;
  // Taş su kanalı kenarı
  b.add(GEO.box, M.stoneDark, [0.36, 0.14, 0.86], [wx, 0, wz]);
  b.add(GEO.box, M.water, [0.22, 0.02, 0.78], [wx, 0.13, wz]);
  // Büyük ahşap çark (x eksenine paralel dingil, yan yüzü +x'e bakar)
  const wy = 0.46;
  b.add(GEO.cyl, M.woodDark, [0.76, 0.14, 0.76], [wx, wy, wz], 0, 0, Math.PI / 2);
  b.add(GEO.cyl, M.wood, [0.64, 0.15, 0.64], [wx, wy, wz], 0, 0, Math.PI / 2);
  // Çark kanatçıkları (8 adet)
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    b.add(GEO.box, M.plank, [0.16, 0.04, 0.12], [wx, wy + Math.sin(a) * 0.37, wz + Math.cos(a) * 0.37], 0, -a);
  }
  // Çark A-sehpası ve dingil
  stick(b, M.timber, 0.055, [wx + 0.14, 0, wz - 0.18], [wx + 0.14, wy + 0.04, wz]);
  stick(b, M.timber, 0.055, [wx + 0.14, 0, wz + 0.18], [wx + 0.14, wy + 0.04, wz]);
  b.add(GEO.log, M.woodDark, [0.46, 0.09, 0.09], [wx - 0.04, wy - 0.045, wz]);
  // Üst ahşap su oluğu (arkadan çarka uzanan)
  const fx = 1.06;
  const fz = -0.68;
  for (const ez of [-0.14, 0.24]) stick(b, M.woodDark, 0.05, [fx, 0, fz + ez], [fx, 0.78, fz + ez]);
  b.add(GEO.box, M.plank, [0.62, 0.08, 0.22], [fx - 0.14, 0.78, fz + 0.06], 0, 0, 0.08);
  b.add(GEO.box, M.water, [0.56, 0.02, 0.14], [fx - 0.14, 0.85, fz + 0.06], 0, 0, 0.08);

  // ---------- Solda (-x) düzgün kereste istifleri (direklerden açıkta) ----------
  const lumberStack = (lx: number, lz: number, layers: number, rot = 0) => {
    for (const e of [-0.2, 0.2]) b.add(GEO.box, M.woodDark, [0.055, 0.05, 0.32], [lx + e * Math.cos(rot), 0, lz - e * Math.sin(rot)], rot);
    for (let l = 0; l < layers; l++) {
      b.add(GEO.box, l % 2 ? M.lumber : M.plank, [0.56, 0.045, 0.28], [lx, 0.05 + l * 0.052, lz], rot);
    }
  };
  lumberStack(-1.14, -0.36, 5, 0.04);
  lumberStack(-1.12, 0.46, 4, -0.04);

  // ---------- Sağ-önde tomruk istifi ve ön bahçe eşyaları (birbirinden tamamen ayrı) ----------
  woodStack(b, 1.04, 0.32, 3, 2, 0.64);
  // Tomruk istifi yan kazıkları
  for (const ex of [-0.2, 0.2]) {
    stick(b, M.woodDark, 0.045, [1.04 + ex, 0, 0.02], [1.04 + ex, 0.36, 0.02]);
    stick(b, M.woodDark, 0.045, [1.04 + ex, 0, 0.62], [1.04 + ex, 0.36, 0.62]);
  }

  sawhorse(b, 0.02, 0.62, 0.04, true);
  wheelbarrow(b, -0.62, 0.68, 0.9, M.lumber);
  basketProp(b, 0.14, 0.22, 0.17, M.lumber);
  barrelProp(b, -1.04, -0.74, 0.21);
  // Küçük kereste el arabası (sağ-önde, testere tezgâhından ve tomruklardan açıkta)
  const hcx = 0.78;
  const hcz = 0.78;
  b.add(GEO.box, M.wood, [0.32, 0.12, 0.42], [hcx, 0.14, hcz], -0.4);
  b.add(GEO.box, M.lumber, [0.26, 0.08, 0.48], [hcx, 0.24, hcz], -0.4);
  for (const e of [-0.19, 0.19]) b.add(GEO.cyl, M.woodDark, [0.2, 0.035, 0.2], [hcx + e * Math.cos(-0.4), 0.1, hcz - e * Math.sin(-0.4)], -0.4, 0, Math.PI / 2);

  steppingStones(b, -0.34, 0.86, 3, seed + Math.round(rnd(seed, 1) * 5));
}

/**
 * Tuğla ocağı (3×2, uzun kenar x boyunca): solda taş temelli ve demir kuşaklı kubbe tuğla fırını,
 * parlayan ateş ağzı ve yüksek tuğla baca; sağda saz çatılı kurutma sundurması altında yaş tuğla rafları;
 * önde kalıplama masası, pişmiş tuğla istifleri, kil/kum yığınları, odun ve el arabaları.
 */
export function brickKiln(b: B, seed: number): void {
  b.add(GEO.box, M.foundation, [2.82, 0.02, 1.84]);

  // ---------- Solda kubbeli tuğla ocağı ve yüksek baca ----------
  const kx = -0.68;
  const kz = -0.14;
  // Taş temel halkası ve tuğla silindir + kubbe
  b.add(GEO.cyl, M.stoneDark, [1.14, 0.24, 1.14], [kx, 0, kz]);
  b.add(GEO.cyl, M.brick, [1.06, 0.44, 1.06], [kx, 0.22, kz]);
  b.add(GEO.cyl, M.iron, [1.1, 0.045, 1.1], [kx, 0.44, kz]);
  b.add(GEO.dome, M.brick, [1.06, 0.88, 1.06], [kx, 0.64, kz]);
  // Yüksek tuğla baca (kubbenin tepesinden)
  b.add(GEO.cyl6, M.brickDark, [0.46, 0.52, 0.46], [kx, 1.04, kz]);
  b.add(GEO.cyl6, M.brick, [0.36, 0.56, 0.36], [kx, 1.52, kz]);
  b.add(GEO.cyl6, M.stoneDark, [0.42, 0.09, 0.42], [kx, 2.06, kz]);
  b.add(GEO.cyl6, M.charred, [0.24, 0.02, 0.24], [kx, 2.14, kz]);
  b.addSmoke(kx, 2.25, kz);

  // Ocak ağzı (+z): tuğla kemer ve parlayan ateş
  b.add(GEO.box, M.brickDark, [0.42, 0.42, 0.16], [kx + 0.14, 0.02, kz + 0.48], 0.3);
  b.add(GEO.box, M.glow, [0.28, 0.3, 0.08], [kx + 0.16, 0.04, kz + 0.54], 0.3);
  // Ocak yanında odun, kil ve kum öbekleri (ocak ağzının önü tamamen açık)
  woodStack(b, -1.28, 0.08, 3, 2, 0.34);
  b.add(GEO.dodeca, M.clay, [0.42, 0.24, 0.38], [-1.24, 0, 0.68], 0.4);
  b.add(GEO.dodeca, M.plasterWarm, [0.34, 0.18, 0.32], [-0.94, 0, 0.82], 1.2);
  waterBucket(b, -1.16, 0.4, 0, 0.13);

  // ---------- Sağ-arkada saz çatılı tuğla kurutma sundurması ----------
  const sx0 = 0.06;
  const sx1 = 1.28;
  const sz0 = -0.84;
  const sz1 = 0.08;
  const postH = 0.88;
  for (const px of [sx0, sx1]) {
    for (const pz of [sz0, sz1]) stick(b, M.timber, 0.075, [px, 0, pz], [px, postH, pz]);
  }
  for (const pz of [sz0, sz1]) stick(b, M.timber, 0.06, [sx0 - 0.06, postH - 0.04, pz], [sx1 + 0.06, postH - 0.04, pz]);
  thatchRoof(
    b,
    {
      len: sx1 - sx0,
      half: (sz1 - sz0) / 2,
      top: postH,
      rise: 0.48,
      over: 0.16,
      endOver: 0.12,
      x: (sx0 + sx1) / 2,
      z: (sz0 + sz1) / 2,
      rows: 3,
      gable: null,
    },
    seed,
  );
  // Sundurma altında kuruyan tuğla rafları (iki sıra)
  for (const rz of [-0.62, -0.2]) {
    for (const ex of [0.22, 0.66, 1.1]) b.add(GEO.box, M.woodDark, [0.035, 0.62, 0.035], [ex, 0, rz]);
    for (const ry of [0.2, 0.4, 0.58]) {
      b.add(GEO.box, M.plank, [0.96, 0.025, 0.18], [0.66, ry, rz]);
      for (let i = 0; i < 6; i++) b.add(GEO.box, M.brick, [0.12, 0.055, 0.1], [0.28 + i * 0.15, ry + 0.025, rz]);
    }
  }

  // ---------- Ön bahçe: kalıplama masası, pişmiş tuğla istifleri ve el arabaları ----------
  // Kalıplama masası
  const tx = 0.46;
  const tz = 0.34;
  b.add(GEO.box, M.plank, [0.54, 0.04, 0.26], [tx, 0.28, tz]);
  for (const ex of [-0.22, 0.22]) for (const ez of [-0.09, 0.09]) b.add(GEO.box, M.woodDark, [0.035, 0.28, 0.035], [tx + ex, 0, tz + ez]);
  b.add(GEO.box, M.wood, [0.16, 0.06, 0.12], [tx - 0.12, 0.32, tz]);
  waterBucket(b, tx + 0.16, tz, 0.32, 0.1);

  // Palet üstünde pişmiş tuğla yığınları (ön-sağ)
  const brickPallet = (px: number, pz: number, layers: number) => {
    b.add(GEO.box, M.plank, [0.42, 0.04, 0.38], [px, 0, pz]);
    for (let l = 0; l < layers; l++) {
      b.add(GEO.box, l % 2 ? M.brick : M.brickDark, [0.34, 0.065, 0.3], [px, 0.04 + l * 0.068, pz], (l % 2) * 0.03);
    }
  };
  brickPallet(0.5, 0.74, 4);
  brickPallet(0.92, 0.74, 3);
  // El arabası ocak ağzından çekildi ve yönü 180° çevrildi
  wheelbarrow(b, 0.06, 0.78, 0.45 + Math.PI, M.brick);
  wheelbarrow(b, 1.26, 0.48, -0.65, M.clay);
  barrelProp(b, -0.08, -0.64, 0.22);
  steppingStones(b, -0.5, 0.66, 2, seed);
}

/**
 * Tütsühane (2×2): taş temelli ve payandalı kapalı tütsü evi, pedavra çatı ve yüksek koyu taş baca (`addSmoke`);
 * ön (+z) açık çift kapı (içinde asılı tütsülenmiş balıklar), sağ (+x) tahta sundurma altında balık kurutma askısı,
 * kesim masası, tuz fıçıları, odun yığını, kesme kütüğü ve el arabası.
 */
export function smokehouse(b: B, seed: number): void {
  const body: Body = { x: -0.26, z: -0.24, w: 1.04, d: 1.18, base: 0.18, wallH: 0.78 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.35
  const sideX = body.x + body.w / 2; // 0.26

  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 2, sideBays: 3, wall: M.plasterWarm });
  shingleRoof(
    b,
    {
      len: body.d,
      half: body.w / 2,
      top,
      rise: 0.66,
      over: 0.18,
      endOver: 0.14,
      ridgeZ: true,
      x: body.x,
      z: body.z,
      rows: 4,
    },
    seed,
  );
  // Yüksek isli taş baca
  stoneChimney(b, body.x + 0.1, body.z - 0.18, top + 0.2, top + 1.02, seed, 0.3);

  // Ön (+z) açık çift kapı ve karanlık tütsü odası
  const dw = 0.54;
  const dh = 0.62;
  b.add(GEO.box, M.timber, [dw + 0.08, dh + 0.05, 0.05], [body.x, body.base, frontZ + 0.01]);
  b.add(GEO.box, M.charred, [dw, dh, 0.06], [body.x, body.base, frontZ + 0.02]);
  // Dışa açılmış iki kapı kanadı
  const a = 1.15;
  for (const e of [-1, 1]) {
    const cx = body.x + e * (dw / 2 + Math.cos(a) * (dw / 4));
    const cz = frontZ + 0.03 + Math.sin(a) * (dw / 4);
    b.add(GEO.box, M.door, [dw / 2, dh, 0.045], [cx, body.base, cz], -e * a);
  }
  // İçeride asılı tütsülenmiş et/balık
  for (const dx of [-0.12, 0, 0.12]) b.add(GEO.box, M.leather, [0.055, 0.22, 0.04], [body.x + dx, body.base + 0.34, frontZ + 0.04]);

  // ---------- Sağ (+x) tahta sundurma altında asılı balık/et askısı ve odunluk ----------
  const ax0 = sideX;
  const ax1 = 0.88;
  const az0 = -0.8;
  const az1 = 0.36;
  const postH = 0.74;
  for (const pz of [az0 + 0.05, -0.22, az1 - 0.05]) stick(b, M.timber, 0.06, [ax1 - 0.04, 0, pz], [ax1 - 0.04, postH, pz]);
  stick(b, M.timber, 0.05, [ax1 - 0.04, postH - 0.03, az0], [ax1 - 0.04, postH - 0.03, az1]);
  const tilt = Math.atan2(0.22, ax1 - ax0);
  const planks = 7;
  const pl = (az1 - az0 + 0.1) / planks;
  for (let i = 0; i < planks; i++) {
    b.add(GEO.box, i % 2 ? M.wood : M.plank, [ax1 - ax0 + 0.12, 0.032, pl - 0.01], [(ax0 + ax1) / 2 + 0.02, postH + 0.09, az0 - 0.05 + (i + 0.5) * pl], 0, 0, -tilt);
  }
  // Askıda sıra sıra balık ve tütsülenmiş et
  stick(b, M.wood, 0.03, [ax1 - 0.12, postH - 0.16, -0.2], [ax1 - 0.12, postH - 0.16, az1 - 0.06]);
  for (let i = 0; i < 6; i++) {
    const fz = -0.14 + i * 0.09;
    b.add(GEO.box, i % 2 ? M.fish : M.leather, [0.04, 0.22, 0.055], [ax1 - 0.12, postH - 0.4, fz]);
  }
  // Arka kısımda tütsü odunu istifi
  woodStack(b, ax0 + 0.26, -0.56, 3, 2, 0.34);

  // ---------- Ön ve yan çevre: kesim masası, balık sepetleri, tuz fıçıları, kütük, el arabası ----------
  // Kesim masası (sağ-ön)
  const mx = 0.56;
  const mz = 0.64;
  b.add(GEO.box, M.plank, [0.46, 0.04, 0.24], [mx, 0.28, mz], -0.2);
  for (const ex of [-0.18, 0.18]) for (const ez of [-0.08, 0.08]) b.add(GEO.box, M.woodDark, [0.035, 0.28, 0.035], [mx + ex, 0, mz + ez]);
  b.add(GEO.box, M.lumber, [0.18, 0.02, 0.14], [mx, 0.32, mz], -0.2);

  // Tuz fıçıları (sol-ön)
  barrelProp(b, -0.86, 0.34, 0.24);
  barrelProp(b, -0.82, 0.62, 0.22);
  b.add(GEO.cyl, M.whitewash, [0.18, 0.015, 0.18], [-0.82, 0.29, 0.62]);
  // Balık sepetleri ve sandık
  basketProp(b, -0.02, 0.78, 0.19, M.fish);
  basketProp(b, 0.22, 0.86, 0.18, M.fish);
  crateProp(b, 0.22, 0.52, 0.22, 0, 0.15);
  chopBlock(b, 0.84, -0.24, true, 0.24);
  wheelbarrow(b, 0.82, 0.22, -0.5);
  steppingStones(b, body.x, frontZ + 0.26, 3, seed);
}

/**
 * Peynirhane (2×2): beyaz badanalı ve payandalı ev, pedavra çatı, tuğla baca ve çatıda peynir tabelası;
 * ön (+z) pedavra sundurma altında bakır süt kazanı, peynir presi ve tezgâh;
 * önde çok katlı peynir olgunlaştırma rafları (sarı peynir tekerlekleri), sağda yayık ve süt güğümleri.
 */
export function cheesery(b: B, seed: number): void {
  const body: Body = { x: -0.08, z: -0.32, w: 1.24, d: 0.92, base: 0.18, wallH: 0.76 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.14
  const sideX = body.x + body.w / 2; // 0.54

  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 3, sideBays: 2, wall: M.whitewash });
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
  brickChimney(b, body.x - 0.14, body.z - 0.26, top + 0.1, top + 0.88, seed, 0.22);

  // Çatı üstünde asılı peynir tekerleği tabelası
  const sgx = body.x - 0.18;
  const sgz = body.z + 0.26;
  stick(b, M.timber, 0.05, [sgx, top + 0.22, sgz], [sgx, top + 0.56, sgz]);
  stick(b, M.timber, 0.04, [sgx, top + 0.5, sgz - 0.06], [sgx, top + 0.5, sgz + 0.34]);
  b.add(GEO.box, M.plank, [0.24, 0.2, 0.03], [sgx, top + 0.26, sgz + 0.28]);
  b.add(GEO.cyl, M.cheese, [0.13, 0.04, 0.13], [sgx, top + 0.36, sgz + 0.28], 0, Math.PI / 2);

  // Sağ (+x) pencereli yüz, süt bankı, yayık ve fıçı
  windowUnit(b, sideX, body.base + 0.26, body.z, 'x', 1, 0.72);
  benchProp(b, sideX + 0.22, body.z - 0.16, true, false);
  // Süt kovaları (bank üstünde)
  for (const kz of [body.z - 0.28, body.z - 0.06]) {
    b.add(GEO.cyl, M.copper, [0.12, 0.14, 0.12], [sideX + 0.22, 0.245, kz]);
    b.add(GEO.cyl, M.whitewash, [0.1, 0.01, 0.1], [sideX + 0.22, 0.38, kz]);
  }
  // Tereyağı yayığı (ön-sağ)
  b.add(GEO.cyl, M.wood, [0.15, 0.28, 0.15], [sideX + 0.22, 0, body.z + 0.32]);
  stick(b, M.plank, 0.025, [sideX + 0.22, 0.26, body.z + 0.32], [sideX + 0.22, 0.54, body.z + 0.32]);
  barrelProp(b, sideX + 0.24, body.z - 0.5, 0.22);

  // ---------- Ön (+z) pedavra sundurma altında bakır kazan ve peynir presi ----------
  const sx0 = body.x - body.w / 2 - 0.06;
  const sx1 = body.x + 0.38;
  const sz0 = frontZ;
  const sz1 = 0.78;
  const postH = 0.74;
  for (const px of [sx0 + 0.05, sx1 - 0.05]) stick(b, M.timber, 0.065, [px, 0, sz1 - 0.05], [px, postH, sz1 - 0.05]);
  stick(b, M.timber, 0.06, [sx0, postH - 0.03, sz1 - 0.05], [sx1, postH - 0.03, sz1 - 0.05]);
  shingleRoof(
    b,
    {
      len: sx1 - sx0,
      half: sz1 - sz0,
      top: postH,
      rise: 0.24,
      over: 0.12,
      endOver: 0.08,
      x: (sx0 + sx1) / 2,
      z: sz0 - 0.02,
      oneSide: 1,
      rows: 3,
      gable: null,
    },
    seed + 3,
  );
  // Ön (+z) duvarda belirgin ve önü açık giriş kapısı + taş eşik
  const doorX = body.x + 0.24;
  doorUnit(b, doorX, body.base, frontZ, 0.54);
  b.add(GEO.box, M.stone, [0.42, body.base * 0.7, 0.16], [doorX, 0, frontZ + 0.09]);

  // Peynir yapım masası, bakır kazan ve ahşap pres (solda, kapıdan açıkta)
  const tx = -0.46;
  const tz = sz0 + 0.34;
  b.add(GEO.box, M.plank, [0.48, 0.04, 0.24], [tx, 0.28, tz]);
  for (const ex of [-0.19, 0.19]) for (const ez of [-0.08, 0.08]) b.add(GEO.box, M.woodDark, [0.035, 0.28, 0.035], [tx + ex, 0, tz + ez]);
  // Bakır süt kazanı
  b.add(GEO.cyl, M.copper, [0.2, 0.17, 0.2], [tx - 0.08, 0.32, tz]);
  b.add(GEO.cyl, M.whitewash, [0.16, 0.015, 0.16], [tx - 0.08, 0.485, tz]);
  // Ahşap pres çerçevesi
  for (const e of [-0.13, 0.13]) stick(b, M.woodDark, 0.03, [tx - 0.08 + e, 0.32, tz], [tx - 0.08 + e, 0.6, tz]);
  stick(b, M.woodDark, 0.03, [tx - 0.23, 0.58, tz], [tx + 0.07, 0.58, tz]);
  b.add(GEO.cyl, M.cheese, [0.13, 0.075, 0.13], [tx + 0.12, 0.32, tz]);

  // ---------- Ön-sağda çok katlı peynir olgunlaştırma rafı (kapı yolundan açıkta) ----------
  const rx = 0.66;
  const rz = 0.62;
  for (const ex of [-0.22, 0.22]) for (const ez of [-0.09, 0.09]) b.add(GEO.box, M.woodDark, [0.035, 0.56, 0.035], [rx + ex, 0, rz + ez]);
  for (let r = 0; r < 3; r++) {
    const ry = 0.12 + r * 0.19;
    b.add(GEO.box, M.plank, [0.48, 0.025, 0.2], [rx, ry, rz]);
    for (let i = 0; i < 3; i++) {
      b.add(GEO.cyl, M.cheese, [0.12, 0.075, 0.12], [rx - 0.14 + i * 0.14, ry + 0.025, rz]);
    }
  }
  barrelProp(b, -0.84, 0.44, 0.21);
  basketProp(b, -0.18, 0.82, 0.17, M.cheese);
  steppingStones(b, doorX, frontZ + 0.36, 3, seed);
}

/**
 * Taş ev (3×2, uzun kenar x boyunca, giriş +z'de): ahşap evin iki katlı kesme taş yükseltmesi.
 * Köşe taşlı alt ve üst kat, kat arası ahşap kuşak, kiremit çatı (ve çatı penceresi), taş baca (`addSmoke`),
 * ön-sağda çıkıntılı taş giriş kanadı ve kiremit sundurma, fener, odun yığını, yağmur fıçısı ve bank.
 */
export function stoneHouse(b: B, seed: number): void {
  const body: Body = { x: -0.06, z: -0.22, w: 2.08, d: 1.18, base: 0.2, wallH: 1.24 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.37

  stoneBase(b, body, seed);
  ashlarWalls(b, body, seed);
  // Kat arası ahşap kuşak
  b.add(GEO.box, M.timber, [body.w + 0.08, 0.065, body.d + 0.08], [body.x, body.base + 0.62, body.z]);

  tileRoof(
    b,
    {
      len: body.w,
      half: body.d / 2,
      top,
      rise: 0.78,
      over: 0.18,
      endOver: 0.15,
      x: body.x,
      z: body.z,
      rows: 4,
      gable: M.plasterWarm,
    },
    seed,
  );
  // Yüksek taş baca (dumanlı)
  const cx = body.x + (rnd(seed, 2) > 0.5 ? -0.58 : 0.42);
  stoneChimney(b, cx, body.z - 0.24, top + 0.1, top + 1.05, seed, 0.28);

  // Ön-sağda çıkıntılı giriş kanadı (L-çatı) ve kiremitli taş sundurma
  const wing: Body = { x: body.x + 0.58, z: frontZ + 0.1, w: 0.78, d: 0.46, base: 0.2, wallH: 1.22 };
  stoneBase(b, wing, seed + 3);
  ashlarWalls(b, wing, seed + 3);
  tileRoof(
    b,
    {
      len: wing.d + 0.24,
      half: wing.w / 2,
      top: wing.base + wing.wallH,
      rise: 0.54,
      over: 0.12,
      endOver: 0.1,
      ridgeZ: true,
      x: wing.x,
      z: wing.z - 0.12,
      rows: 3,
      gable: M.plasterWarm,
    },
    seed + 5,
  );
  // Giriş kapısı, taş basamaklar, kiremit sundurma ve asılı fener
  const wz = wing.z + wing.d / 2;
  doorUnit(b, wing.x, wing.base, wz, 0.58);
  b.add(GEO.box, M.stone, [0.76, wing.base, 0.38], [wing.x, 0, wz + 0.19]);
  b.add(GEO.box, M.stoneDark, [0.58, wing.base * 0.65, 0.14], [wing.x, 0, wz + 0.44]);
  b.add(GEO.box, M.stone, [0.58, wing.base * 0.32, 0.13], [wing.x, 0, wz + 0.57]);
  for (const e of [-0.32, 0.32]) {
    b.add(GEO.box, M.stoneDark, [0.16, 0.26, 0.16], [wing.x + e, wing.base, wz + 0.34]);
    stick(b, M.timber, 0.065, [wing.x + e, wing.base + 0.24, wz + 0.34], [wing.x + e, wing.base + 0.72, wz + 0.34]);
  }
  tileRoof(
    b,
    {
      len: 0.82,
      half: 0.42,
      top: wing.base + 0.72,
      rise: 0.2,
      over: 0.08,
      endOver: 0.06,
      x: wing.x,
      z: wz - 0.02,
      oneSide: 1,
      rows: 2,
      gable: null,
    },
    seed + 7,
  );
  // Asılı giriş feneri
  stick(b, M.iron, 0.02, [wing.x + 0.32, wing.base + 0.68, wz + 0.34], [wing.x + 0.48, wing.base + 0.68, wz + 0.34]);
  b.add(GEO.box, M.glow, [0.065, 0.09, 0.065], [wing.x + 0.48, wing.base + 0.57, wz + 0.34]);

  b.assembly?.section('dormer');
  // Çatı penceresi (dormer, +z eğiminde)
  const dx = body.x - 0.32;
  const dy = top + 0.12;
  b.add(GEO.box, M.stone, [0.34, 0.26, 0.3], [dx, dy, body.z + 0.38]);
  b.add(GEO.box, M.window, [0.2, 0.18, 0.04], [dx, dy + 0.04, body.z + 0.53]);
  tileRoof(b, { len: 0.36, half: 0.18, top: dy + 0.25, rise: 0.18, over: 0.05, endOver: 0.05, ridgeZ: true, x: dx, z: body.z + 0.4, rows: 2, gable: M.plank }, seed + 11);

  // Alt kat kemerli pencereler, üst kat pancurlu pencereler
  archWindow(b, body.x - 0.38, body.base + 0.14, frontZ, 'z', 1, 0.85);
  archWindow(b, body.x - body.w / 2, body.base + 0.14, body.z - 0.22, 'x', -1, 0.8);
  archWindow(b, body.x - body.w / 2, body.base + 0.14, body.z + 0.24, 'x', -1, 0.8);
  windowUnit(b, body.x - 0.38, body.base + 0.78, frontZ, 'z', 1, 0.82);
  windowUnit(b, wing.x, wing.base + 0.78, wz, 'z', 1, 0.82);
  windowUnit(b, body.x + body.w / 2, body.base + 0.78, body.z - 0.14, 'x', 1, 0.82);

  // Çevre: odun yığını, yağmur fıçısı, sandık, bank, sarmaşık ve basamak taşları
  woodStack(b, -1.24, body.z + 0.1, 3, 2, 0.42);
  barrelProp(b, -1.04, frontZ + 0.22, 0.24);
  crateProp(b, -0.7, frontZ + 0.26, 0.24, 0, 0.15);
  benchProp(b, -0.26, frontZ + 0.28, false, false);
  b.add(GEO.ico, M.vegGreen, [0.16, 0.42, 0.12], [-0.94, 0.24, frontZ + 0.04]);
  steppingStones(b, wing.x, wz + 0.72, 2, seed);
}

/**
 * Hamam (3×3): kesme taş alt kat ve payandalı üst alınlık, kiremit çatı ve yüksek taş baca (`addSmoke`);
 * ön (+z) kiremitli veranda (havlular, banklar, buharlı kazan ve açık sıcak su fıçıları);
 * sağ-arkada (+x) tuğla ocak, büyük bakır buhar kazanı (`addSmoke`), ahşap su oluğu ve yükseltilmiş su deposu.
 */
export function bathhouse(b: B, seed: number): void {
  const body: Body = { x: -0.24, z: -0.28, w: 1.72, d: 1.24, base: 0.18, wallH: 0.88 };
  const top = body.base + body.wallH;
  const frontZ = body.z + body.d / 2; // 0.34
  const sideX = body.x + body.w / 2; // 0.62

  stoneBase(b, body, seed);
  ashlarWalls(b, body, seed);
  tileRoof(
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
      gable: M.plasterWarm,
    },
    seed,
  );
  // Yüksek taş baca (dumanlı)
  stoneChimney(b, body.x - 0.36, body.z - 0.14, top + 0.2, top + 1.05, seed, 0.3);

  // +x duvarında kapı (önü tamamen açık), taş basamak ve asılı fener
  doorUnitX(b, sideX, body.base, body.z + 0.24, 0.58);
  b.add(GEO.box, M.stone, [0.22, body.base * 0.75, 0.44], [sideX + 0.12, 0, body.z + 0.24]);
  stick(b, M.iron, 0.02, [sideX, body.base + 0.6, body.z + 0.5], [sideX + 0.18, body.base + 0.6, body.z + 0.5]);
  b.add(GEO.box, M.glow, [0.065, 0.09, 0.065], [sideX + 0.18, body.base + 0.49, body.z + 0.5]);

  // ---------- Ön (+z) kiremitli veranda, havlular ve buharlı tekneler ----------
  const vx0 = body.x - body.w / 2 - 0.04;
  const vx1 = sideX - 0.04;
  const vz0 = frontZ;
  const vz1 = 0.98;
  const deckY = 0.16;
  const postH = 0.72;
  b.add(GEO.box, M.stoneDark, [vx1 - vx0, deckY, vz1 - vz0], [(vx0 + vx1) / 2, 0, (vz0 + vz1) / 2]);
  b.add(GEO.box, M.plank, [vx1 - vx0 + 0.04, 0.035, vz1 - vz0 + 0.04], [(vx0 + vx1) / 2, deckY, (vz0 + vz1) / 2]);
  // Veranda basamakları
  b.add(GEO.box, M.stone, [0.46, deckY * 0.68, 0.14], [body.x - 0.12, 0, vz1 + 0.07]);
  b.add(GEO.box, M.stoneDark, [0.46, deckY * 0.34, 0.13], [body.x - 0.12, 0, vz1 + 0.2]);
  for (const px of [vx0 + 0.06, body.x - 0.34, body.x + 0.18, vx1 - 0.06]) {
    stick(b, M.timber, 0.06, [px, deckY, vz1 - 0.05], [px, deckY + postH, vz1 - 0.05]);
  }
  stick(b, M.timber, 0.055, [vx0, deckY + postH - 0.03, vz1 - 0.05], [vx1, deckY + postH - 0.03, vz1 - 0.05]);
  // Korkuluklar ve üstlerine asılmış beyaz/krem havlular
  stick(b, M.wood, 0.035, [vx0 + 0.06, deckY + 0.3, vz1 - 0.05], [body.x - 0.34, deckY + 0.3, vz1 - 0.05]);
  stick(b, M.wood, 0.035, [body.x + 0.18, deckY + 0.3, vz1 - 0.05], [vx1 - 0.06, deckY + 0.3, vz1 - 0.05]);
  b.add(GEO.box, M.whitewash, [0.16, 0.22, 0.05], [vx0 + 0.28, deckY + 0.12, vz1 - 0.05]);
  b.add(GEO.box, M.canvas, [0.16, 0.22, 0.05], [body.x + 0.42, deckY + 0.12, vz1 - 0.05]);
  tileRoof(
    b,
    {
      len: vx1 - vx0,
      half: vz1 - vz0,
      top: deckY + postH,
      rise: 0.24,
      over: 0.1,
      endOver: 0.08,
      x: (vx0 + vx1) / 2,
      z: vz0 - 0.02,
      oneSide: 1,
      rows: 3,
      gable: null,
    },
    seed + 4,
  );
  // Verandada sıcak bakır kazan ve bank
  b.add(GEO.cyl, M.copper, [0.24, 0.2, 0.24], [body.x + 0.36, deckY + 0.04, vz0 + 0.34]);
  b.add(GEO.cyl, M.water, [0.2, 0.015, 0.2], [body.x + 0.36, deckY + 0.235, vz0 + 0.34]);
  benchProp(b, vx0 + 0.36, vz0 + 0.26, false, false);

  // ---------- Sağ-arkada (+x) tuğla ocak, bakır buhar kazanı ve yükseltilmiş ahşap su deposu ----------
  const bx = 1.04;
  const bz = -0.52;
  // Tuğla ocak kaidesi ve parlayan ateş ağzı
  b.add(GEO.box, M.stoneDark, [0.54, 0.12, 0.54], [bx, 0, bz]);
  b.add(GEO.box, M.brick, [0.5, 0.38, 0.5], [bx, 0.12, bz]);
  b.add(GEO.box, M.glow, [0.2, 0.2, 0.06], [bx, 0.14, bz + 0.24]);
  // Bakır kazan ve buhar bacası
  b.add(GEO.cyl, M.copper, [0.42, 0.44, 0.42], [bx, 0.5, bz]);
  b.add(GEO.dome, M.copper, [0.42, 0.26, 0.42], [bx, 0.92, bz]);
  b.add(GEO.cyl6, M.copper, [0.11, 0.38, 0.11], [bx, 1.06, bz]);
  b.addSmoke(bx, 1.52, bz);

  // Yükseltilmiş ahşap su deposu (kazanın arkasında)
  const tx = 0.92;
  const tz = -1.06;
  for (const ex of [-0.22, 0.22]) for (const ez of [-0.22, 0.22]) stick(b, M.timber, 0.055, [tx + ex, 0, tz + ez], [tx + ex, 1.12, tz + ez]);
  b.add(GEO.box, M.plank, [0.56, 0.05, 0.56], [tx, 1.1, tz]);
  b.add(GEO.cyl, M.barrel, [0.52, 0.46, 0.52], [tx, 1.15, tz]);
  b.add(GEO.cyl, M.iron, [0.54, 0.03, 0.54], [tx, 1.26, tz]);
  b.add(GEO.cyl, M.iron, [0.54, 0.03, 0.54], [tx, 1.5, tz]);
  b.add(GEO.cyl, M.water, [0.46, 0.015, 0.46], [tx, 1.605, tz]);
  // Depodan kazana su oluğu
  stick(b, M.plank, 0.07, [tx + 0.08, 1.24, tz + 0.24], [bx, 1.38, bz - 0.08]);

  // ---------- Ön bahçede iki buharlı açık ahşap küvet, yalak, odun (kazan yanında) ve basamak taşları ----------
  for (const [tubX, tubZ] of [[0.62, 1.12], [1.02, 1.02]] as const) {
    b.add(GEO.cyl, M.barrel, [0.32, 0.25, 0.32], [tubX, 0, tubZ]);
    b.add(GEO.cyl, M.iron, [0.33, 0.025, 0.33], [tubX, 0.08, tubZ]);
    b.add(GEO.cyl, M.iron, [0.33, 0.025, 0.33], [tubX, 0.2, tubZ]);
    b.add(GEO.cyl, M.water, [0.28, 0.012, 0.28], [tubX, 0.245, tubZ]);
  }
  b.addSmoke(0.82, 0.45, 1.06);
  // Su yalağı ve bank
  b.add(GEO.box, M.wood, [0.46, 0.16, 0.22], [0.14, 0.04, 1.18]);
  b.add(GEO.box, M.water, [0.38, 0.015, 0.15], [0.14, 0.19, 1.18]);
  benchProp(b, -0.96, 1.14, false, false);
  // Odun yığını kazanın arkasına/yanına çekildi (kapı önü tamamen açık)
  woodStack(b, 1.24, -0.92, 3, 2, 0.34);
  barrelProp(b, -1.26, 0.64, 0.24);
  steppingStones(b, 1.04, body.z + 0.26, 2, seed);
}

/**
 * Kilise (4×4): kesme taş ve payandalı büyük nef, dört vitraylı kemerli pencere, kiremit çatı;
 * ön-sağda yüksek taş çan kulesi (altın çanlar, sivri kiremit külah ve haç), taş kemerli giriş sundurması,
 * gül pencereli yan kanat, fener direği, servi ağaçları ve kemerli alçak taş avlu duvarı.
 */
export function church(b: B, seed: number): void {
  // Taş döşeli avlu tabanı
  b.add(GEO.box, M.cobble, [3.56, 0.025, 3.56]);

  // ---------- Ana nef (kesme taş, payandalı) ----------
  const nave: Body = { x: -0.36, z: -0.18, w: 2.26, d: 1.44, base: 0.22, wallH: 1.32 };
  const nTop = nave.base + nave.wallH;
  const nFrontZ = nave.z + nave.d / 2; // 0.54
  stoneBase(b, nave, seed);
  ashlarWalls(b, nave, seed);
  tileRoof(
    b,
    {
      len: nave.w,
      half: nave.d / 2,
      top: nTop,
      rise: 0.88,
      over: 0.16,
      endOver: 0.12,
      x: nave.x,
      z: nave.z,
      rows: 4,
      gable: M.stone,
    },
    seed,
  );
  // Arka alınlıkta küçük taş haç
  b.add(GEO.box, M.stone, [0.06, 0.34, 0.06], [nave.x - nave.w / 2, nTop + 0.86, nave.z]);
  b.add(GEO.box, M.stone, [0.06, 0.06, 0.22], [nave.x - nave.w / 2, nTop + 1.06, nave.z]);

  // Yan duvarlarda taş payandalar ve kemerli vitray pencereler (+z ve -z)
  for (const sz of [-1, 1]) {
    const wz = nave.z + sz * (nave.d / 2);
    for (let i = 0; i < 4; i++) {
      const bx = nave.x - 0.94 + i * 0.62;
      b.add(GEO.box, M.stoneDark, [0.18, nave.wallH * 0.86, 0.18], [bx, nave.base, wz + sz * 0.08]);
      b.add(GEO.box, M.stone, [0.22, 0.32, 0.24], [bx, 0, wz + sz * 0.1]);
    }
    for (let i = 0; i < 3; i++) {
      const wx = nave.x - 0.63 + i * 0.62;
      archWindow(b, wx, nave.base + 0.34, wz, 'z', sz as 1 | -1, 1.15, true);
    }
  }

  // ---------- Yüksek taş çan kulesi (+x ucunda) ----------
  const tx = 0.88;
  const tz = -0.18;
  const tw = 0.98;
  const tH = 2.68;
  const tower: Body = { x: tx, z: tz, w: tw, d: tw, base: 0.22, wallH: tH - 0.22 };
  stoneBase(b, tower, seed + 2);
  ashlarWalls(b, tower, seed + 2);
  // Kat silmesi
  b.add(GEO.box, M.stoneDark, [tw + 0.12, 0.08, tw + 0.12], [tx, 1.88, tz]);
  // Çan açıklıkları (4 yüzde koyu kemer + altın çanlar)
  for (const sx of [-1, 1]) {
    b.add(GEO.box, M.charred, [0.08, 0.48, 0.38], [tx + sx * (tw / 2), 2.04, tz]);
    b.add(GEO.cone, M.gold, [0.22, 0.26, 0.22], [tx + sx * 0.24, 2.12, tz]);
  }
  for (const sz of [-1, 1]) {
    b.add(GEO.box, M.charred, [0.38, 0.48, 0.08], [tx, 2.04, tz + sz * (tw / 2)]);
    b.add(GEO.cone, M.gold, [0.22, 0.26, 0.22], [tx, 2.12, tz + sz * 0.24]);
  }
  b.assembly?.section('roof');
  // Sivri kiremit külah, küçük çatı pencereleri ve altın haç
  b.add(GEO.box, M.stoneDark, [tw + 0.16, 0.09, tw + 0.16], [tx, tH, tz]);
  b.add(GEO.pyramid, M.roofTile, [tw + 0.28, 1.38, tw + 0.28], [tx, tH + 0.08, tz]);
  b.add(GEO.box, M.gold, [0.07, 0.56, 0.07], [tx, tH + 1.42, tz]);
  b.add(GEO.box, M.gold, [0.34, 0.07, 0.07], [tx, tH + 1.76, tz]);

  b.assembly?.section();
  // ---------- Ön-sağ (+x) taş kemerli giriş sundurması ----------
  const px = tx + tw / 2 + 0.3;
  const pz = tz;
  b.add(GEO.box, M.stone, [0.64, 1.04, 0.88], [px, 0.2, pz]);
  tileRoof(b, { len: 0.72, half: 0.46, top: 1.24, rise: 0.46, over: 0.1, endOver: 0.08, x: px, z: pz, rows: 2, gable: M.stone }, seed + 8);
  // Kemerli çift ahşap kapı ve taş basamaklar
  b.add(GEO.box, M.stoneDark, [0.08, 0.82, 0.66], [px + 0.32, 0.2, pz]);
  b.add(GEO.box, M.door, [0.09, 0.72, 0.52], [px + 0.33, 0.2, pz]);
  b.add(GEO.box, M.iron, [0.1, 0.03, 0.48], [px + 0.335, 0.4, pz]);
  b.add(GEO.box, M.iron, [0.1, 0.03, 0.48], [px + 0.335, 0.72, pz]);
  b.add(GEO.box, M.stone, [0.22, 0.2, 0.84], [px + 0.44, 0, pz]);
  b.add(GEO.box, M.stoneDark, [0.18, 0.1, 0.88], [px + 0.62, 0, pz]);

  // ---------- Kuru taş avlu duvarı (4 kenar tamamen kapalı, iki giriş kapılı) ----------
  const e = 1.84;
  stoneWall(b, -e, -e, e, -e, 0.4, seed);
  stoneWall(b, -e, -e + 0.12, -e, e - 0.12, 0.4, seed + 1);
  // +x duvarı: giriş merdivenlerinin iki yanından köşelere kadar tamamlandı
  stoneWall(b, e, -e + 0.12, e, -0.78, 0.4, seed + 2);
  stoneWall(b, e, 0.42, e, e - 0.12, 0.4, seed + 5);
  stoneWall(b, -e, e, -0.58, e, 0.4, seed + 3);
  stoneWall(b, 0.38, e, e, e, 0.4, seed + 4);
  // 4 köşe taş sütunu ve giriş yanı babaları
  for (const sx of [-e, e]) for (const sz of [-e, e]) b.add(GEO.box, M.stoneDark, [0.3, 0.5, 0.3], [sx, 0, sz]);
  for (const gz of [-0.78, 0.42]) b.add(GEO.box, M.stoneDark, [0.28, 0.52, 0.28], [e, 0, gz]);
  // Kemerli taş bahçe kapısı (+z)
  const gx = -0.1;
  for (const s of [-0.46, 0.46]) b.add(GEO.box, M.stoneDark, [0.24, 0.82, 0.28], [gx + s, 0, e]);
  b.add(GEO.box, M.stone, [1.14, 0.2, 0.3], [gx, 0.8, e]);

  // Servi ağaçları, taş fener direği, banklar ve fıçı
  for (const [cx, cz] of [[1.38, 0.72], [1.38, -1.04]] as const) {
    b.add(GEO.cyl6, M.woodDark, [0.09, 0.22, 0.09], [cx, 0, cz]);
    b.add(GEO.cone, M.vegRipe, [0.36, 1.05, 0.36], [cx, 0.16, cz]);
  }
  b.add(GEO.box, M.stoneDark, [0.16, 0.14, 0.16], [1.56, 0, 1.32]);
  b.add(GEO.cyl6, M.stone, [0.08, 0.68, 0.08], [1.56, 0.12, 1.32]);
  b.add(GEO.box, M.glow, [0.11, 0.13, 0.11], [1.56, 0.8, 1.32]);
  benchProp(b, -0.52, nFrontZ + 0.34, false, false);
  benchProp(b, 0.18, nFrontZ + 0.34, false, false);
  barrelProp(b, 0.96, 0.76, 0.24);
}

/**
 * Manastır (6×4, uzun kenar x boyunca): L biçimli taş şapel kanadı (çan kulesiyle) ve geniş iki katlı
 * keşiş konağı kanadı, iç avluyu saran kiremitli revak koridoru, büyütülmüş avlu bahçesinde taş kuyu ve
 * 6 yükseltilmiş şifalı bitki/sebze bostanı, arı kovanları ve 4 kenarı tam kapalı taş avlu duvarı.
 */
export function monastery(b: B, seed: number): void {
  // 6×4 avlu çimeni ve taş yürüyüş yolları
  b.add(GEO.box, SEASONAL.grass, [5.72, 0.025, 3.72]);
  b.add(GEO.box, M.cobble, [3.64, 0.032, 2.04], [0.64, 0.004, 0.56]);

  // ---------- Sol-arka (-x) taş manastır şapeli kanadı ----------
  const chapelWing: Body = { x: -2.06, z: -0.34, w: 1.32, d: 2.38, base: 0.22, wallH: 1.24 };
  const cTop = chapelWing.base + chapelWing.wallH;
  stoneBase(b, chapelWing, seed);
  ashlarWalls(b, chapelWing, seed);
  tileRoof(
    b,
    {
      len: chapelWing.d,
      half: chapelWing.w / 2,
      top: cTop,
      rise: 0.72,
      over: 0.14,
      endOver: 0.12,
      ridgeZ: true,
      x: chapelWing.x,
      z: chapelWing.z,
      rows: 2,
      gable: M.stone,
    },
    seed,
  );
  // Şapel ön alınlığı (+z): insan boyunda kapı, gül pencere ve küçük çan kulesi
  const cFrontZ = chapelWing.z + chapelWing.d / 2; // 0.85
  doorUnit(b, chapelWing.x, chapelWing.base, cFrontZ, 0.7);
  b.add(GEO.box, M.stone, [0.58, chapelWing.base * 0.7, 0.22], [chapelWing.x, 0, cFrontZ + 0.12]);
  b.add(GEO.cyl, M.window, [0.24, 0.06, 0.24], [chapelWing.x, cTop + 0.26, cFrontZ + 0.03], 0, Math.PI / 2);
  // Küçük çan kulesi
  const bz = cFrontZ - 0.32;
  b.add(GEO.box, M.stone, [0.46, 0.3, 0.46], [chapelWing.x, cTop + 0.52, bz]);
  for (const sx of [-0.18, 0.18]) for (const sz of [-0.18, 0.18]) b.add(GEO.box, M.timber, [0.055, 0.42, 0.055], [chapelWing.x + sx, cTop + 0.8, bz + sz]);
  b.add(GEO.cone, M.gold, [0.18, 0.2, 0.18], [chapelWing.x, cTop + 0.94, bz]);
  b.add(GEO.pyramid, M.roofTile, [0.6, 0.46, 0.6], [chapelWing.x, cTop + 1.2, bz]);
  b.add(GEO.box, M.gold, [0.05, 0.36, 0.05], [chapelWing.x, cTop + 1.64, bz]);
  b.add(GEO.box, M.gold, [0.22, 0.05, 0.05], [chapelWing.x, cTop + 1.84, bz]);
  // Şapel yan vitray pencereleri (+x avluya bakan)
  for (const wz of [-0.72, -0.1, 0.46]) archWindow(b, chapelWing.x + chapelWing.w / 2, chapelWing.base + 0.36, wz, 'x', 1, 0.92, true);

  // ---------- Arka (-z) geniş iki katlı keşiş konağı kanadı ----------
  const dormLower: Body = { x: 0.48, z: -1.2, w: 3.68, d: 1.12, base: 0.2, wallH: 0.72 };
  const dormUpper: Body = { x: 0.48, z: -1.2, w: 3.74, d: 1.18, base: 0.92, wallH: 0.64 };
  const dTop = dormUpper.base + dormUpper.wallH;
  stoneBase(b, dormLower, seed + 3);
  ashlarWalls(b, dormLower, seed + 3);
  timberWalls(b, dormUpper, { bays: 5, sideBays: 2, wall: M.plasterWarm });
  tileRoof(
    b,
    {
      len: dormUpper.w,
      half: dormUpper.d / 2,
      top: dTop,
      rise: 0.68,
      over: 0.16,
      endOver: 0.12,
      x: dormUpper.x,
      z: dormUpper.z,
      rows: 2,
      gable: M.plasterWarm,
    },
    seed + 5,
  );
  stoneChimney(b, dormUpper.x + 1.22, dormUpper.z - 0.22, dTop + 0.1, dTop + 0.86, seed, 0.28);
  // Üst kat pencereleri
  for (const wx of [-0.72, 0.08, 0.88, 1.68]) windowUnit(b, wx, dormUpper.base + 0.2, dormUpper.z + dormUpper.d / 2, 'z', 1, 0.74);
  windowUnit(b, dormUpper.x + dormUpper.w / 2, dormUpper.base + 0.2, dormUpper.z, 'x', 1, 0.74);

  // ---------- L biçimli kiremitli revak (cloister) koridoru ----------
  const rH = 0.82;
  // Şapel boyunca (+x) revak
  const rx = chapelWing.x + chapelWing.w / 2; // -1.40
  for (let i = 0; i < 4; i++) stick(b, M.timber, 0.06, [rx + 0.42, 0.04, -0.52 + i * 0.46], [rx + 0.42, rH, -0.52 + i * 0.46]);
  stick(b, M.timber, 0.055, [rx + 0.42, rH - 0.03, -0.56], [rx + 0.42, rH - 0.03, 0.9]);
  b.add(GEO.box, M.roofTile, [0.56, 0.05, 1.54], [rx + 0.24, rH + 0.08, 0.16], 0, 0, -0.34);
  b.add(GEO.box, M.roofTileDark, [0.06, 0.06, 1.54], [rx + 0.48, rH - 0.01, 0.16]);
  // Konak boyunca (+z) uzun revak
  const rz = dormLower.z + dormLower.d / 2; // -0.64
  for (let i = 0; i < 6; i++) stick(b, M.timber, 0.06, [-0.94 + i * 0.64, 0.04, rz + 0.42], [-0.94 + i * 0.64, rH, rz + 0.42]);
  stick(b, M.timber, 0.055, [-0.98, rH - 0.03, rz + 0.42], [2.32, rH - 0.03, rz + 0.42]);
  b.add(GEO.box, M.roofTile, [3.38, 0.05, 0.56], [0.66, rH + 0.08, rz + 0.24], 0, 0.34);
  b.add(GEO.box, M.roofTileDark, [3.38, 0.06, 0.06], [0.66, rH - 0.01, rz + 0.48]);

  // ---------- Büyütülmüş avlu bahçesi: orta taş kuyu ve 6 yükseltilmiş bostan yatağı ----------
  const fx = 0.68;
  const fz = 0.62;
  b.add(GEO.cyl, M.stone, [0.48, 0.24, 0.48], [fx, 0.02, fz]);
  b.add(GEO.cyl, M.water, [0.38, 0.02, 0.38], [fx, 0.245, fz]);
  b.add(GEO.cyl6, M.stoneDark, [0.1, 0.26, 0.1], [fx, 0.18, fz]);

  // 6 yükseltilmiş şifalı bitki / sebze bostanı (iki sıra × üç sütun)
  const beds: [number, number, THREE.Material][] = [
    [-0.36, 0.22, M.vegGreen],
    [0.68, 0.08, M.herb],
    [1.72, 0.22, M.blossom],
    [-0.36, 1.06, M.apple],
    [0.68, 1.2, M.vegGreen],
    [1.72, 1.06, M.herb],
  ];
  for (const [bx, bz, accent] of beds) {
    b.add(GEO.box, M.wood, [0.72, 0.12, 0.56], [bx, 0.02, bz]);
    b.add(GEO.box, M.soil, [0.64, 0.1, 0.48], [bx, 0.05, bz]);
    for (let i = 0; i < 4; i++) {
      const ox = (i % 2 - 0.5) * 0.28;
      const oz = (Math.floor(i / 2) - 0.5) * 0.2;
      b.add(GEO.ico, M.vegGreen, [0.18, 0.15, 0.18], [bx + ox, 0.12, bz + oz]);
      if (i % 2 === 0) b.add(GEO.box, accent, [0.06, 0.06, 0.06], [bx + ox, 0.25, bz + oz]);
    }
  }

  // ---------- Tam kapalı 4 kenar taş avlu duvarı ve kiremitli kemer kapı ----------
  const ex = 2.86;
  const ez = 1.86;
  const gx = 0.68;
  // Arka (-z), sol (-x), sağ (+x) ve ön (+z, kapı boşluklu) duvarlar
  stoneWall(b, -ex, -ez, ex, -ez, 0.44, seed);
  stoneWall(b, -ex, -ez + 0.12, -ex, ez - 0.12, 0.44, seed + 1);
  stoneWall(b, ex, -ez + 0.12, ex, ez - 0.12, 0.44, seed + 2);
  stoneWall(b, -ex, ez, gx - 0.42, ez, 0.44, seed + 3);
  stoneWall(b, gx + 0.42, ez, ex, ez, 0.44, seed + 4);
  // 4 köşe taş sütunu
  for (const sx of [-ex, ex]) for (const sz of [-ez, ez]) b.add(GEO.box, M.stoneDark, [0.3, 0.54, 0.3], [sx, 0, sz]);
  // Kiremit başlıklı kemerli giriş kapısı (+z)
  for (const s of [-0.42, 0.42]) b.add(GEO.box, M.stoneDark, [0.24, 0.88, 0.28], [gx + s, 0, ez]);
  b.add(GEO.box, M.stone, [1.08, 0.18, 0.3], [gx, 0.86, ez]);
  b.add(GEO.prism, M.roofTile, [1.18, 0.26, 0.46], [gx, 1.02, ez]);

  // Sağ yanda arı kovanları, banklar, el arabası ve servi ağaçları
  for (const kz of [-0.28, 0.06, 0.4]) {
    b.add(GEO.box, M.woodDark, [0.22, 0.14, 0.18], [2.46, 0, kz]);
    b.add(GEO.box, M.cheese, [0.2, 0.24, 0.18], [2.46, 0.14, kz]);
    b.add(GEO.pyramid, M.plank, [0.26, 0.1, 0.24], [2.46, 0.38, kz]);
  }
  for (const [cx, cz] of [[-1.36, -1.58], [2.52, -1.46]] as const) {
    b.add(GEO.cyl6, M.woodDark, [0.1, 0.26, 0.1], [cx, 0, cz]);
    b.add(GEO.cone, M.vegRipe, [0.42, 1.32, 0.42], [cx, 0.2, cz]);
  }
  benchProp(b, -1.16, 1.56, false, false);
  benchProp(b, 2.26, 1.54, false, false);
  wheelbarrow(b, 2.42, 1.02, -0.7, M.vegGreen);
  steppingStones(b, gx, ez + 0.24, 2, seed);
}
