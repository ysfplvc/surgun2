import * as THREE from 'three';
import { TICKS_PER_DAY, TICKS_PER_MONTH } from '../data/calendar';
import { cropCalendar } from '../data/crops';
import { FIELD_TILES_PER_WORKER as SIZE } from '../data/economy';
import { fieldRows, plotProgress } from '../sim/field-rows';
import { heapsOf, HEAP_LOAD } from '../sim/heaps';
import { buildingRect } from '../sim/placement';
import { mapSize, type WorldMap } from '../sim/map';
import type { Building, FieldHeap, GameState } from '../sim/state';
import { tileToWorldX, tileToWorldZ, tileHash } from './coords';
import { grainRow, greens, grainClump, stubble, swathRow, meadow } from './botany';
import { CulledInstances } from './culled';
import { FieldGround } from './field-ground';
import { crownFruit, FRUIT_ON_TREE } from './fruit';
import { patchMaterial, surfaceMaps } from './materials';
import { coloredMerge, GEO } from './kit';
import { NATURE, type TreeModel } from './nature-models';
import type { Quality } from './quality';

function cropSurface(soil = false) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
  if (typeof document !== 'undefined') {
    const maps = surfaceMaps(soil ? 'thatch' : 'foliage');
    mat.map = maps.albedo;
    mat.bumpMap = mat.roughnessMap = maps.relief;
    mat.bumpScale = soil ? 0.024 : 0.003;
  }
  patchMaterial(mat, { snow: true, blade: !soil, wind: soil ? undefined : { base: 0.02, amp: 0.092, speed: 1.84 } });
  return mat;
}

/** Hasır sepet: aşağı daralan üç örgü halkası ve kenar bandı. */
function basket(grain: boolean) {
  const parts: Parameters<typeof coloredMerge>[0] = [
    { geo: GEO.cyl, color: 0x7d5230, s: [0.27, 0.07, 0.27], p: [0, 0, 0] },
    { geo: GEO.cyl, color: 0xa87442, s: [0.305, 0.07, 0.305], p: [0, 0.062, 0], rotY: 0.39 },
    { geo: GEO.cyl, color: 0x8f6036, s: [0.335, 0.07, 0.335], p: [0, 0.124, 0] },
    { geo: GEO.cyl, color: 0xc08c54, s: [0.365, 0.034, 0.365], p: [0, 0.185, 0], rotY: 0.39 },
  ];
  if (grain) {
    parts.push({ geo: GEO.dome, color: 0xb98a37, s: [0.32, 0.1, 0.32], p: [0, 0.205, 0] });
    for (let i = 0; i < 16; i++) {
      const a = i * 2.4,
        r = 0.03 + (i % 4) * 0.032;
      parts.push({
        geo: GEO.cone4,
        color: i % 3 ? 0xe2b04a : 0xf0cb73,
        s: [0.042, 0.2 + (i % 5) * 0.022, 0.042],
        p: [Math.cos(a) * r, 0.2, -Math.sin(a) * r],
        rotY: a,
        rotZ: -0.2 - r * 3.4,
      });
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4,
        r = i ? 0.1 : 0;
      parts.push({
        geo: GEO.ico,
        color: [0x7fae45, 0x9cc65a, 0x5f9238][i % 3]!,
        s: [0.145, 0.125, 0.145],
        p: [Math.cos(a) * r, i ? 0.17 : 0.215, Math.sin(a) * r],
        rotY: a,
      });
    }
    for (let i = 0; i < 3; i++)
      parts.push({ geo: GEO.cone4, color: 0xd9803a, s: [0.05, 0.17, 0.05], p: [0.1 * Math.cos(i * 2.1 + 0.6), 0.2, 0.1 * Math.sin(i * 2.1 + 0.6)], rotZ: 1.2, rotY: i * 2.1 });
  }
  return coloredMerge(parts);
}

/** Biçilen karoda bir sıradaki sap öbeği sayısı. */
const CLUMPS = 8;
/** Bir öbeğin devrilmesi bu kadar karo ilerleyişe yayılır. */
const FALL = 0.2;
/** Dolan sepete toplama ve sepetin belirmesi (oyun saniyesi). */
const GATHER = 0.9;

interface Gathering {
  key: string;
  age: number;
  /** Sepetin dünya konumu ve toplanan karolar. */
  x: number;
  z: number;
  tiles: number[];
  vegetable: boolean;
}

