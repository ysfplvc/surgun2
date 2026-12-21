import { BUILDINGS, type BuildingType } from '../../data/buildings';
import { MONTHS, TICKS_PER_DAY, TICKS_PER_MONTH, TICKS_PER_YEAR } from '../../data/calendar';
import { CROPS } from '../../data/crops';
import { JOBS } from '../../data/jobs';
import { ANIMALS } from '../../data/livestock';
import { AGE_WORK } from '../../data/population';
import {
  ACHIEVEMENT_IDS,
  DISCOUNT_YEARS,
  FAVOR_MAX,
  FAVOR_MIN,
  KNOWLEDGE_PER_DAY,
  LIVESTOCK_GIFT,
  LORD_BUILD_REWARD,
  LORD_BUILDINGS,
  LORD_CHOICE_DAYS,
  LORD_DEADLINE_MONTH,
  LORD_DELIVERIES,
  LORD_DELIVERY_REWARD,
  LORD_DIFFICULTY_FACTOR,
  LORD_FAIL_PENALTY,
  LORD_NEGLECT_MAX,
  LORD_NEGLECT_STEP,
  LORD_REQUEST_MONTH,
  LORD_REWARDS,
  SCHOOL_DAYS_TO_GRADUATE,
  SCHOOL_MIN_AGE,
  SCHOOL_TERM_MONTHS,
  SUPPLIES_CLOTHES,
  SUPPLIES_TOOLS,
  TAX_FAIL_PENALTY,
  TAX_MONTH,
  TAX_PER_PERSON,
  TIER_KEYS,
  type AchievementId,
  type LordRewardId,
} from '../../data/progress';
import type { ResourceId } from '../../data/resources';
import { SCHOLARSHIP_KNOWLEDGE_FACTOR, TECH_IDS, TECHS, type TechId } from '../../data/tech';
import { newId } from '../entities';
import { addLog } from '../log';
import { buildingLock, canAdvanceTier, hasTech, techProblem } from '../progress';
import { ageOf } from '../queries';
import { hashFloat, nextFloat } from '../rng';
import type { Decision, GameState, LordRequest } from '../state';
import { store } from '../storage';
import { dietVariety } from './consumption';
import { addAnimals, herdSize, totalAnimals } from './livestock';
import type { WorkDay } from './production';
import type { ServiceCoverage } from './services';

/**
 * İlerleme (GDD 14): bilgi ve teknoloji, okul, kademe atlama, lord istekleri,
 * iyilik puanı ve lütuflar, kasaba vergisi, başarımlar.
 */

// ------------------------------------------------------------------ Bilgi ve okul

/** Günlük: din adamları, öğretmenler ve bilgeler bilgi puanı üretir. */
export function dailyKnowledge(state: GameState, day: WorkDay): void {
  let points = 0;
  for (const b of state.buildings) {
    const rate = KNOWLEDGE_PER_DAY[b.type];
    if (!rate || !b.complete) continue;
    points += (day.effort.get(b.id) ?? 0) * rate;
  }
  if (points <= 0) return;
  if (hasTech(state, 'scholarship')) points *= SCHOLARSHIP_KNOWLEDGE_FACTOR;
  state.progress.knowledge += points;
  state.progress.knowledgeTotal += points;
}

/**
 * Günlük: okulun yarıçapındaki evlerin çocukları okula gider; yeterince okuyan mezun olur.
 * M11 okul takvimi: yazın okul yok, ilkbahar ve sonbaharda çocuk günlerin yarısında, kışın
 * her gün okulda. Okulda olan çocuk `inSchool` ile işaretlenir; olmayan yardım eder.
 */
