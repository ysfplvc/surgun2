/**
 * Model vitrini (yalnızca geliştirme: http://localhost:5173/models.html).
 * Bir binanın modelini oyunla aynı ışıkta büyük gösterir; sürükleyerek döndürülür,
 * tekerlek/iki parmakla yakınlaştırılır. Üretim derlemesine girmez (vite yalnızca index.html'i derler).
 */
import * as THREE from 'three';
import { BUILDINGS, type BuildingType } from '../data/buildings';
import { createBuilding } from '../sim/entities';
import { generateMap } from '../sim/map';
import type { GameState } from '../sim/state';
import { previewModel } from '../render/buildings-view';
import { disposeGroup, shared } from '../render/kit';
import { broadleafModels, bushModels, coniferModels, flowerGeometry, hillConiferGeometry, NATURE, rockModels, stumpModels, tuftGeometry } from '../render/nature-models';
import { PALETTES } from '../render/terrain-view';
import { BRIDGE_MATERIAL, bridgeModels, bridgePieces } from '../render/bridge-models';
import type { SeasonId } from '../data/calendar';
import { citizenMaterial, citizenModels, CLOTH_COLORS, GREY_HAIR, HAIR_COLORS, LOOKS, type Look, type Role } from '../render/citizen-models';
import { CHILD_SCALE, CitizenRig, emitVillager, type Appearance, type PoseInput } from '../render/citizen-rig';
import type { Act, Carry } from '../sim/state';
import { animalModels, ANIMAL_KINDS, wildModels, type AnimalKind } from '../render/animal-models';
import { poseAnimal, stridePhase } from '../render/animals-view';

const view = document.getElementById('view')!;
const bar = document.getElementById('bar')!;
const info = document.getElementById('info')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
view.append(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc4e0f0);
scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x5a6a38, 1.2));
const sun = new THREE.DirectionalLight(0xffe6b8, 2.7);
sun.position.set(34, 46, 22);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 120 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun);

// Zemin: çimen ve karo çizgileri (binanın taban izi görünsün).
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x709c42 }));
ground.receiveShadow = true;
scene.add(ground);
const grid = new THREE.GridHelper(40, 40, 0x5a7d34, 0x5a7d34);
grid.position.y = 0.002;
(grid.material as THREE.Material).transparent = true;
(grid.material as THREE.Material).opacity = 0.35;
scene.add(grid);

// Boy ölçüsü: köylü kadar bir direk.
const person = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.55, 4, 8), new THREE.MeshLambertMaterial({ color: 0x8a5a3a }));
person.position.set(0, 0.4, 0);
person.castShadow = true;
scene.add(person);

const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 300);
let yaw = Math.PI / 4;
let elevation = Math.atan(1 / Math.SQRT2);
let viewH = 7;
let spin = true;

