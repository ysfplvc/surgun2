import type * as THREE from 'three';
import { GEO, type ModelBuilder } from './kit';
import { M } from './materials';

/**
 * Ayrıntılı mimari parçalar (görsel geliştirme, 2026-12).
 *
 * Bina modelleri bu parçalardan kurulur: düzensiz taşlı temel, payandalı ahşap iskelet,
 * katmanlı saz çatı, pancurlu pencere, sundurma, taş baca ve çevre eşyaları.
 * Parçalar ModelBuilder'da tek ağa birleşir; parça sayısı çizim çağrısını artırmaz.
 *
 * Yerel koordinat: x sağ, z ön (kameraya bakan yüz +z ve +x), y yukarı; 1 birim = 1 karo.
 */

type B = ModelBuilder;
type Mat = THREE.Material;

/** Binaya özgü, her seferinde aynı çıkan rastgele sayı (0..1). */
export function rnd(seed: number, k: number): number {
  const h = Math.sin(seed * 127.1 + k * 311.7) * 43758.5453;
  return h - Math.floor(h);
}

// ---------- Temel ve duvarlar ----------

export interface Body {
  /** Gövde merkezi ve boyutları (duvar dış yüzü). */
  x: number;
  z: number;
  w: number;
  d: number;
  /** Temel üstü (duvar başlangıcı) ve duvar yüksekliği. */
  base: number;
  wallH: number;
}

/** Taş temel: koyu taban ve yüzlerinde düzensiz taşlar. */
export function stoneBase(b: B, o: Body, seed: number): void {
  b.assembly?.section('foundation');
  const { x, z, w, d, base } = o;
  b.add(GEO.box, M.stoneDark, [w + 0.08, base, d + 0.08], [x, 0, z]);
  // Yüzlerdeki taşlar: iki sıra, boyları rastgele.
  let k = 0;
  const rows = base > 0.16 ? 2 : 1;
  const rowH = base / rows;
  const face = (len: number, place: (s: number, sw: number, y: number, sh: number, out: number) => void) => {
    for (let r = 0; r < rows; r++) {
      let s = -len / 2 + (r % 2) * 0.09;
      while (s < len / 2 - 0.04) {
        const sw = Math.min(0.16 + rnd(seed, k++) * 0.16, len / 2 - s);
        const sh = rowH * (0.78 + rnd(seed, k++) * 0.18);
        place(s + sw / 2, sw - 0.025, r * rowH + (rowH - sh) / 2, sh, 0.045 + rnd(seed, k++) * 0.02);
        s += sw;
      }
    }
  };
  face(w + 0.08, (s, sw, y, sh, out) => {
    const mat = rnd(seed, k) > 0.5 ? M.stone : M.stoneDark;
    b.add(GEO.box, mat, [sw, sh, out], [x + s, y, z + d / 2 + 0.04]);
    b.add(GEO.box, mat, [sw, sh, out], [x + s, y, z - d / 2 - 0.04]);
  });
  face(d + 0.08, (s, sw, y, sh, out) => {
    const mat = rnd(seed, k + 1) > 0.5 ? M.stone : M.stoneDark;
    b.add(GEO.box, mat, [out, sh, sw], [x + w / 2 + 0.04, y, z + s]);
    b.add(GEO.box, mat, [out, sh, sw], [x - w / 2 - 0.04, y, z + s]);
  });
  b.assembly?.section();
}

export interface FrameOpts {
  /** Ön ve arka yüzdeki dikme aralığı sayısı. */
  bays: number;
  /** Yan yüzlerdeki aralık sayısı. */
  sideBays: number;
  wall?: Mat;
  timber?: Mat;
}

/**
 * Payandalı ahşap iskelet (Fachwerk): sıva duvar, köşe ve ara dikmeler, taban ve
 * tepe kirişleri, orta kuşak, köşe aralıklarında çapraz payandalar.
 */
export function timberWalls(b: B, o: Body, f: FrameOpts): void {
  b.assembly?.section('wall');
  const { x, z, w, d, base, wallH } = o;
  const t = 0.065;
  const tm = f.timber ?? M.timber;
  b.add(GEO.box, f.wall ?? M.plaster, [w, wallH, d], [x, base, z]);
  b.assembly?.section('frame');
  const top = base + wallH;
  const out = 0.012;
  // Taban ve tepe kirişleri, orta kuşak (dört yüz).
  for (const sz of [-1, 1]) {
    const fz = z + sz * (d / 2 + out);
    b.add(GEO.box, tm, [w + t, t, t], [x, base, fz]);
    b.add(GEO.box, tm, [w + t, t * 1.2, t], [x, top - t * 1.2, fz]);
    b.add(GEO.box, tm, [w, t * 0.8, t * 0.8], [x, base + wallH * 0.48, fz]);
  }
  for (const sx of [-1, 1]) {
    const fx = x + sx * (w / 2 + out);
    b.add(GEO.box, tm, [t, t, d + t], [fx, base, z]);
    b.add(GEO.box, tm, [t, t * 1.2, d + t], [fx, top - t * 1.2, z]);
    b.add(GEO.box, tm, [t * 0.8, t * 0.8, d], [fx, base + wallH * 0.48, z]);
  }
  // Dikmeler ve payandalar: ön/arka.
  const bay = w / f.bays;
  for (const sz of [-1, 1]) {
    const fz = z + sz * (d / 2 + out);
    for (let i = 0; i <= f.bays; i++) b.add(GEO.box, tm, [t, wallH, t], [x - w / 2 + i * bay, base, fz]);
    // Uç aralıklarda dışa açılan payanda.
    const ang = Math.atan2(bay, wallH);
    const len = Math.hypot(bay, wallH) - 0.04;
    b.add(GEO.box, tm, [t * 0.85, len, t * 0.85], [x - w / 2 + 0.02, base + 0.02, fz], 0, 0, -ang);
    b.add(GEO.box, tm, [t * 0.85, len, t * 0.85], [x + w / 2 - 0.02, base + 0.02, fz], 0, 0, ang);
  }
  // Yan yüzler.
  const sbay = d / f.sideBays;
  for (const sx of [-1, 1]) {
    const fx = x + sx * (w / 2 + out);
    for (let i = 0; i <= f.sideBays; i++) b.add(GEO.box, tm, [t, wallH, t], [fx, base, z - d / 2 + i * sbay]);
    const ang = Math.atan2(sbay, wallH);
    const len = Math.hypot(sbay, wallH) - 0.04;
    b.add(GEO.box, tm, [t * 0.85, len, t * 0.85], [fx, base + 0.02, z + d / 2 - 0.02], 0, -ang);
    b.add(GEO.box, tm, [t * 0.85, len, t * 0.85], [fx, base + 0.02, z - d / 2 + 0.02], 0, ang);
  }
  b.assembly?.section();
}

// ---------- Çatı ----------

