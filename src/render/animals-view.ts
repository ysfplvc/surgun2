import * as THREE from 'three';
import { FISH_SCHOOL, type WildAnimal } from '../data/wildlife';
import { TERRAIN } from '../data/map';
import { TICKS_PER_MONTH } from '../data/calendar';
import { ANIMALS } from '../data/livestock';
import { getMap } from '../sim/map';
import { buildingRect, layoutGrids } from '../sim/placement';
import type { GameState } from '../sim/state';
import { halfMap, tileToWorldX, tileToWorldZ } from './coords';
import { shared } from './kit';
import { articulated, coat } from './animal-materials';
import { footShadow } from './citizen-materials';
import type { Quality } from './quality';
import { animalModels, ANIMAL_KINDS, type AnimalKind, type AnimalModel } from './animal-models';

/**
 * Otlak ve yaban hayvanları (M7, M10): koyun, inek, tavuk, domuz, geyik, yaban domuzu,
 * tavşan ve sıçrayan balıklar. Yalnızca görseldir; sürü büyüklüğü simülasyondan okunur.
 * Şekiller `animal-models.ts`'te (gövde + tek bacak); yürürken bacaklar çapraz çiftler
 * hâlinde sallanır, tavşan sıçrar, duraksayınca uzun hareketsizlik aralarına kısa otlama
 * ve gagalama eylemleri yerleşir (`poseAnimal`).
 */

const RABBIT_HOP = 0.1;
const LENGTH: Record<AnimalKind, number> = { sheep: 0.83, cow: 1.17, pig: 0.84, chicken: 0.38, rabbit: 0.33, deer: 1.01, boar: 0.89 };
const NOD: Record<AnimalKind, number> = { sheep: 4.2, cow: 5.65, pig: 4.1, chicken: 2.72, rabbit: 1.48, deer: 6.86, boar: 3.86 };

/** Türe özgü yürüyüş karakteri: bacak salınımı, gövde esnemesi, yan yalpa ve özel adım boyu. */
const GAIT: Record<AnimalKind, { swing: number; bob: number; roll: number; pitch: number; stride?: number }> = {
  cow: { swing: 0.36, bob: 0.004, roll: 0.025, pitch: 0.014 },
  sheep: { swing: 0.46, bob: 0.005, roll: 0.038, pitch: 0.018 },
  pig: { swing: 0.48, bob: 0.005, roll: 0.038, pitch: 0.018 },
  chicken: { swing: 0.52, bob: 0.002, roll: 0.015, pitch: 0.018, stride: 0.11 },
  deer: { swing: 0.56, bob: 0.006, roll: 0.02, pitch: 0.02 },
  boar: { swing: 0.5, bob: 0.005, roll: 0.036, pitch: 0.02 },
  rabbit: { swing: 0.65, bob: 0, roll: 0, pitch: 0.3, stride: 0.32 },
};

/** Otlaktaki evcil hayvanların yürüyüş hızları (karo/sn). */
const LIVESTOCK_SPEED: Record<'sheep' | 'cow' | 'pig' | 'chicken', number> = {
  cow: 0.25,
  sheep: 0.34,
  pig: 0.38,
  chicken: 0.42,
};

/** Hayvanın duraksayıp beklediği süre aralığı [en az, en çok] (sn). */
const IDLE_WAIT: Record<AnimalKind, [number, number]> = {
  cow: [5.5, 12],
  sheep: [4, 8.5],
  pig: [3.5, 7],
  chicken: [1.8, 4.5],
  deer: [4, 9.5],
  boar: [3.5, 7],
  rabbit: [2.5, 6],
};

function randomWait(kind: AnimalKind): number {
  const [min, max] = IDLE_WAIT[kind];
  return min + Math.random() * (max - min);
}

/** Yumuşak geçiş (0..1 arası smoothstep). */
function smooth(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
}

/** [a, b] saniye aralığında yumuşak açılıp kapanan pencere (r: açılış/kapanış süresi). */
function windowSmooth(t: number, a: number, b: number, r: number): number {
  if (t <= a || t >= b) return 0;
  if (t < a + r) return smooth((t - a) / r);
  if (t > b - r) return smooth((b - t) / r);
  return 1;
}

/**
 * Duraksama anındaki sıralı eylemler (`phase` saniye cinsindendir).
 * Döngünün ~%70'i tamamen hareketsizdir; yalnızca kısa pencerelerde otlama/gagalama/bakınma oynar.
 */
