import { BUILDINGS } from '../../data/buildings';
import { UPGRADE_WORK_FACTOR } from '../../data/progress';
import { ARCHITECTURE_BUILD_FACTOR } from '../../data/tech';
import { addLog } from '../log';
import { hasTech } from '../progress';
import { MATERIAL_IDS, type MaterialId } from '../../data/resources';
import { costOf } from '../placement';
import type { Agent, AgentLeg, Building, GameState } from '../state';

/**
 * İnşaat: şantiyede çalışan köylülerin emeğiyle ilerler (M9 aşama 3). Bir şantiye günde
 * en fazla 4 işçi-günü emek alabilir.
 *
 * M9 aşama 2: malzeme yerleştirmede stoktan ayrılır ama şantiyeye köylüler taşır
 * (sim/systems/agents.ts). Şantiye ancak gelen malzeme oranında ilerler: yarısı
 * gelmişse en fazla işin yarısı yapılabilir. Yürüme süresi artık gerçek taşımadan
 * gelir; eski yürüme çarpanı (constructionFactor) kaldırıldı.
 *
 * M6: inşaatçıların emeği (barakadan) de buraya gelir; mimarlık emeği artırır.
 * Ev yükseltmesi (ahşap → taş) de bir şantiye gibi işlenir; ev bu sürede oturulur.
 */
const MAX_EFFORT_PER_SITE = 4;

/** Yükseltmenin toplam işi. */
export function upgradeWork(b: Building): number {
  return b.upgrade ? BUILDINGS[b.upgrade.to].buildWork * UPGRADE_WORK_FACTOR : 0;
}

/** Depoya gidişte pickup varışta silinir ama place ve target şantiyeyi gösterir. */
export function siteTarget(l: AgentLeg | null): number | null {
  if (!l) return null;
  if (l.kind === 'site' || l.act === 'hammer') return l.place ?? l.target ?? l.to.b;
  if (l.effect === 'pickup' || (l.kind === 'store' && l.target === l.place)) return l.target ?? l.place;
  return null;
}

export function cancelSiteTrip(state: GameState, a: Agent, id: number): void {
  // Kiler, atölye ve üretici yükleri farklı seferlerdir.
  const load = a.load;
  if (load?.to === id && load.from === undefined && load.hh === undefined) {
    state.resources[load.res] += load.n;
    a.load = null;
  }
  if (a.leg && state.tick >= a.arrive) a.from = a.leg.to;
  a.leg = null;
  a.queue.length = 0;
  // Günlük sistemlerden hemen sonra aynı tick'te stepAgents yeniden planlar.
  a.depart = a.arrive = a.until = state.tick;
}

function closeSite(state: GameState, id: number): void {
  for (const c of state.citizens) {
    const a = c.agent;
    if (!a) continue;
    if (siteTarget(a.leg) === id || (a.load?.to === id && a.load.from === undefined && a.load.hh === undefined)) {
      cancelSiteTrip(state, a, id);
    } else {
      for (let i = a.queue.length - 1; i >= 0; i--) {
        if (siteTarget(a.queue[i]!) === id) a.queue.splice(i, 1);
      }
    }
  }
}

type Materials = Partial<Record<MaterialId, number>>;

/** Şantiye mi (inşaat ya da yükseltme sürüyor, yanmıyor)? */
export function isSite(b: Building): boolean {
  return (!b.complete || !!b.upgrade) && b.burning === 0;
}

/** Şantiyenin toplam malzemesi (yerleştirmede stoktan ayrılan). */
export function siteCost(b: Building): Materials {
  if (b.upgrade) return BUILDINGS[b.upgrade.to].upgrade?.cost ?? {};
  return b.complete ? {} : costOf(b.type, b);
}

function units(m: Materials): number {
  let n = 0;
  for (const k of MATERIAL_IDS) n += m[k] ?? 0;
  return n;
}

