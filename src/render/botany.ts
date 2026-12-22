import * as THREE from 'three';
import { tileHash } from './coords';

// Katlanmış yapraklar, başaklar ve ince otlar tek, iki yüzlü ağda.
type Point = [number, number, number];
export class Sprays {
  private pos: number[] = [];
  private colors: number[] = [];
  private uv: number[] = [];
  private index: number[] = [];

  ribbon(points: Point[], widths: number[], direction: number, tint: number, shade = 0.58) {
    const color = new THREE.Color(tint),
      x = Math.cos(direction),
      z = Math.sin(direction);
    for (let i = 0; i < points.length; i++) {
      const [px, py, pz] = points[i]!,
        w = widths[i]!,
        t = i / (points.length - 1);
      const a = this.pos.length / 3,
        light = shade + (1 - shade) * t;
      for (const k of [-1, 1]) {
        this.pos.push(px + k * x * w, py, pz + k * z * w);
        this.colors.push(color.r * light, color.g * light, color.b * light);
        this.uv.push((1 + k) * 0.5, t);
      }
      if (i) {
        this.index.push(a - 2, a, a - 1);
        if (w) this.index.push(a - 1, a, a + 1);
      }
    }
  }
  leaf(x: number, y: number, z: number, a: number, length: number, height: number, width: number, tint: number) {
    const dx = Math.cos(a) * length,
      dz = Math.sin(a) * length;
    this.ribbon(
      [
        [x, y, z],
        [x + 0.52 * dx, y + height * 0.79 + length * 0.22, z + 0.52 * dz],
        [x + dx, y + height, z + dz],
      ],
      [width * 0.28, width, 0],
      a + 1.571,
      tint,
    );
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}

export function meadow(fern = false) {
  const g = new Sprays();
  for (let i = 0; i < (fern ? 6 : 12); i++) {
    const a = i * 2.4,
      r = tileHash(1, i, 6),
      h = 0.095 + r * 0.15;
    const x = Math.cos(a),
      z = Math.sin(a);
    if (!fern) {
      g.leaf(x * 0.085, 0, z * 0.085, a, 0.04 + 0.104 * tileHash(9, i, 7), h, 0.012 + 0.009 * r, i % 3 ? 0xfaf6d3 : 0xd4dfb1);
      continue;
    }
    g.leaf(0, 0, 0, a, 0.285, h, 0.018, 0xb0d56c);
    for (let j = 1; j <= 4; j++)
      for (const side of [-1, 1]) {
        const f = j / 5;
        g.leaf(0.26 * x * f, h * f + 0.062 * Math.sin(f * 3.14), 0.26 * z * f, a + side * 0.98, 0.13 - 0.016 * j, 0.028, 0.022, 0xf5ffbb);
      }
  }
  return g.build();
}

export function flowerPatch() {
  const g = new Sprays();
  for (let k = 0; k < 3; k++) {
    const x = Math.cos(2.4 * k) * 0.093,
      z = Math.sin(2.4 * k) * 0.09,
      h = 0.16 + k * 0.038;
    g.ribbon(
      [
        [x, 0, z],
        [x, h, z],
      ],
      [0.008, 0.005],
      k * 1.5,
      0x729440,
    );
    g.leaf(x, 0.03, z, k * 2.4, 0.075, 0.055, 0.019, 0x8aa355);
    for (let i = 0; i < 5; i++) g.leaf(x, h, z, i * 1.257, 0.043, 0.012, 0.022, 0xffffff);
  }
  return g.build();
}

export function grainRow(heads: boolean, sparse: boolean) {
  const g = new Sprays(),
    n = sparse ? 8 : 18;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4,
      x = (i + 0.5) / n - 0.5,
      z = (tileHash(i, 2, 5) - 0.5) * 0.19;
    const h = 0.33 + 0.12 * tileHash(i, 1, 4),
      dx = Math.cos(a) * 0.038;
    g.ribbon(
      [
        [x, 0, z],
        [x + dx, h, z],
      ],
      [0.011, 0.007],
      a,
      0xfff5c1,
    );
    g.leaf(x, 0, z, a, 0.084, h * 0.74, 0.022, 0xdbe59c);
    if (!sparse) g.leaf(x, h * 0.28, z, a + 3, 0.092, h * 0.56, 0.019, 0xf3f8bd);
    if (!heads) continue;
    const tip = x + dx * 1.75;
    for (let j = 0; j < (sparse ? 1 : 2); j++) {
      g.ribbon(
        [
          [x + dx, h - 0.026, z],
          [x + dx * 1.24, h + 0.039, z],
          [tip, h + 0.112, z],
          [tip + dx * 0.36, h + 0.169, z],
        ],
        [0.007, 0.026, 0.014, 0],
        a + 1.57 * j,
        0xfff8ce,
        0.85,
      );
    }
  }
  return g.build();
}