export interface RoofOpts {
  /** Sırt yönündeki uzunluk (saçak dahil değil) ve sırta dik yarım genişlik (duvar hattına kadar). */
  len: number;
  half: number;
  /** Duvar tepesi ve sırt yüksekliği (duvar tepesinden). */
  top: number;
  rise: number;
  /** Saçak taşması (eğim boyunca) ve uçlardan taşma. */
  over: number;
  endOver: number;
  /** Sırt yönü: x (varsayılan) ya da z. */
  ridgeZ?: boolean;
  x: number;
  z: number;
  /** Kaç kat saz (eğim boyunca). */
  rows?: number;
  mat?: Mat;
  dark?: Mat;
  /** Sırtta çapraz çubuklar (saz çatı süsü). */
  crossSticks?: boolean;
  /** Alınlık (üçgen duvar) malzemesi; null = alınlık yok. */
  gable?: Mat | null;
  /** Tek eğim (sundurma çatısı): yalnızca bu yöndeki eğim kurulur, sırt başlığı olmaz. */
  oneSide?: 1 | -1;
}

/**
 * Katmanlı saz çatı: her eğim üst üste binen kat sıralarından oluşur (her katın alt kenarı
 * gölgeli bir basamak çizer), sırtta koyu saz başlık, kütük ve çapraz çubuklar.
 */
export interface Slope {
  theta: number;
  /** Eğim boyunca uzunluk (saçak dahil) ve sırt yönündeki uzunluk (uç taşmaları dahil). */
  L: number;
  len: number;
  ridgeY: number;
  /**
   * Eğime yaslı kutu: `along` sırt boyunca konum, `slope` sırttan aşağı uzaklık, `lift` eğim
   * yüzeyinden yukarı kaldırma, `side` −1/+1 eğim. Ölçüler: sx sırt boyunca, sy kalınlık, sz eğim boyunca.
   * `tilt`: parça çatıdan bu kadar daha yatık döşenir (alt kenarı kalkık; testere dişi sıralar).
   */
  slab(mat: Mat, sx: number, sy: number, sz: number, along: number, slope: number, lift: number, side: number, tilt?: number): void;
}

export function slopeOf(b: B, o: RoofOpts): Slope {
  const theta = Math.atan2(o.rise, o.half);
  const ridgeY = o.top + o.rise;
  const uy = -Math.sin(theta);
  const ny = Math.cos(theta);
  return {
    theta,
    L: Math.hypot(o.half, o.rise) + o.over,
    len: o.len + o.endOver * 2,
    ridgeY,
    slab(mat, sx, sy, sz, along, slope, lift, side, tilt = 0) {
      const cy = ridgeY + uy * slope + ny * lift;
      const ch = Math.cos(theta) * side * slope + Math.sin(theta) * side * lift;
      const a = theta - tilt;
      if (!o.ridgeZ) b.add(GEO.box, mat, [sx, sy, sz], [o.x + along, cy, o.z + ch], 0, side * a);
      else b.add(GEO.box, mat, [sz, sy, sx], [o.x + ch, cy, o.z + along], 0, 0, -side * a);
    },
  };
}

export function thatchRoof(b: B, o: RoofOpts, seed: number): void {
  b.assembly?.section('roof', o);
  const rows = o.rows ?? 4;
  const mat = o.mat ?? M.thatch;
  const dark = o.dark ?? M.thatchDark;
  const { L, len, ridgeY, slab } = slopeOf(b, o);
  const seg = L / rows;
  // Her kat tek parça; alt kenarında koyu bir gölge şeridi ve boyları farklı saman püskülleri.
  const tufts = Math.max(4, Math.round(len / 0.13));
  const tl = len / tufts;
  let k = 0;
  for (const side of o.oneSide ? [o.oneSide] : [-1, 1]) {
    for (let i = 0; i < rows; i++) {
      // Testere dişi: her katın üst kenarı çatı yüzeyinde, alt kenarı kalkık; kaldırma birikmez.
      const s0 = i * seg;
      const last = i === rows - 1;
      const thick = last ? 0.15 : 0.11;
      const segLen = seg + (last ? 0 : 0.05);
      const tilt = Math.atan2(last ? 0.03 : 0.07, segLen);
      const at = (sl: number) => (sl - s0) * Math.tan(tilt);
      const m = i % 2 === 1 ? dark : mat;
      slab(m, len, thick, segLen, 0, s0 + segLen / 2, at(s0 + segLen / 2), side, tilt);
      slab(dark, len - 0.02, thick * 0.9, 0.05, 0, s0 + segLen - 0.02, at(s0 + segLen - 0.02) - 0.03, side, tilt);
      // Püsküller: alt kenardan farklı boylarda taşan dar saman demetleri.
      for (let c = 0; c < tufts; c++) {
        const ext = 0.025 + rnd(seed, 300 + k++) * (last ? 0.08 : 0.05);
        const along = -len / 2 + (c + 0.5) * tl;
        const sc = s0 + segLen + ext / 2 - 0.02;
        slab(m, tl * 0.92, thick * 0.55, ext + 0.04, along, sc, at(sc) + thick * 0.3, side, tilt);
      }
    }
  }
  // Sırt başlığı (45° döndürülmüş koyu saz) ve kütük.
  if (o.oneSide) {
    // Sundurma: üst kenarda kiriş
  } else if (!o.ridgeZ) {
    b.add(GEO.box, dark, [len + 0.04, 0.2, 0.2], [o.x, ridgeY - 0.1, o.z - 0.0707], 0, Math.PI / 4);
    b.add(GEO.log, M.wood, [len + 0.16, 0.11, 0.11], [o.x, ridgeY + 0.06, o.z]);
  } else {
    b.add(GEO.box, dark, [0.2, 0.2, len + 0.04], [o.x + 0.0707, ridgeY - 0.1, o.z], 0, 0, Math.PI / 4);
    b.add(GEO.log, M.wood, [len + 0.16, 0.11, 0.11], [o.x, ridgeY + 0.06, o.z], Math.PI / 2);
  }
  if (!o.oneSide && (o.crossSticks ?? true)) {
    const n = Math.max(2, Math.round(len / 0.42));
    for (let i = 0; i <= n; i++) {
      const p = -len / 2 + 0.08 + (i / n) * (len - 0.16);
      crossSticks(b, o.ridgeZ ? o.x : o.x + p, ridgeY + 0.1, o.ridgeZ ? o.z + p : o.z, !!o.ridgeZ);
    }
  }
  gableEnds(b, o);
  b.assembly?.section();
}

/** Alınlıklar: üçgen ahşap duvar, ortadaki dikme ve yatay kuşak. */
function gableEnds(b: B, o: RoofOpts): void {
  const gable = o.gable === undefined ? M.plank : o.gable;
  if (gable) {
    const along = o.len - 0.02;
    const across = o.half * 2;
    b.add(GEO.prism, gable, [along, o.rise, across], [o.x, o.top, o.z], o.ridgeZ ? Math.PI / 2 : 0);
    for (const s of [-1, 1]) {
      const gx = o.ridgeZ ? o.x : o.x + s * (along / 2 + 0.01);
      const gz = o.ridgeZ ? o.z + s * (along / 2 + 0.01) : o.z;
      b.add(GEO.box, M.timber, [0.06, o.rise * 0.92, 0.06], [gx, o.top, gz]);
      // Yatay kuşak
      b.add(GEO.box, M.timber, o.ridgeZ ? [across * 0.55, 0.05, 0.05] : [0.05, 0.05, across * 0.55], [gx, o.top + o.rise * 0.4, gz]);
    }
  }
}

