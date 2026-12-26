import {
  CARRY_TILES_PER_TICK,
  CHORE_FOOD,
  CHORE_WATER,
  LABORER_REST_EVERY,
  RIVER_WATER_RANGE,
  STAY,
  WALK_TILES_PER_TICK,
  WORK_SPOTS,
  CARRY_LOAD,
  SITES_IN_PARALLEL,
  UNLOAD_STAY,
  UNREACHABLE_STAY,
  CARRY_LOAD_FOOD,
  CARRY_LOAD_GOODS,
  HAUL_FILL,
  HAUL_SHIFTS,
  LABORER_PILE_LOAD,
  INPUT_DAYS,
  MAX_CARRY_TRIPS,
  PANTRY_DAYS,
  PANTRY_URGENT_DAYS,
  PANTRY_TRIP_FILL,
  PANTRY_MIN_TRIP,
  ENERGY,
  ENERGY_DRAIN,
  ENERGY_REST,
  MARKET_STALL,
  MARKET_TRIPS,
  SHOP_MAX_ITEMS,
  HOME_ITEM_TRIP_MIN,
  SHOP_RENEW_FRACTION,
  type StayRange,
  WHEELBARROW,
  HAULER,
  PILE_LOADS,
} from '../../data/agents';
import { BUILDINGS, type BuildingType } from '../../data/buildings';
import { TICKS_PER_DAY } from '../../data/calendar';
import { FEASTS, PLACES } from '../festivals';
import { JOBS } from '../../data/jobs';
import { CROPS, HARVEST_WORK_PER_TILE } from '../../data/crops';
import { ANIMALS } from '../../data/livestock';
import { herdSize } from './livestock';
import { TERRAIN } from '../../data/map';
import { BUILDER_EFFICIENCY } from '../../data/progress';
import { FOOD_GROUPS, FOOD_IDS, FOODS, isFood, MATERIAL_IDS, type FoodGroup, type FoodId, type ResourceId } from '../../data/resources';
import { accepts, depositAt, storeRoom, takeAt } from '../storage';
import { AGE_CHILD, AGE_ELDER, AGE_WORK, CHILD_HELP, consumptionFactor, STARVING_THRESHOLD } from '../../data/population';
import { dateFromTick, monthDef } from '../calendar';
import { getMap, inBounds, mapSize, tileIndex, type WorldMap } from '../map';
import { buildingDistance, buildingRect, doorTile, entranceOf, isWalkable, layoutGrids, villageCenter, type Grids } from '../placement';
import { ageOf } from '../queries';
import { hashFloat } from '../rng';
import type { Act, Agent, AgentLeg, AgentPoint, Building, Carry, Citizen, GameState, Household } from '../state';
import { householdFoodNeed, householdWoodNeed } from './consumption';
import { walkRoute } from './logistics';
import { recordWalk } from '../paths';
import { cancelSiteTrip, isSite, siteDelivered, siteReserve, siteTarget } from './construction';
import { canHelp, canWork } from './workforce';
import { coveredHomes, servicesFor, staffedBuildings } from './services';
import { equip, needsItem } from './wear';
import { fieldCapacity, workField, yieldPerTile } from './farming';
import { fieldTask, fieldIndex, fieldRows, plotLeft } from '../field-rows';
import { heapsOf, returnToHeap, takeFromHeaps } from '../heaps';
import { HERB_RADIUS, ORDER_LOGS_PER_TREE, ORDER_WORK_TICKS, WILD, WILD_GATHER_RADIUS } from '../../data/wild';
import { ripeSpotNear, takeWild, wildKindAt, wildLeft, wildState } from '../wild';
import { clearTile, hasSapling, hasTree, nearBuilding } from '../trees';
import { FIELD_TILES_PER_WORKER, FORESTER_RADIUS } from '../../data/economy';
import { huntableHerdsNear } from '../wildlife';

/**
 * Yaşayan köylüler (M9, GDD 7.7).
 *
 * Her köylü bir görev zinciri izler: bir yere yürür, orada bir süre kalır, sonra
 * sıradaki ayağa geçer. Nereye gittiği, ne zaman varacağı ve orada ne kadar kalacağı
 * durumdadır (Citizen.agent); render yalnızca bu bilgiyi çizer.
 *
 * Yürüme süresi gerçek yol maliyetinden (A*) gelir; maliyetler yerleşim sürümüne göre
 * önbelleğe alınır. Çalışma noktaları her bina için az ve sabit sayıdadır ki önbellek tutsun.
 *
 * Aşama 2–3: köylüler malı gerçekten taşır (şantiye malzemesi, ürün yığını → depo, depo →
 * atölye girdisi) ve iş yerinde ya da şantiyede geçirdikleri zaman emek sayılır (credit).
 * Rastgelelik GameState.rng'den değil hashFloat'tan gelir (rng sırası bozulmaz).
 */

const STORAGE_TYPES: readonly BuildingType[] = ['town_square', 'stockpile', 'granary', 'small_granary', 'storehouse'];

type Tile = { x: number; y: number };

interface LayoutCache {
  version: number;
  map: WorldMap;
  grids: Grids;
  doors: Map<number, Tile | null>;
  spots: Map<string, Tile | null>;
}

/** Planlamada kullanılan özetler (günlük sistemler gün başında değiştirir, köylüler sonra planlar). */
interface TickContext {
  /** Gün ve yerleşim sürümü: özetler günde bir (ya da yerleşim değişince) kurulur. */
  day: number;
  version: number;
  byId: Map<number, Building>;
  homeOf: Map<number, number | null>;
  sites: Building[];
  winter: boolean;
  cold: boolean;
  /** Hane kimliği → hane ve üyeleri (kiler seferleri için). */
  households: Map<number, Household>;
  members: Map<number, Citizen[]>;
  /** Evde aynı evi paylaşan hane sayısı (yakacak payı). */
  sharing: Map<number, number>;
  /** Bu ay ve gelecek ayın soğuğundan büyüğü: kilere konacak yakacak buna göre. */
  coldAhead: number;
  /** Meyhane ve hamam yarıçapındaki evler (enerji dolumu; ilk sorulduğunda hesaplanır). */
  restServices?: { tavern: Set<number>; bathhouse: Set<number> };
  /** Emir alanlarındaki işler (M10 aşama 2; ilk sorulduğunda hesaplanır, iş alınınca silinir). */
  orderTiles?: number[];
  /** Depocusu olan depolar (M11; ilk sorulduğunda hesaplanır). */
  haulStores?: Building[];
  /** Bina kimliği → yarıçapında depocusu olan bir depo var mı (M11). */
  covered?: Map<number, boolean>;
}

const layoutCaches = new WeakMap<GameState, LayoutCache>();
const tickContexts = new WeakMap<GameState, TickContext>();

function layout(state: GameState): LayoutCache {
  let c = layoutCaches.get(state);
  if (!c || c.version !== state.layoutVersion) {
    c = { version: state.layoutVersion, map: getMap(state), grids: layoutGrids(state), doors: new Map(), spots: new Map() };
    layoutCaches.set(state, c);
  }
  return c;
}

function context(state: GameState): TickContext {
  let c = tickContexts.get(state);
  const day = Math.floor(state.tick / TICKS_PER_DAY);
  if (!c || c.day !== day || c.version !== state.layoutVersion) {
    const season = dateFromTick(state.tick).season;
    c = {
      day,
      version: state.layoutVersion,
      byId: new Map(state.buildings.map((b) => [b.id, b])),
      homeOf: new Map(state.households.map((h) => [h.id, h.homeId])),
      sites: state.buildings.filter(isSite),
      winter: season === 'winter',
      cold: season === 'winter' || season === 'autumn',
      households: new Map(state.households.map((h) => [h.id, h])),
      members: new Map(),
      sharing: new Map(),
      coldAhead: Math.max(monthDef(dateFromTick(state.tick).month).cold, monthDef(dateFromTick(state.tick).month + 1).cold),
    };
    for (const m of state.citizens) {
      if (m.householdId === null) continue;
      let list = c.members.get(m.householdId);
      if (!list) c.members.set(m.householdId, (list = []));
      list.push(m);
    }
    for (const h of state.households) if (h.homeId !== null) c.sharing.set(h.homeId, (c.sharing.get(h.homeId) ?? 0) + 1);
    tickContexts.set(state, c);
  }
  return c;
}

/** Her tick çalışır: kalışı biten köylüyü sıradaki ayağa geçirir. */
export function stepAgents(state: GameState): void {
  for (const c of state.citizens) {
    const a = c.agent;
    if (a) {
      // Varış etkisinden ve her çalışma tick'inden önce eski kayıt/yıkım denetimi.
      const id = siteTarget(a.leg);
      if (id !== null) {
        const site = context(state).byId.get(id);
        if (!site || (site.complete && !site.upgrade)) {
          tickContexts.delete(state);
          cancelSiteTrip(state, a, id);
        }
      }
      if (a.leg?.effect && state.tick >= a.arrive) arrive(state, a, c);
      if (state.tick >= a.until) nextLeg(state, c, a);
      else if (a.eff && a.leg && a.leg.place !== null && state.tick >= a.arrive) credit(state, c, a);
      if (ageOf(state, c) >= AGE_CHILD) updateEnergy(state, c, a);
      continue;
    }
    // Yeni köylü (ya da eski kayıt). Bebekler evde kalır.
    if (ageOf(state, c) < AGE_CHILD) continue;
    const home = homePoint(state, c);
    const wait = Math.floor(hashFloat(state.seed, c.id, 7) * 40);
    c.agent = { from: home, leg: null, depart: state.tick, arrive: state.tick, until: state.tick + wait, queue: [], n: 0 };
  }
}

/**
 * İş yerinde ya da şantiyede geçen tick emek sayılır (M9 aşama 3): iş başındaki işçi
 * binasına, şantiyedeki köylü şantiyeye verimi kadar emek yazar. Günlük sistemler bu
 * birikimi gün başında emeğe çevirir (simulation.ts).
 */
function credit(state: GameState, c: Citizen, a: Agent): void {
  const l = a.leg!;
  const b = context(state).byId.get(l.place!);
  if (!b) return;
  if (l.kind === 'site') {
    if (!isSite(b)) return;
    const job = c.jobBuildingId !== null ? context(state).byId.get(c.jobBuildingId) : undefined;
    b.shift = (b.shift ?? 0) + a.eff! * tiredness(c) * (job?.type === 'builder_hut' ? BUILDER_EFFICIENCY : 1);
    return;
  }
  if (l.fieldTask && l.place !== c.jobBuildingId) { a.until = state.tick + 1; return; }
  if (l.place !== c.jobBuildingId || (l.kind !== 'work' && l.kind !== 'hunt') || l.carry || !b.complete) return;
  if (b.field) {
    // Hasat için yığın toplamaya gelenler ve henüz sıraya ulaşmayanlar sayılmaz.
    if (l.act !== 'dig' || state.tick - a.arrive < 3) return;
    const month = dateFromTick(state.tick).month;
    const task = fieldTask(b.field, month);
    if (!task || (l.fieldTask && l.fieldTask !== task) || c.illness || c.nourishment < STARVING_THRESHOLD) {
      a.until = state.tick + 1;
      return;
    }
    if (task === 'tend') return;
    l.fieldTask = task;
    const plot = l.plot ??= freePlot(state, b, a, task === 'cut');
    if (plot < 0 || plotLeft(b, plot, task === 'cut') <= 1e-8) {
      a.until = state.tick + 1;
      return;
    }
    const i = fieldRows(b)[fieldIndex(b, plot)];
    if (i === undefined) return;
    const x = i % mapSize(),
      y = Math.floor(i / mapSize());
    if (l.to.x !== x || l.to.y !== y) {
      // Sıra değiştiğinde yeni çalışma noktasına yürüyerek geç.
      if (Math.max(Math.abs(l.to.x - x), Math.abs(l.to.y - y)) > 1) {
        const cost = octile(l.to, { x, y });
        a.from = l.to;
        a.depart = state.tick;
        a.arrive = a.depart + Math.ceil(cost / WALK_TILES_PER_TICK);
        a.until += a.arrive - a.depart;
        l.to = { x, y, b: b.id };
        return;
      }
      l.to = { x, y, b: b.id };
    }
    // Verim artık günlük ortalamadan gelmez. Sadece aktif tarla işine hız verilir.
    workField(state, b, month, (a.eff! * tiredness(c) * 1.8) / TICKS_PER_DAY, plot);
    if (fieldTask(b.field, month) !== task || plotLeft(b, plot, task === 'cut') <= 1e-8) a.until = state.tick + 1;
    return;
  }
  b.shift = (b.shift ?? 0) + a.eff! * tiredness(c);
}

