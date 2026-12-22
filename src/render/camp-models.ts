import * as THREE from 'three';
import {
  basketProp,
  bedroll,
  boardWalls,
  campfire,
  chopBlock,
  cookTripod,
  crateProp,
  doorUnit,
  dryingRack,
  grindstone,
  logSeat,
  logWalls,
  railFence,
  rnd,
  rubble,
  sackProp,
  sapling,
  sawhorse,
  shingleRoof,
  slopeOf,
  stick,
  stoneBase,
  stoneBlocks,
  stoneChimney,
  stoneWall,
  thatchRoof,
  wattleWalls,
  wheelbarrow,
  windowUnit,
  woodStack,
  barrelProp,
  steppingStones,
  benchProp,
  type Body,
} from './architecture';
import { GEO, type ModelBuilder } from './kit';
import { M, SEASONAL } from './materials';

/**
 * Kamp kademesi binalarının ayrıntılı modelleri (görsel geliştirme, 2026-12).
 * Görsel paketindeki çizimler referans alındı; parçalar architecture.ts'ten gelir.
 * Yerel koordinat: x sağ, z ön (kameraya bakan yüzler +x ve +z), 1 birim = 1 karo, merkez (0, 0).
 */

type B = ModelBuilder;
type Mat = THREE.Material;

// ---------- Kampa özgü parçalar ----------

const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

/** Önce yerel x ekseninde eğilip (pitch) sonra y'de dönen (yaw) parça; ModelBuilder XYZ sırası bekler. */
function addYX(b: B, geo: THREE.BufferGeometry, mat: Mat, scale: [number, number, number], pos: [number, number, number], yaw: number, pitch: number): void {
  tmpQ.setFromEuler(tmpE.set(pitch, yaw, 0, 'YXZ'));
  tmpE.setFromQuaternion(tmpQ, 'XYZ');
  b.add(geo, mat, scale, pos, tmpE.y, tmpE.x, tmpE.z);
}

/** Kanvas çadır: sırtı z boyunca, giriş +z'de; kumaş şeritleri, yama, direkler, gergi ipleri ve kazıklar. */
function canvasTent(b: B, x: number, z: number, len: number, half: number, h: number, seed: number): void {
  b.assembly?.section('roof');
  const s = slopeOf(b, { len, half, top: 0, rise: h, over: 0.04, endOver: 0, ridgeZ: true, x, z });
  const panels = 3;
  for (const side of [-1, 1]) {
    for (let i = 0; i < panels; i++) {
      s.slab(M.canvas, len / panels + 0.01, 0.025, s.L, -len / 2 + (i + 0.5) * (len / panels), s.L / 2, 0.001 * i, side);
    }
    // Dikiş şeritleri ve toprakla kirlenmiş etek
    for (let i = 1; i < panels; i++) s.slab(M.hide, 0.025, 0.03, s.L - 0.02, -len / 2 + i * (len / panels), s.L / 2, 0.004, side);
    s.slab(M.hide, len + 0.012, 0.03, 0.1, 0, s.L - 0.05, 0.006, side);
    if (rnd(seed, 7 + side) > 0.35) s.slab(M.hide, 0.2, 0.03, 0.18, (rnd(seed, 9 + side) - 0.5) * len * 0.5, s.L * 0.45, 0.008, side);
  }
  // Arka ve ön alınlık; önde karanlık giriş ve iki yana toplanmış kapı kanatları
  const zf = z + len / 2;
  b.add(GEO.prism, M.canvas, [0.03, h, half * 2], [x, 0, z - len / 2 + 0.02], Math.PI / 2);
  b.add(GEO.prism, M.canvas, [0.03, h, half * 2], [x, 0, zf - 0.02], Math.PI / 2);
  b.add(GEO.prism, M.charred, [0.03, h * 0.74, half * 1.15], [x, 0, zf - 0.002], Math.PI / 2);
  for (const e of [-1, 1]) stick(b, M.canvas, 0.075, [x + e * half * 0.6, 0, zf + 0.025], [x + e * 0.03, h * 0.74, zf + 0.025], GEO.cyl6);
  b.assembly?.section('frame');
  // Direkler ve sırt sırığı
  for (const e of [-1, 1]) stick(b, M.woodDark, 0.045, [x, 0, z + e * (len / 2 + 0.035)], [x, h + 0.13, z + e * (len / 2 + 0.035)], GEO.cyl6);
  b.add(GEO.log, M.woodDark, [len + 0.16, 0.05, 0.05], [x, h - 0.005, z], Math.PI / 2);
  b.assembly?.section();
  // Gergi ipleri ve kazıklar
  const stake = (px: number, pz: number) => b.add(GEO.box, M.woodDark, [0.03, 0.08, 0.03], [px, 0, pz]);
  for (const e of [-1, 1]) {
    stick(b, M.rope, 0.012, [x, h + 0.08, z + e * (len / 2 + 0.035)], [x, 0.04, z + e * (len / 2 + 0.3)]);
    stake(x, z + e * (len / 2 + 0.3));
  }
  for (const side of [-1, 1]) {
    for (const e of [-0.3, 0.3]) {
      stick(b, M.rope, 0.012, [x + side * half * 0.45, h * 0.55, z + e * len], [x + side * (half + 0.2), 0.04, z + e * len]);
      stake(x + side * (half + 0.2), z + e * len);
    }
  }
}

/** Yarılmış odun istifi: üçgen kesitli parçalar (uçları +z'ye bakar), iki uçta dikmeler. */
function firewoodRack(b: B, x: number, z: number, cols: number, rows: number, depth: number, seed: number, posts = true): void {
  const pw = 0.11;
  const ph = 0.095;
  let k = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const flip = (c + r) % 2 === 1;
      const px = x + (c - (cols - 1) / 2) * pw + (rnd(seed, 1500 + k++) - 0.5) * 0.015;
      const py = r * ph;
      const m = rnd(seed, 1500 + k++) > 0.3 ? M.wood : M.woodDark;
      const d = depth * (0.94 + rnd(seed, 1500 + k++) * 0.12);
      // Kesit üçgeni (prizma) z boyunca; ters olanlar aşağı bakar.
      if (flip) b.add(GEO.prism, m, [d, ph, pw * 1.05], [px, py + ph, z], Math.PI / 2, Math.PI);
      else b.add(GEO.prism, m, [d, ph, pw * 1.05], [px, py, z], Math.PI / 2);
      // Kesik yüz (açık renk) ön uçta
      b.add(GEO.box, M.lumber, [pw * 0.7, ph * 0.7, 0.012], [px, py + ph * 0.15, z + d / 2]);
    }
  }
  if (posts) {
    for (const e of [-1, 1]) {
      for (const f of [-1, 1]) b.add(GEO.box, M.woodDark, [0.05, rows * ph + 0.08, 0.05], [x + e * (cols * pw * 0.5 + 0.04), 0, z + f * depth * 0.38]);
    }
  }
}

/** Ip kangalı yerde. */
function ropeCoil(b: B, x: number, z: number, s = 0.2): void {
  b.add(GEO.cyl, M.rope, [s, 0.05, s], [x, 0, z]);
  b.add(GEO.cyl, M.rope, [s * 0.75, 0.05, s * 0.75], [x, 0.04, z]);
  b.add(GEO.cyl, M.charred, [s * 0.4, 0.012, s * 0.4], [x, 0.09, z]);
}

/** Buğday demeti (ortası bağlı). */
function sheaf(b: B, x: number, z: number, s = 1): void {
  b.add(GEO.cyl6, M.hay, [0.15 * s, 0.4 * s, 0.15 * s], [x, 0, z]);
  b.add(GEO.cyl6, M.rope, [0.16 * s, 0.03, 0.16 * s], [x, 0.2 * s, z]);
  b.add(GEO.cone, M.hay, [0.24 * s, 0.16 * s, 0.24 * s], [x, 0.36 * s, z]);
}

/** Kova (tahta, iki demir kuşak); `water` ise içi su. */
function bucket(b: B, x: number, z: number, y = 0, water = true, s = 0.14): void {
  b.add(GEO.cyl, M.wood, [s, s * 0.9, s], [x, y, z]);
  b.add(GEO.cyl, M.iron, [s * 1.06, 0.018, s * 1.06], [x, y + s * 0.15, z]);
  b.add(GEO.cyl, M.iron, [s * 1.06, 0.018, s * 1.06], [x, y + s * 0.72, z]);
  if (water) b.add(GEO.cyl, M.water, [s * 0.86, 0.01, s * 0.86], [x, y + s * 0.82, z]);
}

/** Ağaç: gövde ve üç yaprak kümesi (mevsimle boyanır). */
function leafyTree(b: B, x: number, z: number, s: number, seed: number): void {
  stick(b, M.woodDark, 0.13 * s, [x, 0, z], [x + 0.04 * s, 0.85 * s, z - 0.03 * s], GEO.cyl6);
  stick(b, M.woodDark, 0.06 * s, [x + 0.02 * s, 0.55 * s, z], [x + 0.3 * s, 0.85 * s, z + 0.1 * s], GEO.cyl6);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + rnd(seed, 1600 + i);
    const r = 0.22 * s;
    const ss = (0.62 + rnd(seed, 1610 + i) * 0.25) * s;
    b.add(GEO.ico, SEASONAL.leaves, [ss, ss * 0.85, ss], [x + Math.cos(a) * r, 0.72 * s + i * 0.12 * s, z + Math.sin(a) * r], a);
  }
}