function idlePose(kind: AnimalKind, phase: number): { pitch: number; yaw: number; drop: number } {
  if (phase === 0) return { pitch: 0, yaw: 0, drop: 0 };
  const mod = (len: number) => ((phase % len) + len) % len;

  switch (kind) {
    case 'cow': {
      // 12 sn döngü: ~8,2 sn tam hareketsiz → ~3,5 sn yavaş otlama
      const sec = mod(12);
      const graze = windowSmooth(sec, 8.2, 11.7, 0.7);
      if (graze === 0) return { pitch: 0, yaw: 0, drop: 0 };
      const chew = graze > 0.65 ? Math.sin(sec * 3.2) * 0.018 * graze : 0;
      return { pitch: -(graze * 0.2 + chew), yaw: 0, drop: graze * 0.018 };
    }
    case 'sheep': {
      // 9 sn döngü: ~6 sn tam hareketsiz → ~2,6 sn otlama
      const sec = mod(9);
      const graze = windowSmooth(sec, 6.0, 8.6, 0.5);
      if (graze === 0) return { pitch: 0, yaw: 0, drop: 0 };
      const nibble = graze > 0.6 ? Math.sin(sec * 4.0) * 0.022 * graze : 0;
      return { pitch: -(graze * 0.24 + nibble), yaw: 0, drop: graze * 0.015 };
    }
    case 'deer': {
      // 14 sn döngü: 5,5 sn sabit → 1,7 sn çevre kontrolü → 4 sn sabit → 2,4 sn otlama
      const sec = mod(14);
      const look = windowSmooth(sec, 5.5, 7.2, 0.35);
      if (look > 0) return { pitch: 0, yaw: look * Math.sin((sec - 5.5) * 2.2) * 0.22, drop: 0 };
      const graze = windowSmooth(sec, 11.2, 13.6, 0.5);
      if (graze > 0) return { pitch: -(graze * 0.26), yaw: 0, drop: graze * 0.022 };
      return { pitch: 0, yaw: 0, drop: 0 };
    }
    case 'pig':
    case 'boar': {
      // 8,5 sn döngü: ~6,2 sn tam hareketsiz → ~2 sn sakin toprak eşeleme
      const sec = mod(8.5);
      const root = windowSmooth(sec, 6.2, 8.2, 0.4);
      if (root === 0) return { pitch: 0, yaw: 0, drop: 0 };
      const dig = Math.sin((sec - 6.2) * 3.4) * 0.025 * root;
      const wiggle = Math.sin((sec - 6.2) * 2.4) * 0.06 * root;
      return { pitch: -(root * 0.17 + dig), yaw: wiggle, drop: root * 0.01 };
    }
    case 'chicken': {
      // 4,8 sn döngü: ~3,3 sn tam hareketsiz → 2 seri gagalama vuruşu
      const sec = mod(4.8);
      const peck1 = windowSmooth(sec, 3.3, 3.75, 0.12);
      const peck2 = windowSmooth(sec, 3.85, 4.3, 0.12);
      const peck = Math.max(peck1, peck2);
      if (peck === 0) return { pitch: 0, yaw: 0, drop: 0 };
      return { pitch: -peck * 0.46, yaw: 0, drop: 0 };
    }
    case 'rabbit': {
      // 7,5 sn döngü: ~6 sn tam hareketsiz → ~1,1 sn etrafı dinleme
      const sec = mod(7.5);
      const alert = windowSmooth(sec, 6.0, 7.1, 0.25);
      if (alert === 0) return { pitch: 0, yaw: 0, drop: 0 };
      return { pitch: alert * 0.09, yaw: alert * Math.sin((sec - 6.0) * 2.8) * 0.16, drop: 0 };
    }
  }
}

/**
 * Bir hayvanın gövde ve bacak matrisleri. `base`: yerdeki konum ve yön.
 * Dört ayaklıda ön sol ile arka sağ, ön sağ ile arka sol birlikte adım atar.
 */
