import * as THREE from 'three';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { mapSize } from '../sim/map';
import type { Rect } from '../sim/placement';
import type { Building } from '../sim/state';
import { siteCost, upgradeWork } from '../sim/systems/construction';
import { barrelProp, crateProp, sawhorse, stick } from './architecture';
import { Assembly, BuildMask, type Truss } from './assembly';
import { GEO, ModelBuilder } from './kit';
import { M } from './materials';

type Point = [number, number, number];
const openSites = new Set<BuildingType>(['town_square', 'field', 'pasture', 'orchard', 'stockpile', 'cemetery', 'quarry', 'tent', 'clay_pit', 'market']);

/** Ölçü kazıkları ve aralarında hafifçe sarkan ipler. Tarlada sadece dış kenarlar. */
function ground(b: ModelBuilder, plan: Assembly, r: Rect, tiles: number[] | undefined, low: boolean, field: boolean): void {
  const x = r.w / 2, z = r.h / 2;
  const stakes = new Set<string>();
  function stake(px: number, pz: number) {
    const key = px + ',' + pz;
    if (stakes.has(key)) return;
    stakes.add(key);
    plan.interval(0, 0.345 + 0.045 * (px / r.w + 0.5));
    b.add(GEO.box, M.wood, [0.055, 0.32, 0.055], [px, 0, pz]);
    b.add(GEO.box, M.lumber, [0.064, 0.045, 0.064], [px, 0.255, pz]);
  }
  function line(ax: number, az: number, bx: number, bz: number) {
    const count = Math.ceil(Math.hypot(ax - bx, az - bz) / 1.6);
    for (let i = 0; i < count; i++) {
      const x0 = ax + (bx - ax) * i / count, z0 = az + (bz - az) * i / count;
      const x1 = ax + (bx - ax) * (i + 1) / count, z1 = az + (bz - az) * (i + 1) / count;
      stake(x0, z0);
      stake(x1, z1);
      if (low) continue;
      plan.interval(0, 0.285 + 0.047 * (x0 / r.w + 0.5));
      const mid: Point = [(x0 + x1) / 2, 0.17, (z0 + z1) / 2];
      stick(b, M.rope, 0.018, [x0, 0.24, z0], mid);
      stick(b, M.rope, 0.018, mid, [x1, 0.24, z1]);
    }
  }

  if (tiles?.length) {
    const shape = new Set(tiles);
    for (const k of tiles) {
      const a = k % r.w - x, c = Math.floor(k / r.w) - z;
      if (!shape.has(k - r.w)) line(a, c, a + 1, c);
      if (!shape.has(k + r.w)) line(a, c + 1, a + 1, c + 1);
      if (a === -x || !shape.has(k - 1)) line(a, c, a, c + 1);
      if (a === x - 1 || !shape.has(k + 1)) line(a + 1, c, a + 1, c + 1);
    }
    return;
  }

  // Tarlanın toprağını arazi gölgelendiricisi boyar; yalnızca kazık ve ip çekilir.
  if (field) {
    for (const side of [-1, 1]) {
      line(-x, side * z, x, side * z);
      line(side * x, -z, side * x, z);
    }
    return;
  }

  // İş bitince kenarlardan başlayarak toprağı boşalt.
  plan.interval(0, 0.999);
  b.add(GEO.box, M.soilFallow, [r.w - 0.36, 0.023, r.h - 0.36]);
  for (const side of [-1, 1]) {
    plan.interval(0, 0.986 + side * 0.003);
    b.add(GEO.box, M.soilFallow, [r.w, 0.023, 0.18], [0, 0, side * (z - 0.09)]);
    plan.interval(0, 0.992 + side * 0.003);
    b.add(GEO.box, M.soilFallow, [0.18, 0.023, r.h - 0.36], [side * (x - 0.09), 0, 0]);
    line(-x, side * z, x, side * z);
    line(side * x, -z, side * x, z);
    if (low) continue;
    plan.interval(0, 0.372);
    for (let i = 0; i < r.w * 3; i++) {
      const radius = 0.042 + 0.03 * Math.sin(i * 4.8);
      b.add(GEO.dodeca, i % 3 ? M.foundation : M.rock, [radius * 1.6, radius * 0.7, radius],
        [-x + (i + 0.5) / 3, 0.017, side * (z - 0.09 - radius)], i);
    }
    plan.interval(0, 0.31);
    for (const end of [-1, 1]) {
      b.add(GEO.box, M.plank, [0.32, 0.08, 0.035], [end * (x - 0.1), 0.195, side * z]);
      b.add(GEO.box, M.plank, [0.035, 0.08, 0.32], [end * x, 0.195, side * (z - 0.1)]);
    }
  }
}

