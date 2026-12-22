import { BUILDINGS, BUILDING_TYPES, type BuildingType } from '../data/buildings';
import { CROPS, type CropId } from '../data/crops';
import { ANIMALS, type AnimalId } from '../data/livestock';
import type { LordRewardId } from '../data/progress';
import type { TechId } from '../data/tech';
import { buildingLock } from './progress';
import { deliverNow, spendFavorNow, unlockTechNow } from './systems/progress';
import type { MaterialId } from '../data/resources';
import { createBuilding, type Site } from './entities';
import { addLog } from './log';
import { TERRAIN } from '../data/map';
import { getMap, inBounds, mapSize, tileIndex } from './map';
import { ORDER_MAX_SIDE } from '../data/wild';
import { clearTile, hasSapling, hasTree } from './trees';
import { afterRemoval, wildKindAt } from './wild';
import { buildingTiles, costOf, layoutGrids, maxWorkersOf, placementProblem } from './placement';
import { closeHeaps } from './heaps';
import { fieldPaintPlan, setFieldTiles, type Tile } from './fields';
import { bridgeCost, planRoad, roadLine } from './roads';
import { findBuilding } from './queries';
import type { GameState } from './state';
import { siteRefund } from './systems/construction';
import { releaseStall } from './systems/agents';
import { canWork } from './systems/workforce';
import { applyDecision, applyTrade, merchantArrives, offerMigrants, validChoice, type DecisionChoice } from './systems/events';
import type { AnimalBundle, Bundle } from './trade';
import { herdSize } from './systems/livestock';

/**
 * Oyuncu komutları. Arayüz ve botlar durumu YALNIZCA bu fonksiyonlarla değiştirir.
 * (İleride tekrar oynatma ve çok oyunculu için tek kapı.)
 */

export type CommandResult = { ok: true; id?: number } | { ok: false; reason: string };

export function canAfford(state: GameState, type: BuildingType, site?: Pick<Site, 'w' | 'h'>): boolean {
  const cost = costOf(type, site);
  return (Object.keys(cost) as MaterialId[]).every((k) => state.resources[k] >= (cost[k] ?? 0));
}

/**
 * Verilen yerde bina inşaatını başlatır. Malzeme hemen stoktan ayrılır; köylüler
 * şantiyeye taşıdıkça inşaat ilerler (M9 aşama 2). Yer uygun değilse sebebi döner.
 */
export function placeBuilding(state: GameState, type: BuildingType, site: Site): CommandResult {
  const def = BUILDINGS[type];
  if (!def.category) return { ok: false, reason: 'cmd.cannotBuild' };
  const lock = buildingLock(state, type);
  if (lock) return { ok: false, reason: lock.kind === 'tier' ? 'cmd.lockedTier' : 'cmd.lockedTech' };
  const problem = placementProblem(state, type, site);
  if (problem) return { ok: false, reason: problem };
  if (!canAfford(state, type, site)) return { ok: false, reason: 'cmd.notEnoughMaterials' };
  const cost = costOf(type, site);
  for (const k of Object.keys(cost) as MaterialId[]) state.resources[k] -= cost[k] ?? 0;
  const clean: Site = { x: site.x, y: site.y, rot: site.rot };
  if (type === 'field' && site.w && site.h) {
    clean.w = site.w;
    clean.h = site.h;
  }
  const b = createBuilding(state, type, false, clean);
  addLog(state, 'log.constructionStarted', 'info', { building: def.nameKey });
  return { ok: true, id: b.id };
}

/**
 * Binayı yıkar. Bitmemiş inşaatın malzemesi tamamen geri alınır; biten binadan
 * bir şey dönmez (M3'te bir kısmı geri kazanılabilir). Evdeki aile açıkta kalır
 * ve boş bir konut bulunca taşınır.
 */
export function demolishBuilding(state: GameState, buildingId: number): CommandResult {
  const b = findBuilding(state, buildingId);
  if (!b) return { ok: false, reason: 'cmd.noSuchBuilding' };
  const def = BUILDINGS[b.type];
  if (!def.category) return { ok: false, reason: 'cmd.cannotDemolish' };
  // Şantiyedeki ve depoda ayrılan malzeme geri döner; yoldaki yük varınca stoğa döner (agents.ts).
  if (!b.complete || b.upgrade) {
    const refund = siteRefund(state, b);
    for (const k of Object.keys(refund) as MaterialId[]) state.resources[k] += refund[k] ?? 0;
  }
  releaseStall(state, b);
  for (const h of state.households) if (h.homeId === b.id) h.homeId = null;
  for (const c of state.citizens) if (c.jobBuildingId === b.id) c.jobBuildingId = null;
  // Yerinde ağaç ve bitki bir anda çıkmaz, zamanla yenilenir.
  afterRemoval(state, buildingTiles(b));
  state.buildings = state.buildings.filter((x) => x.id !== b.id);
  state.layoutVersion += 1;
  addLog(state, 'log.demolished', 'info', { building: def.nameKey });
  return { ok: true };
}