// ---------- Binalar ----------

/** Çadır: kanvas çadır, ocak ve sacayak, oturak kütükler, rulo yatak, çuval ve odun. */
export function campTent(b: B, seed: number): void {
  canvasTent(b, -0.22, -0.25, 1.25, 0.6, 0.95, seed);
  b.add(GEO.box, M.bed, [0.7, 0.02, 0.9], [-0.22, 0, -0.25]);
  campfire(b, 0.52, 0.55, seed);
  cookTripod(b, 0.52, 0.55);
  logSeat(b, 0.1, 0.82, 0.25);
  logSeat(b, 0.86, 0.12, Math.PI / 2 - 0.3, 0.44);
  woodStack(b, 0.62, -0.62, 3, 2, 0.3);
  bedroll(b, -0.78, 0.62, 0.4 + rnd(seed, 1) * 0.4);
  sackProp(b, -0.55, 0.55, 0.2, rnd(seed, 2) * 3);
  if (rnd(seed, 3) > 0.4) basketProp(b, 0.85, 0.85, 0.2, M.berry);
}

/** Toplayıcı kulübesi: örgü-sıva kulübe, saz çatı; böğürtlen, mantar ve elma sepetleri, ot kurutma sehpası, çalı. */
export function gathererHut(b: B, seed: number): void {
  const body: Body = { x: -0.22, z: -0.38, w: 1.15, d: 0.9, base: 0.12, wallH: 0.84 };
  const front = body.z + body.d / 2;
  stoneBase(b, body, seed);
  wattleWalls(b, body);
  thatchRoof(b, { len: body.w, half: body.d / 2, top: body.base + body.wallH, rise: 0.58, over: 0.14, endOver: 0.14, x: body.x, z: body.z, rows: 3 }, seed);
  doorUnit(b, body.x - 0.16, body.base, front, 0.7);
  windowUnit(b, body.x + body.w / 2, body.base + 0.36, body.z, 'x', 1, 0.75);
  steppingStones(b, body.x - 0.2, front + 0.18, 3, seed);
  // Sepetler
  basketProp(b, 0.32, 0.3, 0.26, M.berry);
  basketProp(b, 0.62, 0.48, 0.24, M.mushroom);
  basketProp(b, 0.38, 0.74, 0.26, M.apple);
  sackProp(b, 0.75, 0.15, 0.2, rnd(seed, 3));
  // Ot kurutma sehpası (sağ yanda)
  dryingRack(b, 0.72, -0.42, Math.PI / 2, 0.75, M.herb, 6, seed, [0.07, 0.2, 0.05]);
  // Böğürtlen çalısı ve kütükte mantarlar
  b.add(GEO.ico, M.vegGreen, [0.42, 0.34, 0.38], [-0.72, 0, 0.62]);
  b.add(GEO.ico, M.vegRipe, [0.3, 0.26, 0.3], [-0.5, 0, 0.78]);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.1;
    b.add(GEO.box, M.berry, [0.05, 0.05, 0.05], [-0.68 + Math.cos(a) * 0.16, 0.12 + (i % 3) * 0.06, 0.64 + Math.sin(a) * 0.15]);
  }
  b.add(GEO.cyl, M.woodDark, [0.2, 0.12, 0.2], [-0.08, 0, 0.72]);
  for (let i = 0; i < 3; i++) {
    const mx = -0.08 + Math.cos(i * 2.2) * 0.14;
    const mz = 0.72 + Math.sin(i * 2.2) * 0.14;
    b.add(GEO.cyl6, M.whitewash, [0.025, 0.06, 0.025], [mx, 0, mz]);
    b.add(GEO.dome, M.mushroom, [0.08, 0.07, 0.08], [mx, 0.055, mz]);
  }
}

/** Avcı kulübesi: kütük kulübe, pedavra çatı ve baca; deri germe çerçevesi, et kurutma sehpası, mızraklar, boynuz. */
export function hunterCabin(b: B, seed: number): void {
  const body: Body = { x: -0.22, z: -0.32, w: 1.25, d: 0.92, base: 0.1, wallH: 0.88 };
  const front = body.z + body.d / 2;
  stoneBase(b, body, seed);
  const top = logWalls(b, body);
  shingleRoof(b, { len: body.w, half: body.d / 2 + 0.04, top, rise: 0.54, over: 0.15, endOver: 0.15, x: body.x, z: body.z }, seed);
  stoneChimney(b, body.x + 0.32, body.z - 0.24, 0.1, top + 0.75, seed, 0.24);
  doorUnit(b, body.x - 0.16, body.base, front + 0.05, 0.72);
  windowUnit(b, body.x + body.w / 2 + 0.03, body.base + 0.42, body.z, 'x', 1, 0.75);
  // Yan alınlıkta boynuz
  const ax = body.x + body.w / 2 + 0.06;
  const ay = top + 0.12;
  b.add(GEO.box, M.woodDark, [0.03, 0.08, 0.12], [ax, ay, body.z]);
  for (const e of [-1, 1]) {
    stick(b, M.mushroom, 0.02, [ax, ay + 0.06, body.z + e * 0.04], [ax + 0.02, ay + 0.2, body.z + e * 0.17]);
    stick(b, M.mushroom, 0.016, [ax, ay + 0.12, body.z + e * 0.1], [ax + 0.02, ay + 0.24, body.z + e * 0.08]);
  }
  // Deri germe çerçevesi (sağ önde, eğik)
  const fx = 0.62;
  const fz = 0.36;
  const fw = 0.42;
  const lean = 0.18;
  const fr = 0.75;
  const c = Math.cos(fr);
  const s = Math.sin(fr);
  const P = (lx: number, ly: number, lz: number): [number, number, number] => [fx + lx * c + lz * s, ly, fz - lx * s + lz * c];
  stick(b, M.woodDark, 0.035, P(-fw / 2, 0, lean), P(-fw / 2, 0.62, 0));
  stick(b, M.woodDark, 0.035, P(fw / 2, 0, lean), P(fw / 2, 0.62, 0));
  stick(b, M.woodDark, 0.035, P(-fw / 2 - 0.04, 0.6, 0.005), P(fw / 2 + 0.04, 0.6, 0.005));
  stick(b, M.woodDark, 0.035, P(-fw / 2 - 0.04, 0.1, lean * 0.84), P(fw / 2 + 0.04, 0.1, lean * 0.84));
  addYX(b, GEO.box, M.hide, [fw - 0.08, 0.44, 0.02], P(0, 0.13, lean * 0.79), fr, -Math.atan2(lean, 0.62));
  // Et kurutma sehpası (kapıdan sola çekildi), kesme kütüğü, fıçı
  dryingRack(b, -0.78, 0.68, 0.45, 0.52, M.leather, 3, seed, [0.08, 0.2, 0.06]);
  chopBlock(b, 0.2, 0.72, true, 0.3);
  barrelProp(b, 0.75, -0.62, 0.26);
  // Duvara yaslı mızraklar
  for (const e of [0, 0.12]) {
    stick(b, M.woodDark, 0.025, [body.x + body.w / 2 + 0.2, 0, -0.62 + e], [body.x + body.w / 2 + 0.1, 0.82, -0.6 + e]);
    b.add(GEO.cone4, M.iron, [0.045, 0.1, 0.045], [body.x + body.w / 2 + 0.1, 0.82, -0.6 + e]);
  }
  // Kapı önünde post
  b.add(GEO.cyl6, M.hide, [0.38, 0.015, 0.28], [body.x - 0.2, 0, front + 0.36], 0.4);
}

/**
 * Balıkçı iskelesi. Yerel çerçevede su +z yönündedir (çağıran döndürür): karada tahta baraka
 * ve kurutma sehpası, suya uzanan kazıklı iskele, yanında sandal, uçta caraskal ve sepet.
 * `lw` × `ld`: yerel taban izi (ld su kenarına dik).
 */
