import { TICKS_PER_DAY } from '../../data/calendar';
import { CLOTHES_LIFE_DAYS, TOOL_LIFE_DAYS } from '../../data/economy';
import { FAMILY_NAMES, FEMALE_NAMES, MALE_NAMES } from '../../data/names';
import { AGE_ADULT, AGE_WORK } from '../../data/population';
import { FEASTS, feastPreview } from '../festivals';
import type { FeastSize } from '../state';
import { FOOD_EAT_ORDER, FOODS } from '../../data/resources';
import {
  DECISION_DAYS,
  FESTIVAL_BEER_PER_PERSON,
  FESTIVAL_FOOD_PER_PERSON,
  FESTIVAL_MONTHS,
  FESTIVAL_SKIPPED_DAYS,
  LEAVE_HAPPINESS,
  LEAVE_MONTHLY_CHANCE,
  MIGRANT_FAMILIES_MAX,
  MIGRANT_FAMILIES_MIN,
  MIGRANT_FOOD,
  MIGRANT_PLAGUE_CHANCE,
  MIGRATION_MIN_GAP_YEARS,
  MIGRATION_MIN_HAPPINESS,
  MIGRATION_MONTHLY_CHANCE,
  MIGRATION_MONTHS,
  MONK_HERBS,
  MONK_JOY,
  MONK_YEARLY_CHANCE,
} from '../../data/society';
import {
  MERCHANT_CHANCE,
  MERCHANT_DISFAVOR_FACTOR,
  MERCHANT_GOODS,
  REPUTATION,
  MERCHANT_SILVER,
  MERCHANT_INFECT_CHANCE,
  MERCHANT_KINDS,
  MERCHANT_MONTHS,
  MERCHANT_PLAGUE_CHANCE,
  MERCHANT_STAY_DAYS,
  SATURATION_MONTHLY_RECOVERY,
} from '../../data/trade';
import { yearsToTicks } from '../calendar';
import { createCitizen, createHousehold, newId } from '../entities';
import { addLog } from '../log';
import { ageOf } from '../queries';
import { chance, nextFloat, nextInt, pick } from '../rng';
import type { Citizen, Decision, GameState, MigrantFamily, MigrantPerson } from '../state';
import { returnLoad, store } from '../storage';
import { animalBundleValue, bundleBuyValue, bundleSellValue, reputation, tradeProblem, type AnimalBundle, type Bundle } from '../trade';
import { addAnimals } from './livestock';
import { ANIMAL_IDS, ANIMALS } from '../../data/livestock';
import { infect } from './disease';
import { averageHappiness } from './happiness';
import { acceptLordRequest } from './progress';

/**
 * Olaylar (GDD 16): bayramlar, göçmen kafileleri, gezgin keşiş, köyden
 * ayrılanlar ve tüccarlar. Oyuncunun karar vermesi gerekenler `state.decisions`
 * listesine girer; arayüz oyunu durdurup sorar. Süresi dolan karar varsayılan
 * seçenekle kapanır (bayram kutlanmaz, göçmenler geri çevrilir).
 */

const DAY = TICKS_PER_DAY;

// ------------------------------------------------------------------ Bayramlar

export function festivalCost(state: GameState): { food: number; beer: number } {
  const n = state.citizens.length;
  return { food: Math.round(n * FESTIVAL_FOOD_PER_PERSON), beer: Math.round(n * FESTIVAL_BEER_PER_PERSON) };
}

function offerFestival(state: GameState, month: number): void {
  if (state.citizens.length === 0) return;
  const cost = festivalCost(state);
  state.decisions.push({
    id: newId(state),
    kind: 'festival',
    festival: month === FESTIVAL_MONTHS[0] ? 'harvest' : 'midwinter',
    expiresTick: state.tick + DECISION_DAYS * DAY,
    food: cost.food,
    beer: cost.beer,
  });
}

/** Gıdayı bozulma sırasına göre harcar (önce çabuk bozulan). */
function spendFood(state: GameState, amount: number): void {
  let left = amount;
  for (const id of FOOD_EAT_ORDER) {
    if (left <= 0) break;
    const take = Math.min(state.resources[id], left / FOODS[id].nutrition);
    state.resources[id] -= take;
    left -= take * FOODS[id].nutrition;
  }
}

function celebrate(state: GameState, d: Extract<Decision, { kind: 'festival' }>, size: FeastSize): boolean {
  const { food, beer, affordable, year, streak, count, joy, days } = feastPreview(state, d, size);
  if (!affordable) return false;
  spendFood(state, food);
  state.resources.beer -= beer;
  const events = state.events;
  (events.traditions ??= {})[d.festival] = { year, streak, count };
  events.feast = { kind: d.festival, size, until: state.tick + FEASTS[size].days * DAY, guests: [], joy };
  events.festivalUntil = state.tick + days * DAY;
  events.festivalSkippedUntil = 0;
  state.stats.festivals++;
  addLog(state, `log.festival.${d.festival}`, 'good', { beer: Math.round(beer) });
  return true;
}

