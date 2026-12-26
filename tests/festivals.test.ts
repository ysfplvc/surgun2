import { it, expect } from 'vitest';
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../src/data/calendar';
import { deserialize, serialize } from '../src/save/serialize';
import { resolveDecision } from '../src/sim/commands';
import { FEASTS, feastPreview } from '../src/sim/festivals';
import { storedFood } from '../src/sim/queries';
import { createInitialState, runTicks } from '../src/sim/simulation';
import { monthlyEvents } from '../src/sim/systems/events';

function village() {
  const s = createInitialState(12);
  monthlyEvents(s, 6);
  const d = s.decisions.find(item => item.kind === 'festival')!;
  return { s, d };
}

it.each(['small','normal','grand'] as const)('%s kutlamasında ekmek dahil maliyet, bira ve süre önizlemeyle eşleşir', size => {
  const {s,d} = village();
  s.resources.beer = 3;
  s.resources.bread = 500;
  s.resources.vegetable = s.resources.fish = s.resources.meat = s.resources.fruit = 0;
  const before = storedFood(s);
  const p = feastPreview(s,d,size);
  expect(resolveDecision(s,d.id,size === 'normal' ? 'celebrate' : size).ok).toBe(true);
  expect(before-storedFood(s)).toBeCloseTo(p.food);
  expect(s.resources.beer).toBe(0);
  expect(s.events.festivalUntil - s.tick).toBe(p.days*TICKS_PER_DAY);
  expect(s.events.feast?.joy).toBe(p.joy);
  expect(deserialize(serialize(s)).events).toEqual(s.events);
});

it('gelenek iki bayram için ayrı tutulur, ara verilince seri sıfırlanır', () => {
  const {s,d} = village();
  resolveDecision(s,d.id,'small');
  for (const year of [1,2,3,4,6]) {
    s.tick = year*TICKS_PER_YEAR;
    monthlyEvents(s,6);
    const next = s.decisions.find(x=>x.kind==='festival')!;
    expect(feastPreview(s,next,'normal').bonus).toBe(year===6?0:Math.min(3,year));
    resolveDecision(s,next.id,'small');
  }
  expect(s.events.traditions?.harvest?.count).toBe(6);
  expect(s.events.traditions?.midwinter).toBeUndefined();
  s.tick += TICKS_PER_YEAR;
  monthlyEvents(s,6);
  resolveDecision(s,s.decisions.find(x=>x.kind==='festival')!.id,'skip');
  expect(s.events.traditions?.harvest).toMatchObject({count:6,streak:0});
});

it('şenlik konukları meydan içinde farklı yerler alır, sınırlı kalır ve tekrar işlerine döner', () => {
  const {s,d} = village();
  const square = s.buildings.find(b=>b.type==='town_square')!;
  resolveDecision(s,d.id,'grand');
  runTicks(s,4*TICKS_PER_DAY);
  const slots = new Set<number>();
  for(const c of s.citizens) {
    const l = c.agent?.leg;
    if (l?.festivalSlot === undefined) continue;
    expect(l.kind).toBe('square');
    expect([0,1,2,3]).toContain(l.to.x-square.x);
    expect([0,1,2,3]).toContain(l.to.y-square.y);
    expect(slots.has(l.festivalSlot)).toBe(false);
    slots.add(l.festivalSlot);
  }
  expect(slots.size).toBeGreaterThan(0);
  expect(slots.size).toBeLessThanOrEqual(FEASTS.grand.seats);
  runTicks(s,16*TICKS_PER_DAY);
  expect(s.citizens.some(c=>c.agent?.leg?.festivalSlot!==undefined)).toBe(false);
});
