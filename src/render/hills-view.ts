import * as THREE from 'three';
import { TERRAIN } from '../data/map';
import { mapSize, tileIndex, type WorldMap } from '../sim/map';
import { tileHash, tileToWorldX, valueNoise } from './coords';
import { GEO, lambert } from './kit';
import { broadleafModels, bushModels, coniferModels, hillConiferGeometry, NATURE, rockModels, tuftGeometry } from './nature-models';
import { BED_Y, reedGeometry, WATER_Y } from './water-view';

/**
 * Vadiyi çevreleyen tepeler ve dağlar (yalnızca görsel; oynanan harita düzdür).
 *
 * Haritanın kenarından dışarı doğru iki katman yükselir:
 * - Etekler (kenardan ~20 birim): yumuşak, otlu, öbek öbek iğne yapraklı ormanlı.
 * - Dağlar (~15–60 birim dışarıda başlar): sırtlı gürültüyle keskin tepeler; dik yamaçlar
 *   ve ağaç sınırının üstü kaya, zirveler kar. Büyük ölçekli gürültü dağ kütlesini
 *   yer yer alçaltır, böylece düz bir duvar değil sıra sıra dağlar görünür.
 * Nehrin harita kenarından çıktığı yerde dağlar arasında bir boğaz açılır. Boğazdaki nehir
 * içerideki gibi kurulur (kıvrımlı kıyı, kumlu kenar, yatak, derinliğe göre su); kenara yakın
 * yamaçlarda vadi içindeki ağaç, çalı ve ot modelleri kullanılır.
 * Uzak dağların pusu sahnedeki sisten gelir.
 *
 * Arazi iki ağdır: otlu kısım mevsimle boyanan `grass` malzemesiyle (köşe rengi yaz tonuna
 * göredir), kaya ve kar kısmı mevsimle boyanmayan `NATURE.rock` ile.
 */

/** Harita kenarından dışarıya arazinin uzandığı mesafe (sisin içinde biter). */
const MARGIN = 260;
/** Bu mesafeye kadar hücreler ince; ötesinde dışa doğru büyür (uzak dağlar kaba). */
const FINE_MARGIN = 55;
/** Izgara hücresi (birim). Küçüldükçe sırtlar keskinleşir, üçgen sayısı artar. */
const CELL = 2.6;
/** Ağaç sınırı ve kar çizgisi (yükseklik; gürültüyle dalgalanır). */
const TREE_LINE = 14;
const SNOW_LINE = 31;
/** Tepelerdeki en çok ağaç ve kaya sayısı. */
const MAX_TREES = 4500;
const MAX_ROCKS = 360;

// Harita içi zeminle aynı yaz tonları (terrain-view PALETTES.summer): kenarda renk atlamasın.
const GRASS_LOW = new THREE.Color(0x709c42);
const GRASS_HIGH = new THREE.Color(0x5f8839);
const FOREST_FLOOR = new THREE.Color(0x4e7632);
/** Kenardan bu uzaklığa kadar iç zeminin rengi tepelerin rengine karışır. */
const EDGE_BLEND = 24;
const ALPINE = new THREE.Color(0x8a9a62);
const ROCK_LIGHT = new THREE.Color(0x8c887d);
const ROCK_DARK = new THREE.Color(0x5e5a52);
const SNOW = new THREE.Color(0xeef1f4);

interface Exit {
  /** Kenardaki su genişliğinin ortası (dünya x). */
  x: number;
  /** Kenar: -1 = üst (-z), 1 = alt (+z). */
  z: number;
  /** Genişlik (karo). */
  w: number;
}

/** Nehir yatağı bu uzaklığa kadar ayrıntılı kurulur (ötesi siste kalır). */
const RIVER_LENGTH = 160;
/** Kenardan bu uzaklığa kadar vadi içindeki ayrıntılı ağaç modelleri kullanılır. */
const NEAR_BAND = 14;
const SAND = new THREE.Color(0xcdb989);
const RIVERBED_SHALLOW = new THREE.Color(0x6f7a5a);
const RIVERBED = new THREE.Color(0x2f4c46);

/** Nehrin üst ve alt kenardan çıktığı yerler (kenar satırındaki en geniş kesintisiz su). */
function riverExits(map: WorldMap): Exit[] {
  const S = mapSize();
  const exits: Exit[] = [];
  for (const [y, dz] of [[0, -1], [S - 1, 1]] as const) {
    let best = 0;
    let start = 0;
    let n = 0;
    for (let x = 0; x < S; x++) {
      n = map.terrain[tileIndex(x, y)] === TERRAIN.water ? n + 1 : 0;
      if (n > best) (best = n), (start = x - n + 1);
    }
    if (best > 0) exits.push({ x: tileToWorldX(start + best / 2), z: dz, w: best });
  }
  return exits;
}

