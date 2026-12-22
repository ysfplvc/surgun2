import * as THREE from 'three';
import type { SeasonId } from '../data/calendar';
import { TICKS_PER_MONTH } from '../data/calendar';
import { DEPOSIT, SAPLING_YEARS } from '../data/economy';
import { TERRAIN } from '../data/map';
import { mapSize } from '../sim/map';
import { yearsToTicks } from '../sim/calendar';
import { tileIndex, type WorldMap } from '../sim/map';
import { buildingRect, layoutGrids, mineFace } from '../sim/placement';
import type { GameState } from '../sim/state';
import { hasTree } from '../sim/trees';
import { tileCount, tileHash, tileToWorldX, tileToWorldZ, valueNoise } from './coords';
import { GEO, lambert, SNOW_COLOR } from './kit';
import { SEASONAL } from './materials';
import {
  broadleafModels,
  orchardWood,
  rootsAndLimbs,
  crownTips,
  fallenWood,
  bushModels,
  coniferModels,
  flowerGeometry,
  NATURE,
  rockModels,
  oreOutcrop,
  stumpModels,
  tuftGeometry,
  type TreeModel,
} from './nature-models';
import { buildHills } from './hills-view';
import { CellView, CulledInstances } from './culled';
import { BRIDGE_MATERIAL, bridgeModels, bridgePieces, type BridgePieceId } from './bridge-models';
import {
  BED_Y,
  buildGroundGeometry,
  buildWaterMesh,
  depth01,
  groundMaterial,
  ShoreDecor,
  ShoreSurface,
  waterField,
  waterMaterial,
  WATER_Y,
  type WaterField,
} from './water-view';
import { CropsView } from './crops-view';
import { QUALITY_SETTINGS, type Quality } from './quality';
import { Pollen } from './pollen';
import { meadow } from './botany';
import { GroundWear } from './ground-wear';
import { WildView } from './wild-view';

/**
 * Arazi görünümü (M7): zemin dokusu ve nehir yatağı, hareketli su, vadiyi çevreleyen
 * tepeler, iki tür ağaç (iğne ve geniş yapraklı), ot tutamları, çiçekler, kütükler,
 * yollar ve köprüler.
 *
 * Harita tohumdan üretildiği için arazi yalnızca yeni oyun / kayıt yüklemede kurulur;
 * ağaçlar (kesilen, dikilen), yollar ve köprüler durum değiştikçe güncellenir.
 * Kar örtüsü `snow` (0..1) ile verilir: zemin dokusu ve gölgelendiricideki kar birlikte değişir.
 */

interface SeasonPalette {
  grass: number;
  forestFloor: number;
  leaves: number;
  needles: number;
  tuft: number;
  sky: number;
  water: number;
}

export const PALETTES: Record<SeasonId, SeasonPalette> = {
  spring: { grass: 0x91ac5c, forestFloor: 0x617f43, leaves: 0x88af50, needles: 0x426d4b, tuft: 0x84a856, sky: 0xc9dfeb, water: 0x236e85 },
  summer: { grass: 0x869e4f, forestFloor: 0x536d3b, leaves: 0x69983f, needles: 0x3e6545, tuft: 0x97a858, sky: 0xc7dfe9, water: 0x236d81 },
  autumn: { grass: 0xa59a59, forestFloor: 0x79653d, leaves: 0xd58338, needles: 0x4a6440, tuft: 0xb49956, sky: 0xe8d7c4, water: 0x346a7f },
  winter: { grass: 0x928663, forestFloor: 0x716553, leaves: 0x876e58, needles: 0x385749, tuft: 0x9c8360, sky: 0xdce2ef, water: 0x356985 },
};

const SAND = new THREE.Color(0xcdb989);
const ROCK = new THREE.Color(0x8d8a84);
/** Nehir yatağı: kıyıda kumlu-yeşil, derinde koyu. */
const RIVERBED_SHALLOW = new THREE.Color(0x6f7a5a);
const RIVERBED = new THREE.Color(0x2f4c46);

const lambertPebble = lambert(0xb9a27c, { snow: true });
const MAX_TUFTS = 18000;
const MAX_FLOWERS = 4600;
const SAPLING_TICKS = yearsToTicks(SAPLING_YEARS);
const SUMMER_GRASS = new THREE.Color(PALETTES.summer.grass);
const clampTint = (v: number) => Math.min(1.35, Math.max(0.65, v));
/** Geniş yapraklıların tek tek renk çarpanı: aynı mevsimde sarıya ve kızıla çalanlar olur. */
const CROWN_TINTS = [
  new THREE.Color(1, 1, 1),
  new THREE.Color(1.0, 1.28, 0.85),
  new THREE.Color(0.82, 0.68, 0.66),
  new THREE.Color(0.92, 1.05, 0.95),
];
const PINE_TINTS = [
  new THREE.Color(0.79, 0.96, 1.16),
  new THREE.Color(1.21, 1.15, 0.86),
  new THREE.Color(0.88, 0.78, 0.73),
  new THREE.Color(1.04, 1.1, 1.05),
];
const ROCK_TINTS = [
  new THREE.Color(0.92, 0.98, 1.1),
  new THREE.Color(1.16, 1.07, 0.91),
  new THREE.Color(0.86, 0.83, 0.8),
  new THREE.Color(1.05, 1.05, 1.02),
];
const FLOWER_COLORS = [0xf2e6a0, 0xe8a0b8, 0xffffff, 0xb8a0e8, 0xf0c060];

