import * as THREE from 'three';
import type { Act } from '../sim/state';

// Darbe noktaları için tek sabit boyutlu tampon. Parçacık başına nesne oluşturulmaz.
const LIMIT = 192;
export class WorkDust {
  private readonly age = new Float32Array(LIMIT);
  private readonly pos = new THREE.BufferAttribute(new Float32Array(LIMIT * 3), 3);
  private readonly rgb = new THREE.BufferAttribute(new Float32Array(LIMIT * 3), 3);
  private readonly vel = new Float32Array(LIMIT * 3);
  private readonly color = new THREE.Color();
  private cursor = 0;
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.pos.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', this.rgb.setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({ vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: false });
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace(
        '#include <color_fragment>',
        '#include <color_fragment>\n diffuseColor.a *= 1.0-smoothstep(0.08,0.5,length(gl_PointCoord-0.5));',
      );
    };
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  burst(tip: THREE.Vector3, act: Act, n: number) {
    for (let k = 0; k < n; k++) {
      const i = this.cursor++ % LIMIT;
      this.age[i] = 0.24 + 0.04 * k;
      this.pos.setXYZ(i, tip.x, tip.y, tip.z);
      this.vel[i * 3] = Math.sin(i * 13) * 0.39;
      this.vel[i * 3 + 1] = 0.31 + 0.08 * k;
      this.vel[i * 3 + 2] = Math.cos(i * 41) * 0.39;
      this.color.setHex(act === 'mine' ? (k % 2 ? 0xffcc76 : 0xb2aaa0) : k % 2 ? 0xd1a269 : 0xffe5b1);
      this.rgb.setXYZ(i, this.color.r, this.color.g, this.color.b);
    }
  }

  update(dt: number, pixels: number, visible: boolean) {
    let any = false;
    for (let i = 0; i < LIMIT; i++) {
      if (visible && this.age[i]! > dt) {
        any = true;
        this.age[i]! -= dt;
        this.vel[i * 3 + 1]! -= dt * 3.1;
        this.pos.setXYZ(
          i,
          this.pos.getX(i) + dt * this.vel[i * 3]!,
          this.pos.getY(i) + dt * this.vel[i * 3 + 1]!,
          this.pos.getZ(i) + dt * this.vel[i * 3 + 2]!,
        );
      } else {
        this.age[i] = 0;
        this.pos.setY(i, -1000);
      }
    }
    this.points.visible = any;
    if (!any) return;
    this.points.material.size = Math.max(2, Math.min(9, pixels * 0.045));
    this.points.material.opacity = 0.76;
    this.pos.needsUpdate = this.rgb.needsUpdate = true;
  }
  dispose() {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}