/** Aynı yığının üst sıraları ancak yeterli malzeme gelince görünür. */
function supplies(b: ModelBuilder, plan: Assembly, x: number, z: number, low: boolean, bricks: boolean): void {
  plan.interval(0, 0.991);
  crateProp(b, x - 0.2, -z + 0.21, 0.29, 0.02, 0.12);
  if (!low) {
    plan.interval(0, 0.972);
    barrelProp(b, x - 0.19, -z + 0.55, 0.23);
    plan.interval(0, 0.957);
    sawhorse(b, -x + 0.4, z - 0.21, 0.08, false);
  }
  for (let row = 0; row < (low ? 1 : 3); row++) {
    const minimum = [0.001, 0.32, 0.68][row]!;
    plan.interval(0, 0.967 - row * 0.11, 1, minimum);
    for (let i = 0; i < 3 - row; i++) {
      const px = x - 0.43, py = 0.022 + row * 0.116, pz = z - 0.09 - (i + row / 2) * 0.135;
      b.add(GEO.log, M.woodDark, [0.75, 0.134, 0.134], [px, py, pz]);
      b.add(GEO.cyl6, M.lumber, [0.11, 0.012, 0.11], [px + 0.374, py + 0.067, pz], 0, 0, -Math.PI / 2);
    }
    plan.interval(0, 0.951 - row * 0.22, 2, minimum);
    for (let i = 0; i < 3 - row; i++) for (let j = 0; j < 2; j++) {
      const mat = bricks ? M.brick : (i + row + j) % 2 ? M.stone : M.rock;
      b.add(GEO.box, mat, [0.195, 0.105, 0.14], [-x + 0.16 + (i + row / 2) * 0.21, 0.022 + row * 0.11, -z + 0.12 + j * 0.16], 0.055 * (i - j));
    }
    plan.interval(0, 0.979 - row * 0.09, 3, minimum);
    for (const side of [-1, 1]) {
      b.add(GEO.box, row === 1 ? M.plank : M.lumber, [0.72, 0.057, 0.12],
        [-x + 0.16 + side * 0.067, 0.023 + 0.065 * row, 0], Math.PI / 2);
    }
  }
}

