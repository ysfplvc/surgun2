import { expect, it, vi } from 'vitest';
import { playbackRate, TICKS_PER_MONTH } from '../src/data/calendar';
import { getMap, tileIndex, mapSize } from '../src/sim/map';
import { createBuilding } from '../src/sim/entities';
import { createInitialState, FixedStepClock } from '../src/sim/simulation';
import { stepAgents } from '../src/sim/systems/agents';
import { buildingRect, doorTile, entranceOf, findSite, isWalkable, layoutGrids, mineFace, placementProblem, snapMine } from '../src/sim/placement';
import { depositTilesUnder } from '../src/sim/deposits';
import { fieldRows } from '../src/sim/field-rows';
import { Matrix4 } from 'three';
import { CitizenRig, GroundGait, type Appearance } from '../src/render/citizen-rig';
import { CitizensView, farmAction } from '../src/render/citizens-view';
import { graphicsDetails, saveDetail, saveQuality } from '../src/render/quality';

it('normal hız yarıya iner ve hızlı kademeler aynı kalır', () => {
  const s = createInitialState(17),
    clock = new FixedStepClock();
  expect([0, 1, 2, 4, 8, 16].map((v) => clock.update(s, 1, playbackRate(v)))).toEqual([0, 5, 20, 40, 80, 160]);
});

it('depoya arkadan yaklaşan köylü çitin dışını dolaşır ve kapıdan girer', () => {
  const s = createInitialState(17),
    map = getMap(s);
  s.buildings = [];
  s.layoutVersion++;
  const b = createBuilding(s, 'stockpile', true, { x: map.start.x - 2, y: map.start.y - 2, rot: 0 });
  const grids = layoutGrids(s),
    d = doorTile(b, map, grids)!;
  expect(isWalkable(map, grids, b.x + 2, b.y + 2)).toBe(false);
  expect(d).toEqual({ x: b.x + 2, y: b.y + 4 });
  const c = s.citizens[0]!;
  s.citizens = [c];
  c.agent = {
    from: { x: b.x + 1, y: b.y - 1, b: null },
    n: 1,
    depart: 0,
    arrive: 90,
    until: 120,
    queue: [],
    leg: {
      to: { ...d, b: b.id },
      kind: 'store',
      act: null,
      stay: 30,
      place: null,
      hide: false,
      carry: 'sack',
    },
  };
  const view = new CitizensView(map);
  let inside = false;
  for (let i = 0; i < 106; i++) {
    s.tick = i;
    view.update(s, 0.1, 1);
    const p = view.positionOf(c.id)!;
    const x = p.x + mapSize() / 2 - b.x,
      z = p.z + mapSize() / 2 - b.y;
    if (x > 0.18 && x < 3.82 && z > 0.18 && z < 3.82) {
      expect(Math.abs(x - 2)).toBeLessThan(0.4);
      expect(z).toBeGreaterThan(3);
      inside = true;
    }
  }
  expect(inside).toBe(true);
  view.dispose();
});

it('dönen evin kapısı doğuya bakar ve köylü ancak eşikte kaybolur', () => {
  const s = createInitialState(19),
    m = getMap(s);
  s.buildings = [];
  s.layoutVersion++;
  const b = createBuilding(s, 'house', true, { x: m.start.x, y: m.start.y, rot: 1 });
  const door = doorTile(b, m, layoutGrids(s))!;
  const gate = entranceOf(b)!;
  expect(door.x).toBe(b.x + 2);
  expect(gate.east).toBe(true);
  const c = s.citizens[0]!;
  s.citizens = [c];
  c.agent = {
    from: { ...door, x: door.x + 2, b: null },
    n: 1,
    depart: 0,
    arrive: 30,
    until: 80,
    queue: [],
    leg: {
      to: { ...door, b: b.id },
      kind: 'home',
      act: null,
      stay: 50,
      place: null,
      hide: true,
      carry: null,
    },
  };
  const view = new CitizensView(m);
  for (let i = 0; i <= 40; i++) {
    s.tick = i;
    view.update(s, 0.1, 1);
    const p = view.positionOf(c.id)!;
    if (p.hidden) {
      expect(p.x + mapSize() / 2).toBeCloseTo(gate.x, 2);
      expect(p.z + mapSize() / 2).toBeCloseTo(gate.y, 2);
    }
    if (i === 40) expect(p.hidden).toBe(true);
  }
  view.dispose();
});