/** Ekinler, biçim, anız ve sepetler. Toprağı arazi gölgelendiricisi boyar (FieldGround). */
export class CropsView {
  readonly ground = new FieldGround();
  private readonly solid = cropSurface(true);
  private readonly leaf = cropSurface();
  private readonly groups: CulledInstances[] = [];
  private readonly live: CulledInstances[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly axis = new THREE.Vector3();
  private readonly scale = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly amber = new THREE.Color();
  readonly shoots: CulledInstances[];
  readonly ears: CulledInstances[];
  readonly vegetables: CulledInstances;
  readonly stubble: CulledInstances;
  readonly swath: CulledInstances;
  readonly picked: CulledInstances;
  readonly weeds: CulledInstances;
  readonly bark: CulledInstances;
  readonly crowns: CulledInstances;
  readonly blooms: CulledInstances;
  readonly apples: CulledInstances;
  /** Her karede değişenler: devrilen saplar, sökülen sebze, toplanan ürün, sepetler. */
  readonly clumps: CulledInstances;
  readonly plants: CulledInstances;
  readonly gathered: CulledInstances;
  readonly grainBaskets: CulledInstances;
  readonly greenBaskets: CulledInstances;
  private key = '';
  /** Bölümün ekranda görünen biçim ilerleyişi: tick'ler arasında akıcı. */
  private readonly shown = new Map<string, number>();
  private readonly gatherings: Gathering[] = [];
  private readonly known = new Set<string>();
  private ready = false;
  private animated = false;

  constructor(
    private map: WorldMap,
    tree: TreeModel,
    add: (geo: THREE.BufferGeometry, mat: THREE.Material, shadows: boolean, capacity: number) => CulledInstances,
  ) {
    const batch = (g: THREE.BufferGeometry, m: THREE.Material = this.leaf, capacity = 12288, shadow = false, live = false) => {
      const set = add(g, m, shadow, capacity);
      (live ? this.live : this.groups).push(set);
      return set;
    };
    this.shoots = [batch(grainRow(false, true)), batch(grainRow(false, false))];
    this.ears = [batch(grainRow(true, true)), batch(grainRow(true, false))];
    this.vegetables = batch(greens());
    this.stubble = batch(stubble());
    this.swath = batch(swathRow(), this.solid, 4096);
    this.picked = batch(greens(), this.leaf, 4096);
    this.weeds = batch(meadow(), NATURE.tuft, 4096);
    this.bark = batch(tree.trunk, NATURE.bark, 1536, true);
    this.crowns = batch(tree.crown, NATURE.leaves, 1536, true);
    this.blooms = batch(crownFruit(tree.crown, 19, 0.085, [0xffede2, 0xffbabb, 0xffede2], 3), FRUIT_ON_TREE, 1536);
    this.apples = batch(crownFruit(tree.crown, 20, 0.12, [0xd93a22, 0xe04723, 0xffbd42, 0xc83220]), FRUIT_ON_TREE, 1536);
    this.clumps = batch(grainClump(), this.leaf, 4096, false, true);
    this.plants = batch(greens(true), this.leaf, 2048, false, true);
    this.gathered = batch(swathRow(), this.solid, 1024, false, true);
    this.grainBaskets = batch(basket(true), this.solid, 1024, true, true);
    this.greenBaskets = batch(basket(false), this.solid, 1024, true, true);
  }

  private heapPosition(b: Building, h: FieldHeap, k: number): { x: number; z: number } {
    const n = mapSize();
    // Aynı karoda birden fazla sepet varsa yan yana dizilir.
    return {
      x: tileToWorldX((h.tile % n) + 0.3 + 0.4 * (k % 2) + 0.08 * tileHash(h.tile, b.id, 3)),
      z: tileToWorldZ(Math.floor(h.tile / n) + 0.3 + 0.4 * (Math.floor(k / 2) % 2)),
    };
  }

  /** Yön: çiftçi karoyu soldan sağa mı biçiyor? */
  private direction(tiles: readonly number[], k: number) {
    return tiles[k + 1] === tiles[k]! - 1 || tiles[k - 1] === tiles[k]! + 1 ? -1 : 1;
  }

  private follow(state: GameState, dt: number): boolean {
    let moving = false;
    const used = new Set<string>();
    for (const b of state.buildings) {
      const f = b.field;
      if (!f || f.stage !== 'ripe' || !b.complete) continue;
      const plots = Math.ceil(fieldRows(b).length / SIZE);
      for (let i = 0; i < plots; i++) {
        const key = b.id + ':' + i,
          goal = plotProgress(f, i, true);
        used.add(key);
        const old = this.shown.get(key) ?? goal;
        const gap = goal - old;
        const now = gap < 0.004 || gap > 1.4 ? goal : old + gap * (1 - Math.exp(-dt * 6));
        if (now !== old) moving = true;
        this.shown.set(key, now);
      }
    }
    for (const key of this.shown.keys()) if (!used.has(key)) this.shown.delete(key);
    return moving;
  }

  private readonly cutOf = (id: number, plot: number) => this.shown.get(id + ':' + plot) ?? 0;

  /** `dt`: oyun saniyesi (duraklatınca 0). */
  sync(state: GameState, quality: Quality, wet: boolean, dt = 0) {
    this.ground.wet.value += ((wet ? 1 : 0) - this.ground.wet.value) * (dt > 0 ? 1 - Math.exp(-dt * 0.7) : this.ready ? 0 : 1);
    const moving = this.follow(state, dt);
    const day = Math.floor(state.tick / TICKS_PER_DAY);
    let key = day + '|' + quality + '|' + state.layoutVersion;
    for (const b of state.buildings) {
      const f = b.field;
      if (f) {
        for (const h of b.heaps ?? []) key += '~' + h.tile + (h.full ? '!' + Math.ceil(h.n / 20) : '');
        key += '^' + Math.ceil(((b.pile?.vegetable ?? 0) + (b.pile?.wheat ?? 0) + (b.pile?.barley ?? 0)) / HEAP_LOAD);
        if (f.sownByPlot) for (const p of f.sownByPlot) key += ',' + Math.ceil(2 * p);
        if (f.stage === 'ripe') for (let i = 0; this.shown.has(b.id + ':' + i); i++) key += '/' + Math.floor(this.cutOf(b.id, i));
        key += `|${b.id}${f.crop}${f.stage}:${Math.ceil(f.sownTiles * 2)}:${f.soil}:${b.burning}:${b.complete}:${f.stubble ? 1 : 0}`;
      } else if (b.type === 'orchard') key += '|' + b.id + ':' + b.stock + ':' + b.burning;
    }
    const changed = key !== this.key;
    if (changed) {
      this.key = key;
      this.track(state);
      this.build(state, quality, day);
      this.ground.paint(state, this.cutOf);
    }
    for (const g of this.gatherings) g.age += dt;
    const busy = this.gatherings.length > 0;
    if (changed || moving || busy || this.animated) this.animate(state, day);
    // Son hâl bir kez daha çizilsin diye bir kare gecikmeli kapanır.
    this.animated = moving || busy;
    for (let i = this.gatherings.length - 1; i >= 0; i--) if (this.gatherings[i]!.age >= GATHER) this.gatherings.splice(i, 1);
    this.ready = true;
  }

  /** Yeni dolan öbekler: yerdeki saplar sepete toplanırken görünür. */
  private track(state: GameState) {
    const now = new Set<string>();
    for (const b of state.buildings) {
      if (!b.field || !b.heaps) continue;
      const tiles = fieldRows(b);
      const slots = new Map<number, number>();
      for (const h of b.heaps) {
        if (!h.full) continue;
        const slot = slots.get(h.tile) ?? 0;
        slots.set(h.tile, slot + 1);
        const key = this.heapKey(b, h);
        now.add(key);
        if (!this.ready || this.known.has(key)) continue;
        const start = h.plot * SIZE + Math.floor(h.from);
        const end = tiles.indexOf(h.tile);
        if (end < start || end - start > SIZE) continue;
        this.gatherings.push({ key, age: 0, ...this.heapPosition(b, h, slot), tiles: tiles.slice(start, end + 1), vegetable: h.res === 'vegetable' });
      }
    }
    this.known.clear();
    for (const k of now) this.known.add(k);
  }

  private heapKey(b: Building, h: FieldHeap) {
    return `${b.id}:${h.plot}:${h.from.toFixed(3)}:${h.tile}`;
  }

  private build(state: GameState, quality: Quality, day: number) {
    for (const g of this.groups) g.reset();
    const month = ((day * TICKS_PER_DAY) / TICKS_PER_MONTH) % 12;
    const detail = quality === 'high' ? 1 : 0,
      size = mapSize();
    for (const b of state.buildings) {
      if (!b.complete || b.burning) continue;
      if (b.type === 'orchard') this.orchard(b, month, quality);
      const f = b.field;
      if (!f || b.type !== 'field') continue;
      const tiles = fieldRows(b);
      const cal = cropCalendar(f.crop);
      const growth = f.stage === 'ripe' ? 1 : f.stage === 'fallow' ? 0 : 0.06 + 0.94 * THREE.MathUtils.smoothstep(month, cal.sprout, cal.ripe);
      const vegetable = f.crop === 'vegetable';
      const oldGrain = f.lastCrop !== 'vegetable';
      const barley = f.crop === 'barley';
      const ripe = THREE.MathUtils.smoothstep(month, 3.5, 5.85);
      const open = new Map<number, FieldHeap>();
      for (const h of b.heaps ?? []) if (!h.full) open.set(h.plot, h);
      for (let k = 0; k < tiles.length; k++) {
        const i = tiles[k]!,
          x = i % size,
          y = Math.floor(i / size);
        const plot = Math.floor(k / SIZE),
          order = k % SIZE;
        const sown = plotProgress(f, plot, false),
          shown = this.cutOf(b.id, plot);
        const active = f.stage === 'ripe' && order === Math.floor(shown) && order < sown;
        const cut = f.stage === 'ripe' && order < Math.floor(shown);
        // Nadas ve ekilmemiş karolarda seyrek yabani ot: sürülmüş gibi görünmez.
        if (order >= sown && order >= (f.stubble?.[plot] ?? 0) && quality !== 'low' && month < 9) {
          for (let j = 0; j < 2; j++) {
            if (tileHash(i, j, 41) > 0.52) continue;
            const s = 0.42 + 0.4 * tileHash(i, j, 42);
            this.m.makeRotationY(6.28 * tileHash(i, j, 43)).scale(this.scale.set(s, s * 0.8, s));
            this.m.setPosition(tileToWorldX(x + 0.12 + 0.76 * tileHash(i, j, 44)), 0, tileToWorldZ(y + 0.12 + 0.76 * tileHash(i, j, 45)));
            this.weeds.add(x, y, this.m);
          }
        }
        const lying = cut && open.get(plot);
        for (let row = 0; row < 2; row++) {
          const ordinal = order + row * 0.5;
          const px = tileToWorldX(x + 0.5),
            pz = tileToWorldZ(y + 0.25 + 0.5 * row);
          const variation = 0.925 + tileHash(i, row, 23) * 0.15;
          if (ordinal >= sown || cut) {
            const old = !cut && ordinal < (f.stubble?.[plot] ?? 0) && oldGrain;
            if ((cut && !vegetable) || old) {
              this.m.makeScale(tileHash(i, row, 24) < 0.5 ? 1 : -1, 0.85 + 0.4 * tileHash(i, row, 25), 1).setPosition(px, 0, pz);
              this.stubble.add(x, y, this.m, this.tint.setHex(0xd8b876).multiplyScalar(variation));
            }
            if (lying && order >= Math.floor(lying.from)) this.layFlat(vegetable ? this.picked : this.swath, i, row, px, pz, vegetable, 1, 0, 0);
            continue;
          }
          if (active || !growth) continue;
          const vigor = 0.74 + 0.16 * f.soil + (0.1 * this.map.fertility[i]!) / 100;
          const height = (0.15 + 0.85 * growth) * vigor * variation * (vegetable ? 1 : barley ? 0.73 : 0.82);
          const span = vegetable ? 0.54 + 0.46 * growth : 1;
          this.m.makeScale(span, height, span).setPosition(px + (variation - 1) * 0.43, 0.012, pz + (tileHash(i, row, 62) - 0.5) * 0.053);
          this.paint(f.crop, ripe, variation);
          const batch = vegetable ? this.vegetables : (growth > 0.56 ? this.ears : this.shoots)[detail]!;
          batch.add(x, y, this.m, this.tint);
        }
      }
    }
    for (const g of this.groups) g.finish();
  }

  private paint(crop: string, ripe: number, variation: number) {
    const barley = crop === 'barley';
    if (crop === 'vegetable') this.tint.setHex(0x7ca74a).multiplyScalar(variation * 1.18);
    else this.tint.setHex(barley ? 0xa1ba50 : 0x86ae44).lerp(this.amber.setHex(barley ? 0xe6b76a : 0xffcc57), ripe).multiplyScalar(variation);
  }

  /** Yerde yatan biçilmiş sıra; `k` 1'den 0'a inerken (dx, dz) kadar sepete çekilir. */
  private layFlat(batch: CulledInstances, tile: number, row: number, px: number, pz: number, vegetable: boolean, k: number, dx: number, dz: number) {
    const n = mapSize();
    if (vegetable) {
      this.q.setFromAxisAngle(this.axis.set(1, 0, 0), -0.95);
      this.scale.setScalar(0.62 * k);
    } else {
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, (tileHash(tile, row, 26) - 0.5) * 0.16);
      this.scale.set(k, k * (0.85 + 0.3 * tileHash(tile, row, 27)), k);
    }
    this.m.compose(this.p.set(px + dx * (1 - k), 0.03 + 0.16 * Math.sin(Math.PI * k), pz - 0.05 + dz * (1 - k)), this.q, this.scale);
    this.tint.setHex(vegetable ? 0x9cc65a : 0xe6b650);
    batch.add(tile % n, Math.floor(tile / n), this.m, this.tint);
  }

