import { returnLoad } from '../storage';
import { BUILDINGS } from '../../data/buildings';
import { MIDWIFERY_BIRTH_RISK_FACTOR, MIDWIFERY_INFANT_RISK_FACTOR } from '../../data/tech';
import { hasTech } from '../progress';
import { TICKS_PER_MONTH } from '../../data/calendar';
import { FEMALE_NAMES, MALE_NAMES } from '../../data/names';
import {
  AGE_ADULT,
  AGE_CHILD,
  AGE_ELDER,
  BASE_ANNUAL_CONCEPTION,
  baseAnnualMortality,
  crowdingFactor,
  fertilityAgeFactor,
  HEALTH_RISK_K,
  MARRIAGE_MAX_AGE_GAP,
  MARRIAGE_MIN_AGE,
  MARRIAGE_MONTHLY_CHANCE,
  MATERNAL_DEATH_RISK,
  MIN_MONTHS_BETWEEN_BIRTHS,
  PREGNANCY_MONTHS,
  STILLBIRTH_RISK,
  WIDOW_MOURNING_YEARS,
} from '../../data/population';
import { yearsToTicks } from '../calendar';
import { areRelated, createCitizen, createHousehold } from '../entities';
import { addLog } from '../log';
import { ageOf, emptyHomes, findBuilding, findCitizen, occupancyByHome } from '../queries';
import { chance, nextFloat, pick } from '../rng';
import { HAPPINESS_FERTILITY_MIN, HAPPINESS_FERTILITY_RANGE } from '../../data/society';
import type { Building, Citizen, DeathCause, GameState, Household } from '../state';
import { COMMUTE } from '../../data/agents';
import { buildingDistance } from '../placement';
import { mourn, weddingJoy } from './happiness';
import { hasPriest } from './services';

/** Yıllık olasılığı aylığa çevirir. */
function monthly(annual: number): number {
  return 1 - Math.pow(1 - Math.min(0.999, annual), 1 / 12);
}

function fullName(c: Citizen): string {
  return `${c.firstName} ${c.familyName}`;
}

// ------------------------------------------------------------------ Ölüm

export function killCitizen(state: GameState, c: Citizen, cause: DeathCause): void {
  const idx = state.citizens.indexOf(c);
  if (idx === -1) return;
  const age = ageOf(state, c);
  state.citizens.splice(idx, 1);
  // Elindeki yük kaybolmaz (M9).
  returnLoad(state, c.agent?.load);

  state.stats.deaths[cause]++;
  if (age >= AGE_ADULT) {
    state.stats.adultDeathAgeSum += age;
    state.stats.adultDeaths++;
  }
  if (c.spouseId !== null) {
    const spouse = findCitizen(state, c.spouseId);
    if (spouse) {
      spouse.spouseId = null;
      spouse.widowedTick = state.tick;
    }
  }
  addLog(state, `log.death.${cause}`, 'bad', { name: fullName(c), age: Math.floor(age) });
  mourn(state, c, hasPriest(state));
  cleanupHousehold(state, c.householdId);
}

/** Dağılan hanenin kilerindekiler köy stoğuna döner (malzeme korunumu). */
function returnPantry(state: GameState, householdId: number): void {
  const h = state.households.find((x) => x.id === householdId);
  if (!h?.pantry) return;
  for (const k in h.pantry) {
    const id = k as keyof typeof h.pantry;
    state.resources[id] += h.pantry[id] ?? 0;
  }
  h.pantry = {};
}

/** Boşalan haneyi kaldırır; yalnızca çocuk kaldıysa onları bir akraba/komşu evlat edinir. */
function cleanupHousehold(state: GameState, householdId: number | null): void {
  if (householdId === null) return;
  const members = state.citizens.filter((c) => c.householdId === householdId);
  if (members.length === 0) {
    returnPantry(state, householdId);
    state.households = state.households.filter((h) => h.id !== householdId);
    return;
  }
  if (members.some((m) => ageOf(state, m) >= AGE_ADULT)) return;

  // Yetim kalan çocuklar: önce akraba olan bir haneye, yoksa en az kalabalık haneye.
  const others = state.households.filter((h) => h.id !== householdId && h.homeId !== null);
  if (others.length === 0) return; // Gidecek yer yok; kendi başlarına kalırlar.
  const counts = new Map<number, number>();
  for (const c of state.citizens) if (c.householdId !== null) counts.set(c.householdId, (counts.get(c.householdId) ?? 0) + 1);
  const relatedHousehold = others.find((h) =>
    state.citizens.some((c) => c.householdId === h.id && members.some((m) => areRelated(m, c))),
  );
  const target =
    relatedHousehold ?? [...others].sort((a, b) => (counts.get(a.id) ?? 0) - (counts.get(b.id) ?? 0) || a.id - b.id)[0]!;
  for (const m of members) m.householdId = target.id;
  // Çocuklar kilerdekini de yanlarında götürür.
  const old = state.households.find((h) => h.id === householdId);
  if (old?.pantry) {
    const p = (target.pantry ??= {});
    for (const k in old.pantry) {
      const id = k as keyof typeof p;
      p[id] = (p[id] ?? 0) + (old.pantry[id] ?? 0);
    }
  }
  state.households = state.households.filter((h) => h.id !== householdId);
  addLog(state, 'log.orphansAdopted', 'info', { count: members.length, family: target.familyName });
}