// ---------- Enerji (M10 aşama 1, GDD 7.8) ----------

/** Yorgunluğun verime etkisi: `tiredBelow` üstünde 1, 0 enerjide `tiredEfficiency`. */
export function tiredness(c: Citizen): number {
  const e = c.energy ?? ENERGY.max;
  if (e >= ENERGY.tiredBelow) return 1;
  return ENERGY.tiredEfficiency + (1 - ENERGY.tiredEfficiency) * (e / ENERGY.tiredBelow);
}

/** Evde dinlenme hızı çarpanı: ev türü, kiler, meyhane ve hamam. */
export function restRate(state: GameState, c: Citizen): number {
  const ctx = context(state);
  const hh = c.householdId !== null ? ctx.households.get(c.householdId) : undefined;
  const homeId = hh?.homeId ?? null;
  const home = homeId !== null ? ctx.byId.get(homeId) : undefined;
  if (!home) return ENERGY_REST.homeless;
  let r = ENERGY_REST.home[home.type] ?? 1;
  if ((hh?.shortfall ?? 0) > 0) r *= ENERGY_REST.emptyPantry;
  if (!ctx.restServices) {
    const staffed = staffedBuildings(state);
    const on = (id: number) => staffed.has(id);
    ctx.restServices = { tavern: coveredHomes(state, 'tavern', on), bathhouse: coveredHomes(state, 'bathhouse', on) };
  }
  if (ctx.restServices.tavern.has(home.id)) r *= ENERGY_REST.tavern;
  if (ctx.restServices.bathhouse.has(home.id)) r *= ENERGY_REST.bathhouse;
  return r;
}

/** Düşüşü hızlandıran durumlar: kışın giysisizlik, açlık, hastalık, yaşlılık. */
function drainFactor(state: GameState, c: Citizen): number {
  let f = 1;
  if (context(state).winter && c.clothes <= 0) f *= ENERGY_DRAIN.coldNoClothes;
  if (c.nourishment < STARVING_THRESHOLD) f *= ENERGY_DRAIN.hungry;
  if (c.illness) f *= ENERGY_DRAIN.ill;
  if (ageOf(state, c) >= AGE_ELDER) f *= ENERGY_DRAIN.elder;
  return f;
}

/** Her tick: evde dinlenen dolar; iş başında, yükle, yürürken ve beklerken düşer. */
function updateEnergy(state: GameState, c: Citizen, a: Agent): void {
  const l = a.leg;
  const t = state.tick;
  let e = c.energy ?? ENERGY.max;
  if (l && l.kind === 'home' && t >= a.arrive) e += ENERGY.regen * restRate(state, c);
  else {
    let d: number = ENERGY.idle;
    if (l && t < a.arrive) d = l.carry ? ENERGY.carry : ENERGY.walk;
    else if (l && l.place !== null && (l.kind === 'work' || l.kind === 'hunt' || l.kind === 'site')) d = ENERGY.work;
    if (l?.kind === 'work' && l.act === 'dig' && t >= a.arrive && l.fieldTask)
      d *= l.fieldTask === 'tend' ? 0.7 : 0.4;
    e -= d * drainFactor(state, c);
  }
  c.energy = Math.min(ENERGY.max, Math.max(0, e));
}

/** Dinlenmede enerjinin `wakeAt`'e dolması için gereken süre (tick). */
function restTicks(state: GameState, c: Citizen): number {
  const need = ENERGY.wakeAt - (c.energy ?? ENERGY.max);
  return Math.max(STAY.drop.base, Math.ceil(need / (ENERGY.regen * restRate(state, c))));
}

/** Ürün ve girdi için bir seferde taşınan miktar (gıda daha çok). Şantiye yükü CARRY_LOAD. */
/**
 * Genel işçinin yük çarpanı: yetişkin el arabasıyla daha çok, yardım eden çocuk (5–9, M11)
 * el arabasız ve daha az taşır.
 */
function helperLoad(state: GameState, c: Citizen): number {
  return ageOf(state, c) < AGE_WORK ? CHILD_HELP.load : WHEELBARROW.load;
}

export function loadOf(res: ResourceId): number {
  return isFood(res) ? CARRY_LOAD_FOOD : CARRY_LOAD_GOODS;
}

/** Sıradaki "bırak" ayağını boş yürüyüşe çevirir (alınacak bir şey kalmadıysa). */
function emptyHanded(next: AgentLeg | undefined, at: AgentPoint, act: AgentLeg['act']): void {
  if (next?.effect !== 'deliver') return;
  next.effect = null;
  next.carry = null;
  next.act = act;
  if (!act) {
    // Depoya boşuna gitmesin: olduğu yerde kısa bir an kalır.
    next.to = at;
    next.stay = 1;
    next.kind = 'work';
  }
}

/** Varışta yapılan iş: malzeme ya da ürün alma, girdi çekme, yük bırakma. */
function arrive(state: GameState, a: Agent, c: Citizen): void {
  const l = a.leg!;
  const effect = l.effect;
  l.effect = null;
  if (effect === 'heal') {
    // Şifacı muayene etti: bundan sonra şifalı otla bakılır (disease.ts).
    if (c.illness) c.illness.visited = true;
    return;
  }
  const next = a.queue[0];
  const byId = context(state).byId;
  if (effect === 'pickup') {
    const site = l.target !== undefined ? byId.get(l.target) : undefined;
    let res: ResourceId | null = null;
    let n = 0;
    if (site && isSite(site)) {
      const reserve = siteReserve(state, site);
      // Planlanan malzeme bittiyse (başka taşıyıcı aldı) gereken başka bir malzeme.
      const want = l.res as keyof typeof reserve | undefined;
      res = (want && (reserve[want] ?? 0) > 0 ? want : MATERIAL_IDS.find((k) => (reserve[k] ?? 0) > 0)) ?? null;
      if (res) n = Math.min(CARRY_LOAD * helperLoad(state, c), reserve[res as keyof typeof reserve] ?? 0);
    }
    if (res && n > 0 && site) {
      a.load = { res, n, to: site.id };
      if (next?.effect === 'deliver') next.carry = carryOf(res);
    } else {
      // Alınacak bir şey kalmadı: şantiyeye eli boş gidip çalışır.
      emptyHanded(next, l.to, 'hammer');
    }
    return;
  }
  if (effect === 'collect') {
    // İş yerindeki ürün yığınından bir yük al (en çok biriken ürün).
    const job = l.target !== undefined ? byId.get(l.target) : undefined;
    const pile = job?.pile;
    let res: ResourceId | null = null;
    if (pile) for (const k in pile) if ((pile[k as ResourceId] ?? 0) > (res ? (pile[res] ?? 0) : 1e-6)) res = k as ResourceId;
    const to = next?.effect === 'deliver' ? next.to.b : null;
    if (job && pile && res && to !== null) {
      // Başkasının yığınını taşıyan (boştaki işçi) el arabasıyla daha çok alır.
      const barrow = l.target !== c.jobBuildingId ? helperLoad(state, c) : 1;
      const n = Math.min(loadOf(res) * barrow, pile[res] ?? 0);
      const left = (pile[res] ?? 0) - n;
      if (left > 1e-9) pile[res] = left;
      else delete pile[res];
      if (job.heaps) takeFromHeaps(job, res, n, l.to.y * mapSize() + l.to.x);
      a.load = { res, n, to, from: job.id };
      if (job.field) a.load.tile = l.to.y * mapSize() + l.to.x;
      next!.carry = carryOf(res);
    } else emptyHanded(next, l.to, null);
    return;
  }
  if (effect === 'buy') {
    shop(state, c, l);
    return;
  }
  if (effect === 'harvest') {
    harvest(state, a, l, c);
    return;
  }
  if (effect === 'fetch' && l.hh !== undefined) {
    // Kiler seferi: depodan ya da pazar tezgâhından evin eksiği kadar (en fazla bir yük).
    const h = context(state).households.get(l.hh);
    const store = l.to.b !== null ? (byId.get(l.to.b) ?? null) : null;
    const res = l.res;
    const gap = h && res ? pantryGap(state, h, res, a) : 0;
    const want = res ? Math.min(loadOf(res), gap) : 0;
    let n = 0;
    if (h && res && gap > 0) {
      // Tezgâh boşaldıysa (başka aile aldı) yine de depodan alır: köy stoğu her yerden ulaşılır.
      n = store?.type === 'market' ? takeStall(store, res, want) : 0;
      if (n < want - 1e-9) n += takeAt(state, store?.type === 'market' ? null : store, res, want - n);
    }
    if (h && res && n > 0 && l.target !== undefined) {
      a.load = { res, n, to: l.target, hh: h.id };
      if (next?.effect === 'deliver') next.carry = carryOf(res);
    } else emptyHanded(next, l.to, null);
    return;
  }
  if (effect === 'fetch') {
    // Atölyeye girdi: bu depodan (yetmezse ötekilerden) bir yük.
    const job = l.target !== undefined ? byId.get(l.target) : undefined;
    const store = l.to.b !== null ? (byId.get(l.to.b) ?? null) : null;
    const res = l.res;
    const need = job && res ? (job.type === 'market' ? stallNeed(job, res) : Math.max(0, inputNeed(job, res) - inboundInput(state, job, res, a))) : 0;
    // Depocu el arabasıyla daha çok getirir (M11).
    const cap = c.jobBuildingId !== null && c.jobBuildingId !== job?.id ? loadOf(res ?? 'logs') * WHEELBARROW.load : loadOf(res ?? 'logs');
    const n = job && res ? takeAt(state, store, res, Math.min(cap, need)) : 0;
    if (job && res && n > 0) {
      a.load = { res, n, to: job.id };
      if (next?.effect === 'deliver') next.carry = carryOf(res);
    } else emptyHanded(next, l.to, null);
    return;
  }
  if (effect === 'deliver') deliver(state, a);
}

/**
 * Elindeki yükü bırakır: şantiyeye (malzeme), depoya (ürün) ya da atölyeye (girdi).
 * Hedef artık yoksa ya da bittiyse yük köy stoğuna döner; depo doluysa sığmayan kısım
 * geldiği yığına döner.
 */
function deliver(state: GameState, a: Agent): void {
  const load = a.load;
  if (!load) return;
  a.load = null;
  if (load.hh !== undefined) {
    // Kiler: hane dağıldıysa yük köy stoğuna döner.
    const h = context(state).households.get(load.hh) ?? state.households.find((x) => x.id === load.hh);
    if (h) {
      const pantry = (h.pantry ??= {});
      pantry[load.res] = (pantry[load.res] ?? 0) + load.n;
    } else state.resources[load.res] += load.n;
    return;
  }
  const t = context(state).byId.get(load.to) ?? state.buildings.find((b) => b.id === load.to);
  if (t && t.complete && t.type === 'market' && load.from === undefined) {
    // Pazarcı tezgâhı dolduruyor (M10).
    const stall = (t.stall ??= {});
    stall[load.res] = (stall[load.res] ?? 0) + load.n;
    return;
  }
  if (t && (!t.complete || t.upgrade)) {
    const d = siteDelivered(t);
    const k = load.res as keyof typeof d;
    d[k] = (d[k] ?? 0) + load.n;
    return;
  }
  if (t && t.complete && BUILDINGS[t.type].storage) {
    const put = depositAt(state, t, load.res, load.n);
    const rest = load.n - put;
    if (rest > 1e-9) {
      state.stats.storageBlocked += rest;
      const src = load.from !== undefined ? context(state).byId.get(load.from) : undefined;
      if (src) {
        const pile = (src.pile ??= {});
        pile[load.res] = (pile[load.res] ?? 0) + rest;
        if (src.field && load.tile !== undefined && fieldRows(src).includes(load.tile)) returnToHeap(src, load.res, rest, load.tile);
      } else state.resources[load.res] += rest;
    }
    return;
  }
  if (t && t.complete && load.from === undefined && BUILDINGS[t.type].job) {
    const input = (t.input ??= {});
    input[load.res] = (input[load.res] ?? 0) + load.n;
    return;
  }
  state.resources[load.res] += load.n;
}

/** Atölyenin bu girdiden INPUT_DAYS günlük ihtiyacına kalan miktar. */
function inputNeed(job: Building, res: ResourceId): number {
  const def = JOBS[BUILDINGS[job.type].job!];
  const perDay = Math.max(def.input?.[res] ?? 0, def.altInput?.[res] ?? 0);
  const workers = Math.max(1, job.desiredWorkers);
  return Math.max(0, perDay * workers * INPUT_DAYS * 1.5 - (job.input?.[res] ?? 0));
}