function skipFestival(state: GameState, d: Extract<Decision, { kind: 'festival' }>): void {
  const tradition = state.events.traditions?.[d.festival];
  if (tradition) tradition.streak = 0;
  state.events.festivalSkippedUntil = state.tick + FESTIVAL_SKIPPED_DAYS * DAY;
  addLog(state, `log.festival.skipped`, 'warn', { festival: `festival.${d.festival}` });
}

// ------------------------------------------------------------------ Göç

function migrantPerson(state: GameState, gender: 'M' | 'F', age: number): MigrantPerson {
  return { firstName: pick(state.rng, gender === 'M' ? MALE_NAMES : FEMALE_NAMES) ?? '?', gender, age };
}

function makeFamily(state: GameState): MigrantFamily {
  const familyName = pick(state.rng, FAMILY_NAMES) ?? '?';
  if (chance(state.rng, 0.3)) {
    // Bekâr genç
    const gender = nextFloat(state.rng) < 0.5 ? 'M' : 'F';
    return { familyName, couple: false, members: [migrantPerson(state, gender, nextInt(state.rng, 17, 28))] };
  }
  const father = nextInt(state.rng, 20, 40);
  const mother = Math.max(18, father - nextInt(state.rng, 0, 5));
  const members = [migrantPerson(state, 'M', father), migrantPerson(state, 'F', mother)];
  const children = nextInt(state.rng, 0, 3);
  for (let i = 0; i < children; i++) {
    const age = nextInt(state.rng, 0, Math.min(14, mother - 17));
    members.push(migrantPerson(state, nextFloat(state.rng) < 0.5 ? 'M' : 'F', age));
  }
  return { familyName, couple: true, members };
}

export function offerMigrants(state: GameState): void {
  const n = nextInt(state.rng, MIGRANT_FAMILIES_MIN, MIGRANT_FAMILIES_MAX);
  const families: MigrantFamily[] = [];
  for (let i = 0; i < n; i++) families.push(makeFamily(state));
  state.decisions.push({
    id: newId(state),
    kind: 'migrants',
    expiresTick: state.tick + DECISION_DAYS * DAY,
    families,
    plague: chance(state.rng, MIGRANT_PLAGUE_CHANCE),
  });
  state.events.lastMigrationTick = state.tick;
  addLog(state, 'log.migrants.arrived', 'info', { people: families.reduce((s, f) => s + f.members.length, 0) });
}

function acceptMigrants(state: GameState, d: Extract<Decision, { kind: 'migrants' }>): void {
  let people = 0;
  const newcomers: Citizen[] = [];
  for (const f of d.families) {
    const h = createHousehold(state, f.familyName, null);
    const [first, second] = f.members;
    const created = f.members.map((m) =>
      createCitizen(state, { firstName: m.firstName, familyName: f.familyName, gender: m.gender, age: m.age, householdId: h.id }),
    );
    if (f.couple && first && second) {
      const man = created[0]!;
      const woman = created[1]!;
      man.spouseId = woman.id;
      woman.spouseId = man.id;
      // Çocukların anne-babası belli olsun (akraba evliliği yasağı için).
      for (const child of created.slice(2)) {
        child.ancestors[0] = man.id;
        child.ancestors[1] = woman.id;
      }
      const youngest = Math.min(...f.members.slice(2).map((m) => m.age), 99);
      if (youngest < 99) woman.lastBirthTick = state.tick - yearsToTicks(youngest);
    }
    for (const c of created) {
      c.clothes = Math.round(CLOTHES_LIFE_DAYS * (0.3 + 0.5 * nextFloat(state.rng)));
      if (ageOf(state, c) >= AGE_WORK) c.tool = Math.round(TOOL_LIFE_DAYS * (0.2 + 0.4 * nextFloat(state.rng)));
      newcomers.push(c);
    }
    people += created.length;
  }
  store(state, 'wheat', people * MIGRANT_FOOD);
  if (d.plague) {
    const sick = pick(state.rng, newcomers.filter((c) => ageOf(state, c) >= AGE_ADULT)) ?? newcomers[0];
    if (sick) infect(state, sick, 'plague');
  }
  state.stats.migrants += people;
  addLog(state, 'log.migrants.accepted', 'good', { people });
}

// ------------------------------------------------------------------ Kararlar

export type DecisionChoice = 'celebrate' | 'small' | 'grand' | 'skip' | 'accept' | 'reject' | 'first' | 'second';