  /** Biçilen karolar, sepete toplama ve sepetler; yalnızca hareket varken yeniden kurulur. */
  private animate(state: GameState, day: number) {
    for (const g of this.live) g.reset();
    const n = mapSize();
    const month = ((day * TICKS_PER_DAY) / TICKS_PER_MONTH) % 12;
    const ripe = THREE.MathUtils.smoothstep(month, 3.5, 5.85);
    for (const b of state.buildings) {
      const f = b.field;
      if (!f || !b.complete || b.burning) continue;
      if (f.stage === 'ripe') {
        const tiles = fieldRows(b);
        for (let plot = 0; plot * SIZE < tiles.length; plot++) {
          const shown = this.cutOf(b.id, plot),
            order = Math.floor(shown);
          if (order < plotProgress(f, plot, false) && order < SIZE && tiles[plot * SIZE + order] !== undefined)
            this.reapTile(b, tiles, plot * SIZE + order, shown - order, plotProgress(f, plot, false) - order, ripe);
        }
      }
      if (!b.pile) continue;
      const slots = new Map<number, number>();
      for (const h of heapsOf(b)) {
        if (!h.full && h.plot >= 0) continue;
        const slot = slots.get(h.tile) ?? 0;
        slots.set(h.tile, slot + 1);
        if (slot > 3) continue;
        const { x, z } = this.heapPosition(b, h, slot);
        const g = this.gatherings.find((o) => o.key === this.heapKey(b, h));
        const pop = g ? THREE.MathUtils.smoothstep(g.age, 0, GATHER * 0.55) : 1;
        if (pop <= 0) continue;
        this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, 6.28 * tileHash(h.tile, slot, 28));
        this.scale.setScalar(pop * (0.8 + 0.3 * Math.min(1, h.n / HEAP_LOAD)));
        this.m.compose(this.p.set(x, 0.01, z), this.q, this.scale);
        (h.res === 'vegetable' ? this.greenBaskets : this.grainBaskets).add(h.tile % n, Math.floor(h.tile / n), this.m);
      }
    }
    for (const g of this.gatherings) {
      g.tiles.forEach((i, k) => {
        const t = THREE.MathUtils.clamp((g.age - (0.25 * k) / g.tiles.length) / (GATHER - 0.25), 0, 1);
        const left = 1 - t * t * (3 - 2 * t);
        if (left < 0.03) return;
        for (let row = 0; row < 2; row++) {
          const px = tileToWorldX((i % n) + 0.5),
            pz = tileToWorldZ(Math.floor(i / n) + 0.25 + 0.5 * row);
          this.layFlat(g.vegetable ? this.plants : this.gathered, i, row, px, pz, g.vegetable, left, g.x - px, g.z - pz);
        }
      });
    }
    for (const g of this.live) g.finish();
  }

  /** Orağın önündeki saplar dik, geçtiği yerdekiler kesilip biçilmiş yana devrilir; geri kalkmaz. */
  private reapTile(b: Building, tiles: readonly number[], k: number, cut: number, sown: number, ripe: number) {
    const f = b.field!,
      i = tiles[k]!,
      n = mapSize(),
      x = i % n,
      y = Math.floor(i / n);
    const dir = this.direction(tiles, k),
      vegetable = f.crop === 'vegetable',
      count = vegetable ? 3 : CLUMPS;
    const vigor = 0.74 + 0.16 * f.soil + (0.1 * this.map.fertility[i]!) / 100;
    for (let row = 0; row < 2; row++) {
      if (row * 0.5 >= sown) continue;
      const variation = 0.925 + tileHash(i, row, 23) * 0.15;
      const height = vigor * variation * (vegetable ? 1 : f.crop === 'barley' ? 0.73 : 0.82);
      for (let j = 0; j < count; j++) {
        const u = (j + 0.5) / count;
        // Orak yay çizer: yakın sıra önce, uzak sıra biraz sonra kesilir. Karo biterken hepsi yerdedir.
        const age = (cut - u * (1 - FALL) - 0.04 * row + 0.02) / (FALL - 0.02);
        const px = tileToWorldX(x + 0.5 + dir * (u - 0.5)),
          pz = tileToWorldZ(y + 0.25 + 0.5 * row) + (tileHash(i, row * 16 + j, 29) - 0.5) * 0.05;
        const spin = 6.28 * tileHash(i, row * 16 + j, 30);
        const t = THREE.MathUtils.clamp(age, 0, 1);
        this.turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, spin);
        if (vegetable) {
          // Sebze sökülür, silkelenir ve sıranın yanına bırakılır.
          this.q.setFromAxisAngle(this.axis.set(1, 0, 0), -0.95 * t).multiply(this.turn);
          this.scale.set(1, height, 1).lerp(this.p.setScalar(0.62), t);
          this.m.compose(this.p.set(px, 0.012 + 0.17 * Math.sin(Math.PI * t) + 0.018 * t, pz - 0.05 * t), this.q, this.scale);
          this.paint(f.crop, ripe, variation);
          this.plants.add(x, y, this.m, this.tint);
          continue;
        }
        const fall = t * t * (3 - 2 * t);
        // Kesilmeden hemen önce orağın çektiği saplar hafifçe eğilir.
        const lean = age < 0 ? 0.2 * THREE.MathUtils.smoothstep(age, -0.7, 0) : 0.2 + fall * 1.26;
        this.axis.set(-0.93, 0, dir * 0.37).normalize();
        this.q.setFromAxisAngle(this.axis, lean).multiply(this.turn);
        this.m.compose(
          this.p.set(px - dir * 0.05 * fall, 0.012 + 0.05 * Math.sin(Math.PI * fall) + 0.03 * fall, pz - 0.03 * fall),
          this.q,
          this.scale.set(1, height, 1),
        );
        this.paint(f.crop, ripe, variation);
        this.clumps.add(x, y, this.m, this.tint);
      }
    }
  }

  private orchard(b: Building, month: number, quality: Quality) {
    const r = buildingRect(b);
    for (let i = 0; i < 9; i++) {
      const x = r.x + r.w / 2 + (((i % 3) - 1) * r.w) / 3.35 + 0.13 * (tileHash(b.id, i, 1) - 0.5);
      const y = r.y + r.h / 2 + ((Math.floor(i / 3) - 1) * r.h) / 3.35 - 0.12 + 0.14 * (tileHash(b.id, i, 2) - 0.5);
      const scale = (0.42 + 0.58 * b.stock) * (0.66 + 0.086 * tileHash(b.id, i, 3));
      this.m.makeRotationY(i * 2.4).scale(this.scale.setScalar(scale));
      this.m.setPosition(tileToWorldX(x), 0.006, tileToWorldZ(y));
      this.bark.add(x, y, this.m);
      if (month >= 9) continue;
      this.crowns.add(x, y, this.m);
      if (month < 2.55 && quality !== 'low') this.blooms.add(x, y, this.m);
      if (b.stock > 0.6 && month >= 5 && month < 8.5) this.apples.add(x, y, this.m);
    }
  }

  dispose() {
    this.solid.dispose();
    this.leaf.dispose();
    this.ground.texture.dispose();
  }
}