/** Binaya istenen işçi sayısını ayarlar (0..maxWorkers). */
export function setWorkers(state: GameState, buildingId: number, count: number): CommandResult {
  const b = findBuilding(state, buildingId);
  if (!b) return { ok: false, reason: 'cmd.noSuchBuilding' };
  const max = maxWorkersOf(b);
  b.desiredWorkers = Math.max(0, Math.min(max, Math.floor(count)));
  return { ok: true };
}

/**
 * Belirli bir köylüyü bu binaya işçi yapar (M11 aşama 6). Bina doluysa olmaz; istenen
 * işçi sayısı gerekirse bir artar. Köylü eski işinden ayrılır (orası başka biriyle
 * dolar). Seçilen işçi otomatik takasla yer değiştirmez.
 */
export function assignCitizen(state: GameState, citizenId: number, buildingId: number): CommandResult {
  const b = findBuilding(state, buildingId);
  if (!b || !b.complete || !BUILDINGS[b.type].job) return { ok: false, reason: 'cmd.noSuchBuilding' };
  const c = state.citizens.find((x) => x.id === citizenId);
  if (!c || !canWork(state, c)) return { ok: false, reason: 'cmd.cannotWork' };
  if (c.jobBuildingId === b.id) {
    c.pinned = true;
    return { ok: true };
  }
  const here = state.citizens.filter((x) => x.jobBuildingId === b.id);
  const max = maxWorkersOf(b);
  if (here.length >= max) {
    // Dolu binada seçilmemiş biri varsa onun yerine geçer.
    const out = here.filter((x) => !x.pinned).sort((x, y) => y.id - x.id)[0];
    if (!out) return { ok: false, reason: 'cmd.buildingFull' };
    out.jobBuildingId = null;
  }
  c.jobBuildingId = b.id;
  c.pinned = true;
  const count = state.citizens.filter((x) => x.jobBuildingId === b.id).length;
  if (b.desiredWorkers < count) b.desiredWorkers = Math.min(max, count);
  return { ok: true };
}

/** Köylüyü binadaki işinden çıkarır; istenen işçi sayısı bir azalır (yerine kimse gelmez). */
export function releaseCitizen(state: GameState, citizenId: number): CommandResult {
  const c = state.citizens.find((x) => x.id === citizenId);
  if (!c || c.jobBuildingId === null) return { ok: false, reason: 'cmd.noSuchBuilding' };
  const b = findBuilding(state, c.jobBuildingId);
  c.jobBuildingId = null;
  delete c.pinned;
  if (b) b.desiredWorkers = Math.max(0, b.desiredWorkers - 1);
  return { ok: true };
}

/**
 * Bir bina türündeki toplam işçi isteğini ayarlar (İşler paneli).
 * Artış en boş binaya (istenen / en çok oranı en düşük), azalış en kalabalık
 * binadan yapılır; eşitlikte kimlik sırası (deterministik).
 */
export function setJobWorkers(state: GameState, type: BuildingType, total: number): CommandResult {
  const list = state.buildings.filter((b) => b.type === type && b.complete && BUILDINGS[b.type].job);
  if (list.length === 0) return { ok: false, reason: 'cmd.noSuchBuilding' };
  const capacity = list.reduce((s, b) => s + maxWorkersOf(b), 0);
  const target = Math.max(0, Math.min(capacity, Math.floor(total)));
  let current = list.reduce((s, b) => s + b.desiredWorkers, 0);
  while (current < target) {
    let best: (typeof list)[number] | null = null;
    for (const b of list) {
      if (b.desiredWorkers >= maxWorkersOf(b)) continue;
      if (!best || b.desiredWorkers / maxWorkersOf(b) < best.desiredWorkers / maxWorkersOf(best)) best = b;
    }
    if (!best) break;
    best.desiredWorkers++;
    current++;
  }
  while (current > target) {
    let best: (typeof list)[number] | null = null;
    for (const b of list) if (b.desiredWorkers > 0 && (!best || b.desiredWorkers >= best.desiredWorkers)) best = b;
    if (!best) break;
    best.desiredWorkers--;
    current--;
  }
  return { ok: true };
}

