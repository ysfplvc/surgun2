import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { BUILDINGS, type BuildingType } from '../src/data/buildings';
import { BuildingsView, previewModel } from '../src/render/buildings-view';
import { disposeGroup } from '../src/render/kit';
import { SURFACE, VERTEX_COLOR_MATERIAL } from '../src/render/materials';
import { createBuilding } from '../src/sim/entities';
import { getMap, tileIndex } from '../src/sim/map';
import { createInitialState } from '../src/sim/setup';
import { upgradeWork } from '../src/sim/systems/construction';

function fixture() {
  const state = createInitialState(17);
  state.buildings.length = 0;
  const map = getMap(state);
  const view = new BuildingsView(map);
  function frame(n = 1) {
    for (let i = 0; i < n; i++) {
      view.sync(state);
      view.animate(0.05, 1);
    }
  }
  const group = (id: number) => view.group.children.find(o => o.userData.buildingId === id)!;
  const kit = (id: number) => group(id).getObjectByName('construction-site') as THREE.Mesh;
  const model = (id: number) => group(id).children[0]!.children[0] as THREE.Mesh;
  return { state, map, view, frame, group, kit, model };
}

describe('Şantiye görselleri', () => {
  it('evin gerçek köşelerini ve kar maskesini korur, sıva ve sazı alttan yukarı açar', () => {
    const { state, map, view, frame, model, group } = fixture();
    const house = createBuilding(state, 'house', false, { x: 12, y: 10, rot: 1 });
    frame();
    const mesh = model(house.id);
    const ref = previewModel({ ...house, complete: true }, map);
    const normal = (ref.children[0] as THREE.Mesh).geometry;
    for (const name of ['position', 'normal', 'aSnow', 'aSurface', 'color']) {
      expect(mesh.geometry.getAttribute(name).array).toStrictEqual(normal.getAttribute(name).array);
    }
    const timings = mesh.geometry.getAttribute('aBuild');
    const surface = mesh.geometry.getAttribute('aSurface');
    const position = mesh.geometry.getAttribute('position');
    for (const [kind, start, end] of [[SURFACE.plaster, 0.65, 0.85], [SURFACE.thatch, 0.85, 0.96]] as const) {
      let min = Infinity, max = -Infinity, slope = false;
      for (let i = 0; i < timings.count; i++) {
        if (surface.getX(i) !== kind) continue;
        min = Math.min(min, timings.getX(i));
        max = Math.max(max, timings.getX(i));
        if (i % 3 && position.getY(i) > position.getY(i - 1) && timings.getX(i) > timings.getX(i - 1)) slope = true;
      }
      expect(slope).toBe(true);
      expect(min).toBeCloseTo(start, 2);
      expect(max).toBeCloseTo(end, 1);
    }
    for (const progress of [0, 0.23, 0.6, 0.75, 0.91, 0.99]) {
      house.buildProgress = BUILDINGS.house.buildWork * progress;
      frame(30);
      expect(model(house.id)).toBe(mesh);
      group(house.id).traverse(o => expect(o.scale.y).toBe(1));
    }
    expect(house.delivered).toBeUndefined();
    expect(view.smokeSources(state)).toHaveLength(0);
    expect(mesh.customDepthMaterial).toBeDefined();
    view.dispose();
    disposeGroup(ref);
  });

  it('teslimat ve seçim her şantiyede bağımsızdır, ortak geometri son yıkımda bırakılır', () => {
    const { state, view, frame, kit, model, group } = fixture();
    const sites = Array.from({ length: 12 }, (_, i) => createBuilding(state, 'house', false, { x: 5 * i, y: 8, rot: 0 }));
    const a = sites[0]!, b = sites[1]!;
    a.delivered = {};
    b.delivered = { logs: 20 };
    view.select(a.id);
    frame();
    const shared = kit(a.id).geometry;
    expect(new Set(sites.map(s => kit(s.id).geometry)).size).toBe(1);
    const dispose = vi.spyOn(shared, 'dispose');
    const release = vi.spyOn(model(a.id).customDepthMaterial!, 'dispose');
    expect(view.group.children.find(o => o instanceof THREE.LineLoop)?.visible).toBe(true);
    // +x/+z köşesindeki kütük yığınının üzerinden aşağıya bak.
    const height = (id: number) => {
      const g = group(id);
      g.updateMatrixWorld(true);
      const origin = g.position.clone().add(new THREE.Vector3(1.08, 4, 0.775));
      return new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(g)[0]!.point.y;
    };
    expect(height(a.id)).toBeLessThan(0.05);
    expect(height(b.id)).toBeGreaterThan(0.3);
    a.delivered.logs = 2;
    frame();
    expect(height(a.id)).toBeGreaterThan(0.1);
    expect(height(a.id)).toBeLessThan(height(b.id));
    state.buildings.shift();
    frame();
    expect(release).toHaveBeenCalledTimes(1);
    expect(dispose).not.toHaveBeenCalled();
    view.dispose();
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('günlük iş son aşamayı atlasa da iskeleyi kademeli söker, yükseltmede ev oturulur kalır', () => {
    const { state, view, frame, kit, model } = fixture();
    const house = createBuilding(state, 'house', false);
    house.buildProgress = BUILDINGS.house.buildWork * 0.88;
    frame();
    const old = kit(house.id);
    const release = vi.spyOn(old.material as THREE.Material, 'dispose');
    house.complete = true;
    house.buildProgress = BUILDINGS.house.buildWork;
    frame();
    expect(kit(house.id)).toBe(old);
    frame(7);
    expect(kit(house.id)).toBe(old);
    frame(18);
    expect(kit(house.id)).toBeUndefined();
    expect(release).toHaveBeenCalledTimes(1);
    expect(model(house.id).material).toBe(VERTEX_COLOR_MATERIAL);
    house.upgrade = { to: 'stone_house', progress: 0 };
    house.upgrade.progress = upgradeWork(house) * 0.71;
    frame();
    expect(kit(house.id)).toBeDefined();
    expect(model(house.id).material).toBe(VERTEX_COLOR_MATERIAL);
    expect(view.smokeSources(state)).toHaveLength(1);
    expect(view.lights.length).toBeGreaterThan(0);
    house.type = 'stone_house';
    house.upgrade = null;
    frame(45);
    expect(kit(house.id)).toBeUndefined();
    expect(view.smokeSources(state)[0]?.type).toBe('stone_house');
    view.dispose();
  });

  it('kalite düşürülünce küçük parçaları azaltır, modüler tarla boşluğunu kapatmaz', () => {
    const { state, frame, kit, view, group } = fixture();
    const house = createBuilding(state, 'house', false);
    const field = createBuilding(state, 'field', false, { x: 10, y: 10, w: 2, h: 2, rot: 0 });
    field.mask = [tileIndex(10, 10), tileIndex(11, 10), tileIndex(10, 11)];
    frame();
    const full = kit(house.id).geometry.getAttribute('position').count;
    view.setQuality('low');
    frame();
    expect(kit(house.id).geometry.getAttribute('position').count).toBeLessThan(full);
    const fieldGroup = group(field.id);
    fieldGroup.updateMatrixWorld(true);
    const origin = fieldGroup.position.clone().add(new THREE.Vector3(0.5, 5, 0.5));
    expect(new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0)).intersectObject(fieldGroup)).toHaveLength(0);
    view.dispose();
  });

  it('her yapı tipinin geçerli bir başlangıç ve bitiş eşiği vardır', () => {
    const { state, frame, view, kit, model } = fixture();
    for (const type of Object.keys(BUILDINGS) as BuildingType[]) {
      if (BUILDINGS[type].buildWork) createBuilding(state, type, false, { x: 8, y: 10, rot: 0 });
    }
    frame();
    for (const b of state.buildings) {
      for (const mesh of [kit(b.id), model(b.id)]) {
        const times = mesh.geometry.getAttribute('aBuild');
        let valid = true;
        for (let i = 0; i < times.count; i++) {
          valid &&= times.getX(i) >= 0 && times.getX(i) < times.getY(i) && times.getX(i) < 1;
        }
        expect(valid, b.type).toBe(true);
      }
    }
    view.dispose();
  });
});
