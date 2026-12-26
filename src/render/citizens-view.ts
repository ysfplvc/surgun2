import * as THREE from 'three';
import { TICKS_PER_REAL_SECOND_AT_1X, TICKS_PER_YEAR, TICKS_PER_MONTH } from '../data/calendar';
import { mapSize } from '../sim/map';
import { type WorldMap } from '../sim/map';
import { findPath, stepCost, type Tile } from '../sim/pathfinding';
import { buildingRect, doorTile, entranceOf, isWalkable, layoutGrids, type Grids } from '../sim/placement';
import { FIELD_TILES_PER_WORKER } from '../data/economy';
import { fieldTask, fieldRows, plotProgress } from '../sim/field-rows';
import { walkGrid, type WalkGrid } from '../sim/walkgrid';
import type { AgentLeg, AgentPoint, Building, FieldState, GameState } from '../sim/state';
import { tileHash, tileToWorldX, tileToWorldZ } from './coords';
import { citizenMaterial, citizenModels, type Role } from './citizen-models';
import { monthDef } from '../sim/calendar';
import { hasTree } from '../sim/trees';
import type { BuildingsView } from './buildings-view';
import type { Quality } from './quality';
import { footShadow } from './citizen-materials';
import { WorkDust } from './work-dust';
import { WorkCrew, WorkRoute, professions, sitePhase } from './work-route';
import { appearanceOf, GroundGait, CitizenRig, emitVillager, type Appearance, type PoseInput } from './citizen-rig';

/**
 * Köylülerin görünen yaşamı (M7; M9'dan beri simülasyondaki köylülerin kendisi).
 *
 * Köylünün nereye gittiği, ne zaman varacağı, orada ne yaptığı ve ne taşıdığı
 * simülasyondadır (`Citizen.agent`, sim/systems/agents.ts). Burada yalnızca çizilir:
 * yolculuk için ekrandaki karo yolu A* ile bulunur ve köylü bu yolu, simülasyonun
 * verdiği çıkış-varış süresine sığacak hızla yürür. Render durumu değiştirmez.
 */

export function farmAction(stage: FieldState['stage'], crop: FieldState['crop'], working: boolean, tending: boolean) {
  if (working && stage === 'fallow') return 'sow';
  if (working && stage === 'ripe') return crop === 'vegetable' ? 'pick' : 'reap';
  if (stage === 'growing' && tending && crop === 'vegetable') return 'hoe';
  return null;
}

/** Bir karede yol bulmaya ayrılan en çok süre (ms) ve yol sayısı; telefon takılmasın. */
const PATH_MS_PER_FRAME = 4;
const MAX_PATHS_PER_FRAME = 24;
const CAPACITY = 2048;
/** Geride kalan köylünün en hızlı yürüyüşü (karo / tick; olağan 0,18). */
const MAX_STRIDE = 0.36;
/** Çarpışma: bu yakınlıktaki (karo) yürüyen köylüler yana kayar; en fazla kayma. */
const PERSONAL_SPACE = 0.42;
const MAX_SIDESTEP = 0.3;


/** Bir köylünün ekrandaki hâli (simülasyondan türetilir, durumda saklanmaz). */
type Gate = NonNullable<ReturnType<typeof entranceOf>> & {
  outsideX: number;
  outsideY: number;
  left: number;
  top: number;
  right: number;
  bottom: number;
};
type Waypoint = Tile & { lift?: number };
/** Yol isteği: hedef karo, varsa girilecek kapı ve son duruş noktası. */
interface Goal {
  x: number;
  y: number;
  gate?: Gate;
  end?: { x: number; z: number };
  from: AgentPoint;
}
interface WorldPosition {
  id: number;
  x: number;
  z: number;
}
interface View {
  app: Appearance;
  year: number;
  pose: PoseInput;
  role?: Role;
  route: WorkRoute;
  world: WorldPosition;
  arrived: boolean;
  local: boolean;
  frame: number;
  look: number;
  time: number;
  y: number;
  lastHit: number;

  id: number;
  x: number;
  z: number;
  hidden: boolean;
  threshold: boolean;
  walking: boolean;
  working: boolean;
  leg: AgentLeg | null;
  /** Çizilen yolculuğun çıkış tick'i. */
  depart: number;
  /** Bu yolculuk için yol arandı (bulunamasa bile). */
  planned: boolean;
  /** Sırada bekleyen yol isteği. */
  want: Goal | null;
  /** Yolu bulunamayan hedef karo; yerleşim ya da iş değişene dek yeniden aranmaz. */
  failed: number;
  /** Henüz ekrana yerleştirilmedi (yeni köylü ya da yüklenen kayıt). */
  fresh: boolean;
  /** Gerçek konumdan başlayan yol; köylü bitirene dek yalnız bunu izler. */
  path: Waypoint[] | null;
  /** Yolda alınan mesafe (`cum` biriminde). */
  along: number;
  /** Yol düğümlerine kadar biriken yürüme maliyeti. */
  cum: number[];
  gait: GroundGait;
  work: number;
  heading: number;
  /** Çarpışmadan kaçış: yürüme yönüne dik yana kayma (yalnızca görüntü). */
  side: number;
  sideWant: number;
}