export function fishingDock(b: B, lw: number, ld: number, seed: number): void {
  const edge = ld / 2;
  // Baraka (karada, arka solda)
  const body: Body = { x: -lw / 2 + 0.62, z: -edge + 0.55, w: 0.95, d: 0.8, base: 0.1, wallH: 0.86 };
  stoneBase(b, body, seed);
  boardWalls(b, body, seed);
  thatchRoof(b, { len: body.w, half: body.d / 2, top: body.base + body.wallH, rise: 0.48, over: 0.14, endOver: 0.13, x: body.x, z: body.z, rows: 3 }, seed);
  doorUnit(b, body.x - 0.1, body.base, body.z + body.d / 2, 0.7);
  // İskele: kıyıdan suya
  const px = lw / 2 - 0.55;
  const z0 = edge - 0.75;
  const z1 = edge + 1.75;
  const deckY = 0.1;
  const pw = 0.86;
  let k = 0;
  for (let zz = z0; zz < z1 - 0.01; zz += 0.125) {
    const l = pw + (rnd(seed, 1700 + k++) - 0.5) * 0.06;
    b.add(GEO.box, M.plank, [l, 0.04, 0.115], [px + (rnd(seed, 1700 + k++) - 0.5) * 0.03, deckY, zz + 0.0625]);
  }
  for (const e of [-1, 1]) b.add(GEO.box, M.woodDark, [0.08, 0.08, z1 - z0], [px + e * (pw / 2 - 0.06), deckY - 0.08, (z0 + z1) / 2]);
  for (let i = 0; i <= 4; i++) {
    const pz = z0 + 0.1 + (i / 4) * (z1 - z0 - 0.2);
    for (const e of [-1, 1]) {
      if (pz > edge) b.addWaterContact(px + e * (pw / 2 + 0.02), pz);
      const ph = i === 4 ? 0.62 : 0.1;
      stick(b, M.woodDark, 0.085, [px + e * (pw / 2 + 0.02), -0.7, pz], [px + e * (pw / 2 + 0.02), deckY + ph, pz], GEO.cyl6);
    }
  }
  // Uç korkuluğu
  stick(b, M.wood, 0.045, [px - pw / 2 - 0.02, deckY + 0.5, z1 - 0.1], [px + pw / 2 + 0.02, deckY + 0.5, z1 - 0.1]);
  // Sandal (iskelenin solunda, suda)
  const bx = px - pw / 2 - 0.36;
  const bz = edge + 1.0;
  b.addWaterContact(bx, bz);
  b.add(GEO.dome, M.woodDark, [0.42, 0.36, 1.08], [bx, -0.06, bz], 0, Math.PI);
  b.add(GEO.box, M.plank, [0.33, 0.02, 0.82], [bx, -0.13, bz]);
  for (const e of [-0.2, 0.18]) b.add(GEO.box, M.wood, [0.36, 0.03, 0.09], [bx, -0.09, bz + e]);
  stick(b, M.wood, 0.025, [bx - 0.12, -0.04, bz - 0.35], [bx + 0.1, -0.03, bz + 0.38]);
  basketProp(b, bx, bz - 0.02, 0.16, M.fish, -0.08);
  stick(b, M.rope, 0.012, [bx, -0.02, bz + 0.5], [px - pw / 2 - 0.02, deckY + 0.08, bz + 0.45]);
  // Caraskal ve sepet (uçta)
  const cx = px + pw / 2 - 0.1;
  const cz = z1 - 0.3;
  stick(b, M.woodDark, 0.07, [cx, deckY, cz], [cx, deckY + 1.05, cz]);
  stick(b, M.woodDark, 0.05, [cx, deckY + 0.98, cz], [cx + 0.42, deckY + 0.98, cz + 0.1]);
  stick(b, M.woodDark, 0.035, [cx, deckY + 0.7, cz], [cx + 0.25, deckY + 0.97, cz + 0.06]);
  stick(b, M.rope, 0.012, [cx + 0.4, deckY + 0.97, cz + 0.1], [cx + 0.4, deckY + 0.52, cz + 0.1]);
  basketProp(b, cx + 0.4, cz + 0.1, 0.18, M.fish, deckY + 0.36);
  // İskelede balık sandıkları, fıçı, ip, oltalar
  crateProp(b, px - 0.18, z0 + 0.55, 0.3, deckY + 0.04, 0.2);
  for (let i = 0; i < 3; i++) b.add(GEO.box, M.fish, [0.05, 0.03, 0.18], [px - 0.24 + i * 0.06, deckY + 0.32, z0 + 0.55], 0.2);
  barrelProp(b, px + 0.2, z0 + 0.25, 0.26);
  ropeCoil(b, px + 0.15, z0 + 1.15, 0.2);
  for (const e of [0, 0.08]) stick(b, M.woodDark, 0.015, [px + pw / 2 - 0.05, deckY, z0 + 0.6 + e], [px + pw / 2 + 0.05, deckY + 0.95, z0 + 0.3 + e]);
  // Karada: balık kurutma sehpası (sandık ve sepetten açıkta), ağ, sepetler
  dryingRack(b, body.x - 0.06, edge - 0.22, 0, 0.56, M.fish, 5, seed, [0.06, 0.2, 0.03]);
  // Kurumaya asılmış ağ (iki direk arası)
  const nx = body.x + body.w / 2 + 0.3;
  stick(b, M.woodDark, 0.04, [nx, 0, body.z - 0.3], [nx, 0.66, body.z - 0.3]);
  stick(b, M.woodDark, 0.04, [nx, 0, body.z + 0.3], [nx, 0.66, body.z + 0.3]);
  b.add(GEO.box, M.rope, [0.02, 0.4, 0.58], [nx, 0.24, body.z]);
  for (let i = 0; i < 4; i++) b.add(GEO.box, M.woodDark, [0.025, 0.4, 0.012], [nx, 0.24, body.z - 0.21 + i * 0.14]);
  basketProp(b, -lw / 2 + 0.22, edge - 0.58, 0.2, M.fish);
  crateProp(b, -lw / 2 + 0.24, body.z + 0.24, 0.26, 0, 0.4);
}

/** Oduncu kampı: saz çatılı açık sundurma altında tomruk istifi; kesme kütüğü ve balta, testere tezgâhı, bileği taşı. */
export function woodcutterCamp(b: B, seed: number): void {
  b.assembly?.section('frame');
  const x0 = -0.88;
  const x1 = 0.42;
  const z0 = -0.86;
  const z1 = -0.08;
  const ph = 0.82;
  for (const px of [x0, x1]) {
    for (const pz of [z0, z1]) stick(b, M.woodDark, 0.075, [px, 0, pz], [px + (rnd(seed, px + pz) - 0.5) * 0.04, ph, pz], GEO.cyl6);
    // Payandalar
    stick(b, M.woodDark, 0.04, [px, ph - 0.28, z1], [px, ph - 0.02, z1 - 0.26]);
    stick(b, M.woodDark, 0.04, [px, ph - 0.28, z0], [px, ph - 0.02, z0 + 0.26]);
  }
  for (const pz of [z0, z1]) stick(b, M.wood, 0.06, [x0 - 0.08, ph - 0.04, pz], [x1 + 0.08, ph - 0.04, pz]);
  b.assembly?.section();
  thatchRoof(b, { len: x1 - x0, half: (z1 - z0) / 2, top: ph, rise: 0.48, over: 0.2, endOver: 0.16, x: (x0 + x1) / 2, z: (z0 + z1) / 2, rows: 3, gable: null }, seed);
  woodStack(b, (x0 + x1) / 2 - 0.05, (z0 + z1) / 2, 4, 3, 1.05);
  // Kesme kütüğü, yarılmış parçalar ve talaş
  chopBlock(b, 0.18, 0.42, true);
  let k = 0;
  for (let i = 0; i < 4; i++) {
    const a = rnd(seed, 1800 + k++) * 6.28;
    b.add(GEO.prism, M.wood, [0.26, 0.08, 0.09], [0.18 + Math.cos(a) * 0.3, 0, 0.42 + Math.sin(a) * 0.26], a);
  }
  for (let i = 0; i < 12; i++) {
    const a = rnd(seed, 1800 + k++) * 6.28;
    const r = 0.18 + rnd(seed, 1800 + k++) * 0.3;
    b.add(GEO.box, M.lumber, [0.05, 0.008, 0.03], [0.18 + Math.cos(a) * r, 0, 0.42 + Math.sin(a) * r], a);
  }
  sawhorse(b, -0.45, 0.48, 0.25);
  grindstone(b, 0.78, -0.42, Math.PI / 2);
  barrelProp(b, 0.78, 0.05, 0.26);
  // Çalı çırpı demeti
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9;
    stick(b, M.woodDark, 0.025, [0.72 + Math.cos(a) * 0.03, 0.04, 0.78 + Math.sin(a) * 0.03 - 0.2], [0.72 + Math.cos(a) * 0.04, 0.06, 0.78 + Math.sin(a) * 0.03 + 0.2]);
  }
  b.add(GEO.box, M.rope, [0.12, 0.1, 0.03], [0.72, 0.02, 0.78]);
}

/** Ormancı kulübesi: kütük kulübe ve saz çatı; tahta çerçeveli fidan yatakları, genç ağaç, kürek, kova, toprak yüklü el arabası. */
export function foresterLodge(b: B, seed: number): void {
  const body: Body = { x: -0.3, z: -0.48, w: 1.12, d: 0.8, base: 0.1, wallH: 0.86 };
  const front = body.z + body.d / 2;
  stoneBase(b, body, seed);
  const top = logWalls(b, body);
  thatchRoof(b, { len: body.w, half: body.d / 2 + 0.04, top, rise: 0.52, over: 0.14, endOver: 0.15, x: body.x, z: body.z, rows: 3, mat: M.thatchDark, dark: M.thatch }, seed);
  doorUnit(b, body.x + 0.34, body.base, front + 0.05, 0.7);
  windowUnit(b, body.x - 0.22, body.base + 0.42, front + 0.05, 'z', 1, 0.7);
  steppingStones(b, body.x + 0.34, front + 0.28, 3, seed);
  // Fidan yatakları (sola çekildi, kapı önü tamamen açık)
  for (const [bz, n] of [[0.26, 3], [0.68, 3]] as const) {
    const bx = -0.52;
    const bl = 0.78;
    b.add(GEO.box, M.soil, [bl - 0.04, 0.09, 0.28], [bx, 0, bz]);
    for (const e of [-1, 1]) {
      b.add(GEO.box, M.plank, [bl, 0.1, 0.035], [bx, 0, bz + e * 0.15]);
      b.add(GEO.box, M.plank, [0.035, 0.1, 0.31], [bx + e * bl / 2, 0, bz]);
    }
    for (let i = 0; i < n; i++) {
      const conifer = (i + (bz > 0.4 ? 1 : 0)) % 2 === 0;
      sapling(b, bx - bl / 2 + 0.16 + i * ((bl - 0.32) / (n - 1)), bz, 0.75 + rnd(seed, 40 + i + bz * 10) * 0.45, conifer, conifer ? SEASONAL.needles : SEASONAL.leaves);
    }
  }
  leafyTree(b, 0.72, -0.62, 0.75, seed);
  // Kürek (toprağa saplı), kova, el arabası
  stick(b, M.woodDark, 0.03, [0.55, 0.06, 0.62], [0.6, 0.62, 0.58]);
  b.add(GEO.box, M.iron, [0.12, 0.16, 0.02], [0.55, -0.02, 0.62], 0.2);
  bucket(b, 0.62, 0.86, 0, true);
  wheelbarrow(b, 0.68, 0.22, -0.5, M.soil);
  sackProp(b, -0.92, -0.02, 0.2, rnd(seed, 6));
}

