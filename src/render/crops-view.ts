import * as THREE from 'three';
import { TICKS_PER_DAY, TICKS_PER_MONTH } from '../data/calendar';
import { GROWTH_START_MONTH, RIPE_MONTH } from '../data/crops';
import { fieldRows } from '../sim/field-rows';
import { buildingRect } from '../sim/placement';
import { mapSize, type WorldMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { tileToWorldX, tileToWorldZ, tileHash } from './coords';
import { grainRow, greens, furrow } from './botany';
import { CulledInstances } from './culled';
import { patchMaterial, surfaceMaps } from './materials';
import { coloredMerge, GEO } from './kit';
import { NATURE, type TreeModel } from './nature-models';
import type { Quality } from './quality';

function cropSurface(soil = false) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 1 });
  if (typeof document !== 'undefined') {
    const maps = surfaceMaps(soil ? 'field' : 'foliage');
    mat.map = maps.albedo;
    mat.bumpMap = mat.roughnessMap = maps.relief;
    mat.bumpScale = soil ? 0.024 : 0.003;
  }
  patchMaterial(mat, { snow: true, blade: !soil, wind: soil ? undefined : { base: 0.02, amp: 0.092, speed: 1.84 } });
  return mat;
}

const MAX_REAPERS = 8;

function fruit(blossom: boolean) {
  const parts: Parameters<typeof coloredMerge>[0] = [];
  for (let i = 0; i < 19; i++) {
    const a = i * 2.4,
      y = 0.97 + (i % 4) * 0.178,
      r = 0.55 - (i % 4) * 0.046;
    for (let k = 0; k < (blossom ? 3 : 1); k++) {
      const s = blossom ? 0.089 : 0.125;
      parts.push({
        geo: GEO.ico,
        color: blossom ? (k === 1 ? 0xffbabb : 0xffede2) : i % 4 ? 0xe04723 : 0xffbd42,
        s: [s, s, s],
        p: [Math.cos(a) * r + k * 0.042, y + 0.04 * (k % 2), Math.sin(a) * r - k * 0.023],
      });
    }
  }
  return coloredMerge(parts);
}