function resize(): void {
  const w = view.clientWidth;
  const h = view.clientHeight;
  renderer.setSize(w, h);
  const a = w / Math.max(1, h);
  camera.top = viewH / 2;
  camera.bottom = -viewH / 2;
  camera.left = (-viewH / 2) * a;
  camera.right = (viewH / 2) * a;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

const fakeState = { nextId: 1, buildings: [], layoutVersion: 0 } as unknown as GameState;
const map = generateMap(1);
let current: THREE.Group | null = null;
type Special = 'nature' | 'bridge' | 'citizens' | 'animals';
let currentType: BuildingType | Special = (new URLSearchParams(location.search).get('b') as BuildingType) ?? 'house';

function clear(): void {
  if (!current) return;
  scene.remove(current);
  if (currentType==='citizens') {
    const mats=new Set<THREE.MeshStandardMaterial>();
    current.traverse(o=>{if(o instanceof THREE.InstancedMesh) {o.dispose(); mats.add(o.material);}});
    for(const m of mats){m.map?.dispose();m.roughnessMap?.dispose();m.dispose();}
  }
  // Doğa vitrini nature-models geometrilerini kendisi üretir; malzemeler paylaşılır, atılmaz.
  if (currentType === 'nature' || currentType === 'bridge' || currentType === 'citizens' || currentType === 'animals') current.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  else disposeGroup(current);
  current = null;
  animate = null;
}

/** Canlandırılan vitrin (köylüler) her karede bunu çağırır. */
let animate: ((t: number) => void) | null = null;

function triCount(g: THREE.BufferGeometry): number {
  return Math.round(g.index ? g.index.count / 3 : g.getAttribute('position').count / 3);
}

/**
 * Doğa vitrini (?b=nature): nature-models.ts'teki bütün çeşitler yan yana.
 * Sıralar: iğne yapraklılar, geniş yapraklılar (fidan → genç → tam boy), tepe ağacı,
 * kütükler, kayalar, çalılar, ot ve çiçek. Mevsim düğmeleri renkleri oyundaki gibi boyar.
 */
function showNature(): void {
  clear();
  currentType = 'nature';
  const g = new THREE.Group();
  const lines: string[] = [];
  const place = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, z: number, k = 1, color?: THREE.Color) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0, z);
    mesh.scale.setScalar(k);
    mesh.castShadow = mesh.receiveShadow = true;
    if (color) {
      // Örnek rengini taklit et: tek örnekli InstancedMesh.
      const inst = new THREE.InstancedMesh(geo, mat, 1);
      inst.setMatrixAt(0, mesh.matrix.compose(mesh.position, mesh.quaternion, mesh.scale));
      inst.setColorAt(0, color);
      inst.castShadow = inst.receiveShadow = true;
      g.add(inst);
      return;
    }
    g.add(mesh);
  };
  const row = (z: number, label: string, models: { trunk: THREE.BufferGeometry; crown: THREE.BufferGeometry }[], crown: THREE.Material) => {
    models.forEach((md, v) => {
      [0.35, 0.65, 1].forEach((k, j) => {
        const x = -5 + v * 3.4 + j * 1.1;
        place(md.trunk, NATURE.bark, x, z, k);
        place(md.crown, crown, x, z, k);
      });
      lines.push(`${label} ${v + 1}: ${triCount(md.trunk) + triCount(md.crown)}`);
    });
  };
  row(-4, 'iğne', coniferModels(), NATURE.needles);
  row(-1.5, 'geniş', broadleafModels(), NATURE.leaves);
  const hill = hillConiferGeometry();
  place(hill, NATURE.needles, 5.5, -4);
  lines.push(`tepe: ${triCount(hill)}`);
  stumpModels().forEach((geo, v) => {
    place(geo, NATURE.stump, -5 + v * 0.8, 1);
    lines.push(`kütük ${v + 1}: ${triCount(geo)}`);
  });
  rockModels().forEach((geo, v) => {
    place(geo, NATURE.rock, -1.5 + v * 1.5, 1.2, 0.9);
    lines.push(`kaya ${v + 1}: ${triCount(geo)}`);
  });
  place(rockModels()[0]!, NATURE.rock, 4.5, 1.2, 0.9, new THREE.Color(0xa48a78));
  bushModels().forEach((geo, v) => {
    place(geo, NATURE.bush, -5 + v * 1.2, 3.5);
    lines.push(`çalı ${v + 1}: ${triCount(geo)}`);
  });
  const tuft = tuftGeometry();
  const flower = flowerGeometry();
  for (let i = 0; i < 12; i++) place(tuft, NATURE.tuft, 1 + (i % 4) * 0.35, 3.2 + Math.floor(i / 4) * 0.35, 0.8 + (i % 3) * 0.25);
  const fc = [0xf2e6a0, 0xe8a0b8, 0xffffff, 0xb8a0e8, 0xf0c060];
  for (let i = 0; i < 10; i++) place(flower, NATURE.flower, 3.2 + (i % 5) * 0.3, 3.4 + Math.floor(i / 5) * 0.3 + 0.06, 1, new THREE.Color(fc[i % 5]!));
  lines.push(`ot: ${triCount(tuft)} · çiçek: ${triCount(flower)}`);
  current = g;
  scene.add(g);
  person.position.set(-6.2, 0.4, 2.5);
  info.textContent = 'doğa · ' + lines.join(' · ');
  for (const b of bar.querySelectorAll('button')) b.classList.toggle('active', b.dataset.type === 'nature');
  history.replaceState(null, '', '?b=nature');
}

