import * as THREE from 'three';
import { mapSize } from '../sim/map';
import { tileToWorldX, tileToWorldZ } from './coords';

/**
 * Harita genelinde tekrarlanan nesneler (ağaç, çalı, ot) için görüş dışını çizmeme.
 *
 * Three.js bir InstancedMesh'in bütün örneklerini çizer. Burada örnekler küçük hücrelerde
 * saklanır ve ağa yalnızca kameranın gördüğü hücrelerinkiler kopyalanır. Ağ sayısı
 * (dolayısıyla çizim komutu) artmaz; üçgen sayısı görünen alanla sınırlanır.
 */

const CELL_TILES = 4;
/** Hücre anahtarı: cy * STRIDE + cx. */
const STRIDE = 64;
/** Hücre küresine eklenen pay: ağaç boyu ve ekran dışından içeri düşen gölgeler için. */
const MARGIN = 2.45;

/** Hangi hücrelerin göründüğünü izler. */
export class CellView {
  readonly visible = new Uint8Array(STRIDE * STRIDE);
  private readonly frustum = new THREE.Frustum();
  private readonly matrix = new THREE.Matrix4();
  private readonly next = new THREE.Matrix4();
  private size = -1;
  private readonly sphere = new THREE.Sphere();

  /** Görünen hücreleri günceller; bir şey değiştiyse true. */
  update(camera: THREE.Camera): boolean {
    camera.updateMatrixWorld();
    this.next.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (this.size === mapSize() && this.matrix.equals(this.next)) return false;
    this.size = mapSize();
    this.matrix.copy(this.next);
    this.frustum.setFromProjectionMatrix(this.matrix);
    const cells = Math.ceil(mapSize() / CELL_TILES);
    this.sphere.radius = CELL_TILES * Math.SQRT1_2 + MARGIN;
    let changed = false;
    for (let cy = 0; cy < cells; cy++) {
      for (let cx = 0; cx < cells; cx++) {
        this.sphere.center.set(tileToWorldX((cx + 0.5) * CELL_TILES), 1, tileToWorldZ((cy + 0.5) * CELL_TILES));
        const on = this.frustum.intersectsSphere(this.sphere) ? 1 : 0;
        const key = cy * STRIDE + cx;
        if (this.visible[key] !== on) {
          this.visible[key] = on;
          changed = true;
        }
      }
    }
    return changed;
  }
}

interface Cell {
  matrices: number[];
  colors: number[];
}

/** Kullanım: reset() → add(...) → finish(); her karede apply(görünüm, değişti). */
export class CulledInstances {
  /** Dışarıdan gösterip gizlemek için (kalite ayarı, mevsim). */
  readonly group = new THREE.Group();
  private readonly mesh: THREE.InstancedMesh;
  private readonly cells = new Map<number, Cell>();
  private dirty = false;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    castShadow: boolean,
    private readonly capacity: number,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.visible = false;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    // Görüş denetimi hücrelerle burada yapılıyor.
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  reset(): void {
    this.cells.clear();
    this.dirty = true;
  }

  /** (x, y) karosuna bir örnek ekler; color verilirse o örneği boyar. */
  add(x: number, y: number, matrix: THREE.Matrix4, color?: THREE.Color): void {
    const key = Math.floor(y / CELL_TILES) * STRIDE + Math.floor(x / CELL_TILES);
    let cell = this.cells.get(key);
    if (!cell) {
      cell = { matrices: [], colors: [] };
      this.cells.set(key, cell);
    }
    for (const v of matrix.elements) cell.matrices.push(v);
    if (color) cell.colors.push(color.r, color.g, color.b);
  }

  finish(): void {
    if (!this.mesh.instanceColor && [...this.cells.values()].some((c) => c.colors.length)) {
      this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 3), 3);
    }
  }

  /** Görünen hücrelerin örneklerini ağa kopyalar (yalnızca gerektiğinde). */
  apply(view: CellView, changed: boolean): void {
    if (!this.group.visible) { this.dirty = true; return; }
    if (!changed && !this.dirty) return;
    this.dirty = false;
    const matrices = this.mesh.instanceMatrix;
    const colors = this.mesh.instanceColor;
    let n = 0;
    for (const [key, cell] of this.cells) {
      if (!view.visible[key]) continue;
      const count = cell.matrices.length / 16;
      if (n + count > this.capacity) break;
      matrices.array.set(cell.matrices, n * 16);
      if (colors) colors.array.set(cell.colors, n * 3);
      n += count;
    }
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    matrices.clearUpdateRanges();
    matrices.addUpdateRange(0, n * 16);
    matrices.needsUpdate = true;
    if (colors) {
      colors.clearUpdateRanges();
      colors.addUpdateRange(0, n * 3);
      colors.needsUpdate = true;
    }
  }
}