/** Harita dışında nehrin orta çizgisi: kenarda içerideki suyla birleşir, dışarı doğru kıvrılır. */
function riverCenter(e: Exit, out: number): number {
  const bend = THREE.MathUtils.smoothstep(out, 0, 14);
  return e.x + bend * (1.8 * Math.sin(out * 0.085 + e.z * 2) + 0.8 * Math.sin(out * 0.21 + e.x));
}

function riverHalfWidth(e: Exit, out: number): number {
  return e.w / 2 + THREE.MathUtils.smoothstep(out, 0, 10) * 0.35 * Math.sin(out * 0.17 + e.z);
}

/** Orta çizgiden bir yakanın (`side` -1 ya da 1) su çizgisine uzaklık: küçük koy ve burunlarla. */
function bankWidth(e: Exit, out: number, side: number): number {
  const rough = THREE.MathUtils.smoothstep(out, 0, 4) * (valueNoise(out * 0.28, e.x * 3 + e.z * 11 + side * 17, 90) - 0.5) * 1.1;
  return riverHalfWidth(e, out) + rough;
}

/** Su çizgisine imzalı uzaklık (negatif = suda). Nehirden uzakta ya da harita içinde büyük değer. */
function shoreDistance(x: number, z: number, half: number, exits: Exit[]): number {
  let best = 99;
  for (const e of exits) {
    const out = e.z * z - half;
    if (out < -0.01 || out > RIVER_LENGTH) continue;
    const dx = x - riverCenter(e, out);
    best = Math.min(best, Math.abs(dx) - bankWidth(e, out, dx < 0 ? -1 : 1));
  }
  return best;
}

/** Yatağın çukuru: içerideki yumuşak kıyı yüzeyiyle aynı kesit. */
const channelDepth = (dist: number) => BED_Y * THREE.MathUtils.smoothstep(THREE.MathUtils.clamp(0.5 - dist, 0, 1), 0.25, 1);

const ridge = (v: number) => {
  const r = 1 - Math.abs(2 * v - 1);
  return r * r;
};

/** Harita kenarına yuvarlatılmış kare uzaklığı (köşeler yumuşak). */
function edgeDistance(x: number, z: number, half: number): number {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  return Math.pow(Math.pow(ax, 8) + Math.pow(az, 8), 1 / 8) - half;
}

function heightAt(x: number, z: number, half: number, exits: Exit[]): number {
  const d = edgeDistance(x, z, half);
  if (d < 0) return -0.4;
  const foot = THREE.MathUtils.smoothstep(d, 0, 18) * (2.5 + valueNoise(x * 0.05, z * 0.05, 51) * 6 + valueNoise(x * 0.14, z * 0.14, 52) * 2);
  const ridged = ridge(valueNoise(x * 0.022, z * 0.022, 61)) * 0.7 + ridge(valueNoise(x * 0.055, z * 0.055, 62)) * 0.3;
  const mass = 0.4 + valueNoise(x * 0.012, z * 0.012, 63) * 0.85;
  // Dağlar kenardan uzakta başlar: kameraya bakan yakadaki dağ vadiyi örtmesin.
  const mount = THREE.MathUtils.smoothstep(d, 14, 62) * (6 + ridged * 36) * mass;
  // Harita kenarında içerideki zeminle aynı yükseklik (basamak olmasın).
  let h = (foot + mount) * THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)) - half, 0, 5);
  for (const e of exits) {
    if (Math.sign(z) !== e.z || Math.abs(z) < half - 2) continue;
    // Boğaz: dışarı gittikçe genişleyen düz tabanlı vadi.
    const out = Math.max(0, Math.abs(z) - half);
    h *= THREE.MathUtils.smoothstep(Math.abs(x - riverCenter(e, out)), 3 + e.w * 0.5 + out * 0.06, 12 + e.w + out * 0.3);
  }
  return h;
}

