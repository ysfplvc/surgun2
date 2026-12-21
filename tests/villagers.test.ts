import * as THREE from 'three';
import { expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { BuildingsView } from '../src/render/buildings-view';
import { RIG } from '../src/render/citizen-models';
import { appearanceOf, CitizenRig } from '../src/render/citizen-rig';
import { CitizensView } from '../src/render/citizens-view';
import { WorkRoute } from '../src/render/work-route';
import { createBuilding } from '../src/sim/entities';
import { getMap } from '../src/sim/map';
import { buildingRect, layoutGrids } from '../src/sim/placement';
import { createInitialState } from '../src/sim/setup';
import type { AgentLeg } from '../src/sim/state';

function task(id: number, x: number, y: number): AgentLeg {
  return { kind: 'site', act: 'hammer', to: { x, y, b: id }, stay: 120, place: id, carry: null, hide: false };
}

it.each([0, 1] as const)('işçi iskelenin dibinde içeri döner, yığın ve merdivene uğrar (yön %i)', (rot) => {
  const state = createInitialState(17);
  const map = getMap(state);
  const house = createBuilding(state, 'house', false, { x: 20, y: 22, rot });
  house.buildProgress = BUILDINGS.house.buildWork * 0.7;
  const view = new BuildingsView(map);
  view.sync(state);
  const site = view.siteAt(house.id)!;
  const rect = buildingRect(house);
  const front = rect.y + rect.h - 0.12;
  const leg = task(house.id, rect.x + rect.w - 1, rect.y + rect.h);
  const route = new WorkRoute();
  const grids = layoutGrids(state);
  route.reset(state, map, grids, house, leg, 3, rect.x + rect.w - 0.5, front + 0.32, site, false, false);
  expect(route.target.z - front).toBeCloseTo(0.245);
  expect(Math.sin(route.target.heading)).toBeGreaterThan(0.95);
  const start = route.target;
  route.advance(0);
  expect(route.target).toBe(start);
  let ladder = false,
    pile = false,
    back = false;
  for (let i = 0; i < 22; i++) {
    route.advance(2);
    const p = route.target;
    ladder ||= p.climb && p.y === site.deck;
    pile ||= p.pile;
    back ||= p.z < rect.y && Math.sin(p.heading) < -0.95;
  }
  expect(ladder && pile && back).toBe(true);
  house.complete = true;
  route.reset(state, map, grids, house, leg, 3, start.x, start.z, site, false, false);
  expect(route.valid).toBe(false);
  view.dispose();
});

it('çiftçi tarlanın dışına çıkmadan sıralar arasında gidip gelir', () => {
  const s = createInitialState(3);
  const b = createBuilding(s, 'field', true, { x: 22, y: 20, rot: 0, w: 5, h: 3 });
  const route = new WorkRoute();
  const leg = task(b.id, b.x, b.y);
  leg.kind = 'work';
  leg.act = 'dig';
  route.reset(s, getMap(s), layoutGrids(s), b, leg, 6, 22, 20, undefined, false, false);
  const rows = new Set<number>();
  for (let i = 0; i < 24; i++) {
    const { x, z } = route.target;
    rows.add(z);
    expect(x > 22 && x < 27 && z > 20 && z < 23).toBe(true);
    route.advance(1);
  }
  expect(rows.size).toBe(6);
});

it('yürüme ve darbe boyunca kemik boyları sabit, sap elin içinde kalır', () => {
  const s = createInitialState(3);
  const rig = new CitizenRig();
  const app = appearanceOf(s, s.citizens[0]!);
  const base = new THREE.Matrix4();
  const pos = (m: THREE.Matrix4) => new THREE.Vector3().setFromMatrixPosition(m);
  for (const act of [null, 'hammer', 'mine', 'chop', 'dig', 'fish', 'gather'] as const) {
    for (let i = 0; i < 60; i++) {
      rig.pose(base, app, { walking: !act, step: i / 6, act, carry: null, barrow: false, work: i / 12 });
      expect(pos(rig.armR).distanceTo(pos(rig.foreR))).toBeCloseTo(RIG.upper, 5);
      expect(pos(rig.foreR).distanceTo(pos(rig.handR))).toBeCloseTo(RIG.fore, 5);
      expect(pos(rig.legL).distanceTo(pos(rig.shinL))).toBeCloseTo(RIG.thigh, 5);
      expect(pos(rig.shinL).distanceTo(pos(rig.bootL))).toBeCloseTo(RIG.shin, 5);
      expect(pos(rig.tool)).toEqual(pos(rig.handR));
      expect(Number.isFinite(rig.tip.length())).toBe(true);
    }
  }
});

it('görsel hareket durumu değiştirmez, duraklayınca donar, ayrılan köylüyü temizler', () => {
  const s = createInitialState(3);
  const view = new CitizensView(getMap(s));
  const b = createBuilding(s, 'house', false, { x: 22, y: 20, rot: 0 });
  const c = s.citizens[0]!;
  s.citizens = [c];
  const leg = task(b.id, 22, 19);
  c.agent = { n: 1, leg, from: leg.to, depart: 0, arrive: 0, until: 180, queue: [] };
  const before = JSON.stringify(s);
  view.update(s, 0.01, 1);
  const start = view.positionOf(c.id);
  for (let i = 0; i < 60; i++) view.update(s, 0.04, 0);
  expect(view.positionOf(c.id)).toEqual(start);
  for (let i = 0; i < 60; i++) view.update(s, 0.04, 1);
  expect(view.positionOf(c.id)).not.toEqual(start);
  expect(JSON.stringify(s)).toEqual(before);
  s.citizens = [];
  view.update(s, 0.04, 1);
  expect(view.positionOf(c.id)).toBeNull();
  expect(view.visibleAgents()).toHaveLength(0);
  view.dispose();
  expect(view.group.children).toHaveLength(0);
});

it('aynı karodan gelen kalabalık ekip uygun kenarlara dağılır', () => {
  const s = createInitialState(3);
  const view = new CitizensView(getMap(s));
  const b = createBuilding(s, 'tannery', false, { x: 26, y: 46, rot: 0 });
  const base = s.citizens[0]!;
  s.citizens = Array.from({ length: 14 }, (_, i) => {
    const leg = task(b.id, b.x, b.y + b.h);
    return { ...base, id: 100 + i, agent: { n: 1, leg, from: leg.to, depart: 0, arrive: 0, until: 180, queue: [] } };
  });
  for (let i = 0; i <= 180; i++) {
    view.update(s, 1 / 60, 1);
    if (i % 60 !== 0) continue;
    const people = view.visibleAgents();
    expect(people).toHaveLength(14);
    let min = Infinity;
    for (const p of people) {
      for (const q of people) {
        if (p !== q) min = Math.min(min, Math.hypot(p.x - q.x, p.z - q.z));
      }
    }
    expect(min).toBeGreaterThan(0.19);
  }
  view.dispose();
});