/** Süresi dolan kararın varsayılan cevabı. */
export function defaultChoice(d: Decision): DecisionChoice {
  return d.kind === 'festival' ? 'skip' : d.kind === 'migrants' ? 'reject' : 'first';
}

/** Bu karar türü için geçerli cevaplar. */
export function validChoice(d: Decision, choice: DecisionChoice): boolean {
  if (d.kind === 'festival') return choice === 'celebrate' || choice === 'small' || choice === 'grand' || choice === 'skip';
  if (d.kind === 'migrants') return choice === 'accept' || choice === 'reject';
  return choice === 'first' || (choice === 'second' && d.options.length > 1);
}

/** Kararı uygular. Kutlamaya gıda yetmezse false döner (karar açık kalır). */
export function applyDecision(state: GameState, d: Decision, choice: DecisionChoice): boolean {
  if (d.kind === 'festival') {
    if (choice === 'celebrate' || choice === 'small' || choice === 'grand') {
      if (!celebrate(state, d, choice === 'celebrate' ? 'normal' : choice)) return false;
    } else skipFestival(state, d);
  } else if (d.kind === 'migrants') {
    if (choice === 'accept') acceptMigrants(state, d);
    else addLog(state, 'log.migrants.rejected', 'info', {});
  } else {
    acceptLordRequest(state, d, choice === 'second' ? 1 : 0);
  }
  state.decisions = state.decisions.filter((x) => x.id !== d.id);
  return true;
}

// ------------------------------------------------------------------ Tüccar

export function merchantArrives(state: GameState): void {
  const kind = pick(state.rng, MERCHANT_KINDS)!;
  const stock: Bundle = {};
  // İtibar arttıkça tüccar daha çok mal getirir (M11 aşama 4).
  const more = 1 + (reputation(state) / 100) * REPUTATION.stockBonus;
  for (const [res, range] of Object.entries(MERCHANT_GOODS[kind]) as [keyof Bundle, [number, number]][]) {
    stock[res] = Math.round(nextInt(state.rng, range[0], range[1]) * more);
  }
  // Kasabada tüccar mal karşılığı gümüş de öder (GDD 15).
  if (state.progress.tier >= 2) stock.silver = nextInt(state.rng, MERCHANT_SILVER[0], MERCHANT_SILVER[1]);
  const plague = chance(state.rng, MERCHANT_PLAGUE_CHANCE);
  // Her tüccar birkaç hayvan da getirir (ilk sürüler tüccardan alınır, 2026-12-11).
  const animals: AnimalBundle = {};
  for (const k of ANIMAL_IDS) animals[k] = nextInt(state.rng, ANIMALS[k].merchant[0], ANIMALS[k].merchant[1]);
  state.merchant = { kind, leavesTick: state.tick + MERCHANT_STAY_DAYS * DAY, stock, plague, animals };
  addLog(state, plague ? 'log.merchant.arrivedSick' : 'log.merchant.arrived', plague ? 'warn' : 'good', {
    kind: `merchant.${kind}`,
  });
}

/** Takası uygular (komutlar.ts doğrular). */
export function applyTrade(state: GameState, give: Bundle, take: Bundle, animals: AnimalBundle = {}): ReturnType<typeof tradeProblem> {
  const problem = tradeProblem(state, give, take, animals);
  if (problem) return problem;
  const m = state.merchant!;
  const value = bundleSellValue(state, give);
  const tr = (state.trade ??= { rep: 0, volume: 0, imported: {}, exported: {} });
  for (const [r, amount] of Object.entries(give) as [keyof Bundle, number][]) {
    if (!amount) continue;
    state.resources[r] -= amount;
    state.saturation[r] = (state.saturation[r] ?? 0) + amount;
    if (r !== 'silver') tr.exported[r] = (tr.exported[r] ?? 0) + amount;
  }
  for (const [r, amount] of Object.entries(take) as [keyof Bundle, number][]) {
    if (!amount) continue;
    state.resources[r] += amount;
    m.stock[r] = (m.stock[r] ?? 0) - amount;
    if (r !== 'silver') tr.imported[r] = (tr.imported[r] ?? 0) + amount;
  }
  for (const k of ANIMAL_IDS) {
    const n = animals[k] ?? 0;
    if (n <= 0) continue;
    addAnimals(state, k, n);
    m.animals![k] = (m.animals![k] ?? 0) - n;
    addLog(state, 'log.herd.bought', 'good', { animal: ANIMALS[k].nameKey, count: n });
  }
  // Ticaret itibarı (M11 aşama 4): alışverişin değeri kadar artar.
  const traded = value + bundleBuyValue(take, state) + animalBundleValue(animals, state);
  tr.volume += traded;
  tr.rep = Math.min(REPUTATION.tradeMax, tr.rep + traded * REPUTATION.perValue);
  state.stats.trades++;
  addLog(state, 'log.trade.done', 'good', { value: Math.round(value) });
  if (m.plague && chance(state.rng, MERCHANT_INFECT_CHANCE)) {
    const victim = pick(state.rng, state.citizens.filter((c) => ageOf(state, c) >= AGE_ADULT));
    if (victim && infect(state, victim, 'plague')) {
      addLog(state, 'log.disease.plagueArrived', 'bad', { name: `${victim.firstName} ${victim.familyName}` });
    }
  }
  return null;
}