/** Sırtta "X" biçiminde iki çubuk. */
function crossSticks(b: B, x: number, y: number, z: number, ridgeZ: boolean): void {
  const a = 0.62;
  const l = 0.42;
  for (const s of [-1, 1]) {
    const dy = Math.cos(a) * l * 0.5;
    const dh = Math.sin(a) * l * 0.5 * s;
    if (!ridgeZ) b.add(GEO.box, M.woodDark, [0.045, l, 0.045], [x, y - dy, z - dh], 0, s * a);
    else b.add(GEO.box, M.woodDark, [0.045, l, 0.045], [x - dh, y - dy, z], 0, 0, -s * a);
  }
}

/**
 * Ahşap pedavra çatı: her eğimde sıra sıra, eni farklı tahta pullar (sıralar şaşırtmalı,
 * aralarda yosunlu pul), koyu alt kat, sırtta iki tahtalı başlık ve uçlarda rüzgâr tahtası.
 */
export function shingleRoof(b: B, o: RoofOpts, seed: number): void {
  b.assembly?.section('roof', o);
  const mat = o.mat ?? M.shingle;
  const dark = o.dark ?? M.shingleDark;
  const { L, len, slab } = slopeOf(b, o);
  const rows = o.rows ?? Math.max(3, Math.round(L / 0.13));
  const seg = L / rows;
  // Büyük çatılarda pullar enlenir (üçgen sayısı sınırlı kalsın).
  const widen = Math.min(1.7, Math.max(1, len / 1.5));
  let k = 0;
  for (const side of o.oneSide ? [o.oneSide] : [-1, 1]) {
    slab(dark, len - 0.03, 0.04, L - 0.03, 0, L / 2, -0.03, side);
    for (let i = 0; i < rows; i++) {
      // Testere dişi: sıranın üst kenarı çatı yüzeyinde, alt kenarı ~3 cm kalkık; kaldırma birikmez.
      const s0 = i * seg;
      const tilt = Math.atan2(0.03, seg + 0.05);
      const at = (sl: number) => (sl - s0) * Math.tan(tilt);
      // Kalkık alt kenarın altında gölge çizgisi
      slab(dark, len - 0.02, 0.02, 0.03, 0, s0 + seg + 0.03, 0, side);
      let a = -len / 2;
      let first = true;
      while (a < len / 2 - 0.02) {
        let sw = (0.085 + rnd(seed, 500 + k++) * 0.065) * widen;
        if (first && i % 2 === 1) sw *= 0.5;
        first = false;
        sw = Math.min(sw, len / 2 - a);
        const ext = rnd(seed, 500 + k++) * 0.025;
        const r = rnd(seed, 500 + k++);
        const m = r < 0.045 ? M.moss : r < 0.22 ? dark : mat;
        const sl = seg + 0.05 + ext;
        slab(m, sw - 0.014, 0.028, sl, a + sw / 2, s0 + sl / 2, at(s0 + sl / 2), side, tilt);
        a += sw;
      }
    }
    // Rüzgâr tahtaları (iki uçta eğim boyunca)
    for (const e of [-1, 1]) slab(M.woodDark, 0.05, 0.08, L + 0.02, e * (len / 2 + 0.01), L / 2, -0.02, side);
  }
  // Sırt başlığı: iki tahta ve üstte ince mertek
  if (!o.oneSide) for (const side of [-1, 1]) slab(dark, len + 0.04, 0.035, 0.15, 0, 0.06, 0.035, side);
  gableEnds(b, o);
  b.assembly?.section();
}

// ---------- Kapı, pencere, baca ----------

/** Pencere: koyu çerçeve, cam, kayıt, denizlik ve iki yana açılmış kepenk. `facing`: duvarın normali. */
export function windowUnit(b: B, x: number, y: number, z: number, facing: 'x' | 'z', sign: 1 | -1, s = 1): void {
  b.assembly?.section('opening');
  const off = 0.03 * sign;
  const rot = facing === 'x' ? Math.PI / 2 : 0;
  const px = facing === 'x' ? x + off : x;
  const pz = facing === 'z' ? z + off : z;
  b.add(GEO.box, M.timber, [0.34 * s, 0.32 * s, 0.05], [px, y, pz], rot);
  b.add(GEO.box, M.window, [0.25 * s, 0.23 * s, 0.07], [px, y + 0.045 * s, pz], rot);
  b.add(GEO.box, M.timber, [0.03, 0.23 * s, 0.08], [px, y + 0.045 * s, pz], rot);
  b.add(GEO.box, M.timber, [0.25 * s, 0.03, 0.08], [px, y + 0.15 * s, pz], rot);
  // Denizlik
  const sx = facing === 'x' ? x + off * 2 : x;
  const sz = facing === 'z' ? z + off * 2 : z;
  b.add(GEO.box, M.woodDark, [0.42 * s, 0.04, 0.09], [sx, y - 0.02, sz], rot);
  // Kepenkler (duvara yaslı, açık)
  for (const side of [-1, 1]) {
    const k = side * 0.25 * s;
    const kx = facing === 'x' ? px : px + k;
    const kz = facing === 'z' ? pz : pz + k;
    b.add(GEO.box, M.plank, [0.15 * s, 0.31 * s, 0.035], [kx, y + 0.005, kz], rot);
    b.add(GEO.box, M.woodDark, [0.15 * s, 0.03, 0.045], [kx, y + 0.07 * s, kz], rot);
    b.add(GEO.box, M.woodDark, [0.15 * s, 0.03, 0.045], [kx, y + 0.24 * s, kz], rot);
  }
  b.assembly?.section();
}

/** Tahta kapı: çerçeve, tahtalar ve halka. Kapı +z yüzüne bakar. */
export function doorUnit(b: B, x: number, y: number, z: number, h = 0.62): void {
  b.assembly?.section('opening');
  b.add(GEO.box, M.timber, [0.44, h + 0.06, 0.05], [x, y, z + 0.01]);
  b.add(GEO.box, M.door, [0.34, h, 0.07], [x, y, z + 0.02]);
  for (const dx of [-0.085, 0, 0.085]) b.add(GEO.box, M.woodDark, [0.012, h - 0.04, 0.075], [x + dx, y + 0.02, z + 0.025]);
  b.add(GEO.box, M.woodDark, [0.32, 0.035, 0.08], [x, y + h * 0.25, z + 0.03]);
  b.add(GEO.box, M.woodDark, [0.32, 0.035, 0.08], [x, y + h * 0.75, z + 0.03]);
  b.add(GEO.box, M.iron, [0.04, 0.05, 0.03], [x + 0.11, y + h * 0.48, z + 0.07]);
  b.assembly?.section();
}