/** Tek kanallı temas gölgesi. Hem karada hem suda kullanılır, kamera hareketinde değişmez. */
class ContactMap {
  private readonly density = 6;
  private readonly width = mapSize() * this.density;
  readonly pixels = new Uint8Array(this.width * this.width);
  readonly texture = new THREE.DataTexture(this.pixels, this.width, this.width, THREE.RedFormat);

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.unpackAlignment = 1;
  }

  /** Merkez dünya koordinatlarında. Geniş tabanlar için ortası düz, yuvarlak köşeli gölge. */
  stamp(x: number, z: number, radius: number, strength: number, halfX = 0, halfZ = 0): void {
    const d = this.density,
      width = this.width;
    const cx = x * d + width / 2 - 0.5,
      cy = z * d + width / 2 - 0.5;
    const rx = (halfX + radius) * d,
      ry = (halfZ + radius) * d;
    for (let j = Math.max(0, Math.ceil(cy - ry)); j <= Math.min(width - 1, cy + ry); j++) {
      const dz = Math.max(0, Math.abs(j - cy) / d - halfZ) / radius;
      for (let i = Math.max(0, Math.ceil(cx - rx)); i <= Math.min(width - 1, cx + rx); i++) {
        const dx = Math.max(0, Math.abs(i - cx) / d - halfX) / radius;
        const falloff = Math.max(0, 1 - dx * dx - dz * dz);
        const k = j * width + i;
        this.pixels[k] = Math.max(this.pixels[k]!, 255 * strength * falloff * falloff);
      }
    }
  }
}

export class TerrainView {
  readonly group = new THREE.Group();

  private readonly texData: Uint8Array;
  private readonly texture: THREE.DataTexture;
  private readonly pollen = new Pollen();
  private wet = false;
  readonly crops: CropsView;
  private quality: Quality = 'high';
  private far = false;
  private readonly wear = new GroundWear();
  private readonly contacts = new ContactMap();
  private contactKey = '';
  private readonly waterMat = waterMaterial(PALETTES.spring.water, this.contacts.texture);
  private readonly groundMat: THREE.MeshStandardMaterial;
  private readonly water: WaterField;
  private readonly shore: ShoreDecor;
  /** Ağaç çeşitleri: her çeşidin gövde ve taç örnekleri (görüş dışı çizilmez). */
  private readonly conifers: TreeSet[];
  private readonly broadleaves: TreeSet[];
  private readonly cellView = new CellView();
  private readonly culled: CulledInstances[] = [];
  private readonly stumps: CulledInstances[];
  private readonly bushes: CulledInstances[];
  private readonly tufts: CulledInstances;
  private readonly flowers: CulledInstances;
  private readonly ferns: CulledInstances;
  private readonly debris: CulledInstances;
  private readonly stones: CulledInstances;
  private readonly limbs: CulledInstances;
  private readonly pineTips: CulledInstances;
  private readonly oakTips: CulledInstances;
  /** Köprü parçaları (bridge-models.ts), parça başına bir InstancedMesh. */
  private readonly bridges: Record<BridgePieceId, THREE.InstancedMesh>;
  /** Toplanabilir nesneler ve emir alanları (M10 aşama 2). */
  private readonly wild = new WildView();
  /** Görünüm durumu: 1 = yol (karada), 2 = kesilmiş orman. */
  private readonly ground = new Uint8Array(tileCount());
  private syncKey = '';
  private decoKey = '';

  private palette: Record<keyof SeasonPalette, THREE.Color>;
  private target: SeasonId = 'spring';
  private transitioning = true;
  private snow = 0;
  private paintedSnow = -1;
  /** Süsler (ot, çiçek) gösterilsin mi (kalite ayarı). */
  private decorations = true;
  /** Harita dışı kenar kuşağının ot ve çalıları. */
  private outerDecor: THREE.Group | null = null;
  readonly sky = new THREE.Color();