/** Ay başı: yaşa ve sağlığa bağlı doğal ölümler. */
export function monthlyMortality(state: GameState): void {
  const dead: [Citizen, DeathCause][] = [];
  for (const c of state.citizens) {
    const age = ageOf(state, c);
    const sick = (100 - c.health) / 100;
    const midwife = age < AGE_CHILD && hasTech(state, 'midwifery') ? MIDWIFERY_INFANT_RISK_FACTOR : 1;
    const annual = baseAnnualMortality(age) * (1 + HEALTH_RISK_K * sick * sick) * midwife;
    if (chance(state.rng, monthly(annual))) {
      const cause: DeathCause = age < AGE_CHILD ? 'infant' : age >= AGE_ELDER ? 'oldAge' : 'illness';
      dead.push([c, cause]);
    }
  }
  for (const [c, cause] of dead) killCitizen(state, c, cause);
}

// ------------------------------------------------------------------ Konut

/** Hane çalışanlarının bu evden iş yerlerine toplam karo uzaklığı (M11 aşama 3). */
function jobDistance(state: GameState, members: readonly Citizen[], home: Building): number {
  let sum = 0;
  for (const c of members) {
    if (c.jobBuildingId === null) continue;
    const job = findBuilding(state, c.jobBuildingId);
    if (job) sum += buildingDistance(home, job);
  }
  return sum;
}

/** Listeden işlere en yakın evin sırası (eşitlikte listedeki sıra). */
function nearestHome(state: GameState, members: readonly Citizen[], homes: readonly Building[]): number {
  let best = homes.length > 0 ? 0 : -1;
  let bestDist = Infinity;
  for (let i = 0; i < homes.length; i++) {
    const d = jobDistance(state, members, homes[i]!);
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
  }
  return best;
}

/** Evi olmayan haneler boş evlere yerleşir: çalışanlarının işine en yakın olanına. */
export function settleHomeless(state: GameState): void {
  const homeless = state.households.filter((h) => h.homeId === null);
  if (homeless.length === 0) return;
  const empty = emptyHomes(state);
  for (const h of homeless) {
    if (empty.length === 0) break;
    const [home] = empty.splice(nearestHome(state, householdOf(state, h), empty), 1);
    h.homeId = home!.id;
    addLog(state, 'log.movedIn', 'good', { family: h.familyName });
  }
}

/**
 * Ay başı: kalabalık ya da kötü konuttaki haneler daha geniş boş evlere taşınır
 * (çadırdan eve geçiş). Boşalan konut yeni evliler için kullanılabilir.
 */
