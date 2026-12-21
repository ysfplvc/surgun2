import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Low-poly model takımı (GDD 19, M7).
 *
 * Tüm modeller kodla, basit geometrilerden kurulur; dışarıdan dosya inmez.
 * Geometriler "düz gölgeli" (her yüzün kendi normali) olduğundan köşeli low-poly görünüm verir.
 * Bir binanın parçaları malzemeye göre birleştirilir: bina başına birkaç çizim çağrısı kalır.
 *
 * Paylaşılan gölgelendirici eklentileri:
 *  - kar: yukarı bakan yüzler kışın beyazlaşır (çatılar, kayalar, iğne yapraklılar);
 *  - rüzgâr: ağaç ve ot tepeleri hafifçe sallanır.
 */

import type { Assembly } from './assembly';
import { SURFACE, VERTEX_COLOR_MATERIAL } from './materials';
export { shared, SNOW_COLOR, patchMaterial, lambert, VERTEX_COLOR_MATERIAL, type MaterialOptions } from './materials';

// ---------- Geometriler ----------

/** İndekssiz, düz normalli kopya (low-poly görünüm ve güvenli birleştirme için). */
export function faceted(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('normal');
  g.computeVertexNormals();
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 2), 2));
  return g;
}

function baseAt0(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  geo.computeBoundingBox();
  geo.translate(0, -geo.boundingBox!.min.y, 0);
  return faceted(geo);
}

/**
 * Üçgen prizma (beşik çatı): x boyunca sırt, taban y=0'da, 1×1×1 kutuya sığar.
 */
function makePrism(): THREE.BufferGeometry {
  const a = [-0.5, 0, -0.5];
  const b = [0.5, 0, -0.5];
  const c = [0.5, 0, 0.5];
  const d = [-0.5, 0, 0.5];
  const e = [-0.5, 1, 0];
  const f = [0.5, 1, 0];
  const tris = [
    // eğimli yüzler
    ...d, ...c, ...f, ...d, ...f, ...e,
    ...b, ...a, ...e, ...b, ...e, ...f,
    // alınlıklar
    ...a, ...d, ...e,
    ...c, ...b, ...f,
    // taban
    ...a, ...b, ...c, ...a, ...c, ...d,
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(tris, 3));
  return faceted(g);
}

export const GEO = {
  box: baseAt0(new THREE.BoxGeometry(1, 1, 1)),
  prism: makePrism(),
  pyramid: baseAt0(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1).rotateY(Math.PI / 4)),
  cone: baseAt0(new THREE.ConeGeometry(0.5, 1, 7)),
  cone4: baseAt0(new THREE.ConeGeometry(0.5, 1, 5)),
  cyl: baseAt0(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
  cyl6: baseAt0(new THREE.CylinderGeometry(0.5, 0.5, 1, 6)),
  /** Yatay kütük: x boyunca uzanan silindir. */
  log: faceted(new THREE.CylinderGeometry(0.5, 0.5, 1, 6).rotateZ(Math.PI / 2).translate(0, 0.5, 0)),
  ico: baseAt0(new THREE.IcosahedronGeometry(0.5, 0)),
  dodeca: baseAt0(new THREE.DodecahedronGeometry(0.5, 0)),
  plane: faceted(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
  /** Kubbe (yarım küre, alt-çok-yüzlü). */
  dome: faceted(new THREE.SphereGeometry(0.5, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2)),
};

// ---------- Model kurucusu ----------

type Vec3 = [number, number, number];

/** Parça döndürülmeden önce yüzün baskın eksenine göre karo ölçeğinde UV üret.
 * Ahşabın lifleri uzun kenarı izler. Tarla sıraları parça sınırlarında devam eder.
 */
function projectSurface(g: THREE.BufferGeometry, surface: number, sx: number, sy: number, sz: number, x: number, z: number) {
  const pos = g.getAttribute('position'), normal = g.getAttribute('normal'), uv = g.getAttribute('uv');
  const field = surface === SURFACE.field;
  const scale = field ? 0.5 : surface === SURFACE.stone ? 1.8 : 1;
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(normal.getX(i)), ny = Math.abs(normal.getY(i)), nz = Math.abs(normal.getZ(i));
    const side = nx > ny && nx > nz;
    const top = !side && ny > nz;
    const u = side ? pos.getZ(i) * sz : pos.getX(i) * sx;
    const v = top ? pos.getZ(i) * sz : pos.getY(i) * sy;
    const turn = surface === SURFACE.wood && (top ? sz : sy) > (side ? sz : sx);
    uv.setXY(i, ((turn ? v : u) + x) * scale, ((turn ? u : v) + z) * scale);
  }
}

