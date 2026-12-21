import * as THREE from 'three';
import { PATH_WEAR } from '../data/agents';
import { TICKS_PER_MONTH } from '../data/calendar';
import { mapSize } from '../sim/map';
import { buildingRect } from '../sim/placement';
import type { GameState } from '../sim/state';
import { tileHash } from './coords';

// R: sıkışmış toprak, G: teker izi. Karo merkezleri arasındaki kapsülleri
// yerleşim/patika değiştiğinde bir kez çiz. Kamerayla birlikte kaymaz.
export class GroundWear {
  private readonly density = 8;
  private readonly width = mapSize() * this.density;
  readonly pixels = new Uint8Array(this.width * this.width * 2);
  readonly texture = new THREE.DataTexture(this.pixels, this.width, this.width, THREE.RGFormat);
  private key = '';
  constructor() {
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
  }
  private stroke(x: number, z: number, dx: number, dz: number, width: number, strength: number, ruts = false) {
    const d = this.density,
      n = this.width;
    const x0 = Math.max(0, Math.floor((x + Math.min(0, dx) - width) * d));
    const x1 = Math.min(n, Math.ceil((x + Math.max(0, dx) + width) * d));
    const y0 = Math.max(0, Math.floor((z + Math.min(0, dz) - width) * d));
    const y1 = Math.min(n, Math.ceil((z + Math.max(0, dz) + width) * d));
    const inv = 1 / (dx * dx + dz * dz || 1);
    for (let j = y0; j < y1; j++)
      for (let i = x0; i < x1; i++) {
        const a = (i + 0.5) / d - x,
          b = (j + 0.5) / d - z;
        const t = Math.max(0, Math.min(1, (a * dx + b * dz) * inv));
        const dist = Math.sqrt((a - dx * t) ** 2 + (b - dz * t) ** 2);
        const k = (j * n + i) * 2;
        const edge = Math.max(0, Math.min(1, (1 - dist / width) * 2.15));
        this.pixels[k] = Math.max(this.pixels[k]!, 255 * strength * edge * edge * (3 - 2 * edge));
        if (ruts && t > 0 && t < 1) this.pixels[k + 1] = Math.max(this.pixels[k + 1]!, 230 * Math.max(0, 1 - Math.abs(dist - 0.19) * 8));
      }
  }
  sync(state: GameState, ground: Uint8Array) {
    const key = state.layoutVersion + '|' + (state.paths?.rev ?? 0) + '|' + Math.floor(state.tick / TICKS_PER_MONTH);
    if (key === this.key) return;
    this.key = key;
    this.pixels.fill(0);
    const n = mapSize();
    const road = (i: number) => ground[i] === 1 || ground[i] === 3;
    const shift = (x: number, y: number, s: number) => (tileHash(x, y, s) - 0.5) * 0.17;
    for (let i = 0; i < ground.length; i++) {
      if (!road(i)) continue;
      const x = i % n,
        y = Math.floor(i / n),
        rx = x + 0.5 + shift(x, y, 33),
        rz = y + 0.5 + shift(x, y, 34);
      const built = ground[i] === 1;
      const pressure = Math.min(1, (state.paths?.wear[i] ?? PATH_WEAR.on) / (2 * PATH_WEAR.on));
      const pathWidth = 0.235 + 0.155 * pressure,
        worn = 0.58 + 0.31 * pressure;
      this.stroke(rx, rz, 0, 0, built ? 0.55 : pathWidth, built ? 1 : worn);
      for (const [dx, dz] of [
        [1, 0],
        [0, 1],
        [1, 1],
        [-1, 1],
      ] as const) {
        if (x + dx < 0 || x + dx >= n || y + dz >= n) continue;
        const end = i + dx + dz * n;
        if (!road(end) || (dx && dz && (road(i + dx) || road(i + n)))) continue;
        const track = built && ground[end] === 1;
        this.stroke(
          rx,
          rz,
          x + dx + 0.5 + shift(x + dx, y + dz, 33) - rx,
          y + dz + 0.5 + shift(x + dx, y + dz, 34) - rz,
          (track ? 0.52 : pathWidth) + tileHash(x, y, 36) * 0.07,
          track ? 1 : worn,
          track,
        );
      }
    }
    for (const b of state.buildings) {
      if (b.mask || b.type === 'field') continue;
      const r = buildingRect(b),
        cx = r.x + r.w / 2,
        cz = r.y + r.h / 2;
      if (b.type === 'town_square') {
        this.stroke(cx - 0.24, cz, 0.48, 0, 2.4, 1);
        continue;
      }
      if (b.type === 'orchard' || b.type === 'pasture') {
        this.stroke(cx - 0.25, cz, 0, r.h / 2 + 0.27, 0.6, 0.87);
        continue;
      }
      for (const k of [-1, 1]) {
        this.stroke(r.x + 0.23, cz + k * (r.h / 2 - 0.22), r.w - 0.46, 0, 0.79, 0.76);
        this.stroke(cx + k * (r.w / 2 - 0.22), r.y + 0.23, 0, r.h - 0.46, 0.73, 0.66);
      }
      const rotated = r.h > r.w;
      this.stroke(cx, cz, rotated ? r.w / 2 + 0.45 : 0, rotated ? 0 : r.h / 2 + 0.45, 0.66, 0.95);
    }
    this.texture.needsUpdate = true;
  }
}
