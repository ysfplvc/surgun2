import { BUILDINGS } from '../../data/buildings';
import { TICKS_PER_MONTH } from '../../data/calendar';
import {
  AGE_ADULT,
  AGE_CHILD,
  AGE_ELDER,
  AGE_RETIRE,
  AGE_WORK,
  CHILD_HELP,
  ELDER_EFFICIENCY_LOSS_PER_YEAR,
  ELDER_MIN_EFFICIENCY,
  HUNGRY_EFFICIENCY,
  LATE_PREGNANCY_EFFICIENCY,
  PREGNANCY_MONTHS,
  STARVING_THRESHOLD,
  YOUTH_EFFICIENCY,
} from '../../data/population';
import { NO_TOOL_EFFICIENCY } from '../../data/economy';
import { EDUCATED_EFFICIENCY } from '../../data/progress';
import { DISEASES, HAPPINESS_EFFICIENCY_RANGE } from '../../data/society';
import { COMMUTE } from '../../data/agents';
import { buildingDistance } from '../placement';
import { ageOf } from '../queries';
import type { Building, Citizen, GameState } from '../state';

/** Bu sağlığın altındaki köylü yatağa düşer, çalışamaz. */
const MIN_HEALTH_TO_WORK = 20;

export function canWork(state: GameState, c: Citizen): boolean {
  const age = ageOf(state, c);
  if (c.illness && DISEASES[c.illness.disease].efficiency <= 0) return false; // yatağa düşen hasta
  return age >= AGE_WORK && age < AGE_RETIRE && c.health >= MIN_HEALTH_TO_WORK;
}

/**
 * Okulda olmayan 5–9 yaş çocuk genel işçi gibi hafif işlerde yardım eder (M11). Mesleğe
 * atanmaz; işçi sayılarına girmez.
 */
export function canHelp(state: GameState, c: Citizen): boolean {
  const age = ageOf(state, c);
  if (age < AGE_CHILD || age >= AGE_WORK || c.inSchool) return false;
  if (c.illness && DISEASES[c.illness.disease].efficiency <= 0) return false;
  return c.health >= MIN_HEALTH_TO_WORK;
}

/** Köylünün bugünkü verimi (0..1+). */
export function efficiency(state: GameState, c: Citizen): number {
  const age = ageOf(state, c);
  let e = 1;
  const child = age < AGE_WORK;
  if (child) e *= CHILD_HELP.efficiency;
  else if (age < AGE_ADULT) e *= YOUTH_EFFICIENCY;
  else if (age >= AGE_ELDER) e *= Math.max(ELDER_MIN_EFFICIENCY, 1 - (age - AGE_ELDER) * ELDER_EFFICIENCY_LOSS_PER_YEAR);
  e *= 0.5 + 0.5 * (c.health / 100);
  if (c.nourishment < STARVING_THRESHOLD) e *= HUNGRY_EFFICIENCY;
  if (c.pregnancy && state.tick - c.pregnancy.conceivedTick >= (PREGNANCY_MONTHS - 2) * TICKS_PER_MONTH) {
    e *= LATE_PREGNANCY_EFFICIENCY;
  }
  // Çocuğun hafif işi alet istemez.
  if (c.tool <= 0 && !child) e *= NO_TOOL_EFFICIENCY;
  if (c.educated && age >= AGE_ADULT) e *= EDUCATED_EFFICIENCY;
  if (c.illness) e *= DISEASES[c.illness.disease].efficiency;
  // Mutluluk: 0 → %85, 50 → %100, 100 → %115 (GDD 11)
  e *= 1 - HAPPINESS_EFFICIENCY_RANGE / 2 + (HAPPINESS_EFFICIENCY_RANGE * c.happiness) / 100;
  return e;
}

/** Evi olmayan köylünün işe uzaklığı (uzak sayılır, önce o çıkarılır). */
const NO_HOME_DISTANCE = 1000;

/** Hane kimliği → oturduğu konut binası. */
function homesOf(state: GameState, buildingById: Map<number, Building>): Map<number, Building> {
  const homes = new Map<number, Building>();
  for (const h of state.households) {
    const home = h.homeId !== null ? buildingById.get(h.homeId) : undefined;
    if (home) homes.set(h.id, home);
  }
  return homes;
}

/** Köylünün evinden binaya karo uzaklığı (M11 aşama 3). */
function commute(homes: Map<number, Building>, c: Citizen, b: Building): number {
  const home = c.householdId !== null ? homes.get(c.householdId) : undefined;
  return home ? buildingDistance(home, b) : NO_HOME_DISTANCE;
}

/** Köylünün evinden iş yerine karo uzaklığı (iş yeri kartı için). Evi ya da işi yoksa null. */
export function commuteOf(state: GameState, c: Citizen): number | null {
  if (c.jobBuildingId === null || c.householdId === null) return null;
  const job = state.buildings.find((b) => b.id === c.jobBuildingId);
  const hh = state.households.find((h) => h.id === c.householdId);
  const home = hh?.homeId != null ? state.buildings.find((b) => b.id === hh.homeId) : undefined;
  return job && home ? buildingDistance(home, job) : null;
}