export interface LightAnchor {
  pos: THREE.Vector3;
  kind: 'window' | 'hearth' | 'bonfire';
}

/** Bir modelin parçalarını toplar, sonunda malzemeye göre birleştirir. */
export class ModelBuilder {
  constructor(readonly assembly?: Assembly) {}

  private readonly parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  private readonly dynamic: THREE.Object3D[] = [];
  /** Baca dumanı çıkış noktaları (modelin yerel koordinatı). */
  readonly smoke: THREE.Vector3[] = [];
  readonly lights: LightAnchor[] = [];
  readonly waterContacts: THREE.Vector3[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private frame: THREE.Matrix4 | null = null;

  add(geo: THREE.BufferGeometry, mat: THREE.Material, [sx, sy, sz]: Vec3, [x, y, z]: Vec3 = [0, 0, 0], rotY = 0, rotX = 0, rotZ = 0): this {
    this.e.set(rotX, rotY, rotZ);
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(sx, sy, sz));
    if (this.frame) this.m.premultiply(this.frame);
    const g = geo.clone();
    if (mat.userData.surface) projectSurface(g, mat.userData.surface, sx, sy, sz, x, z);
    if (mat.userData.light) {
      this.lights.push({ kind: mat.userData.light, pos: new THREE.Vector3(0, 0.5, 0).applyMatrix4(this.m) });
    }
    g.applyMatrix4(this.m);
    this.assembly?.capture(g, mat, this.frame);
    let list = this.parts.get(mat);
    if (!list) this.parts.set(mat, (list = []));
    list.push(g);
    return this;
  }

  /** Birleştirilmeyen (canlandırılan) parça. */
  addObject(o: THREE.Object3D): this {
    this.dynamic.push(o);
    return this;
  }

  /**
   * Bundan sonra eklenen parçaları (ve duman noktalarını) dikey eksende döndürür:
   * tek yönde tasarlanmış modeli 90° döndürülmüş taban izine oturtmak için.
   */
  rotateAll(rotY: number): this {
    this.frame = rotY === 0 ? null : new THREE.Matrix4().makeRotationY(rotY);
    return this;
  }

  addWaterContact(x: number, z: number): void {
    const p = new THREE.Vector3(x, 0, z);
    if (this.frame) p.applyMatrix4(this.frame);
    this.waterContacts.push(p);
  }

  addSmoke(x: number, y: number, z: number): this {
    const p = new THREE.Vector3(x, y, z);
    if (this.frame) p.applyMatrix4(this.frame);
    this.smoke.push(p);
    return this;
  }

  /** Tüm parçaların malzemesini değiştirir (inşaat, yanık). */
  remap(fn: (m: THREE.Material) => THREE.Material): void {
    const old = [...this.parts.entries()];
    this.parts.clear();
    for (const [mat, list] of old) {
      const to = fn(mat);
      const cur = this.parts.get(to);
      if (cur) cur.push(...list);
      else this.parts.set(to, list);
    }
  }

  /**
   * Parçaların renk dalgalanması (0 = yok). Her parça ±variation/2 oranında açık/koyu boyanır;
   * aynı binada hep aynı sonucu vermesi için `seed` ile belirlenir.
   */
  variation = 0.08;
  seed = 1;