/** Kirişler gerçek çatı ölçülerini izler. Tek eğimli çatıda yalnız ön yüz kurulur. */
function skeleton(b: ModelBuilder, plan: Assembly, roof: Truss, base: number, posts: boolean, low: boolean): void {
  const { x, z, angle, len, half, top, rise, side } = roof;
  const c = Math.cos(angle), s = Math.sin(angle);
  const p = (along: number, y: number, across = 0): Point => [x + along * c + across * s, y, z - along * s + across * c];
  const span = len / 2 - 0.065;
  const run = half - 0.045;
  const sides = side ? [side] : [-1, 1];
  for (const dir of side ? [0, side] : sides) {
    if (!base) {
      // Açık sundurma ve atölyelerde direklerin altına taş pabuçlar ser.
      const n = Math.max(2, Math.ceil(span * 2 / 0.35));
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const corner = i === 0 || i === n;
        plan.interval(0.21 + 0.12 * t + (dir > 0 ? 0.05 : 0), 0.923 + 0.033 * t);
        b.add(GEO.box, i % 2 ? M.rock : M.stone, [1.92 * span / n, corner ? 0.14 : 0.085, 0.18],
          p(span * (2 * t - 1), 0, dir * run), angle);
      }
    }
    if (posts) {
      const h = dir === 0 ? top + rise : top;
      for (const end of [-span, span]) {
        plan.interval(end > 0 ? 0.45 : 0.41, 0.855);
        stick(b, M.timber, 0.077, p(end, base || 0.13, dir * run), p(end, h, dir * run));
      }
      plan.interval(0.505, 0.856);
      stick(b, M.timber, 0.075, p(-span, h - 0.035, dir * run), p(span, h - 0.035, dir * run));
    }
  }
  const bays = low ? 1 : Math.max(2, Math.round(len / 0.6));
  for (let i = 0; i <= bays; i++) {
    const pos = span * (2 * i / bays - 1);
    plan.interval(0.555 + 0.072 * i / bays, 0.958 + 0.004 * i / bays);
    if (!side) stick(b, M.woodDark, 0.056, p(pos, top - 0.028, -run), p(pos, top - 0.028, run));
    for (const dir of sides) stick(b, M.wood, 0.058, p(pos, top - 0.025, dir * run), p(pos, top + rise - 0.065));
    if (!side && !low) stick(b, M.timber, 0.041, p(pos, top), p(pos, top + rise - 0.055));
  }
  plan.interval(0.635, 0.96);
  stick(b, M.woodDark, 0.065, p(-span, top + rise - 0.055), p(span, top + rise - 0.055));
}

/** Bağımsız iskele kanadı. Sökümde üst bağlar, merdiven, döşeme, payandalar, dikmeler sırasıyla gider. */
function walkway(b: ModelBuilder, plan: Assembly, length: number, z: number, h: number, low: boolean, back: boolean): void {
  const bays = Math.max(1, Math.ceil(length / 1.26));
  const step = length / bays;
  const deck = h * 0.71;
  const shift = back ? 0.004 : 0;
  for (let i = 0; i <= bays; i++) {
    const x = i * step - length / 2;
    const t = i / bays;
    plan.interval(0.421 + 0.026 * t, 0.994 - 0.006 * t + shift);
    b.add(GEO.cyl6, M.wood, [0.072, deck + 0.36, 0.072], [x, 0, z]);
    if (!low) b.add(GEO.cyl6, M.woodDark, [0.065, deck, 0.065], [x, 0, z - 0.24]);
    plan.interval(0.456, 0.984 + shift);
    b.add(GEO.box, M.woodDark, [0.065, 0.07, 0.39], [x, deck - 0.07, z - 0.12]);
    if (!low) {
      plan.interval(0.47, 0.977 + shift);
      for (const y of [deck - 0.09, deck - 0.055]) b.add(GEO.cyl, M.rope, [0.094, 0.025, 0.094], [x, y, z]);
    }
    if (i === bays) continue;
    plan.interval(0.48, 0.979 + shift);
    stick(b, M.plank, 0.045, [x, 0.1, z], [x + step, deck - 0.06, z]);
    if (!low) stick(b, M.plank, 0.04, [x, deck - 0.06, z - 0.045], [x + step, 0.1, z - 0.045]);
    plan.interval(0.51, 0.976 + shift);
    b.add(GEO.box, M.wood, [step, 0.055, 0.055], [x + step / 2, deck - 0.054, z]);
    for (let j = 0; j < (low ? 1 : 3); j++) {
      plan.interval(0.52 + j * 0.01, 0.974 - j * 0.003 - 0.003 * t + shift);
      b.add(GEO.box, j === 1 ? M.lumber : M.scaffold, [step - 0.008, 0.045, low ? 0.22 : 0.098],
        [x + step / 2, deck, z - (low ? 0.12 : 0.01 + j * 0.107)]);
    }
    if (!low) {
      plan.interval(0.57, 0.952 + shift);
      stick(b, M.rope, 0.02, [x, deck + 0.28, z], [x + step / 2, deck + 0.21, z]);
      stick(b, M.rope, 0.02, [x + step / 2, deck + 0.21, z], [x + step, deck + 0.28, z]);
    }
  }
  if (low && back) return;
  const x = length / 2 - step * 0.34;
  const run = Math.min(0.38, deck * 0.37);
  const rail = (offset: number, t: number): Point => [x + offset, deck * t, z + 0.065 + run * (1 - t)];
  plan.interval(0.555, 0.959 + shift);
  for (const end of [-0.117, 0.117]) stick(b, M.plank, 0.041, rail(end, 0), rail(end, 1.22));
  const n = Math.max(4, Math.round(deck / 0.15));
  for (let i = 1; i <= n; i++) stick(b, M.lumber, 0.031, rail(-0.132, i / n), rail(0.132, i / n));
}

