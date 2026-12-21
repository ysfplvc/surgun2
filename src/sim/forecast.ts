import { TICKS_PER_DAY } from '../data/calendar';
import { buildingRect } from './placement';
import { depositKind, depositLeft } from './deposits';
import { BUILDINGS } from '../data/buildings';
import { DAYS_PER_YEAR, MONTHS } from '../data/calendar';
import {
  ALERT_FOOD_CRITICAL_MONTHS,
  ALERT_FOOD_LOW_MONTHS,
  ALERT_SICK,
  ALERT_STORAGE_FULL,
  ALERT_UNHAPPY,
  CHILD_CLOTHES_WEAR,
} from '../data/economy';
import {
  AGE_ADULT,
  AGE_RETIRE,
  AGE_WORK,
  FIREWOOD_PER_HOUSE_PER_COLD_MONTH,
  HARSH_WINTER_FIREWOOD_MULTIPLIER,
  STARVING_THRESHOLD,
} from '../data/population';
import { dateFromTick } from './calendar';
import { ageOf, foodMonthsLeft } from './queries';
import type { Building, GameState } from './state';
import { storageUse } from './storage';
import { averageHappiness } from './systems/happiness';
import { canWork } from './systems/workforce';
import { JOBS } from '../data/jobs';
import { ALERT_PILE_FULL } from '../data/economy';
import type { ResourceId } from '../data/resources';
import { pileCapacity } from './systems/agents';

/**
 * Oyuncuya görünen tahminler (GDD 17.3) ve uyarılar (GDD 18).
 * Hepsi durumdan türetilir; durumu değiştirmez.
 */

export interface Forecast {
  /** Mevcut gıda kaç ay yeter? */
  foodMonths: number;
  /** Önümüzdeki 12 ay (bir kış) için gereken yakacak, bugünkü evlerle. */
  firewoodNeeded: number;
  /** Yakacak + kütük bu ihtiyacın ne kadarını karşılar (1 = tamamı). */
  firewoodCoverage: number;
  /** Önümüzdeki 12 ayda aleti eskiyecek çalışan / aleti olan çalışan. */
  toolsExpiring: number;
  toolHolders: number;
  /** Önümüzdeki 12 ayda giysisi eskiyecek köylü. */
  clothesExpiring: number;
  /** Önümüzdeki 5 yılda emekli olacaklar ve çalışma yaşına girecekler. */
  retiringSoon: number;
  joiningSoon: number;
  /** Şu an çalışabilen köylü. */
  workforce: number;
}

/** Bir ayın yakacak ihtiyacı (bugünkü dolu evlerle). */
function firewoodPerColdUnit(state: GameState): number {
  const occupied = new Set(state.households.map((h) => h.homeId));
  let need = 0;
  for (const b of state.buildings) {
    if (!occupied.has(b.id)) continue;
    need += FIREWOOD_PER_HOUSE_PER_COLD_MONTH * (BUILDINGS[b.type].housing?.heatMultiplier ?? 1);
  }
  return need;
}

export function forecast(state: GameState): Forecast {
  const perUnit = firewoodPerColdUnit(state);
  const harsh = state.weather.harshWinter ? HARSH_WINTER_FIREWOOD_MULTIPLIER : 1;
  const winterCold = MONTHS.reduce((s, m) => s + m.cold, 0);
  const firewoodNeeded = perUnit * winterCold * harsh;
  const fuel = state.resources.firewood + state.resources.logs;

  let toolsExpiring = 0;
  let toolHolders = 0;
  let clothesExpiring = 0;
  let retiringSoon = 0;
  let joiningSoon = 0;
  let workforce = 0;
  for (const c of state.citizens) {
    const age = ageOf(state, c);
    if (c.jobBuildingId !== null && c.tool > 0) {
      toolHolders++;
      if (c.tool <= DAYS_PER_YEAR) toolsExpiring++;
    }
    const clothesDays = c.clothes / (age < AGE_ADULT ? CHILD_CLOTHES_WEAR : 1);
    if (c.clothes > 0 && clothesDays <= DAYS_PER_YEAR) clothesExpiring++;
    if (age >= AGE_RETIRE - 5 && age < AGE_RETIRE) retiringSoon++;
    if (age >= AGE_WORK - 5 && age < AGE_WORK) joiningSoon++;
    if (canWork(state, c)) workforce++;
  }

  return {
    foodMonths: foodMonthsLeft(state),
    firewoodNeeded,
    firewoodCoverage: firewoodNeeded > 0 ? fuel / firewoodNeeded : Infinity,
    toolsExpiring,
    toolHolders,
    clothesExpiring,
    retiringSoon,
    joiningSoon,
    workforce,
  };
}