export function monthlyHomeUpgrades(state: GameState): void {
  const empty = emptyHomes(state);
  if (empty.length === 0) return;
  const occupancy = occupancyByHome(state);
  const capacityOf = (id: number) => {
    const b = findBuilding(state, id);
    return b ? BUILDINGS[b.type].housing?.capacity ?? 0 : 0;
  };
  // En sıkışık haneler önce taşınır.
  const candidates = state.households
    .filter((h) => h.homeId !== null)
    .map((h) => ({ h, cap: capacityOf(h.homeId!), people: occupancy.get(h.homeId!) ?? 0 }))
    .sort((a, b) => b.people / b.cap - a.people / a.cap || a.h.id - b.h.id);

  for (const { h, cap } of candidates) {
    const bigger = empty.filter((b) => (BUILDINGS[b.type].housing?.capacity ?? 0) > cap);
    if (bigger.length === 0) continue;
    const newHome = bigger[nearestHome(state, householdOf(state, h), bigger)]!;
    empty.splice(empty.indexOf(newHome), 1);
    const oldHome = findBuilding(state, h.homeId!);
    h.homeId = newHome.id;
    if (oldHome) empty.push(oldHome);
    addLog(state, 'log.movedUp', 'good', { family: h.familyName });
  }

  // İşe yakın taşınma: küçük olmayan boş bir ev çalışanların yolunu belirgin kısaltıyorsa.
  for (const h of state.households) {
    if (h.homeId === null || empty.length === 0) continue;
    const oldHome = findBuilding(state, h.homeId);
    if (!oldHome) continue;
    const cap = capacityOf(oldHome.id);
    const members = householdOf(state, h);
    const now = jobDistance(state, members, oldHome);
    if (now < COMMUTE.moveMin) continue;
    const fits = empty.filter((b) => (BUILDINGS[b.type].housing?.capacity ?? 0) >= cap);
    const idx = nearestHome(state, members, fits);
    if (idx === -1) continue;
    const newHome = fits[idx]!;
    if (now - jobDistance(state, members, newHome) < COMMUTE.moveMin) continue;
    empty.splice(empty.indexOf(newHome), 1, oldHome);
    h.homeId = newHome.id;
    addLog(state, 'log.movedCloser', 'info', { family: h.familyName });
  }
}

function householdOf(state: GameState, h: Household): Citizen[] {
  return state.citizens.filter((c) => c.householdId === h.id);
}

// ------------------------------------------------------------------ Evlilik

function isEligibleSingle(state: GameState, c: Citizen): boolean {
  if (c.spouseId !== null || ageOf(state, c) < MARRIAGE_MIN_AGE) return false;
  if (c.widowedTick !== null && state.tick - c.widowedTick < yearsToTicks(WIDOW_MOURNING_YEARS)) return false;
  return true;
}

/** Dul kalmış ve evinde başkaları (çocukları) yaşayan kişi: evi o yönetir. */
function isHouseholdHead(state: GameState, c: Citizen): boolean {
  if (c.widowedTick === null || c.householdId === null) return false;
  return state.citizens.some((o) => o !== c && o.householdId === c.householdId);
}

/**
 * Ay başı evlilikler (GDD 5.3). Genç çiftler için BOŞ EV gerekir; bu, doğum
 * oranını oyuncunun ev inşa ederek dolaylı yönetmesini sağlar. Dul kalmış ve
 * evi olan kişi evlenirse yeni eş onun evine taşınır.
 */
export function monthlyMarriages(state: GameState): void {
  const singles = state.citizens.filter((c) => isEligibleSingle(state, c));
  const women = singles.filter((c) => c.gender === 'F').sort((a, b) => a.birthTick - b.birthTick || a.id - b.id);
  const men = singles.filter((c) => c.gender === 'M');
  const freeHomes = emptyHomes(state);
  const taken = new Set<number>();

  for (const woman of women) {
    if (taken.has(woman.id)) continue;
    const wAge = ageOf(state, woman);
    let best: Citizen | null = null;
    let bestGap = Infinity;
    for (const man of men) {
      if (taken.has(man.id) || areRelated(woman, man)) continue;
      const gap = Math.abs(ageOf(state, man) - wAge);
      if (gap <= MARRIAGE_MAX_AGE_GAP && gap < bestGap) {
        best = man;
        bestGap = gap;
      }
    }
    if (!best) continue;

    const womanHead = isHouseholdHead(state, woman);
    const manHead = isHouseholdHead(state, best);
    if (womanHead && manHead) continue; // İki ayrı evi birleştirmek M1'de yok.

    let household: Household | undefined;
    if (womanHead || manHead) {
      const head = womanHead ? woman : best;
      household = state.households.find((h) => h.id === head.householdId);
    } else if (freeHomes.length > 0) {
      if (!chance(state.rng, MARRIAGE_MONTHLY_CHANCE)) continue;
      const [home] = freeHomes.splice(nearestHome(state, [woman, best], freeHomes), 1);
      household = createHousehold(state, best.familyName, home!.id);
    }
    if (!household) continue;
    if ((womanHead || manHead) && !chance(state.rng, MARRIAGE_MONTHLY_CHANCE)) continue;

    marry(state, woman, best, household);
    taken.add(woman.id);
    taken.add(best.id);
  }
}