interface SiteShape {
  tiles?: number[];
  height: number;
  open: boolean;
  mill: boolean;
  upgrade: boolean;
  low: boolean;
  bricks: boolean;
  field: boolean;
}

function makeKit(r: Rect, model: Assembly, { tiles, height, open, mill, upgrade, low, bricks, field }: SiteShape): THREE.BufferGeometry {
  const plan = new Assembly();
  const b = new ModelBuilder(plan);
  ground(b, plan, r, tiles, low, field);
  if (tiles?.length) {
    const corner = tiles[0]!;
    const x = corner % r.w - r.w / 2, z = Math.floor(corner / r.w) - r.h / 2;
    plan.interval(0, 0.97);
    crateProp(b, x + 0.22, z + 0.26, 0.24, 0.022);
    plan.interval(0, 0.95, 1, 0.001);
    for (const offset of [0.62, 0.77]) b.add(GEO.log, M.wood, [0.7, 0.14, 0.14], [x + 0.5, 0.025, z + offset]);
  } else supplies(b, plan, r.w / 2, r.h / 2, low, bricks);
  if (!open) {
    if (!upgrade) {
      if (mill) {
        for (let i = 0; i < 8; i++) {
          const a = Math.PI * i / 4;
          plan.interval(0.56 + i * 0.01, 0.947);
          stick(b, M.timber, 0.055, [0.6 * Math.cos(a), 2.5, 0.6 * Math.sin(a)], [0, 3.4, 0]);
        }
      }
      for (const roof of model.trusses) skeleton(b, plan, roof, model.base, !model.hasFrame, low);
      if (!model.trusses.length && !model.hasFrame) {
        // Tek parça kule, fırın vb. için iç destekler.
        const half = Math.min(0.5, r.h * 0.21);
        skeleton(b, plan, { x: 0, z: 0, angle: 0, len: 2 * half, half, top: height * 0.76, rise: height * 0.22 }, model.base, true, low);
      }
    }
    const w = r.w - 0.24, d = r.h - 0.24;
    // Ön tarafta giriş için bir açıklık bırak.
    walkway(b, plan, w * 0.68, d / 2, height, low, false);
    b.rotateAll(Math.PI);
    walkway(b, plan, w, d / 2, height, low, true);
    if (!low && d > 2) {
      b.rotateAll(Math.PI / 2);
      walkway(b, plan, d - 0.62, w / 2, height, low, true);
    }
  }
  // Takımdaki tüm malzemeler opaktır ve tek atlas ağında birleşir.
  return (b.build().children[0] as THREE.Mesh).geometry;
}

/** Bir şantiyenin kapanması diğerlerinin kullandığı geometriyi serbest bırakmaz. */
const kits = new Map<string, { geometry: THREE.BufferGeometry; refs: number }>();

