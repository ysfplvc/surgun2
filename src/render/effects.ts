import * as THREE from 'three';
import type { BuildingType } from '../data/buildings';
import { TICKS_PER_DAY, TICKS_PER_MONTH } from '../data/calendar';
import { dateFromTick } from '../sim/calendar';
import { occupancyByHome } from '../sim/queries';
import type { GameState } from '../sim/state';
import type { SmokeSource } from './buildings-view';
import { tileHash } from './coords';
import { shared, particleTexture } from './materials';
import type { LightAnchor } from './kit';

/**
 * Görsel efektler (M7): baca dumanı ve hava (kar, yağmur, düşen yapraklar).
 * Yalnızca görseldir; rastgelelik Math.random ile yapılır ve simülasyonu etkilemez.
 */

/** Ateşle çalışan atölyeler: içeride işçi varken tüter. */
const FIRE_WORKSHOPS: ReadonlySet<BuildingType> = new Set<BuildingType>([
  'bakery',
  'smelter',
  'charcoal_kiln',
  'blacksmith',
  'brewery',
  'smokehouse',
  'brick_kiln',
  'bathhouse',
  'healer_hut',
  'tavern',
  'monastery',
]);

const SMOKE_CAP = 600;
const PARTICLE_CAP = 1600;

interface Puff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  spin: number;
}

interface Emitter {
  pos: THREE.Vector3;
  /** Saniyede çıkan duman topağı. */
  rate: number;
  acc: number;
  heavy: boolean;
}

export type Weather = 'clear' | 'snow' | 'rain' | 'leaves';

/** Yağış parçacığı. u ve v ekrandaki yeri (-1…1: soldan sağa, yukarıdan aşağı), y yükseklik. */
interface Drop {
  u: number;
  y: number;
  v: number;
  vy: number;
  phase: number;
}

/** Yağışın tam başlaması ya da dinmesi (gerçek saniye). */
const WEATHER_FADE_SECONDS = 5;
/** Parçacık boyu ve düşme kutusu bu görünüm yüksekliğinde 1'dir. */
const WEATHER_REFERENCE_VIEW = 24;