export type AlertLevel = 'critical' | 'warning';

export interface Alert {
  /** Metin anahtarı; aynı uyarıyı ayırt etmek için de kullanılır. */
  key: string;
  level: AlertLevel;
  params?: Record<string, string | number>;
}

/**
 * İş yeri uyarıları (M11): işçisi eksik binalar, girdi malı biten atölyeler, ürünü taşınmadığı
 * için duran binalar, genel işçi ve depocu kalmaması. Bina adı `place` parametresinde (metin
 * anahtarı) verilir; birden çok bina varsa ilki ve sayısı.
 */
function workplaceAlerts(state: GameState, alerts: Alert[], idle: number): void {
  const staff = new Map<number, number>();
  for (const c of state.citizens) if (c.jobBuildingId !== null) staff.set(c.jobBuildingId, (staff.get(c.jobBuildingId) ?? 0) + 1);
  const short: Building[] = [];
  const starved: Building[] = [];
  const blocked: Building[] = [];
  const depleted: Building[] = [];
  let haulers = 0;
  for (const b of state.buildings) {
    if (!b.complete) continue;
    const id = BUILDINGS[b.type].job;
    if (!id) continue;
    const have = staff.get(b.id) ?? 0;
    if (id === 'hauler') haulers += have;
    if (b.desiredWorkers > have) short.push(b);
    const deposit = depositKind(b.type);
    if (deposit && depositLeft(state, buildingRect(b), deposit) < 1) depleted.push(b);
    if (have === 0) continue;
    const def = JOBS[id];
    if (def.input) {
      // Tarifin her girdisi ya iş yerinde ya depoda olmalı; yedek tarif (altInput) de sayılır.
      const available = (recipe: Partial<Record<ResourceId, number>>) =>
        (Object.entries(recipe) as [ResourceId, number][]).every(([r, need]) => (b.input?.[r] ?? 0) >= need * 0.5 || state.resources[r] >= 1);
      if (!available(def.input) && !(def.altInput && available(def.altInput))) starved.push(b);
    }
    if (b.pile) {
      for (const k in b.pile) {
        const r = k as ResourceId;
        if ((b.pile[r] ?? 0) >= pileCapacity(b, r) * ALERT_PILE_FULL) {
          blocked.push(b);
          break;
        }
      }
    }
  }
  const named = (key: string, list: Building[]) => {
    if (list.length === 0) return;
    alerts.push({ key: list.length > 1 ? `${key}Many` : key, level: 'warning', params: { place: BUILDINGS[list[0]!.type].nameKey, count: list.length - 1 } });
  };
  named('alert.noWorkers', short);
  named('alert.noInput', starved);
  named('alert.pileFull', blocked);
  named('alert.depleted', depleted);
  if (idle === 0 && haulers === 0 && state.citizens.length >= 20) alerts.push({ key: 'alert.noHaulers', level: 'warning' });
}