export class CitizensView {
  readonly group = new THREE.Group();
  private readonly gates = new Map<number, Gate>();
  private readonly agents = new Map<number, View>();
  private readonly models = citizenModels();
  private readonly rig = new CitizenRig();
  private readonly batches = new Map<THREE.BufferGeometry, Batch>();
  private readonly full = citizenMaterial();
  private readonly light = citizenMaterial(false, this.full);
  private readonly plain = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly dust = new WorkDust();
  private readonly contact = new Batch(
    new THREE.InstancedMesh(new THREE.PlaneGeometry(0.53, 0.42).rotateX(-Math.PI / 2), footShadow(), CAPACITY),
    false,
  );
  private readonly crews = new Map<number, WorkCrew>();
  private readonly buildings = new Map<number, Building>();
  private readonly visible: WorldPosition[] = [];
  private readonly unarmed: WorldPosition[] = [];
  private readonly clip = new THREE.Frustum();
  private readonly clipMatrix = new THREE.Matrix4();
  private readonly sphere = new THREE.Sphere(new THREE.Vector3(), 1.25);
  private quality: Quality = 'high';
  private winter = false;
  private frame = 0;
  private pixels = 90;
  private readonly put = (geo: THREE.BufferGeometry, m: THREE.Matrix4, color?: number) => {
    this.batches.get(geo)!.add(m, color);
  };
  private walk: WalkGrid | undefined;
  private walkKey = '';
  private grids: Grids = {
    occupancy: new Int32Array(mapSize() * mapSize()),
    blocking: new Int32Array(mapSize() * mapSize()),
    nonField: new Int32Array(mapSize() * mapSize()),
    road: new Uint8Array(mapSize() * mapSize()),
  };
  private layoutVersion = -1;
  private seed = -1;
  private pathBudget = 0;
  private pathDeadline = 0;
  /** Yumuşatılmış simülasyon zamanı (tick, kesirli): tick'ler arasında akıcı yürüyüş için. */
  private now = 0;
  /** Seçili köylü (ayağının altında halka). */
  selectedId: number | null = null;
  private readonly ring = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.32, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.9, depthWrite: false }),
  );

  constructor(
    private readonly map: WorldMap,
    private readonly structures?: BuildingsView,
  ) {
    this.plain.onBeforeCompile = this.full.onBeforeCompile;
    this.plain.customProgramCacheKey = this.full.customProgramCacheKey;
    const md = this.models;
    const add = (geo: THREE.BufferGeometry) => {
      const double =
        geo === md.midHand ||
        geo === md.midBoot ||
        geo === md.hand ||
        geo === md.arm ||
        geo === md.leg ||
        geo === md.forearm ||
        geo === md.rolled ||
        geo === md.shin ||
        geo === md.gaiter ||
        geo === md.boot ||
        geo === md.simpleArm ||
        geo === md.simpleLeg;
      const mesh = new THREE.InstancedMesh(geo, this.full, geo === md.drum ? 1 : CAPACITY * (double ? 2 : 1));
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.batches.set(geo, new Batch(mesh, true));
      this.group.add(mesh);
    };
    for (const value of Object.values(md)) {
      if (value instanceof THREE.BufferGeometry) add(value);
      else for (const geo of Object.values(value)) add(geo);
    }
    this.contact.mesh.count = 0;
    this.contact.mesh.frustumCulled = false;
    this.group.add(this.contact.mesh, this.dust.points);
    this.ring.visible = false;
    this.ring.renderOrder = 2;
    this.group.add(this.ring);
  }

  setQuality(q: Quality) {
    if (this.quality !== q) for (const v of this.agents.values()) v.arrived = false;
    this.quality = q;
  }

  /** Yalnızca kişi veya görünüş değişince tek kare çiz. Haritadaki geometri ve kumaş atlası ortaktır. */
  drawPortrait(renderer: THREE.WebGLRenderer, state: GameState, citizen: GameState['citizens'][number], canvas: HTMLCanvasElement): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const app = appearanceOf(state, citizen);
    const job = state.buildings.find(b => b.id === citizen.jobBuildingId);
    const input: PoseInput = {
      walking: false, step: 0, act: null, work: 0, carry: null, barrow: false,
      role: job ? professions[job.type] : undefined,
    };
    const scene = new THREE.Scene();
    const rig = new CitizenRig();
    rig.pose(new THREE.Matrix4(), app, input, false);
    const sun = new THREE.DirectionalLight(0xffe7ca, 2.25);
    sun.position.set(3, 5, -2);
    scene.add(sun, new THREE.HemisphereLight(0xfff4dd, 0xc0a28b, 2.1));
    const parts: THREE.InstancedMesh[] = [];
    emitVillager(this.models, rig, app, input, (geometry, matrix, tint) => {
      const part = new THREE.InstancedMesh(geometry, this.full, 1);
      part.setMatrixAt(0, matrix);
      if (tint !== undefined) part.setColorAt(0, new THREE.Color(tint));
      parts.push(part);
      scene.add(part);
    }, 2);

    const camera = new THREE.OrthographicCamera(-0.3, 0.3, 0.4, -0.4, 0.1, 5);
    camera.position.set(1.8, 0.57, 0.86);
    camera.lookAt(0, 0.345, 0);
    const w = canvas.width = 240, h = canvas.height = 320;
    const target = new THREE.WebGLRenderTarget(w, h, { colorSpace: THREE.SRGBColorSpace });
    const previous = renderer.getRenderTarget();
    const color = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      renderer.render(scene, camera);
      const pixels = new Uint8Array(w * h * 4);
      renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
      const image = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) {
        const start = (h - y - 1) * w * 4;
        image.data.set(pixels.subarray(start, start + w * 4), y * w * 4);
      }
      ctx.putImageData(image, 0, 0);
    } finally {
      renderer.setRenderTarget(previous);
      renderer.setClearColor(color, alpha);
      target.dispose();
      for (const part of parts) part.dispose();
    }
  }

  dispose() {
    for (const b of this.batches.values()) {
      b.mesh.dispose();
      b.mesh.geometry.dispose();
    }
    this.batches.clear();
    this.full.map?.dispose();
    this.full.roughnessMap?.dispose();
    this.full.dispose();
    this.light.dispose();
    this.plain.dispose();
    const contact = this.contact.mesh;
    contact.dispose();
    contact.geometry.dispose();
    const mat = contact.material as THREE.MeshBasicMaterial;
    mat.map?.dispose();
    mat.dispose();
    this.ring.geometry.dispose();
    this.ring.material.dispose();
    this.dust.dispose();
    this.group.clear();
    this.agents.clear();
    this.gates.clear();
    this.crews.clear();
    this.buildings.clear();
    this.buckets.clear();
    this.visible.length = this.unarmed.length = 0;
  }

  visibleAgents(excludeHunters = false): readonly WorldPosition[] {
    return excludeHunters ? this.unarmed : this.visible;
  }

  positionOf(id: number) {
    const a = this.agents.get(id);
    if (!a) return null;
    return { x: a.world.x, z: a.world.z, hidden: a.hidden };
  }

  /** `dt`: gerçek saniye; `speed`: oyun hızı (0 = duraklatıldı). */
  update(state: GameState, dt: number, speed: number, camera?: THREE.OrthographicCamera, viewportHeight = 720): void {
    if (camera) this.pixels = (viewportHeight * 0.66 * camera.zoom) / (camera.top - camera.bottom);
    if (state.layoutVersion !== this.layoutVersion || state.seed !== this.seed) {
      this.layoutVersion = state.layoutVersion;
      this.seed = state.seed;
      const old = this.grids.blocking;
      this.grids = layoutGrids(state);
      // Yerleşim değişti: yollar bulunulan yerden yeniden bulunur.
      for (const a of this.agents.values()) {
        a.planned = a.arrived = false;
        a.path = a.want = null;
        a.failed = -1;
        const i = Math.floor(a.z) * mapSize() + Math.floor(a.x);
        const id = this.grids.blocking[i];
        if (!id || old[i] === id) continue;
        // İnşaat köylünün üstüne kondu: en yakın boş karoya çıkar.
        const free = this.nearestWalkable(a.x, a.z);
        if (!free) continue;
        a.x = free.x + 0.5;
        a.z = free.y + 0.5;
        a.y = 0;
        a.hidden = false;
      }
      this.pending.length = 0;
      this.crews.clear();
      this.buildings.clear();
      this.gates.clear();
      for (const b of state.buildings) {
        this.buildings.set(b.id, b);
        const gate = b.complete && entranceOf(b);
        if (!gate) continue;
        const outside = doorTile(b, this.map, this.grids);
        if (outside) {
          const r = buildingRect(b);
          this.gates.set(b.id, { ...gate, outsideX: outside.x, outsideY: outside.y, left: r.x, top: r.y, right: r.x + r.w, bottom: r.y + r.h });
        }
      }
    }
    // Yürüme ızgarası (patikalar, ağaçlar) ayda bir değişir; yeni yollar onunla bulunur.
    const walk = walkGrid(state, 'view');
    if (walk.key !== this.walkKey) {
      this.walkKey = walk.key;
      this.walk = walk;
    }
    this.pathBudget = MAX_PATHS_PER_FRAME;
    this.pathDeadline = performance.now() + PATH_MS_PER_FRAME;
    // Saat tick'leri kesikli ilerletir; aradaki zamanı tahmin edip [tick, tick+1] içinde tutarız.
    this.now += dt * speed * TICKS_PER_REAL_SECOND_AT_1X;
    if (this.now < state.tick - 2 || this.now > state.tick + 2) this.now = state.tick;
    this.now = Math.min(Math.max(this.now, state.tick), state.tick + 1);
    const gameDt = dt * speed;
    this.servePending(state);

    for (const crew of this.crews.values()) {
      crew.size = 0;
      crew.assigned.length = 0;
    }
    for (const c of state.citizens) {
      const a = c.agent;
      if (!a || state.tick < a.arrive || a.leg?.kind !== 'site' || a.leg.place === null) continue;
      let crew = this.crews.get(a.leg.place);
      if (!crew) this.crews.set(a.leg.place, (crew = new WorkCrew()));
      crew.size++;
    }
    this.frame++;
    this.winter = monthDef(Math.floor(state.tick / TICKS_PER_MONTH)).season === 'winter';
    for (const c of state.citizens) {
      const ag = c.agent;
      if (!ag) continue;
      let v = this.agents.get(c.id);
      if (!v) {
        const phase = tileHash(c.id, state.seed, 12) * 6.28;
        v = {
          id: c.id,
          x: ag.from.x + 0.5,
          z: ag.from.y + 0.5,
          y: 0,
          hidden: false,
          threshold: false,
          walking: false,
          working: false,
          leg: null,
          depart: ag.depart,
          planned: false,
          want: null,
          failed: -1,
          fresh: true,
          path: null,
          along: 0,
          cum: [],
          gait: new GroundGait(),
          work: phase,
          heading: phase,
          side: 0,
          sideWant: 0,
          app: appearanceOf(state, c),
          year: -1,
          role: undefined,
          frame: 0,
          route: new WorkRoute(),
          arrived: false,
          local: false,
          lastHit: -1,
          world: { id: c.id, x: 0, z: 0 },
          time: phase,

          look: 0,
          pose: { walking: false, step: 0, act: null, work: 0, carry: null, barrow: false },
        };
        this.agents.set(c.id, v);
      }
      v.frame = this.frame;
      const age = Math.floor((state.tick - c.birthTick) / TICKS_PER_YEAR);
      if (v.year !== age) {
        v.year = age;
        v.app = appearanceOf(state, c);
      }
      const job = c.jobBuildingId !== null ? this.buildings.get(c.jobBuildingId) : undefined;
      v.role = job ? professions[job.type] : undefined;
      v.time += gameDt;
      this.place(state, v, ag.from, ag.leg, ag.depart, ag.arrive, gameDt);
    }
    for (const [id, a] of this.agents) if (a.frame !== this.frame) this.agents.delete(id);
    this.avoid(gameDt);
    this.draw(gameDt, camera);
  }

  private gate(p: AgentPoint) {
    const gate = p.b === null ? undefined : this.gates.get(p.b);
    return gate && gate.outsideX === p.x && gate.outsideY === p.y ? gate : undefined;
  }

  /** A* dışarıda biter. Son parça kapının karşısına hizalanır, aynı yoldan geri çıkılır. */
  private approach(path: Waypoint[], gate: Gate, leaving: boolean) {
    const { left, top, right, bottom, outsideX: x, outsideY: y } = gate;
    const points: Waypoint[] = [];
    // Kayalık ya da su tam kapının önündeyse cepheyi dolaş, duvarı kesme.
    if (gate.east && x < right) {
      const edge = y < top || (y < bottom && y < gate.y) ? top - 1 : bottom;
      if (x < left) points.push({ x, y: edge });
      points.push({ x: right, y: edge });
    } else if (!gate.east && y < bottom) {
      const edge = x < left || (x < right && x < gate.x) ? left - 1 : right;
      if (y < top) points.push({ x: edge, y });
      points.push({ x: edge, y: bottom });
    }
    points.push(gate.east ? { x: right, y: gate.y - 0.5 } : { x: gate.x - 0.5, y: bottom });
    points.push({ x: gate.x - 0.5, y: gate.y - 0.5, lift: gate.lift });
    if (leaving) path.unshift(...points.reverse());
    else path.push(...points);
  }

  private nearestWalkable(x: number, z: number): Tile | null {
    const cx = Math.floor(x),
      cz = Math.floor(z);
    for (let r = 0; r < mapSize(); r++) {
      let best: Tile | null = null,
        near = Infinity;
      for (let j = cz - r; j <= cz + r; j++)
        for (let i = cx - r; i <= cx + r; i++) {
          if (Math.max(Math.abs(j - cz), Math.abs(i - cx)) !== r || !isWalkable(this.map, this.grids, i, j)) continue;
          const d = Math.hypot(i + 0.5 - x, j + 0.5 - z);
          if (d < near) {
            near = d;
            best = { x: i, y: j };
          }
        }
      if (best) return best;
    }
    return null;
  }

  // ---------- Yol istekleri ----------

  /** İlk gelen ilk bulur: kalabalık köyde hep aynı köylüler beklemez. */
  private readonly pending: View[] = [];

  private canPlan() {
    return this.pathBudget > 0 && performance.now() < this.pathDeadline;
  }

  private request(state: GameState, v: View, goal: Goal) {
    v.want = goal;
    if (!this.pending.length && this.canPlan()) this.plan(state, v);
    else this.pending.push(v);
  }

  private servePending(state: GameState) {
    let n = 0;
    while (n < this.pending.length && this.canPlan()) {
      const v = this.pending[n++]!;
      if (v.want && this.agents.get(v.id) === v) this.plan(state, v);
    }
    this.pending.splice(0, n);
  }

  /** Köylünün gerçek konumundan hedefe duvarlardan geçmeyen tek bir yol kurar. */
  private plan(state: GameState, v: View) {
    const goal = v.want!;
    v.want = null;
    v.planned = true;
    v.path = null;
    v.along = 0;
    const n = mapSize(),
      { map, grids } = this;
    const search = (origin: Tile) => {
      this.pathBudget--;
      return findPath(map, grids, origin, goal, 25000, this.walk) as Waypoint[] | null;
    };
    const tile = { x: Math.floor(v.x), y: Math.floor(v.z) };
    const { from } = goal;
    const exit = v.fresh ? this.gate(from) : this.gates.get(grids.blocking[tile.y * n + tile.x]!);
    let origin: Tile = tile;
    if (exit) origin = { x: exit.outsideX, y: exit.outsideY };
    else if (!isWalkable(map, grids, tile.x, tile.y)) {
      // İskele ucu, avlu ya da şantiye üstü: önce geldiği açık karoya döner.
      const close = Math.hypot(from.x + 0.5 - v.x, from.y + 0.5 - v.z) < 7 && isWalkable(map, grids, from.x, from.y);
      origin = close ? from : (this.nearestWalkable(v.x, v.z) ?? tile);
    }
    let path = search(origin);
    let leaving = exit,
      jump = false;
    if (!path && (origin.x !== from.x || origin.y !== from.y)) {
      // Kapanmış bir köşede kaldıysa simülasyonun bildiği çıkış noktasından devam eder.
      path = search(from);
      jump = !!path;
      leaving = undefined;
    }
    if (!path) {
      v.failed = goal.y * n + goal.x;
      return;
    }
    if (leaving) this.approach(path, leaving, true);
    if (jump) {
      v.x = from.x + 0.5;
      v.z = from.y + 0.5;
      v.y = 0;
    } else if (!v.fresh) {
      const here: Waypoint = { x: v.x - 0.5, y: v.z - 0.5 };
      if (v.y > 0.01) here.lift = v.y;
      if (leaving || origin !== tile) path.unshift(here);
      else path[0] = here;
    }
    if (goal.gate) this.approach(path, goal.gate, false);
    if (goal.end) path.push({ x: goal.end.x - 0.5, y: goal.end.z - 0.5 });
    if (path.length < 2) path.push({ x: goal.x, y: goal.y });
    v.path = path;
    v.cum = cumulative(path, grids, this.walk);
    if (v.fresh) {
      const a = state.citizens.find((c) => c.id === v.id)?.agent;
      if (a) v.along = v.cum[v.cum.length - 1]! * THREE.MathUtils.clamp((this.now - a.depart) / Math.max(1, a.arrive - a.depart), 0, 1);
      v.fresh = false;
    }
  }

  /** Yolu izler. Süre yetmezse adımlarını hızlandırır, bitirmeden başka yere yönelmez. */
  private follow(v: View, gameDt: number, arrive: number) {
    const path = v.path!,
      total = v.cum[v.cum.length - 1]!;
    const ticks = gameDt * TICKS_PER_REAL_SECOND_AT_1X,
      left = total - v.along,
      time = arrive - this.now;
    v.along = Math.min(total, v.along + Math.min(MAX_STRIDE * ticks, time > 0 ? left * Math.min(1, ticks / time) : Infinity));
    let i = 1;
    while (i < path.length - 1 && v.cum[i]! < v.along) i++;
    const a = path[i - 1]!,
      b = path[i]!;
    const seg = v.cum[i]! - v.cum[i - 1]!;
    const f = seg > 0 ? Math.min(1, (v.along - v.cum[i - 1]!) / seg) : 1;
    if (a.lift !== undefined || b.lift !== undefined) {
      v.threshold = true;
      v.side = v.sideWant = 0;
    }
    const x = a.x + 0.5 + (b.x - a.x) * f,
      z = a.y + 0.5 + (b.y - a.y) * f;
    const dx = x - v.x,
      dz = z - v.z;
    if (Math.hypot(dx, dz) > 1e-4) this.turnTo(v, Math.atan2(-dz, dx), gameDt);
    v.x = x;
    v.z = z;
    v.y = (a.lift ?? 0) * (1 - f) + (b.lift ?? 0) * f;
    v.hidden = v.working = false;
    v.walking = true;
    if (v.along >= total - 1e-6) v.path = null;
  }

  /** Yerel işte düz çizgi yeterli mi? Kendi binasının avlusuna girilir, duvarı kesilmez. */
  private direct(v: View, x: number, z: number, own: number, gate: Gate | undefined, open: boolean) {
    const n = mapSize(),
      d = Math.hypot(x - v.x, z - v.z);
    if (d < 0.02) return true;
    const inOwn = (px: number, pz: number) => own > 0 && this.grids.blocking[Math.floor(pz) * n + Math.floor(px)] === own;
    const inside = inOwn(v.x, v.z);
    if (gate && !inside) return false;
    if (!open && d > 3) return false;
    return !this.wall(v.x, v.z, x, z, inside || open || inOwn(x, z) ? own : 0);
  }

  private place(state: GameState, v: View, from: AgentPoint, leg: AgentLeg | null, depart: number, arrive: number, gameDt: number) {
    const first = v.fresh;
    if (v.leg !== leg || v.depart !== depart) {
      v.arrived = v.planned = false;
      v.path = v.want = null;
      v.failed = v.lastHit = -1;
      v.depart = depart;
    }
    v.leg = leg;
    const pose = v.pose;
    pose.act = null;
    pose.feast = undefined;
    pose.chat = pose.warm = pose.climb = pose.sow = pose.harvest = pose.foundation = false;
    v.threshold = false;
    v.local = v.working = false;
    const travelling = !!leg && state.tick < arrive && arrive > depart;
    if (travelling && !v.planned && !v.want) this.request(state, v, { x: leg.to.x, y: leg.to.y, gate: leg.kind === 'site' ? undefined : this.gate(leg.to), from });
    if (v.want && (travelling || !first)) {
      // Arama sırası bekleniyor. Yeni yüklenen köylü yeri belli olana dek görünmez.
      v.walking = false;
      if (first) v.hidden = true;
      return;
    }
    if (v.path) {
      this.follow(v, gameDt, travelling ? arrive : 0);
      return;
    }
    if (travelling) {
      // Yolun sonunda bekler ya da yol yok: duvardan kestirme yapmaz.
      v.walking = false;
      if (first) v.fresh = v.hidden = false;
      return;
    }
    v.want = null;
    v.fresh = false;
    {
      const at = leg ? leg.to : from;
      const building = leg?.place != null ? this.buildings.get(leg.place) : at.b !== null ? this.buildings.get(at.b) : undefined;
      const siteLeg = leg?.kind === 'site' || leg?.act === 'hammer';
      const site = siteLeg && building ? this.structures?.siteAt(building.id) : undefined;
      const route = v.route;
      const crew = siteLeg && building ? this.crews.get(building.id) : undefined;
      const valid = !siteLeg || (!!building && (!building.complete || !!building.upgrade));
      if (
        leg &&
        valid &&
        (!v.arrived ||
          route.phase !== sitePhase(site) ||
          route.crowded !== (crew?.crowded ?? false) ||
          (route.tree >= 0 && !hasTree(state, this.map, this.grids, route.tree)))
      ) {
        route.reset(
          state,
          this.map,
          this.grids,
          building,
          leg,
          v.id,
          first ? at.x + 0.5 : v.x,
          first ? at.y + 0.5 : v.z,
          site,
          this.quality === 'low',
          this.winter,
          crew,
          first,
          v.app.child,
        );
        v.arrived = true;
      }
      const local = !!leg && valid && route.valid;
      v.local = local;
      const gate = siteLeg ? undefined : this.gate(at);
      const hideInside = !!leg?.hide && !(local && route.workshop);
      const station = local ? route.target : null;
      const f = building?.field;
      let farming = false;
      if (route.field && station && f && building) {
        const month = Math.floor(state.tick / TICKS_PER_MONTH) % 12;
        const tiles = fieldRows(building);
        const plot = leg?.plot ?? 0;
        const progress = plot * FIELD_TILES_PER_WORKER + plotProgress(f, plot, f.stage === 'ripe');
        const task = fieldTask(f, month);
        const index = Math.floor(progress);
        const tile = tiles[index];
        if (tile !== undefined && (task === 'sow' || task === 'cut') && (!leg?.fieldTask || leg.fieldTask === task) &&
            index < (plot + 1) * FIELD_TILES_PER_WORKER) {
          const n = mapSize(),
            z = Math.floor(tile / n);
          const dir = tiles[index + 1] === tile - 1 || tiles[index - 1] === tile + 1 ? -1 : 1;
          // Biçilen hattın hemen gerisinde kalır; karodan karoya kesintisiz ilerler.
          station.x = (tile % n) + 0.5 + dir * (progress - index - (task === 'cut' ? 0.86 : 0.6));
          station.z = z + 0.5;
          station.heading = dir === 1 ? 0 : Math.PI;
          station.y = 0.063;
          farming = true;
        } else if (task !== 'tend') {
          station.x = at.x + 0.5;
          station.z = at.y + 0.5;
        }
      }
      const tx = station ? station.x : (gate?.x ?? at.x + 0.5),
        tz = station ? station.z : (gate?.y ?? at.y + 0.5),
        ty = station ? station.y : (gate?.lift ?? 0);
      const own = building?.id ?? at.b ?? 0;
      if (!first && !this.direct(v, tx, tz, own, station ? undefined : gate, route.field || leg?.act === 'fish')) {
        const n = mapSize();
        let goal: Tile = { x: Math.floor(tx), y: Math.floor(tz) };
        if (gate && !station) goal = { x: gate.outsideX, y: gate.outsideY };
        else if (!isWalkable(this.map, this.grids, goal.x, goal.y)) goal = { x: at.x, y: at.y };
        v.walking = false;
        if (v.failed !== goal.y * n + goal.x) this.request(state, v, { ...goal, gate: station ? undefined : gate, end: { x: tx, z: tz }, from: at });
        else if (local) route.advance(gameDt, true);
        return;
      }
      const dx = tx - v.x,
        dz = tz - v.z,
        dy = ty - v.y;
      const distance = Math.hypot(dx, dz, dy);
      const rate = station?.climb ? 0.86 : farming ? 2.65 : local && route.field ? 0.74 : 1.85;
      const k = first || distance < 0.004 ? 1 : Math.min(1, (gameDt * rate) / distance);
      v.hidden = hideInside && (!gate || k === 1);
      v.threshold = !!gate;
      if (gate) v.side = v.sideWant = 0;
      v.x += dx * k;
      v.z += dz * k;
      v.y += dy * k;
      v.walking = (k < 1 || (farming && distance > 0.004)) && !v.hidden;
      if (v.walking) this.turnTo(v, station?.climb ? station.heading : Math.atan2(-dz, dx), gameDt);
      else if (gate && !station) this.turnTo(v, gate.east ? Math.PI : Math.PI / 2, gameDt);
      else if (station && (!route.field || farming)) {
        if (first) v.heading = station.heading;
        else this.turnTo(v, station.heading, gameDt);
      }
      if (!leg || v.hidden || !valid) return;
      let act = leg.act;
      if (local && station) {
        const busy = !!crew && station.stay > 0 && !station.climb && crew.occupied(station);
        if (crew && !busy && station.stay > 0) crew.assigned.push(station);
        if (!v.walking && !farming) route.advance(gameDt, busy);
        pose.climb = station.climb;
        pose.foundation = siteLeg && (site?.progress ?? 0) < 0.4;
        if (route.field) {
          if (farming && distance > 0.92) return;
          // Simülasyon tüm tarla vardiyalarını dig olarak yollar. Aleti evre belirler.
          if (!f || leg.carry) return;
          const tending = fieldTask(f, Math.floor(state.tick / TICKS_PER_MONTH) % 12) === 'tend';
          const task = farmAction(f.stage, f.crop, farming, tending);
          pose.sow = task === 'sow';
          pose.harvest = task === 'reap';
          act = task === 'hoe' ? 'dig' : task === 'pick' || pose.harvest ? 'gather' : null;
        } else if (route.workshop) {
          act = building?.type === 'market' ? null : building?.type === 'tannery' ? 'gather' : 'hammer';
          pose.chat = building?.type === 'market';
        }
        if (leg.kind === 'square') {
          pose.warm = this.winter;
          pose.chat = !this.winter;
        }
        if (!route.field && (busy || !station.stay || v.walking || Math.cos(v.heading - station.heading) < 0.92)) {
          act = null;
          pose.warm = pose.chat = false;
        } else if (station.pile) act = 'gather';
        else if (leg.festivalSlot !== undefined && state.events.feast && state.events.feast.until > state.tick) {
          pose.feast = leg.festivalSlot === 0 ? 'drum' : 'dance';
          pose.warm = pose.chat = false;
        }
      } else if (building?.field || act === 'chop' || act === 'mine') act = null;
      if (act || pose.sow) {
        v.working = true;
        v.work += gameDt * (farming ? 1.85 : 1);
        pose.act = act;
      }
    }
  }

  /**
   * Çarpışma (GDD 7.8): yürüyen köylüler birbirine çok yaklaşınca yürüme yönüne dik
   * yana kayar. Yalnızca görüntüdür; ızgara kovalarıyla komşular bulunur (ucuz).
   */
  private readonly buckets = new Map<number, View[]>();
  private avoid(dt: number): void {
    const buckets = this.buckets;
    for (const list of buckets.values()) list.length = 0;
    for (const v of this.agents.values()) {
      v.sideWant = 0;
      if (v.hidden) continue;
      const k = Math.floor(v.x) * 4096 + Math.floor(v.z);
      let list = buckets.get(k);
      if (!list) buckets.set(k, (list = []));
      list.push(v);
    }
    for (const v of this.agents.values()) {
      if (!v.walking || v.hidden || v.local || v.threshold) continue;
      const bx = Math.floor(v.x);
      const bz = Math.floor(v.z);
      // Yürüme yönüne dik birim (sola): heading = atan2(-dz, dx).
      const px = Math.sin(v.heading);
      const pz = Math.cos(v.heading);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = buckets.get((bx + ox) * 4096 + bz + oz);
          if (!list) continue;
          for (const o of list) {
            if (o === v) continue;
            const dx = v.x - o.x;
            const dz = v.z - o.z;
            const d = Math.hypot(dx, dz);
            if (d >= PERSONAL_SPACE) continue;
            // Karşıdakinin hangi yanında? Tam üst üsteyse kimliğe göre yan seçilir.
            const s = dx * px + dz * pz;
            const dir = Math.abs(s) > 1e-3 ? Math.sign(s) : v.id < o.id ? 1 : -1;
            v.sideWant += dir * (PERSONAL_SPACE - d);
          }
        }
      }
      v.sideWant = Math.max(-MAX_SIDESTEP, Math.min(MAX_SIDESTEP, v.sideWant));
    }
    const k = Math.min(1, dt * 5);
    for (const v of this.agents.values()) {
      if (v.local || v.threshold) v.side = v.sideWant = 0;
      if (!v.walking) v.sideWant = 0;
      v.side += (v.sideWant - v.side) * k;
      if (Math.abs(v.side) < 1e-3 || (v.side && this.wall(v.x, v.z,
        v.x + Math.sin(v.heading) * v.side, v.z + Math.cos(v.heading) * v.side))) v.side = 0;
    }
  }

  /** Segmenti genişletilmiş bina karolarıyla kesiştir. Yüksek hızda tek karede duvar atlanamaz. */
  private wall(x: number, z: number, tx: number, tz: number, permit = 0): number {
    const n = mapSize(), dx = tx - x, dz = tz - z, margin = 0.055;
    for (let j = Math.floor(Math.min(z, tz) - margin); j <= Math.max(z, tz) + margin; j++)
      for (let i = Math.floor(Math.min(x, tx) - margin); i <= Math.max(x, tx) + margin; i++) {
        const id = this.grids.blocking[j * n + i];
        if (!id || id === permit) continue;
        const ax = dx ? (i - margin - x) / dx : -Infinity, bx = dx ? (i + 1 + margin - x) / dx : Infinity;
        const az = dz ? (j - margin - z) / dz : -Infinity, bz = dz ? (j + 1 + margin - z) / dz : Infinity;
        if (Math.max(0, Math.min(ax,bx), Math.min(az,bz)) <= Math.min(1, Math.max(ax,bx), Math.max(az,bz))) return id;
      }
    return 0;
  }

  private turnTo(a: View, want: number, dt: number): void {
    let diff = want - a.heading;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    a.heading += THREE.MathUtils.clamp(diff * (1 - Math.exp(-dt * 12)), -0.48, 0.48);
  }

  // ---------- Çizim ----------

  private readonly base = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);

  private draw(dt: number, camera?: THREE.OrthographicCamera) {
    const md = this.models,
      rig = this.rig;
    if (camera) {
      camera.updateMatrixWorld();
      this.clipMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.clip.setFromProjectionMatrix(this.clipMatrix);
    }
    const high = this.quality === 'high',
      low = this.quality === 'low';
    const mat = low || this.pixels < 17 ? this.plain : high && this.pixels > 36 ? this.full : this.light;
    for (const [g, batch] of this.batches) {
      batch.n = 0;
      batch.mesh.material = g === md.simpleBody || g === md.simpleLeg || g === md.simpleArm ? this.plain : mat;
      batch.mesh.castShadow = !low && this.pixels > 19;
    }
    this.visible.length = this.unarmed.length = this.contact.n = 0;
    const shade = this.contact.mesh.material as THREE.MeshBasicMaterial;
    shade.opacity = high ? 0.49 : 0.32;
    let n = 0;
    for (const a of this.agents.values()) {
      const w = a.world;
      w.x = tileToWorldX(a.x + Math.sin(a.heading) * a.side);
      w.z = tileToWorldZ(a.z + Math.cos(a.heading) * a.side);
      a.gait.advance(w.x, w.z, a.heading, a.app, dt, a.hidden);
      if (a.hidden) continue;
      this.visible.push(w);
      if (a.role !== 'hunter') this.unarmed.push(w);
      this.sphere.center.set(w.x, a.y + 0.32, w.z);
      if (n >= CAPACITY || (camera && !this.clip.intersectsSphere(this.sphere))) continue;
      n++;
      const app = a.app,
        input = a.pose;
      const px = this.pixels * app.scale;
      const level = low || px < 17 ? 0 : high && px > 36 ? 2 : 1;
      input.walking = a.walking;
      input.gait = a.gait;
      input.time = a.time;
      input.step = a.gait.phase;
      input.work = a.work;
      input.carry = a.walking && !a.local ? (a.leg?.carry ?? null) : null;
      input.role = a.leg?.kind === 'site' || a.leg?.effect === 'pickup' ? 'builder' : a.role;
      input.barrow = !!input.carry && !app.child && input.carry !== 'bucket' && (a.leg?.kind === 'site' || (!a.role && a.id % 3 === 0));
      input.crate = !input.barrow && input.carry === 'sack' && (a.role === 'trader' || a.id % 4 === 0);
      let look = 0.27 * Math.sin(a.time * 1.08);
      if (!a.walking && !a.working && level > 0) {
        let near = 2.25;
        for (let ox = -1; ox <= 1; ox++)
          for (let oz = -1; oz <= 1; oz++) {
            const list = this.buckets.get((Math.floor(a.x) + ox) * 4096 + Math.floor(a.z) + oz);
            if (!list) continue;
            for (const other of list) {
              if (other === a) continue;
              const dx = other.x - a.x,
                dz = other.z - a.z,
                d = dx * dx + dz * dz;
              if (d >= near) continue;
              near = d;
              const turn = Math.atan2(-dz, dx) - a.heading;
              look = THREE.MathUtils.clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -0.75, 0.75);
            }
          }
      }
      a.look += (look - a.look) * Math.min(1, dt * 4);
      input.look = a.look;
      this.p.set(w.x, a.y, w.z);
      this.q.setFromAxisAngle(this.up, a.heading);
      this.s.setScalar(app.scale);
      this.base.compose(this.p, this.q, this.s);
      if (!low && px > 12 && !input.climb) {
        this.p.y += a.y ? 0.008 : 0.029;
        this.contact.add(this.clipMatrix.compose(this.p, this.q, this.s));
      }
      rig.pose(this.base, app, input, level === 0);
      emitVillager(md, rig, app, input, this.put, level);
      if (level > 0 && dt > 0 && input.act && a.lastHit >= 0 && rig.strike > a.lastHit) {
        this.dust.burst(rig.tip, input.act, level === 2 ? 6 : 2);
      }
      a.lastHit = rig.strike;
    }
    this.dust.update(dt, this.pixels, !low && this.pixels >= 17);
    const sel = this.selectedId !== null ? this.agents.get(this.selectedId) : undefined;
    this.ring.visible = !!sel && !sel.hidden;
    if (sel) this.ring.position.set(sel.world.x, sel.y + 0.066, sel.world.z);
    this.contact.flush();
    for (const b of this.batches.values()) b.flush();
  }
}