// ------------------------------------------------------------------ Aylık / günlük

/** Mutsuz haneler köyü terk eder (bütün hane birlikte). */
function monthlyLeaving(state: GameState): void {
  for (const h of [...state.households]) {
    const members = state.citizens.filter((c) => c.householdId === h.id);
    if (members.length === 0) continue;
    const mood = members.reduce((s, c) => s + c.happiness, 0) / members.length;
    if (mood >= LEAVE_HAPPINESS || !chance(state.rng, LEAVE_MONTHLY_CHANCE)) continue;
    const ids = new Set(members.map((c) => c.id));
    for (const c of members) returnLoad(state, c.agent?.load);
    state.citizens = state.citizens.filter((c) => !ids.has(c.id));
    for (const c of state.citizens) {
      if (c.spouseId !== null && ids.has(c.spouseId)) {
        c.spouseId = null;
        c.widowedTick = state.tick;
      }
    }
    state.households = state.households.filter((x) => x.id !== h.id);
    state.stats.leavers += members.length;
    addLog(state, 'log.left', 'bad', { family: h.familyName, people: members.length });
  }
}

export function monthlyEvents(state: GameState, month: number): void {
  // Ticaret itibarı söner (M11 aşama 4).
  if (state.trade) state.trade.rep *= 1 - REPUTATION.monthlyDecay;
  // Doygunluk toparlanır.
  for (const k of Object.keys(state.saturation) as (keyof Bundle)[]) {
    const v = (state.saturation[k] ?? 0) * (1 - SATURATION_MONTHLY_RECOVERY);
    if (v < 0.5) delete state.saturation[k];
    else state.saturation[k] = v;
  }

  if (FESTIVAL_MONTHS.includes(month)) offerFestival(state, month);

  if (
    MIGRATION_MONTHS.includes(month) &&
    state.citizens.length > 0 &&
    !state.decisions.some((d) => d.kind === 'migrants') &&
    state.tick - state.events.lastMigrationTick >= yearsToTicks(MIGRATION_MIN_GAP_YEARS) &&
    averageHappiness(state) >= MIGRATION_MIN_HAPPINESS &&
    chance(state.rng, MIGRATION_MONTHLY_CHANCE)
  ) {
    offerMigrants(state);
  }

  // Gezgin keşiş: şifalı ot bırakır, köye moral verir.
  if (month === 2 && state.citizens.length > 0 && chance(state.rng, MONK_YEARLY_CHANCE)) {
    store(state, 'herbs', MONK_HERBS);
    for (const c of state.citizens) c.memory += MONK_JOY;
    addLog(state, 'log.monk', 'good', { herbs: MONK_HERBS });
  }

  monthlyLeaving(state);

  const post = state.buildings.some((b) => b.type === 'trading_post' && b.complete);
  const merchantChance = MERCHANT_CHANCE * (state.progress.favor < 0 ? MERCHANT_DISFAVOR_FACTOR : 1);
  if (post && !state.merchant && MERCHANT_MONTHS.includes(month) && chance(state.rng, merchantChance)) {
    merchantArrives(state);
  } else if (post && !state.merchant && REPUTATION.extraMonths.includes(month)) {
    // İtibarlı köye tüccar ara aylarda da uğrar.
    const rep = reputation(state);
    if (rep > REPUTATION.extraMinRep && chance(state.rng, merchantChance * ((rep - REPUTATION.extraMinRep) / (100 - REPUTATION.extraMinRep)))) merchantArrives(state);
  }
}

/** Günlük: süresi dolan kararlar ve tüccarın ayrılışı. */
export function dailyEvents(state: GameState): void {
  for (const d of [...state.decisions]) {
    if (state.tick < d.expiresTick) continue;
    applyDecision(state, d, defaultChoice(d));
  }
  if (state.merchant && state.tick >= state.merchant.leavesTick) {
    addLog(state, 'log.merchant.left', 'info', { kind: `merchant.${state.merchant.kind}` });
    state.merchant = null;
  }
}