/** Biçim sırasında tek tek devrilen küçük başak öbeği; sıklığı `grainRow` ile aynı. */
export function grainClump() {
  const g = new Sprays();
  for (let i = 0; i < 3; i++) {
    const a = i * 2.4,
      x = Math.cos(a) * 0.035,
      z = Math.sin(a) * 0.05;
    const h = 0.35 + 0.1 * tileHash(i, 1, 4),
      dx = Math.cos(a) * 0.036,
      dz = Math.sin(a) * 0.02;
    g.ribbon([[x, 0, z], [x + dx, h, z + dz]], [0.011, 0.007], a, 0xfff5c1);
    g.leaf(x, 0, z, a, 0.084, h * 0.74, 0.022, 0xdbe59c);
    for (let j = 0; j < 2; j++)
      g.ribbon(
        [[x + dx, h - 0.026, z + dz], [x + dx * 1.24, h + 0.039, z + dz], [x + dx * 1.75, h + 0.112, z + dz], [x + dx * 2.1, h + 0.169, z + dz]],
        [0.007, 0.026, 0.014, 0],
        a + 1.57 * j,
        0xfff8ce,
        0.85,
      );
  }
  return g.build();
}

/** Anız: kısa, dik ve seyrek kesik saplar. Yeşil yaprak yoktur, ekili tarlayla karışmaz. */
export function stubble() {
  const g = new Sprays();
  for (let i = 0; i < 26; i++) {
    const x = (i + 0.5) / 26 - 0.5 + (tileHash(i, 3, 5) - 0.5) * 0.04,
      z = (tileHash(i, 4, 5) - 0.5) * 0.13;
    const h = 0.075 + 0.05 * tileHash(i, 5, 5),
      lean = (tileHash(i, 6, 5) - 0.5) * 0.03;
    g.ribbon([[x, 0, z], [x + lean, h, z + lean * 0.5]], [0.017, 0.015], i * 1.1, 0xffffff, 0.8);
  }
  return g.build();
}

/** Biçilip yere yatırılmış bir sıra başak: saplar üst üste, başaklar biçilmiş yana bakar. */
export function swathRow() {
  const g = new Sprays();
  for (let i = 0; i < 20; i++) {
    const x = (i + 0.5) / 20 - 0.5,
      z = 0.06 + (tileHash(i, 7, 5) - 0.5) * 0.12,
      y = 0.008 + 0.035 * tileHash(i, 8, 5);
    const skew = (tileHash(i, 9, 5) - 0.5) * 0.24,
      length = 0.27 + 0.07 * tileHash(i, 10, 5);
    const ex = x + skew,
      ez = z - length;
    g.ribbon([[x, y, z], [ex, y + 0.016, ez]], [0.01, 0.007], 0, 0xf4dfa0, 0.8);
    g.ribbon([[ex, y + 0.014, ez + 0.02], [ex + skew * 0.12, y + 0.028, ez - 0.04], [ex + skew * 0.25, y + 0.014, ez - 0.12]], [0.008, 0.026, 0], 0, 0xfff2c4, 0.9);
  }
  return g.build();
}

export function greens(single = false) {
  const g = new Sprays();
  for (const x of single ? [0] : [-0.32, 0, 0.32])
    for (let i = 0; i < 14; i++) {
      const t = i / 14;
      g.leaf(x, 0.005, 0, i * 2.4, 0.17 - 0.117 * t, 0.065 + 0.136 * t, 0.066 - 0.026 * t, i % 2 ? 0xe5ffa1 : 0xf8ffcf);
    }
  return g.build();
}