/**
 * Modüler tarla boyama (M11 aşama 3): dikdörtgendeki boş çimen karolar bitişik tarlaya katılır
 * (ya da yeni tarla olur); silme kipinde tarlalardan karo çıkar. Bütün karoları çıkan tarla yıkılır.
 */
export function paintField(state: GameState, a: Tile, b: Tile, remove: boolean): CommandResult {
  const lock = buildingLock(state, 'field');
  if (lock) return { ok: false, reason: 'cmd.lockedTier' };
  const plan = fieldPaintPlan(state, a, b, remove);
  if (plan.problem) return { ok: false, reason: plan.problem };

  if (remove) {
    const byField = new Map<number, Set<number>>();
    const grids = layoutGrids(state);
    for (const i of plan.tiles) {
      const id = grids.occupancy[i]!;
      (byField.get(id) ?? byField.set(id, new Set()).get(id)!).add(i);
    }
    for (const [id, gone] of byField) {
      const f = findBuilding(state, id)!;
      const before = buildingTiles(f);
      const left = before.filter((i) => !gone.has(i));
      if (left.length === 0) {
        demolishBuilding(state, id);
        continue;
      }
      const share = left.length / before.length;
      if (f.field) {
        delete f.field.sownByPlot;
        delete f.field.cutByPlot;
        delete f.field.stubble;
        closeHeaps(f);
        if (f.heaps) f.heaps = f.heaps.filter((h) => !gone.has(h.tile));
        f.field.sownTiles *= share;
        f.field.harvestedTiles *= share;
      }
      setFieldTiles(f, left);
      f.desiredWorkers = Math.min(f.desiredWorkers, maxWorkersOf(f));
    }
    state.layoutVersion += 1;
    return { ok: true };
  }

  state.resources.logs -= plan.logs;
  if (plan.target === null) {
    const s = mapSize();
    const xs = plan.tiles.map((i) => i % s);
    const ys = plan.tiles.map((i) => Math.floor(i / s));
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    const f = createBuilding(state, 'field', false, { x, y, rot: 0, w: Math.max(...xs) - x + 1, h: Math.max(...ys) - y + 1 });
    setFieldTiles(f, plan.tiles);
    state.layoutVersion += 1;
    addLog(state, 'log.constructionStarted', 'info', { building: BUILDINGS.field.nameKey });
    return { ok: true, id: f.id };
  }

  const target = findBuilding(state, plan.target)!;
  const tiles = [...buildingTiles(target), ...plan.tiles];
  const tf = target.field!;
  delete tf.sownByPlot;
  delete tf.cutByPlot;
  delete tf.stubble;
  closeHeaps(target);
  let soilSum = tf.soil * buildingTiles(target).length;
  let soilTiles = buildingTiles(target).length;
  for (const id of plan.merge) {
    const m = findBuilding(state, id)!;
    const n = buildingTiles(m).length;
    tiles.push(...buildingTiles(m));
    if (m.field) {
      tf.sownTiles += m.field.sownTiles;
      tf.harvestedTiles += m.field.harvestedTiles;
      soilSum += m.field.soil * n;
      soilTiles += n;
    }
    for (const k in m.pile ?? {}) {
      const res = k as keyof NonNullable<typeof m.pile>;
      (target.pile ??= {})[res] = (target.pile[res] ?? 0) + (m.pile![res] ?? 0);
    }
    if (m.heaps) {
      closeHeaps(m);
      (target.heaps ??= []).push(...m.heaps);
    }
    target.desiredWorkers += m.desiredWorkers;
    for (const c of state.citizens) if (c.jobBuildingId === id) c.jobBuildingId = target.id;
    for (const c of state.citizens) if (c.agent?.load?.to === id) c.agent.load.to = target.id;
    state.buildings = state.buildings.filter((x) => x.id !== id);
  }
  // Yeni karolar nadas toprağıdır (yorgunluk yok).
  soilSum += plan.tiles.length;
  soilTiles += plan.tiles.length;
  tf.soil = soilSum / Math.max(1, soilTiles);
  setFieldTiles(target, tiles);
  target.desiredWorkers = Math.min(target.desiredWorkers, maxWorkersOf(target));
  state.layoutVersion += 1;
  return { ok: true, id: target.id };
}