it.each([0, 6])('çiftçi gelmeden ve taşıma sırasında tarla ilerlemez (ay %i)', (month) => {
  const s = createInitialState(3);
  s.tick = month * TICKS_PER_MONTH;
  const b = createBuilding(s, 'field', true, findSite(s, 'field')!);
  const f = b.field!;
  if (month === 6) {
    f.stage = 'ripe';
    f.sownTiles = 64;
  }
  const at = fieldRows(b)[0]!,
    c = s.citizens[0]!;
  c.jobBuildingId = b.id;
  c.agent = {
    eff: 1,
    from: { x: b.x, y: b.y, b: null },
    n: 1,
    depart: s.tick,
    arrive: s.tick + 31,
    until: s.tick + 200,
    queue: [],
    leg: {
      to: { x: at % mapSize(), y: Math.floor(at / mapSize()), b: b.id },
      kind: 'work',
      act: 'dig',
      stay: 169,
      place: b.id,
      hide: false,
      carry: null,
    },
  };
  const progress = () => (month === 6 ? f.harvestedTiles : f.sownTiles);
  for (let i = 0; i < 33; i++) {
    s.tick++;
    stepAgents(s);
  }
  expect(progress()).toBe(0);
  c.agent.leg!.carry = 'sack';
  for (let i = 0; i < 6; i++) {
    s.tick++;
    stepAgents(s);
  }
  expect(progress()).toBe(0);
  c.agent.leg!.carry = null;
  s.tick++;
  stepAgents(s);
  expect(progress()).toBeGreaterThan(0);
});

it.each(['quarry', 'iron_mine'] as const)('%s yatağa oturur ve erişilebilen yöne açılır', (type) => {
  const s = createInitialState(3),
    m = getMap(s);
  const site = findSite(s, type, { maxRadius: 100 })!;
  expect(site).toBeTruthy();
  const next = snapMine(s, type, { ...site, x: site.x + 1 });
  expect(placementProblem(s, type, next)).toBeNull();
  const b = createBuilding(s, type, true, next);
  const r = buildingRect(b);
  expect(depositTilesUnder(m, r, type === 'quarry' ? 'stone' : 'ore')).toContain(tileIndex(b.x + 1, b.y + 1));
  const { dx, dy } = mineFace(m, r);
  const d = doorTile(b, m, layoutGrids(s))!;
  expect((d.x - b.x - 1) * dx + (d.y - b.y - 1) * dy).toBe(2);
});

it('kişisel görüntü ayarı diğer anahtarlardan bağımsızdır, hazır ayar sıfırlar', () => {
  const data = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k),
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
  });
  try {
    saveDetail('high', 'fish', false);
    saveDetail('high', 'wind', false);
    expect(graphicsDetails('high')).toMatchObject({ fish: false, wind: false, water: true });
    saveQuality('high');
    expect(graphicsDetails('high')).toMatchObject({ fish: true, wind: true });
  } finally {
    vi.unstubAllGlobals();
  }
});

it.each(['vegetable', 'wheat', 'barley'] as const)('%s için çapa yalnız yazın sebzede görünür', crop => {
  expect(farmAction('fallow', crop, true, false)).toBe('sow');
  expect(farmAction('growing', crop, false, true)).toBe(crop === 'vegetable' ? 'hoe' : null);
  expect(farmAction('growing', crop, false, false)).toBeNull();
  expect(farmAction('ripe', crop, true, false)).toBe(crop === 'vegetable' ? 'pick' : 'reap');
});

it.each([0.5, 1, 2, 4])('ayak basışta dünya konumunu korur (%ix)', speed => {
  const g = new GroundGait(), rig = new CitizenRig(), base = new Matrix4();
  const app = { scale: 0.86, child: false, elder: false } as Appearance;
  let last = 0, anchor = 0;
  const dt = speed / 60;
  for (let i = 0; i <= 120; i++) {
    const x = i * dt;
    g.advance(x, 0, 0, app, dt, false);
    if (!i) continue;
    base.makeScale(app.scale, app.scale, app.scale).setPosition(x, 0, 0);
    rig.pose(base, app, { step: g.phase, gait: g, walking: true, act: null, work: x, carry: 'sack', barrow: false });
    const side = g.phase < Math.PI ? 1 : -1;
    if (side !== last) anchor = x + g.plantedX * app.scale;
    expect((side === 1 ? rig.bootR : rig.bootL).elements[12]).toBeCloseTo(anchor, 8);
    last = side;
  }
  const phase = g.phase;
  g.advance(120 * dt, 0, 0, app, 0.1, false);
  expect(g.phase).toBe(phase);
  expect(g.blend).toBeLessThan(0.3);
});