export class ConstructionSite {
  readonly mesh: THREE.Mesh;
  readonly target: BuildingType;
  readonly footing: THREE.Box3;
  readonly deck: number;
  get progress(): number { return this.mask.progress.value; }
  private readonly mask = new BuildMask();
  private readonly key: string;
  private readonly cost: ReturnType<typeof siteCost>;
  private readonly work: number;
  private goal = 0;
  private finishing = false;

  constructor(bd: Building, r: Rect, model: THREE.Group, assembly: Assembly, low: boolean) {
    this.target = bd.upgrade?.to ?? bd.type;
    this.cost = siteCost(bd);
    this.work = Math.max(1, bd.upgrade ? upgradeWork(bd) : BUILDINGS[bd.type].buildWork);
    const open = openSites.has(bd.type);
    const height = Math.round(10 * THREE.MathUtils.clamp(bd.upgrade ? 1.65 : assembly.eaves || assembly.height * 0.78, 0.9, 2.8)) / 10;
    this.footing = assembly.footing;
    this.deck = open ? 0 : height * 0.71;
    const tiles = bd.mask?.map(i => (Math.floor(i / mapSize()) - r.y) * r.w + i % mapSize() - r.x);
    const bricks = !!this.cost.bricks && !this.cost.stone;
    const shape = { tiles, height, open, mill: bd.type === 'mill', upgrade: !!bd.upgrade, low, bricks, field: bd.type === 'field' };
    this.key = JSON.stringify([r.w, r.h, shape, assembly.base, assembly.hasFrame, assembly.trusses]);
    let kit = kits.get(this.key);
    if (!kit) {
      kit = { geometry: makeKit(r, assembly, shape), refs: 0 };
      kits.set(this.key, kit);
    }
    kit.refs++;
    this.mesh = new THREE.Mesh(kit.geometry, this.mask.color);
    this.mesh.name = 'construction-site';
    this.mesh.userData.sharedGeometry = true;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mask.apply(this.mesh);
    if (!bd.complete) {
      for (const child of model.children) {
        if (child instanceof THREE.Mesh && child.geometry.hasAttribute('aBuild')) this.mask.apply(child);
        else child.visible = false; // Yelkenler, bitkiler ve ateş tamamlanınca çalışır.
      }
    }
    this.sync(bd);
    this.mask.progress.value = this.goal;
  }

  sync(bd: Building): void {
    if (this.finishing) return;
    this.goal = THREE.MathUtils.clamp((bd.upgrade?.progress ?? bd.buildProgress) / this.work, 0, 1);
    if (this.goal < this.mask.progress.value) this.mask.progress.value = this.goal;
    // Eski kayıtta teslimat sayacı yoksa maliyete uygun temsili yığınlar kullan.
    const d = bd.delivered ?? this.cost;
    const logs = (d.logs ?? 0) / Math.max(1, this.cost.logs ?? 0);
    const stone = ((d.stone ?? 0) + (d.bricks ?? 0)) / Math.max(1, (this.cost.stone ?? 0) + (this.cost.bricks ?? 0));
    const boards = this.cost.lumber ? (d.lumber ?? 0) / this.cost.lumber : logs;
    this.mask.stock.value.set(logs, stone, boards);
  }

  /** Günlük emek birden fazla aşamayı atlayabilir. Önce çatı kapansın. */
  finish(): boolean {
    this.goal = 1;
    this.finishing = this.mask.progress.value >= 0.957;
    return this.finishing;
  }

  advance(dt: number): boolean {
    const p = this.mask.progress;
    if (p.value === this.goal) return this.finishing;
    const rate = p.value >= 0.95 ? 0.09 : Math.max(0.34, (this.goal - p.value) * 3);
    p.value = Math.min(this.goal, p.value + Math.min(dt, 0.05) * rate, p.value < 0.95 ? 0.95 : 1);
    return this.finishing && this.mask.progress.value >= 1;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mask.dispose();
    const kit = kits.get(this.key)!;
    if (--kit.refs === 0) {
      kit.geometry.dispose();
      kits.delete(this.key);
    }
  }
}
