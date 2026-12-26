import * as THREE from 'three';
import { AGE_ADULT, AGE_ELDER, AGE_WORK } from '../data/population';
import { ageOf } from '../sim/queries';
import type { Act, Carry, Citizen, GameState } from '../sim/state';
import { CLOTH_COLORS, GREY_HAIR, HAIR_COLORS, RIG, type Look, type Torso, type Role, type CitizenModels } from './citizen-models';

/**
 * Köylü iskeleti: HAREKET. Şekiller `citizen-models.ts`'te; burada her karede
 * parçaların matrisleri (eklemlerden dönüşleri) hesaplanır. Oyundaki köylüler
 * (`citizens-view.ts`) ve model vitrini aynı kodu kullanır. Yalnızca görüntü.
 */

/** Köylünün görünüşü (durumdan türetilir, saklanmaz). */
export interface Appearance {
  look: Look;
  torso: Torso;
  /** Bütün boy çarpanı (çocuk 0,68; genç 0,86). */
  scale: number;
  cloth: number;
  hair: number;
  elder: boolean;
  child: boolean;
}

/** Bir anlık hareket girdisi. */
export interface PoseInput {
  walking: boolean;
  /** Yürüme evresi (radyan; adım başına π). */
  step: number;
  /** İş başında yapılan hareket (yoksa null). */
  act: Act | null;
  /** İş hareketi evresi (saniye benzeri, sürekli artar). */
  work: number;
  /** Elde/sırtta taşınan yük (yürürken). */
  carry: Carry | null;
  /** Yük el arabasında. */
  barrow: boolean;
  speed?: number;
  gait?: GroundGait;
  time?: number;
  look?: number;
  chat?: boolean;
  warm?: boolean;
  feast?: 'drum' | 'dance';
  foundation?: boolean;
  climb?: boolean;
  sow?: boolean;
  crate?: boolean;
  role?: Role;
  harvest?: boolean;
}

/** Bir tam döngüde iki basış. Destek ayağının dünya koordinatı dönüşlerde de sabit kalır. */
export class GroundGait {
  private x = 0;
  private z = 0;
  private anchorX = 0;
  private anchorZ = 0;
  private ready = false;
  private stance = -1;
  phase = 0;
  blend = 0;
  speed = 0;
  plantedX = 0;
  plantedZ = 0;
  reach = 0;

  advance(x: number, z: number, heading: number, app: Appearance, dt: number, hidden: boolean) {
    const dx = x - this.x, dz = z - this.z;
    this.x = x;
    this.z = z;
    if (!this.ready || hidden) {
      this.ready = !hidden;
      this.stance = -1;
      this.blend = this.speed = 0;
      return;
    }
    if (dt <= 0) return;
    const distance = Math.hypot(dx, dz);
    this.speed += (Math.min(1.1, distance * 0.64 / dt) - this.speed) * (1 - Math.exp(-dt * 18));
    if (distance < 0.000001) {
      this.blend *= Math.exp(-dt * 14);
      this.stance = -1;
      return;
    }
    const reach = this.reach = (RIG.thigh + RIG.shin) * (app.elder ? 0.28 : app.child ? 0.34 : 0.38);
    const stride = 4 * reach * app.scale;
    this.phase = (this.phase + distance / stride * Math.PI * 2) % (2 * Math.PI);
    const side = this.phase < Math.PI ? 1 : -1;
    const c = Math.cos(heading), s = Math.sin(heading);
    if (side !== this.stance || distance >= stride / 2) {
      const forward = reach * (1 - 2 * ((this.phase / Math.PI) % 1));
      this.anchorX = x + app.scale * (forward * c + side * RIG.legSide * s);
      this.anchorZ = z + app.scale * (-forward * s + side * RIG.legSide * c);
      this.stance = side;
    }
    const ax = (this.anchorX - x) / app.scale, az = (this.anchorZ - z) / app.scale;
    this.plantedX = ax * c - az * s;
    this.plantedZ = ax * s + az * c - side * RIG.legSide;
    this.blend = 1;
  }
}

export const CHILD_SCALE = 0.68;
const YOUTH_SCALE = 0.86;

export function appearanceOf(state: GameState, c: Citizen): Appearance {
  const age = ageOf(state, c);
  const female = c.gender === 'F';
  const child = age < AGE_WORK;
  const elder = age >= AGE_ELDER;
  const look: Look = child ? (female ? 'girl' : 'boy') : elder ? (female ? 'oldWoman' : 'oldMan') : female ? 'woman' : 'man';
  const torso: Torso = female ? 'female' : 'male';
  const cloth = CLOTH_COLORS[torso];
  return {
    look,
    torso,
    scale: child ? CHILD_SCALE : age < AGE_ADULT ? YOUTH_SCALE : 1,
    cloth: cloth[c.id % cloth.length]!,
    hair: elder ? GREY_HAIR[c.id % GREY_HAIR.length]! : HAIR_COLORS[(c.id * 7) % HAIR_COLORS.length]!,
    elder,
    child,
  };
}