/** Tepeler, dağlar, ormanları, kayaları ve haritadan çıkan nehir. */
export function buildHills(map: WorldMap, grassMat: THREE.Material, waterMat: THREE.Material, reedMat: THREE.Material, edgeWater: EdgeWater): THREE.Group {
  const g = new THREE.Group();
  const half = mapSize() / 2;
  const exits = riverExits(map);

  // Izgara koordinatları: harita içinde eşit adım (kenar tam ızgara çizgisinde), dışında yakında
  // ince (CELL), FINE_MARGIN'den sonra dışa doğru büyüyen hücreler.
  const inside = Math.ceil(half / CELL);
  const coords: number[] = [];
  for (let i = 0; i <= inside; i++) coords.push((half * i) / inside);
  for (let x = half; x < half + MARGIN; ) {
    const out = Math.max(0, x - half - FINE_MARGIN);
    x += CELL * (1 + out / 30);
    coords.push(x);
  }
  const axis = [...coords.slice(1).reverse().map((v) => -v), ...coords];
  const seg = axis.length - 1;
  const gx = (i: number) => axis[i]!;

  // Yükseklik ızgarası.
  const W = seg + 1;
  const H = new Float32Array(W * W);
  for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) H[j * W + i] = heightAt(gx(i), gx(j), half, exits);
  const sample = (x: number, z: number) => heightAt(x, z, half, exits);
  const cellOf = (v: number) => {
    let lo = 0;
    let hi = seg - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (axis[mid]! <= v) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  /** Çizilen ızgaranın yüksekliği. */
  const surface = (x: number, z: number) => {
    const i = cellOf(x);
    const j = cellOf(z);
    const u = THREE.MathUtils.clamp((x - gx(i)) / (gx(i + 1) - gx(i)), 0, 1);
    const t = THREE.MathUtils.clamp((z - gx(j)) / (gx(j + 1) - gx(j)), 0, 1);
    return (H[j * W + i]! * (1 - u) + H[j * W + i + 1]! * u) * (1 - t) + (H[(j + 1) * W + i]! * (1 - u) + H[(j + 1) * W + i + 1]! * u) * t;
  };
  const extent = half + FINE_MARGIN;

  // Üçgenler: otlu, kayalı/karlı ve nehir yatağı ağlarına ayrılır (üçgen başına tek renk).
  const grass = { pos: [] as number[], col: [] as number[] };
  const rocky = { pos: [] as number[], col: [] as number[] };
  const bed = { pos: [] as number[], col: [] as number[] };
  const c = new THREE.Color();
  const inner = new THREE.Color();
  const S = mapSize();
  /** En yakın kenar karosunun zemin rengi (içerideki boyamayla aynı verim çarpanı). */
  const edgeColor = (x: number, z: number): THREE.Color => {
    const tx = THREE.MathUtils.clamp(Math.floor(x + half), 0, S - 1);
    const tz = THREE.MathUtils.clamp(Math.floor(z + half), 0, S - 1);
    const i = tileIndex(tx, tz);
    inner.copy(GRASS_LOW);
    // Dışarıda ağaçlar seyrek: orman tabanı tonu yalnızca hafifçe karışır.
    if (map.forest[i]) inner.lerp(FOREST_FLOOR, 0.3);
    return inner.multiplyScalar(0.86 + (map.fertility[i]! / 100) * 0.26);
  };
  /** Otlu yamacın rengi (`h` yükseklik, `far` 0 harita kenarında 1 uzakta). */
  const grassColor = (out: THREE.Color, x: number, z: number, h: number, far: number) => {
    const treeLine = TREE_LINE + valueNoise(x * 0.08, z * 0.08, 64) * 5;
    out.copy(GRASS_LOW).lerp(GRASS_HIGH, THREE.MathUtils.clamp(h / 14, 0, 1));
    out.lerp(FOREST_FLOOR, 0.3 * THREE.MathUtils.smoothstep(valueNoise(x * 0.06, z * 0.06, 70), 0.4, 0.5) * (h < treeLine ? 1 : 0));
    if (h > treeLine) out.lerp(ALPINE, THREE.MathUtils.clamp((h - treeLine) / 4, 0, 1));
    if (far < 1) out.lerp(edgeColor(x, z), 1 - far);
    return out;
  };
  const ab = new THREE.Vector3();
  const n = new THREE.Vector3();
  const tri = (pa: THREE.Vector3, pb: THREE.Vector3, pc: THREE.Vector3, k: number) => {
    n.subVectors(pc, pb).cross(ab.subVectors(pb, pa)).normalize();
    if (n.y < 0) n.negate();
    const h = (pa.y + pb.y + pc.y) / 3;
    const cx = (pa.x + pb.x + pc.x) / 3;
    const cz = (pa.z + pb.z + pc.z) / 3;
    const wobble = valueNoise(cx * 0.08, cz * 0.08, 64);
    const snowLine = SNOW_LINE + wobble * 8;
    const treeLine = TREE_LINE + wobble * 5;
    const steep = 1 - n.y; // 0 düz … 1 dikey
    let target = grass;
    // 0 harita kenarında, 1 uzakta.
    const far = THREE.MathUtils.smoothstep(edgeDistance(cx, cz, half), 2, EDGE_BLEND);
    if (h < WATER_Y) {
      // İçeride yatak ıslak zemin gölgelendiricisiyle koyulaşır; burada da aynı pay.
      c.copy(RIVERBED_SHALLOW).lerp(RIVERBED, THREE.MathUtils.clamp((-shoreDistance(cx, cz, half, exits) - 0.5) / 3, 0, 1)).multiplyScalar(0.72);
      target = bed;
    } else if (h > snowLine && steep < 0.45) {
      c.copy(SNOW);
      target = rocky;
    } else if (h > treeLine + 4 || (h > 3 && steep > 0.32)) {
      c.copy(ROCK_LIGHT).lerp(ROCK_DARK, THREE.MathUtils.clamp(steep * 1.6, 0, 1));
      if (h > snowLine - 3) c.lerp(SNOW, 0.35);
      target = rocky;
    } else {
      grassColor(c, cx, cz, h, far);
    }
    c.multiplyScalar(1 + (tileHash(k, 7, 55) - 0.5) * (0.03 + 0.05 * far));
    target.pos.push(pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, pc.x, pc.y, pc.z);
    for (const v of [pa, pb, pc]) target.col.push(c.r, c.g, c.b);
  };

  const p00 = new THREE.Vector3();
  const p10 = new THREE.Vector3();
  const p01 = new THREE.Vector3();
  const p11 = new THREE.Vector3();
  /** Nehrin geçtiği hücreler küçük parçalara bölünür ve yatak oyulur. */
  const nearRiver = (x0: number, x1: number, z0: number, z1: number) =>
    exits.some((e) => {
      const a = e.z * z0 - half;
      const b = e.z * z1 - half;
      const out0 = Math.max(0, Math.min(a, b));
      const out1 = Math.max(a, b);
      if (out1 <= 0.01 || out0 > RIVER_LENGTH) return false;
      for (let t = 0; t <= 4; t++) {
        const out = out0 + ((out1 - out0) * t) / 4;
        const cx = riverCenter(e, out);
        const reach = riverHalfWidth(e, out) + 2;
        if (x1 > cx - reach && x0 < cx + reach) return true;
      }
      return false;
    });
  let k = 0;
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const x0 = gx(i), x1 = gx(i + 1), z0 = gx(j), z1 = gx(j + 1);
      // Haritanın altında kalan hücreler çizilmez.
      if (Math.max(Math.abs(x0), Math.abs(x1)) <= half + 0.01 && Math.max(Math.abs(z0), Math.abs(z1)) <= half + 0.01) continue;
      const h00 = H[j * W + i]!, h10 = H[j * W + i + 1]!, h01 = H[(j + 1) * W + i]!, h11 = H[(j + 1) * W + i + 1]!;
      const river = nearRiver(x0, x1, z0, z1);
      const nx = river ? Math.ceil((x1 - x0) / 0.5) : 1;
      const nz = river ? Math.ceil((z1 - z0) / 0.5) : 1;
      const point = (v: THREE.Vector3, a: number, b: number) => {
        const u = a / nx, t = b / nz;
        const x = x0 + (x1 - x0) * u;
        const z = z0 + (z1 - z0) * t;
        let y = (h00 * (1 - u) + h10 * u) * (1 - t) + (h01 * (1 - u) + h11 * u) * t;
        if (river) {
          // Kıyı şeridi (`riverBank`) bu alanı örter; ızgara altında kalır.
          const dist = shoreDistance(x, z, half, exits);
          if (dist < BANK_REACH - 0.7) y = Math.min(y, 0) + channelDepth(dist) - 0.15;
        }
        v.set(x, y, z);
      };
      for (let b = 0; b < nz; b++) {
        for (let a = 0; a < nx; a++) {
          point(p00, a, b);
          point(p10, a + 1, b);
          point(p01, a, b + 1);
          point(p11, a + 1, b + 1);
          // Köşegen yönü hücreden hücreye değişir: sırtlar tek yöne yatık durmaz.
          if ((i + j + a + b) % 2 === 0) {
            tri(p00, p01, p10, k++);
            tri(p10, p01, p11, k++);
          } else {
            tri(p00, p01, p11, k++);
            tri(p00, p11, p10, k++);
          }
        }
      }
    }
  }
  const shade = new THREE.Color();
  const mesh = (data: { pos: number[]; col: number[] }, mat: THREE.Material) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(data.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(data.col, 3));
    if (mat === NATURE.rock) {
      const uv = new Float32Array(data.pos.length / 3 * 2);
      for (let i = 0, j = 0; i < data.pos.length; i += 3) {
        uv[j++] = data.pos[i]! * 0.28;
        uv[j++] = (data.pos[i + 2]! + data.pos[i + 1]! * 0.6) * 0.28;
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.receiveShadow = true;
    return m;
  };
  g.add(mesh(grass, grassMat), mesh(rocky, NATURE.rock), mesh(bed, lambert(0xffffff, { vertexColors: true })));

  // Orman: gürültü öbeklerinde sık, aralarda seyrek; yalnızca ağaç sınırının altında ve dik olmayan yerde.
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const trees: THREE.Matrix4[] = [];
  const spacing = 1.7;
  const cells = Math.floor((extent * 2) / spacing);
  for (let j = 0; j < cells && trees.length < MAX_TREES; j++) {
    for (let i = 0; i < cells && trees.length < MAX_TREES; i++) {
      const x = -extent + (i + 0.2 + tileHash(i, j, 71) * 0.6) * spacing;
      const z = -extent + (j + 0.2 + tileHash(i, j, 72) * 0.6) * spacing;
      const d = edgeDistance(x, z, half);
      // Kenar kuşağı ayrıntılı modellerle (aşağıda); kameranın göremediği uzak yamaçlara ağaç konmaz.
      if (d < NEAR_BAND || d > 46) continue;
      const h = sample(x, z);
      const treeLine = TREE_LINE + valueNoise(x * 0.08, z * 0.08, 64) * 5;
      if (h < 0.6 || h > treeLine) continue;
      const slope = Math.abs(sample(x + 1, z) - sample(x - 1, z)) + Math.abs(sample(x, z + 1) - sample(x, z - 1));
      if (slope > 2.2) continue;
      const dense = valueNoise(x * 0.06, z * 0.06, 70);
      const chance = dense > 0.45 ? 0.85 : 0.08;
      if (tileHash(i, j, 73) > chance) continue;
      const kk = 0.75 + tileHash(i, j, 74) * 0.55 + (h > treeLine - 3 ? -0.2 : 0);
      trees.push(new THREE.Matrix4().compose(p.set(x, h - 0.2, z), q, s.set(kk, kk * (0.9 + tileHash(i, j, 75) * 0.4), kk)));
    }
  }
  // Ormanı sekiz dilime böl: ekranda olmayan dilim çizilmez.
  const slices: THREE.Matrix4[][] = Array.from({ length: 8 }, () => []);
  for (const mt of trees) {
    const x = mt.elements[12]!;
    const z = mt.elements[14]!;
    slices[(x < 0 ? 1 : 0) + (z < 0 ? 2 : 0) + (Math.abs(x) > Math.abs(z) ? 4 : 0)]!.push(mt);
  }
  const conifer = hillConiferGeometry();
  for (const slice of slices) {
    if (slice.length === 0) continue;
    const forest = new THREE.InstancedMesh(conifer, NATURE.needles, slice.length);
    slice.forEach((mt, i) => forest.setMatrixAt(i, mt));
    forest.computeBoundingSphere();
    g.add(forest);
  }

  // Yamaçlarda iri kayalar (eteklerin üstü, kar çizgisinin altı).
  const models = rockModels();
  const rockSets: THREE.Matrix4[][] = models.map(() => []);
  let rocks = 0;
  for (let t = 0; t < 4000 && rocks < MAX_ROCKS; t++) {
    const x = -extent + tileHash(t, 1, 80) * extent * 2;
    const z = -extent + tileHash(t, 2, 80) * extent * 2;
    const d = edgeDistance(x, z, half);
    if (d < 4) continue;
    const h = sample(x, z);
    if (h < 4 || h > SNOW_LINE) continue;
    const kk = 1.4 + tileHash(t, 3, 80) * 2.4;
    q.setFromEuler(new THREE.Euler((tileHash(t, 4, 80) - 0.5) * 0.4, tileHash(t, 5, 80) * Math.PI * 2, 0));
    rockSets[Math.floor(tileHash(t, 6, 80) * models.length)]!.push(new THREE.Matrix4().compose(p.set(x, h - 0.1, z), q, s.set(kk, kk * 0.8, kk)));
    rocks++;
  }
  q.identity();
  models.forEach((geo, v) => {
    const list = rockSets[v]!;
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, NATURE.rock, list.length);
    list.forEach((mt, i) => im.setMatrixAt(i, mt));
    im.receiveShadow = true;
    g.add(im);
  });

  // Nehir kıyısı: akış boyunca uzanan şeritler; renk ve yükseklik köşe köşe değiştiği için
  // su çizgisi basamaksız olur.
  const bedMat = lambert(0xffffff, { vertexColors: true });
  const bank = (x: number, z: number, d: number, col: THREE.Color) => {
    const far = THREE.MathUtils.smoothstep(edgeDistance(x, z, half), 2, EDGE_BLEND);
    const y = surface(x, z);
    grassColor(col, x, z, y, far);
    col.multiplyScalar(1 + (valueNoise(x * 0.7, z * 0.7, 91) - 0.5) * 0.1);
    col.lerp(SAND, 0.75 * (1 - THREE.MathUtils.smoothstep(d + (valueNoise(x * 1.3, z * 1.3, 92) - 0.5) * 0.5, 0.35, 1.5)));
    // Su çizgisindeki ıslak kum.
    col.multiplyScalar(1 - 0.28 * (1 - THREE.MathUtils.smoothstep(d, 0, 0.45)));
    return d < 0.5 ? Math.min(y, 0) + channelDepth(d) + 0.004 : y + 0.012;
  };
  for (const e of exits) {
    for (const side of [-1, 1]) {
      g.add(new THREE.Mesh(riverStrip(e, half, side, BANK_ACROSS, bank), grassMat));
      const under = riverStrip(e, half, side, BED_ACROSS, (x, z, d, col) => {
        col.copy(RIVERBED_SHALLOW).lerp(RIVERBED, THREE.MathUtils.clamp((-d - 0.5) / 3, 0, 1)).multiplyScalar(0.72);
        // Su çizgisinde ıslak kumla aynı ton: yatağa geçişte renk atlamaz.
        col.lerp(shade.copy(SAND).multiplyScalar(0.6), THREE.MathUtils.smoothstep(d, -0.45, 0));
        return channelDepth(d) + 0.004;
      });
      g.add(new THREE.Mesh(under, bedMat));
    }
  }
  for (const m of g.children) (m as THREE.Mesh).receiveShadow = true;

  addNearNature(g, half, exits, sample);
  addBankDecor(g.userData.decor as THREE.Group, half, exits, reedMat);

  // Vadiden çıkan nehir: içerideki su gibi kıyıdan derine, kıvrılarak.
  for (const e of exits) g.add(new THREE.Mesh(riverRibbon(e, half, edgeWater), waterMat));
  return g;
}