function marry(state: GameState, woman: Citizen, man: Citizen, household: Household): void {
  const oldHouseholds = [woman.householdId, man.householdId];
  woman.spouseId = man.id;
  man.spouseId = woman.id;
  // Kadın kocasının soyadını alır; hane de o adla anılır (dulun evine gelen koca da olsa).
  // Kadının önceki evlilikten çocukları kendi soyadlarını korur.
  woman.familyName = man.familyName;
  household.familyName = man.familyName;
  woman.householdId = household.id;
  man.householdId = household.id;
  state.stats.marriages++;
  if (hasPriest(state)) weddingJoy(woman, man);
  addLog(state, 'log.marriage', 'good', { groom: man.firstName, bride: woman.firstName, family: household.familyName });
  for (const id of oldHouseholds) if (id !== household.id) cleanupHousehold(state, id);
}

// ------------------------------------------------------------------ Doğum

/** Ay başı: evli kadınlar için gebelik olasılığı (GDD 5.4). */
export function monthlyConceptions(state: GameState): void {
  const occupancy = occupancyByHome(state);
  const homeOf = new Map(state.households.map((h) => [h.id, h.homeId]));

  for (const woman of state.citizens) {
    if (woman.gender !== 'F' || woman.spouseId === null || woman.pregnancy) continue;
    const ageFactor = fertilityAgeFactor(ageOf(state, woman));
    if (ageFactor <= 0) continue;
    // Doğumlar arası asgari süre gebeliği de içerir: gebe kalmak için doğumdan sonra (18 − 9) ay beklenir.
    const minGap = (MIN_MONTHS_BETWEEN_BIRTHS - PREGNANCY_MONTHS) * TICKS_PER_MONTH;
    if (woman.lastBirthTick !== null && state.tick - woman.lastBirthTick < minGap) continue;
    const husband = findCitizen(state, woman.spouseId);
    if (!husband) continue;

    const homeId = woman.householdId !== null ? homeOf.get(woman.householdId) ?? null : null;
    let crowd = 0.3; // açıkta yaşayan aile
    if (homeId !== null) {
      const home = findBuilding(state, homeId);
      const capacity = home ? BUILDINGS[home.type].housing?.capacity ?? 1 : 1;
      crowd = crowdingFactor(occupancy.get(homeId) ?? 0, capacity);
    }
    const nourish = Math.min(1, woman.nourishment / 60);
    const mood = HAPPINESS_FERTILITY_MIN + (HAPPINESS_FERTILITY_RANGE * woman.happiness) / 100;
    const annual = BASE_ANNUAL_CONCEPTION * ageFactor * crowd * nourish * (woman.health / 100) * mood;
    if (chance(state.rng, monthly(annual))) {
      woman.pregnancy = { conceivedTick: state.tick, fatherId: husband.id };
    }
  }
}

/** Günlük: vakti gelen doğumlar. */
export function dailyBirths(state: GameState): void {
  const due = state.citizens.filter(
    (c) => c.pregnancy && state.tick - c.pregnancy.conceivedTick >= PREGNANCY_MONTHS * TICKS_PER_MONTH,
  );
  for (const mother of due) {
    const fatherId = mother.pregnancy!.fatherId;
    mother.pregnancy = null;
    mother.lastBirthTick = state.tick;
    // Ebelik (M6) doğum risklerini azaltır.
    const riskMult = (1 + (100 - mother.health) / 100) * (hasTech(state, 'midwifery') ? MIDWIFERY_BIRTH_RISK_FACTOR : 1);

    if (chance(state.rng, STILLBIRTH_RISK * riskMult)) {
      state.stats.deaths.childbirth++;
      addLog(state, 'log.stillbirth', 'bad', { mother: fullName(mother) });
    } else {
      const gender = nextFloat(state.rng) < 0.5 ? 'M' : 'F';
      const father = findCitizen(state, fatherId) ?? null;
      const baby = createCitizen(state, {
        firstName: pick(state.rng, gender === 'M' ? MALE_NAMES : FEMALE_NAMES) ?? 'Bebek',
        familyName: father?.familyName ?? mother.familyName,
        gender,
        age: 0,
        householdId: mother.householdId,
        father,
        mother,
      });
      if (!father) baby.ancestors[0] = fatherId; // ölmüş babanın kimliği de akrabalıkta sayılsın
      state.stats.births++;
      addLog(state, 'log.birth', 'good', { name: baby.firstName, family: mother.familyName });
    }

    if (chance(state.rng, MATERNAL_DEATH_RISK * riskMult)) killCitizen(state, mother, 'childbirth');
  }
}