/** Şantiyeye taşınmış malzeme. Eski kayıtta yoksa ilerlemeyle orantılı başlatılır. */
export function siteDelivered(b: Building): Materials {
  if (!b.delivered) {
    const cost = siteCost(b);
    const work = b.upgrade ? upgradeWork(b) : BUILDINGS[b.type].buildWork;
    const done = work > 0 ? Math.min(1, (b.upgrade ? b.upgrade.progress : b.buildProgress) / work) : 0;
    const d: Materials = {};
    for (const k of MATERIAL_IDS) if (cost[k]) d[k] = Math.ceil((cost[k] ?? 0) * done);
    b.delivered = d;
  }
  return b.delivered;
}

/** Yolda olan (köylülerin elindeki) malzeme: durumdan türetilir. */
export function inTransit(state: GameState, siteId: number): Materials {
  const out: Materials = {};
  for (const c of state.citizens) {
    const l = c.agent?.load;
    if (l && l.to === siteId) {
      const k = l.res as MaterialId;
      out[k] = (out[k] ?? 0) + l.n;
    }
  }
  return out;
}

/** Depoda bu şantiye için ayrılmış, henüz taşınmamış malzeme. */
export function siteReserve(state: GameState, b: Building): Materials {
  const cost = siteCost(b);
  const got = siteDelivered(b);
  const moving = inTransit(state, b.id);
  const out: Materials = {};
  for (const k of MATERIAL_IDS) {
    const left = (cost[k] ?? 0) - (got[k] ?? 0) - (moving[k] ?? 0);
    if (left > 0) out[k] = left;
  }
  return out;
}

/** Gelen malzemenin toplama oranı (0..1). Malzemesiz bina 1. */
export function deliveredFraction(b: Building): number {
  const total = units(siteCost(b));
  if (total <= 0) return 1;
  return Math.min(1, units(siteDelivered(b)) / total);
}

/** Yıkımda geri dönen malzeme: şantiyedeki ve depoda ayrılan (yoldaki yük varınca stoğa döner). */
export function siteRefund(state: GameState, b: Building): Materials {
  const got = siteDelivered(b);
  const reserve = siteReserve(state, b);
  const out: Materials = {};
  for (const k of MATERIAL_IDS) {
    const n = (got[k] ?? 0) + (reserve[k] ?? 0);
    if (n > 0) out[k] = n;
  }
  return out;
}

/**
 * Şantiyeleri ilerletir. `effort`: şantiye kimliği → dün orada çalışan köylülerin emeği
 * (M9 aşama 3: emek, şantiyede bulunmaktan gelir; agents.ts yazar, simulation.ts çevirir).
 */
export function dailyConstruction(state: GameState, effort: Map<number, number>): void {
  const tech = hasTech(state, 'architecture') ? ARCHITECTURE_BUILD_FACTOR : 1;
  for (const b of state.buildings) {
    if (b.complete && !b.upgrade) continue;
    const left = (effort.get(b.id) ?? 0) * tech;
    if (left <= 0) continue;
    // Gelen malzeme kadar iş yapılabilir.
    const share = deliveredFraction(b);
    if (b.upgrade) {
      const work = upgradeWork(b);
      const used = Math.max(0, Math.min(left, MAX_EFFORT_PER_SITE, work * share - b.upgrade.progress));
      b.upgrade.progress += used;
      if (b.upgrade.progress >= work - 1e-6) {
        const to = b.upgrade.to;
        b.type = to;
        b.upgrade = null;
        b.burning = 0;
        delete b.delivered;
        closeSite(state, b.id);
        state.layoutVersion += 1;
        addLog(state, 'log.upgradeDone', 'good', { building: BUILDINGS[to].nameKey });
      }
      continue;
    }
    const def = BUILDINGS[b.type];
    const used = Math.max(0, Math.min(left, MAX_EFFORT_PER_SITE, def.buildWork * share - b.buildProgress));
    b.buildProgress += used;
    if (b.buildProgress >= def.buildWork - 1e-6) {
      b.complete = true;
      delete b.delivered;
      closeSite(state, b.id);
      state.layoutVersion += 1;
      b.buildProgress = def.buildWork;
      addLog(state, 'log.constructionDone', 'good', { building: def.nameKey });
    }
  }
}