export function poseAnimal(
  kind: AnimalKind,
  md: AnimalModel,
  base: THREE.Matrix4,
  phase: number,
  moving: boolean,
  body: THREE.Matrix4,
  legs: THREE.Matrix4[],
  idle?: ReturnType<typeof idlePose>,
): void {
  body.copy(base);
  const hipY = md.hips[0]?.[1] ?? 0.1;

  if (moving) {
    if (kind === 'rabbit') {
      // Sıçrama döngüsü: yükselirken burun yukarı ve arka ayaklar geriye, inerken öne eğim
      const u = (((phase / Math.PI) % 1) + 1) % 1;
      const air = Math.sin(u * Math.PI);
      const hop = air * RABBIT_HOP;
      const pitch = Math.cos(u * Math.PI) * GAIT.rabbit.pitch;
      body.multiply(T.makeTranslation(0, hop, 0));
      body
        .multiply(T.makeTranslation(0, hipY, 0))
        .multiply(R.makeRotationZ(pitch))
        .multiply(T.makeTranslation(0, -hipY, 0));
      md.hips.forEach((h, i) => {
        const legAngle = i < 2 ? air * 0.55 : -air * 0.78;
        legs[i]!.copy(body)
          .multiply(T.makeTranslation(h[0], h[1], h[2]))
          .multiply(R.makeRotationZ(legAngle));
      });
      return;
    }

    const g = GAIT[kind];
    const s = Math.sin(phase);
    const swing = s * g.swing;
    const bob = (1 - Math.cos(phase * 2)) * 0.5 * g.bob;
    const roll = s * g.roll;
    const pitch = kind === 'chicken' ? -0.04 + Math.sin(phase * 2) * g.pitch : Math.cos(phase * 2) * g.pitch;

    if (bob) body.multiply(T.makeTranslation(0, bob, 0));
    if (pitch || roll) {
      body.multiply(T.makeTranslation(0, hipY, 0));
      if (pitch) body.multiply(R.makeRotationZ(pitch));
      if (roll) body.multiply(R.makeRotationX(roll));
      body.multiply(T.makeTranslation(0, -hipY, 0));
    }

    // Yürürken bacaklar gövdeye bağlı kalır; gövde hareketiyle arada kopma oluşmaz.
    md.hips.forEach((h, i) => {
      const sign = md.hips.length === 2 ? (i === 0 ? 1 : -1) : i === 0 || i === 3 ? 1 : -1;
      legs[i]!.copy(body)
        .multiply(T.makeTranslation(h[0], h[1], h[2]))
        .multiply(R.makeRotationZ(sign * swing));
    });
    return;
  }

  // Duraksama: ayaklar yerde sabit, üst uçları gövdeye gömülü olduğundan eğilmede kopma olmaz.
  const amount = idle ? 0.27 : 1;
  idle ??= idlePose(kind, phase);
  if (idle.drop) body.multiply(T.makeTranslation(0, -idle.drop, 0));
  if (idle.pitch || idle.yaw) {
    body.multiply(T.makeTranslation(0, hipY, 0));
    if (idle.yaw) body.multiply(R.makeRotationY(idle.yaw * amount));
    if (idle.pitch) body.multiply(R.makeRotationZ(idle.pitch * amount));
    body.multiply(T.makeTranslation(0, -hipY, 0));
  }
  md.hips.forEach((h, i) => {
    legs[i]!.copy(base).multiply(T.makeTranslation(h[0], h[1], h[2]));
  });
}
const T = new THREE.Matrix4();
const R = new THREE.Matrix4();

/**
 * Adım evresinin ilerleyişi: kat edilen yol, hayvanın fiziksel adım açıklığına
 * (2 × kalça × sin(salınım)) bölünür ki ayaklar zeminde kaymasın.
 */
export function stridePhase(kind: AnimalKind, md: AnimalModel, distance: number): number {
  const hip = md.hips[0]?.[1] ?? 0.1;
  const g = GAIT[kind];
  const stepLen = g.stride ?? Math.max(0.11, 2 * hip * Math.sin(g.swing));
  return (distance * Math.PI) / stepLen;
}

/** Otlakta en çok kaç hayvan çizilir (tavuk otlağı 30 alır). */
const MAX_PER_PASTURE = 16;
const CAP = 600;

/** Ekranda bir yabani sürüden en çok kaç hayvan görünür ve kaç hayvana bir tane çizilir. */
const WILD_SHOWN: Record<WildAnimal, { max: number; per: number; speed: number }> = {
  deer: { max: 6, per: 4, speed: 0.62 },
  rabbit: { max: 6, per: 12, speed: 1.0 },
  boar: { max: 5, per: 3, speed: 0.42 },
};

