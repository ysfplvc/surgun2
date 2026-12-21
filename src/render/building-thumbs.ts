import * as THREE from 'three';
import { type BuildingType } from '../data/buildings';
import { TERRAIN } from '../data/map';
import { createBuilding } from '../sim/entities';
import { mapSize, tileIndex, type WorldMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { previewModel } from './buildings-view';
import { disposeGroup } from './kit';

const SIZE = 128;
const cache = new Map<BuildingType, string>();

let renderer: THREE.WebGLRenderer | null = null;
let scene: THREE.Scene | null = null;
let camera: THREE.OrthographicCamera | null = null;
let stubMap: WorldMap | null = null;
let unavailable = false;

function ensureContext(): boolean {
  if (unavailable) return false;
  if (renderer && scene && camera && stubMap) return true;
  if (typeof document === 'undefined') {
    unavailable = true;
    return false;
  }
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(SIZE, SIZE, false);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.setClearColor(0x000000, 0);

    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf6f0de, 0x6b5a3c, 1.35));
    const sun = new THREE.DirectionalLight(0xffe8bd, 2.5);
    sun.position.set(16, 24, 14);
    scene.add(sun);

    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);

    // İskele gibi kıyı binaları (+z yönüne baksın diye) minimal harita örneği.
    const s = mapSize();
    const terrain = new Uint8Array(s * s);
    for (let x = 36; x < 48; x++) {
      for (let y = 42; y < 48; y++) terrain[tileIndex(x, y)] = TERRAIN.water;
    }
    stubMap = { terrain } as unknown as WorldMap;
    return true;
  } catch {
    unavailable = true;
    return false;
  }
}

/**
 * Bir binanın 3D modelinden şeffaf arka planlı izometrik küçük resim (data URL) üretir.
 * İlk çağrıda render alınır, sonraki çağrılarda önbellekten döner.
 */
export function buildingThumb(type: BuildingType): string | null {
  const hit = cache.get(type);
  if (hit) return hit;
  if (!ensureContext() || !renderer || !scene || !camera || !stubMap) return null;

  const fakeState = { nextId: 1, buildings: [], layoutVersion: 0 } as unknown as GameState;
  const bd = createBuilding(fakeState, type, true, { x: 40, y: 40, rot: 0 });
  if (bd.field) {
    bd.field.stage = 'ripe';
    bd.field.sownTiles = bd.w * bd.h;
    bd.field.harvestedTiles = 0;
  }
  if (type === 'orchard') bd.stock = 1;

  const model = previewModel(bd, stubMap);
  scene.add(model);

  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());

  // İzometrik bakış açısı
  const dir = new THREE.Vector3(1, 0.88, 1).normalize();
  camera.position.copy(center).addScaledVector(dir, 24);
  camera.lookAt(center);
  camera.updateMatrixWorld(true);

  // 8 köşeyi kamera uzayına izdüşürerek tüm binaları (kuyudan manastıra) kareye tam oturt.
  const inv = camera.matrixWorldInverse;
  const corner = new THREE.Vector3();
  let maxX = 0.5;
  let maxY = 0.5;
  for (const x of [box.min.x, box.max.x]) {
    for (const y of [box.min.y, box.max.y]) {
      for (const z of [box.min.z, box.max.z]) {
        corner.set(x, y, z).applyMatrix4(inv);
        maxX = Math.max(maxX, Math.abs(corner.x));
        maxY = Math.max(maxY, Math.abs(corner.y));
      }
    }
  }
  const half = Math.max(maxX, maxY) * 1.14;
  camera.left = -half;
  camera.right = half;
  camera.top = half;
  camera.bottom = -half;
  camera.updateProjectionMatrix();

  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');

  scene.remove(model);
  disposeGroup(model);
  cache.set(type, url);
  return url;
}