function carryOf(res: ResourceId): Carry {
  if (res === 'logs' || res === 'lumber') return 'log';
  if (res === 'stone' || res === 'iron_ore' || res === 'clay' || res === 'bricks') return 'stone';
  return 'sack';
}

function nextLeg(state: GameState, c: Citizen, a: Agent): void {
  if (a.leg) a.from = a.leg.to;
  // Tükenen köylü elinde yük yoksa zincirin kalanını bırakıp eve dinlenmeye gider (M10).
  if (a.queue.length > 0 && !a.load && (c.energy ?? ENERGY.max) < ENERGY.exhausted && !a.queue.some((l) => l.kind === 'home')) a.queue = [];
  const id = siteTarget(a.queue[0] ?? null);
  if (id !== null) {
    const site = context(state).byId.get(id);
    if (!site || (site.complete && !site.upgrade)) cancelSiteTrip(state, a, id);
  }
  if (a.queue.length === 0) a.queue = plan(state, c, a);
  const leg = a.queue.shift()!;
  a.n++;
  // Çapalar arası rota: süre, patika izi ve el arabasının yolda geçen payı için.
  const fa = a.from.x === leg.to.x && a.from.y === leg.to.y ? null : anchor(state, a.from);
  const ta = fa ? anchor(state, leg.to) : null;
  const route = fa && ta && (fa.x !== ta.x || fa.y !== ta.y) ? walkRoute(state, fa, ta) : null;
  let cost: number | null = !fa || !ta ? 0 : fa.x === ta.x && fa.y === ta.y ? 0 : route ? route.cost : null;
  if (cost !== null && fa && ta) cost += octile(a.from, fa) + octile(leg.to, ta);
  if (route && fa && ta) recordWalk(state, fa, ta, route);
  if (cost !== null && leg.kind !== 'site') {
    // Yolda geçen süre kapı önündeki son birkaç adımı da kapsar.
    for (const pt of [a.from, leg.to]) {
      const building = pt.b !== null ? context(state).byId.get(pt.b) : undefined;
      if (!building?.complete) continue;
      const gate = entranceOf(building);
      if (gate && pt.x === gate.tileX && pt.y === gate.tileY && fa) cost += Math.hypot(gate.x - pt.x - 0.5, gate.y - pt.y - 0.5);
    }
  }
  if (cost === null) {
    // Ulaşılamıyor (ör. nehrin öte yakası): olduğu yerde kalır.
    // İş başında sayılmaz (place = null).
    if (leg.kind === 'site' || leg.festivalSlot !== undefined) {
      delete leg.festivalSlot;
      // Yol yoksa şantiye yerine durduğu karoda çekiç sallamasın.
      leg.kind = 'idle';
      leg.act = null;
    }
    // Gidilemeyen işin süresini kapıda dikilerek doldurmasın: kısa bekler, yeniden karar verir.
    leg.stay = leg.fieldTask ? STAY.drop.base : Math.min(leg.stay, UNREACHABLE_STAY);
    leg.to = a.from;
    leg.hide = false;
    leg.place = null;
    cost = 0;
  }
  // El arabası: yüklü köylü yolda yavaşlamaz (WHEELBARROW.roadRelief).
  const relief = leg.carry && route ? route.road * WHEELBARROW.roadRelief : 0;
  const speed = leg.carry ? CARRY_TILES_PER_TICK + (WALK_TILES_PER_TICK - CARRY_TILES_PER_TICK) * relief : WALK_TILES_PER_TICK;
  a.leg = leg;
  a.depart = state.tick;
  a.arrive = state.tick + Math.ceil(cost / speed);
  a.until = a.arrive + Math.max(1, leg.stay);
  if (leg.festivalSlot !== undefined && state.events.feast) {
    a.until = Math.max(a.arrive + 1, Math.min(a.until, state.events.feast.until));
  }
}

/**
 * Yürüme süresinde A* yalnızca "çapalar" arasında yapılır (nextLeg): bir binaya ait noktanın
 * çapası o binanın kapısıdır (çalışma noktası, tarla karosu, şantiye kenarı), açık arazideki
 * noktanın çapası kendisidir. Kapıdan çalışma noktasına kalan kısa mesafe kuş uçuşu eklenir.
 * Böylece önbellek bina çiftleri kadar küçük kalır. Render ekrandaki gerçek yolu bu
 * süreye sığdırır.
 */
function anchor(state: GameState, p: AgentPoint): Tile {
  if (p.b === null) return p;
  const b = context(state).byId.get(p.b);
  return (b && door(state, b)) ?? p;
}

