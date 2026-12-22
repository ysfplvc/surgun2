import * as THREE from 'three';
import { coloredMerge, GEO, lambert } from './kit';

/** Taçla aynı rüzgârda sallanır; yoksa meyve yapraktan ayrılıp havada durur. */
export const FRUIT_ON_TREE = lambert(0xffffff, { vertexColors: true, wind: { amp: 0.035, base: 0.5 } });

/** Taç yüzeyine dışarıdan ışın göndererek meyve ve çiçekleri gerçekten yaprağa oturtur. */
export function crownFruit(crown: THREE.BufferGeometry, count: number, size: number, colors: readonly number[], cluster = 1): THREE.BufferGeometry {
  crown.computeBoundingBox();
  const center = crown.boundingBox!.getCenter(new THREE.Vector3());
  const mesh = new THREE.Mesh(crown, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const dir = new THREE.Vector3(),
    from = new THREE.Vector3();
  const parts: Parameters<typeof coloredMerge>[0] = [];
  for (let i = 0; i < count; i++) {
    // Altın açıyla eşit dağılım; tepenin en üstü ve gölgede kalan alt yüz boş kalır.
    const y = 0.72 - 1.12 * ((i + 0.5) / count),
      a = i * 2.39996;
    for (let k = 0; k < cluster; k++) {
      const turn = a + (k - (cluster - 1) / 2) * 0.17;
      dir.set(Math.cos(turn) * Math.sqrt(1 - y * y), y + 0.06 * (k % 2), Math.sin(turn) * Math.sqrt(1 - y * y)).normalize();
      ray.set(from.copy(center).addScaledVector(dir, 4), dir.clone().negate());
      const hit = ray.intersectObject(mesh)[0];
      if (!hit) continue;
      const s = size * (0.9 + 0.2 * ((i * 7) % 5) * 0.25);
      // Merkezi yüzeyin biraz içinde: yarısı yaprağa gömülü.
      const p = hit.point.addScaledVector(dir, -s * 0.12);
      parts.push({ geo: GEO.ico, color: colors[(i + k) % colors.length]!, s: [s, s, s], p: [p.x, p.y - s / 2, p.z] });
    }
  }
  mesh.material.dispose();
  return coloredMerge(parts);
}