  constructor(private readonly map: WorldMap) {
    this.palette = toColors(PALETTES.spring);

    // Zemin: karo köşelerinde yükseklik (nehir yatağı) + karo başına renk dokusu.
    this.texData = new Uint8Array(mapSize() * mapSize() * 4);
    this.texture = new THREE.DataTexture(this.texData, mapSize(), mapSize(), THREE.RGBAFormat);
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.water = waterField(map);
    const surface = new ShoreSurface(map, this.water);
    const deciduous = broadleafModels();
    this.crops = new CropsView(map, { trunk: orchardWood(), crown: deciduous[0]!.crown }, this.addCulled.bind(this));
    this.groundMat = groundMaterial(this.texture, WATER_Y, this.contacts.texture, this.wear.texture, this.crops.ground);
    const ground = new THREE.Mesh(buildGroundGeometry(surface, BED_Y), this.groundMat);
    ground.receiveShadow = true;
    ground.name = 'ground';
    this.group.add(ground);

    this.shore = new ShoreDecor(map, this.water, WATER_Y);
    const hills = buildHills(map, this.hillsMat, this.waterMat, this.shore.reedMat, (px, py) => surface.waterAttrs(px, py));
    this.outerDecor = hills.userData.decor as THREE.Group;
    this.group.add(hills);
    this.group.add(buildWaterMesh(surface, this.waterMat, WATER_Y));
    this.group.add(this.shore.group);
    this.buildRocks();

    // Ağaçlar: çeşit başına gövde + taç (geometriler nature-models.ts'te).
    const treeSets = (models: TreeModel[], crownMat: THREE.Material): TreeSet[] =>
      models.map((md) => ({
        trunk: this.addCulled(md.trunk, NATURE.bark, true, tileCount()),
        crown: this.addCulled(md.crown, crownMat, true, tileCount()),
      }));
    this.conifers = treeSets(coniferModels(), NATURE.needles);
    this.broadleaves = treeSets(deciduous, NATURE.leaves);
    this.stumps = stumpModels().map((g) => this.addCulled(g, NATURE.stump, false, tileCount()));
    this.bushes = bushModels().map((g) => this.addCulled(g, NATURE.bush, true, 2500));

    // Ot tutamları ve çiçekler.
    this.tufts = this.addCulled(tuftGeometry(), NATURE.tuft, false, MAX_TUFTS);
    this.flowers = this.addCulled(flowerGeometry(), NATURE.flower, false, MAX_FLOWERS);

    this.ferns = this.addCulled(meadow(true), NATURE.tuft, false, 3000);
    this.debris = this.addCulled(fallenWood(), NATURE.stump, false, 1000);
    this.stones = this.addCulled(GEO.ico.clone(), lambertPebble, false, 6000);
    this.limbs = this.addCulled(rootsAndLimbs(), NATURE.bark, true, 5000);
    this.pineTips = this.addCulled(crownTips(true), NATURE.needles, false, 4500);
    this.oakTips = this.addCulled(crownTips(false), NATURE.leaves, false, 4500);

    // Köprüler: su üstündeki yol karolarına döşeme, köşe, köprü başı ve ayak parçaları.
    const bm = bridgeModels();
    const cap: Record<BridgePieceId, number> = { deck: 1024, corner: 256, end: 512, pier: 512 };
    this.bridges = {} as Record<BridgePieceId, THREE.InstancedMesh>;
    for (const id of Object.keys(cap) as BridgePieceId[]) {
      const mesh = new THREE.InstancedMesh(bm[id], BRIDGE_MATERIAL, cap[id]);
      mesh.count = 0;
      mesh.castShadow = mesh.receiveShadow = true;
      this.bridges[id] = mesh;
      this.group.add(mesh);
    }

    this.group.add(this.wild.group, this.pollen.points);
    this.setSeason('spring', true);
  }

  private addCulled(geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean, capacity: number): CulledInstances {
    const set = new CulledInstances(geo, mat, shadow, capacity);
    this.group.add(set.group);
    this.culled.push(set);
    return set;
  }

  /** Kamera yerine oturduktan sonra her karede: yalnızca görünen ağaç ve süsler çizilir. */
  cull(camera: THREE.Camera): void {
    this.far = camera instanceof THREE.OrthographicCamera && (camera.top - camera.bottom) / camera.zoom > 32;
    const nearby = this.decorations && !this.far;
    this.limbs.group.visible = this.pineTips.group.visible = this.oakTips.group.visible = nearby && this.quality === 'high';
    this.ferns.group.visible = this.debris.group.visible = this.stones.group.visible = nearby;
    this.flowers.group.visible = nearby && (this.target === 'spring' || this.target === 'summer');
    this.pollen.points.visible = nearby && !this.wet && this.target === 'summer' && this.snow < 0.02;
    this.tufts.group.visible = nearby && this.snow < 0.68;
    const changed = this.cellView.update(camera);
    this.shore.cull(this.cellView, changed);
    this.wild.cull(this.cellView, changed);
    for (const set of this.culled) set.apply(this.cellView, changed);
  }

  setDecorations(on: boolean, quality: Quality = 'high'): void {
    if (on !== this.decorations || quality !== this.quality) this.contactKey = this.decoKey = this.syncKey = '';
    this.quality = quality;
    this.decorations = on;
    this.tufts.group.visible = this.flowers.group.visible = on;
    for (const b of this.bushes) b.group.visible = on;
    if (this.outerDecor) this.outerDecor.visible = on;
    this.shore.setVisible(on);
  }

