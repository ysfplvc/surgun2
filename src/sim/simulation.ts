import { TICKS_PER_DAY, TICKS_PER_REAL_SECOND_AT_1X } from '../data/calendar';
import { useMapOf } from './map';
import { dateFromTick, isDayStart, isMonthStart, monthDef } from './calendar';
import type { GameState } from './state';
import { dailyConsumption } from './systems/consumption';
import { dailyConstruction, isSite } from './systems/construction';
import { monthlyFarming } from './systems/farming';
import { dailyDisease, monthlyDisease } from './systems/disease';
import { dailyEvents, monthlyEvents } from './systems/events';
import { dailyFire } from './systems/fire';
import { dailyHappiness, happinessContext } from './systems/happiness';
import { dailyHealth } from './systems/health';
import { dailyServices } from './systems/services';
import { monthlyWild } from './wild';
import { monthlyWildlife } from './wildlife';
import { monthlyPaths } from './paths';
import { dailyLivestock, monthlyLivestock } from './systems/livestock';
import { dailyKnowledge, dailySchool, monthlyProgress } from './systems/progress';
import { DUTY_SMOOTHING, PRESENCE_FULL, SITE_PRESENCE_FULL, STEADY_PRESENCE_FULL } from '../data/agents';
import {
  dailyBirths,
  monthlyConceptions,
  monthlyHomeUpgrades,
  monthlyMarriages,
  monthlyMortality,
  settleHomeless,
} from './systems/lifecycle';
import { monthlyOutputLog, runProduction, type WorkDay } from './systems/production';
import { homeOf, travelFactor } from './systems/logistics';
import { recordHistory } from './systems/history';
import { monthlyNature } from './systems/nature';
import { monthlySpoilage } from './systems/spoilage';
import { equipCitizens, equipFromHome, wearOut } from './systems/wear';
import { monthlyWeather } from './systems/weather';
import { monthlyOrders, producesGoods, stepAgents } from './systems/agents';
import { assignWorkers, canHelp, efficiency, laborers, monthlyCommute } from './systems/workforce';

/**
 * Simülasyon çekirdeği.
 *
 * KURAL: Bu klasör (src/sim) DOM'a, Three.js'e veya tarayıcıya bağımlı
 * OLAMAZ. Aynı kod tarayıcıda da, Node'daki grafiksiz denge koşucusunda da
 * çalışır.
 *
 * Günlük ve aylık sistemler gün/ay başındaki adımda çalışır. Köylü hareketi
 * (sim/systems/agents.ts) her adımda ilerler.
 */

export { createInitialState } from './setup';

/** Simülasyonu tam olarak bir adım ilerletir. Tek giriş noktası budur. */
export function step(state: GameState): void {
  useMapOf(state);
  state.tick += 1;
  if (isDayStart(state.tick)) {
    const { month } = dateFromTick(state.tick);
    if (isMonthStart(state.tick)) runMonth(state, month);
    runDay(state, month);
  }
  // Köylülerin haritadaki yaşamı her adımda ilerler: yürür, taşır, iş başında emek yazar.
  stepAgents(state);
}

function runMonth(state: GameState, month: number): void {
  recordHistory(state);
  monthlyOutputLog(state);
  monthlyWeather(state, month);
  monthlyFarming(state, month);
  monthlyLivestock(state, month);
  monthlyNature(state, month);
  monthlyWild(state, month);
  monthlyOrders(state);
  monthlyWildlife(state, month);
  monthlyPaths(state);
  monthlySpoilage(state);
  monthlyMortality(state);
  monthlyCommute(state);
  monthlyHomeUpgrades(state);
  monthlyMarriages(state);
  monthlyConceptions(state);
  monthlyDisease(state, monthDef(month).cold, dailyServices(state, null));
  monthlyEvents(state, month);
  monthlyProgress(state, month);
}