export function dailySchool(state: GameState, day: WorkDay, coverage: ServiceCoverage): void {
  for (const c of state.citizens) if (c.inSchool) delete c.inSchool;
  if (!SCHOOL_TERM_MONTHS.includes(day.month)) return;
  // Bir köyde bir okul yeter: öğretmeni olan okul uzaklığa ve sayıya bakmadan bütün okul
  // çağı çocuklarını alır (kullanıcı kararı, 2026-12-11).
  const open = state.buildings.some((b) => b.type === 'school' && b.complete && (day.effort.get(b.id) ?? 0) > 0);
  if (!open) return;
  for (const c of state.citizens) {
    if (c.householdId === null) continue;
    const age = ageOf(state, c);
    if (age < SCHOOL_MIN_AGE || age >= AGE_WORK) continue;
    c.inSchool = true;
    c.schooling += 1;
    if (c.schooling >= SCHOOL_DAYS_TO_GRADUATE) c.educated = true;
  }
}

/** Teknolojiyi açar (komut doğrular). */
export function unlockTechNow(state: GameState, id: TechId): ReturnType<typeof techProblem> {
  const problem = techProblem(state, id);
  if (problem) return problem;
  state.progress.knowledge -= TECHS[id].cost;
  state.progress.techs.push(id);
  addLog(state, 'log.tech', 'good', { tech: TECHS[id].nameKey });
  return null;
}

// ------------------------------------------------------------------ Lord istekleri

function clampFavor(state: GameState): void {
  state.progress.favor = Math.max(FAVOR_MIN, Math.min(FAVOR_MAX, state.progress.favor));
}

/** Köyün şu an üretebildiği (ya da stokta tuttuğu) mallar. */
export function producibleResources(state: GameState): Set<ResourceId> {
  const set = new Set<ResourceId>();
  for (const b of state.buildings) {
    if (!b.complete) continue;
    const job = BUILDINGS[b.type].job;
    if (job) for (const r of Object.keys(JOBS[job].output) as ResourceId[]) set.add(r);
    if (b.field) set.add(CROPS[b.field.crop].food);
    if (b.herd && herdSize(b) > 0) for (const r of Object.keys(ANIMALS[b.herd.kind].produce) as ResourceId[]) set.add(r);
  }
  return set;
}

/** Zorluk ve ihmal çarpanı: ihmal edilen köyün sonraki isteği ağırlaşır. */
function requestScale(state: GameState): number {
  const neglect = Math.min(LORD_NEGLECT_MAX, 1 + state.progress.neglect * LORD_NEGLECT_STEP);
  return (LORD_DIFFICULTY_FACTOR[state.difficulty] ?? 1) * neglect;
}