function octile(a: Tile, b: Tile): number {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

// ---------- Görev zincirleri ----------

function rand(state: GameState, c: Citizen, a: Agent, k: number): number {
  return hashFloat(state.seed, c.id, a.n, k);
}

function stay(state: GameState, c: Citizen, a: Agent, s: StayRange, k: number): number {
  return Math.round(s.base + rand(state, c, a, k) * s.random);
}

function leg(
  kind: AgentLeg['kind'],
  to: AgentPoint,
  stayTicks: number,
  opts: Partial<Pick<AgentLeg, 'hide' | 'carry' | 'act' | 'place' | 'effect'>> = {},
): AgentLeg {
  const l: AgentLeg = {
    kind,
    to,
    stay: stayTicks,
    hide: opts.hide ?? false,
    carry: opts.carry ?? null,
    act: opts.act ?? null,
    place: opts.place ?? null,
  };
  if (opts.effect) l.effect = opts.effect;
  return l;
}

/** Davet bir sonraki boş görevde alınır. Hedef açık meydan karosudur, kapı ve A* kuralları aynıdır. */
function joinFeast(state: GameState, c: Citizen, a: Agent): AgentLeg | null {
  const feast = state.events.feast;
  if (!feast || feast.until <= state.tick + TICKS_PER_DAY || c.illness || c.nourishment < STARVING_THRESHOLD) return null;
  const slot = feast.guests.length;
  if (slot >= FEASTS[feast.size].seats || feast.guests.includes(c.id)) return null;
  const square = state.buildings.find(b => b.type === 'town_square' && b.complete);
  if (!square) return null;
  const [dx, dy] = PLACES[slot]!;
  const to = { x: square.x + Math.floor(2 + dx), y: square.y + Math.floor(2 + dy), b: null };
  const { map, grids } = layout(state);
  if (!isWalkable(map, grids, to.x, to.y)) return null;
  const from = anchor(state, a.from);
  const path = walkRoute(state, from, to);
  if (!path || state.tick + (path.cost + octile(from, a.from)) / WALK_TILES_PER_TICK + TICKS_PER_DAY >= feast.until) return null;
  feast.guests.push(c.id);
  // Çalışanlar kısa bir ziyaretten sonra vardiyaya döner, çocuklar ve yaşlılar daha uzun kalır.
  const age = ageOf(state, c);
  const days = age < AGE_WORK || age >= AGE_ELDER ? 6 + slot % 3 : 2 + slot % 2;
  return { ...leg('square', to, days * TICKS_PER_DAY), festivalSlot: slot };
}

function plan(state: GameState, c: Citizen, a: Agent): AgentLeg[] {
  const ctx = context(state);
  // Elinde yük kaldıysa önce onu götürür (şantiyeye, depoya ya da atölyeye).
  if (a.load) {
    const t = ctx.byId.get(a.load.to);
    const carry = carryOf(a.load.res);
    if (a.load.hh !== undefined && t) return [leg('home', doorPoint(state, t), STAY.drop.base, { carry, hide: true, effect: 'deliver' })];
    if (t && isSite(t)) return [leg('site', doorPoint(state, t), UNLOAD_STAY.base, { carry, place: t.id, effect: 'deliver' })];
    if (t && t.complete) {
      const isStore = !!BUILDINGS[t.type].storage;
      return [leg(isStore ? 'store' : 'work', doorPoint(state, t), STAY.drop.base, { carry, place: isStore ? null : t.id, effect: 'deliver' })];
    }
    deliver(state, a);
  }
  const home = homePoint(state, c);
  const homeIsBuilding = home.b !== null;
  const age = ageOf(state, c);
  // Yorgun köylü enerjisi dolana kadar dinlenir (M10); öteki eve uğrayışlar kısa ve rastgele.
  const tired = (c.energy ?? ENERGY.max) < ENERGY.restBelow;
  const restStay = tired ? restTicks(state, c) : stay(state, c, a, STAY.rest, 1);
  const rest = leg('home', home, restStay, { hide: homeIsBuilding });
  const job = c.jobBuildingId !== null ? ctx.byId.get(c.jobBuildingId) : undefined;
  const fetches = homeIsBuilding;
  // Eve dinlenmeye giderken kiler eksikse depoya uğrar (ayrı sefer gerekmesin).
  const goRest = (): AgentLeg[] => {
    const trip = fetches ? (pantryTrip(state, c, a, home, false) ?? shopTrip(state, c, a, home, true)) : null;
    if (!trip) return [rest];
    trip[1]!.stay = restStay;
    return trip;
  };

  // Hasta önce şifacıya gider (muayene olmadan bakılmaz). Yürüyebilen hasta kısa bir
  // dinlenmeden sonra işine döner; yalnızca yatağa düşen evde uzun yatar.
  if (c.illness && !c.illness.visited) {
    const healer = nearestHealer(state, home);
    if (healer) {
      const bedridden = !canWork(state, c);
      return [
        leg('healer', doorPoint(state, healer), stay(state, c, a, STAY.healer, 8), { hide: true, effect: 'heal' }),
        leg('home', home, bedridden ? stay(state, c, a, STAY.homeLong, 9) : STAY.drop.base, { hide: homeIsBuilding }),
      ];
    }
  }

  // Çocuklar (5–9, M11): okul günü okula gider; okulda değilse genel işçi gibi yardım eder,
  // yardım edemiyorsa (hasta) evin çevresinde oynar.
  const helper = age < AGE_WORK && canHelp(state, c);
  if (age < AGE_WORK && !helper) {
    const visit = !tired && joinFeast(state, c, a);
    if (visit) return [visit];
    const school = c.inSchool ? nearestSchool(state, home) : null;
    if (school) {
      return [
        leg('school', doorPoint(state, school), stay(state, c, a, STAY.school, 17), { hide: true }),
        leg('play', near(state, home, 5, rand(state, c, a, 2)), stay(state, c, a, STAY.play, 3)),
      ];
    }
    return [leg('play', near(state, home, 5, rand(state, c, a, 2)), stay(state, c, a, STAY.play, 3))];
  }

  const able = helper || canWork(state, c);
  // Kiler azaldıysa (acil) işini bırakıp depodan eve erzak ya da yakacak taşır.
  if (able && fetches) {
    const urgent = pantryTrip(state, c, a, home, true);
    if (urgent) return urgent;
  }
  // Eskiyen giysi ya da alet: pazardan ya da depodan yenisini alır (M10).
  const shopping = shopTrip(state, c, a, home);
  if (shopping) return shopping;
  if (!tired && (!job || BUILDINGS[job.type].category !== 'food')) {
    const visit = joinFeast(state, c, a);
    if (visit) return [visit];
  }
  if (job && job.complete && able) {
    if (tired) return goRest();
    if (job.field) {
      const task = fieldTask(job.field, dateFromTick(state.tick).month);
      if ((task === 'sow' || task === 'cut') && !c.illness && c.nourishment >= STARVING_THRESHOLD) {
        const plot = freePlot(state, job, a, task === 'cut');
        if (plot >= 0) {
          const tile = fieldRows(job)[fieldIndex(job, plot)]!;
          const to = { x: tile % mapSize(), y: Math.floor(tile / mapSize()), b: job.id };
          // Bir vardiya en çok 16 karo. Normal bitişi credit belirler, hastalıkta yeniden planla.
          const work = leg('work', to, 24 * TICKS_PER_DAY, { act: 'dig', place: job.id });
          work.plot = plot;
          work.fieldTask = task;
          return [work, rest];
        }
      }
      // Hasatçıyı biçme sırasında depoya gönderme. Önce boşta kalanlar taşır.
      if (task !== 'cut' || job.field.harvestedTiles >= job.field.sownTiles) {
        const trip = fieldDelivery(state, c, a, job);
        if (trip) return trip;
      }
      if (task === 'tend') return workChain(state, c, a, job);
      if (ctx.sites.length) return buildChain(state, c, a, pickSite(state, c, a));
      return choreChain(state, c, a, home);
    }
    if (ctx.winter && job.type === 'orchard' && ctx.sites.length > 0) {
      return buildChain(state, c, a, pickSite(state, c, a));
    }
    return workChain(state, c, a, job);
  }
  if (able) {
    if (tired) return goRest();
    // Yardımcı yalnızca tarla kenarından yük alır, ekim veya biçme yapmaz.
    for (const b of ctx.byId.values()) if (b.field && b.complete && b.pile) {
      const trip = fieldDelivery(state, c, a, b);
      if (trip) return trip;
    }
    // Boştaki işçi inşaata gider: depodan malzeme al, şantiyeye taşı, çekiç salla.
    if (ctx.sites.length > 0) {
      return buildChain(state, c, a, pickSite(state, c, a));
    }
    // Şantiye yoksa oyuncunun topla / kes emirleri (M10 aşama 2).
    const order = orderTrip(state, c, a);
    if (order) return order;
    // Şantiye yoksa iş yerlerinde biriken ürünü depoya taşır (işçisi gitmiş binalar dahil).
    const pile = pickPile(state, c, a);
    if (pile && rand(state, c, a, 91) >= 1 / LABORER_REST_EVERY) {
      return haulTrip(state, c, a, pile.b, doorPoint(state, pile.b), carryOf(pile.res), pile.res, 0);
    }
    return choreChain(state, c, a, home);
  }
  // Yaşlılar ve hastalar: çoğunlukla evde, arada ev işinde ya da kapı önünde.
  if (!c.illness && a.n % 3 === 0) return choreChain(state, c, a, home);
  return a.n % 2
    ? [leg('idle', near(state, home, 2, rand(state, c, a, 4)), stay(state, c, a, STAY.idle, 5))]
    : [leg('home', home, stay(state, c, a, STAY.homeLong, 6), { hide: homeIsBuilding })];
}

/** Eve en yakın, öğretmeni olan okul (M11). */
function nearestSchool(state: GameState, from: AgentPoint): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of context(state).byId.values()) {
    if (b.type !== 'school' || !b.complete || b.desiredWorkers <= 0) continue;
    const r = buildingRect(b);
    const d = Math.abs(r.x + r.w / 2 - from.x) + Math.abs(r.y + r.h / 2 - from.y);
    if (d < bestD || (d === bestD && best && b.id < best.id)) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

/** Eve en yakın, işçisi olan şifacı kulübesi. */
function nearestHealer(state: GameState, from: AgentPoint): Building | null {
  let best: Building | null = null;
  let bestD = Infinity;
  for (const b of context(state).byId.values()) {
    if (b.type !== 'healer_hut' || !b.complete || b.desiredWorkers <= 0) continue;
    const r = buildingRect(b);
    const d = Math.abs(r.x + r.w / 2 - from.x) + Math.abs(r.y + r.h / 2 - from.y);
    if (d < bestD || (d === bestD && best && b.id < best.id)) {
      best = b;
      bestD = d;
    }
  }
  return best;
}

/** Devam eden yolculuk da bir bölümü ayırır. Yarım kalan işi bir sonraki çiftçi devralır. */
function freePlot(state: GameState, b: Building, self: Agent, harvest: boolean) {
  const count = Math.ceil(fieldRows(b).length / FIELD_TILES_PER_WORKER);
  outer: for (let i = 0; i < count; i++) {
    if (plotLeft(b, i, harvest) <= 1e-8) continue;
    for (const c of state.citizens) {
      const a = c.agent;
      if (a && a !== self && c.jobBuildingId === b.id && a.leg?.place === b.id && a.leg.plot === i &&
          a.leg.fieldTask === (harvest ? 'cut' : 'sow') && a.until > state.tick) continue outer;
    }
    return i;
  }
  return -1;
}

function fieldDelivery(state: GameState, c: Citizen, a: Agent, job: Building) {
  const top = topPile(job);
  if (!top) return null;
  // Biçim sürerken yalnız dolu sepetler taşınır; hasat bitince kalan her şey.
  const heaps = heapsOf(job).filter((h) => h.res === top.res && (job.field?.stage !== 'ripe' || h.full));
  heaps.sort((x, y) => y.n - x.n || x.tile - y.tile);
  // Yoldaki taşıyıcıların sepetleri ayrılmıştır; sıradaki en dolu sepete git.
  const n = mapSize();
  for (const o of state.citizens) {
    const g = o.agent;
    if (!g || g === a) continue;
    for (const l of g.leg && state.tick < g.arrive ? [g.leg, ...g.queue] : g.queue) {
      if (l.effect !== 'collect' || l.target !== job.id || !heaps.length) continue;
      const i = l.to.y * n + l.to.x;
      heaps.splice(Math.max(0, heaps.findIndex((h) => h.tile === i)), 1);
    }
  }
  const heap = heaps[0];
  if (!heap) return null;
  const i = heap.tile;
  const point = { x: i % mapSize(), y: Math.floor(i / mapSize()), b: job.id };
  const store = nearestStore(state, point, top.res, b => storeRoom(b, top.res) > 0);
  if (!store) return null;
  return haulTrip(state, c, a, job, point, carryOf(top.res), top.res, 0, store, point);
}

function workChain(state: GameState, c: Citizen, a: Agent, job: Building): AgentLeg[] {
  const ctx = context(state);
  const door = doorPoint(state, job);
  const def = BUILDINGS[job.type];
  const shift = stay(state, c, a, STAY.work, 10);
  const pick = rand(state, c, a, 11);
  const place = job.id;
  const back = (): AgentLeg => leg('work', door, STAY.drop.base, { place });
  // Üreten binalar (M9 aşama 3): önce biriken yığını taşır, girdi eksikse depodan getirir,
  // vardiyadan sonra ürünü en yakın, yeri olan depoya götürür.
  // M11: yakınında depocusu olan üretici malı yalnızca girdisi bitmek ya da yığını dolmak
  // üzereyken kendisi taşır; öncelik depocudadır.
  const covered = isCovered(state, job);
  const produce = (work: AgentLeg, carry: Carry): AgentLeg[] => [
    ...backlog(state, c, a, job, door, carry, covered),
    ...fetchLegs(state, job, door, covered),
    work,
    ...(covered ? [] : haul(state, c, a, job, door, carry)),
  ];

  switch (job.type) {
    case 'woodcutter_camp':
      return produce(leg('work', forestSpot(state, job, door, pick) ?? door, shift, { act: 'chop', place }), 'log');
    case 'forester_lodge':
      return [leg('work', foresterSpot(state, job, door, pick) ?? near(state, door, 4, pick), shift, { act: 'dig', place }), back()];
    case 'gatherer_hut': {
      // Olgun bir böğürtlen, elma ya da mantara yürür (M10 aşama 2).
      // Olgun bir şey yoksa (kış, ya da çevresi toplanmışsa) ağaçlara gitmez: kulübesinde bekler.
      const spot = ripeSpotNear(state, door.x, door.y, WILD_GATHER_RADIUS, ['berry', 'apple', 'mushroom'], pick);
      if (!spot) return [leg('work', door, shift, { hide: true, place }), ...haul(state, c, a, job, door, 'basket')];
      return produce(leg('work', { ...spot, b: null }, shift, { act: 'gather', place }), 'basket');
    }
    case 'healer_hut': {
      // Şifacı ot mevsiminde çayırdaki olgun otları toplar; yoksa kulübesinde hastalara bakar.
      const spot = ripeSpotNear(state, door.x, door.y, HERB_RADIUS, ['herb'], pick);
      if (!spot) return [leg('work', door, shift, { hide: true, place }), ...haul(state, c, a, job, door, 'basket')];
      return produce(leg('work', { ...spot, b: null }, stay(state, c, a, STAY.hunt, 15), { act: 'gather', place }), 'basket');
    }
    case 'hunter_cabin': {
      // Kotanın üstünde hayvanı olan en yakın birkaç sürüden birinin yanına yürür (M10 aşama 3, M11).
      const herds = huntableHerdsNear(state, door.x, door.y).slice(0, 3);
      const herd = herds.length ? herds[Math.floor(pick * herds.length)]! : null;
      const to: AgentPoint = herd ? { x: herd.x, y: herd.y, b: null } : (forestSpot(state, job, door, pick) ?? near(state, door, 6, pick));
      const legs = produce(leg('hunt', to, stay(state, c, a, STAY.hunt, 13), { place, act: 'gather' }), 'sack');
      // Avladıysa et ve post çuvalla kulübeye döner (yığına yazılan av gözle görülür).
      if (herd) legs.splice(legs.findIndex((l) => l.kind === 'hunt') + 1, 0, leg('work', door, STAY.drop.base, { place, carry: 'sack' }));
      return legs;
    }
    case 'fishing_dock':
      return produce(leg('work', door, stay(state, c, a, STAY.fish, 14), { act: 'fish', place }), 'basket');
    case 'field': {
      const work = leg('work', fieldSpot(job, pick), shift, { act: 'dig', place });
      work.fieldTask = 'tend';
      return [work];
    }
    case 'orchard':
      return produce(leg('work', door, shift, { act: 'gather', place }), 'basket');
    case 'pasture':
      return produce(leg('work', door, shift, { place }), 'sack');
    case 'quarry':
    case 'iron_mine':
    case 'clay_pit':
      return produce(leg('work', rockSpot(state, job, door, pick) ?? door, shift, { act: job.type === 'clay_pit' ? 'dig' : 'mine', place }), 'stone');
    case 'firewood_splitter':
      return produce(leg('work', door, shift, { act: 'chop', place }), 'bundle');
    case 'town_square':
    case 'stockpile':
    case 'granary':
    case 'small_granary':
    case 'storehouse':
      return haulerChain(state, c, a, job, door);
    case 'builder_hut':
      if (ctx.sites.length) return buildChain(state, c, a, pickSite(state, c, a));
      return [leg('work', door, shift, { hide: true, place })];
    case 'market':
      // Pazarcı tezgâhı depodan doldurur, sonra tezgâhta satar (M10).
      return [...restockLegs(state, job, door), leg('work', near(state, door, 2, pick), shift, { place })];
    default: {
      // Atölyeler içeride çalışır; hizmet binalarının taşıyacak ürünü yoktur.
      const inside = leg('work', door, shift, { hide: true, place });
      if (!producesGoods(job)) return [inside];
      return produce(inside, 'sack');
    }
  }
}

/**
 * Bina yığına ürün çıkarır mı? Atölyeler ve doğadan toplayanlar her zaman; tarla hasat
 * mevsiminde (ya da yığını kaldıysa), mera sürüsü varken (M9 aşama 5). Ormancı ve
 * hizmetler taşımaz.
 */
export function producesGoods(job: Building): boolean {
  if (job.field) return job.field.stage === 'ripe' || hasPile(job);
  if (job.type === 'pasture') return herdSize(job) > 0 || hasPile(job);
  const id = BUILDINGS[job.type].job;
  if (!id || id === 'farmer' || id === 'forester') return false;
  return Object.keys(JOBS[id].output).length > 0;
}

function hasPile(job: Building): boolean {
  if (job.pile) for (const k in job.pile) if ((job.pile[k as ResourceId] ?? 0) > 1e-6) return true;
  return false;
}

/** Bir işçinin bir vardiyada yığına çıkardığı ana ürün (taşıma kararı için kaba tahmin). */
function shiftOutput(state: GameState, job: Building): { res: ResourceId; perShift: number } | null {
  const shiftDays = (STAY.work.base + STAY.work.random / 2) / TICKS_PER_DAY;
  if (job.field) {
    if (job.field.stage !== 'ripe') return null;
    return { res: CROPS[job.field.crop].food, perShift: (shiftDays / HARVEST_WORK_PER_TILE) * yieldPerTile(state, job) };
  }
  if (job.herd) {
    const first = (Object.entries(ANIMALS[job.herd.kind].produce) as [ResourceId, number][])[0];
    if (!first) return null;
    return { res: first[0], perShift: (herdSize(job) * first[1] * shiftDays) / Math.max(1, job.desiredWorkers) };
  }
  const id = BUILDINGS[job.type].job;
  if (!id) return null;
  const main = (Object.keys(JOBS[id].output) as ResourceId[])[0];
  if (!main) return null;
  return { res: main, perShift: (JOBS[id].output[main] ?? 0) * shiftDays };
}

/** Yığında en çok biriken ürün ve miktarı. */
function topPile(job: Building): { res: ResourceId; n: number } | null {
  let best: { res: ResourceId; n: number } | null = null;
  const pile = job.pile;
  if (pile)
    for (const k in pile) {
      const n = pile[k as ResourceId] ?? 0;
      if (n > (best?.n ?? 1e-6)) best = { res: k as ResourceId, n };
    }
  return best;
}

/**
 * Boştaki köylünün taşıyacağı yığın: en dolu birkaç yığından biri (köylüler dağılsın).
 * Yığın en az LABORER_PILE_LOAD yük olmalı; işçisi olmayan binada 1 birim yeter.
 */
function pickPile(state: GameState, c: Citizen, a: Agent): { b: Building; res: ResourceId } | null {
  const ctx = context(state);
  const top: { b: Building; res: ResourceId; n: number }[] = [];
  for (const b of ctx.byId.values()) {
    if (!b.pile || !b.complete || b.field) continue;
    const p = topPile(b);
    // İşçisi kalmamış binanın yığını azsa da taşınır (yoksa sonsuza dek orada bekler).
    const min = b.desiredWorkers > 0 ? LABORER_PILE_LOAD * loadOf(p?.res ?? 'logs') : 1;
    if (!p || p.n < min) continue;
    top.push({ b, res: p.res, n: p.n / loadOf(p.res) });
  }
  if (top.length === 0) return null;
  top.sort((x, y) => y.n - x.n || x.b.id - y.b.id);
  const k = Math.min(3, top.length);
  return top[(c.id + a.n) % k]!;
}

/** Bir taşıma seferi: kapıda yığından al, depoya götür. */
function haulTrip(state: GameState, c: Citizen, a: Agent, job: Building, door: AgentPoint, carry: Carry, res: ResourceId, k: number, store?: AgentPoint, from?: AgentPoint): AgentLeg[] {
  // Tarlada sepetin durduğu karo; başka binada kapı önü.
  if (from) door = from;
  return [
    { ...leg('work', door, 1, { place: job.id, effect: 'collect' }), res, target: job.id },
    leg('store', store ?? storeFor(state, door, res), stay(state, c, a, STAY.store, 40 + k), { carry, effect: 'deliver' }),
  ];
}

/** Vardiyadan sonra ürünü depoya götürür (taşınacak ürün çıktıysa ya da çıkacaksa). */
function haul(state: GameState, c: Citizen, a: Agent, job: Building, door: AgentPoint, carry: Carry): AgentLeg[] {
  if (!producesGoods(job)) return [];
  const top = topPile(job);
  const out = shiftOutput(state, job);
  // Hasat bittiyse tarla kenarında kalan ürün hemen taşınır.
  if (!out) return top ? haulTrip(state, c, a, job, door, carry, top.res, 0) : [];
  // Yük dolmadan sefere çıkmaz (yol uzun, zaman değerli); az üreten atölye (alet, giysi)
  // birkaç vardiyanın ürününü birden götürür.
  const { res: main, perShift } = out;
  if ((top?.n ?? 0) + perShift < Math.min(HAUL_FILL * loadOf(main), HAUL_SHIFTS * perShift)) return [];
  return haulTrip(state, c, a, job, door, carry, top?.res ?? main, 0);
}

/**
 * Yığın bir yükü aştıysa vardiyadan önce taşır (yığın doluysa üretim durur). Depocusu olan
 * binada yalnızca yığın dolmak üzereyse (M11).
 */
function backlog(state: GameState, c: Citizen, a: Agent, job: Building, door: AgentPoint, carry: Carry, covered = false): AgentLeg[] {
  const top = topPile(job);
  if (!top) return [];
  if (covered && top.n < pileCapacity(job, top.res) * HAULER.producerPileShare) return [];
  const trips = Math.min(MAX_CARRY_TRIPS, Math.floor(top.n / loadOf(top.res)));
  const out: AgentLeg[] = [];
  for (let k = 1; k <= trips; k++) out.push(...haulTrip(state, c, a, job, door, carry, top.res, k));
  return out;
}

/**
 * Atölyenin eksik girdisi için depodan getirme seferleri (girdi başına en fazla bir). Depocusu
 * olan atölye yalnızca girdisi bitmek üzereyse ve yolda girdi yoksa kendisi getirir (M11).
 */
function fetchLegs(state: GameState, job: Building, door: AgentPoint, covered = false): AgentLeg[] {
  const id = BUILDINGS[job.type].job;
  const def = id ? JOBS[id] : undefined;
  if (!def?.input) return [];
  const out: AgentLeg[] = [];
  const workers = Math.max(1, job.desiredWorkers);
  for (const [res, perDay] of Object.entries(def.input) as [ResourceId, number][]) {
    const have = job.input?.[res] ?? 0;
    if (have >= perDay * workers * INPUT_DAYS) continue;
    if (covered && (have >= perDay * workers * HAULER.producerInputDays || inboundInput(state, job, res) > 0)) continue;
    // Ana girdi depoda yoksa seçenek girdi (terzi kumaş, biracı buğday...).
    let pickRes = res;
    if (state.resources[res] < 1 && def.altInput) {
      const alt = (Object.keys(def.altInput) as ResourceId[]).find(
        (k) => state.resources[k] >= 1 && (job.input?.[k] ?? 0) < (def.altInput![k] ?? 0) * workers * INPUT_DAYS,
      );
      if (alt) pickRes = alt;
    }
    if (state.resources[pickRes] < 1) continue;
    out.push(
      { ...leg('store', storeWith(state, door, pickRes), STAY.store.base, { effect: 'fetch' }), res: pickRes, target: job.id },
      leg('work', door, STAY.drop.base, { carry: carryOf(pickRes), place: job.id, effect: 'deliver' }),
    );
  }
  return out;
}

// ---------- M11 aşama 2: depocular ----------

/** Depocusu olan tamamlanmış depolar (gün başında, ilk sorulduğunda). */
function haulStores(state: GameState): Building[] {
  const ctx = context(state);
  if (!ctx.haulStores) {
    const staffed = new Set<number>();
    for (const c of state.citizens) if (c.jobBuildingId !== null) staffed.add(c.jobBuildingId);
    ctx.haulStores = [];
    for (const b of ctx.byId.values()) if (b.complete && BUILDINGS[b.type].job === 'hauler' && staffed.has(b.id)) ctx.haulStores.push(b);
  }
  return ctx.haulStores;
}

/**
 * Depo hizmet alanı (M11 aşama 3, yerleştirirken ve depo kartında gösterilir): merkezden
 * `HAULER.radius` içindeki iş yerleri. Konut ve depolar sayılmaz.
 */
export function haulerArea(state: GameState, cx: number, cy: number): Building[] {
  const out: Building[] = [];
  for (const b of state.buildings) {
    const def = BUILDINGS[b.type];
    if (!def.job || def.storage || def.housing) continue;
    const r = buildingRect(b);
    if (Math.hypot(r.x + r.w / 2 - cx, r.y + r.h / 2 - cy) <= HAULER.radius) out.push(b);
  }
  return out;
}

/** Bina deponun hizmet dairesinde mi? (merkezler arası kuş uçuşu) */
export function inHaulReach(depot: Building, b: Building): boolean {
  const p = buildingRect(depot);
  const q = buildingRect(b);
  return Math.hypot(p.x + p.w / 2 - (q.x + q.w / 2), p.y + p.h / 2 - (q.y + q.h / 2)) <= HAULER.radius;
}

/**
 * Binanın yarıçapında depocusu olan bir depo var mı? Tarla sayılmaz: hasat çürümeden
 * bitmeli, çiftçi hasadı yine kendisi taşır (depocu da yardım eder).
 */
export function isCovered(state: GameState, b: Building): boolean {
  if (b.field) return false;
  const ctx = context(state);
  const map = (ctx.covered ??= new Map());
  let v = map.get(b.id);
  if (v === undefined) {
    v = haulStores(state).some((s) => inHaulReach(s, b));
    map.set(b.id, v);
  }
  return v;
}

/**
 * Atölyelere yolda olan (taşınan ya da alınmak üzere planlanan) girdi: "bina:kaynak" → miktar.
 * Tek geçişte bütün köylüler taranır.
 */
function inboundInputs(state: GameState, skip?: Agent): Map<string, number> {
  const out = new Map<string, number>();
  const add = (to: number, res: ResourceId, n: number) => out.set(`${to}:${res}`, (out.get(`${to}:${res}`) ?? 0) + n);
  for (const c of state.citizens) {
    const a = c.agent;
    if (!a || a === skip) continue;
    if (a.load && a.load.hh === undefined && a.load.from === undefined) add(a.load.to, a.load.res, a.load.n);
    const l = a.leg;
    if (l && l.effect === 'fetch' && l.hh === undefined && l.target !== undefined && l.res && !a.load) add(l.target, l.res, loadOf(l.res));
    for (const q of a.queue) if (q.effect === 'fetch' && q.hh === undefined && q.target !== undefined && q.res) add(q.target, q.res, loadOf(q.res));
  }
  return out;
}

function inboundInput(state: GameState, job: Building, res: ResourceId, skip?: Agent): number {
  return inboundInputs(state, skip).get(`${job.id}:${res}`) ?? 0;
}

/** Bu yığından alınmak üzere planlanmış yük sayısı (başka köylülerin sıradaki 'collect' ayakları). */
function pendingCollect(state: GameState, b: Building, skip?: Agent): number {
  let n = 0;
  for (const c of state.citizens) {
    const a = c.agent;
    if (!a || a === skip) continue;
    if (a.leg?.effect === 'collect' && a.leg.target === b.id && state.tick < a.arrive) n++;
    for (const l of a.queue) if (l.effect === 'collect' && l.target === b.id) n++;
  }
  return n;
}

/** Yığının alabileceği en çok ürün (dolunca üretim durur). */
export function pileCapacity(job: Building, res: ResourceId): number {
  return job.field ? fieldCapacity(job) : PILE_LOADS * loadOf(res);
}

/**
 * Depocunun sıradaki işi: önce yarıçapındaki atölyelerin en acil girdi eksiği (yolda olanı
 * sayarak), sonra en dolu ürün yığını; iş yoksa depoda bekler.
 */
function haulerChain(state: GameState, c: Citizen, a: Agent, depot: Building, door: AgentPoint): AgentLeg[] {
  const ctx = context(state);
  // 1) Girdi: en az günlük girdisi kalan atölye.
  const inbound = inboundInputs(state);
  let best: { b: Building; res: ResourceId; days: number } | null = null;
  for (const b of ctx.byId.values()) {
    if (!b.complete || b.desiredWorkers <= 0 || isSite(b) || !inHaulReach(depot, b)) continue;
    const id = BUILDINGS[b.type].job;
    const def = id ? JOBS[id] : undefined;
    if (!def?.input) continue;
    const workers = Math.max(1, b.desiredWorkers);
    for (const [res, perDay] of Object.entries(def.input) as [ResourceId, number][]) {
      let pick = res;
      if (state.resources[res] < 1 && def.altInput) {
        const alt = (Object.keys(def.altInput) as ResourceId[]).find((k) => state.resources[k] >= 1);
        if (alt) pick = alt;
      }
      if (state.resources[pick] < 1) continue;
      const have = (b.input?.[res] ?? 0) + (pick !== res ? (b.input?.[pick] ?? 0) : 0) + (inbound.get(`${b.id}:${pick}`) ?? 0);
      const target = perDay * workers * INPUT_DAYS;
      if (have >= target) continue;
      const days = have / (perDay * workers);
      if (!best || days < best.days || (days === best.days && b.id < best.b.id)) best = { b, res: pick, days };
    }
  }
  if (best) {
    const wdoor = doorPoint(state, best.b);
    return [
      { ...leg('store', storeWith(state, wdoor, best.res), STAY.store.base, { effect: 'fetch' }), res: best.res, target: best.b.id },
      leg('work', wdoor, STAY.drop.base, { carry: carryOf(best.res), place: null, effect: 'deliver' }),
    ];
  }
  // 2) Ürün: yarıçapındaki en dolu yığınlardan biri (alınmak üzere olanlar düşülür).
  const piles: { b: Building; res: ResourceId; fill: number }[] = [];
  for (const b of ctx.byId.values()) {
    if (!b.pile || !b.complete || !inHaulReach(depot, b)) continue;
    const p = topPile(b);
    if (!p) continue;
    // Hazır sepeti olmayan tarlaya gidilmez.
    if (b.field && !fieldDelivery(state, c, a, b)) continue;
    const left = p.n - pendingCollect(state, b, a) * loadOf(p.res) * WHEELBARROW.load;
    const min = b.desiredWorkers > 0 ? HAULER.minPile * loadOf(p.res) : 1;
    if (left < min) continue;
    piles.push({ b, res: p.res, fill: left / pileCapacity(b, p.res) });
  }
  if (piles.length) {
    piles.sort((x, y) => y.fill - x.fill || x.b.id - y.b.id);
    const k = Math.min(2, piles.length);
    const p = piles[(c.id + a.n) % k]!;
    const trip = p.b.field ? fieldDelivery(state, c, a, p.b) : null;
    return trip ?? haulTrip(state, c, a, p.b, doorPoint(state, p.b), carryOf(p.res), p.res, 0);
  }
  // 3) İş yok: deponun yanında bekler.
  return [leg('work', near(state, door, 2, rand(state, c, a, 19)), stay(state, c, a, HAULER.wait, 19), { place: depot.id })];
}

/**
 * Gidilecek şantiye: malzemesi taşınmamış en eski birkaç şantiye arasından (taşıyıcılar
 * dağılsın ama emek de dağılmasın); hepsine malzeme geldiyse herhangi biri.
 */
function pickSite(state: GameState, c: Citizen, a: Agent): Building {
  const ctx = context(state);
  const needing: Building[] = [];
  for (const b of ctx.sites) {
    if (needing.length >= SITES_IN_PARALLEL) break;
    const reserve = siteReserve(state, b);
    if (MATERIAL_IDS.some((k) => (reserve[k] ?? 0) > 0)) needing.push(b);
  }
  const list = needing.length > 0 ? needing : ctx.sites;
  return list[(c.id + Math.floor(a.n / 3)) % list.length]!;
}

/**
 * İnşaat: şantiyenin depoda ayrılmış malzemesi varsa depodan bir yük alıp şantiyeye taşır
 * (daha malzeme gerekiyorsa bırakıp yeni sefere çıkar); hepsi geldiyse şantiyede çakar.
 */
function buildChain(state: GameState, c: Citizen, a: Agent, site: Building): AgentLeg[] {
  const door = doorPoint(state, site);
  const spot = edgeSpot(state, site, rand(state, c, a, 20)) ?? door;
  const hammer = stay(state, c, a, STAY.site, 22);
  const reserve = siteReserve(state, site);
  const res = MATERIAL_IDS.find((k) => (reserve[k] ?? 0) > 0);
  if (!res) return [leg('site', spot, hammer, { act: 'hammer', place: site.id })];
  // Yükü bırakınca hemen yeni sefere çıkar: çakma emeği günlük hesaplanır, taşıma
  // ise gerçek zaman alır; taşıyıcıların şantiyede oyalanmaması inşaatı hızlandırır.
  const store = storageNear(state, door, 'goods');
  return [
    { ...leg('store', store, STAY.store.base, { place: site.id, effect: 'pickup' }), res, target: site.id },
    leg('site', spot, stay(state, c, a, UNLOAD_STAY, 23), {
      carry: carryOf(res),
      act: 'hammer',
      place: site.id,
      effect: 'deliver',
    }),
  ];
}

function choreChain(state: GameState, c: Citizen, a: Agent, home: AgentPoint): AgentLeg[] {
  const ctx = context(state);
  const r = rand(state, c, a, 30);
  const atHome = (carry: Carry | null = null): AgentLeg =>
    leg('home', home, stay(state, c, a, STAY.homeAfterChore, 31), { hide: home.b !== null, carry });
  if (r < CHORE_WATER) {
    const water = waterNear(state, home, rand(state, c, a, 32));
    if (water) return [leg('water', water, STAY.water.base), atHome('bucket')];
  }
  if (r < CHORE_FOOD || ctx.cold) {
    // Kileri doldurma (gerçek taşıma); evsizler ve dolu kiler için meydana uğrar.
    const trip = home.b !== null ? (pantryTrip(state, c, a, home, false) ?? shopTrip(state, c, a, home, true)) : null;
    if (trip) return trip;
  }
  const center = villageCenter(state, layout(state).map);
  return [leg('square', near(state, { ...center, b: null }, 5, rand(state, c, a, 33)), stay(state, c, a, STAY.square, 34)), atHome()];
}

// ---------- Kiler (M9 aşama 4) ----------

/** Hanenin günlük ihtiyacı: gıda (doyuruculuk birimi) ve yakacak (önümüzdeki soğuğa göre). */
function dailyNeed(state: GameState, h: Household): { food: number; wood: number } {
  const ctx = context(state);
  const home = h.homeId !== null ? ctx.byId.get(h.homeId) : undefined;
  const members = ctx.members.get(h.id) ?? [];
  const food = householdFoodNeed(
    state,
    h,
    members.map((m) => consumptionFactor(ageOf(state, m))),
  );
  const wood = home ? householdWoodNeed(state, h, home, ctx.sharing.get(home.id) ?? 1) * ctx.coldAhead : 0;
  return { food, wood };
}

/** Yolda (ya da planlanmış seferde) bu haneye gelen miktar; `skip` sayılmaz. Gıda doyuruculukla. */
function pantryInbound(state: GameState, h: Household, food: boolean, skip?: Agent): number {
  let n = 0;
  const value = (res: ResourceId): number => (food ? (isFood(res) ? FOODS[res as FoodId].nutrition : 0) : res === 'firewood' ? 1 : 0);
  for (const m of context(state).members.get(h.id) ?? []) {
    const a = m.agent;
    if (!a || a === skip) continue;
    if (a.load?.hh === h.id) n += a.load.n * value(a.load.res);
    for (const l of a.leg ? [a.leg, ...a.queue] : a.queue) {
      if (l.effect === 'fetch' && l.hh === h.id && l.res) n += loadOf(l.res) * value(l.res);
    }
  }
  return n;
}

/** Kilerdeki gıda (doyuruculuk birimi). */
function pantryFood(h: Household): number {
  let n = 0;
  const p = h.pantry;
  if (p) for (const id of FOOD_IDS) n += (p[id] ?? 0) * FOODS[id].nutrition;
  return n;
}

/**
 * Kilerin hedefe kalan eksiği (bu kaynağın biriminde). Hedef PANTRY_DAYS günlük ihtiyaç; gıdada en az
 * bir dolu yük (yürüyüş uzun sürdüğü için seferler az ve dolu olmalı). Yakacak önümüzdeki soğuğa
 * göredir: ilkbaharda odun evlerde birikmesin.
 */
function pantryGap(state: GameState, h: Household, res: ResourceId, skip?: Agent): number {
  const need = dailyNeed(state, h);
  if (res === 'firewood') {
    if (need.wood <= 0) return 0;
    return woodTarget(state, need.wood) - (h.pantry?.firewood ?? 0) - pantryInbound(state, h, false, skip);
  }
  if (!isFood(res)) return 0;
  const value = FOODS[res as FoodId].nutrition;
  const target = Math.max(need.food * PANTRY_DAYS, loadOf(res) * value);
  return (target - pantryFood(h) - pantryInbound(state, h, true, skip)) / value;
}

/** Kilerdeki yakacak hedefi: soğuk mevsimde (sonbahar, kış) en az bir dolu yük; ilkbaharda yalnızca birkaç günlük. */
function woodTarget(state: GameState, perDay: number): number {
  const days = perDay * PANTRY_DAYS;
  return context(state).cold ? Math.max(days, loadOf('firewood')) : days;
}

/** Kilere alınacak gıda: kilerde en az olan gruptan, köyde en çok bulunanı. */
function pickFood(state: GameState, h: Household): FoodId | null {
  const byGroup: Record<FoodGroup, number> = { grain: 0, produce: 0, protein: 0, dairy: 0 };
  for (const id of FOOD_IDS) byGroup[FOODS[id].group] += (h.pantry?.[id] ?? 0) * FOODS[id].nutrition;
  let best: FoodId | null = null;
  let bestScore = -Infinity;
  for (const id of FOOD_IDS) {
    const stock = state.resources[id];
    if (stock < 1) continue;
    // Grup ne kadar azsa ve köyde ne kadar çoksa o kadar öncelikli.
    const score = Math.log(stock) - byGroup[FOODS[id].group] * 0.2;
    if (score > bestScore) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Kileri doldurma seferi: depodan bir yük gıda ya da yakacak alıp eve taşır. Acil sefer kiler
 * PANTRY_URGENT_DAYS günün altındaysa çıkar (iş bırakılır); olağan sefer ev işi olarak,
 * eksik en az yarım yük ya da hedefin dörtte biriyse. Başka bir üye zaten yoldaysa çıkılmaz
 * (yoldaki yük eksikten düşülür).
 */
function pantryTrip(state: GameState, c: Citizen, a: Agent, home: AgentPoint, urgent: boolean): AgentLeg[] | null {
  if (c.householdId === null || home.b === null) return null;
  const h = context(state).households.get(c.householdId);
  if (!h || h.homeId !== home.b) return null;
  const need = dailyNeed(state, h);
  const options: { res: ResourceId; days: number; gap: number }[] = [];
  if (need.food > 0) {
    const res = pickFood(state, h);
    if (res) {
      const have = pantryFood(h) + pantryInbound(state, h, true);
      options.push({ res, days: have / need.food, gap: pantryGap(state, h, res) });
    }
  }
  // Yakacak acil sefere yalnızca kışın değer (sonbaharda eksik köy deposundan yakılır).
  if (need.wood > 0 && state.resources.firewood >= 1 && (!urgent || context(state).winter)) {
    const have = (h.pantry?.firewood ?? 0) + pantryInbound(state, h, false);
    options.push({ res: 'firewood', days: have / need.wood, gap: pantryGap(state, h, 'firewood') });
  }
  options.sort((x, y) => x.days - y.days);
  const pick = options[0];
  if (!pick || pick.gap <= 0) return null;
  const load = loadOf(pick.res);
  if (urgent) {
    // Acil sefer: köyde getirmeye değecek kadar varsa (yoksa boşuna gidip gelmesin).
    if (pick.days >= PANTRY_URGENT_DAYS || state.resources[pick.res] < Math.min(pick.gap, load * PANTRY_MIN_TRIP)) return null;
  } else {
    // Olağan sefer: eksik bir yükün PANTRY_TRIP_FILL kadarını (ya da hedefin yarısını) bulunca.
    const target = pick.res === 'firewood' ? woodTarget(state, need.wood) : Infinity;
    const enough = Math.min(load * PANTRY_TRIP_FILL, target / 2);
    if (pick.gap < enough || state.resources[pick.res] < enough) return null;
  }
  // Pazar yakınsa ve tezgâhta varsa pazardan, yoksa depodan (M10).
  const market = marketWith(state, home.b, pick.res);
  const store = market ? doorPoint(state, market) : storeWith(state, home, pick.res);
  const fetch = leg(market ? 'market' : 'store', store, stay(state, c, a, STAY.store, 35), { effect: 'fetch' });
  fetch.res = pick.res;
  fetch.target = home.b;
  fetch.hh = h.id;
  const back = leg('home', home, stay(state, c, a, STAY.homeAfterChore, 36), { hide: true, carry: carryOf(pick.res), effect: 'deliver' });
  return [fetch, back];
}

// ---------- Pazar tezgâhı ve alışveriş (M10 aşama 1) ----------

/** Tezgâhın bu maldan hedefe kalan eksiği. Gıda hedefi grup başınadır. */
function stallNeed(market: Building, res: ResourceId): number {
  const s = market.stall ?? {};
  if (isFood(res)) {
    const group = FOODS[res as FoodId].group;
    let have = 0;
    for (const id of FOOD_IDS) if (FOODS[id].group === group) have += s[id] ?? 0;
    return Math.max(0, MARKET_STALL.foodPerGroup - have);
  }
  if (res === 'firewood' || res === 'clothes' || res === 'tools') return Math.max(0, MARKET_STALL[res] - (s[res] ?? 0));
  return 0;
}

/** Tezgâhtan en fazla n birim alır. */
function takeStall(market: Building, res: ResourceId, n: number): number {
  const s = market.stall;
  const have = s?.[res] ?? 0;
  const take = Math.max(0, Math.min(n, have));
  if (take <= 0) return 0;
  if (have - take > 1e-9) s![res] = have - take;
  else delete s![res];
  return take;
}

/**
 * Tezgâhı doldurma seferleri: en eksik mallar için depodan birer yük (en fazla MARKET_TRIPS).
 * Gıdada her grubun köyde en çok bulunan yiyeceği getirilir.
 */
function restockLegs(state: GameState, market: Building, door: AgentPoint): AgentLeg[] {
  const wants: { res: ResourceId; gap: number }[] = [];
  const groups = new Map<FoodGroup, FoodId>();
  for (const id of FOOD_IDS) {
    if (state.resources[id] < 1) continue;
    const best = groups.get(FOODS[id].group);
    if (!best || state.resources[id] > state.resources[best]) groups.set(FOODS[id].group, id);
  }
  for (const id of groups.values()) wants.push({ res: id, gap: stallNeed(market, id) / MARKET_STALL.foodPerGroup });
  for (const res of ['firewood', 'clothes', 'tools'] as const) {
    if (state.resources[res] >= 1) wants.push({ res, gap: stallNeed(market, res) / MARKET_STALL[res] });
  }
  // Yarıdan çok eksik olanlar, en eksik önce.
  const picks = wants
    .filter((w) => w.gap >= 0.5)
    .sort((x, y) => y.gap - x.gap || (x.res < y.res ? -1 : 1))
    .slice(0, MARKET_TRIPS);
  const out: AgentLeg[] = [];
  for (const { res } of picks) {
    out.push(
      { ...leg('store', storeWith(state, door, res), STAY.store.base, { effect: 'fetch' }), res, target: market.id },
      leg('work', door, STAY.drop.base, { carry: carryOf(res), place: market.id, effect: 'deliver' }),
    );
  }
  return out;
}

/** Evin yarıçapındaki, pazarcısı olan ve tezgâhında bu maldan bulunan pazar. */
function marketWith(state: GameState, homeId: number | null, res: ResourceId, min = 1): Building | null {
  if (homeId === null) return null;
  const ctx = context(state);
  let best: Building | null = null;
  for (const id of servicesFor(state, 'market', homeId)) {
    const m = ctx.byId.get(id);
    if (!m || m.desiredWorkers <= 0 || (m.stall?.[res] ?? 0) < min) continue;
    if (!best || (m.stall![res] ?? 0) > (best.stall![res] ?? 0)) best = m;
  }
  return best;
}

/** Hanede bu eşyaya ihtiyacı olanlar (evsiz ya da hanesiz köylü yalnızca kendisi). */
function shoppers(state: GameState, c: Citizen, item: 'tools' | 'clothes'): Citizen[] {
  const members = c.householdId !== null ? (context(state).members.get(c.householdId) ?? [c]) : [c];
  return members.filter((m) => needsItem(state, m, item));
}

/** Hanenin ev yedeği hedefi: kişi başına giysi, çalışan başına alet. */
function homeItemTarget(state: GameState, c: Citizen, item: 'tools' | 'clothes'): number {
  const members = c.householdId !== null ? (context(state).members.get(c.householdId) ?? [c]) : [c];
  return item === 'clothes' ? members.length : members.filter((m) => canWork(state, m)).length;
}

function householdOf(state: GameState, c: Citizen): Household | null {
  return c.householdId !== null ? (context(state).households.get(c.householdId) ?? null) : null;
}

/** Ev yedeğinin eksiği (parça). Evsiz hane yedek tutmaz. */
function homeItemGap(state: GameState, c: Citizen, item: 'tools' | 'clothes', home: AgentPoint): number {
  const h = householdOf(state, c);
  if (!h || home.b === null || h.homeId !== home.b) return 0;
  return Math.max(0, homeItemTarget(state, c, item) - Math.floor(h.pantry?.[item] ?? 0));
}

/**
 * Alışveriş seferi: hanede eşyası yenilenecek biri varsa ve evdeki yedek yetmiyorsa pazara
 * (tezgâhta varsa) ya da depoya gider. `stock`: yalnızca ev yedeğini doldurma seferi
 * (dinlenmeye giderken ya da boşta). Hanenin başka bir üyesi zaten yoldaysa çıkılmaz.
 */
function shopTrip(state: GameState, c: Citizen, a: Agent, home: AgentPoint, stock = false): AgentLeg[] | null {
  if (c.illness) return null;
  const members = c.householdId !== null ? (context(state).members.get(c.householdId) ?? [c]) : [c];
  for (const item of ['clothes', 'tools'] as const) {
    if (state.resources[item] < 1 && !marketWith(state, home.b, item)) continue;
    const spare = Math.floor(householdOf(state, c)?.pantry?.[item] ?? 0);
    const urgent = shoppers(state, c, item).length > spare;
    if (stock) {
      const gap = homeItemGap(state, c, item, home);
      if (!urgent && gap < Math.min(HOME_ITEM_TRIP_MIN, homeItemTarget(state, c, item))) continue;
      if (gap <= 0 && !urgent) continue;
    } else if (!urgent) continue;
    if (members.some((m) => m !== c && m.agent && [m.agent.leg, ...m.agent.queue].some((l) => l?.effect === 'buy' && l.res === item))) continue;
    const market = marketWith(state, home.b, item);
    const to = market ? doorPoint(state, market) : storeWith(state, home, item);
    const buy = leg(market ? 'market' : 'store', to, stay(state, c, a, STAY.store, 37), { effect: 'buy' });
    buy.res = item;
    return [buy, leg('home', home, STAY.drop.base, { hide: home.b !== null, carry: 'sack' })];
  }
  return null;
}

/**
 * Varışta: önce eşyası yenilenecek herkese (evdeki yedek yetmeyenlere) yenisini alır, sonra
 * ev yedeğini hedefe tamamlar (en fazla SHOP_MAX_ITEMS parça). Yedek eve götürülür.
 */
function shop(state: GameState, c: Citizen, l: AgentLeg): void {
  const item = l.res === 'tools' ? 'tools' : 'clothes';
  const place = l.to.b !== null ? (context(state).byId.get(l.to.b) ?? null) : null;
  const h = householdOf(state, c);
  const homeOk = !!h && h.homeId !== null;
  const buyOne = (): boolean => {
    let got = place?.type === 'market' ? takeStall(place, item, 1) : 0;
    if (got < 1 - 1e-9) got += takeAt(state, place?.type === 'market' ? null : place, item, 1 - got);
    if (got < 1 - 1e-9) {
      // Yetmedi: aldığını geri koy (yarım eşya olmaz).
      if (got > 0) state.resources[item] += got;
      return false;
    }
    return true;
  };
  let bought = 0;
  for (const m of shoppers(state, c, item)) {
    if (bought >= SHOP_MAX_ITEMS) return;
    // Evde yedek varsa onu giyer (alışveriş yedeği tamamlar).
    if (homeOk && (h!.pantry?.[item] ?? 0) >= 1) {
      h!.pantry![item]! -= 1;
      equip(state, m, item);
      continue;
    }
    if (!buyOne()) return;
    bought++;
    equip(state, m, item);
  }
  if (!homeOk) return;
  const target = homeItemTarget(state, c, item);
  while (bought < SHOP_MAX_ITEMS && Math.floor(h!.pantry?.[item] ?? 0) < target) {
    if (!buyOne()) return;
    bought++;
    const p = (h!.pantry ??= {});
    p[item] = (p[item] ?? 0) + 1;
  }
}

/** Pazar yıkılınca ya da yanınca tezgâhtaki mal köy stoğuna döner. */
export function releaseStall(state: GameState, b: Building): void {
  if (!b.stall) return;
  for (const k in b.stall) state.resources[k as ResourceId] += b.stall[k as ResourceId] ?? 0;
  delete b.stall;
}

// ---------- Topla / kes emirleri (M10 aşama 2) ----------

/** Emir alanındaki iş: ağaç (kütük), taş yığını ya da olgun bitki. */
function orderTarget(state: GameState, i: number): { res: ResourceId; work: number; act: Act } | null {
  const L = layout(state);
  if (hasTree(state, L.map, L.grids, i)) return { res: 'logs', work: ORDER_WORK_TICKS.tree, act: 'chop' };
  const kind = wildKindAt(state, i);
  if (clearingAt(state, i) && state.trees.cleared?.[i] === undefined && L.grids.occupancy[i] === 0) {
    // Temizleme: fidan sökülür, bitki (olgun değilse de) kökünden alınır.
    if (hasSapling(state, i)) return { res: 'logs', work: ORDER_WORK_TICKS.plant, act: 'chop' };
    if (kind && kind !== 'stones') return { res: WILD[kind].res, work: ORDER_WORK_TICKS.plant, act: 'gather' };
  }
  if (!kind || wildLeft(state, i) <= 0) return null;
  if (kind === 'stones') return { res: 'stone', work: ORDER_WORK_TICKS.stones, act: 'mine' };
  return { res: WILD[kind].res, work: ORDER_WORK_TICKS.plant, act: 'gather' };
}

/** Karo bir temizleme emrinin içinde mi? */
function clearingAt(state: GameState, i: number): boolean {
  const size = mapSize();
  const x = i % size;
  const y = (i - x) / size;
  return (state.orders ?? []).some((o) => o.clear && x >= o.x && x < o.x + o.w && y >= o.y && y < o.y + o.h);
}

/** Emirlerdeki bütün işler (karo sırasıyla). Emir başına tek tarama; tick bağlamında önbellekli. */
function orderTiles(state: GameState): number[] {
  const ctx = context(state);
  if (ctx.orderTiles) return ctx.orderTiles;
  const out: number[] = [];
  const size = mapSize();
  for (const o of state.orders ?? []) {
    for (let y = o.y; y < o.y + o.h; y++) {
      for (let x = o.x; x < o.x + o.w; x++) {
        if (!inBounds(x, y)) continue;
        const i = y * size + x;
        if (orderTarget(state, i)) out.push(i);
      }
    }
  }
  ctx.orderTiles = out;
  return out;
}

/**
 * Emir seferi: köylüye en yakın birkaç işten birine yürür, keser ya da toplar, bir yükü en
 * yakın depoya götürür. Aynı işe herkes yığılmasın diye en yakın 4 işten biri seçilir.
 */
function orderTrip(state: GameState, c: Citizen, a: Agent): AgentLeg[] | null {
  const tiles = orderTiles(state);
  if (tiles.length === 0) return null;
  const from = a.leg?.to ?? a.from;
  const size = mapSize();
  const near4: { i: number; d: number }[] = [];
  for (const i of tiles) {
    const d = Math.abs((i % size) - from.x) + Math.abs(Math.floor(i / size) - from.y);
    if (near4.length < 4) near4.push({ i, d });
    else if (d < near4[3]!.d) near4[3] = { i, d };
    else continue;
    near4.sort((p, q) => p.d - q.d || p.i - q.i);
  }
  const i = near4[(c.id + a.n) % near4.length]!.i;
  const target = orderTarget(state, i);
  if (!target) return null;
  const spot: AgentPoint = { x: i % size, y: Math.floor(i / size), b: null };
  const store = storeFor(state, spot, target.res);
  if (store.b === null) return null;
  const work = leg('work', spot, target.work, { act: target.act, effect: 'harvest' });
  work.tile = i;
  work.res = target.res;
  return [work, leg('store', store, stay(state, c, a, STAY.store, 41), { carry: carryOf(target.res), effect: 'deliver' })];
}

/** Varışta emir işi: ağaçtan kütük, yığından taş, bitkiden ürün; bir yük kadar. */
function harvest(state: GameState, a: Agent, l: AgentLeg, c: Citizen): void {
  const load = helperLoad(state, c);
  const next = a.queue[0];
  const i = l.tile;
  const to = next?.effect === 'deliver' ? next.to.b : null;
  if (i === undefined || to === null) return emptyHanded(next, l.to, null);
  const L = layout(state);
  let res: ResourceId | null = null;
  let n = 0;
  if (hasTree(state, L.map, L.grids, i)) {
    const w = wildState(state);
    res = 'logs';
    n = Math.min(loadOf('logs') * load, ORDER_LOGS_PER_TREE - (w.cut[i] ?? 0));
    w.cut[i] = (w.cut[i] ?? 0) + n;
    if (w.cut[i]! >= ORDER_LOGS_PER_TREE - 1e-9) {
      // Ağaç kesildi: haritadan kalkar (orman kendiliğinden çok yavaş geri gelir).
      // Temizleme emrinde kütüğü de sökülür, orada bir daha ağaç çıkmaz.
      delete w.cut[i];
      delete state.trees.planted[i];
      state.trees.felled[i] = state.tick;
      if (clearingAt(state, i) && !wildKindAt(state, i)) clearTile(state, i);
    }
    w.rev++;
  } else if (clearingAt(state, i) && hasSapling(state, i)) {
    clearTile(state, i);
    w0(state).rev++;
  } else {
    const kind = wildKindAt(state, i);
    if (kind) {
      res = WILD[kind].res;
      n = takeWild(state, i, loadOf(res) * load);
      // Temizleme: bitki kökünden alınır (taş yığını bitince zaten kaybolur).
      if (kind !== 'stones' && clearingAt(state, i)) {
        clearTile(state, i);
        w0(state).rev++;
      }
    }
  }
  context(state).orderTiles = undefined;
  if (!res || n <= 0) return emptyHanded(next, l.to, null);
  a.load = { res, n, to };
  next!.carry = carryOf(res);
}

const w0 = wildState;

/** Ay başı: işi kalmamış emirler kalkar. */
export function monthlyOrders(state: GameState): void {
  if (!state.orders?.length) return;
  const size = mapSize();
  state.orders = state.orders.filter((o) => {
    for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) if (inBounds(x, y) && orderTarget(state, y * size + x)) return true;
    return false;
  });
}

// ---------- Yer bulma ----------

function door(state: GameState, b: Building): Tile | null {
  const L = layout(state);
  let d = L.doors.get(b.id);
  if (d === undefined) {
    d = doorTile(b, L.map, L.grids);
    L.doors.set(b.id, d);
  }
  return d;
}

function doorPoint(state: GameState, b: Building): AgentPoint {
  const d = door(state, b);
  if (d) return { x: d.x, y: d.y, b: b.id };
  const r = buildingRect(b);
  return { x: r.x, y: Math.min(r.y + r.h, mapSize() - 1), b: b.id };
}

/** Köylünün evinin kapısı; evsizse meydanın yakını. */
export function homePoint(state: GameState, c: Citizen): AgentPoint {
  const ctx = context(state);
  const homeId = c.householdId !== null ? ctx.homeOf.get(c.householdId) : null;
  const home = homeId != null ? ctx.byId.get(homeId) : undefined;
  if (home) {
    const d = door(state, home);
    if (d) return { x: d.x, y: d.y, b: home.id };
  }
  const center = villageCenter(state, layout(state).map);
  return near(state, { ...center, b: null }, 3, hashFloat(state.seed, c.id, 3));
}

/** En yakın uygun deponun kapısı (gıda için ambar, mal için depo; yoksa genel depo / meydan). */
function storageNear(state: GameState, from: Tile, kind: 'food' | 'goods'): AgentPoint {
  let best: AgentPoint | null = null;
  let bestScore = Infinity;
  for (const b of state.buildings) {
    if (!b.complete || !STORAGE_TYPES.includes(b.type)) continue;
    const sk = BUILDINGS[b.type].storage?.kind;
    if (sk && sk !== 'general' && sk !== kind) continue;
    const r = buildingRect(b);
    // Türüne uygun depo genel depoya tercih edilir.
    const score = (Math.abs(r.x + r.w / 2 - from.x) + Math.abs(r.y + r.h / 2 - from.y)) * (sk === kind ? 0.7 : 1);
    if (score >= bestScore) continue;
    const d = door(state, b);
    if (!d) continue;
    best = { x: d.x, y: d.y, b: b.id };
    bestScore = score;
  }
  if (best) return best;
  const center = villageCenter(state, layout(state).map);
  return near(state, { ...center, b: null }, 3, 0);
}

/** En yakın depo (kuş uçuşu, türüne uygun depo tercihli) — koşulu sağlayanlar arasından. */
function nearestStore(state: GameState, from: Tile, res: ResourceId, ok: (b: Building) => boolean): AgentPoint | null {
  let best: AgentPoint | null = null;
  let bestScore = Infinity;
  const food = isFood(res);
  for (const b of state.buildings) {
    const s = BUILDINGS[b.type].storage;
    if (!b.complete || !s || !accepts(b, res) || !ok(b)) continue;
    const r = buildingRect(b);
    const special = s.kind === (food ? 'food' : 'goods');
    const score = (Math.abs(r.x + r.w / 2 - from.x) + Math.abs(r.y + r.h / 2 - from.y)) * (special ? 0.7 : 1);
    if (score >= bestScore) continue;
    const d = door(state, b);
    if (!d) continue;
    best = { x: d.x, y: d.y, b: b.id };
    bestScore = score;
  }
  return best;
}

/** Ürünün götürüleceği depo: en yakın, yeri olan; hiçbirinde yer yoksa en yakın uygun depo. */
function storeFor(state: GameState, from: Tile, res: ResourceId): AgentPoint {
  return (
    nearestStore(state, from, res, (b) => storeRoom(b, res) >= 1) ??
    nearestStore(state, from, res, () => true) ??
    storageNear(state, from, isFood(res) ? 'food' : 'goods')
  );
}

/** Girdinin alınacağı depo: en yakın, o maldan bulunduran (envanter güncel değilse yine en yakını). */
function storeWith(state: GameState, from: Tile, res: ResourceId): AgentPoint {
  return (
    nearestStore(state, from, res, (b) => (b.inv?.[res] ?? 0) >= 1) ??
    nearestStore(state, from, res, () => true) ??
    storageNear(state, from, isFood(res) ? 'food' : 'goods')
  );
}

/** Kuyu varsa en yakını, yoksa yakın bir nehir kıyısı. */
function waterNear(state: GameState, from: Tile, r: number): AgentPoint | null {
  let best: AgentPoint | null = null;
  let bestDist = Infinity;
  for (const b of state.buildings) {
    if (b.type !== 'well' || !b.complete) continue;
    const d = door(state, b);
    if (!d) continue;
    const dist = Math.abs(d.x - from.x) + Math.abs(d.y - from.y);
    if (dist < bestDist) {
      best = { x: d.x, y: d.y, b: b.id };
      bestDist = dist;
    }
  }
  if (best) return best;
  const L = layout(state);
  if (L.map.distWater[tileIndex(from.x, from.y)]! > RIVER_WATER_RANGE) return null;
  const t = spot(state, `w${from.x},${from.y}`, Math.floor(r * 3), from, RIVER_WATER_RANGE, (_i, x, y) => touches(L.map, x, y, TERRAIN.water));
  return t ? { ...t, b: null } : null;
}

function forestSpot(state: GameState, job: Building, from: AgentPoint, r: number): AgentPoint | null {
  const rule = BUILDINGS[job.type].placement;
  const radius = rule && rule.kind === 'nearForest' ? rule.distance + 3 : 8;
  const map = layout(state).map;
  const t = spot(state, `f${job.id}`, Math.floor(r * WORK_SPOTS), from, radius, (i) => map.forest[i] === 1);
  return t ? { ...t, b: job.id } : null;
}

/**
 * Ormancının dairesinde, köyün dışında kalan bir çimen karo. Yer önbelleği yerleşime bağlıdır:
 * ağaç durumuna bakmaz (kayıttan sonra da aynı yer seçilsin).
 */
function foresterSpot(state: GameState, job: Building, from: AgentPoint, r: number): AgentPoint | null {
  const L = layout(state);
  const ok = (i: number, x: number, y: number) =>
    L.map.terrain[i] === TERRAIN.grass && Math.hypot(x - from.x, y - from.y) <= FORESTER_RADIUS && !nearBuilding(state, L.grids, i);
  const t = spot(state, `fo${job.id}`, Math.floor(r * WORK_SPOTS), from, FORESTER_RADIUS, ok);
  return t ? { ...t, b: job.id } : null;
}

function rockSpot(state: GameState, job: Building, from: AgentPoint, r: number): AgentPoint | null {
  const map = layout(state).map;
  const t = spot(state, `r${job.id}`, Math.floor(r * WORK_SPOTS), from, 6, (_i, x, y) => touches(map, x, y, TERRAIN.rock));
  return t ? { ...t, b: job.id } : null;
}

/** Tarlada çalışılacak karo (bina başına birkaç sabit nokta). */
function fieldSpot(job: Building, r: number): AgentPoint {
  const rect = buildingRect(job);
  const k = Math.floor(r * WORK_SPOTS);
  // Modüler tarla: boyanan karolardan biri (M11 aşama 3).
  if (job.mask && job.mask.length > 0) {
    const i = job.mask[Math.floor(hashFloat(job.id, k, 1) * job.mask.length)]!;
    const s = mapSize();
    return { x: i % s, y: Math.floor(i / s), b: job.id };
  }
  return {
    x: rect.x + Math.floor(hashFloat(job.id, k, 1) * rect.w),
    y: rect.y + Math.floor(hashFloat(job.id, k, 2) * rect.h),
    b: job.id,
  };
}

/** Şantiyenin kenarına bitişik yürünebilir bir karo. */
function edgeSpot(state: GameState, site: Building, r: number): AgentPoint | null {
  const L = layout(state);
  const k = Math.floor(r * WORK_SPOTS);
  const key = `e${site.id}:${k}`;
  let t = L.spots.get(key);
  if (t === undefined) {
    t = null;
    const rect = buildingRect(site);
    const ring: Tile[] = [];
    for (let x = rect.x - 1; x <= rect.x + rect.w; x++) ring.push({ x, y: rect.y - 1 }, { x, y: rect.y + rect.h });
    for (let y = rect.y; y < rect.y + rect.h; y++) ring.push({ x: rect.x - 1, y }, { x: rect.x + rect.w, y });
    for (let tries = 0; tries < 8; tries++) {
      const cand = ring[Math.floor(hashFloat(site.id, k, tries, 5) * ring.length)]!;
      if (isWalkable(L.map, L.grids, cand.x, cand.y)) {
        t = cand;
        break;
      }
    }
    L.spots.set(key, t);
  }
  return t ? { ...t, b: site.id } : null;
}

/** Bir noktanın çevresinde yürünebilir karo (merkez başına 4 sabit nokta). */
function near(state: GameState, center: AgentPoint, radius: number, r: number): AgentPoint {
  const t = spot(state, `n${center.x},${center.y},${radius}`, Math.floor(r * 4), center, radius, () => true);
  return t ? { ...t, b: center.b } : center;
}

/**
 * Önbellekli rastgele nokta: aynı anahtar ve sıra (k) için yerleşim değişene dek aynı karo.
 * Böylece yürüme maliyetleri de önbellekte tutulur.
 */
function spot(state: GameState, key: string, k: number, center: Tile, radius: number, ok: (i: number, x: number, y: number) => boolean): Tile | null {
  const L = layout(state);
  const full = `${key}:${k}`;
  const hit = L.spots.get(full);
  if (hit !== undefined) return hit;
  let found: Tile | null = null;
  const salt = center.x * 131 + center.y * 7 + radius;
  for (let tries = 0; tries < 24; tries++) {
    const x = center.x + Math.round((hashFloat(state.seed, salt, k * 31 + tries, 1) * 2 - 1) * radius);
    const y = center.y + Math.round((hashFloat(state.seed, salt, k * 31 + tries, 2) * 2 - 1) * radius);
    if (!isWalkable(L.map, L.grids, x, y)) continue;
    if (ok(tileIndex(x, y), x, y)) {
      found = { x, y };
      break;
    }
  }
  L.spots.set(full, found);
  return found;
}

function touches(map: WorldMap, x: number, y: number, terrain: number): boolean {
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx;
      const ny = y + dy;
      if (inBounds(nx, ny) && map.terrain[tileIndex(nx, ny)] === terrain) return true;
    }
  }
  return false;
}