/** Bir parça türünün örnekli çizimi: her karede baştan doldurulur. */
class Batch {
  n = 0;
  private readonly color = new THREE.Color();
  private readonly matrixRange = { start: 0, count: 0 };
  private readonly colorRange = { start: 0, count: 0 };
  constructor(
    readonly mesh: THREE.InstancedMesh,
    colored: boolean,
  ) {
    if (colored) mesh.setColorAt(0, this.color.setHex(0xffffff));
  }

  add(m: THREE.Matrix4, color?: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(this.n, m);
    if (color !== undefined) this.mesh.setColorAt(this.n, this.color.setHex(color));
    this.n++;
  }

  flush(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.matrixRange.count = this.n * 16;
    this.mesh.instanceMatrix.updateRanges.push(this.matrixRange);
    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.clearUpdateRanges();
      this.colorRange.count = this.n * 3;
      this.mesh.instanceColor.updateRanges.push(this.colorRange);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Yol boyunca biriken yürüme maliyeti (pathfinding.ts ile aynı kural: yol, patika, engel). */
function cumulative(path: Waypoint[], grids: Grids, walk: WalkGrid | undefined): number[] {
  const out = [0];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    // Süre yalnızca uzunluk ve yol/patika hızıyla: engel maliyeti yol seçimi içindir, köylü
    // ağacın yanında yavaşlamaz.
    if (a.lift !== undefined || b.lift !== undefined || !Number.isInteger(a.x + a.y) || !Number.isInteger(b.x + b.y)) {
      out.push(out[i - 1]! + Math.hypot(a.x - b.x, a.y - b.y));
      continue;
    }
    const ia = a.y * mapSize() + a.x;
    const ib = b.y * mapSize() + b.x;
    const diagonal = a.x !== b.x && a.y !== b.y;
    const step = stepCost(grids, walk, ia, ib, diagonal) / (walk && !(grids.road[ia] && grids.road[ib]) ? walk.enter[ib]! : 1);
    out.push(out[i - 1]! + step);
  }
  return out;
}