/** İki eklemli uzuvların matrisleri örnek tamponlarına yazılana dek kullanılır. */
export class CitizenRig {
  readonly base = new THREE.Matrix4();
  readonly pelvis = new THREE.Matrix4();
  readonly torso = new THREE.Matrix4();
  readonly neck = new THREE.Matrix4();
  readonly head = new THREE.Matrix4();
  readonly skirt = new THREE.Matrix4();
  readonly armR = new THREE.Matrix4();
  readonly armL = new THREE.Matrix4();
  readonly foreR = new THREE.Matrix4();
  readonly foreL = new THREE.Matrix4();
  readonly handR = new THREE.Matrix4();
  readonly handL = new THREE.Matrix4();
  readonly legR = new THREE.Matrix4();
  readonly legL = new THREE.Matrix4();
  readonly shinR = new THREE.Matrix4();
  readonly shinL = new THREE.Matrix4();
  readonly bootR = new THREE.Matrix4();
  readonly bootL = new THREE.Matrix4();
  readonly tool = new THREE.Matrix4();
  readonly load = new THREE.Matrix4();
  readonly tip = new THREE.Vector3();
  strike = -1;
  private simple = false;
  private readonly t = new THREE.Matrix4();
  private readonly r = new THREE.Matrix4();
  private readonly aim = new THREE.Vector3();
  private readonly down = new THREE.Vector3(0, -1, 0);
  private readonly q = new THREE.Quaternion();

  // Dirsekler geriye, dizler öne katlanır. Ulaşılamayan hedef kolu uzatmaz.
  private chain(
    parent: THREE.Matrix4,
    upper: THREE.Matrix4,
    lower: THREE.Matrix4,
    end: THREE.Matrix4,
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    leg: boolean,
  ): void {
    const l1 = leg ? RIG.thigh : RIG.upper,
      l2 = leg ? RIG.shin : RIG.fore;
    const d = Math.max(0.0001, Math.hypot(dx, dy, dz));
    const reach = Math.min(l1 + l2 - 0.0001, d);
    dx /= d;
    dy /= d;
    dz /= d;
    if (this.simple) {
      // Uzaktaki tek parça uzvu da eldeki aletin kavrama noktasına yönelt.
      this.q.setFromUnitVectors(this.down, this.aim.set(dx, dy, dz));
      upper
        .copy(parent)
        .multiply(this.t.makeTranslation(x, y, z))
        .multiply(this.r.makeRotationFromQuaternion(this.q));
      upper.multiply(this.t.makeScale(1, reach / (l1 + l2), 1));
      end.copy(parent).multiply(this.t.makeTranslation(x + dx * reach, y + dy * reach, z + dz * reach));
      return;
    }
    const proj = (l1 * l1 - l2 * l2 + reach * reach) / (2 * reach);
    const h = (Math.sqrt(Math.max(0, l1 * l1 - proj * proj)) / (Math.hypot(dx, dy) || 1)) * (leg ? 1 : -1);
    const kx = dx * proj - dy * h,
      ky = dy * proj + dx * h,
      kz = dz * proj;
    this.q.setFromUnitVectors(this.down, this.aim.set(kx, ky, kz).normalize());
    upper
      .copy(parent)
      .multiply(this.t.makeTranslation(x, y, z))
      .multiply(this.r.makeRotationFromQuaternion(this.q));
    this.q.setFromUnitVectors(this.down, this.aim.set(dx * reach - kx, dy * reach - ky, dz * reach - kz).normalize());
    lower
      .copy(parent)
      .multiply(this.t.makeTranslation(x + kx, y + ky, z + kz))
      .multiply(this.r.makeRotationFromQuaternion(this.q));
    end.copy(parent).multiply(this.t.makeTranslation(x + dx * reach, y + dy * reach, z + dz * reach));
  }