/** Deterministik karıştırma (durumun rastgele sayı üreteciyle). */
function shuffled<T>(state: GameState, items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(nextFloat(state.rng) * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/** Bu yılın iki seçeneği: biri teslim, diğeri bina ya da başka bir teslim. */
export function lordOptions(state: GameState, deadlineTick: number): LordRequest[] {
  const pop = state.citizens.length;
  const scale = requestScale(state);
  const made = producibleResources(state);
  const deliveries: LordRequest[] = shuffled(
    state,
    LORD_DELIVERIES.filter((d) => d.tier <= state.progress.tier && (made.has(d.resource) || state.resources[d.resource] >= 1)),
  ).map((d) => ({
    kind: 'deliver',
    resource: d.resource,
    amount: Math.round(Math.max(d.min, d.perPerson * pop) * scale),
    delivered: 0,
    deadlineTick,
    reward: LORD_DELIVERY_REWARD,
  }));
  const builds: LordRequest[] = shuffled(
    state,
    LORD_BUILDINGS.filter((t) => !state.buildings.some((b) => b.type === t) && buildingLock(state, t) === null),
  ).map((building) => ({ kind: 'build', building, deadlineTick, reward: LORD_BUILD_REWARD }));
  const options: LordRequest[] = [];
  if (deliveries[0]) options.push(deliveries[0]);
  const second = builds[0] && (nextFloat(state.rng) < 0.5 || !deliveries[1]) ? builds[0] : deliveries[1];
  if (second) options.push(second);
  else if (builds[0] && options.length === 0) options.push(builds[0]);
  return options;
}

function offerLordRequest(state: GameState, month: number): void {
  const deadlineTick = state.tick + (LORD_DEADLINE_MONTH - month) * TICKS_PER_MONTH;
  const options = lordOptions(state, deadlineTick);
  if (options.length === 0) return;
  state.decisions.push({ id: newId(state), kind: 'lord', expiresTick: state.tick + LORD_CHOICE_DAYS * TICKS_PER_DAY, options });
  addLog(state, 'log.lord.request', 'info', {});
}

/** Oyuncunun seçtiği isteği bu yılın görevi yapar. */
export function acceptLordRequest(state: GameState, d: Extract<Decision, { kind: 'lord' }>, index: number): void {
  const chosen = d.options[index] ?? d.options[0];
  if (chosen) {
    state.progress.request = { ...chosen };
    addLog(state, 'log.lord.accepted', 'info', {});
    checkLordRequest(state);
  }
}

function succeed(state: GameState, r: LordRequest): void {
  const p = state.progress;
  p.favor += r.reward;
  clampFavor(state);
  p.requestsDone++;
  p.neglect = 0;
  p.request = null;
  addLog(state, 'log.lord.done', 'good', { favor: r.reward });
}

function fail(state: GameState): void {
  const p = state.progress;
  p.favor -= LORD_FAIL_PENALTY;
  clampFavor(state);
  p.requestsFailed++;
  p.neglect++;
  p.request = null;
  addLog(state, 'log.lord.failed', 'bad', { favor: LORD_FAIL_PENALTY });
}

/** Bina isteği: bina bittiyse istek yerine gelmiş sayılır. */
function checkLordRequest(state: GameState): void {
  const r = state.progress.request;
  if (!r) return;
  if (r.kind === 'build' && state.buildings.some((b) => b.type === r.building && b.complete)) succeed(state, r);
  else if (r.kind === 'deliver' && r.delivered >= r.amount - 1e-9) succeed(state, r);
}

/** Lorda teslimat: stoktan, kalan miktar kadar. Teslim edilen miktarı döndürür. */
export function deliverNow(state: GameState): number {
  const r = state.progress.request;
  if (!r || r.kind !== 'deliver') return 0;
  const give = Math.min(Math.floor(state.resources[r.resource] + 1e-9), r.amount - r.delivered);
  if (give <= 0) return 0;
  state.resources[r.resource] -= give;
  r.delivered += give;
  addLog(state, 'log.lord.delivered', 'info', { amount: give, resource: `res.${r.resource}` });
  checkLordRequest(state);
  return give;
}

// ------------------------------------------------------------------ Lütuflar

export type FavorProblem = 'favor.notEnough' | 'favor.needTier' | 'favor.needPasture' | 'favor.needPost' | 'favor.already' | 'favor.busy';

/** Lordun lütfunu iyilik puanıyla alır. Sorun varsa anahtarını döndürür. */
export function spendFavorNow(
  state: GameState,
  id: LordRewardId,
  hooks: { merchantArrives(state: GameState): void; offerMigrants(state: GameState): void },
): FavorProblem | null {
  const p = state.progress;
  const def = LORD_REWARDS[id];
  if (p.tier < def.tier) return 'favor.needTier';
  if (p.favor < def.cost) return 'favor.notEnough';
  const pastures = state.buildings.filter((b) => b.complete && b.herd);
  switch (id) {
    case 'supplies':
      // Lordun arabası depo dolu olsa da boşaltılır (başlangıç stoğu gibi taşabilir).
      state.resources.tools += SUPPLIES_TOOLS;
      state.resources.clothes += SUPPLIES_CLOTHES;
      break;
    case 'livestock': {
      if (pastures.length === 0) return 'favor.needPasture';
      // Otlakların türünden (boşsa koyun) yer olan otlaklara.
      let left = LIVESTOCK_GIFT;
      for (const b of pastures) {
        if (left <= 0) break;
        left -= addAnimals(state, herdSize(b) > 0 ? b.herd!.kind : 'sheep', left);
      }
      break;
    }
    case 'merchant':
      if (!state.buildings.some((b) => b.type === 'trading_post' && b.complete)) return 'favor.needPost';
      if (state.merchant) return 'favor.busy';
      hooks.merchantArrives(state);
      break;
    case 'discount':
      p.discountUntil = Math.max(p.discountUntil, state.tick) + DISCOUNT_YEARS * TICKS_PER_YEAR;
      break;
    case 'migrants':
      if (state.decisions.some((d) => d.kind === 'migrants')) return 'favor.busy';
      hooks.offerMigrants(state);
      break;
    case 'town_rights':
      if (p.townRights) return 'favor.already';
      p.townRights = true;
      break;
  }
  p.favor -= def.cost;
  addLog(state, 'log.favor.spent', 'good', { reward: `favor.${id}` });
  return null;
}

// ------------------------------------------------------------------ Başarımlar

function achieved(state: GameState, id: AchievementId): boolean {
  const pop = state.citizens.length;
  const p = state.progress;
  switch (id) {
    case 'firstWinter':
      return state.tick >= TICKS_PER_YEAR && pop > 0;
    case 'pop50':
      return pop >= 50;
    case 'pop100':
      return pop >= 100;
    case 'pop200':
      return pop >= 200;
    case 'village':
      return p.tier >= 1;
    case 'town':
      return p.tier >= 2;
    case 'firstTech':
      return p.techs.length >= 1;
    case 'allTechs':
      return TECH_IDS.every((t) => p.techs.includes(t));
    case 'lord5':
      return p.requestsDone >= 5;
    case 'lord15':
      return p.requestsDone >= 15;
    case 'stoneHouses10':
      return state.buildings.filter((b) => b.type === 'stone_house' && b.complete).length >= 10;
    case 'fourGroups':
      return dietVariety(state, 0.15) >= 4;
    case 'scholars10':
      return state.citizens.filter((c) => c.educated && ageOf(state, c) >= AGE_WORK).length >= 10;
    case 'herds50':
      return totalAnimals(state) >= 50;
    case 'festivals10':
      return state.stats.festivals >= 10;
    case 'trader20':
      return state.stats.trades >= 20;
    case 'century':
      return state.tick >= 100 * TICKS_PER_YEAR && pop > 0;
  }
}

function checkAchievements(state: GameState): void {
  for (const id of ACHIEVEMENT_IDS) {
    if (state.progress.achievements[id] !== undefined || !achieved(state, id)) continue;
    state.progress.achievements[id] = state.tick;
    addLog(state, 'log.achievement', 'good', { achievement: `ach.${id}` });
  }
}

// ------------------------------------------------------------------ Aylık

export function monthlyProgress(state: GameState, month: number): void {
  const p = state.progress;
  if (state.citizens.length === 0) return;

  // Kademe atlama: şartlar sağlanınca kendiliğinden.
  if (canAdvanceTier(state)) {
    p.tier++;
    addLog(state, 'log.tier', 'good', { tier: TIER_KEYS[p.tier]! });
  }

  // Lord: yeni istek (ilkbahar), bina isteği denetimi, son teslim (sonbahar sonu).
  checkLordRequest(state);
  if (p.request && state.tick >= p.request.deadlineTick) fail(state);
  if (month === LORD_REQUEST_MONTH && p.tier >= 1 && !p.request && !state.decisions.some((d) => d.kind === 'lord')) {
    offerLordRequest(state, month);
  }

  // Kasaba vergisi (gümüş).
  if (month === TAX_MONTH && p.tier >= 2) {
    const tax = Math.ceil(state.citizens.length * TAX_PER_PERSON);
    const paid = Math.min(Math.floor(state.resources.silver), tax);
    state.resources.silver -= paid;
    if (paid < tax) {
      p.favor -= TAX_FAIL_PENALTY;
      clampFavor(state);
      addLog(state, 'log.tax.unpaid', 'bad', { tax, paid });
    } else addLog(state, 'log.tax.paid', 'info', { tax });
  }

  checkAchievements(state);
}

/** Bina kurulabilir mi diye bakılan türler (arayüz için yardımcı). */
export function lockedTypes(state: GameState): BuildingType[] {
  return (Object.keys(BUILDINGS) as BuildingType[]).filter((t) => buildingLock(state, t) !== null);
}