/** Taş baca: kaydırılmış taş sıraları ve başlık. Duman noktasını ekler. */
export function stoneChimney(b: B, x: number, z: number, from: number, to: number, seed: number, s = 0.3): void {
  b.assembly?.section('chimney');
  const course = 0.16;
  const n = Math.max(2, Math.round((to - from) / course));
  const ch = (to - from) / n;
  for (let i = 0; i < n; i++) {
    const jx = (rnd(seed, 40 + i) - 0.5) * 0.03;
    const jz = (rnd(seed, 60 + i) - 0.5) * 0.03;
    b.add(GEO.box, i % 2 ? M.stone : M.stoneDark, [s + 0.02 - (i % 2) * 0.03, ch * 0.96, s + 0.02 - ((i + 1) % 2) * 0.03], [x + jx, from + i * ch, z + jz]);
  }
  b.add(GEO.box, M.stoneDark, [s + 0.1, 0.06, s + 0.1], [x, to, z]);
  b.add(GEO.box, M.charred, [s * 0.55, 0.02, s * 0.55], [x, to + 0.06, z]);
  b.addSmoke(x, to + 0.15, z);
  b.assembly?.section();
}

// ---------- Sundurma ----------

/**
 * Ön girişte saz çatılı sundurma: taş zemin, basamaklar, iki dikme ve küçük beşik çatı
 * (sırtı duvara dik). `wallZ`: ön duvarın z'si.
 */
export function porch(b: B, x: number, wallZ: number, base: number, seed: number): void {
  b.assembly?.section('foundation');
  const depth = 0.44;
  const width = 0.74;
  const postH = 0.84;
  b.add(GEO.box, M.stone, [width + 0.06, base, depth], [x, 0, wallZ + depth / 2]);
  // Basamaklar
  b.add(GEO.box, M.stoneDark, [0.56, base * 0.62, 0.17], [x, 0, wallZ + depth + 0.085]);
  b.add(GEO.box, M.stone, [0.56, base * 0.3, 0.16], [x, 0, wallZ + depth + 0.25]);
  b.assembly?.section('frame');
  // Dikmeler ve kirişler
  for (const s of [-1, 1]) {
    b.add(GEO.box, M.timber, [0.08, postH, 0.08], [x + s * (width / 2 - 0.04), base, wallZ + depth - 0.05]);
    b.add(GEO.box, M.timber, [0.06, 0.06, depth], [x + s * (width / 2 - 0.04), base + postH - 0.06, wallZ + depth / 2]);
    // Korkuluk
    b.add(GEO.box, M.wood, [0.05, 0.05, depth - 0.1], [x + s * (width / 2 - 0.04), base + 0.36, wallZ + depth / 2 - 0.02]);
  }
  b.add(GEO.box, M.timber, [width, 0.07, 0.08], [x, base + postH - 0.07, wallZ + depth - 0.05]);
  b.assembly?.section();
  thatchRoof(
    b,
    {
      len: depth + 0.2,
      half: width / 2,
      top: base + postH,
      rise: 0.42,
      over: 0.14,
      endOver: 0.08,
      ridgeZ: true,
      x,
      z: wallZ + depth / 2 - 0.02,
      rows: 2,
      crossSticks: true,
    },
    seed + 5,
  );
}

// ---------- Çevre eşyaları ----------

/** Odun yığını: kütükler x boyunca (kesik uçları +x'e bakar), piramit dizilim. */
export function woodStack(b: B, x: number, z: number, cols: number, rows: number, len = 0.46): void {
  b.assembly?.section('prop');
  const r = 0.085;
  for (let row = 0; row < rows; row++) {
    const n = cols - row;
    for (let i = 0; i < n; i++) {
      const pz = z + (i - (n - 1) / 2) * r * 2;
      const py = row * r * 1.72;
      b.add(GEO.log, M.wood, [len, r * 2, r * 2], [x, py, pz]);
      b.add(GEO.cyl6, M.lumber, [r * 1.7, 0.012, r * 1.7], [x + len / 2 + 0.004, py + r, pz], 0, 0, -Math.PI / 2);
    }
  }
  b.assembly?.section();
}

export function barrelProp(b: B, x: number, z: number, s = 0.3): void {
  b.assembly?.section('prop');
  b.add(GEO.cyl, M.barrel, [s, s * 1.3, s], [x, 0, z]);
  b.add(GEO.cyl, M.barrel, [s * 1.08, s * 0.7, s * 1.08], [x, s * 0.3, z]);
  b.add(GEO.cyl, M.iron, [s * 1.1, 0.03, s * 1.1], [x, s * 0.22, z]);
  b.add(GEO.cyl, M.iron, [s * 1.1, 0.03, s * 1.1], [x, s * 1.05, z]);
  b.add(GEO.cyl, M.woodDark, [s * 0.92, 0.02, s * 0.92], [x, s * 1.3, z]);
  b.assembly?.section();
}

/** Tahta bank (uzun kenarı z boyunca ya da x boyunca) ve üstünde kova. */
export function benchProp(b: B, x: number, z: number, alongZ: boolean, bucket = true): void {
  b.assembly?.section('prop');
  const lx = alongZ ? 0.16 : 0.5;
  const lz = alongZ ? 0.5 : 0.16;
  b.add(GEO.box, M.plank, [lx, 0.045, lz], [x, 0.2, z]);
  for (const s of [-1, 1]) {
    const ox = alongZ ? 0 : s * 0.19;
    const oz = alongZ ? s * 0.19 : 0;
    b.add(GEO.box, M.woodDark, [alongZ ? 0.12 : 0.05, 0.2, alongZ ? 0.05 : 0.12], [x + ox, 0, z + oz]);
  }
  if (bucket) {
    const bx = x + (alongZ ? 0 : 0.1);
    const bz = z + (alongZ ? 0.1 : 0);
    b.add(GEO.cyl, M.wood, [0.13, 0.11, 0.13], [bx, 0.245, bz]);
    b.add(GEO.cyl, M.iron, [0.14, 0.02, 0.14], [bx, 0.33, bz]);
    b.add(GEO.cyl, M.water, [0.1, 0.01, 0.1], [bx, 0.345, bz]);
  }
  b.assembly?.section();
}

/** Kapıdan uzanan düz basamak taşları. */
export function steppingStones(b: B, x: number, z: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const jx = (rnd(seed, 80 + i) - 0.5) * 0.16;
    const s = 0.14 + rnd(seed, 90 + i) * 0.07;
    b.add(GEO.cyl6, rnd(seed, 95 + i) > 0.5 ? M.stone : M.stoneDark, [s, 0.03, s * 0.85], [x + jx, 0, z + i * 0.2], rnd(seed, 99 + i) * 3);
  }
}

// ---------- Duvar türleri ----------

/** Dikey tahta kaplama (her tahta ayrı tonda), köşe dikmeleri, taban ve tepe kirişi. */
export function boardWalls(b: B, o: Body, seed: number, board: Mat = M.plank): void {
  b.assembly?.section('wall');
  const { x, z, w, d, base, wallH } = o;
  b.add(GEO.box, M.woodDark, [w - 0.03, wallH, d - 0.03], [x, base, z]);
  const bw = 0.13;
  let k = 0;
  const run = (len: number, place: (c: number, step: number, h: number) => void) => {
    const n = Math.max(2, Math.round(len / bw));
    const step = len / n;
    for (let i = 0; i < n; i++) place(-len / 2 + (i + 0.5) * step, step - 0.014, wallH - 0.01 - rnd(seed, 700 + k++) * 0.03);
  };
  for (const s of [-1, 1]) {
    run(w, (c, sw, h) => b.add(GEO.box, board, [sw, h, 0.03], [x + c, base, z + s * (d / 2 - 0.005)]));
    run(d, (c, sw, h) => b.add(GEO.box, board, [0.03, h, sw], [x + s * (w / 2 - 0.005), base, z + c]));
  }
  b.assembly?.section('frame');
  const t = 0.075;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(GEO.box, M.timber, [t, wallH + 0.02, t], [x + sx * w / 2, base, z + sz * d / 2]);
  for (const y of [base, base + wallH - t]) {
    for (const s of [-1, 1]) {
      b.add(GEO.box, M.timber, [w + t, t, 0.05], [x, y, z + s * (d / 2 + 0.012)]);
      b.add(GEO.box, M.timber, [0.05, t, d + t], [x + s * (w / 2 + 0.012), y, z]);
    }
  }
  b.assembly?.section();
}