/** Yabani hayvan avcı olmayan birini bu kadar karodan yakında görünce kaçar. */
const FEAR_RADIUS = 4;
/** Kaçarken hız çarpanı. */
const FLEE_SPEED = 2.5;

/** Sıçrayan balık: konum, yön, yaş (sn). */
interface Jump {
  x: number;
  z: number;
  dx: number;
  dz: number;
  age: number;
}
const WATER_Y = -0.14;
const JUMP_TIME = 0.9;

interface Animal {
  /** Otlak hayvanının simülasyondaki kimliği. */
  sid?: number;
  nod?: number;
  glance?: number;
  stag?: boolean;
  /** Boy (yavru küçük). */
  scale?: number;
  x: number;
  z: number;
  heading: number;
  tx: number;
  tz: number;
  wait: number;
  speed: number;
  phase: number;
  moving: boolean;
}

interface Flock {
  kind: AnimalKind;
  animals: Animal[];
  rect: { x0: number; z0: number; x1: number; z1: number };
  /** Yabani sürü: binalardan uzak durur, insandan kaçar. */
  wild?: boolean;
}

// Çitin iç tarafında barınak, yemlik, yalak ve balyaları boş tut.
function pastureClear(r: Flock['rect'], x: number, z: number, margin: number) {
  const dx = x - (r.x0 + r.x1) / 2,
    dz = z - (r.z0 + r.z1) / 2;
  if (x < r.x0 + margin || x > r.x1 - margin || z < r.z0 + margin || z > r.z1 - margin) return false;
  if (z < r.z0 + 1.45 + margin && x < r.x0 + 2.12 + margin) return false;
  if (z < r.z0 + 0.75 + margin && dx > -0.19 - margin) return false;
  if (x > r.x1 - 0.81 - margin && Math.abs(dz + 0.56) < 0.78 + margin) return false;
  return true;
}

/** Bu kar örtüsünün üstünde su buzlu sayılır (balık sıçramaz). */
const FISH_FROZEN_SNOW = 0.15;