  /**
   * Ağaçları, yolları ve köprüleri durumla eşler. Ucuz bir anahtarla yalnızca
   * yerleşim, orman ya da ay değiştiğinde yeniden kurulur.
   */
  sync(state: GameState, dockContacts: readonly THREE.Vector3[], wet = false, dt = 0): void {
    this.wet = wet;
    this.crops.sync(state, this.far && this.quality === 'high' ? 'medium' : this.quality, wet, dt);
    this.wild.sync(state);
    this.syncRocks(state);
    const felled = Object.keys(state.trees.felled);
    const planted = Object.keys(state.trees.planted);
    const cleared = Object.keys(state.trees.cleared ?? {});
    const key = `${state.layoutVersion}|${felled.length}|${planted.length}|${cleared.length}|${Math.floor(state.tick / TICKS_PER_MONTH)}|${state.paths?.rev ?? 0}`;
    const contactKey = `${state.layoutVersion}|${this.rockKey}|${felled.length}|${planted.length}|${cleared.length}|${Math.floor(state.tick / TICKS_PER_MONTH)}`;
    const refresh = contactKey !== this.contactKey;
    if (key === this.syncKey && !refresh) return;
    if (refresh) {
      this.contactKey = contactKey;
      this.contacts.pixels.fill(0);
      for (const bd of state.buildings) {
        if (bd.mask || bd.type === 'field') continue;
        const r = buildingRect(bd);
        const cx = tileToWorldX(r.x + r.w / 2),
          cz = tileToWorldZ(r.y + r.h / 2);
        if (bd.type === 'town_square') {
          this.contacts.stamp(cx, cz, 1, 0.91);
          for (let i = 0; i < 4; i++) {
            const a = (i * Math.PI) / 2 + 0.4;
            for (const k of [-0.29, 0, 0.29])
              this.contacts.stamp(cx + Math.cos(a) * 1.15 - Math.sin(a) * k, cz + Math.sin(a) * 1.15 + Math.cos(a) * k, 0.38, 0.68);
          }
          continue;
        }
        if (bd.type === 'pasture' || bd.type === 'orchard') {
          for (const side of [-1, 1]) {
            this.contacts.stamp(cx, cz + side * (r.h / 2 - 0.15), 0.34, 0.48, r.w / 2 - 0.14);
            this.contacts.stamp(cx + side * (r.w / 2 - 0.15), cz, 0.34, 0.48, 0, r.h / 2 - 0.14);
          }
          if (bd.type === 'pasture') this.contacts.stamp(cx - r.w / 2 + 1.32, cz - r.h / 2 + 1.04, 0.68, 0.74, 0.8, 0.46);
          continue;
        }
        this.contacts.stamp(
          tileToWorldX(r.x + r.w / 2),
          tileToWorldZ(r.y + r.h / 2),
          0.86,
          0.78,
          Math.max(0, r.w / 2 - 0.4),
          Math.max(0, r.h / 2 - 0.4),
        );
      }
      if (this.decorations) {
        const grids = layoutGrids(state);
        for (const { tile, mt } of this.shore.bankRocks) {
          if (!grids.occupancy[tile] && !grids.road[tile]) this.contacts.stamp(mt.elements[12], mt.elements[14], mt.getMaxScaleOnAxis() * 0.92, 0.97);
        }
      }
      for (const p of dockContacts) this.contacts.stamp(p.x, p.z, 0.45, 1);
      for (const set of this.rockSets)
        for (let n = 0; n < set.base.length; n++) {
          const rock = set.base[n]!;
          const size = rock.getMaxScaleOnAxis() * set.scale[n]!;
          if (size > 0) this.contacts.stamp(rock.elements[12], rock.elements[14], size * 0.87, 0.96);
        }
    }
    this.syncKey = key;
    const map = this.map;
    const grids = layoutGrids(state);

    // Ağaçlar ve kütükler.
    const m = new THREE.Matrix4();
    if (refresh) {
      const treeMeshes = [...this.conifers, ...this.broadleaves].flatMap((t) => [t.trunk, t.crown]);
      for (const set of [...treeMeshes, ...this.stumps, this.limbs, this.pineTips, this.oakTips]) set.reset();
      for (let i = 0; i < tileCount(); i++) {
        const x = i % mapSize();
        const y = (i - x) / mapSize();
        const p = state.trees.planted[i];
        let size = 0;
        if (p !== undefined) {
          if (grids.occupancy[i] !== 0 || grids.road[i]) continue;
          size = 0.3 + 0.7 * Math.min(1, (state.tick - p) / SAPLING_TICKS);
        } else if (hasTree(state, map, grids, i)) size = 1;
        else {
          if (state.trees.felled[i] !== undefined && grids.occupancy[i] === 0 && !grids.road[i]) {
            this.treeMatrix(i, 1, m);
            pick(this.stumps, x, y).add(x, y, m);
          }
          continue;
        }
        this.treeMatrix(i, size, m);
        if (refresh) this.contacts.stamp(m.elements[12], m.elements[14], 0.84 * m.getMaxScaleOnAxis(), 0.93);
        const pine = isConifer(x, y);
        if (this.quality === 'high') {
          this.limbs.add(x, y, m);
          (pine ? this.pineTips : this.oakTips).add(x, y, m);
        }
        if (pine) {
          const set = pick(this.conifers, x, y);
          set.trunk.add(x, y, m);
          set.crown.add(x, y, m, PINE_TINTS[Math.floor(tileHash(x, y, 12) * PINE_TINTS.length)]!);
        } else {
          const set = pick(this.broadleaves, x, y);
          set.trunk.add(x, y, m);
          set.crown.add(x, y, m, CROWN_TINTS[Math.floor(tileHash(x, y, 12) * CROWN_TINTS.length)]!);
        }
      }
      for (const set of [...treeMeshes, ...this.stumps, this.limbs, this.pineTips, this.oakTips]) set.finish();
    }
    // Zemin: yollar ve kesilmiş orman.
    this.ground.fill(0);
    for (const k of felled) this.ground[Number(k)] = 2;
    // Temizlenen yer orman zemini değil, açık çimen görünür.
    for (const k of cleared) this.ground[Number(k)] = 2;
    // Patikalar (M10): sık yürünen çimen toprağa döner.
    if (state.paths) for (const i of state.paths.on) if (i < this.ground.length) this.ground[i] = 3;
    const roadSet = new Set(state.roads);
    const waterRoads: [number, number][] = [];
    for (const i of state.roads) {
      if (map.terrain[i] !== TERRAIN.water) {
        this.ground[i] = 1;
        continue;
      }
      const x = i % mapSize();
      waterRoads.push([x, (i - x) / mapSize()]);
    }
    const inMap = (x: number, y: number) => x >= 0 && y >= 0 && x < mapSize() && y < mapSize();
    const pieces = bridgePieces(
      waterRoads,
      (x, y) => inMap(x, y) && roadSet.has(tileIndex(x, y)),
      (x, y) => !inMap(x, y) || map.terrain[tileIndex(x, y)] === TERRAIN.water,
    );
    for (const mesh of Object.values(this.bridges)) mesh.count = 0;
    const pos = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (const p of pieces) {
      const mesh = this.bridges[p.piece];
      if (mesh.count >= mesh.instanceMatrix.count) continue;
      pos.set(tileToWorldX(p.x), 0, tileToWorldZ(p.y));
      q.setFromAxisAngle(yAxis, p.rotY);
      mesh.setMatrixAt(mesh.count++, m.compose(pos, q, one));
      if (refresh && p.piece === 'pier') {
        for (const offset of [-0.3, 0.3]) {
          this.contacts.stamp(pos.x + Math.sin(p.rotY) * offset, pos.z + Math.cos(p.rotY) * offset, 0.49, 1);
        }
      }
    }
    for (const mesh of Object.values(this.bridges)) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
    if (refresh) this.contacts.texture.needsUpdate = true;
    this.paintGround();

    this.wear.sync(state, this.ground);
    const decoKey = `${state.layoutVersion}|${felled.length}|${cleared.length}|${state.paths?.rev ?? 0}`;
    if (decoKey !== this.decoKey) {
      this.decoKey = decoKey;
      this.placeDecorations(grids.occupancy, grids.road);
      this.shore.update(grids.occupancy, grids.road);
    }
  }

