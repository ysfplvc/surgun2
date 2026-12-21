import * as THREE from 'three';
import { surfaceMaps } from './materials';

// Baş ve kuyruk, model uzayında boyun ve sağrı etrafında döner. Aynı
// dönüşü normal ve gölge geçişinde de kullanmak için tek gölgelendirici.
export function articulated<T extends THREE.Material>(mat: T): T {
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      `
      attribute vec3 aJoint;
      attribute vec4 aMotion;
      mat3 bend(){
        if(aJoint.z==0.0)return mat3(1.0);
        float pitch=aJoint.z>0.0?aMotion.x:0.11*sin(aMotion.z*3.);
        float turn=aJoint.z>0.0?aMotion.y:aMotion.z;
        float c=cos(pitch),d=sin(pitch),u=cos(turn),v=sin(turn);
        return mat3(u,0.,-v,0.,1.,0.,v,0.,u)*mat3(c,d,0.,-d,c,0.,0.,0.,1.);
      }
    ` +
      s.vertexShader
        .replace('void main() {', 'void main() {\nmat3 jointRotation=bend();')
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
      objectNormal=jointRotation*objectNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      vec3 pivot=vec3(aJoint.xy,0.);
      transformed=pivot+jointRotation*(transformed-pivot);
      if(aJoint.z>1.5 && aMotion.w<.5) transformed=pivot;`,
        );
  };
  mat.customProgramCacheKey = () => 'animal-joints-v1';
  return mat;
}
export function coat(kind: 'fur' | 'fleece' | 'feather') {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  if (typeof document !== 'undefined') {
    const maps = surfaceMaps(kind);
    mat.map = maps.albedo;
    mat.bumpMap = mat.roughnessMap = maps.relief;
    mat.bumpScale = kind === 'fleece' ? 0.003 : 0.0011;
  }
  return articulated(mat);
}