/** Yakacak atölyesi: pedavra çatılı sundurma altında yarılmış odun istifi; kütük yığını, kesme kütüğü, sepet ve el arabası. */
export function firewoodSplitter(b: B, seed: number): void {
  b.assembly?.section('frame');
  const x0 = -0.88;
  const x1 = 0.62;
  const zb = -0.86;
  const zf = -0.1;
  const hb = 1.0;
  const hf = 0.78;
  for (const px of [x0, (x0 + x1) / 2, x1]) {
    stick(b, M.woodDark, 0.075, [px, 0, zb], [px, hb, zb], GEO.cyl6);
    stick(b, M.woodDark, 0.075, [px, 0, zf], [px, hf, zf], GEO.cyl6);
    stick(b, M.woodDark, 0.045, [px, hf - 0.02, zf], [px, hb - 0.02, zb]);
  }
  for (const [pz, h] of [[zb, hb], [zf, hf]] as const) stick(b, M.wood, 0.06, [x0 - 0.06, h - 0.05, pz], [x1 + 0.06, h - 0.05, pz]);
  b.assembly?.section();
  shingleRoof(b, { len: x1 - x0, half: zf - zb, top: hf, rise: hb - hf, over: 0.2, endOver: 0.12, x: (x0 + x1) / 2, z: zb - 0.02, oneSide: 1, gable: null }, seed);
  // Arka tahta perde
  b.add(GEO.box, M.plank, [x1 - x0, 0.6, 0.03], [(x0 + x1) / 2, 0, zb - 0.04]);
  firewoodRack(b, (x0 + x1) / 2 - 0.02, (zb + zf) / 2 - 0.02, 12, 6, 0.5, seed, false);
  // Kütük yığını (yarılmayı bekleyen yuvarlaklar)
  let k = 0;
  for (let i = 0; i < 5; i++) {
    const rx = -0.62 + (i % 3) * 0.24 + (rnd(seed, 1900 + k++) - 0.5) * 0.05;
    const rz = 0.45 + Math.floor(i / 3) * 0.22;
    const ry = i >= 3 ? 0.2 : 0;
    b.add(GEO.cyl, M.wood, [0.22, 0.2, 0.22], [rx + (i >= 3 ? 0.12 : 0), ry, rz - (i >= 3 ? 0.11 : 0)]);
    b.add(GEO.cyl, M.lumber, [0.2, 0.01, 0.2], [rx + (i >= 3 ? 0.12 : 0), ry + 0.2, rz - (i >= 3 ? 0.11 : 0)]);
  }
  chopBlock(b, 0.25, 0.48, true);
  for (let i = 0; i < 10; i++) {
    const a = rnd(seed, 1900 + k++) * 6.28;
    const r = 0.18 + rnd(seed, 1900 + k++) * 0.25;
    b.add(GEO.box, M.lumber, [0.05, 0.008, 0.03], [0.25 + Math.cos(a) * r, 0, 0.48 + Math.sin(a) * r], a);
  }
  basketProp(b, 0.82, 0.2, 0.24, M.woodDark);
  wheelbarrow(b, 0.72, 0.68, 0.6);
  for (let i = 0; i < 3; i++) b.add(GEO.prism, M.wood, [0.24, 0.07, 0.08], [0.72 + (i - 1) * 0.07 * Math.cos(0.6), 0.25, 0.68 - (i - 1) * 0.07 * Math.sin(0.6)], 0.6 + Math.PI / 2);
}

/** Taş ocağı: basamaklı kaya yüzü (üstü çimenli), ahşap vinç ve asılı blok, kesme taş yığınları, moloz, el arabası. */
export function quarry(b: B, seed: number): void {
  // Zemin arazinin kendisidir (kaya ve çiğnenmiş toprak GroundWear'dan gelir); düz levha yok.
  // Basamaklı kaya yüzü (arkada)
  const tiers: [number, number, number][] = [
    [-1.45, -1.02, 1.05],
    [-1.02, -0.68, 0.66],
    [-0.68, -0.4, 0.3],
  ];
  let k = 0;
  tiers.forEach(([za, zb, h], ti) => {
    let x = -1.42;
    const xEnd = ti === 0 ? 1.42 : 0.95 - ti * 0.1;
    while (x < xEnd - 0.05) {
      const bw = Math.min(0.28 + rnd(seed, 2000 + k++) * 0.3, xEnd - x);
      const bh = h * (0.78 + rnd(seed, 2000 + k++) * 0.32);
      const r = rnd(seed, 2000 + k++);
      const m = r < 0.35 ? M.stone : r < 0.7 ? M.rock : M.rockDark;
      const dz = (rnd(seed, 2000 + k++) - 0.5) * 0.09;
      b.add(GEO.box, m, [bw - 0.015, bh, zb - za], [x + bw / 2, 0, (za + zb) / 2 + dz], (rnd(seed, 2000 + k++) - 0.5) * 0.16);
      // Kaba üst: yer yer kaya yumrusu
      if (rnd(seed, 2000 + k++) > 0.55) b.add(GEO.dodeca, m, [bw * 0.8, 0.2, (zb - za) * 0.8], [x + bw / 2, bh - 0.08, (za + zb) / 2 + dz], rnd(seed, 2000 + k++) * 3);
      // Kesilmiş yüzde yatay çizgi (katman)
      if (bh > 0.4) b.add(GEO.box, M.rockDark, [bw - 0.03, 0.025, 0.02], [x + bw / 2, bh * 0.5, zb + 0.005]);
      x += bw;
    }
  });
  // Üstte çimen ve kaya yumruları
  for(let i=0;i<7;i++){
    const x=(i-3)*.405;
    const height=.38+rnd(seed,2530+i)*.34;
    b.add(GEO.dodeca,i%2?M.rock:M.rockDark,[.73,height,.59],[x,.58,-1.29],rnd(seed,2550+i)*3);
    if(i%3!==1) b.add(GEO.dodeca,M.moss,[.29,.105,.25],[x,.51+height,-1.29],i);
  }
  rubble(b, -1.25, -1.25, 3, 0.15, seed, 0.3);
  b.add(GEO.dodeca, M.rockDark, [0.6, 0.55, 0.5], [1.15, 0, -0.6], 0.6);
  b.add(GEO.dodeca, M.rock, [0.45, 0.4, 0.4], [1.3, 0, -0.2], 1.4);
  b.add(GEO.dodeca, M.rock, [0.5, 0.45, 0.45], [-1.3, 0, -0.25], 0.3);
  rubble(b, -0.2, -0.25, 9, 0.6, seed + 3, 0.1);
  // Ahşap vinç (sağda): direk, payandalar, kol, ip ve asılı blok
  const mx = 0.95;
  const mz = -0.15;
  stick(b, M.woodDark, 0.09, [mx, 0, mz], [mx, 1.75, mz]);
  stick(b, M.woodDark, 0.05, [mx + 0.35, 0, mz + 0.35], [mx, 1.5, mz]);
  stick(b, M.woodDark, 0.05, [mx + 0.4, 0, mz - 0.3], [mx, 1.5, mz]);
  const tip: [number, number, number] = [0.05, 1.85, -0.75];
  stick(b, M.wood, 0.065, [mx, 0.55, mz], tip);
  stick(b, M.rope, 0.014, [mx, 1.72, mz], tip);
  stick(b, M.rope, 0.014, tip, [tip[0], 1.0, tip[2]]);
  for (const e of [-1, 1]) stick(b, M.rope, 0.012, [tip[0], 1.0, tip[2]], [tip[0] + e * 0.12, 0.86, tip[2]]);
  b.add(GEO.box, M.stone, [0.3, 0.24, 0.24], [tip[0], 0.62, tip[2]], 0.2);
  b.add(GEO.log, M.wood, [0.42, 0.14, 0.14], [mx + 0.05, 0.3, mz + 0.18], Math.PI / 2);
  stick(b, M.woodDark, 0.03, [mx + 0.08, 0.37, mz + 0.42], [mx + 0.08, 0.5, mz + 0.5]);
  // Kesme taş yığınları, el arabası, kazma
  stoneBlocks(b, -0.7, 0.75, 3, 2, 2, seed);
  stoneBlocks(b, 0.5, 1.0, 2, 2, 1, seed + 7);
  wheelbarrow(b, -0.05, 0.42, 0.5, M.rock);
  stick(b, M.woodDark, 0.03, [-0.25, 0.0, 0.95], [-0.32, 0.5, 0.82]);
  b.add(GEO.box, M.iron, [0.26, 0.04, 0.04], [-0.32, 0.49, 0.82], 0.3, 0, 0.25);
  barrelProp(b, 1.2, 0.95, 0.26);
  bucket(b, 1.15, 0.6, 0, true);
}

