import { expect, it } from 'vitest';
import { BUILDINGS } from '../src/data/buildings';
import { createBuilding } from '../src/sim/entities';
import { createInitialState } from '../src/sim/setup';
import type { Agent, AgentLeg } from '../src/sim/state';
import { agentActivity, stepAgents } from '../src/sim/systems/agents';
import { dailyConstruction, siteCost, upgradeWork } from '../src/sim/systems/construction';

function worker(id: number, arrive: number): Agent {
  const to = { x: 20, y: 21, b: id };
  const leg: AgentLeg = { kind: 'site', act: 'hammer', place: id, to, carry: null, stay: 80, hide: false };
  return { from: { x: 20, y: 20, b: null }, leg, n: 1, depart: 0, arrive, until: 100, queue: [], eff: 1 };
}

it.each([false, true])('tamamlanmada çalışanı, yoldakini ve malzeme seferini aynı adımda bırakır (yükseltme %s)', (upgrade) => {
  const s = createInitialState(17);
  const site = createBuilding(s, upgrade ? 'house' : 'stone_house', upgrade, { x: 20, y: 22, rot: 0 });
  if (upgrade) {
    site.upgrade = { to: 'stone_house', progress: 0 };
    site.upgrade.progress = upgradeWork(site) - 0.1;
  } else site.buildProgress = BUILDINGS.stone_house.buildWork - 0.1;
  site.delivered = { ...siteCost(site) };
  const crew = s.citizens.slice(0, 4);
  for (const [i, c] of crew.entries()) c.agent = worker(site.id, i * 5);
  const courier = crew[2]!.agent!;
  courier.load = { res: 'stone', n: 2, to: site.id };
  courier.leg!.effect = 'deliver';
  const picker = crew[3]!.agent!;
  picker.queue.push(picker.leg!);
  picker.leg = { ...picker.leg!, kind: 'store', effect: 'pickup', target: site.id, act: null };
  const pantry = (s.citizens[4]!.agent = worker(site.id, 14));
  pantry.leg = { ...pantry.leg!, kind: 'home', act: null, effect: 'deliver' };
  pantry.load = { res: 'firewood', hh: 1, n: 1, to: site.id };
  const before = s.resources.stone;
  dailyConstruction(s, new Map([[site.id, 1]]));
  expect(site.complete && !site.upgrade).toBe(true);
  expect(s.resources.stone).toBe(before + 2);
  expect(courier.load).toBeNull();
  expect(pantry.load?.n).toBe(1);
  for (const c of crew) {
    expect(c.agent!.leg).toBeNull();
    expect(c.agent!.queue).toHaveLength(0);
    expect(c.agent!.until).toBe(s.tick);
  }
  stepAgents(s);
  for (const c of crew) {
    expect(c.agent!.leg).toBeTruthy();
    expect(agentActivity(s, c)?.key).not.toMatch(/hammer|site/);
  }
});

it.each([0, 4, 12])('eski kayıtta geçersiz şantiyeye yürümeyi, varışı ve çalışmayı keser (%i)', (tick) => {
  const s = createInitialState(42);
  const house = createBuilding(s, 'house', true);
  s.tick = tick;
  const c = s.citizens[0]!;
  c.agent = worker(house.id, 4);
  c.agent.queue.push(c.agent.leg!);
  stepAgents(s);
  expect(c.agent.leg?.kind).not.toBe('site');
  expect(c.agent.leg?.act).not.toBe('hammer');
  expect(house.shift).toBeUndefined();
});
