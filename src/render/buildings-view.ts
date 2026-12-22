import * as THREE from 'three';
import type { BuildingType } from '../data/buildings';
import { TERRAIN } from '../data/map';
import { inBounds, mapSize, tileIndex, type WorldMap } from '../sim/map';
import { buildingRect, mineFace, type Rect } from '../sim/placement';
import type { Building, GameState } from '../sim/state';
import { tileToWorldX, tileToWorldZ } from './coords';
import { Assembly } from './assembly';
import { ConstructionSite } from './construction';
import type { Quality } from './quality';
import { woodenHouse } from './architecture';
import {
  builderHut,
  campTent,
  cemetery,
  firewoodSplitter,
  fishingDock,
  foresterLodge,
  gathererHut,
  granary,
  hunterCabin,
  quarry,
  smallGranary,
  stockpile,
  storehouse,
  townSquare,
  well,
  woodcutterCamp,
} from './camp-models';
import { disposeGroup, GEO, ModelBuilder, type LightAnchor } from './kit';
import { M, SEASONAL } from './materials';
import { bathhouse, brickKiln, cheesery, church, monastery, sawmill, smokehouse, stoneHouse } from './town-models';
import {
  bakery,
  blacksmith,
  brewery,
  chapel,
  charcoalKiln,
  clayPit,
  healerHut,
  ironMine,
  market,
  mill,
  orchard,
  pasture,
  school,
  smelter,
  tailor,
  tannery,
  tavern,
  tradingPost,
  weaver,
} from './village-models';

/**
 * Bina modelleri (M7: kodla kurulan low-poly modeller).
 *
 * Her bina takımdaki parçalardan kurulur ve malzemeye göre birleştirilir.
 * İnşaat süresince ağ değişmez, görünür parçalar iş oranından belirlenir.
 * Değirmen kanadı ve alevler canlandırılır,
 * baca noktaları duman efektine verilir.
 */

type B = ModelBuilder;
type Mat = THREE.Material;

// ---------- Ortak parçalar ----------

interface CottageOpts {
  w: number;
  d: number;
  wallH: number;
  roofH: number;
  wall?: Mat;
  roof?: Mat;
  /** Ahşap iskelet çizgileri (Fachwerk). */
  frame?: boolean;
  door?: boolean;
  windows?: boolean;
  /** Baca (yerel x, z). */
  chimney?: [number, number] | null;
  x?: number;
  z?: number;
  y?: number;
  /** Sırtın yönü; verilmezse uzun kenar boyunca. */
  ridge?: 'x' | 'z';
  /** Taş temel yüksekliği. */
  plinth?: number;
}