/** Şu an geçerli uyarılar, önce kritikler. */
export function activeAlerts(state: GameState, f: Forecast = forecast(state)): Alert[] {
  const alerts: Alert[] = [];
  if (state.citizens.length === 0) return alerts;

  const starving = state.citizens.filter((c) => c.nourishment < STARVING_THRESHOLD).length;
  if (starving > 0) alerts.push({ key: 'alert.starving', level: 'critical', params: { count: starving } });
  if (f.foodMonths < ALERT_FOOD_CRITICAL_MONTHS) {
    alerts.push({ key: 'alert.foodCritical', level: 'critical', params: { months: f.foodMonths.toFixed(1) } });
  } else if (f.foodMonths < ALERT_FOOD_LOW_MONTHS) {
    alerts.push({ key: 'alert.foodLow', level: 'warning', params: { months: f.foodMonths.toFixed(1) } });
  }

  const month = dateFromTick(state.tick).month;
  const cold = MONTHS[month]!.cold > 0;
  // Sonbahar ve kışta yetmiyorsa uyar; yazın yalnızca yarısı bile yoksa.
  const lateYear = month >= 6;
  if (f.firewoodCoverage < (lateYear ? 1 : 0.5)) {
    const percent = Math.floor(f.firewoodCoverage * 100);
    // Soğuk aydayken bir aylık yakacak bile yoksa kritik.
    const fuel = state.resources.firewood + state.resources.logs;
    const critical = cold && fuel < firewoodPerColdUnit(state);
    alerts.push({ key: critical ? 'alert.noFirewood' : 'alert.firewoodLow', level: critical ? 'critical' : 'warning', params: { percent } });
  }

  const homeless = state.households.filter((h) => h.homeId === null).length;
  if (homeless > 0) alerts.push({ key: 'alert.homeless', level: cold ? 'critical' : 'warning', params: { count: homeless } });

  const use = storageUse(state);
  const capacity = use.capacity.general + use.capacity.food + use.capacity.goods;
  if (capacity > 0 && (use.food + use.goods) / capacity >= ALERT_STORAGE_FULL) {
    alerts.push({ key: 'alert.storageFull', level: 'warning' });
  }

  const noTools = state.citizens.filter((c) => c.jobBuildingId !== null && c.tool <= 0).length;
  if (noTools > 0) alerts.push({ key: 'alert.noTools', level: 'warning', params: { count: noTools } });
  const noClothes = state.citizens.filter((c) => c.clothes <= 0).length;
  if (noClothes > 0) alerts.push({ key: 'alert.noClothes', level: 'warning', params: { count: noClothes } });

  // İnşaatı genel işçiler yapar; hepsi bir işe atanmışsa inşaat durur.
  const idle = state.citizens.filter((c) => c.jobBuildingId === null && canWork(state, c)).length;
  const builders = state.citizens.some((c) => c.jobBuildingId !== null && state.buildings.some((b) => b.id === c.jobBuildingId && b.type === 'builder_hut'));
  if (idle === 0 && !builders && state.buildings.some((b) => !b.complete || b.upgrade)) {
    alerts.push({ key: 'alert.noBuilders', level: 'warning' });
  }

  workplaceAlerts(state, alerts, idle);

  // M5: salgın, yangın, mutsuzluk
  const burning = state.buildings.filter((b) => b.burning > 0).length;
  if (burning > 0) alerts.push({ key: 'alert.fire', level: 'critical', params: { count: burning } });
  const sick = state.citizens.filter((c) => c.illness).length;
  const plague = state.citizens.filter((c) => c.illness?.disease === 'plague').length;
  if (plague > 0) alerts.push({ key: 'alert.plague', level: 'critical', params: { count: plague } });
  else if (sick >= ALERT_SICK) alerts.push({ key: 'alert.sick', level: 'warning', params: { count: sick } });
  const mood = averageHappiness(state);
  if (mood < ALERT_UNHAPPY) alerts.push({ key: 'alert.unhappy', level: 'warning', params: { percent: Math.round(mood) } });

  // M6: lordun isteğinin son teslimi yaklaşıyor.
  const req = state.progress.request;
  if (req) {
    const days = Math.ceil((req.deadlineTick - state.tick) / TICKS_PER_DAY);
    if (days <= 60) alerts.push({ key: 'alert.lord', level: 'warning', params: { days } });
  }

  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1));
}