/** Tarlanın gelecek ekim döneminde ekeceği ürünü seçer. */
export function setFieldCrop(state: GameState, buildingId: number, crop: CropId): CommandResult {
  const b = findBuilding(state, buildingId);
  if (!b?.field) return { ok: false, reason: 'cmd.notAField' };
  if (b.field.stage !== 'fallow' || b.field.sownTiles > 0) return { ok: false, reason: 'cmd.fieldBusy' };
  if (CROPS[crop].minTier > state.progress.tier) return { ok: false, reason: 'cmd.lockedTier' };
  b.field.crop = crop;
  return { ok: true };
}

/**
 * İki karo arasına toprak yol çizer (L biçimli). Su üstü köprü olur ve
 * malzeme ister. Yollar yürüyüşü hızlandırır (GDD 13).
 */
export function buildRoad(
  state: GameState,
  from: { x: number; y: number },
  to: { x: number; y: number },
): CommandResult {
  const plan = planRoad(state, roadLine(from, to));
  if (plan.problem) return { ok: false, reason: plan.problem };
  if (plan.tiles.length === 0) return { ok: false, reason: 'cmd.nothingToDo' };
  const cost = plan.cost;
  if (!(Object.keys(cost) as MaterialId[]).every((k) => state.resources[k] >= (cost[k] ?? 0))) {
    return { ok: false, reason: 'cmd.notEnoughMaterials' };
  }
  for (const k of Object.keys(cost) as MaterialId[]) state.resources[k] -= cost[k] ?? 0;
  state.roads.push(...plan.tiles);
  state.layoutVersion += 1;
  if (plan.bridges > 0) addLog(state, 'log.bridgeBuilt', 'good', { tiles: plan.bridges });
  return { ok: true };
}

/** İki karo arasındaki yolu kaldırır. Köprü malzemesi geri alınır. */
export function removeRoad(
  state: GameState,
  from: { x: number; y: number },
  to: { x: number; y: number },
): CommandResult {
  const map = getMap(state);
  const remove = new Set<number>();
  for (const p of roadLine(from, to)) if (inBounds(p.x, p.y)) remove.add(tileIndex(p.x, p.y));
  const kept = state.roads.filter((i) => !remove.has(i));
  const removed = state.roads.length - kept.length;
  if (removed === 0) return { ok: false, reason: 'cmd.nothingToDo' };
  const bridges = state.roads.filter((i) => remove.has(i) && map.terrain[i] === TERRAIN.water).length;
  const refund = bridgeCost(bridges);
  for (const k of Object.keys(refund) as MaterialId[]) state.resources[k] += refund[k] ?? 0;
  state.roads = kept;
  state.layoutVersion += 1;
  return { ok: true };
}

/** Bekleyen bir karara (bayram, göçmenler) cevap verir. */
export function resolveDecision(state: GameState, decisionId: number, choice: DecisionChoice): CommandResult {
  const d = state.decisions.find((x) => x.id === decisionId);
  if (!d) return { ok: false, reason: 'cmd.noSuchDecision' };
  if (!validChoice(d, choice)) return { ok: false, reason: 'cmd.badChoice' };
  if (!applyDecision(state, d, choice)) return { ok: false, reason: 'cmd.notEnoughFood' };
  return { ok: true };
}

/** Köydeki tüccarla takas: köy `give` verir, `take` alır. */
export function tradeWithMerchant(state: GameState, give: Bundle, take: Bundle, animals: AnimalBundle = {}): CommandResult {
  const problem = applyTrade(state, give, take, animals);
  return problem ? { ok: false, reason: problem } : { ok: true };
}

// ------------------------------------------------------------------ M6: ilerleme

/** Bu bina hangi türe yükseltilebilir? (ahşap ev → taş ev) */
export function upgradeTarget(type: BuildingType): BuildingType | null {
  return BUILDING_TYPES.find((t) => BUILDINGS[t].upgrade?.from === type) ?? null;
}

/** Yükseltme yapılabilir mi? Yapılamıyorsa sebebi. */
export function upgradeProblem(state: GameState, buildingId: number): string | null {
  const b = findBuilding(state, buildingId);
  if (!b) return 'cmd.noSuchBuilding';
  const to = upgradeTarget(b.type);
  if (!to || !b.complete) return 'cmd.cannotUpgrade';
  if (b.upgrade) return 'cmd.upgrading';
  const lock = buildingLock(state, to);
  if (lock) return lock.kind === 'tier' ? 'cmd.lockedTier' : 'cmd.lockedTech';
  const cost = BUILDINGS[to].upgrade!.cost;
  if (!(Object.keys(cost) as MaterialId[]).every((k) => state.resources[k] >= (cost[k] ?? 0))) return 'cmd.notEnoughMaterials';
  return null;
}