/**
 * Köprü vitrini (?b=bridge): 5 karo genişliğinde bir nehir (yükseklikler oyundaki gibi:
 * kara 0, su -0,14, yatak -0,55); solda düz köprü, sağda iki dönüşlü köprü.
 * Parçalar oyundakiyle aynı `bridgePieces` yerleşimiyle konur.
 */
function showBridge(): void {
  clear();
  currentType = 'bridge';
  const g = new THREE.Group();
  const RIVER = 5; // su karoları y = 0 … 4
  const land = new THREE.MeshLambertMaterial({ color: ground.material.color });
  for (const side of [-1, 1]) {
    const bank = new THREE.Mesh(new THREE.BoxGeometry(18, 1, 6), land);
    bank.position.set(0, -0.5, side * (RIVER / 2 + 3));
    bank.receiveShadow = true;
    g.add(bank);
  }
  const bed = new THREE.Mesh(new THREE.BoxGeometry(18, 0.1, RIVER), new THREE.MeshLambertMaterial({ color: 0x3f5a4e }));
  bed.position.set(0, -0.6, 0);
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(18, RIVER).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x4a86b0, transparent: true, opacity: 0.6 }),
  );
  water.position.y = -0.14;
  water.receiveShadow = true;
  g.add(bed, water);

  // Yol karoları: düz köprü (x = -5) ve iki dönüşlü köprü (0 → 2).
  const roads = new Set<string>();
  const add = (x: number, y: number) => roads.add(`${x},${y}`);
  for (let y = -1; y <= RIVER; y++) add(-5, y);
  for (let y = -1; y <= 2; y++) add(0, y);
  add(1, 2);
  for (let y = 2; y <= RIVER; y++) add(2, y);
  const isWater = (_x: number, y: number) => y >= 0 && y < RIVER;
  const tiles = [...roads].map((k) => k.split(',').map(Number) as [number, number]).filter(([x, y]) => isWater(x, y));
  const pieces = bridgePieces(tiles, (x, y) => roads.has(`${x},${y}`), isWater);
  const models = bridgeModels();
  for (const p of pieces) {
    const mesh = new THREE.Mesh(models[p.piece], BRIDGE_MATERIAL);
    mesh.position.set(p.x, 0, p.y - RIVER / 2);
    mesh.rotation.y = p.rotY;
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }
  // Yol karoları karada: açık toprak şerit.
  const dirt = new THREE.MeshLambertMaterial({ color: 0xa08660 });
  for (const k of roads) {
    const [x, y] = k.split(',').map(Number) as [number, number];
    if (isWater(x, y)) continue;
    const t = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dirt);
    t.position.set(x + 0.5, 0.005, y + 0.5 - RIVER / 2);
    t.receiveShadow = true;
    g.add(t);
  }
  current = g;
  scene.add(g);
  person.position.set(-4.5, 0.4, -0.5);
  const tri = (k: keyof typeof models) => `${k} ${triCount(models[k])}`;
  info.textContent = `köprü · ${tri('deck')} · ${tri('corner')} · ${tri('end')} · ${tri('pier')} üçgen`;
  for (const b of bar.querySelectorAll('button')) b.classList.toggle('active', b.dataset.type === 'bridge');
  history.replaceState(null, '', '?b=bridge');
}

/**
 * Köylü vitrini (?b=citizens): citizen-models.ts'teki şekiller, oyundaki hareket
 * koduyla (citizen-rig.ts) canlandırılır. Sıralar (arkadan öne):
 * 1) duran: erkek, kadın, oğlan, kız, yaşlı erkek, yaşlı kadın;
 * 2) aynı görünümler yürürken;
 * 3) iş başında: balta, çekiç, kürek, kazma, olta, orak;
 * 4) yük taşırken: kütük, yakacak, çuval, taş, kova, sepet, el arabası.
 * Sol üstte her parçanın ve bir köylünün toplam üçgen sayısı yazar.
 */
