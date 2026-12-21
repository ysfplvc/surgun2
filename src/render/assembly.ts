import * as THREE from 'three';
import type { RoofOpts } from './architecture';
import { buildingMaterial, M, SURFACE } from './materials';

type Kind = 'foundation' | 'frame' | 'wall' | 'opening' | 'chimney' | 'roof' | 'prop' | 'dormer';
interface Section {
  kind: Kind;
  min: number;
  max: number;
  placement?: number;
  roof?: RoofOpts;
}

export interface Truss {
  x: number;
  z: number;
  angle: number;
  len: number;
  half: number;
  top: number;
  rise: number;
  side?: number;
}

const clamp = THREE.MathUtils.clamp;
const roofMaterials = new Set<THREE.Material>([M.roofTile, M.roofTileDark, M.shingle, M.shingleDark, M.slate, M.thatch, M.thatchDark]);

/**
 * Birleştirmeden önce her köşeye görünür olacağı iş oranını yaz.
 * Aynı parçada sabit değer tek seferde montaj, yerel Y'ye göre doğrusal değer
 * ise üçgenin içinde de doğru çalışan yatay bir kesit verir.
 */
export class Assembly {
  private current?: Section;
  private readonly parts = new WeakMap<THREE.BufferGeometry, { section?: Section; mat: THREE.Material }>();
  private window?: [number, number, number, number];
  readonly trusses: Truss[] = [];
  readonly footing = new THREE.Box3();
  base = 0;
  eaves = 0;
  height = 0;
  hasFrame = false;

  section(kind?: Kind, roof?: RoofOpts): void {
    this.current = kind && { kind, min: Infinity, max: -Infinity, roof };
  }

  /** Şantiye takımı için geçici parça ve varsa gerekli stok eşiği. */
  interval(from: number, until: number, stock = 0, minimum = 0): void {
    this.window = [from, until, stock, minimum];
  }