/**
 * Kenar kuşağı: vadi içindeki ağaç, çalı ve ot modelleri. Kenar başına ayrı örnek ağı
 * (görünmeyen yakalar çizilmez). Çalı ve otlar `userData.decor` grubunda (düşük kalitede gizlenir).
 */
function addNearNature(g: THREE.Group, half: number, exits: Exit[], sample: (x: number, z: number) => number): void {
  const decor = new THREE.Group();
  g.userData.decor = decor;
  g.add(decor);
  const trees = [...coniferModels().map((md) => ({ md, mat: NATURE.needles })), ...broadleafModels().map((md) => ({ md, mat: NATURE.leaves }))];
  const conifers = coniferModels().length;
  const bushes = bushModels();
  const tuft = tuftGeometry();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const place = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    if (list.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((mt, i) => im.setMatrixAt(i, mt));
    im.receiveShadow = true;
    im.computeBoundingSphere();
    parent.add(im);
  };
  // Dört yaka: -z, +z, -x, +x.
  const sideOf = (x: number, z: number) => (Math.abs(z) >= Math.abs(x) ? (z < 0 ? 0 : 1) : x < 0 ? 2 : 3);
  const scatter = (spacing: number, reach: number, seed: number, put: (x: number, z: number, i: number, j: number) => void) => {
    const extent = half + reach;
    const cells = Math.floor((extent * 2) / spacing);
    for (let j = 0; j < cells; j++) {
      for (let i = 0; i < cells; i++) {
        const x = -extent + (i + 0.15 + tileHash(i, j, seed) * 0.7) * spacing;
        const z = -extent + (j + 0.15 + tileHash(i, j, seed + 1) * 0.7) * spacing;
        const out = Math.max(Math.abs(x), Math.abs(z)) - half;
        if (out < 0.4 || out > reach || edgeDistance(x, z, half) >= reach) continue;
        put(x, z, i, j);
      }
    }
  };

  const treeSets = Array.from({ length: 4 }, () => trees.map(() => [] as THREE.Matrix4[]));
  scatter(1.4, NEAR_BAND, 171, (x, z, i, j) => {
    if (shoreDistance(x, z, half, exits) < 1.3) return;
    const dense = valueNoise(x * 0.09, z * 0.09, 70);
    if (tileHash(i, j, 173) > (dense > 0.5 ? 0.62 : 0.06)) return;
    // İğne ve geniş yapraklılar öbek öbek.
    const needle = valueNoise(x * 0.07, z * 0.07, 172) > 0.42;
    const v = needle ? Math.floor(tileHash(i, j, 174) * conifers) : conifers + Math.floor(tileHash(i, j, 174) * (trees.length - conifers));
    const kk = 0.8 + tileHash(i, j, 175) * 0.45;
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(i, j, 176) * 6.28);
    treeSets[sideOf(x, z)]![v]!.push(new THREE.Matrix4().compose(p.set(x, sample(x, z) - 0.05, z), q, s.set(kk, kk, kk)));
  });
  for (const side of treeSets) {
    side.forEach((list, v) => {
      place(g, trees[v]!.md.trunk, NATURE.bark, list);
      place(g, trees[v]!.md.crown, trees[v]!.mat, list);
    });
  }

  const tuftSets = Array.from({ length: 4 }, () => [] as THREE.Matrix4[]);
  const bushSets = Array.from({ length: 4 }, () => bushes.map(() => [] as THREE.Matrix4[]));
  scatter(1.2, NEAR_BAND + 6, 181, (x, z, i, j) => {
    const dist = shoreDistance(x, z, half, exits);
    if (dist < 0.5) return;
    const h = tileHash(i, j, 183);
    // Kıyı boyunca daha sık.
    const bush = h < (dist < 2.5 ? 0.12 : 0.025);
    if (!bush && h > (dist < 2.5 ? 0.45 : 0.17)) return;
    const kk = 0.7 + tileHash(i, j, 184) * 0.6;
    q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(i, j, 185) * 6.28);
    const mt = new THREE.Matrix4().compose(p.set(x, sample(x, z), z), q, s.set(kk, kk, kk));
    if (bush) bushSets[sideOf(x, z)]![Math.floor(tileHash(i, j, 186) * bushes.length)]!.push(mt);
    else tuftSets[sideOf(x, z)]!.push(mt);
  });
  for (const list of tuftSets) place(decor, tuft, NATURE.tuft, list);
  for (const side of bushSets) side.forEach((list, v) => place(decor, bushes[v]!, NATURE.bush, list));
}