function showCitizens(): void {
  clear();
  currentType = 'citizens';
  const g = new THREE.Group();
  const md = citizenModels();
  const mat = citizenMaterial();
  const meshes = new Map<THREE.BufferGeometry, { mesh: THREE.InstancedMesh; n: number }>();
  const part = (geo: THREE.BufferGeometry) => {
    let e = meshes.get(geo);
    if (!e) {
      const mesh = new THREE.InstancedMesh(geo, mat, 64);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      mesh.setColorAt(0, new THREE.Color(0xffffff));
      g.add(mesh);
      e = { mesh, n: 0 };
      meshes.set(geo, e);
    }
    return e;
  };
  const color = new THREE.Color();
  const put = (geo: THREE.BufferGeometry, m: THREE.Matrix4, c = 0xffffff) => {
    const e = part(geo);
    e.mesh.setMatrixAt(e.n, m);
    e.mesh.setColorAt(e.n, color.setHex(c));
    e.n++;
  };
  const appearance = (look: Look, i: number): Appearance => {
    const female = look === 'woman' || look === 'girl' || look === 'oldWoman';
    const torso = female ? 'female' : 'male';
    const child = look === 'boy' || look === 'girl';
    const elder = look === 'oldMan' || look === 'oldWoman';
    return {
      look,
      torso,
      scale: child ? CHILD_SCALE : 1,
      cloth: CLOTH_COLORS[torso][i % 6]!,
      hair: elder ? GREY_HAIR[i % 3]! : HAIR_COLORS[i % 5]!,
      elder,
      child,
    };
  };
  type Sample = { base: THREE.Matrix4; app: Appearance; pose: PoseInput };
  const samples: Sample[] = [];
  function sample(x: number, z: number, app: Appearance, walking: boolean, role?: Role,
    act: Act | null = null, carry: Carry | null = null, barrow = false) {
    const base = new THREE.Matrix4().makeScale(app.scale, app.scale, app.scale).setPosition(x, 0, z);
    const pose = { walking, role, act, carry, barrow, step: 0, work: 0, harvest: act === 'gather' };
    samples.push({ base, app, pose });
  }
  const walkers: (Role | undefined)[] = ['hunter', 'trader', undefined, undefined, 'cleric', 'farmer'];
  LOOKS.forEach((look, i) => {
    sample(-3 + i * 1.2, -2.4, appearance(look, i), false);
    sample(-3 + i * 1.2, -1.1, appearance(look, i + 2), true, walkers[i]);
  });
  const roles: (Role | undefined)[] = ['forester', 'builder', 'farmer', 'miner', undefined, 'farmer'];
  (['chop', 'hammer', 'dig', 'mine', 'fish', 'gather'] as Act[]).forEach((act, i) => {
    sample(-3 + i * 1.2, 0.4, appearance(i % 2 ? 'woman' : 'man', i), false, roles[i], act);
  });
  sample(4.2, 0.4, appearance('oldMan', 3), false, 'smith', 'hammer');
  (['log', 'bundle', 'sack', 'stone', 'bucket', 'basket'] as Carry[]).forEach((carry, i) => {
    sample(-3 + i * 1.2, 1.8, appearance(i % 2 ? 'woman' : 'man', i + 3), true, undefined, null, carry);
  });
  sample(4.2, 1.8, appearance('man', 1), true, undefined, null, 'sack', true);

  const rig = new CitizenRig();
  animate = (t: number) => {
    for (const e of meshes.values()) e.n = 0;
    for (const sm of samples) {
      sm.pose.step = sm.pose.walking ? t * 6.5 : 0;
      sm.pose.work = t;
      rig.pose(sm.base, sm.app, sm.pose);
      emitVillager(md, rig, sm.app, sm.pose, put, 2);
    }
    for (const e of meshes.values()) {
      e.mesh.count = e.n;
      e.mesh.instanceMatrix.needsUpdate = true;
      if (e.mesh.instanceColor) e.mesh.instanceColor.needsUpdate = true;
    }
  };
  animate(0);
  current = g;
  scene.add(g);
  person.position.set(-4.4, 0.4, -2.4);
  const tri = triCount;
  const body = (look: Look) => {
    const torso = look === 'woman' || look === 'girl' || look === 'oldWoman' ? 'female' : 'male';
    const legs = torso === 'female' ? tri(md.skirt) + 2 * tri(md.gaiter) : 2 * (tri(md.leg) + tri(md.shin));
    return tri(md.torso[torso]) + legs + tri(md.head[look]) + tri(md.neck) + 2 * (tri(md.arm) + tri(md.forearm) + tri(md.hand) + tri(md.boot));
  };
  const tools = (Object.keys(md.tools) as Act[]).map((k) => `${k} ${tri(md.tools[k])}`).join(', ');
  const carries = (Object.keys(md.carries) as Carry[]).map((k) => `${k} ${tri(md.carries[k])}`).join(', ');
  info.textContent =
    `köylüler · bir köylü (gövde+baş+2 kol+2 bacak): ${LOOKS.map((l) => `${l} ${body(l)}`).join(', ')} · ` +
    `aletler: ${tools} · yükler: ${carries} · el arabası ${tri(md.barrow) + tri(md.barrowLoad)} üçgen`;
  for (const b of bar.querySelectorAll('button')) b.classList.toggle('active', b.dataset.type === 'citizens');
  history.replaceState(null, '', '?b=citizens');
}