// ---------- Sorgular (arayüz) ----------

/** Köylünün şu an ne yaptığı: metin anahtarı ve (varsa) yer adının anahtarı. */
export function agentActivity(state: GameState, c: Citizen): { key: string; place?: string } | null {
  const a = c.agent;
  const l = a?.leg;
  if (!a || !l) return a ? { key: 'activity.stay.home' } : null;
  const b = l.place !== null ? state.buildings.find((x) => x.id === l.place) : undefined;
  const place = b ? BUILDINGS[b.type].nameKey : undefined;
  if (state.tick < a.arrive) return { key: l.carry ? `activity.carry.${l.carry}` : `activity.go.${l.kind}`, place };
  if (l.festivalSlot !== undefined) return { key: l.festivalSlot === 0 ? 'activity.drum' : 'activity.dance' };
  if (l.hide && l.kind === 'healer') return { key: 'activity.stay.healer' };
  if (l.hide) return { key: l.kind === 'home' ? 'activity.atHome' : 'activity.indoors', place };
  if (l.act) return { key: `activity.act.${l.act}`, place };
  return { key: `activity.stay.${l.kind}`, place };
}

/** Sıradaki ayak (iş takibi, M10): gidilecek yer ve iş. Sıra boşsa null. */
export function agentNext(state: GameState, c: Citizen): { key: string; place?: string } | null {
  const l = c.agent?.queue[0];
  if (!l) return null;
  const b = l.place !== null ? state.buildings.find((x) => x.id === l.place) : undefined;
  return { key: l.carry ? `activity.carry.${l.carry}` : `activity.go.${l.kind}`, place: b ? BUILDINGS[b.type].nameKey : undefined };
}

export type BusyKind = 'work' | 'walk' | 'rest' | 'idle';

/**
 * İş yoğunluğu sınıfı (iş takibi, M10): yolda (yürüyor ya da taşıyor), çalışıyor (iş yerinde,
 * şantiyede, avda), dinleniyor (evde) ya da boşta (ev işi, aylak).
 */
export function agentBusy(state: GameState, c: Citizen): BusyKind {
  const a = c.agent;
  const l = a?.leg;
  if (!a || !l) return 'rest';
  if (state.tick < a.arrive) return 'walk';
  if (l.kind === 'home') return 'rest';
  if (l.place !== null || l.act || l.kind === 'work' || l.kind === 'hunt' || l.kind === 'site' || l.kind === 'store') return 'work';
  return 'idle';
}
