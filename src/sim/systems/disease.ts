import { BUILDINGS } from '../../data/buildings';
import { BATH_DISEASE_FACTOR } from '../../data/progress';
import {
  COUGH_MONTHLY_CHANCE,
  DISEASES,
  DYSENTERY_MIN_POPULATION,
  DYSENTERY_MONTHLY_CHANCE,
  HERBS_PER_PATIENT_DAY,
  PLAGUE_VILLAGE_SPREAD,
  TREATED_RECOVERY_SPEED,
  WELL_DYSENTERY_FACTOR,
  type DiseaseId,
} from '../../data/society';
import { yearsToTicks } from '../calendar';
import { addLog } from '../log';
import { findBuilding, occupancyByHome } from '../queries';
import { chance, pick } from '../rng';
import type { Citizen, GameState } from '../state';
import type { ServiceCoverage } from './services';

/**
 * Hastalıklar (GDD 10): kış öksürüğü, ishal ve salgın.
 *  - Öksürük soğuk aylarda, ishal kuyusuz ve kalabalık evlerde kendiliğinden çıkar.
 *  - Salgın yalnızca tüccar ve göçmenlerle gelir.
 *  - Hepsi aynı evde ve aynı iş yerinde bulaşır; salgın köy içinde de yayılır.
 *  - Şifacı (şifalı bitkiyle) hastalığı hafifletir ve kısaltır.
 * Sağlık kaybı health.ts'te uygulanır (ölüm sebebi "disease").
 */

/** Köylüyü hastalandırır (bağışıklığı yoksa). Hastalandıysa true. */
export function infect(state: GameState, c: Citizen, disease: DiseaseId): boolean {
  if (c.illness) return false;
  if ((c.immunity[disease] ?? 0) > state.tick) return false;
  c.illness = { disease, days: DISEASES[disease].days, treated: false };
  state.stats.illnesses++;
  return true;
}

function sickCount(state: GameState, disease: DiseaseId): number {
  return state.citizens.filter((c) => c.illness?.disease === disease).length;
}

/** Ay başı: kendiliğinden çıkan hastalıklar. */
export function monthlyDisease(state: GameState, cold: number, coverage: ServiceCoverage): void {
  const coughBefore = sickCount(state, 'cough');
  const dysBefore = sickCount(state, 'dysentery');

  // Hamamın yakınındaki evlerde hastalık daha az çıkar (M6).
  const homeOfHousehold = new Map(state.households.map((h) => [h.id, h.homeId]));
  const bathed = (homeId: number | null | undefined) => (homeId != null && coverage.bath.has(homeId) ? BATH_DISEASE_FACTOR : 1);
  if (cold > 0) {
    for (const c of state.citizens) {
      const home = c.householdId !== null ? homeOfHousehold.get(c.householdId) : null;
      if (chance(state.rng, COUGH_MONTHLY_CHANCE * cold * bathed(home))) infect(state, c, 'cough');
    }
  }

  if (state.citizens.length >= DYSENTERY_MIN_POPULATION) {
    const occupancy = occupancyByHome(state);
    for (const h of state.households) {
      if (h.homeId === null) continue;
      const home = findBuilding(state, h.homeId);
      const capacity = home ? BUILDINGS[home.type].housing?.capacity ?? 1 : 1;
      const crowd = Math.min(2, (occupancy.get(h.homeId) ?? 0) / capacity);
      const p = DYSENTERY_MONTHLY_CHANCE * crowd * (coverage.well.has(h.homeId) ? WELL_DYSENTERY_FACTOR : 1) * bathed(h.homeId);
      if (!chance(state.rng, p)) continue;
      const members = state.citizens.filter((c) => c.householdId === h.id);
      const first = pick(state.rng, members);
      if (first) infect(state, first, 'dysentery');
    }
  }

  const cough = sickCount(state, 'cough') - coughBefore;
  const dys = sickCount(state, 'dysentery') - dysBefore;
  if (cough >= 3) addLog(state, 'log.disease.cough', 'warn', { count: cough });
  if (dys > 0) addLog(state, 'log.disease.dysentery', 'warn', { count: dys });
}

/**
 * Günlük: bulaşma, şifacı bakımı ve iyileşme. Bakılan hastanın `treated`
 * bayrağı açılır; sağlık kaybı health.ts'te buna göre azalır.
 */
export function dailyDisease(state: GameState, coverage: ServiceCoverage): void {
  const sick = state.citizens.filter((c) => c.illness);
  if (sick.length === 0) return;

  // ---- Bulaşma ----
  const byHousehold = new Map<number, Citizen[]>();
  const byJob = new Map<number, Citizen[]>();
  const add = (map: Map<number, Citizen[]>, key: number, c: Citizen) => {
    const list = map.get(key);
    if (list) list.push(c);
    else map.set(key, [c]);
  };
  for (const c of state.citizens) {
    if (c.householdId !== null) add(byHousehold, c.householdId, c);
    if (c.jobBuildingId !== null) add(byJob, c.jobBuildingId, c);
  }
  const newCases: [Citizen, DiseaseId][] = [];
  for (const s of sick) {
    const d = s.illness!.disease;
    const def = DISEASES[d];
    for (const other of byHousehold.get(s.householdId ?? -1) ?? []) {
      if (other !== s && chance(state.rng, def.householdSpread)) newCases.push([other, d]);
    }
    if (s.jobBuildingId !== null && def.efficiency > 0) {
      for (const other of byJob.get(s.jobBuildingId) ?? []) {
        if (other !== s && chance(state.rng, def.workSpread)) newCases.push([other, d]);
      }
    }
    if (d === 'plague') {
      const other = pick(state.rng, state.citizens);
      if (other && chance(state.rng, PLAGUE_VILLAGE_SPREAD * state.citizens.length)) newCases.push([other, d]);
    }
  }
  let plagueCases = 0;
  for (const [c, d] of newCases) if (infect(state, c, d) && d === 'plague') plagueCases++;
  if (plagueCases > 0) addLog(state, 'log.disease.plagueSpread', 'bad', { count: plagueCases });

  // ---- Şifacı: en ağır hastalar önce (salgın, sonra düşük sağlık) ----
  const patients = state.citizens
    .filter((c) => c.illness)
    .sort((a, b) => DISEASES[b.illness!.disease].healthLoss - DISEASES[a.illness!.disease].healthLoss || a.health - b.health || a.id - b.id);
  let capacity = coverage.healerCapacity;
  for (const p of patients) {
    // Şifacı ancak kulübesine gelip muayene olan hastaya bakar (M9: köylü gerçekten yürür).
    const canTreat = !!p.illness!.visited && capacity >= 1 && state.resources.herbs >= HERBS_PER_PATIENT_DAY;
    p.illness!.treated = canTreat;
    if (canTreat) {
      capacity -= 1;
      state.resources.herbs -= HERBS_PER_PATIENT_DAY;
    }
  }

  // ---- İyileşme ----
  for (const p of patients) {
    const ill = p.illness!;
    ill.days -= ill.treated ? TREATED_RECOVERY_SPEED : 1;
    if (ill.days <= 0) {
      p.immunity[ill.disease] = state.tick + yearsToTicks(DISEASES[ill.disease].immunityYears);
      p.illness = null;
    }
  }
}