/**
 * Hayvan vitrini (?b=animals): animal-models.ts'teki şekiller, oyundaki hareket koduyla
 * (animals-view.ts `poseAnimal`). Sıralar (arkadan öne): evcil hayvanlar durarak,
 * aynıları yürürken; yabani hayvanlar durarak ve yürürken, sıçrayan balık;
 * harita nesneleri (böğürtlen çalısı, elma ağacı, mantar, şifalı ot).
 */
function showAnimals(): void {
  clear();
  currentType = 'animals';
  const g = new THREE.Group();
  const am = animalModels();
  const wm = wildModels();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const mesh = (geo: THREE.BufferGeometry, m: THREE.Material = mat) => {
    const x = new THREE.Mesh(geo, m);
    x.castShadow = x.receiveShadow = true;
    x.matrixAutoUpdate = false;
    g.add(x);
    return x;
  };
  type Sample = { kind: AnimalKind; x: number; z: number; walk: boolean; body: THREE.Mesh; legs: THREE.Mesh[] };
  const samples: Sample[] = [];
  const add = (kind: AnimalKind, x: number, z: number, walk: boolean) => {
    const md = am[kind];
    samples.push({ kind, x, z, walk, body: mesh(md.body), legs: md.hips.map(() => mesh(md.leg)) });
  };
  (['sheep', 'cow', 'pig', 'chicken'] as AnimalKind[]).forEach((k, i) => {
    add(k, -3 + i * 1.6, -2.6, false);
    add(k, -3 + i * 1.6, -1.4, true);
  });
  (['deer', 'boar', 'rabbit'] as AnimalKind[]).forEach((k, i) => {
    add(k, -3 + i * 1.6, 0, false);
    add(k, -3 + i * 1.6 + 0.8, 0.9, true);
  });
  // Sıçrayan balık: kavsin üç anı.
  [0.2, 0.5, 0.8].forEach((t, i) => {
    const f = mesh(am.fish);
    f.matrix.compose(
      new THREE.Vector3(2.2 + t * 0.7, -0.05 + Math.sin(t * Math.PI) * 0.45, 0.3),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, (0.5 - t) * 2.2)),
      new THREE.Vector3(1, 1, 1),
    );
    void i;
  });
  // Harita nesneleri: oyundaki gibi çalı ve ağaç doğa modellerinden, üstlerine meyve.
  const fruit = new THREE.MeshLambertMaterial({ vertexColors: true });
  const place = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, k = 1) => {
    const o = mesh(geo, m);
    o.matrix.compose(new THREE.Vector3(x, 0, 2.4), new THREE.Quaternion(), new THREE.Vector3(k, k, k));
  };
  place(bushModels()[2]!, NATURE.bush, -3);
  place(wm.berries, fruit, -3);
  const tree = broadleafModels()[0]!;
  place(tree.trunk, NATURE.bark, -1.2, 0.75);
  place(tree.crown, NATURE.leaves, -1.2, 0.75);
  place(wm.apples, fruit, -1.2, 0.75);
  place(wm.mushrooms, fruit, 0.6);
  place(wm.herbs, fruit, 1.8);
  place(rockModels()[0]!, NATURE.rock, 3.2, 0.6);

  const base = new THREE.Matrix4();
  const body = new THREE.Matrix4();
  const legs = [0, 1, 2, 3].map(() => new THREE.Matrix4());
  const q = new THREE.Quaternion();
  animate = (t: number) => {
    for (const s of samples) {
      const md = am[s.kind];
      base.compose(new THREE.Vector3(s.x, 0.02, s.z), q, new THREE.Vector3(1, 1, 1));
      const speed = s.kind === 'chicken' ? 0.7 : s.kind === 'rabbit' ? 1.1 : s.kind === 'deer' ? 0.6 : 0.4;
      poseAnimal(s.kind, md, base, stridePhase(s.kind, md, t * speed), s.walk, body, legs);
      s.body.matrix.copy(body);
      s.legs.forEach((l, i) => l.matrix.copy(legs[i]!));
    }
  };
  animate(0);
  current = g;
  scene.add(g);
  person.position.set(-4.4, 0.4, -2.6);
  const tri = triCount;
  const animals = ANIMAL_KINDS.map((k) => `${k} ${tri(am[k].body) + am[k].hips.length * tri(am[k].leg)}`).join(', ');
  info.textContent =
    `hayvanlar · ${animals}, fish ${tri(am.fish)} · nesneler: berries ${tri(wm.berries)}, apples ${tri(wm.apples)}, ` +
    `mushrooms ${tri(wm.mushrooms)}, herbs ${tri(wm.herbs)} üçgen`;
  for (const b of bar.querySelectorAll('button')) b.classList.toggle('active', b.dataset.type === 'animals');
  history.replaceState(null, '', '?b=animals');
}