/** Her grup tek çizim. Kamera yönü ve ömür boyu değişen alfa örnek başına verilir. */
function particles(map: THREE.Texture, color: number, capacity: number, additive = false) {
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.setAttribute('aOpacity', new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.MeshBasicMaterial({
    map, color, transparent: true, depthWrite: false, toneMapped: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute float aOpacity; varying float vOpacity;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvOpacity = aOpacity;');
    shader.fragmentShader = 'varying float vOpacity;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vOpacity;');
  };
  const mesh = new THREE.InstancedMesh(geo, mat, capacity);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

export class EffectsView {
  readonly group = new THREE.Group();
  private readonly smokeMap = particleTexture('smoke');
  private readonly glowMap = particleTexture('halo');
  private readonly smoke = particles(this.smokeMap, 0xded8d0, SMOKE_CAP);
  private readonly halo = particles(this.glowMap, 0xff8b27, 1024, true);
  private readonly spill = particles(this.glowMap, 0xff9e3c, 1024);
  private readonly horizontal = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  private readonly lamps = Array.from({ length: 3 }, () => new THREE.PointLight(0xff953c, 0));
  private readonly best: LightAnchor[] = [];
  private readonly scores = new Float32Array(this.lamps.length);
  private lightCount = 0;
  private readonly smokeSun = new THREE.Color(0xe2ddd7);
  private readonly smokeSnow = new THREE.Color(0x948f91);
  private readonly puffs: Puff[] = Array.from({ length: SMOKE_CAP }, () =>
    ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, age: 0, life: 0, size: 0, spin: 0 }));
  private puffCount = 0;
  private emitters: Emitter[] = [];
  private emittersKey = '';

  private readonly snowMesh: THREE.InstancedMesh;
  private readonly rainMesh: THREE.InstancedMesh;
  private readonly leafMesh: THREE.InstancedMesh;
  private readonly drops: Drop[] = [];
  weather: Weather = 'clear';
  /** Şu an ekranda olan yağış ve yoğunluğu (0…1); hava değişince eskisi dinip yenisi başlar. */
  private falling: Weather = 'clear';
  private strength = 0;
  private lastFocus: THREE.Vector3 | null = null;
  /** Parçacık bütçesi çarpanı (kalite ayarı). */
  private budget = 1;

  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly e = new THREE.Euler();

  constructor() {
    this.smoke.renderOrder = 4;
    this.halo.renderOrder = 2;
    this.spill.renderOrder = 1;
    this.group.add(this.smoke, this.halo, this.spill, ...this.lamps);

    const flake = new THREE.OctahedronGeometry(0.05, 0);
    this.snowMesh = new THREE.InstancedMesh(flake, new THREE.MeshBasicMaterial({ color: 0xffffff }), PARTICLE_CAP);
    const drop = new THREE.BoxGeometry(0.02, 0.45, 0.02);
    this.rainMesh = new THREE.InstancedMesh(drop, new THREE.MeshBasicMaterial({ color: 0x9fb4c6, transparent: true, opacity: 0.55 }), PARTICLE_CAP);
    const leaf = new THREE.PlaneGeometry(0.14, 0.09);
    this.leafMesh = new THREE.InstancedMesh(leaf, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }), 300);
    const c = new THREE.Color();
    const leafColors = [0xd2782c, 0xb5522a, 0xe0a83a, 0x9a6a2a];
    for (let i = 0; i < 300; i++) this.leafMesh.setColorAt(i, c.setHex(leafColors[i % leafColors.length]!));
    for (const mesh of [this.snowMesh, this.rainMesh, this.leafMesh]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  setBudget(k: number, lights: number): void {
    this.budget = k;
    this.puffCount = Math.min(this.puffCount, Math.floor(SMOKE_CAP * k));
    this.lightCount = Math.min(lights, this.lamps.length);
    this.lamps.forEach((light, i) => { light.visible = i < this.lightCount; });
  }

  /** Işık sayısı yalnız kalite değiştiğinde değişir. Diğer ışıklar sıfır şiddetle havuzda bekler. */
  private updateLights(anchors: LightAnchor[], focus: THREE.Vector3, camera: THREE.OrthographicCamera, reach: number): void {
    const time = shared.time.value;
    this.halo.count = this.spill.count = 0;
    this.scores.fill(Infinity);
    const eye = camera.matrixWorld.elements;
    for (const a of anchors) {
      const p = a.pos;
      const d2 = (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2;
      if (d2 > reach * reach) continue;
      const fire = a.kind === 'bonfire', win = a.kind === 'window';
      const phase = time * 8 + p.x * 5 + p.z * 3;
      const pulse = win ? 1 : 1 + 0.085 * Math.sin(phase) + 0.06 * Math.sin(phase * 2.37);
      const size = fire ? 1.8 : win ? 0.84 : 1.05;
      // Parıltı camın hemen önünde. Duvarın arkasındaki ışıkları derinlik sınaması örter.
      this.p.set(p.x + eye[8]! * 0.085, p.y + eye[9]! * 0.085, p.z + eye[10]! * 0.085);
      this.s.set(size * pulse, size * pulse, 1);
      this.put(this.halo, camera.quaternion, (win ? 0.36 : 0.63) * pulse);
      this.p.set(p.x, fire ? 0.061 : 0.012, p.z);
      this.s.set(size * 1.93, size * 1.93, 1);
      this.put(this.spill, this.horizontal, (win ? 0.29 : 0.44) * pulse);

      if (fire) {
        for (let i = 0; i < Math.floor(9 * this.budget); i++) {
          const t = (time * 0.74 + i * 0.38197) % 1;
          this.p.set(p.x + t * 0.24 + Math.cos(i * 3 + t * 6) * 0.14, p.y + 1.04 * t, p.z + 0.19 * Math.sin(i * 7 + t * 3));
          this.s.set(0.055, 0.105, 1);
          this.put(this.halo, camera.quaternion, 1 - t * t);
        }
      }

      // Merkeze yakın, güçlü kaynaklara öncelik ver. Aynı kaynağa iki lamba ayırma.
      let score = (1 + d2) * (fire ? 0.12 : win ? 3 : 1);
      let candidate = a;
      for (let i = 0; i < this.lightCount; i++) {
        if (score >= this.scores[i]!) continue;
        const next = this.best[i];
        this.best[i] = candidate;
        const prev = this.scores[i]!;
        this.scores[i] = score;
        if (!next || !Number.isFinite(prev)) break;
        score = prev;
        candidate = next;
      }
    }
    for (let i = 0; i < this.lightCount; i++) {
      const light = this.lamps[i]!;
      light.intensity = 0;
      if (!Number.isFinite(this.scores[i]!)) continue;
      const a = this.best[i]!;
      const fire = a.kind === 'bonfire', win = a.kind === 'window';
      light.position.copy(a.pos);
      light.position.y += fire ? 0.17 : 0.09;
      light.distance = fire ? 3.2 : win ? 1.2 : 1.9;
      light.intensity = (fire ? 2.75 : win ? 0.21 : 0.74) * (1 + 0.12 * Math.sin(time * 10 + a.pos.x));
    }
    this.flush(this.halo);
    this.flush(this.spill);
  }

  private put(mesh: THREE.InstancedMesh, rotation: THREE.Quaternion, opacity: number): void {
    if (mesh.count >= mesh.instanceMatrix.count) return;
    mesh.geometry.getAttribute('aOpacity').setX(mesh.count, opacity);
    mesh.setMatrixAt(mesh.count++, this.m.compose(this.p, rotation, this.s));
  }

  private flush(mesh: THREE.InstancedMesh): void {
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    const opacity = mesh.geometry.getAttribute('aOpacity') as THREE.InstancedBufferAttribute;
    mesh.instanceMatrix.clearUpdateRanges();
    mesh.instanceMatrix.addUpdateRange(0, 16 * mesh.count);
    mesh.instanceMatrix.needsUpdate = true;
    opacity.clearUpdateRanges();
    opacity.addUpdateRange(0, mesh.count);
    opacity.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.smoke, this.halo, this.spill, this.snowMesh, this.rainMesh, this.leafMesh]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
    this.smokeMap.dispose();
    this.glowMap.dispose();
    this.best.length = 0;
  }

  /** Hangi bacaların tüttüğünü belirler (ayda bir ya da bina değişince). */
  private updateEmitters(state: GameState, sources: SmokeSource[], version: number): void {
    const month = Math.floor(state.tick / TICKS_PER_MONTH);
    const key = `${version}|${month}|${state.citizens.length}`;
    if (key === this.emittersKey) return;
    this.emittersKey = key;
    const { season } = dateFromTick(state.tick);
    const cold = season === 'winter' || season === 'autumn';
    const occupied = occupancyByHome(state);
    const workers = new Map<number, number>();
    for (const c of state.citizens) if (c.jobBuildingId !== null) workers.set(c.jobBuildingId, (workers.get(c.jobBuildingId) ?? 0) + 1);
    this.emitters = [];
    for (const src of sources) {
      let rate = 0;
      let heavy = false;
      if (src.burning) {
        rate = 6;
        heavy = true;
      } else if (src.type === 'house' || src.type === 'stone_house' || src.type === 'tent') {
        if ((occupied.get(src.buildingId) ?? 0) > 0) rate = cold ? 1.4 : 0.45;
      } else if (src.type === 'town_square') rate = 1.75;
      else if (FIRE_WORKSHOPS.has(src.type)) {
        if ((workers.get(src.buildingId) ?? 0) > 0) rate = 1.6;
      } else rate = 0.6;
      if (rate > 0) this.emitters.push({ pos: src.pos, rate, acc: Math.random(), heavy });
    }
  }

  update(state: GameState, sources: SmokeSource[], anchors: LightAnchor[], version: number, dt: number, focus: THREE.Vector3, camera: THREE.OrthographicCamera): void {
    const viewHeight = camera.top - camera.bottom;
    this.updateEmitters(state, sources, version);
    const wind = shared.wind.value;
    // Duman: oyun durunca da süzülmeye devam eder (canlı görünsün).
    const step = Math.min(dt, 0.1);
    const reach = Math.max(viewHeight * 1.45, camera.right * 1.5);
    this.updateLights(anchors, focus, camera, reach);
    for (const e of this.emitters) {
      if (Math.abs(e.pos.x - focus.x) > reach || Math.abs(e.pos.z - focus.z) > reach) continue;
      e.acc += e.rate * step * (0.55 + 1.85 * this.budget);
      while (e.acc >= 1 && this.puffCount < SMOKE_CAP * this.budget) {
        e.acc -= 1;
        const pf = this.puffs[this.puffCount++]!;
        pf.x = e.pos.x + (Math.random() - 0.5) * 0.1;
        pf.y = e.pos.y;
        pf.z = e.pos.z + (Math.random() - 0.5) * 0.1;
        pf.vx = 0.25 * wind + (Math.random() - 0.5) * 0.1;
        pf.vz = 0.12 * wind + (Math.random() - 0.5) * 0.1;
        pf.age = 0;
        pf.life = (e.heavy ? 3.5 : 4.5) + Math.random() * 1.5;
        pf.size = e.heavy ? 0.86 : 0.55;
        pf.spin = Math.random() * 6.28;
      }
      if (e.acc > 1) e.acc = 1;
    }
    this.smoke.count = 0;
    (this.smoke.material as THREE.MeshBasicMaterial).color.lerpColors(this.smokeSun, this.smokeSnow, shared.snow.value);
    for (let i = this.puffCount - 1; i >= 0; i--) {
      const pf = this.puffs[i]!;
      pf.age += step;
      if (pf.age >= pf.life) {
        this.puffs[i] = this.puffs[--this.puffCount]!;
        this.puffs[this.puffCount] = pf;
        continue;
      }
      const t = pf.age / pf.life;
      pf.y += step * (0.55 - t * 0.2);
      pf.x += pf.vx * step * (0.3 + t);
      pf.z += pf.vz * step * (0.3 + t);
      const k = pf.size * (0.54 + t * 2.95);
      this.p.set(pf.x + 0.06 * Math.sin(pf.spin + t * 5), pf.y, pf.z);
      this.e.set(0, 0, pf.spin + t * 1.4);
      this.q.setFromEuler(this.e).premultiply(camera.quaternion);
      this.s.set(k, k * 1.19, 1);
      const fade = THREE.MathUtils.smoothstep(t, 0, 0.1) * (1 - t) ** 1.65;
      this.put(this.smoke, this.q, fade * (pf.size > 0.6 ? 0.76 : 0.65));
    }
    this.flush(this.smoke);

    this.updateWeather(step, focus, camera);
  }

  /**
   * Hava: parçacıklar ekrana göre dağılır, böylece her yakınlıkta aynı sıklıkta görünür
   * (yakınlaştırırken ortada yığılma ya da boş köşe olmaz).
   */
  private updateWeather(dt: number, focus: THREE.Vector3, camera: THREE.OrthographicCamera): void {
    // Hava değişince önce eskisi diner, sonra yenisi yavaşça başlar.
    const fade = dt / WEATHER_FADE_SECONDS;
    if (this.falling === this.weather) this.strength = Math.min(1, this.strength + fade);
    else {
      this.strength = Math.max(0, this.strength - fade);
      if (this.strength === 0) {
        this.falling = this.weather;
        this.drops.length = 0;
      }
    }
    const kind = this.falling;
    const mesh = kind === 'snow' ? this.snowMesh : kind === 'rain' ? this.rainMesh : kind === 'leaves' ? this.leafMesh : null;
    for (const x of [this.snowMesh, this.rainMesh, this.leafMesh]) if (x !== mesh) x.count = 0;

    // Kameranın yere izdüşen "ekranda sağ" ve "ekranda aşağı" yönleri.
    const axes = camera.matrixWorld.elements;
    const rx = axes[0]!;
    const rz = axes[2]!;
    const dx = -rz;
    const dz = rx;
    const sinEl = Math.max(0.3, axes[9]!);
    const cosEl = Math.sqrt(1 - Math.min(1, sinEl * sinEl));

    const viewHeight = camera.top - camera.bottom;
    const zoom = THREE.MathUtils.clamp(viewHeight / WEATHER_REFERENCE_VIEW, 0.2, 2);
    const top = 9 * Math.min(1.5, zoom);
    const halfW = (camera.right - camera.left) * 0.55;
    // Yüksekteki parçacık ekranda yukarıda görünür: alt ve üst kenar boş kalmasın diye pay.
    const lift = (top / 2) * (cosEl / sinEl);
    const halfD = (viewHeight * 0.55) / sinEl + lift;

    // Kamera kaydırılınca yağış yerinde kalır (dünyayla birlikte kayar).
    const last = this.lastFocus;
    const moveX = last ? focus.x - last.x : 0;
    const moveZ = last ? focus.z - last.z : 0;
    if (last) last.copy(focus);
    else this.lastFocus = focus.clone();
    if (!mesh) return;

    const cap = Math.floor((kind === 'leaves' ? 120 : kind === 'rain' ? 900 : 1100) * this.budget);
    while (this.drops.length < cap) {
      this.drops.push({
        u: Math.random() * 2 - 1,
        y: Math.random(),
        v: Math.random() * 2 - 1,
        vy: kind === 'rain' ? 9 + Math.random() * 3 : kind === 'snow' ? 0.7 + Math.random() * 0.5 : 0.5 + Math.random() * 0.4,
        phase: Math.random() * 6.28,
      });
    }
    if (this.drops.length > cap) this.drops.length = cap;
    const count = Math.floor(cap * this.strength);
    const wind = shared.wind.value;
    const time = shared.time.value;
    const shiftU = (moveX * rx + moveZ * rz) / halfW;
    const shiftV = (moveX * dx + moveZ * dz) / halfD;
    const size = THREE.MathUtils.clamp(Math.pow(zoom, 0.7), 0.3, 1.6);
    // Yakınken düşüş yavaşlatılır ki ekranda uçup gitmesin.
    const speed = THREE.MathUtils.clamp(Math.sqrt(zoom), 0.45, 1);
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i]!;
      let driftX = 0;
      let driftZ = 0;
      if (kind === 'rain') driftX = wind * 1.2;
      else {
        driftX = Math.sin(time * 0.8 + d.phase) * 0.35 + wind * 0.4;
        driftZ = Math.cos(time * 0.6 + d.phase) * 0.25;
      }
      // y 0…1 arası tutulur; gerçek yükseklik kutu boyuyla çarpılır.
      d.y -= (d.vy * speed * dt) / top;
      d.u += ((driftX * rx + driftZ * rz) * speed * dt) / halfW - shiftU;
      d.v += ((driftX * dx + driftZ * dz) * speed * dt) / halfD - shiftV;
      if (d.y < 0) {
        d.y += 1;
        d.u = Math.random() * 2 - 1;
        d.v = Math.random() * 2 - 1;
      }
      // Ekrandan çıkan parçacık karşı kenardan yeniden girer.
      d.u = ((((d.u + 1) % 2) + 2) % 2) - 1;
      d.v = ((((d.v + 1) % 2) + 2) % 2) - 1;
      if (i >= count) continue;
      const right = d.u * halfW;
      const down = d.v * halfD + lift;
      this.p.set(focus.x + rx * right + dx * down, d.y * top, focus.z + rz * right + dz * down);
      if (kind === 'leaves') {
        this.e.set(time * 2 + d.phase, time * 1.3 + d.phase, time + d.phase);
        this.q.setFromEuler(this.e);
      } else if (kind === 'rain') {
        this.e.set(0, 0, -wind * 0.12);
        this.q.setFromEuler(this.e);
      } else this.q.identity();
      mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.set(size, size, size)));
    }
    mesh.count = count;
    mesh.instanceMatrix.needsUpdate = true;
  }
}

/**
 * Günün havası: takvimden ve yıl karakterinden, gün başına sabit (aynı gün hep aynı görünür).
 * Yalnızca görseldir; hasat ve sağlık simülasyonda hesaplanır.
 */
export function weatherFor(state: GameState, snow: number): Weather {
  const date = dateFromTick(state.tick);
  const day = Math.floor(state.tick / TICKS_PER_DAY);
  const roll = tileHash(day, state.seed & 0xffff, 71);
  // Yağış bir süre sürsün: 10 günlük bloklar (1x hızda ~20 sn).
  const block = tileHash(Math.floor(day / 10), state.seed & 0xffff, 72);
  const wet = state.weather.yearType === 'wet';
  const dry = state.weather.yearType === 'dry';
  if (date.season === 'winter' || snow > 0.6) return block < (state.weather.harshWinter ? 0.6 : 0.42) ? 'snow' : 'clear';
  if (date.season === 'autumn') {
    if (block < (wet ? 0.35 : 0.2)) return 'rain';
    return roll < 0.5 ? 'leaves' : 'clear';
  }
  const rainChance = wet ? 0.3 : dry ? 0.04 : 0.14;
  return block < rainChance ? 'rain' : 'clear';
}