/** Binayı yerinde yükseltir (GDD 14). Malzeme hemen düşülür; inşaatçılar işi bitirir. */
export function upgradeBuilding(state: GameState, buildingId: number): CommandResult {
  const problem = upgradeProblem(state, buildingId);
  if (problem) return { ok: false, reason: problem };
  const b = findBuilding(state, buildingId)!;
  const to = upgradeTarget(b.type)!;
  const cost = BUILDINGS[to].upgrade!.cost;
  for (const k of Object.keys(cost) as MaterialId[]) state.resources[k] -= cost[k] ?? 0;
  b.upgrade = { to, progress: 0 };
  addLog(state, 'log.upgradeStarted', 'info', { building: BUILDINGS[to].nameKey });
  return { ok: true };
}

/** Bilgi puanıyla teknoloji açar. */
export function unlockTech(state: GameState, id: TechId): CommandResult {
  const problem = unlockTechNow(state, id);
  return problem ? { ok: false, reason: problem } : { ok: true };
}

/** Lordun teslim isteğine stoktan verir (kalan miktar kadar). */
export function deliverToLord(state: GameState): CommandResult {
  return deliverNow(state) > 0 ? { ok: true } : { ok: false, reason: 'cmd.nothingToDeliver' };
}

/** İyilik puanıyla lordun lütfunu alır. */
export function spendFavor(state: GameState, id: LordRewardId): CommandResult {
  const problem = spendFavorNow(state, id, { merchantArrives, offerMigrants });
  return problem ? { ok: false, reason: problem } : { ok: true };
}

/**
 * Otlağın hayvan türünü seçer. Yalnızca boş otlakta: hayvanlar tek tek yaşar, türü
 * değiştirmek için sürü önce bitmeli (2026-12-11). Hayvanlar tüccardan alınır.
 */
export function setPastureAnimal(state: GameState, buildingId: number, kind: AnimalId): CommandResult {
  const b = findBuilding(state, buildingId);
  if (!b?.herd) return { ok: false, reason: 'cmd.notAPasture' };
  if (b.herd.kind === kind) return { ok: true };
  if (herdSize(b) > 0) return { ok: false, reason: 'cmd.pastureNotEmpty' };
  b.herd = { kind, animals: [] };
  return { ok: true };
}

/**
 * Topla / kes emri (M10 aşama 2): dikdörtgen alandaki ağaçlar kesilir, taş yığınları ve
 * olgun bitkiler toplanır. İşi şantiyesi olmayan boştaki işçiler yapar.
 */
export function addGatherOrder(state: GameState, a: { x: number; y: number }, b: { x: number; y: number }, clear = false): CommandResult {
  const x0 = Math.max(0, Math.min(a.x, b.x));
  const y0 = Math.max(0, Math.min(a.y, b.y));
  const x1 = Math.min(mapSize() - 1, Math.max(a.x, b.x));
  const y1 = Math.min(mapSize() - 1, Math.max(a.y, b.y));
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  if (w <= 0 || h <= 0 || w > ORDER_MAX_SIDE || h > ORDER_MAX_SIDE) return { ok: false, reason: 'cmd.orderTooBig' };
  const id = state.nextId++;
  (state.orders ??= []).push(clear ? { id, x: x0, y: y0, w, h, clear: true } : { id, x: x0, y: y0, w, h });
  if (clear) {
    // Ağacı, fidanı ve bitkisi olmayan karolar (kütük, açık çimen) hemen temizlenir;
    // ötekileri boştaki işçiler kesip toplar.
    const map = getMap(state);
    const grids = layoutGrids(state);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = tileIndex(x, y);
        if (map.terrain[i] !== TERRAIN.grass || grids.occupancy[i] !== 0) continue;
        if (hasTree(state, map, grids, i) || hasSapling(state, i) || wildKindAt(state, i)) continue;
        clearTile(state, i);
      }
    }
  }
  addLog(state, clear ? 'log.clearPlaced' : 'log.orderPlaced', 'info', {});
  return { ok: true, id };
}

/** Dikdörtgenle kesişen emirleri kaldırır. */
export function cancelGatherOrders(state: GameState, a: { x: number; y: number }, b: { x: number; y: number }): CommandResult {
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const before = state.orders?.length ?? 0;
  state.orders = (state.orders ?? []).filter((o) => o.x > x1 || o.x + o.w - 1 < x0 || o.y > y1 || o.y + o.h - 1 < y0);
  if (state.orders.length === before) return { ok: false, reason: 'cmd.noOrderHere' };
  return { ok: true };
}