/** Duvar + beşik çatı: köyün temel yapı taşı. Çatının tepe yüksekliğini döndürür. */
function cottage(b: B, o: CottageOpts): number {
  const x = o.x ?? 0;
  const z = o.z ?? 0;
  const y0 = o.y ?? 0;
  const wall = o.wall ?? M.plaster;
  const plinth = o.plinth ?? 0.12;
  if (plinth > 0) b.add(GEO.box, M.stoneDark, [o.w + 0.06, plinth, o.d + 0.06], [x, y0, z]);
  b.add(GEO.box, wall, [o.w, o.wallH, o.d], [x, y0, z]);
  const top = y0 + o.wallH;
  const ridgeX = (o.ridge ?? (o.w >= o.d ? 'x' : 'z')) === 'x';
  const along = ridgeX ? o.w : o.d;
  const across = ridgeX ? o.d : o.w;
  b.add(GEO.prism, o.roof ?? M.roofTile, [along + 0.3, o.roofH, across + 0.36], [x, top - 0.02, z], ridgeX ? 0 : Math.PI / 2);
  // Sırt mertebesi
  b.add(GEO.box, M.timber, [ridgeX ? along + 0.34 : 0.07, 0.07, ridgeX ? 0.07 : along + 0.34], [x, top + o.roofH - 0.05, z]);
  // Duvarın üst ucu ile çatı arasında alınlık: prizma zaten kapatır.
  if (o.frame) {
    const t = 0.07;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) b.add(GEO.box, M.timber, [t, o.wallH, t], [x + (sx * o.w) / 2, y0, z + (sz * o.d) / 2]);
    }
    for (const sz of [-1, 1]) {
      b.add(GEO.box, M.timber, [o.w + t, t, t], [x, top - t, z + (sz * o.d) / 2]);
      b.add(GEO.box, M.timber, [o.w + t, t * 0.8, t * 0.6], [x, y0 + o.wallH * 0.45, z + (sz * o.d) / 2]);
    }
    for (const sx of [-1, 1]) b.add(GEO.box, M.timber, [t, t, o.d + t], [x + (sx * o.w) / 2, top - t, z]);
  }
  if (o.door ?? true) {
    const dw = Math.min(0.34, o.w * 0.3);
    b.add(GEO.box, M.door, [dw, Math.min(0.62, o.wallH * 0.75), 0.06], [x - o.w * 0.12, y0 + plinth * 0.5, z + o.d / 2 + 0.01]);
  }
  if (o.windows ?? true) {
    const wy = y0 + o.wallH * 0.5;
    const add = (px: number, pz: number, rot: number) => {
      b.add(GEO.box, M.windowFrame, [0.26, 0.26, 0.04], [px, wy - 0.02, pz], rot);
      b.add(GEO.box, M.window, [0.18, 0.18, 0.06], [px, wy + 0.02, pz], rot);
    };
    if (o.w > 1.1) add(x + o.w * 0.26, z + o.d / 2 + 0.01, 0);
    if (o.d > 1.1) add(x + o.w / 2 + 0.01, z, Math.PI / 2);
    if (o.d > 1.1) add(x - o.w / 2 - 0.01, z, Math.PI / 2);
    if (o.w > 1.6) add(x - o.w * 0.26, z - o.d / 2 - 0.01, 0);
  }
  if (o.chimney) {
    const [cx, cz] = o.chimney;
    const h = o.wallH + o.roofH * 0.95;
    b.add(GEO.box, M.stone, [0.26, h, 0.26], [x + cx, y0, z + cz]);
    b.add(GEO.box, M.stoneDark, [0.32, 0.08, 0.32], [x + cx, y0 + h, z + cz]);
    b.addSmoke(x + cx, y0 + h + 0.1, z + cz);
  }
  return top + o.roofH;
}

function logPile(b: B, x: number, z: number, n: number, len = 0.9, rotY = 0): void {
  let k = 0;
  for (let row = 0; k < n; row++) {
    for (let i = 0; i < n - row * 2 && k < n; i++, k++) {
      const off = (i - (n - row * 2 - 1) / 2) * 0.2;
      const px = x + Math.sin(rotY) * off;
      const pz = z + Math.cos(rotY) * off;
      b.add(GEO.log, M.wood, [len, 0.18, 0.18], [px, row * 0.16, pz], rotY);
    }
    if (row > 4) break;
  }
}

function crate(b: B, x: number, z: number, s = 0.4, y = 0, rot = 0): void {
  b.add(GEO.box, M.crate, [s, s, s], [x, y, z], rot);
  b.add(GEO.box, M.woodDark, [s + 0.02, 0.05, s + 0.02], [x, y + s * 0.45, z], rot);
}

function barrel(b: B, x: number, z: number, s = 0.36, y = 0): void {
  b.add(GEO.cyl, M.barrel, [s, s * 1.25, s], [x, y, z]);
  b.add(GEO.cyl, M.iron, [s * 1.04, 0.04, s * 1.04], [x, y + s * 0.3, z]);
  b.add(GEO.cyl, M.iron, [s * 1.04, 0.04, s * 1.04], [x, y + s * 0.9, z]);
}

