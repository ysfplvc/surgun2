import * as THREE from 'three';
import { cropCalendar } from '../data/crops';
import { FIELD_TILES_PER_WORKER as SIZE } from '../data/economy';
import { fieldRows, plotProgress } from '../sim/field-rows';
import { mapSize } from '../sim/map';
import type { GameState } from '../sim/state';

/**
 * Tarla toprağı ayrı bir levha değildir: arazi gölgelendiricisi bu küçük dokuyu okuyup
 * toprağı çimene karıştırır. R: açılmış toprak, G: sürülmüş ve ekilmiş, B: saman ve anız.
 */
export class FieldGround {
  private static readonly DENSITY = 2;
  private readonly width = mapSize() * FieldGround.DENSITY;
  readonly pixels = new Uint8Array(this.width * this.width * 4);
  readonly texture = new THREE.DataTexture(this.pixels, this.width, this.width, THREE.RGBAFormat);
  readonly wet = { value: 0 };

  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
  }

  /** `cut`: bölümde o an biçilmiş görünen karo sayısı (yumuşatılmış). */
  paint(state: GameState, cut: (id: number, plot: number) => number) {
    this.pixels.fill(0);
    const n = mapSize();
    for (const b of state.buildings) {
      const f = b.field;
      if (!f || b.type !== 'field') continue;
      const grain = cropCalendar(f.lastCrop ?? f.crop) !== cropCalendar('vegetable');
      fieldRows(b).forEach((i, k) => {
        const plot = Math.floor(k / SIZE),
          order = k % SIZE;
        const sown = b.complete ? Math.min(1, Math.max(0, plotProgress(f, plot, false) - order)) : 0;
        const mown = f.stage === 'ripe' ? Math.min(1, Math.max(0, cut(b.id, plot) - order)) : 0;
        const old = Math.min(1, Math.max(0, (f.stubble?.[plot] ?? 0) - order)) * (1 - sown);
        this.put(i % n, Math.floor(i / n), b.complete ? 1 : 0.5, Math.max(sown * (1 - 0.3 * mown), old * 0.55), Math.max(mown, old) * (grain ? 1 : 0.25));
      });
    }
    this.texture.needsUpdate = true;
  }

  private put(x: number, y: number, r: number, g: number, b: number) {
    const d = FieldGround.DENSITY;
    for (let j = 0; j < d; j++)
      for (let i = 0; i < d; i++) {
        const p = ((y * d + j) * this.width + x * d + i) * 4;
        this.pixels[p] = r * 255;
        this.pixels[p + 1] = g * 255;
        this.pixels[p + 2] = b * 255;
        this.pixels[p + 3] = 255;
      }
  }
}