  pose(base: THREE.Matrix4, app: Appearance, input: PoseInput, simple = false): void {
    this.simple = simple;
    const { t, r } = this;
    const { step, walking, act, carry, barrow, work } = input;
    const time = input.time ?? work;
    const beat = input.feast ? time * Math.PI * 3.6 : 0;
    const dance = input.feast === 'dance' ? Math.sin(beat) : 0;
    const gait = input.gait;
    const speed = gait ? gait.speed : walking ? Math.min(1.25, input.speed ?? 1) : 0;
    const phase = gait ? Math.cos(step) : Math.sin(step);
    const stride = (app.elder ? 0.081 : app.child ? 0.107 : 0.114) * speed * (app.torso === 'female' || input.role === 'cleric' ? 0.83 : 1);
    const swing = phase * stride;
    const breath = Math.sin(time * 2.3);
    const hit = act === 'chop' || act === 'mine' || act === 'hammer' || act === 'dig';
    const cycles = work * (act === 'hammer' ? 1.32 : act === 'dig' ? 0.86 : 0.97);
    const f = cycles % 1;
    const wind = hit ? smooth(0, 0.5, f) - smooth(0.5, 0.72, f) : 0;
    const impact = hit ? smooth(0.51, 0.72, f) - smooth(0.75, 1, f) : 0;
    this.strike = hit ? Math.floor(cycles + 0.28) : -1;
    const two = act === 'chop' || act === 'mine' || act === 'dig';
    const low = (act === 'hammer' && (input.foundation || Math.floor(cycles) % 5 === 3)) || act === 'dig' || act === 'mine';
    const reach = act === 'hammer' && !low && Math.floor(cycles) % 4 === 2;
    const pick = act === 'gather' ? 0.5 - 0.5 * Math.cos(work * 4) : 0;
    const crouch = (low ? 0.028 + 0.027 * impact : 0.012 * impact) + pick * (input.harvest ? 0.04 : 0.098);
    const lean =
      (app.elder ? 0.18 : 0.025) +
      speed * 0.083 +
      (barrow ? 0.11 : carry === 'sack' ? 0.19 : carry ? 0.045 : 0) +
      0.009 * breath +
      (hit ? (low ? 0.28 : 0.1) + (low ? 0.24 : 0.16) * impact - 0.17 * wind : 0) +
      (input.harvest ? 0.36 : 0.86) * pick;
    const twist = (two ? 0.41 : 0.12) * (wind - impact) + 0.085 * phase * speed + (input.sow ? 0.24 * Math.sin(work * 4) : 0) + dance * 0.33;
    const bob = speed * (app.child ? 0.005 : 0.003) * Math.cos(2 * step) - crouch - 0.029 * dance * dance;
    // Ayak uç konumdayken dizi kilitlemeden erişebileceği en yüksek kalça.
    const legReach = gait ? Math.max(gait.reach, Math.hypot(gait.plantedX, gait.plantedZ)) * gait.blend : 0;
    const hip = Math.min(RIG.hip + bob, RIG.ankle + Math.sqrt(Math.max(0.052, (RIG.thigh + RIG.shin - 0.001) ** 2 - legReach ** 2)));
    const shift = -crouch * 0.62;
    this.base.copy(base);
    this.pelvis
      .copy(base)
      .multiply(t.makeTranslation(shift, hip, 0))
      .multiply(r.makeRotationX(gait ? 0 : 0.016 * speed * Math.cos(step)));
    this.torso
      .copy(this.pelvis)
      .multiply(r.makeRotationY(twist))
      .multiply(r.makeRotationZ(-lean))
      .multiply(r.makeRotationX(carry === 'bucket' ? 0.075 : 0.017 * breath))
      .multiply(t.makeTranslation(0, -RIG.hip + 0.002 * breath, 0));
    this.skirt
      .copy(this.pelvis)
      .multiply(r.makeRotationZ(swing * 0.36))
      .multiply(t.makeTranslation(0, -RIG.hip + Math.max(0, crouch - 0.041), 0));
    this.neck
      .copy(this.torso)
      .multiply(t.makeTranslation(0, RIG.neck - 0.006, 0))
      .multiply(r.makeRotationZ(lean * 0.38));
    const look = input.look ?? Math.sin(time * 1.31) * 0.21;
    this.head
      .copy(this.neck)
      .multiply(t.makeTranslation(0, 0.008, 0))
      .multiply(r.makeRotationZ(lean * 0.32 + 0.035 * breath - (act ? 0.11 : 0)))
      .multiply(r.makeRotationY(-twist * 0.56 + (act ? 0 : look)));

    for (let side = -1; side <= 1; side += 2) {
      const right = side === 1;
      const foot = right ? this.bootR : this.bootL;
      const support = right === (step < Math.PI);
      const u = (step / Math.PI) % 1;
      const arc = gait ? (support ? 0 : Math.sin(Math.PI * u) ** 2 * gait.blend) : Math.max(0, Math.cos(step) * side) * speed;
      const lift = arc * (input.climb ? 0.118 : 0.026) + Math.max(0, dance * side) * 0.055;
      const footX = gait ? gait.blend * (support ? gait.plantedX : gait.reach * (2 * smooth(0, 1, u) - 1)) : swing * side;
      const yaw = Math.sin(step) * speed * side;
      this.chain(
        this.pelvis,
        right ? this.legR : this.legL,
        right ? this.shinR : this.shinL,
        foot,
        0,
        0,
        side * RIG.legSide,
        footX - shift + (hit ? side * 0.033 * (1 - (gait?.blend ?? 0)) : 0),
        RIG.ankle + lift - hip,
        gait && support ? gait.plantedZ * gait.blend : 0,
        true,
      );
      foot.multiply(r.makeRotationZ((gait ? arc : 1) * 0.21 * yaw - 1.85 * lift));
    }

    let x = -swing * 0.88 + 0.035,
      y = -0.213 + Math.abs(swing) * 0.22,
      z = 0.119;
    let lx = swing * 0.88 + 0.035,
      ly = y,
      lz = -0.119;
    let angle = 0,
      roll = 0;
    if (input.climb) {
      x = lx = 0.171;
      y = 0.025 + 0.098 * Math.cos(step);
      ly = 0.025 - 0.098 * Math.cos(step);
    } else if (barrow) {
      x = lx = 0.124;
      y = ly = -0.155;
      z = 0.125;
      lz = -0.125;
    } else if (carry === 'log' || carry === 'bundle' || carry === 'basket') {
      x = 0.122;
      y = 0.046;
      z = 0.138;
      if (carry === 'basket') {
        x = lx = 0.01;
        y = ly = 0.19;
        lz = -(z = 0.105);
      }
    } else if (carry === 'stone' || input.crate) {
      x = lx = 0.157;
      y = ly = -0.143;
      lz = -(z = 0.096);
    } else if (carry === 'sack') {
      x = lx = -0.122;
      y = ly = -0.143;
      lz = -(z = 0.104);
    } else if (carry === 'bucket') {
      x = 0.05;
      y = -0.209;
      z = 0.158;
      lz = -0.147;
    } else if (hit) {
      x = 0.141 + (two ? 0.022 : reach ? -0.057 : low ? -0.002 : -0.025) * impact - 0.052 * wind;
      y = (reach ? 0.064 : -0.062) + wind * 0.18 - impact * 0.04;
      z = two ? 0.008 : 0.04 - 0.045 * impact;
      angle = (two ? 1.37 : 1.28) + wind * 1.91 - impact * (two ? (low ? 0.25 : 0.62) : 0.37) + (reach ? 0.67 : 0);
      roll = two ? 0.33 * wind + 0.49 * impact : 0.16 * impact;
      if (two) {
        // Alt el sapın gerisinde, iki el aynı dönen eksen üzerinde.
        lx = x - 0.052 * Math.sin(angle) * Math.cos(roll);
        ly = y + 0.052 * Math.cos(angle);
        lz = z + 0.052 * Math.sin(angle) * Math.sin(roll);
      } else {
        lx = 0.105;
        ly = -0.163 + wind * 0.042;
      }
    } else if (input.feast === 'drum') {
      x = lx = 0.15;
      y = -0.025 + 0.058 * Math.sin(beat);
      ly = -0.025 - 0.058 * Math.sin(beat);
      z = 0.042;
      lz = -z;
    } else if (input.feast === 'dance') {
      x = lx = 0.14;
      y = 0.062 + dance * 0.075;
      ly = 0.062 - dance * 0.075;
      z = 0.11 + Math.cos(beat) * 0.092;
      lz = -z;
    } else if (input.sow || input.chat || input.warm) {
      x = 0.15;
      y = -0.061 + 0.048 * Math.sin(time * 4);
      z = input.sow ? 0.087 + Math.sin(time * 4) * 0.13 : 0.06;
      if (input.warm) {
        lx = x;
        ly = y - 0.02;
        lz = -0.045;
      }
    } else if (act === 'fish') {
      const cast = Math.pow(Math.max(0, Math.cos(work * 1.15)), 18);
      x = 0.17 - 0.135 * cast;
      y = -0.073 + 0.155 * cast;
      z = 0.034;
      lx = 0.135;
      ly = -0.085;
      lz = -0.028;
      angle = 1.93 + cast * 1.27 + 0.055 * Math.sin(work * 4);
    } else if (input.harvest) {
      // Bir elle başakları topla, orakla yandan biç.
      const sweep = Math.sin(work * 4);
      x = 0.139;
      y = -0.145;
      z = 0.05 + 0.12 * sweep;
      lx = 0.14;
      ly = -0.12;
      angle = 0.78 + 0.25 * Math.cos(work * 4);
      roll = 0.8 * sweep;
    } else if (act === 'gather') {
      x = 0.035 + 0.105 * pick;
      y = -0.19;
      z = 0.036 + Math.sin(work * 4) * 0.064;
      lx = 0.093;
      ly = -0.163;
      angle = 0.37 + 0.38 * Math.sin(work * 4);
    }
    const shoulder = RIG.shoulder;
    this.chain(this.torso, this.armR, this.foreR, this.handR, 0, shoulder.y, shoulder.z, x, y, z - shoulder.z, false);
    this.chain(this.torso, this.armL, this.foreL, this.handL, 0, shoulder.y, -shoulder.z, lx, ly, lz + shoulder.z, false);
    this.handR.multiply(r.makeRotationY(roll)).multiply(r.makeRotationZ(angle));
    this.tool.copy(this.handR);
    this.tip.set(act === 'hammer' ? 0.064 : 0.09, act === 'hammer' ? -0.192 : act === 'chop' ? -0.25 : -0.301, 0).applyMatrix4(this.tool);
    this.load.copy(this.torso);
    if (carry === 'bucket') this.load.copy(this.handR).multiply(t.makeTranslation(-0.03, -0.246, -0.15));
  }
}