/** Kütük duvar: köşelerde birbirine geçen yatay kütükler, taşan uçlarda kesik yüz. */
export function logWalls(b: B, o: Body, mat: Mat = M.wood): number {
  b.assembly?.section('wall');
  const { x, z, w, d, base, wallH } = o;
  const r = 0.068;
  const ch = r * 1.75;
  const courses = Math.max(3, Math.round(wallH / ch));
  b.add(GEO.box, M.woodDark, [w - 0.06, courses * ch, d - 0.06], [x, base, z]);
  const over = 0.1;
  for (let c = 0; c < courses; c++) {
    const y = base + c * ch;
    const ys = y + ch / 2;
    for (const s of [-1, 1]) {
      // Ön/arka kütükler (x boyunca) ve yan kütükler (z boyunca, yarım sıra kaydırılmış)
      b.add(GEO.log, mat, [w + over * 2, r * 2, r * 2], [x, y, z + s * (d / 2 - r * 0.6)]);
      for (const e of [-1, 1]) b.add(GEO.cyl6, M.lumber, [r * 1.7, 0.012, r * 1.7], [x + e * (w / 2 + over), y + r, z + s * (d / 2 - r * 0.6)], 0, 0, -e * Math.PI / 2);
      // Son sıranın yan kütükleri çatıdan taşardı; konmaz.
      if (c === courses - 1) continue;
      b.add(GEO.log, mat, [d + over * 2, r * 2, r * 2], [x + s * (w / 2 - r * 0.6), ys, z], Math.PI / 2);
      for (const e of [-1, 1]) b.add(GEO.cyl6, M.lumber, [r * 1.7, 0.012, r * 1.7], [x + s * (w / 2 - r * 0.6), ys + r, z + e * (d / 2 + over)], 0, e * Math.PI / 2);
    }
  }
  b.assembly?.section();
  return base + courses * ch;
}

/** Örgü ve sıva (çit örgüsü üstüne kil): açık sıva, köşe dikmeleri, altta çamur lekesi. */
export function wattleWalls(b: B, o: Body, wall: Mat = M.plasterWarm): void {
  b.assembly?.section('wall');
  const { x, z, w, d, base, wallH } = o;
  b.add(GEO.box, wall, [w, wallH, d], [x, base, z]);
  b.add(GEO.box, M.clay, [w + 0.02, 0.1, d + 0.02], [x, base, z]);
  b.assembly?.section('frame');
  const t = 0.075;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(GEO.cyl6, M.woodDark, [t, wallH + 0.04, t], [x + sx * w / 2, base, z + sz * d / 2]);
  for (const s of [-1, 1]) {
    b.add(GEO.box, M.timber, [w + t, 0.06, 0.06], [x, base + wallH - 0.06, z + s * (d / 2 + 0.01)]);
    b.add(GEO.box, M.timber, [0.06, 0.06, d + t], [x + s * (w / 2 + 0.01), base + wallH - 0.06, z]);
  }
  b.assembly?.section();
}

// ---------- Küçük yardımcılar ----------

type V3 = [number, number, number];

/** İki nokta arasında çubuk (kiriş, ip, direk). `geo` y ekseni boyunca 0..1 uzanmalı (kutu, silindir). */
export function stick(b: B, mat: Mat, t: number, p0: V3, p1: V3, geo: THREE.BufferGeometry = GEO.box): void {
  const dx = p1[0] - p0[0];
  const dy = p1[1] - p0[1];
  const dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const h = Math.hypot(dx, dz);
  b.add(geo, mat, [t, len, t], p0, h < 1e-6 ? 0 : Math.atan2(dz, -dx), 0, Math.atan2(h, dy));
}

/** Yerel (döndürülmüş) koordinatı modele çevirir: `rot` y ekseni etrafında. */
function frame(x: number, z: number, rot: number) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return (lx: number, ly: number, lz: number): V3 => [x + lx * c + lz * s, ly, z - lx * s + lz * c];
}

// ---------- Eşyalar ----------

/** Tahta sandık: kenar çıtaları ve kuşaklar. */
export function crateProp(b: B, x: number, z: number, s = 0.36, y = 0, rot = 0): void {
  b.assembly?.section('prop');
  const P = frame(x, z, rot);
  b.add(GEO.box, M.crate, [s, s * 0.92, s], [x, y, z], rot);
  for (const yy of [y, y + s * 0.92 - 0.04]) b.add(GEO.box, M.woodDark, [s + 0.02, 0.04, s + 0.02], [x, yy, z], rot);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) b.add(GEO.box, M.woodDark, [0.035, s * 0.92, 0.035], P((sx * s) / 2, y, (sz * s) / 2), rot);
  b.add(GEO.box, M.woodDark, [s * 0.95, 0.03, 0.03], P(0, y + s * 0.46, s / 2 + 0.005), rot);
  b.assembly?.section();
}

/** Çuval: şişkin gövde, boğaz ve bağ. */
export function sackProp(b: B, x: number, z: number, s = 0.22, rot = 0, y = 0, mat: Mat = M.burlap): void {
  b.assembly?.section('prop');
  b.add(GEO.dodeca, mat, [s * 1.1, s * 0.82, s * 0.85], [x, y, z], rot);
  b.add(GEO.dodeca, mat, [s * 0.5, s * 0.22, s * 0.42], [x + Math.cos(rot) * s * 0.12, y + s * 0.72, z - Math.sin(rot) * s * 0.12], rot);
  b.add(GEO.box, M.rope, [s * 0.3, 0.02, s * 0.3], [x + Math.cos(rot) * s * 0.12, y + s * 0.74, z - Math.sin(rot) * s * 0.12], rot);
  b.assembly?.section();
}

/** Hasır sepet; `fill` verilirse ağzına kadar dolu. */
export function basketProp(b: B, x: number, z: number, s = 0.24, fill: Mat | null = null, y = 0): void {
  b.assembly?.section('prop');
  b.add(GEO.cyl, M.wicker, [s * 0.82, s * 0.5, s * 0.82], [x, y, z]);
  b.add(GEO.cyl, M.wicker, [s, s * 0.08, s], [x, y + s * 0.42, z]);
  b.add(GEO.cyl, M.woodDark, [s * 1.04, 0.022, s * 1.04], [x, y + s * 0.5, z]);
  if (fill) b.add(GEO.dome, fill, [s * 0.86, s * 0.42, s * 0.86], [x, y + s * 0.45, z]);
  b.assembly?.section();
}