/** Depolama alanı: kapılı kaba çitle çevrili toprak avlu; tomruk istifi, kesme taş, yakacak, sandık, çuval, fıçı, el arabası. */
export function stockpile(b: B, seed: number): void {
  b.add(GEO.box, M.foundation, [3.76, 0.03, 3.76]);
  for (let i = 0; i < 2; i++) b.add(GEO.box, M.soil, [0.14, 0.01, 2.4], [-0.25 + i * 0.38, 0.03, 0.55]);
  railFence(b, [[-0.55, 1.82], [-1.82, 1.82], [-1.82, -1.82], [1.82, -1.82], [1.82, 1.82], [0.55, 1.82]], seed, 0.48, 0.7);
  for (const e of [-0.55, 0.55]) stick(b, M.woodDark, 0.1, [e, 0, 1.82], [e, 0.66, 1.82], GEO.cyl6);
  // Tomruklar (arka sol), kesme taş (arka orta), yakacak (arka sağ)
  woodStack(b, -0.9, -1.15, 5, 3, 1.35);
  stoneBlocks(b, 0.42, -1.12, 4, 3, 3, seed);
  firewoodRack(b, 1.22, -1.32, 6, 5, 0.45, seed);
  // Sandıklar ve çuvallar (sağ)
  crateProp(b, 1.25, -0.2, 0.42, 0, 0.1);
  crateProp(b, 1.25, 0.28, 0.4, 0, -0.15);
  crateProp(b, 1.27, -0.02, 0.34, 0.39, 0.3);
  sackProp(b, 0.72, -0.15, 0.24, 0.5);
  sackProp(b, 0.7, 0.18, 0.22, 2);
  sackProp(b, 0.78, 0.02, 0.2, 1, 0.18);
  // Fıçılar (ön sağ), el arabası ve ip (ön sol)
  barrelProp(b, 1.05, 1.12, 0.3);
  barrelProp(b, 1.38, 1.0, 0.3);
  barrelProp(b, 1.2, 1.42, 0.28);
  wheelbarrow(b, -1.0, 1.05, -0.6);
  ropeCoil(b, -1.35, 0.55, 0.24);
  stick(b, M.woodDark, 0.03, [-1.6, 0, -0.2], [-1.7, 0.75, -0.25]);
  b.add(GEO.box, M.iron, [0.13, 0.16, 0.02], [-1.6, -0.02, -0.2], Math.PI / 2);
}

/**
 * Ambar: taş ayaklar (fare taşları) üstünde yükseltilmiş tahta gövde, katmanlı saz çatı ve sırt çubukları,
 * çift kanatlı kapı ve sahanlık merdiveni, havalandırma pencereleri, yük kirişi, çuval ve demetler.
 */
export function granary(b: B, seed: number): void {
  b.assembly?.section('foundation');
  const body: Body = { x: 0.02, z: -0.2, w: 2.1, d: 1.55, base: 0.44, wallH: 0.98 };
  const front = body.z + body.d / 2;
  const top = body.base + body.wallH;
  // Fare taşları
  for (const fx of [-1, 0, 1]) {
    for (const fz of [-1, 1]) {
      const sx = body.x + fx * (body.w / 2 - 0.1);
      const sz = body.z + fz * (body.d / 2 - 0.1);
      b.add(GEO.cyl6, M.stoneDark, [0.2, 0.06, 0.2], [sx, 0, sz]);
      b.add(GEO.cyl6, M.stone, [0.14, 0.26, 0.14], [sx, 0.04, sz]);
      b.add(GEO.cyl, M.stone, [0.3, 0.08, 0.3], [sx, 0.3, sz]);
    }
  }
  b.add(GEO.box, M.timber, [body.w + 0.08, 0.07, body.d + 0.08], [body.x, 0.37, body.z]);
  b.assembly?.section();
  boardWalls(b, body, seed);
  // Çaprazlar (ön ve yan yüzlerde)
  for (const s of [-1, 1]) {
    stick(b, M.timber, 0.06, [body.x + s * (body.w / 2 - 0.05), body.base + 0.05, front + 0.03], [body.x + s * (body.w / 2 - 0.42), top - 0.08, front + 0.03]);
    stick(b, M.timber, 0.06, [body.x + body.w / 2 + 0.03, body.base + 0.05, body.z + s * (body.d / 2 - 0.05)], [body.x + body.w / 2 + 0.03, top - 0.08, body.z + s * (body.d / 2 - 0.4)]);
  }
  thatchRoof(b, { len: body.w, half: body.d / 2, top, rise: 0.92, over: 0.26, endOver: 0.2, x: body.x, z: body.z, rows: 4 }, seed);
  // Çift kanatlı kapı
  const dx = body.x - 0.4;
  b.add(GEO.box, M.timber, [0.78, 0.74, 0.05], [dx, body.base, front + 0.015]);
  for (const e of [-1, 1]) {
    b.add(GEO.box, M.door, [0.33, 0.68, 0.06], [dx + e * 0.17, body.base + 0.02, front + 0.03]);
    for (const yy of [0.18, 0.5]) b.add(GEO.box, M.iron, [0.26, 0.03, 0.07], [dx + e * 0.17, body.base + yy, front + 0.035]);
  }
  // Sahanlık ve merdiven
  b.add(GEO.box, M.plank, [0.86, 0.05, 0.42], [dx, body.base - 0.05, front + 0.22]);
  for (const e of [-1, 1]) b.add(GEO.box, M.woodDark, [0.06, body.base - 0.05, 0.06], [dx + e * 0.38, 0, front + 0.38]);
  for (let i = 0; i < 3; i++) b.add(GEO.box, M.plank, [0.42, 0.04, 0.12], [dx, body.base - 0.17 - i * 0.12, front + 0.5 + i * 0.13]);
  for (const e of [-1, 1]) stick(b, M.woodDark, 0.04, [dx + e * 0.22, 0, front + 0.82], [dx + e * 0.22, body.base - 0.02, front + 0.42]);
  // Havalandırma pencereleri (çubuklu)
  const vent = (vx: number, vz: number, facing: 'x' | 'z') => {
    const rot = facing === 'x' ? Math.PI / 2 : 0;
    b.add(GEO.box, M.timber, [0.3, 0.24, 0.04], [vx, body.base + 0.52, vz], rot);
    b.add(GEO.box, M.charred, [0.22, 0.16, 0.05], [vx, body.base + 0.56, vz], rot);
    for (const e of [-0.06, 0, 0.06]) b.add(GEO.box, M.woodDark, facing === 'x' ? [0.06, 0.16, 0.02] : [0.02, 0.16, 0.06], [vx + (facing === 'z' ? e : 0.005), body.base + 0.56, vz + (facing === 'x' ? e : 0.005)]);
  };
  vent(body.x + 0.55, front + 0.03, 'z');
  vent(body.x + body.w / 2 + 0.03, body.z, 'x');
  // Yük kirişi (yan alınlıkta) ve ip
  const hx = body.x + body.w / 2;
  stick(b, M.timber, 0.07, [hx - 0.2, top + 0.55, body.z], [hx + 0.42, top + 0.55, body.z]);
  stick(b, M.rope, 0.014, [hx + 0.38, top + 0.53, body.z], [hx + 0.38, top - 0.2, body.z]);
  b.add(GEO.box, M.iron, [0.05, 0.08, 0.03], [hx + 0.38, top - 0.28, body.z]);
  // Çuvallar, demetler, fıçı, sandık
  for (const [sx, sz, sy] of [[-1.15, 0.9, 0], [-0.95, 1.02, 0], [-1.25, 1.18, 0], [-1.07, 1.0, 0.2]] as const) sackProp(b, sx, sz, 0.24, sx * 3, sy);
  sheaf(b, -1.32, 0.42);
  sheaf(b, 1.28, 0.95);
  sheaf(b, 1.38, 0.68, 0.9);
  barrelProp(b, 0.5, 1.05, 0.27);
  crateProp(b, 0.88, 1.12, 0.3, 0, 0.3);
  basketProp(b, 0.12, 1.2, 0.2, M.wheatRipe);
}

/**
 * Küçük tahıl ambarı (M11, 2×2): fare taşları üstünde yükseltilmiş tahta ambar, saz çatı,
 * küçük kapı ve merdiven; yanında çuvallar ve demetler. Tarla kenarına kurulur.
 */