  /** Ot tutamları ve çiçekler: boş çimen karolarına, karo karmasıyla sabit yerlerde. */
  private placeDecorations(occupancy: Int32Array, road: Uint8Array): void {
    const map = this.map;
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    this.pollen.reset();
    const cfg = QUALITY_SETTINGS[this.decorations && this.quality === 'low' ? 'medium' : this.quality];
    const high = this.quality === 'high';
    for (const set of [...this.bushes, this.tufts, this.flowers, this.ferns, this.debris, this.stones]) set.reset();
    const forestAt = (x: number, y: number) => x >= 0 && y >= 0 && x < mapSize() && y < mapSize() && map.forest[tileIndex(x, y)] === 1;
    for (let i = 0; i < tileCount(); i++) {
      if (map.terrain[i] !== TERRAIN.grass || occupancy[i] !== 0 || !this.decorations) continue;
      const x = i % mapSize();
      const y = (i - x) / mapSize();
      const worn = road[i] || this.ground[i] === 3;
      const forest = map.forest[i] === 1 && this.ground[i] !== 2;
      if (tileHash(x, y, 122) < (worn ? 0.36 : 0.045)) {
        const sz = 0.038 + tileHash(x, y, 123) * 0.07;
        p.set(tileToWorldX(x + 0.2 + tileHash(x, y, 125) * 0.6), -0.007, tileToWorldZ(y + 0.2 + tileHash(x, y, 126) * 0.6));
        this.stones.add(x, y, m.compose(p, q, s.set(sz * 1.45, sz * 0.42, sz)));
      }
      if (worn) {
        // Yalnız yol sınırına bakan açık, kuru çimenin içine kısa otlar ekle.
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const j = i + dx + dz * mapSize();
          if (x + dx < 0 || x + dx >= mapSize() || map.terrain[j] !== TERRAIN.grass || occupancy[j] || road[j] || this.ground[j] === 3) continue;
          const offset = tileHash(i, j, 15) - 0.5;
          if (!high && offset < 0) continue;
          p.set(tileToWorldX(x + 0.5 + 0.65 * dx + 0.65 * offset * dz), 0, tileToWorldZ(y + 0.5 + 0.65 * dz - 0.65 * offset * dx));
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, offset * 6.28);
          this.tufts.add(x, y, m.compose(p, q, s.set(0.68, 0.49, 0.68)));
        }
        continue;
      }
      if (!forest && tileHash(x, y, 148) < cfg.pollen)
        this.pollen.add(tileToWorldX(x + 0.5), 0.25 + tileHash(x, y, 149) * 0.38, tileToWorldZ(y + 0.5));
      const edge = forestAt(x - 1, y) || forestAt(x + 1, y) || forestAt(x, y - 1) || forestAt(x, y + 1);
      if ((forest || edge) && tileHash(x, y, 97) < (high ? 0.18 : 0.07)) {
        const log = tileHash(x, y, 98) < 0.075;
        const sz = 0.64 + tileHash(x, y, 99) * 0.46;
        p.set(tileToWorldX(x + 0.5), 0, tileToWorldZ(y + 0.5));
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 100) * 6.28);
        (log ? this.debris : this.ferns).add(x, y, m.compose(p, q, s.setScalar(sz)));
      }
      const h = tileHash(x, y, 21);
      const fert = map.fertility[i]! / 100;
      // Çalılar: orman kenarında ve kıyıda, ağaçsız karolarda.
      if (!forest) {
        const shore = map.distWater[i]! <= 2;
        const hb = tileHash(x, y, 41);
        if (hb < (edge ? 0.3 : shore ? 0.12 : 0.015)) {
          const sz = 0.75 + tileHash(x, y, 42) * 0.6;
          p.set(tileToWorldX(x + 0.2 + tileHash(x, y, 43) * 0.6), 0, tileToWorldZ(y + 0.2 + tileHash(x, y, 44) * 0.6));
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 45) * 6.28);
          pick(this.bushes, x + 7, y).add(x, y, m.compose(p, q, s.set(sz, sz * (0.8 + tileHash(x, y, 46) * 0.4), sz)));
        }
      }
      if (h < (forest ? 0.25 : 0.49 + fert * 0.34) * cfg.meadowDensity) {
        for (let k = 0; k < (high ? (h < 0.21 ? 6 : 3) : 2); k++) {
          const sz = 0.4 + tileHash(x, y, 22 + k) * 0.66;
          p.set(tileToWorldX(x + 0.15 + tileHash(x, y, 23 + k) * 0.7), 0, tileToWorldZ(y + 0.15 + tileHash(x, y, 25 + k) * 0.7));
          q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 27 + k) * 6.28);
          s.set(sz, sz * (0.8 + tileHash(x, y, 28) * 0.5), sz);
          this.tufts.add(x, y, m.compose(p, q, s));
        }
      }
      const hf = tileHash(x, y, 31);
      if (!forest && hf < (0.03 + fert * 0.067) * (high ? 1 : 0.55)) {
        const col = FLOWER_COLORS[Math.floor(tileHash(x, y, 32) * FLOWER_COLORS.length)]!;
        for (let k = 0; k < (high ? 2 : 1); k++) {
          p.set(tileToWorldX(x + 0.2 + tileHash(x, y, 33 + k) * 0.6), 0.002, tileToWorldZ(y + 0.2 + tileHash(x, y, 39 + k) * 0.6));
          this.flowers.add(x, y, m.compose(p, q, s.set(1, 1, 1)), c.setHex(col));
        }
      }
    }
    for (const set of [...this.bushes, this.tufts, this.flowers, this.ferns, this.debris, this.stones]) set.finish();
    this.pollen.finish();
  }

  private readonly treePos = new THREE.Vector3();
  private readonly treeScale = new THREE.Vector3();
  private readonly treeRotation = new THREE.Quaternion();
  private treeMatrix(i: number, size: number, out: THREE.Matrix4): void {
    const x = i % mapSize();
    const y = (i - x) / mapSize();
    const s = (0.7 + tileHash(x, y, 3) * 0.55) * size;
    const pos = this.treePos.set(tileToWorldX(x + 0.25 + tileHash(x, y, 1) * 0.5), 0, tileToWorldZ(y + 0.25 + tileHash(x, y, 2) * 0.5));
    const quat = this.treeRotation.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, tileHash(x, y, 4) * Math.PI);
    out.compose(pos, quat, this.treeScale.set(s, s * (0.85 + tileHash(x, y, 5) * 0.3), s));
  }

  setSeason(season: SeasonId, instant = false): void {
    if (season !== this.target) this.transitioning = true;
    this.target = season;
    // Çiçekler yalnızca ilkbahar ve yazın.
    this.flowers.group.visible = this.decorations && (season === 'spring' || season === 'summer');
    if (instant) {
      this.palette = toColors(PALETTES[season]);
      this.transitioning = true;
      this.update(0);
    }
  }

  /** Kar örtüsü 0..1 (renderer takvimden hesaplar). */
  setSnow(snow: number): void {
    this.snow = snow;
  }

  update(dt: number): void {
    if (Math.abs(this.snow - this.paintedSnow) > 0.02) this.paintGround();
    if (!this.transitioning) return;
    const goal = toColors(PALETTES[this.target]);
    const k = dt === 0 ? 1 : Math.min(1, dt * 0.8);
    let done = true;
    for (const key of Object.keys(goal) as (keyof SeasonPalette)[]) {
      const c = this.palette[key];
      c.lerp(goal[key], k);
      if (Math.abs(c.r - goal[key].r) + Math.abs(c.g - goal[key].g) + Math.abs(c.b - goal[key].b) > 0.004) done = false;
    }
    if (done) for (const key of Object.keys(goal) as (keyof SeasonPalette)[]) this.palette[key].copy(goal[key]);
    this.transitioning = !done;
    this.paintGround();
    SEASONAL.leaves.color.copy(this.palette.leaves);
    SEASONAL.needles.color.copy(this.palette.needles);
    SEASONAL.grass.color.copy(this.palette.grass);
    SEASONAL.tuft.color.copy(this.palette.tuft);
    NATURE.leaves.color.copy(this.palette.leaves);
    NATURE.needles.color.copy(this.palette.needles);
    NATURE.tuft.color.copy(this.palette.tuft).multiplyScalar(1.38);
    NATURE.bush.color.copy(this.palette.tuft).lerp(this.palette.leaves, 0.5);
    this.waterMat.color.copy(this.palette.water);
    this.shore.setSeason(this.target === 'winter', this.palette.leaves, this.palette.tuft);
    // Tepeler köşe renkli; mevsim tonu malzeme rengiyle çarpılır.
    const g = this.palette.grass;
    this.hillsMat.color.setRGB(clampTint(g.r / SUMMER_GRASS.r), clampTint(g.g / SUMMER_GRASS.g), clampTint(g.b / SUMMER_GRASS.b));
    this.sky.copy(this.palette.sky);
  }

  private paintGround(): void {
    const m = this.map;
    const c = new THREE.Color();
    const snow = this.snow;
    this.paintedSnow = snow;
    for (let y = 0; y < mapSize(); y++) {
      for (let x = 0; x < mapSize(); x++) {
        const i = tileIndex(x, y);
        const terrain = m.terrain[i];
        if (terrain === TERRAIN.water) c.copy(RIVERBED_SHALLOW).lerp(RIVERBED, depth01(this.water, i));
        else if (terrain === TERRAIN.rock) c.copy(ROCK);
        else {
          c.copy(m.forest[i] && this.ground[i] !== 2 ? this.palette.forestFloor : this.palette.grass);
          c.multiplyScalar(0.86 + (m.fertility[i]! / 100) * 0.26);
          if (m.distWater[i] === 1) c.lerp(SAND, 0.55);
          const damp = m.distWater[i]! <= 3 || m.forest[i] ? 1 : 0;
          const patch = valueNoise(x * 0.39, y * 0.39, 46) - 0.5;
          c.r *= 1 + patch * 0.26 - damp * 0.105;
          c.g *= 1 + patch * 0.14;
          c.b *= 1 + patch * 0.22 + damp * 0.085;
        }
        c.multiplyScalar(0.95 + tileHash(x, y, 9) * 0.1);
        if (snow > 0 && terrain !== TERRAIN.water) {
          // Kar lekeli erir: her karonun kendi eşiği var; yollar çabuk açılır.
          const local =
            THREE.MathUtils.clamp(snow * 1.6 - valueNoise(x * 0.25, y * 0.25, 5) * 0.6, 0, 1) *
            (this.ground[i] === 1 ? 0.36 : this.ground[i] === 3 ? 0.67 : 1);
          c.lerp(SNOW_COLOR, local);
          c.multiplyScalar(1 - local * (0.026 + 0.105 * valueNoise(x * 0.18, y * 0.18, 27)));
        }
        // DataTexture'ın 0. satırı +z kenarıdır.
        const p = ((mapSize() - 1 - y) * mapSize() + x) * 4;
        c.convertLinearToSRGB();
        this.texData[p] = Math.min(255, c.r * 255);
        this.texData[p + 1] = Math.min(255, c.g * 255);
        this.texData[p + 2] = Math.min(255, c.b * 255);
        // Alfa yol/patika ağırlığı. Yüzey opak kalır.
        this.texData[p + 3] = this.ground[i] === 1 ? 255 : this.ground[i] === 3 ? 140 : 0;
      }
    }
    this.texture.needsUpdate = true;
  }

  private readonly hillsMat = lambert(0xffffff, { snow: true, groundSnow: true, vertexColors: true });

  /** Kaya örnekleri: ağ, karo dizinleri ve tam boy matrisler (kazıldıkça küçülür; M11 aşama 3). */
  private readonly rockSets: { mesh: CulledInstances; tiles: number[]; base: THREE.Matrix4[]; scale: Float32Array }[] = [];
  private rockKey = '';

  /** Binanın altındaki kayaları gizler, kazılan karoların kayasını küçültür. */
  private syncRocks(state: GameState): void {
    const dep = state.deposits ?? {};
    let total = 0;
    for (const k in dep) total += dep[k]!;
    const key = `${state.layoutVersion}|${Math.floor(total / 25)}`;
    if (key === this.rockKey) return;
    this.rockKey = key;
    const occ = layoutGrids(state).occupancy;
    const mines = new Map(
      state.buildings.filter((b) => b.type === 'quarry' || b.type === 'iron_mine').map((b) => [b.id, { b, ...mineFace(this.map, buildingRect(b)) }]),
    );
    const m = new THREE.Matrix4();
    const oreTint = new THREE.Color(0xd5ba9d);
    const scale = new THREE.Vector3();
    for (const set of this.rockSets) {
      set.mesh.reset();
      set.tiles.forEach((i, n) => {
        const per = this.map.ore[i] ? DEPOSIT.orePerTile : DEPOSIT.stonePerTile;
        const left = Math.max(0, 1 - (dep[i] ?? 0) / per);
        // Galeri ve iş platformunun önü açık, arka ve yanlarda doğal damar kalır.
        const mine = mines.get(occ[i]!);
        const rx = mine ? (i % mapSize()) - mine.b.x - 1 : 0,
          rz = mine ? Math.floor(i / mapSize()) - mine.b.y - 1 : 0;
        const along = mine ? rx * mine.dx + rz * mine.dy : 0;
        const back = along === -1;
        const flank = along === 0 && (rx !== 0 || rz !== 0);
        const exposed = !occ[i] ? 1 : back ? 0.91 : flank ? 0.52 : 0;
        const k = left <= 0 ? 0 : exposed * (0.35 + 0.65 * left);
        set.scale[n] = k;
        if (k === 0) return;
        const base = set.base[n]!,
          x = i % mapSize(),
          z = Math.floor(i / mapSize());
        m.copy(base).scale(scale.setScalar(k));
        if (mine) {
          m.elements[12]! += rx * 0.34;
          m.elements[14]! += rz * 0.34;
        }
        set.mesh.add(x, z, m, this.map.ore[i] ? oreTint : ROCK_TINTS[Math.floor(tileHash(x, z, 10) * ROCK_TINTS.length)]!);
      });
      set.mesh.finish();
    }
  }

  private buildRocks(): void {
    const models = [...rockModels(), oreOutcrop()];
    const tiles: number[][] = models.map(() => []);
    for (let i = 0; i < this.map.terrain.length; i++) {
      if (this.map.terrain[i] !== TERRAIN.rock) continue;
      const x = i % mapSize();
      tiles[this.map.ore[i] ? models.length - 1 : Math.floor(tileHash(x, (i - x) / mapSize(), 14) * (models.length - 1))]!.push(i);
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const c = new THREE.Color();
    models.forEach((geo, v) => {
      const list = tiles[v]!;
      if (list.length === 0) return;
      const mesh = this.addCulled(geo, v === models.length - 1 ? NATURE.ore : NATURE.rock, true, list.length);
      const base: THREE.Matrix4[] = [];
      this.rockSets.push({ mesh, tiles: list, base, scale: new Float32Array(list.length) });
      list.forEach((i, n) => {
        const x = i % mapSize();
        const y = (i - x) / mapSize();
        const k = 0.7 + tileHash(x, y, 7) * 0.7;
        p.set(tileToWorldX(x + 0.5), 0, tileToWorldZ(y + 0.5));
        q.setFromEuler(new THREE.Euler((tileHash(x, y, 8) - 0.5) * 0.5, tileHash(x, y, 6) * 6.28, (tileHash(x, y, 15) - 0.5) * 0.5));
        s.set(k, k * 0.8, k);
        base.push(m.compose(p, q, s).clone());
      });
    });
  }

  dispose(): void {
    this.pollen.dispose();
    this.crops.dispose();
    this.wild.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    this.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      if (o instanceof THREE.Mesh && o.geometry !== GEO.dodeca) geometries.add(o.geometry);
    });
    for (const geometry of geometries) geometry.dispose();
    this.waterMat.dispose();
    this.groundMat.dispose();
    this.hillsMat.dispose();
    this.shore.stoneMat.dispose();
    this.shore.reedMat.dispose();
    this.shore.lilyMat.dispose();
    this.wear.texture.dispose();
    this.contacts.texture.dispose();
    this.texture.dispose();
  }
}

/** Görsel tür seçimi: kıyıya ve açıklığa yakın yerlerde geniş yapraklılar artar. */
function isConifer(x: number, y: number): boolean {
  return valueNoise(x * 0.08, y * 0.08, 61) * 0.7 + tileHash(x, y, 11) * 0.3 > 0.42;
}

/** Bir ağaç çeşidinin gövde ve taç örnekleri. */
interface TreeSet {
  trunk: CulledInstances;
  crown: CulledInstances;
}

/** Karo karmasıyla çeşit seçimi (aynı karo hep aynı çeşidi alır). */
function pick<T>(list: T[], x: number, y: number): T {
  return list[Math.floor(tileHash(x, y, 13) * list.length)]!;
}

function toColors(p: SeasonPalette): Record<keyof SeasonPalette, THREE.Color> {
  return {
    grass: new THREE.Color(p.grass),
    forestFloor: new THREE.Color(p.forestFloor),
    leaves: new THREE.Color(p.leaves),
    needles: new THREE.Color(p.needles),
    tuft: new THREE.Color(p.tuft),
    sky: new THREE.Color(p.sky),
    water: new THREE.Color(p.water),
  };
}