export class AnimalsView {
  readonly group = new THREE.Group();
  private readonly models = animalModels();
  private readonly wool = coat('fleece');
  private readonly fur = coat('fur');
  private readonly feather = coat('feather');
  private readonly basic = articulated(new THREE.MeshLambertMaterial({ vertexColors: true }));
  private readonly depth = articulated(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }));
  private readonly shadows = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.58).rotateX(-Math.PI / 2), footShadow(), CAP * 5);
  private readonly shoals = new THREE.InstancedMesh(this.models.fish, new THREE.MeshBasicMaterial({ color: 0x183e42 }), 384);
  private readonly view = new THREE.Frustum();
  private readonly clip = new THREE.Matrix4();
  private readonly bounds = new THREE.Sphere(new THREE.Vector3(), 1.16);
  private fishTime = 0;
  private lastState?: GameState;
  private lastTick = -1;
  private lastLayout = -1;
  private readonly bodies = {} as Record<AnimalKind, THREE.InstancedMesh>;
  private readonly legs = {} as Record<AnimalKind, THREE.InstancedMesh>;
  private readonly body = new THREE.Matrix4();
  private readonly legMats = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  private readonly flocks = new Map<string, Flock>();
  private readonly fish: THREE.InstancedMesh;
  private jumps: Jump[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3(1, 1, 1);
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly e = new THREE.Euler();

  constructor() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const cap = (k: AnimalKind) => (k === 'deer' || k === 'rabbit' ? 300 : k === 'boar' ? 200 : CAP);
    for (const k of ANIMAL_KINDS) {
      const md = this.models[k];
      md.body.setAttribute('aMotion', new THREE.InstancedBufferAttribute(new Float32Array(cap(k) * 4), 4).setUsage(THREE.DynamicDrawUsage));
      this.bodies[k] = new THREE.InstancedMesh(md.body, this.basic, cap(k));
      this.bodies[k].customDepthMaterial = this.depth;
      this.legs[k] = new THREE.InstancedMesh(md.leg, mat, cap(k) * md.hips.length);
    }
    this.fish = new THREE.InstancedMesh(this.models.fish, mat, 64);
    this.fish.count = 0;
    this.fish.frustumCulled = false;
    this.shadows.count = this.shoals.count = 0;
    this.shadows.frustumCulled = this.shoals.frustumCulled = false;
    this.group.add(this.fish, this.shadows, this.shoals);
    for (const mesh of [...Object.values(this.bodies), ...Object.values(this.legs)]) {
      mesh.count = 0;
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  dispose() {
    const geos = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>([this.basic, this.depth, this.fur, this.wool, this.feather]);
    for (const mesh of this.group.children)
      if (mesh instanceof THREE.InstancedMesh) {
        geos.add(mesh.geometry);
        materials.add(mesh.material);
        mesh.dispose();
      }
    (this.shadows.material as THREE.MeshBasicMaterial).map?.dispose();
    for (const g of geos) g.dispose();
    for (const mat of materials) mat.dispose();
    this.group.clear();
    this.lastState = undefined;
    this.flocks.clear();
    this.jumps.length = 0;
  }

  /** `people`: yabani hayvanları ürküten köylülerin dünya konumları (avcılar hariç). */
  update(
    state: GameState,
    dt: number,
    speed: number,
    people: readonly { x: number; z: number }[] = [],
    camera?: THREE.OrthographicCamera,
    quality: Quality = 'high',
  ): void {
    const close = !camera || (camera.top - camera.bottom) / camera.zoom < 32;
    const detailed = quality !== 'low' && close;
    if (camera) this.view.setFromProjectionMatrix(this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.shadows.count = 0;
    const grids = layoutGrids(state);
    const map = getMap(state);
    const half = halfMap();
    // Hayvanın basabileceği yer: harita içi, bina, yol, su ve kaya olmayan karo.
    const open = (x: number, z: number) => {
      const tx = Math.floor(x + half);
      const ty = Math.floor(z + half);
      if (tx < 0 || ty < 0 || tx >= map.size || ty >= map.size) return false;
      const i = ty * map.size + tx;
      return grids.occupancy[i] === 0 && grids.road[i] === 0 && map.terrain[i] !== TERRAIN.water && map.terrain[i] !== TERRAIN.rock;
    };
    if (state.tick !== this.lastTick || state.layoutVersion !== this.lastLayout || state !== this.lastState) {
      this.lastState = state;
      this.lastTick = state.tick;
      this.lastLayout = state.layoutVersion;
      const seen = new Set<string>();
      for (const b of state.buildings) {
        if (b.type !== 'pasture' || !b.complete || !b.herd || b.burning > 0) continue;
        const key = `p${b.id}`;
        seen.add(key);
        const r = buildingRect(b);
        let flock = this.flocks.get(key);
        const rect = {
          x0: tileToWorldX(r.x) + 0.5,
          z0: tileToWorldZ(r.y) + 0.5,
          x1: tileToWorldX(r.x + r.w) - 0.5,
          z1: tileToWorldZ(r.y + r.h) - 0.5,
        };
        if (!flock || flock.kind !== b.herd.kind) {
          flock = { kind: b.herd.kind, animals: [], rect };
          this.flocks.set(key, flock);
        }
        flock.rect = rect;
        // Simülasyondaki her hayvan bir tane: doğan yavru belirir, ölen ya da kesilen kaybolur.
        const live = (b.herd.animals ?? []).slice(0, MAX_PER_PASTURE);
        const ids = new Set(live.map((a) => a.id));
        flock.animals = flock.animals.filter((a) => a.sid !== undefined && ids.has(a.sid));
        const have = new Map(flock.animals.map((a) => [a.sid!, a]));
        const def = ANIMALS[b.herd.kind];
        for (const s of live) {
          let a = have.get(s.id);
          if (!a) {
            // Yeni doğan yavru annesinin (rastgele bir erişkinin) yanında belirir; ötekiler otlağa dağılır.
            const newborn = state.tick - s.born < TICKS_PER_MONTH;
            const near = newborn ? flock.animals[Math.floor(Math.random() * flock.animals.length)] : undefined;
            const x = near
              ? THREE.MathUtils.clamp(near.x + (Math.random() - 0.5) * 0.6, rect.x0, rect.x1)
              : rect.x0 + Math.random() * (rect.x1 - rect.x0);
            const z = near
              ? THREE.MathUtils.clamp(near.z + (Math.random() - 0.5) * 0.6, rect.z0, rect.z1)
              : rect.z0 + Math.random() * (rect.z1 - rect.z0);
            a = {
              sid: s.id,
              x,
              z,
              heading: Math.random() * 6.28,
              tx: x,
              tz: z,
              wait: randomWait(b.herd.kind),
              speed: LIVESTOCK_SPEED[b.herd.kind],
              phase: Math.random() * 14,
              moving: false,
            };
            const margin = b.herd.kind === 'cow' ? 0.26 : 0.08;
            for (let trial = 0; trial < 24; trial++) {
              const clear = pastureClear(rect, a.x, a.z, margin);
              if (
                clear &&
                (trial > 12 || !flock.animals.some((other) => Math.hypot(other.x - a!.x, other.z - a!.z) < LENGTH[b.herd!.kind] * 0.75))
              )
                break;
              a.x = a.tx = rect.x0 + Math.random() * (rect.x1 - rect.x0);
              a.z = a.tz = rect.z0 + Math.random() * (rect.z1 - rect.z0);
            }
            if (!pastureClear(rect, a.x, a.z, margin)) {
              a.x = a.tx = (rect.x0 + rect.x1) / 2;
              a.z = a.tz = rect.z1 - 0.7;
            }
            flock.animals.push(a);
          }
          const grown = Math.min(1, (state.tick - s.born) / TICKS_PER_MONTH / def.adultMonths);
          a.scale = 0.5 + 0.5 * grown;
        }
      }
      // Yabani sürüler: sürünün karosu çevresinde (göçünce yeni yere yürürler).
      for (const h of state.wildlife?.herds ?? []) {
        if (h.n <= 0) continue;
        const key = `w${h.id}`;
        seen.add(key);
        const cfg = WILD_SHOWN[h.kind];
        const shown = Math.max(1, Math.min(cfg.max, Math.ceil(h.n / cfg.per)));
        const cx = tileToWorldX(h.x + 0.5);
        const cz = tileToWorldZ(h.y + 0.5);
        const rect = { x0: cx - 2.5, z0: cz - 2.5, x1: cx + 2.5, z1: cz + 2.5 };
        let flock = this.flocks.get(key);
        if (!flock) {
          flock = { kind: h.kind, animals: [], rect, wild: true };
          this.flocks.set(key, flock);
        }
        if (flock.rect.x0 !== rect.x0 || flock.rect.z0 !== rect.z0) {
          // Göç: herkes yeni alana yürür.
          flock.rect = rect;
          for (const a of flock.animals) {
            a.tx = rect.x0 + Math.random() * 5;
            a.tz = rect.z0 + Math.random() * 5;
            a.wait = Math.random();
          }
        }
        while (flock.animals.length < shown) {
          const x = rect.x0 + Math.random() * 5;
          const z = rect.z0 + Math.random() * 5;
          flock.animals.push({
            x,
            z,
            heading: Math.random() * 6.28,
            tx: x,
            tz: z,
            wait: randomWait(h.kind),
            speed: cfg.speed,
            stag: h.kind === 'deer' && flock.animals.length % 3 === 0,
            phase: Math.random() * 14,
            moving: false,
          });
        }
        flock.animals.length = shown;
      }
      for (const id of this.flocks.keys()) if (!seen.has(id)) this.flocks.delete(id);
    }
    const step = Math.min(dt, 0.1) * (speed > 0 ? Math.min(speed, 2) : 0);
    const counts: Record<AnimalKind, number> = { sheep: 0, cow: 0, chicken: 0, pig: 0, deer: 0, rabbit: 0, boar: 0 };
    const legCounts: Record<AnimalKind, number> = { sheep: 0, cow: 0, chicken: 0, pig: 0, deer: 0, rabbit: 0, boar: 0 };
    for (const flock of this.flocks.values()) {
      const kind = flock.kind;
      const md = this.models[kind];
      const bodies = this.bodies[kind];
      const legs = this.legs[kind];
      bodies.material = detailed ? (kind === 'sheep' ? this.wool : kind === 'chicken' ? this.feather : this.fur) : this.basic;
      const motion = md.body.getAttribute('aMotion');
      const { x0, z0, x1, z1 } = flock.rect;
      for (const a of flock.animals) {
        let hurry = 1;
        if (step > 0 && flock.wild) {
          let near: { x: number; z: number } | null = null;
          let best = FEAR_RADIUS * FEAR_RADIUS;
          for (const p of people) {
            const d = (p.x - a.x) ** 2 + (p.z - a.z) ** 2;
            if (d < best) {
              best = d;
              near = p;
            }
          }
          if (near) {
            const away = Math.atan2(a.z - near.z, a.x - near.x);
            for (const off of [0, 0.8, -0.8, 1.6, -1.6]) {
              const nx = a.x + Math.cos(away + off) * 1.5;
              const nz = a.z + Math.sin(away + off) * 1.5;
              if (!open(nx, nz) || !open((a.x + nx) / 2, (a.z + nz) / 2)) continue;
              a.tx = nx;
              a.tz = nz;
              a.wait = 0;
              hurry = FLEE_SPEED;
              break;
            }
          }
        }
        if (step > 0) {
          a.moving = false;
          if (a.wait > 0) {
            a.wait -= step;
            // Duraksama döngüsü gerçek saniye hızında ilerler.
            a.phase += step;
          } else {
            const dx = a.tx - a.x;
            const dz = a.tz - a.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.05) {
              // Türe özgü otlama/dinlenme molası, sonra yakında yeni bir nokta.
              a.wait = randomWait(kind);
              a.tx = THREE.MathUtils.clamp(a.x + (Math.random() - 0.5) * 3, x0, x1);
              a.tz = THREE.MathUtils.clamp(a.z + (Math.random() - 0.5) * 3, z0, z1);
              if (!flock.wild) {
                const margin = kind === 'cow' ? 0.26 : 0.08;
                for (let trial = 0; trial < 8; trial++) {
                  if (
                    pastureClear(flock.rect, a.tx, a.tz, margin) &&
                    pastureClear(flock.rect, (a.tx + a.x) * 0.5, (a.tz + a.z) * 0.5, margin)
                  )
                    break;
                  a.tx = THREE.MathUtils.clamp(a.x + (Math.random() - 0.5) * 2, x0, x1);
                  a.tz = THREE.MathUtils.clamp(a.z + (Math.random() - 0.5) * 2, z0, z1);
                }
              }
              if (flock.wild && !open(a.tx, a.tz)) {
                a.tx = x0 + Math.random() * (x1 - x0);
                a.tz = z0 + Math.random() * (z1 - z0);
                if (!open(a.tx, a.tz)) {
                  a.tx = a.x;
                  a.tz = a.z;
                }
              }
            } else if (
              !flock.wild &&
              !pastureClear(
                flock.rect,
                a.x + dx * Math.min(0.12 / dist, 1),
                a.z + dz * Math.min(0.12 / dist, 1),
                kind === 'cow' ? 0.26 : 0.08,
              )
            ) {
              a.tx = a.x;
              a.tz = a.z;
            } else if (flock.wild && open(a.x, a.z) && !open(a.x + (dx / dist) * 0.3, a.z + (dz / dist) * 0.3)) {
              // Önünde bina, yol ya da su var: durur, sonra başka yön seçer.
              a.tx = a.x;
              a.tz = a.z;
            } else {
              const mv = Math.min(dist, a.speed * hurry * step);
              a.x += (dx / dist) * mv;
              a.z += (dz / dist) * mv;
              a.phase += stridePhase(kind, md, mv);
              a.moving = true;
              const want = Math.atan2(-dz, dx);
              let diff = want - a.heading;
              diff = Math.atan2(Math.sin(diff), Math.cos(diff));
              a.heading += diff * Math.min(1, step * 5);
            }
          }
        }
        if (counts[kind] >= bodies.instanceMatrix.count) continue;
        // Üstüne bina kurulan hayvan çizilmez (sürü ay başında uzaklaşır).
        if (flock.wild && !open(a.x, a.z)) continue;
        this.bounds.center.set(a.x, 0.38, a.z);
        if (camera && !this.view.intersectsSphere(this.bounds)) continue;
        this.p.set(a.x, 0.009, a.z);
        this.q.setFromAxisAngle(this.up, a.heading);
        if (detailed && this.shadows.count < this.shadows.instanceMatrix.count) {
          this.s.setScalar(LENGTH[kind] * (a.scale ?? 1));
          this.shadows.setMatrixAt(this.shadows.count++, this.m.compose(this.p, this.q, this.s));
        }
        this.s.setScalar(a.scale ?? 1);
        const idle = a.moving ? undefined : idlePose(kind, a.phase);
        const angle = idle ? idle.pitch * NOD[kind] : 0.075 * Math.cos(a.phase * 2);
        const look = idle ? idle.yaw * 1.45 + 0.081 * Math.sin(a.phase * 1.81) : 0;
        const k = Math.min(1, step * (kind === 'chicken' ? 32 : 14));
        a.nod = (a.nod ?? angle) * (1 - k) + angle * k;
        a.glance = (a.glance ?? look) * (1 - k) + look * k;
        motion.setXYZW(counts[kind], a.nod, a.glance, detailed ? 0.58 * Math.sin(a.phase * 2.72) : 0, a.stag ? 1 : 0);
        poseAnimal(kind, md, this.m.compose(this.p, this.q, this.s), a.phase, a.moving, this.body, this.legMats, idle);
        bodies.setMatrixAt(counts[kind]++, this.body);
        for (let i = 0; i < md.hips.length; i++) legs.setMatrixAt(legCounts[kind]++, this.legMats[i]!);
      }
    }
    this.s.setScalar(1);
    this.shadows.instanceMatrix.needsUpdate = this.shadows.count > 0;
    this.updateFish(state, step, detailed);
    for (const kind of ANIMAL_KINDS) {
      this.bodies[kind].geometry.getAttribute('aMotion').needsUpdate = counts[kind] > 0;
      this.bodies[kind].count = counts[kind];
      this.legs[kind].count = legCounts[kind];
      this.bodies[kind].instanceMatrix.needsUpdate = true;
      this.legs[kind].instanceMatrix.needsUpdate = true;
    }
  }

  /** Balık sürülerinin üstünde ara sıra sıçrayan balıklar (sürü büyüdükçe sık). */
  private updateFish(state: GameState, step: number, detailed: boolean): void {
    // Nehir buz tutarken (kar örtüsü belirginken) balık sıçramaz.
    const frozen = shared.snow.value > FISH_FROZEN_SNOW;
    this.fishTime += step;
    this.shoals.count = 0;
    if (detailed && !frozen)
      for (const school of state.wildlife?.fish ?? []) {
        if (school.n <= 0) continue;
        const count = Math.min(6, Math.ceil((school.n * 6) / FISH_SCHOOL.capacity));
        for (let k = 0; k < count && this.shoals.count < this.shoals.instanceMatrix.count; k++) {
          const a = this.fishTime * 0.54 + school.id + k * 0.34,
            r = 0.11 + 0.046 * k;
          this.p.set(
            tileToWorldX(school.x + 0.5 + Math.cos(a) * r),
            WATER_Y - 0.034 - 0.007 * k,
            tileToWorldZ(school.y + 0.5 + Math.sin(a) * r),
          );
          this.q.setFromAxisAngle(this.up, -a - Math.PI / 2 + 0.13 * Math.sin(this.fishTime * 6 + k));
          this.s.setScalar(0.55 + 0.06 * k);
          this.shoals.setMatrixAt(this.shoals.count++, this.m.compose(this.p, this.q, this.s));
        }
      }
    this.s.setScalar(1);
    this.shoals.instanceMatrix.needsUpdate = this.shoals.count > 0;
    if (frozen) this.jumps.length = 0;
    if (step > 0) {
      for (const s of frozen ? [] : (state.wildlife?.fish ?? [])) {
        if (this.jumps.length >= this.fish.instanceMatrix.count) break;
        if (Math.random() > step * 0.35 * (s.n / FISH_SCHOOL.capacity)) continue;
        const a = Math.random() * Math.PI * 2;
        this.jumps.push({
          x: tileToWorldX(s.x + 0.2 + Math.random() * 0.6),
          z: tileToWorldZ(s.y + 0.2 + Math.random() * 0.6),
          dx: Math.cos(a),
          dz: Math.sin(a),
          age: 0,
        });
      }
      for (const j of this.jumps) j.age += step;
      this.jumps = this.jumps.filter((j) => j.age < JUMP_TIME);
    }
    let n = 0;
    for (const j of this.jumps) {
      const t = j.age / JUMP_TIME;
      this.p.set(j.x + j.dx * t * 0.7, WATER_Y + Math.sin(t * Math.PI) * 0.45, j.z + j.dz * t * 0.7);
      // Kavis boyunca baş önce yukarı, sonra aşağı; havada hafif kuyruk çırpma yalpası.
      const wiggle = Math.sin(t * 24) * 0.16;
      this.e.set(wiggle, Math.atan2(-j.dz, j.dx), (0.5 - t) * 2.2, 'YXZ');
      this.q.setFromEuler(this.e);
      this.fish.setMatrixAt(n++, this.m.compose(this.p, this.q, this.s));
    }
    this.fish.count = n;
    this.fish.instanceMatrix.needsUpdate = true;
  }
}