/** Kesme kütüğü ve üstüne saplanmış balta. */
export function chopBlock(b: B, x: number, z: number, axe = true, s = 0.34): void {
  b.add(GEO.cyl, M.woodDark, [s, s * 0.72, s], [x, 0, z]);
  b.add(GEO.cyl, M.lumber, [s * 0.92, 0.015, s * 0.92], [x, s * 0.72, z]);
  if (!axe) return;
  const top = s * 0.72;
  b.add(GEO.box, M.iron, [0.035, 0.1, 0.14], [x + 0.02, top - 0.05, z], 0.4);
  stick(b, M.woodDark, 0.03, [x + 0.02, top + 0.03, z], [x + 0.2, top + 0.33, z + 0.12]);
}

/** Testere tezgâhı (çapraz ayaklar) ve üstünde kütük ile testere. */
export function sawhorse(b: B, x: number, z: number, rot = 0, log = true): void {
  b.assembly?.section('prop');
  const P = frame(x, z, rot);
  for (const e of [-0.24, 0.24]) {
    for (const s of [-1, 1]) stick(b, M.woodDark, 0.035, P(e, 0, s * 0.13), P(e, 0.34, -s * 0.03));
  }
  stick(b, M.wood, 0.05, P(-0.3, 0.3, 0), P(0.3, 0.3, 0));
  if (log) {
    b.add(GEO.log, M.wood, [0.85, 0.15, 0.15], P(0, 0.31, 0), rot);
    b.add(GEO.box, M.iron, [0.02, 0.1, 0.28], P(0.1, 0.4, 0.02), rot + 0.15);
    b.add(GEO.box, M.woodDark, [0.03, 0.08, 0.05], P(0.1, 0.43, 0.18), rot + 0.15);
  }
  b.assembly?.section();
}

/** Bileği taşı: tahta sehpa, dik taş teker ve kol. */
export function grindstone(b: B, x: number, z: number, rot = 0): void {
  const P = frame(x, z, rot);
  for (const s of [-1, 1]) for (const e of [-1, 1]) stick(b, M.woodDark, 0.035, P(e * 0.16, 0, s * 0.1), P(e * 0.12, 0.24, s * 0.07));
  b.add(GEO.box, M.wood, [0.36, 0.04, 0.2], P(0, 0.24, 0), rot);
  b.add(GEO.cyl, M.stone, [0.28, 0.06, 0.28], P(0, 0.42, 0), rot, 0, Math.PI / 2);
  b.add(GEO.box, M.woodDark, [0.04, 0.2, 0.04], P(-0.12, 0.27, 0.06), rot);
}

/** El arabası: tekne, tekerlek, saplar; `load` verilirse içinde yük. */
export function wheelbarrow(b: B, x: number, z: number, rot = 0, load: Mat | null = null): void {
  b.assembly?.section('prop');
  const P = frame(x, z, rot);
  b.add(GEO.box, M.plank, [0.3, 0.035, 0.4], P(0, 0.2, 0), rot);
  for (const s of [-1, 1]) {
    b.add(GEO.box, M.plank, [0.03, 0.13, 0.42], P(s * 0.15, 0.2, 0), rot);
    stick(b, M.woodDark, 0.03, P(s * 0.12, 0.2, -0.05), P(s * 0.15, 0.27, -0.48));
    stick(b, M.woodDark, 0.03, P(s * 0.1, 0, -0.14), P(s * 0.11, 0.21, -0.12));
  }
  b.add(GEO.box, M.plank, [0.3, 0.13, 0.03], P(0, 0.2, 0.2), rot);
  b.add(GEO.box, M.plank, [0.3, 0.1, 0.03], P(0, 0.2, -0.2), rot);
  b.add(GEO.cyl, M.woodDark, [0.24, 0.04, 0.24], P(0, 0.12, 0.27), rot, 0, Math.PI / 2);
  b.add(GEO.cyl, M.iron, [0.26, 0.025, 0.26], P(0, 0.12, 0.27), rot, 0, Math.PI / 2);
  if (load) b.add(GEO.dome, load, [0.26, 0.2, 0.34], P(0, 0.31, 0), rot);
  b.assembly?.section();
}

/** Kesme taş yığını: kat kat, her taş biraz kaymış. */
export function stoneBlocks(b: B, x: number, z: number, cols: number, rows: number, layers: number, seed: number, s = 0.22): void {
  b.assembly?.section('prop');
  let k = 0;
  for (let l = 0; l < layers; l++) {
    const nc = cols - l;
    const nr = rows - l;
    for (let i = 0; i < nc; i++) {
      for (let j = 0; j < nr; j++) {
        const jx = (rnd(seed, 900 + k++) - 0.5) * 0.03;
        const jz = (rnd(seed, 900 + k++) - 0.5) * 0.03;
        const m = rnd(seed, 900 + k++) > 0.5 ? M.stone : M.rock;
        b.add(GEO.box, m, [s * 1.3 - 0.02, s * 0.7, s - 0.02], [x + (i - (nc - 1) / 2) * s * 1.3 + jx, l * s * 0.7, z + (j - (nr - 1) / 2) * s + jz], (rnd(seed, 900 + k++) - 0.5) * 0.12);
      }
    }
  }
  b.assembly?.section();
}

/** Dağınık moloz taşlar. */
export function rubble(b: B, x: number, z: number, n: number, spread: number, seed: number, s = 0.12): void {
  for (let i = 0; i < n; i++) {
    const a = rnd(seed, 960 + i) * Math.PI * 2;
    const r = Math.sqrt(rnd(seed, 980 + i)) * spread;
    const ss = s * (0.5 + rnd(seed, 1000 + i));
    b.add(GEO.dodeca, rnd(seed, 1020 + i) > 0.5 ? M.rock : M.rockDark, [ss, ss * 0.7, ss], [x + Math.cos(a) * r, -ss * 0.12, z + Math.sin(a) * r], a);
  }
}

/** Kaba çit: biraz eğik kazıklar, sarkık iki sıra kuşak. `pts`: köşe noktaları (x, z). */
export function railFence(b: B, pts: readonly [number, number][], seed: number, h = 0.42, step = 0.62): void {
  let k = 0;
  for (let p = 0; p < pts.length - 1; p++) {
    const [x0, z0] = pts[p]!;
    const [x1, z1] = pts[p + 1]!;
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / step));
    const tops: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const px = x0 + (x1 - x0) * t;
      const pz = z0 + (z1 - z0) * t;
      const ph = h * (0.92 + rnd(seed, 1100 + k++) * 0.16);
      const lx = (rnd(seed, 1100 + k++) - 0.5) * 0.06;
      const lz = (rnd(seed, 1100 + k++) - 0.5) * 0.06;
      if (i > 0 || p === 0) stick(b, M.woodDark, 0.065, [px, -0.02, pz], [px + lx, ph, pz + lz], GEO.cyl6);
      tops.push([px + lx * 0.5, ph, pz + lz * 0.5]);
    }
    for (let i = 0; i < n; i++) {
      const a = tops[i]!;
      const c = tops[i + 1]!;
      for (const f of [0.45, 0.85]) {
        const sag = rnd(seed, 1100 + k++) * 0.03;
        stick(b, M.wood, 0.04, [a[0], a[1] * f, a[2]], [c[0], c[1] * f - sag, c[2]]);
      }
    }
  }
}