  /** Köşe rengiyle tek malzemede birleştirilebilir mi (ışıklı, opak, rüzgârsız, köşe rengi yok)? */
  private static mergeable(mat: THREE.Material): mat is THREE.MeshLambertMaterial {
    // Mevsimle boyanan malzemeler (SEASONAL) birleşirse rengi köşeye donar; ayrı kalır.
    return mat instanceof THREE.MeshLambertMaterial && !mat.transparent && !mat.vertexColors && !mat.userData.wind && !mat.userData.seasonal;
  }

  build(shadows = true): THREE.Group {
    const g = new THREE.Group();
    // Birleştirilebilen parçalar: renk köşeye yazılır, hepsi tek ağ olur.
    const merged: THREE.BufferGeometry[] = [];
    let k = 0;
    const color = new THREE.Color();
    for (const [mat, list] of this.parts) {
      if (!ModelBuilder.mergeable(mat)) continue;
      const snow = mat.userData.snow ? 1 : 0;
      for (const geo of list) {
        const n = geo.getAttribute('position').count;
        const h = Math.sin((this.seed * 97.13 + k++ * 12.9898) * 43758.5453);
        const shade = 1 + (h - Math.floor(h) - 0.5) * this.variation;
        color.copy(mat.color).multiplyScalar(shade);
        const cols = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) cols.set([color.r, color.g, color.b], i * 3);
        geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
        geo.setAttribute('aSnow', new THREE.Float32BufferAttribute(new Float32Array(n).fill(snow), 1));
        geo.setAttribute('aSurface', new THREE.Uint8BufferAttribute(new Uint8Array(n).fill(mat.userData.surface ?? 0), 1));
        merged.push(geo);
      }
    }
    if (merged.length > 0) {
      this.assembly?.prepare(merged);
      const geo = merged.length === 1 ? merged[0]! : mergeGeometries(merged, false);
      if (merged.length > 1) merged.forEach((x) => x.dispose());
      if (geo) {
        const mesh = new THREE.Mesh(geo, VERTEX_COLOR_MATERIAL);
        mesh.castShadow = shadows;
        mesh.receiveShadow = true;
        g.add(mesh);
      }
    }
    for (const [mat, list] of this.parts) {
      if (ModelBuilder.mergeable(mat)) continue;
      const geo = list.length === 1 ? list[0]! : mergeGeometries(list, false);
      if (list.length > 1) list.forEach((x) => x.dispose());
      if (!geo) continue;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadows && !(mat as THREE.MeshLambertMaterial).transparent;
      mesh.receiveShadow = true;
      g.add(mesh);
    }
    for (const o of this.dynamic) g.add(o);
    g.userData.smoke = this.smoke;
    return g;
  }
}

/** Grup içindeki birleştirilmiş geometrileri bırakır (paylaşılan malzemelere dokunmaz). */
export function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o.userData.sharedGeometry as boolean | undefined)) o.geometry.dispose();
  });
}

/** Köşe renkleriyle tek geometri: canlı ve hayvan modellerinde örnekleme (instancing) için. */
export function coloredMerge(parts: { geo: THREE.BufferGeometry; color: number; s: Vec3; p: Vec3; rotX?: number; rotY?: number; rotZ?: number }[]): THREE.BufferGeometry {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const c = new THREE.Color();
  const geos = parts.map((p) => {
    q.setFromEuler(new THREE.Euler(p.rotX ?? 0, p.rotY ?? 0, p.rotZ ?? 0));
    m.compose(new THREE.Vector3(...p.p), q, new THREE.Vector3(...p.s));
    const g = p.geo.clone().applyMatrix4(m);
    c.setHex(p.color); // setHex sRGB'den doğrusal renge çevirir
    const n = g.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) colors.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return g;
  });
  const out = mergeGeometries(geos, false)!;
  geos.forEach((g) => g.dispose());
  return out;
}