/** Oyun ve model vitrini aynı eklem/giysi eşlemesini kullanır. */
export function emitVillager(
  md: CitizenModels,
  rig: CitizenRig,
  app: Appearance,
  input: PoseInput,
  put: (g: THREE.BufferGeometry, m: THREE.Matrix4, color?: number) => void,
  level: number,
): void {
  const { role, act, carry } = input;
  const cloth = app.cloth;
  if (level <= 0) {
    put(md.simpleBody, rig.torso, cloth);
    put(md.simpleArm, rig.armR, cloth);
    put(md.simpleArm, rig.armL, cloth);
    put(md.simpleLeg, rig.legR);
    put(md.simpleLeg, rig.legL);
  } else {
    const torso = level > 1 ? md.torso : md.midBody;
    const head = level > 1 ? md.head : md.midHead;
    const hand = level > 1 ? md.hand : md.midHand;
    const boot = level > 1 ? md.boot : md.midBoot;
    put(torso[app.torso], rig.torso, cloth);
    if (app.torso === 'female' || role === 'cleric') put(md.skirt, rig.skirt, role === 'cleric' ? 0x66503d : cloth);
    put(md.neck, rig.neck);
    put(head[app.look], rig.head, app.hair);
    put(md.arm, rig.armR, cloth);
    put(md.arm, rig.armL, cloth);
    const sleeve = role === 'farmer' || role === 'smith' || role === 'builder' ? md.rolled : md.forearm;
    put(sleeve, rig.foreR, cloth);
    put(sleeve, rig.foreL, cloth);
    put(hand, rig.handR);
    put(hand, rig.handL);
    if (app.torso === 'female' || role === 'cleric') {
      // Etek altındaki dizler örtülüdür, ayak bileği botla birlikte hareket eder.
      put(md.gaiter, rig.bootR);
      put(md.gaiter, rig.bootL);
    } else {
      put(md.leg, rig.legR);
      put(md.leg, rig.legL);
      put(md.shin, rig.shinR);
      put(md.shin, rig.shinL);
    }
    put(boot, rig.bootR);
    put(boot, rig.bootL);
    if (role && !(role === 'trader' && carry === 'sack')) put(md.gear[role], rig.torso);
    if (carry !== 'basket') {
      if (role === 'farmer') put(app.torso === 'male' ? md.hat : md.coif, rig.head);
      else if (role === 'cleric' || role === 'hunter') put(md.hood, rig.head);
      else if (level > 1 && app.look === 'woman' && !role) put(md.coif, rig.head);
    }
  }
  if (input.feast === 'drum' && level > 0) put(md.drum, rig.torso);
  if (act && !input.sow && (act !== 'gather' || input.harvest)) put(md.tools[act], rig.tool);
  if (input.barrow) {
    put(md.barrow, rig.base);
    put(md.barrowLoad, rig.base, carry === 'log' || carry === 'bundle' ? 0x805336 : carry === 'stone' ? 0xa29d93 : 0xd2bd8b);
  } else if (carry) put(input.crate ? md.crate : md.carries[carry], rig.load);
}

function smooth(a: number, b: number, t: number): number {
  const v = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return v * v * (3 - 2 * v);
}