/** Kuru taş duvar: koyu çekirdek, yüzlerde düzensiz taşlar ve üstte başlık taşları. Duvar x ya da z boyunca. */
export function stoneWall(b: B, x0: number, z0: number, x1: number, z1: number, h: number, seed: number): void {
  const alongX = Math.abs(x1 - x0) >= Math.abs(z1 - z0);
  const len = alongX ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const t = 0.24;
  b.add(GEO.box, M.stoneDark, alongX ? [len, h, t] : [t, h, len], [cx, 0, cz]);
  let k = 0;
  let s = -len / 2;
  while (s < len / 2 - 0.03) {
    const sw = Math.min(0.14 + rnd(seed, 1200 + k++) * 0.14, len / 2 - s);
    const sh = 0.1 + rnd(seed, 1200 + k++) * 0.06;
    const m = rnd(seed, 1200 + k++) > 0.5 ? M.stone : M.rock;
    const c = s + sw / 2;
    b.add(GEO.box, m, alongX ? [sw - 0.02, sh, t + 0.05] : [t + 0.05, sh, sw - 0.02], alongX ? [cx + c, h - sh * 0.6, cz] : [cx, h - sh * 0.6, cz + c], (rnd(seed, 1200 + k++) - 0.5) * 0.1);
    b.add(GEO.box, m, alongX ? [sw - 0.03, h * 0.5, t + 0.03] : [t + 0.03, h * 0.5, sw - 0.03], alongX ? [cx + c + 0.04, 0.04, cz] : [cx, 0.04, cz + c + 0.04]);
    s += sw;
  }
}

/** Ocak: taş halka, kül, çapraz odunlar; `lit` ise köz ve duman. */
export function campfire(b: B, x: number, z: number, seed: number, lit = true, s = 1): void {
  const n = 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(seed, 1300 + i) * 0.3;
    const ss = (0.09 + rnd(seed, 1310 + i) * 0.05) * s;
    b.add(GEO.dodeca, rnd(seed, 1320 + i) > 0.4 ? M.stone : M.stoneDark, [ss * 1.3, ss, ss], [x + Math.cos(a) * 0.2 * s, -0.01, z + Math.sin(a) * 0.2 * s], a);
  }
  b.add(GEO.cyl, M.charred, [0.34 * s, 0.02, 0.34 * s], [x, 0, z]);
  for (let i = 0; i < 3; i++) {
    const a = i * 2.1 + seed;
    stick(b, M.woodDark, 0.045 * s, [x + Math.cos(a) * 0.14 * s, 0.01, z + Math.sin(a) * 0.14 * s], [x - Math.cos(a) * 0.02, 0.12 * s, z - Math.sin(a) * 0.02], GEO.cyl6);
  }
  if (lit) {
    b.add(GEO.dodeca, M.glow, [0.13 * s, 0.07 * s, 0.13 * s], [x, 0.01, z]);
    b.addSmoke(x, 0.3, z);
  }
}

/** Üç ayaklı sacayak ve asılı kazan. */
export function cookTripod(b: B, x: number, z: number): void {
  const top: V3 = [x, 0.58, z];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    stick(b, M.woodDark, 0.03, [x + Math.cos(a) * 0.24, 0, z + Math.sin(a) * 0.24], [x - Math.cos(a) * 0.03, 0.64, z - Math.sin(a) * 0.03]);
  }
  stick(b, M.iron, 0.012, [x, 0.3, z], top);
  b.add(GEO.cyl, M.iron, [0.17, 0.12, 0.17], [x, 0.19, z]);
  b.add(GEO.cyl, M.charred, [0.13, 0.01, 0.13], [x, 0.31, z]);
}

/** Oturak kütük (kesik uçlu). */
export function logSeat(b: B, x: number, z: number, rot: number, len = 0.5, r = 0.075): void {
  const P = frame(x, z, rot);
  b.add(GEO.log, M.wood, [len, r * 2, r * 2], [x, 0, z], rot);
  for (const e of [-1, 1]) b.add(GEO.cyl6, M.lumber, [r * 1.7, 0.012, r * 1.7], P((e * len) / 2, r, 0), rot, 0, -e * Math.PI / 2);
}

/** Rulo yatak (iki bağlı). */
export function bedroll(b: B, x: number, z: number, rot: number, mat: Mat = M.canvasBlue): void {
  const P = frame(x, z, rot);
  b.add(GEO.log, mat, [0.46, 0.12, 0.12], [x, 0, z], rot);
  for (const e of [-0.13, 0.13]) b.add(GEO.cyl6, M.leather, [0.13, 0.025, 0.13], P(e, 0.06, 0), rot, 0, Math.PI / 2);
}

/** Kurutma sehpası: iki dikme, kiriş ve üstünden sarkan şeyler (ot demeti, balık, et). */
export function dryingRack(b: B, x: number, z: number, rot: number, w: number, hang: Mat, n: number, seed: number, piece: V3 = [0.06, 0.18, 0.04]): void {
  b.assembly?.section('prop');
  const P = frame(x, z, rot);
  const h = 0.72;
  for (const e of [-1, 1]) {
    stick(b, M.woodDark, 0.045, P((e * w) / 2, 0, -0.08), P((e * w) / 2, h, 0));
    stick(b, M.woodDark, 0.045, P((e * w) / 2, 0, 0.08), P((e * w) / 2, h, 0));
  }
  stick(b, M.wood, 0.04, P(-w / 2 - 0.05, h - 0.02, 0), P(w / 2 + 0.05, h - 0.02, 0));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    const ph = piece[1] * (0.8 + rnd(seed, 1400 + i) * 0.4);
    b.add(GEO.box, hang, [piece[0], ph, piece[2]], P(t * (w - 0.08), h - 0.04 - ph, 0), rot + (rnd(seed, 1420 + i) - 0.5) * 0.6);
  }
  b.assembly?.section();
}

/** Fidan (iğne yapraklı ya da yapraklı) — fidanlık ve bahçe için. */
export function sapling(b: B, x: number, z: number, s: number, conifer: boolean, leaves: Mat): void {
  b.add(GEO.cyl6, M.woodDark, [0.04 * s, 0.25 * s, 0.04 * s], [x, 0, z]);
  if (conifer) {
    b.add(GEO.cone, leaves, [0.3 * s, 0.4 * s, 0.3 * s], [x, 0.12 * s, z]);
    b.add(GEO.cone, leaves, [0.22 * s, 0.32 * s, 0.22 * s], [x, 0.3 * s, z]);
  } else {
    b.add(GEO.ico, leaves, [0.3 * s, 0.28 * s, 0.3 * s], [x, 0.2 * s, z]);
  }
}

// ---------- Binalar ----------

/**
 * Ahşap ev (3×2, uzun kenar x boyunca, giriş +z'de). Görsel paketindeki house.png referans alındı:
 * taş temel, payandalı iskelet, katmanlı saz çatı ve sırt çubukları, saz çatılı sundurma,
 * pancurlu pencereler, taş baca, odun yığını, fıçı ve kovalı bank. Ayrıntılar binaya göre değişir.
 */