/** Doğa malzemelerini bir mevsimin renklerine boyar (kış: kar). */
function season(id: SeasonId): void {
  const p = PALETTES[id];
  NATURE.leaves.color.setHex(p.leaves);
  NATURE.needles.color.setHex(p.needles);
  NATURE.tuft.color.setHex(p.tuft);
  NATURE.bush.color.setHex(p.tuft).lerp(new THREE.Color(p.leaves), 0.5);
  ground.material.color.setHex(p.grass);
  scene.background = new THREE.Color(p.sky);
  shared.snow.value = id === 'winter' ? 0.8 : 0;
}

function show(type: BuildingType | Special): void {
  ground.visible = type !== 'bridge';
  if (type === 'citizens') return showCitizens();
  if (type === 'animals') return showAnimals();
  if (type === 'bridge') return showBridge();
  if (type === 'nature') return showNature();
  if (!(type in BUILDINGS)) type = 'house';
  clear();
  currentType = type;
  const bd = createBuilding(fakeState, type, true, { x: 40, y: 40, rot: 0 });
  current = previewModel(bd, map);
  scene.add(current);
  const s = BUILDINGS[type].size;
  person.position.set(s.w / 2 + 0.4, 0.4, -s.h / 2 + 0.2);
  let tris = 0;
  let calls = 0;
  current.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      calls++;
      tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.getAttribute('position').count / 3;
    }
  });
  info.textContent = `${type} · ${s.w}×${s.h} karo · ${calls} çizim · ${Math.round(tris)} üçgen`;
  for (const b of bar.querySelectorAll('button')) b.classList.toggle('active', b.dataset.type === type);
  history.replaceState(null, '', `?b=${type}`);
}