/** Çevre çiti: köşe ve ara kazıklar, iki sıra kuşak. */
function fence(b: B, w: number, d: number, step = 1, h = 0.45): void {
  const hw = w / 2;
  const hd = d / 2;
  const nx = Math.max(1, Math.round(w / step));
  const nz = Math.max(1, Math.round(d / step));
  for (let i = 0; i <= nx; i++) {
    const px = -hw + (i / nx) * w;
    b.add(GEO.box, M.woodDark, [0.08, h, 0.08], [px, 0, -hd]);
    b.add(GEO.box, M.woodDark, [0.08, h, 0.08], [px, 0, hd]);
  }
  for (let i = 1; i < nz; i++) {
    const pz = -hd + (i / nz) * d;
    b.add(GEO.box, M.woodDark, [0.08, h, 0.08], [-hw, 0, pz]);
    b.add(GEO.box, M.woodDark, [0.08, h, 0.08], [hw, 0, pz]);
  }
  for (const y of [h * 0.45, h * 0.85]) {
    b.add(GEO.box, M.wood, [w, 0.05, 0.04], [0, y, -hd]);
    b.add(GEO.box, M.wood, [w, 0.05, 0.04], [0, y, hd]);
    b.add(GEO.box, M.wood, [0.04, 0.05, d], [-hw, y, 0]);
    b.add(GEO.box, M.wood, [0.04, 0.05, d], [hw, y, 0]);
  }
}

/** Basit yapraklı ağaç (bahçe, meydan). */
function tree(b: B, x: number, z: number, s: number, fruit: Mat | null = null): void {
  b.add(GEO.cyl6, M.woodDark, [0.14 * s, 0.7 * s, 0.14 * s], [x, 0, z]);
  b.add(GEO.ico, SEASONAL.leaves, [0.85 * s, 0.75 * s, 0.85 * s], [x, 0.55 * s, z]);
  if (fruit) {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.7 + x;
      b.add(GEO.box, fruit, [0.1, 0.1, 0.1], [x + Math.cos(a) * 0.35 * s, 0.75 * s, z + Math.sin(a) * 0.35 * s]);
    }
  }
}

function plaza(b: B, w: number, d: number, mat: Mat = M.cobble): void {
  b.add(GEO.box, mat, [w, 0.05, d]);
}

// ---------- Binalar ----------