export function woodenHouse(b: B, seed: number): void {
  const body: Body = { x: 0.08, z: -0.3, w: 2.05, d: 1.16, base: 0.22, wallH: 0.94 };
  const front = body.z + body.d / 2;
  const top = body.base + body.wallH;
  stoneBase(b, body, seed);
  timberWalls(b, body, { bays: 4, sideBays: 2, wall: rnd(seed, 1) > 0.5 ? M.plaster : M.plasterWarm });
  thatchRoof(b, { len: body.w, half: body.d / 2, top, rise: 0.8, over: 0.24, endOver: 0.18, x: body.x, z: body.z, rows: 4 }, seed);
  // Giriş: sundurma ve kapı (sol tarafta)
  const px = body.x - 0.5;
  porch(b, px, front, body.base, seed);
  doorUnit(b, px, body.base, front);
  // Pencereler
  const wy = body.base + 0.34;
  windowUnit(b, body.x + 0.52, wy, front, 'z', 1);
  windowUnit(b, body.x + body.w / 2, wy, body.z, 'x', 1);
  windowUnit(b, body.x - body.w / 2, wy, body.z, 'x', -1);
  windowUnit(b, body.x - 0.3, wy, body.z - body.d / 2, 'z', -1);
  windowUnit(b, body.x + 0.55, wy, body.z - body.d / 2, 'z', -1);
  // Baca: arka eğimde, sağda ya da solda
  const cx = body.x + (rnd(seed, 2) > 0.45 ? 0.58 : -0.62);
  stoneChimney(b, cx, body.z - 0.3, 0.2, top + 0.8 + 0.3, seed);
  // Çevre: sağ yanda odun yığını, solda fıçı, önde kovalı bank
  woodStack(b, 1.3, front - 0.18, 4, 2 + Math.floor(rnd(seed, 3) * 2), 0.36);
  barrelProp(b, -1.27, front + 0.25, 0.28);
  if (rnd(seed, 4) > 0.4) barrelProp(b, -1.32, front - 0.08, 0.24);
  if (rnd(seed, 5) > 0.25) benchProp(b, body.x + 0.55, front + 0.24, false);
}

// ---------- Kasaba kademesi ortak parçaları (2. kademe) ----------

/**
 * Kesme taş duvar (ashlar): düzgün taş gövde, köşelerde şaşırtmalı köşe taşları (quoin),
 * tepe silmesi ve yüzlerde hafif kabartmalı taş blokları.
 */
export function ashlarWalls(b: B, o: Body, seed: number, wall: Mat = M.stone, trim: Mat = M.stoneDark): void {
  b.assembly?.section('wall');
  const { x, z, w, d, base, wallH } = o;
  b.add(GEO.box, wall, [w, wallH, d], [x, base, z]);
  // Köşe taşları (dört köşede şaşırtmalı)
  const courses = Math.max(2, Math.round(wallH / 0.24));
  const ch = wallH / courses;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let i = 0; i < courses; i++) {
        const longX = i % 2 === 0;
        const qw = longX ? 0.16 : 0.1;
        const qd = longX ? 0.1 : 0.16;
        const qx = x + sx * (w / 2 - qw / 2 + 0.025);
        const qz = z + sz * (d / 2 - qd / 2 + 0.025);
        b.add(GEO.box, i % 2 ? trim : M.rock, [qw, ch * 0.88, qd], [qx, base + i * ch + ch * 0.05, qz]);
      }
    }
  }
  // Üst taş silme ve yüzlerde birkaç düzensiz kesme taş kabartması
  b.add(GEO.box, trim, [w + 0.06, 0.055, d + 0.06], [x, base + wallH - 0.04, z]);
  let k = 0;
  for (const sz of [-1, 1]) {
    const n = Math.max(2, Math.floor(w / 0.65));
    for (let i = 0; i < n; i++) {
      const bx = x - w / 2 + 0.26 + ((i + 0.5) / n) * (w - 0.52);
      const by = base + 0.14 + rnd(seed, 1700 + k++) * Math.max(0.05, wallH - 0.34);
      b.add(GEO.box, rnd(seed, 1700 + k++) > 0.5 ? trim : M.rock, [0.22, 0.11, 0.03], [bx, by, z + sz * (d / 2 + 0.01)]);
    }
  }
  for (const sx of [-1, 1]) {
    const n = Math.max(2, Math.floor(d / 0.65));
    for (let i = 0; i < n; i++) {
      const bz = z - d / 2 + 0.26 + ((i + 0.5) / n) * (d - 0.52);
      const by = base + 0.14 + rnd(seed, 1750 + k++) * Math.max(0.05, wallH - 0.34);
      b.add(GEO.box, rnd(seed, 1750 + k++) > 0.5 ? trim : M.rock, [0.03, 0.11, 0.22], [x + sx * (w / 2 + 0.01), by, bz]);
    }
  }
  b.assembly?.section();
}

/** Kiremit çatı: pedavra dizilimini pişmiş toprak kiremit tonlarıyla kurar. */
export function tileRoof(b: B, o: RoofOpts, seed: number): void {
  shingleRoof(b, { ...o, mat: o.mat ?? M.roofTile, dark: o.dark ?? M.roofTileDark }, seed);
}

/**
 * Kemerli taş pencere: taş çerçeve, üst kemer başlığı, cam, denizlik; `stained` ise renkli vitray parçaları.
 */
export function archWindow(b: B, x: number, y: number, z: number, facing: 'x' | 'z', sign: 1 | -1, s = 1, stained = false): void {
  b.assembly?.section('opening');
  const off = 0.03 * sign;
  const rot = facing === 'x' ? Math.PI / 2 : 0;
  const px = facing === 'x' ? x + off : x;
  const pz = facing === 'z' ? z + off : z;
  const w = 0.3 * s;
  const h = 0.44 * s;
  b.add(GEO.box, M.stoneDark, [w + 0.08 * s, h, 0.05], [px, y, pz], rot);
  b.add(GEO.box, M.stone, [w * 0.72, 0.07 * s, 0.06], [px, y + h, pz], rot);
  b.add(GEO.box, M.window, [w, h - 0.04 * s, 0.065], [px, y + 0.02 * s, pz], rot);
  b.add(GEO.box, M.stoneDark, [0.028 * s, h - 0.04 * s, 0.075], [px, y + 0.02 * s, pz], rot);
  b.add(GEO.box, M.stoneDark, [w, 0.028 * s, 0.075], [px, y + h * 0.52, pz], rot);
  const sx = facing === 'x' ? x + off * 1.8 : x;
  const sz = facing === 'z' ? z + off * 1.8 : z;
  b.add(GEO.box, M.stone, [w + 0.14 * s, 0.045, 0.09], [sx, y - 0.03, sz], rot);
  if (stained) {
    b.add(GEO.box, M.cheese, [w * 0.42, h * 0.22, 0.078], [px, y + h * 0.64, pz], rot);
    b.add(GEO.box, M.canvasBlue, [w * 0.42, h * 0.24, 0.078], [px, y + h * 0.24, pz], rot);
  }
  b.assembly?.section();
}