  capture(g: THREE.BufferGeometry, mat: THREE.Material, rotation: THREE.Matrix4 | null): void {
    if (this.window) {
      const n = g.getAttribute('position').count;
      const a = new THREE.BufferAttribute(new Float32Array(n * 4), 4);
      for (let i = 0; i < n; i++) a.setXYZW(i, ...this.window);
      g.setAttribute('aBuild', a);
      return;
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const section = this.current;
    this.height = Math.max(this.height, max.y);
    if (section) {
      const roof = section.roof;
      if (roof && section.min === Infinity && roof.len >= 0.65 && roof.half >= 0.28) {
        const center = new THREE.Vector3(roof.x, 0, roof.z);
        if (rotation) center.applyMatrix4(rotation);
        const yaw = rotation ? Math.atan2(rotation.elements[8]!, rotation.elements[0]!) : 0;
        this.trusses.push({
          x: center.x, z: center.z, angle: yaw - (roof.ridgeZ ? Math.PI / 2 : 0),
          len: roof.len, half: roof.half, top: roof.top, rise: roof.rise,
          side: roof.ridgeZ && roof.oneSide ? -roof.oneSide : roof.oneSide,
        });
        this.eaves = Math.max(this.eaves, roof.top);
      }
      section.min = Math.min(section.min, min.y);
      section.max = Math.max(section.max, max.y);
      if (section.kind === 'foundation') {
        this.base = Math.max(this.base, max.y);
        const { min: a, max: b } = this.footing;
        if (this.footing.isEmpty() || (max.x-min.x)*(max.z-min.z) > (b.x-a.x)*(b.z-a.z)) this.footing.copy(g.boundingBox!);
      }
      if (section.kind === 'frame' && min.y <= this.base + 0.08 && max.y - min.y > 0.32) this.hasFrame = true;
      if (section.kind === 'wall') this.eaves = Math.max(this.eaves, max.y);
    }
    this.parts.set(g, { section, mat });
  }

  prepare(geos: THREE.BufferGeometry[]): void {
    if (this.window) return;
    const base = this.base || Math.min(0.14, this.height * 0.15);
    const eaves = Math.max(base + 0.01, this.eaves || this.height * 0.72);
    for (const g of geos) {
      const { section, mat } = this.parts.get(g)!;
      const { min, max } = g.boundingBox!;
      const w = max.x - min.x, h = max.y - min.y, d = max.z - min.z;
      const y = (min.y + max.y) * 0.5;
      const across = clamp(0.5 + (min.x + max.x) * 0.12 + (min.z + max.z) * 0.05, 0, 1);
      let kind = section?.kind;
      if (!kind) {
        if (roofMaterials.has(mat)) kind = 'roof';
        else if (mat === M.door || mat === M.window || mat === M.windowFrame) kind = 'opening';
        else if (min.y < 0.06 && max.y <= Math.min(0.25, base + 0.03) && (mat.userData.surface === SURFACE.stone || w * d > 0.3)) kind = 'foundation';
        else if (mat.userData.surface === SURFACE.wood && (
          (h > 0.5 && Math.max(w, d) < 0.16 && min.y <= base + 0.06) ||
          (h < 0.13 && Math.max(w, d) > 0.65 && Math.min(w, d) < 0.13 && y < eaves + 0.09)
        )) kind = 'frame';
        else if (Math.max(w, h, d) < 0.42 && max.y < 0.55) kind = 'prop';
      }

      // Zaman = başlangıç + yerel yükseklik × eğim. Ayrık parçalarda eğim sıfır.
      let start: number;
      let slope = 0;
      switch (kind) {
        case 'foundation':
          if (base > 0.55) {
            // Yüksek, yekpare değirmen kaidesi ve üzerindeki kabartmalar birlikte kesilir.
            slope = 0.19 / base;
            start = 0.205;
            break;
          }
          // Taş sıralarını iki yönde ör, iç dolguyu en son yerleştir.
          start = 0.205 + 0.114 * clamp(y / base, 0, 1) + 0.068 * across;
          if (w > 0.55 && d > 0.55) start = 0.392;
          break;
        case 'frame':
          start = (h > 0.35 && Math.max(w, d) < 0.2 ? 0.405 : y < base + 0.09 ? 0.4 : 0.49) + 0.065 * across;
          break;
        case 'wall':
          slope = 0.19 / (eaves - base);
          start = 0.65 - base * slope;
          break;
        case 'opening':
          start = 0.65 + 0.19 * clamp(((section?.max ?? max.y) - base) / (eaves - base), 0, 1) + 0.006;
          break;
        case 'chimney':
          start = 0.815 + 0.115 * clamp(y / this.height, 0, 1);
          break;
        case 'dormer':
          start = 0.902;
          break;
        case 'roof': {
          const dormer = section?.roof && section.roof.len < 0.5;
          const bottom = section?.min ?? Math.min(min.y, eaves);
          slope = (dormer ? 0.043 : 0.107) / Math.max(0.01, (section?.max ?? this.height) - bottom);
          start = (dormer ? 0.914 : 0.85) - bottom * slope;
          break;
        }
        case 'prop':
          // Kutunun kuşakları, el arabasının tekeri vb. gövdeyle beraber gelir.
          start = 0.935 + 0.045 * across;
          if (section) start = section.placement ??= start;
          break;
        default:
          // Tek parça özel modellerde yerel Y kesiti tabandan tepeye yürür.
          slope = 0.305 / Math.max(0.01, this.height);
          start = 0.65;
      }
      const pos = g.getAttribute('position');
      const a = new THREE.BufferAttribute(new Float32Array(pos.count * 4), 4);
      const floor = kind === 'wall' ? 0.65 : 0.2;
      const ceiling = kind === 'wall' ? 0.845 : 0.985;
      for (let i = 0; i < pos.count; i++) a.setXYZW(i, clamp(start + slope * pos.getY(i), floor, ceiling), 2, 0, 0);
      g.setAttribute('aBuild', a);
    }
  }
}

/** Renk, gölge ve fare seçimi aynı inşaat kesitini kullanır. */
export class BuildMask {
  readonly progress = { value: 0 };
  readonly stock = { value: new THREE.Vector3() };
  readonly color = buildingMaterial();
  readonly depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });

  constructor() {
    // Çatısı henüz kapanmamış yapılarda karşı duvarın içi de görünür.
    this.color.side = THREE.DoubleSide;
    this.color.shadowSide = THREE.BackSide;
    for (const mat of [this.color, this.depth]) {
      const patch = mat.onBeforeCompile;
      const key = mat.customProgramCacheKey();
      mat.customProgramCacheKey = () => key + '|assembly';
      mat.onBeforeCompile = (shader, renderer) => {
        patch.call(mat, shader, renderer);
        shader.uniforms.uWork = this.progress;
        shader.uniforms.uStock = this.stock;
        shader.vertexShader = 'attribute vec4 aBuild; varying vec4 vBuild;\n' +
          shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvBuild = aBuild;');
        shader.fragmentShader = 'uniform float uWork; uniform vec3 uStock; varying vec4 vBuild;\n' +
          shader.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
            if (uWork < vBuild.x || uWork >= vBuild.y) discard;
            float stock = vBuild.z < 1.5 ? uStock.x : (vBuild.z < 2.5 ? uStock.y : uStock.z);
            if (stock < vBuild.w) discard;`);
      };
    }
  }

  apply(mesh: THREE.Mesh): void {
    mesh.material = this.color;
    mesh.customDepthMaterial = this.depth;
    mesh.raycast = (ray, hits) => {
      if (!mesh.visible) return;
      const first = hits.length;
      THREE.Mesh.prototype.raycast.call(mesh, ray, hits);
      const a = mesh.geometry.getAttribute('aBuild');
      for (let i = hits.length - 1; i >= first; i--) {
        const { face, barycoord: weights } = hits[i]!;
        if (!face || !weights) continue;
        const from = a.getX(face.a) * weights.x + a.getX(face.b) * weights.y + a.getX(face.c) * weights.z;
        const slot = a.getZ(face.a);
        if (this.progress.value < from || this.progress.value >= a.getY(face.a) ||
            (slot && this.stock.value.getComponent(slot - 1) < a.getW(face.a))) hits.splice(i, 1);
      }
    };
  }

  dispose(): void {
    this.color.dispose();
    this.depth.dispose();
  }
}