/** Kıyı şeridinin su çizgisinden karaya genişliği. */
const BANK_REACH = 2.8;
/** Su çizgisine imzalı uzaklık adımları: kara tarafı ve yatak. */
const BANK_ACROSS = [0, 0.12, 0.3, 0.5, 0.75, 1.05, 1.4, 1.85, 2.3, BANK_REACH];
const BED_ACROSS = [-99, -3, -1.8, -1.1, -0.7, -0.45, -0.25, -0.12, 0];

/**
 * Bir yakanın şeridi. `paint` köşenin rengini yazar, yüksekliğini döndürür; `d` su
 * çizgisine imzalı uzaklıktır (negatif = suda, en çok orta çizgiye kadar).
 */
function riverStrip(e: Exit, half: number, side: number, across: readonly number[], paint: (x: number, z: number, d: number, col: THREE.Color) => number): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const step = 0.7;
  const rows = Math.ceil(RIVER_LENGTH / step);
  const cols = across.length - 1;
  const c = new THREE.Color();
  // Üçgenin yüzü yukarı baksın.
  const flip = e.z * side > 0;
  for (let r = 0; r <= rows; r++) {
    const out = r * step;
    const cx = riverCenter(e, out);
    const w = bankWidth(e, out, side);
    const z = e.z * (half + out);
    for (let k = 0; k <= cols; k++) {
      const d = Math.max(across[k]!, -w);
      const x = cx + side * (w + d);
      const y = paint(x, z, d, c);
      pos.push(x, y, z);
      col.push(c.r, c.g, c.b);
      if (r < rows && k < cols) {
        const a = r * (cols + 1) + k;
        const b = a + cols + 1;
        if (flip) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** Dış kıyıda kamış ve çakıl (vadi içindeki `ShoreDecor` ile aynı görünüm). */
function addBankDecor(decor: THREE.Group, half: number, exits: Exit[], reedMat: THREE.Material): void {
  const reeds: THREE.Matrix4[] = [];
  const pebbles: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  for (const [n, e] of exits.entries()) {
    for (const side of [-1, 1]) {
      const id = n * 2 + (side + 1) / 2;
      for (let i = 0; i < 50; i++) {
        const out = 0.4 + i * 0.9 + tileHash(i, id, 191) * 0.6;
        const x = (d: number) => riverCenter(e, out) + side * (bankWidth(e, out, side) + d);
        const z = e.z * (half + out);
        if (tileHash(i, id, 192) < 0.22) {
          for (let k = 0; k < 3; k++) {
            const sz = 0.8 + tileHash(i, id, 193 + k) * 0.6;
            q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(i, id, 196 + k) * 6.28);
            p.set(x(0.1 + tileHash(i, id, 199 + k) * 0.25), -0.04, z + (tileHash(i, id, 202 + k) - 0.5) * 0.7);
            reeds.push(new THREE.Matrix4().compose(p, q, s.set(sz, sz, sz)));
          }
        }
        if (tileHash(i, id, 205) < 0.3) {
          for (let k = 0; k < 3; k++) {
            const sz = 0.06 + tileHash(i, id, 206 + k) * 0.08;
            q.setFromEuler(new THREE.Euler(tileHash(i, id, 209 + k), tileHash(i, id, 212 + k) * 6, 0));
            p.set(x(0.15 + tileHash(i, id, 215 + k) * 0.35), 0, z + (tileHash(i, id, 218 + k) - 0.5) * 0.8);
            pebbles.push(new THREE.Matrix4().compose(p, q, s.set(sz * 1.3, sz * 0.7, sz)));
          }
        }
      }
    }
  }
  for (const [list, geo, mat] of [[reeds, reedGeometry(), reedMat], [pebbles, GEO.dodeca, lambert(0x8f8a80, { snow: true })]] as const) {
    if (list.length === 0) continue;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((mt, i) => im.setMatrixAt(i, mt));
    im.receiveShadow = true;
    im.computeBoundingSphere();
    decor.add(im);
  }
}

/** Vadi içindeki suyun harita köşesi (karo birimi) `px, py`deki derinliği ve akışı. */
type EdgeWater = (px: number, py: number) => { depth: number; fx: number; fz: number };
/** Harita kenarındaki suyun değerleri bu uzaklıkta dışarıdakine karışmış olur. */
const JOIN_LENGTH = 12;

/** Harita dışındaki su yüzeyi: kıyıdan derine `aDepth`, akış yukarıdan aşağıya. */
function riverRibbon(e: Exit, half: number, edgeWater: EdgeWater): THREE.BufferGeometry {
  const pos: number[] = [];
  const dep: number[] = [];
  const flow: number[] = [];
  const index: number[] = [];
  const cols = Math.ceil((e.w + 2.6) / 0.5);
  for (let r = 0; r <= RIVER_LENGTH; r++) {
    const cx = riverCenter(e, r);
    const hw = riverHalfWidth(e, r);
    // Akış her yerde üstten alta (+z); kıvrımda yön orta çizgiye uyar.
    const slope = (riverCenter(e, r + 0.5) - riverCenter(e, Math.max(0, r - 0.5))) * e.z;
    const len = Math.hypot(slope, 1);
    // Akış gücü içerideki suyla aynı ölçüde (geniş yerde yavaş); yoksa çizgiler dışarıda sertleşir.
    const strength = THREE.MathUtils.clamp(9 / e.w, 0.15, 1);
    const join = 1 - THREE.MathUtils.smoothstep(r, 0, JOIN_LENGTH);
    for (let k = 0; k <= cols; k++) {
      const u = (k / cols) * 2 - 1;
      const x = cx + u * (hw + 1.3);
      const s = hw - Math.abs(x - cx);
      const edge = THREE.MathUtils.clamp(s * 2, 0, 1);
      const deep = THREE.MathUtils.clamp((s - 0.5) / 3, 0, 1);
      pos.push(x, WATER_Y, e.z * (half + r));
      const own = Math.min(1, edge * 0.45 + deep * 0.55 + (edge >= 1 ? 0.12 : 0));
      // Kenarda içerideki suyun derinliği ve akışı: birleşme yerinde renk atlamaz.
      const inner = join > 0 ? edgeWater(x + half, e.z < 0 ? 0 : half * 2) : null;
      dep.push(inner ? THREE.MathUtils.lerp(own, inner.depth, join) : own);
      const fx = (slope / len) * strength;
      const fz = strength / len;
      flow.push(inner ? THREE.MathUtils.lerp(fx, inner.fx, join) : fx, inner ? THREE.MathUtils.lerp(fz, inner.fz, join) : fz);
      if (r < RIVER_LENGTH && k < cols) {
        const a = r * (cols + 1) + k;
        const b = a + cols + 1;
        if (e.z > 0) index.push(a, b, a + 1, a + 1, b, b + 1);
        else index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aDepth', new THREE.Float32BufferAttribute(dep, 1));
  geo.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}