const spinBtn = document.createElement('button');
spinBtn.textContent = '⟳ dönüş';
spinBtn.onclick = () => {
  spin = !spin;
  spinBtn.classList.toggle('active', spin);
};
spinBtn.classList.add('active');
bar.append(spinBtn);
const natureBtn = document.createElement('button');
natureBtn.textContent = '🌲 doğa';
natureBtn.dataset.type = 'nature';
natureBtn.onclick = () => show('nature');
bar.append(natureBtn);
const bridgeBtn = document.createElement('button');
bridgeBtn.textContent = '🌉 köprü';
bridgeBtn.dataset.type = 'bridge';
bridgeBtn.onclick = () => show('bridge');
bar.append(bridgeBtn);
const citizensBtn = document.createElement('button');
citizensBtn.textContent = '🧑‍🌾 köylüler';
citizensBtn.dataset.type = 'citizens';
citizensBtn.onclick = () => show('citizens');
bar.append(citizensBtn);
const animalsBtn = document.createElement('button');
animalsBtn.textContent = '🐑 hayvanlar';
animalsBtn.dataset.type = 'animals';
animalsBtn.onclick = () => show('animals');
bar.append(animalsBtn);
for (const id of ['spring', 'summer', 'autumn', 'winter'] as SeasonId[]) {
  const b = document.createElement('button');
  b.textContent = { spring: 'ilkbahar', summer: 'yaz', autumn: 'sonbahar', winter: 'kış' }[id];
  b.onclick = () => season(id);
  bar.append(b);
}
for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
  if (type === 'field' || type === 'pasture' || type === 'orchard') continue;
  const b = document.createElement('button');
  b.textContent = type;
  b.dataset.type = type;
  b.onclick = () => show(type);
  bar.append(b);
}

// Sürükle: döndür (yatay) ve eğ (dikey); tekerlek: yakınlaştır.
let drag: { x: number; y: number } | null = null;
renderer.domElement.addEventListener('pointerdown', (e) => {
  drag = { x: e.clientX, y: e.clientY };
  spin = false;
  spinBtn.classList.remove('active');
});
window.addEventListener('pointerup', () => (drag = null));
window.addEventListener('pointermove', (e) => {
  if (!drag) return;
  yaw -= (e.clientX - drag.x) * 0.01;
  elevation = THREE.MathUtils.clamp(elevation + (e.clientY - drag.y) * 0.006, 0.15, 1.45);
  drag = { x: e.clientX, y: e.clientY };
});
renderer.domElement.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    viewH = THREE.MathUtils.clamp(viewH * Math.exp(e.deltaY * 0.001), 2, 30);
    resize();
  },
  { passive: false },
);

let last = performance.now();
let clock = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (spin) yaw += dt * 0.35;
  clock += dt;
  animate?.(clock);
  const d = 60;
  camera.position.set(Math.sin(yaw) * Math.cos(elevation) * d, 0.8 + Math.sin(elevation) * d, Math.cos(yaw) * Math.cos(elevation) * d);
  camera.lookAt(0, 0.8, 0);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

resize();
show(currentType);
requestAnimationFrame(frame);

season('spring');

/** Konsoldan açı ayarı: viewer.set(yawDerece, eğimDerece, görünenYükseklik). */
(window as unknown as { viewer: unknown }).viewer = {
  /** Bina düğmelerini gizler/gösterir (ekran görüntüsü için). */
  bar(on: boolean): void {
    bar.style.display = on ? '' : 'none';
  },
  show,
  /** Mevsim: viewer.season('autumn'). */
  season,
  set(yawDeg: number, elevDeg: number, h = viewH): void {
    spin = false;
    spinBtn.classList.remove('active');
    yaw = (yawDeg * Math.PI) / 180;
    elevation = (elevDeg * Math.PI) / 180;
    viewH = h;
    resize();
  },
};
