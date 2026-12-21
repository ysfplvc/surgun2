import * as THREE from 'three';
import { shared } from './materials';

// Bir nokta bir toz tanesi. Yerleşim değişince konumu, GPU'da rüzgârla salınımı güncellenir.
export class Pollen {
  private readonly position = new THREE.BufferAttribute(new Float32Array(3 * 4096), 3);
  private readonly geometry = new THREE.BufferGeometry();
  private readonly material = new THREE.PointsMaterial({
    color: 0xffedaa,
    size: 2.9,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    sizeAttenuation: false,
  });
  readonly points = new THREE.Points(this.geometry, this.material);
  private count = 0;
  constructor() {
    this.points.frustumCulled = false;
    this.geometry.setAttribute('position', this.position);
    this.material.onBeforeCompile = (s) => {
      s.uniforms.uTime = shared.time;
      s.vertexShader =
        'uniform float uTime; varying float vLight;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        float a=uTime*.92+position.x*11.0+position.z;
        vLight=smoothstep(-.4,.83,sin(a*.72));
        transformed+=vec3(.22*sin(a*.53),.13*cos(a),.19*cos(.49*a));`,
        );
      s.fragmentShader =
        'varying float vLight;\n' +
        s.fragmentShader.replace(
          '#include <color_fragment>',
          `#include <color_fragment>
        diffuseColor.a*=vLight*(1.-smoothstep(.12,.5,length(gl_PointCoord-.5)));`,
        );
    };
  }
  reset() {
    this.count = 0;
  }
  add(x: number, y: number, z: number) {
    if (this.count < this.position.count) this.position.setXYZ(this.count++, x, y, z);
  }
  finish() {
    this.geometry.setDrawRange(0, this.count);
    this.position.needsUpdate = true;
  }
  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