/** Karo başına iki bağımsız karık. Ekim ve hasatta yalnız matrisler değişir. */
export class CropsView {
  private readonly soil = cropSurface(true);
  private readonly leaf = cropSurface();
  private readonly grain = cropSurface();
  private readonly reapers = { value: new Float32Array(2 * MAX_REAPERS) };
  private readonly reaperCount = { value: 0 };
  private readonly groups: CulledInstances[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly scale = new THREE.Vector3();
  private readonly tint = new THREE.Color();
  private readonly amber = new THREE.Color();
  private readonly rows: CulledInstances;
  private readonly shoots: CulledInstances[];
  private readonly ears: CulledInstances[];
  private readonly vegetables: CulledInstances;
  private readonly bark: CulledInstances;
  private readonly crowns: CulledInstances;
  private readonly blooms: CulledInstances;
  private readonly apples: CulledInstances;
  private key = '';
  constructor(
    private map: WorldMap,
    tree: TreeModel,
    add: (geo: THREE.BufferGeometry, mat: THREE.Material, shadows: boolean, capacity: number) => CulledInstances,
  ) {
    const batch = (g: THREE.BufferGeometry, m: THREE.Material = this.leaf, capacity = 12288, shadow = false) => {
      const set = add(g, m, shadow, capacity);
      this.groups.push(set);
      return set;
    };
    this.rows = batch(furrow(), this.soil);
    this.shoots = [batch(grainRow(false, true)), batch(grainRow(false, false))];
    this.ears = [batch(grainRow(true, true), this.grain), batch(grainRow(true, false), this.grain)];
    // Sadece olgun başaklar çiftçinin çevresinde açılır. Kökler karıkta kalır.
    const base = this.grain.onBeforeCompile;
    const key = this.grain.customProgramCacheKey();
    this.grain.customProgramCacheKey = () => key + '|grain';
    this.grain.onBeforeCompile = (shader, renderer) => {
      base.call(this.grain, shader, renderer);
      shader.uniforms.uReapers = this.reapers;
      shader.uniforms.uReaperCount = this.reaperCount;
      shader.vertexShader = `uniform vec2 uReapers[${MAX_REAPERS}];
        uniform int uReaperCount;
        ` + shader.vertexShader.replace('#include <project_vertex>', `
        if (position.y > 0.0 && uReaperCount > 0) {
          float weight = 0.0;
          vec2 away = vec2(0.0);
          for (int j = 0; j < ${MAX_REAPERS}; ++j) {
            if (j >= uReaperCount) break;
            vec2 delta = vSnowPos.xz - uReapers[j];
            float k = 1.0 - smoothstep(0.06, 0.52, dot(delta, delta));
            if (k > weight) { weight = k; away = delta; }
          }
          transformed.xz += away * (weight * position.y * 1.7);
          transformed.y *= 1.0 - 0.62 * weight;
        }
        #include <project_vertex>`);
    };
    this.vegetables = batch(greens());
    this.bark = batch(tree.trunk, NATURE.bark, 1536, true);
    this.crowns = batch(tree.crown, NATURE.leaves, 1536, true);
    this.blooms = batch(fruit(true), this.leaf, 1536);
    this.apples = batch(fruit(false), this.leaf, 1536);
  }
  bendAround(workers: readonly { x: number; z: number }[]) {
    this.reaperCount.value = Math.min(workers.length, MAX_REAPERS);
    for (let i = 0; i < this.reaperCount.value; i++) {
      this.reapers.value[2 * i] = workers[i]!.x;
      this.reapers.value[2 * i + 1] = workers[i]!.z;
    }
  }
  sync(state: GameState, quality: Quality, wet: boolean) {
    const day = Math.floor(state.tick / TICKS_PER_DAY);
    let key = day + '|' + quality + '|' + wet + '|' + state.layoutVersion;
    for (const b of state.buildings) {
      const f = b.field;
      if (f)
        key +=
          '|' +
          b.id +
          f.crop +
          f.stage +
          ':' +
          Math.ceil(f.sownTiles * 2) +
          ':' +
          Math.floor(f.harvestedTiles * 2) +
          ':' +
          f.soil +
          ':' +
          b.burning;
      else if (b.type === 'orchard') key += '|' + b.id + ':' + b.stock + ':' + b.burning;
    }
    if (key === this.key) return;
    this.key = key;
    for (const g of this.groups) g.reset();
    const month = ((day * TICKS_PER_DAY) / TICKS_PER_MONTH) % 12;
    const detail = quality === 'high' ? 1 : 0,
      size = mapSize();
    for (const b of state.buildings) {
      if (!b.complete || b.burning) continue;
      if (b.type === 'orchard') {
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
      const f = b.field;
      if (!f || b.type !== 'field') continue;
      const tiles = fieldRows(b);
      const remains = f.lastCrop !== null && f.stage === 'fallow' && month >= RIPE_MONTH && month < 9;
      const growth =
        f.stage === 'ripe'
          ? 1
          : f.stage === 'fallow'
            ? 0.04
            : 0.13 + 0.87 * THREE.MathUtils.smoothstep(month, GROWTH_START_MONTH, RIPE_MONTH);
      const vegetable = (remains ? f.lastCrop : f.crop) === 'vegetable';
      const barley = f.crop === 'barley';
      const ripe = THREE.MathUtils.smoothstep(growth, 0.68, 1);
      for (let k = 0; k < tiles.length; k++) {
        const i = tiles[k]!,
          x = i % size,
          y = Math.floor(i / size);
        for (let row = 0; row < 2; row++) {
          const ordinal = k + row * 0.5;
          if (!remains && ordinal >= f.sownTiles) continue;
          const cut = remains || ordinal + 0.5 <= f.harvestedTiles;
          const px = tileToWorldX(x + 0.5),
            pz = tileToWorldZ(y + 0.25 + 0.5 * row);
          const vigor = 0.74 + 0.16 * f.soil + (0.1 * this.map.fertility[i]!) / 100;
          const variation = 0.925 + tileHash(i, row, 23) * 0.15;
          this.tint.setHex(0x805334).multiplyScalar((wet ? 0.72 : 1) * variation * (1.32 - vigor * 0.38));
          this.rows.add(x, y, this.m.makeTranslation(px, 0.027, pz), this.tint);
          if (cut && vegetable) continue;
          const height = cut ? 0.16 : (0.15 + 0.85 * growth) * vigor * variation * (vegetable ? 1 : barley ? 0.73 : 0.82);
          const span = vegetable ? 0.54 + 0.46 * growth : 1;
          this.m.makeScale(span, height, span).setPosition(px + (variation - 1) * 0.43, 0.079, pz + (tileHash(i, row, 62) - 0.5) * 0.053);
          if (vegetable) this.tint.setHex(0x7ca74a);
          else
            this.tint
              .setHex(cut ? 0xc69b5d : barley ? 0xa1ba50 : 0x86ae44)
              .lerp(this.amber.setHex(barley ? 0xe6b76a : 0xffcc57), cut ? 0 : ripe);
          this.tint.multiplyScalar(variation * (vegetable ? 1.18 : 1));
          const batch = vegetable ? this.vegetables : (!cut && growth > 0.56 ? this.ears : this.shoots)[detail]!;
          batch.add(x, y, this.m, this.tint);
        }
      }
    }
    for (const g of this.groups) g.finish();
  }
  dispose() {
    this.soil.dispose();
    this.leaf.dispose();
    this.grain.dispose();
  }
}