function modelFor(type: BuildingType, r: Rect, bd: Building, map: WorldMap, b: B, live=false): void {
  const w = r.w;
  const d = r.h;
  switch (type) {
    case 'town_square': {
      townSquare(b, bd.id);
      for (let i = -1; i <= 1; i++) b.addObject(flame(i * 0.14, 0.1, -i * 0.11, i === 0 ? 0.88 : 0.57, i * 2.1));
      break;
    }
    case 'tent':
      campTent(b, bd.id);
      b.addObject(flame(0.52, 0.025, 0.55, 0.27, bd.id));
      break;
    case 'house':
      // Model 3×2 için tasarlandı; döndürülmüş evde (2×3) giriş +x'e bakar.
      if (d > w) b.rotateAll(Math.PI / 2);
      woodenHouse(b, bd.id);
      b.rotateAll(0);
      break;
    case 'stone_house':
      // Model 3×2 için tasarlandı; döndürülmüş taş evde (2×3) giriş +x'e bakar.
      if (d > w) b.rotateAll(Math.PI / 2);
      stoneHouse(b, bd.id);
      b.rotateAll(0);
      break;
    case 'gatherer_hut':
      gathererHut(b, bd.id);
      break;
    case 'hunter_cabin':
      hunterCabin(b, bd.id);
      break;
    case 'fishing_dock': {
      // Model suyu +z'de varsayar; suya bakan kenara döndürülür.
      const dir = waterSide(map, r);
      const angle = Math.atan2(dir.x, dir.z);
      b.rotateAll(angle);
      fishingDock(b, dir.x ? d : w, dir.x ? w : d, bd.id);
      b.rotateAll(0);
      break;
    }
    case 'woodcutter_camp':
      woodcutterCamp(b, bd.id);
      break;
    case 'firewood_splitter':
      firewoodSplitter(b, bd.id);
      break;
    case 'quarry':
    case 'iron_mine': {
      const {dx,dy} = mineFace(map,r);
      b.rotateAll(Math.atan2(dx,dy));
      if(type==='quarry') quarry(b,bd.id);
      else ironMine(b,bd.id);
      b.rotateAll(0);
      break;
    }
    case 'granary':
      granary(b, bd.id);
      break;
    case 'field':
      fieldModel(b, w, d, bd, !live);
      break;
    case 'mill': {
      mill(b, bd.id);
      const hub = new THREE.Group();
      hub.position.set(0, 2.29, 0.82);
      hub.userData.anim = 'spin';
      const blade = new THREE.Mesh(GEO.box, M.canvas);
      for (let i = 0; i < 4; i++) {
        const arm = new THREE.Group();
        arm.rotation.z = (i * Math.PI) / 2;
        const spar = new THREE.Mesh(GEO.box, M.woodDark);
        spar.scale.set(0.07, 1.28, 0.05);
        spar.userData.sharedGeometry = true;
        const sail = blade.clone();
        sail.scale.set(0.3, 0.96, 0.03);
        sail.position.set(0.18, 0.28, 0);
        sail.userData.sharedGeometry = true;
        spar.castShadow = sail.castShadow = true;
        arm.add(spar, sail);
        hub.add(arm);
      }
      b.addObject(hub);
      break;
    }
    case 'bakery':
      bakery(b, bd.id);
      break;
    case 'forester_lodge':
      foresterLodge(b, bd.id);
      break;

    case 'smelter':
      smelter(b, bd.id);
      break;
    case 'charcoal_kiln':
      charcoalKiln(b, bd.id);
      break;
    case 'blacksmith':
      blacksmith(b, bd.id);
      break;
    case 'tannery':
      tannery(b, bd.id);
      break;
    case 'tailor':
      tailor(b, bd.id);
      break;
    case 'stockpile':
      stockpile(b, bd.id);
      break;
    case 'small_granary':
      smallGranary(b, bd.id);
      break;
    case 'storehouse':
      storehouse(b, bd.id);
      break;
    // ---------- M5: hizmet binaları ----------
    case 'well':
      well(b, bd.id);
      break;
    case 'healer_hut':
      healerHut(b, bd.id);
      break;
    case 'chapel':
      chapel(b, bd.id);
      break;
    case 'cemetery':
      cemetery(b, bd.id);
      break;
    case 'brewery':
      brewery(b, bd.id);
      break;
    case 'tavern':
      // Model 3×2 için tasarlandı; döndürülmüş meyhanede (2×3) giriş +x'e bakar.
      if (d > w) b.rotateAll(Math.PI / 2);
      tavern(b, bd.id);
      b.rotateAll(0);
      break;
    case 'trading_post':
      tradingPost(b, bd.id);
      break;
    // ---------- M6 ----------
    case 'builder_hut':
      builderHut(b, bd.id);
      break;
    case 'market':
      // Model 4×3 için tasarlandı; döndürülmüş pazarda (3×4) yön uyarlanır.
      if (d > w) b.rotateAll(Math.PI / 2);
      market(b, bd.id);
      b.rotateAll(0);
      break;
    case 'school':
      school(b, bd.id);
      break;
    case 'pasture':
      pasture(b, w, d, bd.id);
      break;
    case 'orchard':
      orchard(b, w, d, bd.complete, bd.stock, bd.id,live && bd.complete);
      break;
    case 'clay_pit':
      clayPit(b, bd.id);
      break;
    case 'sawmill':
      // Model 3×2 için tasarlandı; döndürülmüş kereste atölyesinde (2×3) yön uyarlanır.
      if (d > w) b.rotateAll(Math.PI / 2);
      sawmill(b, bd.id);
      b.rotateAll(0);
      break;
    case 'brick_kiln':
      // Model 3×2 için tasarlandı; döndürülmüş tuğla ocağında (2×3) yön uyarlanır.
      if (d > w) b.rotateAll(Math.PI / 2);
      brickKiln(b, bd.id);
      b.rotateAll(0);
      break;
    case 'weaver':
      weaver(b, bd.id);
      break;
    case 'smokehouse':
      smokehouse(b, bd.id);
      break;
    case 'cheesery':
      cheesery(b, bd.id);
      break;
    case 'church':
      church(b, bd.id);
      break;
    case 'monastery':
      // Model 6×4 için tasarlandı; döndürülmüş manastırda (4×6) yön uyarlanır.
      if (d > w) b.rotateAll(Math.PI / 2);
      monastery(b, bd.id);
      b.rotateAll(0);
      break;
    case 'bathhouse':
      bathhouse(b, bd.id);
      break;
  }
}