export function smallGranary(b: B, seed: number): void {
  b.assembly?.section('foundation');
  const body: Body = { x: 0, z: -0.12, w: 1.3, d: 1.0, base: 0.38, wallH: 0.72 };
  const front = body.z + body.d / 2;
  const top = body.base + body.wallH;
  for (const fx of [-1, 1]) {
    for (const fz of [-1, 1]) {
      const sx = body.x + fx * (body.w / 2 - 0.08);
      const sz = body.z + fz * (body.d / 2 - 0.08);
      b.add(GEO.cyl6, M.stoneDark, [0.16, 0.05, 0.16], [sx, 0, sz]);
      b.add(GEO.cyl6, M.stone, [0.11, 0.22, 0.11], [sx, 0.04, sz]);
      b.add(GEO.cyl, M.stone, [0.24, 0.07, 0.24], [sx, 0.26, sz]);
    }
  }
  b.add(GEO.box, M.timber, [body.w + 0.06, 0.06, body.d + 0.06], [body.x, 0.32, body.z]);
  b.assembly?.section();
  boardWalls(b, body, seed);
  thatchRoof(b, { len: body.w, half: body.d / 2, top, rise: 0.66, over: 0.2, endOver: 0.16, x: body.x, z: body.z, rows: 3 }, seed);
  // Küçük kapı, sahanlık ve merdiven
  b.add(GEO.box, M.door, [0.36, 0.52, 0.05], [body.x, body.base + 0.02, front + 0.02]);
  b.add(GEO.box, M.iron, [0.28, 0.03, 0.06], [body.x, body.base + 0.32, front + 0.03]);
  for (let i = 0; i < 3; i++) b.add(GEO.box, M.plank, [0.34, 0.04, 0.1], [body.x, body.base - 0.1 - i * 0.11, front + 0.12 + i * 0.12]);
  for (const e of [-1, 1]) stick(b, M.woodDark, 0.035, [body.x + e * 0.18, 0, front + 0.44], [body.x + e * 0.18, body.base - 0.02, front + 0.06]);
  // Çuvallar ve demetler
  sackProp(b, -0.62, 0.62, 0.22, 1, 0);
  sackProp(b, -0.4, 0.74, 0.2, -2, 0);
  sheaf(b, 0.6, 0.6);
  sheaf(b, 0.72, 0.36, 0.85);
}

/**
 * Depo: taş temelli tahta gövde, pedavra çatı (alınlığı öne bakar), açık çift kanatlı büyük kapı,
 * yan sundurma ve altında mallar, yük kirişinden sarkan sandık, el arabası ve taş döşeme.
 */
export function storehouse(b: B, seed: number): void {
  const body: Body = { x: -0.42, z: -0.08, w: 1.62, d: 2.25, base: 0.22, wallH: 1.15 };
  const front = body.z + body.d / 2;
  const top = body.base + body.wallH;
  stoneBase(b, body, seed);
  boardWalls(b, body, seed);
  shingleRoof(b, { len: body.d, half: body.w / 2, top, rise: 0.82, over: 0.24, endOver: 0.2, ridgeZ: true, x: body.x, z: body.z }, seed);
  // Büyük kapı: karanlık açıklık ve dışa açılmış iki kanat
  const dw = 0.74;
  const dh = 0.88;
  b.add(GEO.box, M.timber, [dw + 0.1, dh + 0.06, 0.05], [body.x, body.base - 0.01, front + 0.015]);
  b.add(GEO.box, M.charred, [dw, dh, 0.05], [body.x, body.base, front + 0.025]);
  const a = 1.25;
  for (const e of [-1, 1]) {
    const hx = body.x + e * (dw / 2);
    const cx = hx + e * Math.cos(a) * (dw / 4);
    const cz = front + 0.04 + Math.sin(a) * (dw / 4);
    b.add(GEO.box, M.door, [dw / 2, dh, 0.05], [cx, body.base, cz], -e * a);
    for (const yy of [0.2, 0.62]) b.add(GEO.box, M.woodDark, [dw / 2 - 0.02, 0.04, 0.06], [cx, body.base + yy, cz], -e * a);
  }
  // İçeride görünen sandık ve çuvallar
  crateProp(b, body.x - 0.18, front - 0.02, 0.26, body.base, 0.2);
  sackProp(b, body.x + 0.16, front + 0.02, 0.2, 1, body.base);
  // Çatı katı kapağı ve yük kirişi
  b.add(GEO.box, M.timber, [0.34, 0.32, 0.04], [body.x, top + 0.08, front + 0.01]);
  b.add(GEO.box, M.charred, [0.26, 0.24, 0.05], [body.x, top + 0.12, front + 0.015]);
  stick(b, M.timber, 0.07, [body.x, top + 0.58, front - 0.2], [body.x, top + 0.58, front + 0.5]);
  stick(b, M.rope, 0.014, [body.x, top + 0.56, front + 0.46], [body.x, top - 0.12, front + 0.46]);
  for (const e of [-1, 1]) stick(b, M.rope, 0.012, [body.x, top - 0.12, front + 0.46], [body.x + e * 0.13, top - 0.3, front + 0.46]);
  crateProp(b, body.x, front + 0.46, 0.28, top - 0.58, 0.1);
  // Yan sundurma (+x)
  const sx0 = body.x + body.w / 2;
  const sx1 = 1.32;
  const sz0 = body.z - 0.95;
  const sz1 = body.z + 0.88;
  const fy = 0.22;
  const ph = 0.92;
  b.add(GEO.box, M.plank, [sx1 - sx0, 0.05, sz1 - sz0], [(sx0 + sx1) / 2, fy, (sz0 + sz1) / 2]);
  let k = 0;
  for (let zz = sz0 + 0.06; zz < sz1; zz += 0.14) b.add(GEO.box, rnd(seed, 2100 + k++) > 0.5 ? M.plank : M.wood, [sx1 - sx0 - 0.02, 0.012, 0.12], [(sx0 + sx1) / 2, fy + 0.05, zz]);
  for (const pz of [sz0 + 0.05, (sz0 + sz1) / 2, sz1 - 0.05]) {
    b.add(GEO.box, M.woodDark, [0.08, fy, 0.08], [sx1 - 0.06, 0, pz]);
    stick(b, M.timber, 0.075, [sx1 - 0.06, fy, pz], [sx1 - 0.06, fy + ph, pz]);
    stick(b, M.timber, 0.04, [sx1 - 0.06, fy + ph - 0.25, pz], [sx1 - 0.3, fy + ph - 0.02, pz]);
  }
  stick(b, M.timber, 0.065, [sx1 - 0.06, fy + ph - 0.03, sz0 - 0.06], [sx1 - 0.06, fy + ph - 0.03, sz1 + 0.06]);
  shingleRoof(b, { len: sz1 - sz0, half: sx1 - sx0, top: fy + ph, rise: 0.22, over: 0.16, endOver: 0.08, ridgeZ: true, x: sx0, z: (sz0 + sz1) / 2, oneSide: 1, gable: null }, seed + 11);
  // Sundurma altında mallar
  barrelProp(b, sx0 + 0.25, sz0 + 0.3, 0.26);
  barrelProp(b, sx0 + 0.25, sz0 + 0.62, 0.26);
  barrelProp(b, sx0 + 0.28, sz0 + 0.46, 0.22);
  crateProp(b, sx0 + 0.3, sz1 - 0.35, 0.32, fy + 0.06, 0.1);
  crateProp(b, sx0 + 0.3, sz1 - 0.35, 0.26, fy + 0.36, -0.2);
  sackProp(b, sx0 + 0.55, (sz0 + sz1) / 2 + 0.05, 0.22, 2, fy + 0.06);
  // Merdiven (sundurmanın önü)
  for (const e of [-1, 1]) stick(b, M.woodDark, 0.03, [sx1 - 0.25 + e * 0.12, 0, sz1 + 0.25], [sx1 - 0.25 + e * 0.12, fy + 0.05, sz1 + 0.02]);
  b.add(GEO.box, M.woodDark, [0.24, 0.03, 0.05], [sx1 - 0.25, fy * 0.45, sz1 + 0.14]);
  // Önde taş döşeme, el arabası (iki tekerli), sandıklar
  for (let i = 0; i < 9; i++) {
    const s = 0.16 + rnd(seed, 2200 + i) * 0.08;
    b.add(GEO.cyl6, rnd(seed, 2210 + i) > 0.5 ? M.stone : M.stoneDark, [s, 0.03, s * 0.85], [body.x + (i % 3 - 1) * 0.26 + (rnd(seed, 2220 + i) - 0.5) * 0.08, 0, front + 0.3 + Math.floor(i / 3) * 0.22], rnd(seed, 2230 + i) * 3);
  }
  handcart(b, 0.35, 1.25, 0.5, seed);
  crateProp(b, -1.3, 1.22, 0.32, 0, 0.3);
  crateProp(b, -1.15, 1.35, 0.26, 0, -0.2);
  barrelProp(b, -1.3, -1.3, 0.26);
}

/** İki tekerli el arabası, içinde çuval ve sandık. */
function handcart(b: B, x: number, z: number, rot: number, seed: number): void {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  const P = (lx: number, ly: number, lz: number): [number, number, number] => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
  b.add(GEO.box, M.plank, [0.42, 0.04, 0.55], P(0, 0.22, 0), rot);
  for (const e of [-1, 1]) {
    b.add(GEO.box, M.plank, [0.03, 0.14, 0.55], P(e * 0.21, 0.24, 0), rot);
    b.add(GEO.cyl, M.woodDark, [0.3, 0.04, 0.3], P(e * 0.26, 0.15, 0.02), rot, 0, Math.PI / 2);
    stick(b, M.woodDark, 0.035, P(e * 0.16, 0.23, -0.25), P(e * 0.16, 0.08, -0.62));
  }
  b.add(GEO.box, M.plank, [0.42, 0.14, 0.03], P(0, 0.24, 0.27), rot);
  sackProp(b, ...xz(P(-0.08, 0, 0.08)), 0.18, rnd(seed, 30), 0.26);
  crateProp(b, ...xz(P(0.08, 0, -0.1)), 0.18, 0.26, rot);
}