function runDay(state: GameState, month: number): void {
  settleHomeless(state);
  assignWorkers(state);

  const workers = state.citizens.filter((c) => c.jobBuildingId !== null);
  const idle = laborers(state);
  const working = [...workers, ...idle].sort((a, b) => a.id - b.id);
  equipCitizens(state, working);
  equipFromHome(state);

  const byId = new Map(state.buildings.map((b) => [b.id, b]));
  const day: WorkDay = { month, effort: new Map(), laborEffort: 0 };
  const travel = new Map<number, number>();
  // M9 aşama 3: emek, köylünün iş yerinde (ya da şantiyede) geçirdiği zamandan gelir.
  // Köylüler her tick'te verimleri kadar emeği binaya yazar (agents.ts); burada dünün
  // birikimi emeğe çevrilir. Yürüme mesafesinin bedeli artık gerçek yürüyüştür.
  const expected = new Map<number, number>();
  for (const c of workers) {
    const job = byId.get(c.jobBuildingId!)!;
    const home = homeOf(state, c, byId);
    // Uzun yol yalnızca mutluluğu etkiler (eski yürüme çarpanı, yalnızca bilgi).
    travel.set(c.id, travelFactor(state, home, job));
    const e = efficiency(state, c);
    if (c.agent) c.agent.eff = e;
    expected.set(job.id, (expected.get(job.id) ?? 0) + e);
  }
  for (const c of idle) if (c.agent) c.agent.eff = efficiency(state, c);
  // Okulda olmayan çocuklar da genel işçi gibi yardım eder (M11).
  for (const c of state.citizens) if (c.agent && c.jobBuildingId === null && canHelp(state, c)) c.agent.eff = efficiency(state, c);
  const siteEffort = new Map<number, number>();
  for (const b of state.buildings) {
    const today = (b.shift ?? 0) / TICKS_PER_DAY;
    if (b.shift !== undefined) delete b.shift;
    if (isSite(b)) {
      if (today > 0) siteEffort.set(b.id, today / SITE_PRESENCE_FULL);
      continue;
    }
    if (b.field) continue; // Çiftçi emeği iş başında, her adımda yazılır.
    const staff = expected.get(b.id);
    if (staff === undefined) {
      if (b.duty !== undefined) delete b.duty;
      continue;
    }
    // Kayan ortalama (vardiyalar günler sürer); ilk gün atanan işçilerin verimiyle başlar.
    // Ürün taşımayan işçinin (hizmet, tarla, mera) taşıma yolu yoktur: tam emek eşiği daha düşük.
    const full = producesGoods(b) ? PRESENCE_FULL : STEADY_PRESENCE_FULL;
    const duty = b.duty === undefined ? staff : b.duty + (today / full - b.duty) * DUTY_SMOOTHING;
    b.duty = duty;
    // Yolu kısa olan işçi (hizmet, balıkçı, tarla) daha çok iş başındadır; yine de tam
    // veriminden fazla çalışamaz.
    day.effort.set(b.id, Math.min(staff, duty));
  }

  runProduction(state, day);
  dailyLivestock(state, day);
  dailyConstruction(state, siteEffort);
  dailyKnowledge(state, day);

  wearOut(state, working);

  const services = dailyServices(state, day);
  dailySchool(state, day, services);
  dailyDisease(state, services);

  const consumption = dailyConsumption(state, month);
  dailyHealth(state, consumption);
  dailyHappiness(state, happinessContext(state, services, consumption.coldHomes, travel));
  dailyEvents(state);
  dailyFire(state, consumption.cold);
  dailyBirths(state);
}

/** Simülasyonu belirli sayıda adım ilerletir (test ve koşucu için). */
export function runTicks(state: GameState, ticks: number): void {
  for (let i = 0; i < ticks; i++) step(state);
}

/**
 * Gerçek zamanı sabit adımlara çevirir.
 *
 * Kare hızı ne olursa olsun simülasyon aynı hızda ve aynı sonuçla ilerler.
 * Çok uzun bir kare arası olursa (sekme arka plandaydı vb.) en fazla
 * `maxTicksPerUpdate` adım çalışır, oyun donmaz.
 */
export class FixedStepClock {
  private accumulator = 0;

  constructor(private readonly maxTicksPerUpdate = 200) {}

  /** Bu karede kaç adım çalıştırıldığını döndürür. */
  update(state: GameState, realDeltaSeconds: number, speed: number): number {
    if (speed === 0) return 0;
    this.accumulator += realDeltaSeconds * TICKS_PER_REAL_SECOND_AT_1X * speed;
    let ran = 0;
    // Küçük tolerans: 1/60 gibi kesirlerin toplamı kayan noktada 0,99999… kalabilir.
    while (this.accumulator >= 1 - 1e-9 && ran < this.maxTicksPerUpdate) {
      step(state);
      this.accumulator -= 1;
      ran++;
    }
    if (ran === this.maxTicksPerUpdate) this.accumulator = 0;
    return ran;
  }
}