/**
 * Banished tarzı atama: oyuncu her binaya işçi SAYISI verir, kimin gideceğini
 * oyun seçer: binaya en yakın oturan uygun köylü (M11 aşama 3). Mevcut atamalar
 * mümkün olduğunca korunur (köylüler her gün iş değiştirmesin). Deterministiktir:
 * eşitlikte kimlik sırası.
 */
export function assignWorkers(state: GameState): void {
  const buildingById = new Map(state.buildings.map((b) => [b.id, b]));
  const homes = homesOf(state, buildingById);
  const assigned = new Map<number, Citizen[]>();

  // 1) Geçersiz atamaları temizle.
  for (const c of state.citizens) {
    if (c.jobBuildingId === null) continue;
    const b = buildingById.get(c.jobBuildingId);
    if (!b || !b.complete || !canWork(state, c) || b.desiredWorkers <= 0) {
      c.jobBuildingId = null;
      delete c.pinned;
      continue;
    }
    const list = assigned.get(b.id) ?? [];
    list.push(c);
    assigned.set(b.id, list);
  }

  // 2) Fazla işçileri çıkar (evi en uzak olanlar önce; oyuncunun seçtikleri en son).
  for (const [buildingId, list] of assigned) {
    const b = buildingById.get(buildingId)!;
    if (list.length <= b.desiredWorkers) continue;
    list.sort((x, y) => Number(!!x.pinned) - Number(!!y.pinned) || commute(homes, y, b) - commute(homes, x, b) || x.id - y.id);
    const removed = list.splice(0, list.length - b.desiredWorkers);
    for (const c of removed) {
      c.jobBuildingId = null;
      delete c.pinned;
    }
  }

  // 3) Eksikleri boştaki işçilerle doldur: binaya en yakın oturan önce.
  const pool = state.citizens.filter((c) => c.jobBuildingId === null && canWork(state, c));
  const penalty = new Map(pool.map((c) => [c.id, Math.max(0, 1 - efficiency(state, c)) * COMMUTE.efficiencyWeight]));
  for (const b of state.buildings) {
    if (pool.length === 0) break;
    if (!b.complete || b.desiredWorkers <= 0 || !BUILDINGS[b.type].job) continue;
    let have = assigned.get(b.id)?.length ?? 0;
    while (have < b.desiredWorkers && pool.length > 0) {
      let best = 0;
      let bestDist = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const d = commute(homes, pool[i]!, b) + penalty.get(pool[i]!.id)!;
        if (d < bestDist) {
          bestDist = d;
          best = i;
        }
      }
      pool[best]!.jobBuildingId = b.id;
      pool.splice(best, 1);
      have++;
    }
  }
}

/**
 * Ay başı: iki işçi işlerini değiştirince ikisinin toplam ev–iş yolu en az
 * `COMMUTE.swapMin` karo kısalıyorsa değiştirirler (M11 aşama 3). Meslekler arasında
 * deneyim olmadığı için değişim verimi düşürmez.
 */
export function monthlyCommute(state: GameState): void {
  const buildingById = new Map(state.buildings.map((b) => [b.id, b]));
  const homes = homesOf(state, buildingById);
  // Oyuncunun kendi seçtiği işçiler takasa girmez (M11 aşama 6).
  const workers = state.citizens.filter(
    (c) => c.jobBuildingId !== null && !c.pinned && c.householdId !== null && homes.has(c.householdId),
  );
  const jobOf = (c: Citizen) => buildingById.get(c.jobBuildingId!)!;
  for (let pass = 0; pass < 3; pass++) {
    let changed = false;
    for (let i = 0; i < workers.length; i++) {
      const a = workers[i]!;
      for (let j = i + 1; j < workers.length; j++) {
        const b = workers[j]!;
        if (a.jobBuildingId === b.jobBuildingId) continue;
        const ja = jobOf(a);
        const jb = jobOf(b);
        const gain = commute(homes, a, ja) + commute(homes, b, jb) - commute(homes, a, jb) - commute(homes, b, ja);
        if (gain < COMMUTE.swapMin) continue;
        const t = a.jobBuildingId;
        a.jobBuildingId = b.jobBuildingId;
        b.jobBuildingId = t;
        changed = true;
      }
    }
    if (!changed) break;
  }
}

/**
 * İşçi seçimi için adaylar (M11 aşama 6): çalışabilen, bu binada çalışmayan herkes;
 * evi binaya en yakın olan önce. Evsizler sonda.
 */
export function workerCandidates(state: GameState, b: Building): { citizen: Citizen; distance: number | null }[] {
  const buildingById = new Map(state.buildings.map((x) => [x.id, x]));
  const homes = homesOf(state, buildingById);
  return state.citizens
    .filter((c) => c.jobBuildingId !== b.id && canWork(state, c))
    .map((c) => {
      const home = c.householdId !== null ? homes.get(c.householdId) : undefined;
      return { citizen: c, distance: home ? buildingDistance(home, b) : null };
    })
    .sort((x, y) => (x.distance ?? NO_HOME_DISTANCE) - (y.distance ?? NO_HOME_DISTANCE) || x.citizen.id - y.citizen.id);
}

/** Atanmamış ama çalışabilen köylüler: genel işçiler (inşaat). */
export function laborers(state: GameState): Citizen[] {
  return state.citizens.filter((c) => c.jobBuildingId === null && canWork(state, c));
}