function fieldModel(b:B,w:number,d:number,bd:Building,preview:boolean):void {
  // Sınır ve nadas toprağı sabit kalır. Canlı ekinler CropsView'da.
  const size=mapSize(),mask=bd.mask?new Set(bd.mask):undefined;
  const inside=(i:number,j:number)=>i>=0&&j>=0&&i<w&&j<d&&(!mask||mask.has((bd.y+j)*size+bd.x+i));
  // Toprak arazide boyanır (FieldGround). Levha yalnızca küçük resimde ve vitrinde vardır.
  if(preview)b.add(GEO.box,M.soilFallow,[w-.045,.032,d-.045]);
  for(let j=0;j<d;j++)for(let i=0;i<w;i++){
    if(!inside(i,j))continue;
    const x=i-w/2+.5,z=j-d/2+.5;
    for(const side of [-1,1]){
      if(!inside(i,j+side)){
        const edge=z+side*.452;
        for(const end of [-1,1])if(!inside(i+end,j)||end===1 && (i%2===0||i%4===1)){
          b.add(GEO.cyl6,M.woodDark,[.071,.295,.071],[x+.452*end,0,edge],i*.3);
        }
        if(!inside(i+side,j)||i%4<2)b.add(GEO.box,M.plank,[.965,.052,.041],[x,.145,edge],0,0,-side*.019);
      }
    }
  }
}

/** Binanın suya değen kenarının yönü (iskele için); dikdörtgende yalnızca uzun kenarlar. */
export function waterSide(map: WorldMap, r: Rect): { x: number; z: number } {
  const water = (x: number, y: number) => inBounds(x, y) && map.terrain[tileIndex(x, y)] === TERRAIN.water;
  const count = (xs: number[], ys: number[]) => xs.reduce((n, x, i) => n + (water(x, ys[i]!) ? 1 : 0), 0);
  const horiz = [
    { x: 0, z: -1, n: count([...Array(r.w)].map((_, i) => r.x + i), Array(r.w).fill(r.y - 1)) },
    { x: 0, z: 1, n: count([...Array(r.w)].map((_, i) => r.x + i), Array(r.w).fill(r.y + r.h)) },
  ];
  const vert = [
    { x: -1, z: 0, n: count(Array(r.h).fill(r.x - 1), [...Array(r.h)].map((_, i) => r.y + i)) },
    { x: 1, z: 0, n: count(Array(r.h).fill(r.x + r.w), [...Array(r.h)].map((_, i) => r.y + i)) },
  ];
  const sides = r.w > r.h ? horiz : r.h > r.w ? vert : [...horiz, ...vert];
  sides.sort((a, b) => b.n - a.n);
  return sides[0]!;
}

function flame(x: number, y: number, z: number, height: number, phase: number): THREE.Sprite {
  const f = new THREE.Sprite(M.fire);
  f.center.set(0.5, 0.08);
  f.position.set(x, y, z);
  f.scale.set(height * 0.68, height, 1);
  f.userData = { anim: 'flame', phase, baseY: height, baseX: x };
  f.renderOrder = 3;
  f.raycast = () => {};
  return f;
}

function flames(r: Rect): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  const n = Math.max(2, Math.round((r.w * r.h) / 2));
  for (let i = 0; i < n; i++) {
    const x = ((i % 2) - 0.5) * r.w * 0.4 + ((i * 0.37) % 0.3);
    const z = (Math.floor(i / 2) / Math.max(1, Math.ceil(n / 2) - 1) - 0.5) * r.h * 0.5;
    const h = 1.1 + ((i * 0.53) % 0.6);
    out.push(flame(x, 0.8, z, h, i * 1.3));
  }
  return out;
}

