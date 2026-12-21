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
  /** Yolu bulunmuş yolculuğun çıkış tick'i (-1: yok). */
  pathFor: number;
  pathStart: number;
  inside: number;
  detour: Tile[] | null;
  detourGoal: number;
  detourIndex: number;
  path: Waypoint[] | null;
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
  readonly reapers: WorldPosition[] = [];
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
      const mesh = new THREE.InstancedMesh(geo, this.full, CAPACITY * (double ? 2 : 1));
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
    this.reapers.length = this.visible.length = this.unarmed.length = 0;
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
      this.grids = layoutGrids(state);
      // Yerleşim değişti: yollar yeniden bulunur.
      for (const a of this.agents.values()) {
        a.pathFor = -1;
        a.detourGoal = -1;
        a.arrived = false;
      }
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
      const first = !v;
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
          pathFor: -1,
          pathStart: 0,
          inside: 0,
          detour: null,
          detourGoal: -1,
          detourIndex: 0,
          path: null,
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
      const ox = v.x, oz = v.z;
      this.place(state, v, ag.from, ag.leg, ag.depart, ag.arrive, gameDt, first);
      this.guardMove(v, ox, oz, gameDt, first);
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

  private place(state: GameState, v: View, from: AgentPoint, leg: AgentLeg | null, depart: number, arrive: number, gameDt: number, first: boolean) {
    if (v.leg !== leg || (state.tick < arrive && v.arrived)) {
      v.arrived = false;
      v.pathFor = -1;
      v.detourGoal = -1;
      v.lastHit = -1;
    }
    v.leg = leg;
    const pose = v.pose;
    pose.act = null;
    pose.chat = pose.warm = pose.climb = pose.sow = pose.harvest = pose.foundation = false;
    v.threshold = false;
    v.local = v.working = false;
    if (!leg || state.tick >= arrive || arrive <= depart) {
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
          station.x = (tile % n) + 0.5 + dir * ((progress - index - 0.5) * 0.66 - 0.1);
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
      } else if (building?.field || act === 'chop' || act === 'mine') act = null;
      if (act || pose.sow) {
        v.working = true;
        v.work += gameDt * (farming ? 1.85 : 1);
        pose.act = act;
      }
      return;
    }
    v.arrived = false;
    v.y = Math.max(0, v.y - gameDt * 1.5);
    v.hidden = false;
    v.working = false;
    v.walking = true;
    if (v.pathFor !== depart && this.pathBudget > 0 && performance.now() < this.pathDeadline) {
      this.pathBudget--;
      v.pathFor = depart;
      // Yeniden planlama gerçek konumdan başlar. İlk çizimde kayıtlı yolun zamanını koru.
      const start = this.gate(from);
      const origin = first || (start && v.inside === from.b) ? from : { x: Math.floor(v.x), y: Math.floor(v.z) };
      v.pathStart = first ? depart : Math.max(depart, state.tick);
      v.path = findPath(this.map, this.grids, origin, leg.to, 25000, this.walk);
      if (v.path) {
        const end = leg.kind === 'site' ? undefined : this.gate(leg.to);
        if (start && origin === from) this.approach(v.path, start, true);
        if (end) this.approach(v.path, end, false);
      }
      v.cum = v.path ? cumulative(v.path, this.grids, this.walk) : [];
    }
    const p = Math.min(1, Math.max(0, (this.now - v.pathStart) / Math.max(1, arrive - v.pathStart)));
    let nx: number;
    let nz: number;
    const path = v.pathFor === depart ? v.path : null;
    if (path && path.length >= 2) {
      const total = v.cum[v.cum.length - 1]!;
      const want = p * total;
      let i = 1;
      while (i < path.length - 1 && v.cum[i]! < want) i++;
      const a = path[i - 1]!;
      const b = path[i]!;
      const seg = v.cum[i]! - v.cum[i - 1]!;
      const f = seg > 0 ? (want - v.cum[i - 1]!) / seg : 1;
      v.y = (a.lift ?? 0) * (1 - f) + (b.lift ?? 0) * f;
      if (a.lift !== undefined || b.lift !== undefined) {
        v.threshold = true;
        v.side = v.sideWant = 0;
      }
      nx = a.x + 0.5 + (b.x - a.x) * f;
      nz = a.y + 0.5 + (b.y - a.y) * f;
    } else {
      // Arama beklerken veya yol yoksa duvar içinden doğrudan hedefe yönelme.
      v.walking = false;
      return;
    }
    const dx = nx - v.x,
      dz = nz - v.z;
    const moved = Math.hypot(dx, dz);
    if (moved > 1e-4) this.turnTo(v, Math.atan2(-dz, dx), gameDt);
    // Yerel vardiyadan ana rotaya dönerken kapıya ışınlanma.
    const fraction = first || moved < 0.02 ? 1 : Math.min(1, (gameDt * 3.6) / moved);
    v.x += dx * fraction;
    v.z += dz * fraction;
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

  private guardMove(v: View, x: number, z: number, dt: number, first: boolean) {
    const l = v.leg;
    const dest = l && l.kind !== 'site' && this.gate(l.to) ? l.to.b ?? 0 : 0;
    const gate = this.gates.get(dest);
    const here = this.wall(x,z,x,z);
    if (v.inside && !this.gates.has(v.inside)) v.inside = 0;
    if (first && gate && (v.hidden || v.local || v.threshold) && this.wall(v.x,v.z,v.x,v.z) === dest) {
      v.inside = dest;
      return;
    }
    if (here && !v.inside) {
      // İnşaat mevcut konumun üstüne kondu. En yakın boş karoya çıkar.
      const n = mapSize();
      for (let r = 0; r < n; r++) {
        for (let j = Math.floor(z)-r; j <= Math.floor(z)+r; j++)
          for (let i = Math.floor(x)-r; i <= Math.floor(x)+r; i++) {
            if (Math.max(Math.abs(j-Math.floor(z)), Math.abs(i-Math.floor(x))) !== r || !isWalkable(this.map,this.grids,i,j)) continue;
            v.x = i + 0.5; v.z = j + 0.5; v.pathFor = -1; v.hidden = false;
            return;
          }
      }
    }
    if (first && !this.wall(v.x,v.z,v.x,v.z)) return;
    let tx = v.x, tz = v.z;
    let permit = v.inside;
    const exit = this.gates.get(permit);
    if (exit && (dest !== permit || this.wall(tx,tz,tx,tz) !== permit)) {
      // Önce içeriden eşiğe, sonra kapının önüne.
      const aligned = Math.abs(exit.east ? z - exit.y : x - exit.x) < 0.02;
      tx = aligned && exit.east ? exit.right + 0.18 : exit.x;
      tz = aligned && !exit.east ? exit.bottom + 0.18 : exit.y;
      v.hidden = false;
    } else if (!permit && gate && (v.threshold || v.local || v.hidden) && this.wall(tx,tz,tx,tz) === dest) {
      const aligned = gate.east ? x >= gate.right && Math.abs(z-gate.y) < 0.08 : z >= gate.bottom && Math.abs(x-gate.x) < 0.08;
      if (aligned) {
        permit = dest;
        tx = gate.x; tz = gate.y;
      } else {
        tx = gate.east ? gate.right + 0.5 : gate.x;
        tz = gate.east ? gate.y : gate.bottom + 0.5;
      }
    }
    if (this.wall(x,z,tx,tz,permit)) {
      // Yerel iş, kaçınma veya atlanan kare yüzünden rota köşe kesiyorsa A* ile dolaş.
      const goalX = Math.floor(v.local ? v.route.target.x : l?.to.x ?? tx);
      const goalZ = Math.floor(v.local ? v.route.target.z : l?.to.y ?? tz);
      const gx = gate ? gate.outsideX : goalX, gz = gate ? gate.outsideY : goalZ;
      const key = gz * mapSize() + gx;
      if (v.detourGoal !== key && this.pathBudget > 0 && performance.now() < this.pathDeadline) {
        this.pathBudget--;
        v.detourGoal = key;
        v.detour = findPath(this.map,this.grids,{x: Math.floor(x), y: Math.floor(z)}, {x:gx,y:gz},25000,this.walk);
        v.detourIndex = 0;
      }
      tx = x; tz = z;
      if (v.detourGoal === key && v.detour) {
        while (v.detourIndex < v.detour.length) {
          const p = v.detour[v.detourIndex]!;
          if (Math.hypot(p.x + 0.5-x,p.y + 0.5-z) < 0.04) { v.detourIndex++; continue; }
          if (!this.wall(x,z,p.x+0.5,p.y+0.5,permit)) { tx = p.x+0.5; tz = p.y+0.5; }
          break;
        }
      }
      v.working = false; v.pose.act = null; v.pose.sow = v.pose.harvest = false;
      v.hidden = false;
    }
    if (tx !== v.x || tz !== v.z) {
      const dist = Math.hypot(tx-x,tz-z);
      const k = dist ? Math.min(1,dt*3.6/dist) : 0;
      v.x = x + (tx-x)*k; v.z = z + (tz-z)*k;
      v.walking = dist > 0.001;
      if (v.walking) this.turnTo(v,Math.atan2(z-tz,tx-x),dt);
      if (!gate || Math.hypot(v.x-gate.x,v.z-gate.y) > 0.01) v.hidden = false;
    }
    v.inside = permit && this.wall(v.x,v.z,v.x,v.z) === permit ? permit : 0;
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
    this.reapers.length = this.visible.length = this.unarmed.length = this.contact.n = 0;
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
      if (input.harvest) this.reapers.push(w);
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
