import { expect, it } from 'vitest';
import * as THREE from 'three';
import { TICKS_PER_MONTH } from '../src/data/calendar';
import { createBuilding } from '../src/sim/entities';
import { getMap, mapSize, tileIndex } from '../src/sim/map';
import { createInitialState } from '../src/sim/setup';
import { CellView, CulledInstances } from '../src/render/culled';
import { CropsView } from '../src/render/crops-view';
import { GroundWear } from '../src/render/ground-wear';
import { broadleafModels } from '../src/render/nature-models';
import { AnimalsView } from '../src/render/animals-view';
import { ANIMAL_KINDS, animalModels } from '../src/render/animal-models';

it('patika merkezlerini bağlar, değişmeyen dokuyu tekrar yüklemez, kaldırılan yolu siler', () => {
  const s = createInitialState(91);
  s.buildings = [];
  getMap(s);
  const w = new GroundWear(),
    n = mapSize(),
    tiles = new Uint8Array(n * n);
  tiles[tileIndex(10, 10)] = tiles[tileIndex(11, 10)] = 1;
  w.sync(s, tiles);
  const i = (10 * 8 + 4) * n * 8 + 11 * 8;
  expect(w.pixels[2 * i]).toBeGreaterThan(160);
  expect(w.pixels[2 * (i + n * 8 * 8)]).toBe(0);
  const version = w.texture.version;
  w.sync(s, tiles);
  expect(w.texture.version).toBe(version);
  s.layoutVersion++;
  tiles.fill(0);
  w.sync(s, tiles);
  expect(w.pixels[2 * i]).toBe(0);
  w.texture.dispose();
});

it('girintili tarlada ekim ve biçim yarım karo ilerler, geometri sabit kalır', () => {
  const s = createInitialState(31),
    map = getMap(s);
  s.buildings = [];
  const b = createBuilding(s, 'field', true, { x: 9, y: 10, rot: 0, w: 3, h: 2 });
  b.mask = [tileIndex(9, 10), tileIndex(9, 11), tileIndex(10, 11)];
  const cells = new CellView();
  cells.visible.fill(1);
  const sets: CulledInstances[] = [];
  const count = (g: CulledInstances) => (g.group.children[0] as THREE.InstancedMesh).count;
  const view = new CropsView(map, broadleafModels()[0]!, (geo, mat, shadow, cap) => {
    const batch = new CulledInstances(geo, mat, shadow, cap);
    sets.push(batch);
    return batch;
  });
  function frame() {
    const before = JSON.stringify(s);
    view.sync(s, 'high', false);
    for (const set of sets) set.apply(cells, false);
    expect(JSON.stringify(s)).toBe(before);
    return sets.map((g) => g.group.children[0] as THREE.InstancedMesh);
  }
  const base = frame().map((g) => g.geometry);
  b.field!.sownTiles = 1.5;
  s.tick = 11 * TICKS_PER_MONTH;
  const winter = frame();
  expect(count(view.shoots[1]!) + count(view.ears[1]!)).toBe(0);
  b.field!.stage = 'growing';
  s.tick = 0;
  const young = frame();
  expect(count(view.shoots[1]!)).toBe(3);
  const pos = new THREE.Matrix4();
  young[sets.indexOf(view.shoots[1]!)]!.getMatrixAt(2, pos);
  expect(pos.elements[12] + mapSize() / 2).toBeCloseTo(9.5, 1);
  expect(pos.elements[14] + mapSize() / 2).toBeCloseTo(11.25, 1);
  b.field!.stage = 'ripe';
  b.field!.sownTiles = 3;
  b.field!.harvestedTiles = 1;
  s.tick = 6 * TICKS_PER_MONTH;
  const ripe = frame();
  // Biçilen karoda anız, biçilmekte olanda tek tek saplar, sıradakinde dik başaklar.
  expect(count(view.stubble)).toBe(2);
  expect(count(view.ears[1]!)).toBe(2);
  expect(count(view.clumps)).toBe(16);
  ripe.forEach((m, k) => expect(m.geometry).toBe(base[k]));
  const orchard = createBuilding(s, 'orchard', true, { x: 20, y: 20, rot: 0 });
  orchard.stock = 1;
  const trees = () => {
    frame();
    return [view.bark, view.crowns, view.blooms, view.apples].map(count);
  };
  expect(trees()).toEqual([9, 9, 0, 9]);
  s.tick = 10 * TICKS_PER_MONTH;
  expect(trees()).toEqual([9, 0, 0, 0]);
  s.tick = TICKS_PER_MONTH;
  expect(trees()).toEqual([9, 9, 9, 0]);
  view.dispose();
  for (const mesh of ripe) {
    mesh.dispose();
    mesh.geometry.dispose();
  }
});

it('her türün baş ve kuyruk eklemleri ayrı, tüm örnekler sonlu', () => {
  const models = animalModels();
  for (const kind of ANIMAL_KINDS) {
    const m = models[kind];
    const joint = m.body.getAttribute('aJoint');
    expect(joint.count).toBe(m.body.getAttribute('position').count);
    const joints = new Set(Array.from({ length: joint.count }, (_, i) => joint.getZ(i)));
    expect(joints.has(1) && joints.has(-1)).toBe(true);
    expect(m.body.getAttribute('position').array.every(Number.isFinite)).toBe(true);
    m.body.dispose();
    m.leg.dispose();
  }
  models.fish.dispose();
});

it('otlak sürüsü, yaban ve balık hareketi kaydı değiştirmez, temizleme sahneyi boşaltır', () => {
  const s = createInitialState(81);
  const b = createBuilding(s, 'pasture', true, { x: 14, y: 20, rot: 0 });
  b.herd = { kind: 'sheep', animals: [{ id: 11, born: -99999, female: true }] };
  s.wildlife = { nextId: 3, fish: [{ id: 2, x: 11, y: 35, n: 10 }], herds: [{ kind: 'deer', id: 1, x: 45, y: 40, n: 8 }] };
  const view = new AnimalsView();
  const before = JSON.stringify(s);
  for (let i = 0; i < 90; i++) view.update(s, 0.1, 1);
  expect(JSON.stringify(s)).toBe(before);
  view.dispose();
  expect(view.group.children).toHaveLength(0);
});