interface Entry {
  site?: ConstructionSite;
  group: THREE.Group;
  signature: string;
  /** Duman noktaları (dünya koordinatı). */
  smoke: THREE.Vector3[];
  animated: THREE.Object3D[];
  lights: LightAnchor[];
  waterContacts: THREE.Vector3[];
}

export interface SmokeSource {
  buildingId: number;
  type: BuildingType;
  pos: THREE.Vector3;
  burning: boolean;
}

export class BuildingsView {
  readonly group = new THREE.Group();
  private readonly entries = new Map<number, Entry>();
  private readonly selection: THREE.LineLoop;
  private selectedId: number | null = null;
  private time = 0;
  private low = false;
  /** Duman kaynakları değişince artar (efektler yeniden toplar). */
  version = 0;
  private sourceVersion = -1;
  private readonly sources: SmokeSource[] = [];
  readonly lights: LightAnchor[] = [];
  readonly waterContacts: THREE.Vector3[] = [];

  constructor(private readonly map: WorldMap) {
    const geo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, -0.5),
      new THREE.Vector3(0.5, 0, 0.5),
      new THREE.Vector3(-0.5, 0, 0.5),
    ]);
    this.selection = new THREE.LineLoop(geo, M.selection);
    this.selection.visible = false;
    this.group.add(this.selection);
  }

  setQuality(q: Quality): void {
    this.low = q === 'low';
  }

  siteAt(id: number): ConstructionSite | undefined {
    return this.entries.get(id)?.site;
  }

  select(id: number | null): void {
    this.selectedId = id;
  }

  /** Bina listesindeki değişiklikleri sahneye yansıtır. */
  sync(state: GameState): void {
    const prev = this.version;
    const seen = new Set<number>();
    for (const bd of state.buildings) {
      seen.add(bd.id);
      const sig = signature(bd, this.low);
      const entry = this.entries.get(bd.id);
      if (entry && entry.signature === sig) {
        entry.site?.sync(bd);
        continue;
      }
      const finishing = bd.complete && !bd.upgrade && !bd.burning && entry?.site?.target === bd.type ? entry.site : undefined;
      if (finishing && !finishing.finish()) continue;
      const next = this.create(bd, sig);
      if (entry && finishing) {
        // Bitmiş yapıya yalnız sökülecek iskeleyi taşı. Eski model hemen bırakılır.
        next.site = finishing;
        entry.site = undefined;
        next.group.add(finishing.mesh);
      }
      if (entry) this.remove(entry);
      this.entries.set(bd.id, next);
      this.version++;
    }
    for (const [id, entry] of this.entries) {
      if (!seen.has(id)) {
        this.remove(entry);
        this.entries.delete(id);
        this.version++;
      }
    }

    if (this.version !== prev) {
      this.lights.length = this.waterContacts.length = 0;
      for (const e of this.entries.values()) {
        this.lights.push(...e.lights);
        this.waterContacts.push(...e.waterContacts);
      }
    }

    const sel = this.selectedId !== null ? state.buildings.find((x) => x.id === this.selectedId) : undefined;
    this.selection.visible = !!sel;
    if (sel) {
      const r = buildingRect(sel);
      this.selection.position.set(tileToWorldX(r.x + r.w / 2), 0.1, tileToWorldZ(r.y + r.h / 2));
      this.selection.scale.set(r.w + 0.2, 1, r.h + 0.2);
    }
  }

  private create(bd: Building, sig: string): Entry {
    const r = buildingRect(bd);
    const assembly = !bd.complete || bd.upgrade ? new Assembly() : undefined;
    const mb = new ModelBuilder(assembly);
    mb.seed = bd.id;
    modelFor(bd.type, r, bd, this.map, mb,true);
    const burning = bd.complete && bd.burning > 0;
    if (burning) mb.remap((m) => (m instanceof THREE.MeshBasicMaterial ? m : M.charred));
    const model = mb.build();
    let smoke = burning ? [] : [...mb.smoke];
    const outer = new THREE.Group();
    outer.add(model);
    let site: ConstructionSite | undefined;
    if (!burning && (!bd.complete || bd.upgrade)) {
      site = new ConstructionSite(bd, r, model, assembly ?? new Assembly(), this.low);
      outer.add(site.mesh);
      if (!bd.complete) smoke = [];
    }
    if (burning) {
      for (const f of flames(r)) model.add(f);
      smoke = [new THREE.Vector3(0, 1.6, 0), new THREE.Vector3(r.w * 0.2, 1.4, -r.h * 0.2)];
    }
    outer.position.set(tileToWorldX(r.x + r.w / 2), 0, tileToWorldZ(r.y + r.h / 2));
    outer.userData.buildingId = bd.id;
    this.group.add(outer);
    const animated: THREE.Object3D[] = [];
    outer.traverse((o) => {
      if (o.userData.anim && o.visible) animated.push(o);
    });
    const lights = bd.complete && !burning ? mb.lights : [];
    if (burning) lights.push({ kind: 'bonfire', pos: new THREE.Vector3(0, 1.15, 0) });
    for (const a of lights) a.pos.add(outer.position);
    const waterContacts = mb.waterContacts;
    for (const p of waterContacts) p.add(outer.position);
    return { group: outer, site, lights, waterContacts, signature: sig, smoke: smoke.map((p) => p.clone().add(outer.position)), animated };
  }

  dispose(): void {
    for (const entry of this.entries.values()) this.remove(entry);
    this.entries.clear();
    this.selection.geometry.dispose();
  }

  private remove(entry: Entry): void {
    entry.site?.dispose();
    this.group.remove(entry.group);
    disposeGroup(entry.group);
  }

  /** Canlandırmalar: değirmen kanadı (oyun hızıyla), alevler. */
  animate(dt: number, speed: number): void {
    this.time += dt;
    for (const e of this.entries.values()) {
      if (e.site?.advance(dt)) {
        e.site.dispose();
        e.site = undefined;
      }
      for (const o of e.animated) {
        if (o.userData.anim === 'spin') o.rotation.z -= dt * (speed > 0 ? 0.6 + speed * 0.25 : 0);
        else if (o.userData.anim === 'flame') {
          const ph = (o.userData.phase as number | undefined) ?? 0;
          const base = o.userData.baseY as number;
          const t = this.time * 7 + ph;
          o.scale.y = base * (0.98 + 0.16 * Math.sin(t) + 0.11 * Math.sin(t * 2.71));
          o.scale.x = base * (0.68 + 0.09 * Math.cos(t * 1.7));
          o.position.x = o.userData.baseX + base * (0.055 * Math.sin(t * 0.8) + 0.038);
        }
      }
    }
  }

  smokeSources(state: GameState): SmokeSource[] {
    if (this.sourceVersion === this.version) return this.sources;
    this.sourceVersion = this.version;
    const out = this.sources;
    out.length = 0;
    for (const bd of state.buildings) {
      const e = this.entries.get(bd.id);
      if (!e) continue;
      for (const p of e.smoke) out.push({ buildingId: bd.id, type: bd.type, pos: p, burning: bd.burning > 0 });
    }
    return out;
  }
}

function signature(b: Building, low: boolean): string {
  const progress = b.complete && !b.upgrade ? 'done' : (low ? 'site-low' : 'site');
  return `${b.type}|${b.x}|${b.y}|${b.w}|${b.h}|${b.mask ? b.mask.length + ':' + b.mask.reduce((h, i) => (h * 31 + i) | 0, 7) : ''}|${b.rot}|${progress}|${b.burning > 0 ? 'fire' : ''}|${b.upgrade?.to ?? ''}`;
}

/**
 * Tek bir binanın tamamlanmış modeli (geliştirme vitrini `models.html` için).
 * Bina merkezde, yerde durur.
 */
export function previewModel(bd: Building, map: WorldMap): THREE.Group {
  const mb = new ModelBuilder();
  mb.seed = bd.id;
  modelFor(bd.type, buildingRect(bd), bd, map, mb);
  return mb.build();
}