function xz(p: [number, number, number]): [number, number] {
  return [p[0], p[2]];
}

/** Kuyu: taş döşeme halkası, örme taş bilezik, iki direk ve payanda, ipli makara ve kol, asılı kova, pedavra çatı, yalak. */
export function well(b: B, seed: number): void {
  let k = 0;
  for (const [r, n] of [[0.66, 18], [0.86, 24]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(seed, 2300 + k++) * 0.1;
      const s = 0.17 + rnd(seed, 2300 + k++) * 0.05;
      b.add(GEO.cyl6, rnd(seed, 2300 + k++) > 0.5 ? M.stone : M.stoneDark, [s, 0.035, s * 0.8], [Math.cos(a) * r, 0, Math.sin(a) * r], -a);
    }
  }
  // Bilezik: içi koyu, su yüzü, üç sıra kesme taş ve başlık sırası
  b.add(GEO.cyl, M.charred, [0.62, 0.26, 0.62]);
  b.add(GEO.cyl, M.water, [0.6, 0.01, 0.6], [0, 0.27, 0]);
  const R = 0.4;
  for (let c = 0; c < 4; c++) {
    const n = 12;
    const cap = c === 3;
    for (let i = 0; i < n; i++) {
      const a = ((i + (c % 2) * 0.5) / n) * Math.PI * 2;
      const m = cap ? M.stoneDark : rnd(seed, 2400 + k++) > 0.45 ? M.stone : M.rock;
      const bh = cap ? 0.07 : 0.12;
      b.add(GEO.box, m, [0.22, bh - 0.008, cap ? 0.2 : 0.15], [Math.cos(a) * R, c * 0.12, Math.sin(a) * R], Math.PI / 2 - a + (rnd(seed, 2400 + k++) - 0.5) * 0.08);
    }
  }
  // Direkler, payandalar, makara
  const ph = 1.28;
  for (const e of [-1, 1]) {
    const px = e * 0.54;
    b.add(GEO.box, M.timber, [0.09, ph, 0.09], [px, 0, 0]);
    b.add(GEO.box, M.stoneDark, [0.16, 0.08, 0.16], [px, 0, 0]);
    stick(b, M.timber, 0.05, [px, ph - 0.32, 0], [px, ph - 0.02, 0.3]);
    stick(b, M.timber, 0.05, [px, ph - 0.32, 0], [px, ph - 0.02, -0.3]);
  }
  b.add(GEO.log, M.wood, [1.04, 0.13, 0.13], [0, 0.82, 0]);
  for (const e of [-0.4, 0.4]) b.add(GEO.cyl, M.iron, [0.15, 0.03, 0.15], [e, 0.885, 0], 0, 0, Math.PI / 2);
  b.add(GEO.cyl, M.rope, [0.18, 0.2, 0.18], [0.1, 0.885, 0], 0, 0, Math.PI / 2);
  // Kol (sağ direğin dışında)
  stick(b, M.iron, 0.025, [0.52, 0.885, 0], [0.66, 0.885, 0]);
  stick(b, M.iron, 0.025, [0.66, 0.885, 0], [0.66, 0.7, 0.08]);
  stick(b, M.woodDark, 0.035, [0.66, 0.7, 0.08], [0.78, 0.7, 0.08]);
  // İp ve kova
  stick(b, M.rope, 0.014, [0.02, 0.82, 0.06], [0.02, 0.62, 0.06]);
  bucket(b, 0.02, 0.06, 0.5, true, 0.17);
  stick(b, M.iron, 0.012, [-0.06, 0.66, 0.06], [0.02, 0.63, 0.06]);
  stick(b, M.iron, 0.012, [0.1, 0.66, 0.06], [0.02, 0.63, 0.06]);
  // Çatı
  shingleRoof(b, { len: 1.08, half: 0.36, top: ph, rise: 0.36, over: 0.1, endOver: 0.08, x: 0, z: 0, gable: null }, seed);
  for (const e of [-1, 1]) {
    stick(b, M.timber, 0.05, [e * 0.54, ph, -0.36], [e * 0.54, ph + 0.36, 0]);
    stick(b, M.timber, 0.05, [e * 0.54, ph, 0.36], [e * 0.54, ph + 0.36, 0]);
  }
  b.add(GEO.box, M.timber, [1.2, 0.07, 0.07], [0, ph + 0.33, 0]);
  // Yerde kova ve yalak
  bucket(b, 0.55, 0.62, 0.01, true);
  bucket(b, 0.75, 0.38, 0.01, false, 0.13);
  const tx = -0.6;
  const tz = 0.62;
  b.add(GEO.box, M.wood, [0.5, 0.16, 0.22], [tx, 0.08, tz], 0.7);
  b.add(GEO.box, M.water, [0.42, 0.01, 0.15], [tx, 0.235, tz], 0.7);
  for (const e of [-1, 1]) b.add(GEO.box, M.woodDark, [0.04, 0.09, 0.24], [tx + e * 0.18 * Math.cos(0.7), 0, tz - e * 0.18 * Math.sin(0.7)], 0.7);
}

/** Mezarlık: kuru taş duvar ve saçaklı mezarlık kapısı; tümsekli mezarlar, mezar taşı ve tahta haçlar, yol, anıt haç, ağaç. */
export function cemetery(b: B, seed: number, grass: Mat = SEASONAL.grass): void {
  b.add(GEO.box, grass, [3.7, 0.04, 3.7]);
  const e = 1.78;
  stoneWall(b, -e, -e, e, -e, 0.36, seed);
  stoneWall(b, -e, -e + 0.12, -e, e - 0.12, 0.36, seed + 1);
  stoneWall(b, e, -e + 0.12, e, e - 0.12, 0.36, seed + 2);
  stoneWall(b, -e, e, -0.5, e, 0.36, seed + 3);
  stoneWall(b, 0.5, e, e, e, 0.36, seed + 4);
  // Saçaklı kapı
  for (const s of [-1, 1]) {
    b.add(GEO.box, M.stoneDark, [0.24, 0.12, 0.3], [s * 0.5, 0, e]);
    b.add(GEO.box, M.timber, [0.1, 1.0, 0.1], [s * 0.5, 0.1, e]);
  }
  b.add(GEO.box, M.timber, [1.2, 0.08, 0.1], [0, 1.02, e]);
  shingleRoof(b, { len: 1.12, half: 0.3, top: 1.08, rise: 0.34, over: 0.1, endOver: 0.08, x: 0, z: e, gable: M.plank }, seed);
  // Yol (kapıdan anıta)
  for (let i = 0; i < 9; i++) {
    const s = 0.18 + rnd(seed, 2500 + i) * 0.08;
    b.add(GEO.cyl6, rnd(seed, 2510 + i) > 0.5 ? M.stone : M.stoneDark, [s, 0.03, s * 0.85], [(rnd(seed, 2520 + i) - 0.5) * 0.12, 0.02, 1.55 - i * 0.33], rnd(seed, 2530 + i) * 3);
  }
  // Anıt haç
  b.add(GEO.box, M.stoneDark, [0.4, 0.14, 0.4], [0, 0.02, -1.42]);
  b.add(GEO.box, M.grave, [0.12, 0.85, 0.1], [0, 0.16, -1.42]);
  b.add(GEO.box, M.grave, [0.42, 0.1, 0.1], [0, 0.72, -1.42]);
  // Mezarlar
  const cols = [-1.25, -0.62, 0.62, 1.25];
  const rows = [-1.15, -0.32, 0.5];
  let k = 0;
  for (const gz of rows) {
    for (const gx of cols) {
      const r = rnd(seed, 2600 + k++);
      if (r < 0.18) continue;
      const tilt = (rnd(seed, 2600 + k++) - 0.5) * 0.12;
      const fresh = rnd(seed, 2600 + k++) > 0.7;
      b.add(GEO.dome, fresh ? M.soil : M.moss, [0.32, 0.22, 0.62], [gx, 0.02, gz + 0.28]);
      const kind = rnd(seed, 2600 + k++);
      if (kind < 0.45) {
        // Yuvarlak başlı taş
        b.add(GEO.box, M.grave, [0.26, 0.28, 0.07], [gx, 0, gz], 0, 0, tilt);
        b.add(GEO.cyl, M.grave, [0.26, 0.07, 0.26], [gx - Math.sin(tilt) * 0.28, 0.28 * Math.cos(tilt), gz - 0.035], 0, Math.PI / 2, tilt);
      } else if (kind < 0.8) {
        // Tahta haç
        b.add(GEO.box, M.woodDark, [0.05, 0.46, 0.05], [gx, 0, gz], 0, 0, tilt);
        b.add(GEO.box, M.woodDark, [0.24, 0.05, 0.05], [gx - Math.sin(tilt) * 0.32, 0.3, gz], 0, 0, tilt);
      } else {
        // Kaba taş
        b.add(GEO.dodeca, M.rock, [0.22, 0.36, 0.14], [gx, 0, gz], rnd(seed, 2600 + k++));
      }
      if (rnd(seed, 2600 + k++) > 0.55) {
        b.add(GEO.box, M.blossom, [0.05, 0.05, 0.05], [gx + 0.08, 0.1, gz + 0.15]);
        b.add(GEO.box, M.herb, [0.03, 0.08, 0.03], [gx + 0.08, 0.04, gz + 0.15]);
      }
    }
  }
  leafyTree(b, 1.3, -1.32, 1.05, seed);
  benchProp(b, -1.32, -1.42, false, false);
}

/** İnşaatçı kulübesi: tek eğimli saz çatılı açık atölye ve tezgâh, kalas istifi, kesme taş, ayaklı vinç ve asılı blok, testere tezgâhı. */
export function builderHut(b: B, seed: number): void {
  b.assembly?.section('frame');
  const x0 = -0.92;
  const x1 = 0.2;
  const zb = -0.9;
  const zf = -0.18;
  const hb = 1.18;
  const hf = 0.8;
  for (const px of [x0, x1]) {
    stick(b, M.woodDark, 0.075, [px, 0, zb], [px, hb, zb], GEO.cyl6);
    stick(b, M.woodDark, 0.075, [px, 0, zf], [px, hf, zf], GEO.cyl6);
    stick(b, M.woodDark, 0.045, [px, hf - 0.02, zf], [px, hb - 0.02, zb]);
    stick(b, M.woodDark, 0.04, [px, hf - 0.26, zf], [px + (px < 0 ? 0.22 : -0.22), hf - 0.03, zf]);
  }
  for (const [pz, h] of [[zb, hb], [zf, hf]] as const) stick(b, M.wood, 0.06, [x0 - 0.06, h - 0.05, pz], [x1 + 0.06, h - 0.05, pz]);
  b.assembly?.section();
  thatchRoof(b, { len: x1 - x0, half: zf - zb, top: hf, rise: hb - hf, over: 0.2, endOver: 0.13, x: (x0 + x1) / 2, z: zb - 0.02, rows: 3, oneSide: 1, gable: null }, seed);
  b.add(GEO.box, M.plank, [x1 - x0, 0.72, 0.03], [(x0 + x1) / 2, 0, zb - 0.03]);
  // Asılı aletler
  for (let i = 0; i < 4; i++) {
    const tx = x0 + 0.25 + i * 0.2;
    b.add(GEO.box, M.woodDark, [0.025, 0.2, 0.02], [tx, 0.48, zb + 0.005]);
    b.add(GEO.box, M.iron, [i % 2 ? 0.1 : 0.05, 0.05, 0.02], [tx, 0.64, zb + 0.01]);
  }
  // Tezgâh ve üstündekiler
  const wx = (x0 + x1) / 2;
  const wz = -0.55;
  b.add(GEO.box, M.plank, [0.86, 0.05, 0.34], [wx, 0.36, wz]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(GEO.box, M.woodDark, [0.05, 0.36, 0.05], [wx + sx * 0.38, 0, wz + sz * 0.13]);
  b.add(GEO.log, M.canvas, [0.26, 0.05, 0.05], [wx - 0.15, 0.41, wz], 0.3);
  b.add(GEO.box, M.canvas, [0.18, 0.005, 0.2], [wx + 0.02, 0.41, wz], 0.2);
  b.add(GEO.box, M.woodDark, [0.1, 0.06, 0.06], [wx + 0.25, 0.41, wz + 0.04], 0.6);
  b.add(GEO.box, M.iron, [0.22, 0.008, 0.08], [wx + 0.22, 0.41, wz - 0.08], -0.3);
  // Kalas istifi (ön sol), kesme taş (ön sağ)
  let k = 0;
  for (let l = 0; l < 4; l++) {
    for (let i = 0; i < 3; i++) {
      b.add(GEO.box, M.lumber, [0.95 + (rnd(seed, 2700 + k++) - 0.5) * 0.08, 0.055, 0.15], [-0.52 + (rnd(seed, 2700 + k++) - 0.5) * 0.04, 0.04 + l * 0.075, 0.42 + i * 0.16]);
    }
    b.add(GEO.box, M.woodDark, [0.04, 0.02, 0.5], [-0.85, 0.095 + l * 0.075, 0.58]);
    b.add(GEO.box, M.woodDark, [0.04, 0.02, 0.5], [-0.2, 0.095 + l * 0.075, 0.58]);
  }
  stoneBlocks(b, 0.58, 0.62, 3, 2, 2, seed, 0.19);
  // Ayaklı vinç (arka sağ) ve asılı blok
  const apex: [number, number, number] = [0.62, 1.5, -0.32];
  for (const [lx, lz] of [[0.32, -0.88], [0.92, -0.88], [0.62, 0.05]] as const) stick(b, M.woodDark, 0.06, [lx, 0, lz], apex);
  stick(b, M.rope, 0.014, apex, [apex[0], 0.72, apex[2]]);
  for (const e of [-1, 1]) stick(b, M.rope, 0.012, [apex[0], 0.72, apex[2]], [apex[0] + e * 0.1, 0.6, apex[2]]);
  b.add(GEO.box, M.stone, [0.24, 0.2, 0.2], [apex[0], 0.4, apex[2]], 0.3);
  b.add(GEO.log, M.wood, [0.3, 0.12, 0.12], [0.62, 0.32, -0.84]);
  stick(b, M.rope, 0.014, [0.62, 0.38, -0.84], apex);
  sawhorse(b, 0.05, 0.05, 0.3, false);
  bucket(b, 0.95, 0.15, 0, false, 0.15);
  b.add(GEO.cyl, M.stone, [0.12, 0.01, 0.12], [0.95, 0.12, 0.15]);
  barrelProp(b, -0.86, 0.02, 0.24);
}

/**
 * Köy meydanı: taş döşemeli zemin ve bordür, büyük ateş çukuru (alev çağıran tarafından eklenir),
 * oturak kütükler, sancak direği, ilan tahtası, fıçılar.
 */
export function townSquare(b: B, seed: number): void {
  // Meydanın toprak yüzeyini GroundWear araziye işler.
  let k = 0;
  // Döşeme taşları (ortadaki ateş alanı boş)
  for (let i = 0; i < 54; i++) {
    const x = (rnd(seed, 2800 + k++) - 0.5) * 3.4;
    const z = (rnd(seed, 2800 + k++) - 0.5) * 3.4;
    if (Math.hypot(x, z) < 0.75) continue;
    const s = 0.16 + rnd(seed, 2800 + k++) * 0.12;
    b.add(GEO.cyl6, rnd(seed, 2800 + k++) > 0.5 ? M.stone : M.stoneDark, [s, 0.025, s * 0.85], [x, 0.002, z], rnd(seed, 2800 + k++) * 3);
  }
  b.add(GEO.cyl, M.glow, [0.63, 0.055, 0.63], [0, 0.085, 0]);
  // Ateş çukuru: iki sıra taş halka, kül ve çapraz odunlar
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    b.add(GEO.box, i % 2 ? M.stone : M.stoneDark, [0.2, 0.16, 0.14], [Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5], Math.PI / 2 - a);
    b.add(GEO.box, i % 2 ? M.stoneDark : M.stone, [0.18, 0.1, 0.12], [Math.cos(a + 0.22) * 0.5, 0.18, Math.sin(a + 0.22) * 0.5], Math.PI / 2 - a - 0.22);
  }
  b.add(GEO.cyl, M.charred, [0.85, 0.06, 0.85], [0, 0.02, 0]);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    stick(b, M.woodDark, 0.08, [Math.cos(a) * 0.32, 0.06, Math.sin(a) * 0.32], [-Math.cos(a) * 0.03, 0.34, -Math.sin(a) * 0.03], GEO.cyl6);
  }
  b.lights.push({ kind: 'bonfire', pos: new THREE.Vector3(0, 0.45, 0) });
  b.addSmoke(0, 0.69, 0);
  // Oturak kütükler
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    logSeat(b, Math.cos(a) * 1.15, Math.sin(a) * 1.15, Math.PI / 2 - a, 0.85, 0.11);
  }
  // Sancak direği (arka sağ köşe)
  const fx = 1.35;
  const fz = -1.35;
  b.add(GEO.box, M.stoneDark, [0.34, 0.16, 0.34], [fx, 0, fz]);
  stick(b, M.woodDark, 0.08, [fx, 0.1, fz], [fx, 2.5, fz], GEO.cyl6);
  b.add(GEO.box, M.woodDark, [0.6, 0.04, 0.04], [fx + 0.28, 2.32, fz]);
  b.add(GEO.box, M.canvasRed, [0.5, 0.62, 0.025], [fx + 0.3, 1.7, fz]);
  b.add(GEO.box, M.gold, [0.16, 0.16, 0.03], [fx + 0.3, 2.0, fz]);
  // İlan tahtası (arka sol)
  const nx = -1.3;
  const nz = -1.4;
  for (const e of [-1, 1]) b.add(GEO.box, M.woodDark, [0.07, 1.05, 0.07], [nx + e * 0.3, 0, nz]);
  b.add(GEO.box, M.plank, [0.72, 0.46, 0.04], [nx, 0.5, nz + 0.03]);
  b.add(GEO.prism, M.shingle, [0.84, 0.14, 0.24], [nx, 1.02, nz]);
  for (const [px, py, s] of [[-0.18, 0.62, 0.16], [0.08, 0.66, 0.2], [0.2, 0.56, 0.13]] as const) b.add(GEO.box, M.canvas, [s, s * 1.2, 0.012], [nx + px, py, nz + 0.055], 0, 0, (px - 0.05) * 0.4);
  // Fıçılar ve sandık (ön sağ)
  barrelProp(b, 1.32, 1.28, 0.3);
  barrelProp(b, 1.05, 1.42, 0.28);
  crateProp(b, 1.4, 0.92, 0.32, 0, 0.3);
}
