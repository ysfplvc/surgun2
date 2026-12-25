import { BUILDINGS, type BuildingType } from '../data/buildings';
import { TICKS_PER_DAY, TICKS_PER_YEAR } from '../data/calendar';
import { cropCalendar, sowingMonth, harvestMonth, HARVEST_WORK_PER_TILE, SOW_WORK_PER_TILE } from '../data/crops';
import { JOBS } from '../data/jobs';
import { FORESTER_RADIUS } from '../data/economy';
import {
  canAfford,
  deliverToLord,
  demolishBuilding,
  placeBuilding,
  resolveDecision,
  setFieldCrop,
  setPastureAnimal,
  setWorkers,
  spendFavor,
  tradeWithMerchant,
  unlockTech,
  upgradeBuilding,
  upgradeProblem,
} from '../sim/commands';
import { ANIMALS, type AnimalId } from '../data/livestock';
import { herdSize, noMale } from '../sim/systems/livestock';
import type { TechId } from '../data/tech';
import { buildingLock, techProblem } from '../sim/progress';
import type { LordRequest } from '../sim/state';
import { buildingDistance, buildingRect, maxWorkersOf } from '../sim/placement';
import { depositKind, depositLeft } from '../sim/deposits';
import { annualFoodNeed, countBuildings, emptyHomes, foodMonthsLeft, housingCapacity, occupancyByHome, totalFood } from '../sim/queries';
import { suggestSite } from '../sim/siting';
import type { Building, GameState } from '../sim/state';
import { storageUse } from '../sim/storage';
import { fieldTiles, yieldPerTile } from '../sim/systems/farming';
import { treesAround } from '../sim/systems/nature';
import { canWork, commuteOf } from '../sim/systems/workforce';
import { HAULER } from '../data/agents';
import { forecast } from '../sim/forecast';
import { centerDistance, inServiceRange } from '../sim/systems/services';
import { animalBundleValue, buyValue, sellValue, type AnimalBundle, type Bundle } from '../sim/trade';
import { isFood, RESOURCE_IDS, type ResourceId } from '../data/resources';
import { TRADE_VALUE } from '../data/trade';

/**
 * Denge testi botları (GDD 17.2). Botlar durumu YALNIZCA komutlarla değiştirir,
 * tıpkı oyuncu gibi. Her ay başında bir kez karar verirler.
 *
 * Bunlar "iyi oyuncu" değil, "makul oyuncu" taklitleridir: amaç sayıların
 * makul bir oyunda nasıl davrandığını görmek.
 */

export type BotId = 'passive' | 'reasonable' | 'greedy' | 'foodNeglect';

export interface BotParams {
  /** Gıda işçisi hedefi = ihtiyaç × bu katsayı / işçi başı üretim. */
  foodFactor: number;
  /** Boş ev varken bile fazladan ev inşa eder. */
  extraHomes: number;
  /** Stok eriyince gıda işçisini artırır (ihmalci bot artırmaz). */
  adaptive: boolean;
}

export const BOTS: Record<Exclude<BotId, 'passive'>, BotParams> = {
  reasonable: { foodFactor: 1.2, extraHomes: 0, adaptive: true },
  greedy: { foodFactor: 0.95, extraHomes: 2, adaptive: true },
  foodNeglect: { foodFactor: 0.7, extraHomes: 0, adaptive: false },
};

/** Bir gıda işçisinin yıllık ortalama üretimi (kabaca; yürüme ve toprak kayıpları dahil). */
const FOOD_PER_WORKER_YEAR = 400;
/** Bot bu stokların üstünde malzeme üretimini kısar. */
const LOG_TARGET = 250;
const STONE_TARGET = 120;
// ---- Ticaret (M11 aşama 4) ----
/** Taş ihracatı: bu nüfustan sonra, gıda bu kadar aylıkken; her bu kadar kişiye bir taşçı (en çok). */
const EXPORT_MIN_POP = 50;
const EXPORT_MIN_FOOD_MONTHS = 8;
const EXPORT_POP_PER_WORKER = 50;
const EXPORT_MAX_WORKERS = 3;
/** Satmak için biriktirilen taş (stok hedefinin üstüne). */
const EXPORT_STONE_STOCK = 400;
/** Tüccardan alınan giysi hedefi (kişi başına) ve erzak alımının başladığı gıda ayı. */
const BOT_TRADE_CLOTHES_PER_PERSON = 1;
const BOT_TRADE_FOOD_MONTHS = 6;
/** Bot bunları hiç satmaz (köyün ihtiyacı). */
const NEVER_SELL: readonly ResourceId[] = ['tools', 'clothes', 'herbs', 'iron', 'iron_ore', 'coal', 'wool', 'cloth', 'hide', 'leather'];
/** Bot bu nüfusa ulaşınca yeni ev kurmayı bırakır (yalnızca evsiz kalırsa kurar). */
let POPULATION_TARGET = 150;
/** Yalnızca araçlar için (deneme köyü üreticisi): botun büyümeyi bıraktığı nüfus. */
export function setBotPopulationTarget(n: number): void {
  POPULATION_TARGET = n;
}
/** Bot bu nüfusun üstünde göçmen kabul etmez. */
const MIGRANT_POPULATION_LIMIT = 120;

export function runBot(state: GameState, bot: BotId, options: { manualFestivals?: boolean } = {}): void {
  if (bot === 'passive') return;
  decide(state, BOTS[bot], options.manualFestivals ?? false);
}

function decide(state: GameState, p: BotParams, manualFestivals: boolean): void {
  const workforce = state.citizens.filter((c) => canWork(state, c)).length;
  let budget = workforce;

  // ---------- Konut ----------
  // Ev yapılır: boş ev yoksa, ya da hâlâ çadırda / dolu evde yaşayan aile varsa.
  const homesUnderConstruction = state.buildings.filter((b) => !b.complete && BUILDINGS[b.type].housing).length;
  const homeless = state.households.some((h) => h.homeId === null);
  const emptyHouses = emptyHomes(state).filter((b) => b.type !== 'tent').length;
  const occupancy = occupancyByHome(state);
  const cramped = state.households.some((h) => {
    if (h.homeId === null) return true;
    const home = state.buildings.find((b) => b.id === h.homeId);
    const cap = home ? BUILDINGS[home.type].housing?.capacity ?? 0 : 0;
    return home?.type === 'tent' || (occupancy.get(h.homeId) ?? 0) >= cap;
  });
  // Makul oyuncu, vadinin taşıyabileceğinden (orman, av) fazla ev kurmaz: evlilik boş ev ister.
  const growing = state.citizens.length < POPULATION_TARGET;
  if (homesUnderConstruction === 0 && (homeless || (growing && (emptyHouses < 1 + p.extraHomes || (cramped && emptyHouses === 0))))) {
    if (canAfford(state, 'house')) build(state, 'house');
    else if (homeless && canAfford(state, 'tent')) build(state, 'tent');
  }

  // ---------- Gıda ----------
  // Stoğa bakarak ayarlar: makul bir oyuncu ambar taşarken daha çok çiftçi koymaz.
  const need = annualFoodNeed(state);
  const months = foodMonthsLeft(state);
  // Stok erirse (ör. yabani yiyecek tükendi) işçi sayısı belirgin artar.
  const low = p.adaptive ? 1 + Math.max(0, 8 - months) * 0.15 : months < 6 ? 1.15 : 1;
  const stockAdjust = months > 15 ? 0.75 : months > 11 ? 0.92 : low;
  // Geçen yıla göre stok azalıyorsa üretim ihtiyacın gerisinde kalıyordur.
  const past = state.history.monthly[state.history.monthly.length - 12];
  const trend = p.adaptive && past && past.food > 0 && totalFood(state) < past.food * 0.7 && months < 12 ? 1.2 : 1;
  let foodWorkers = Math.ceil((need * p.foodFactor * stockAdjust * trend) / FOOD_PER_WORKER_YEAR);
  if (months < 4) foodWorkers += 1;
  foodWorkers = Math.min(foodWorkers, budget);
  budget -= foodWorkers;

  // Büyük köyde yabani kaynaklar yetmez: fazlası tarlaya gider.
  const wildCap = 12;
  const gatherers = Math.min(Math.round(foodWorkers * 0.25), Math.round(wildCap * 0.5));
  const proteinShare = Math.min(Math.round(foodWorkers * 0.25), wildCap);
  const farmers = foodWorkers - gatherers - proteinShare;
  const protein = proteinShare;
  // Avcı post da getirir (giysi zinciri): önce avcı.
  const hunters = Math.ceil(protein / 2);
  const fishers = protein - hunters;

  // Kış ekimi gelecek Mart ayının ürünüdür. İlk bahar henüz kış görmedi.
  const cropYear = Math.floor((state.tick + TICKS_PER_YEAR / 4) / TICKS_PER_YEAR);
  state.buildings.filter(b => b.field).forEach((b, i) =>
    setFieldCrop(state, b.id, cropYear && (i + cropYear) % 2 === 0 ? 'wheat' : 'vegetable'));
  staff(state, 'field', farmers, 2);
  // Ekim ve hasat zamanı işi kalan tarlalara yetecek kadar işçi (oyuncunun yapacağı gibi).
  if (p.adaptive) budget -= fieldSeason(state, farmers, budget);
  staff(state, 'gatherer_hut', gatherers);
  staff(state, 'fishing_dock', fishers);
  staff(state, 'hunter_cabin', hunters);
  // ---------- Yakacak ve odun ----------
  // Bir kışın gerçek ihtiyacı (ev ısı çarpanı ve sert kış dahil) tahmin modülünden gelir.
  const f = forecast(state);
  const winterNeed = Math.max(1, f.firewoodNeeded);
  const splitterMonth = (JOBS.splitter.output.firewood ?? 0) * 30;
  // Evlerin kilerindeki ve yoldaki yakacak da stoktur (M9 aşama 4); yalnızca depoya bakan bot
  // kışa doğru herkesi oduna verip zanaatı (giysi) aç bırakıyordu.
  const stock = held(state, 'firewood') + state.households.reduce((t, h) => t + (h.pantry?.firewood ?? 0), 0);
  // Kışa (Aralık) kalan ay; kış içindeysek kışın sonuna kalan ay.
  const month = Math.floor((state.tick % TICKS_PER_YEAR) / (TICKS_PER_YEAR / 12));
  const monthsLeft = month < 9 ? 9 - month : 12 - month;
  const base = Math.ceil(winterNeed / (splitterMonth * 12));
  // Lord yakacak istiyorsa o da hedefe eklenir (yığından depoya gelişi zaman alır).
  const lordWood = lordNeed(state, 'firewood');
  const deficit = Math.max(0, winterNeed * 1.15 + lordWood - stock);
  const splitters =
    stock > winterNeed * 1.6 + lordWood ? 0 : Math.min(budget, base + Math.ceil(deficit / (splitterMonth * Math.max(1, monthsLeft))));
  budget -= splitters;
  staff(state, 'firewood_splitter', splitters);

  // Kütük stoğu hedefin üstündeyse yalnızca yakacak için gereken kadar kesilir.
  const logs = state.resources.logs;
  const logsNeeded = splitters * 360 * (logs > LOG_TARGET * 2 ? 0.3 : 1) + (logs < LOG_TARGET + lordNeed(state, 'logs') ? 300 : 0);
  // Yürüme ve verim kayıpları için %70 varsayılır.
  const woodcutters = Math.min(budget, Math.ceil(logsNeeded / ((JOBS.woodcutter.output.logs ?? 0) * 340 * 0.7)));
  budget -= woodcutters;
  relocateWoodcutters(state);
  staff(state, 'woodcutter_camp', woodcutters);

  // Ormancı: kesilen ormanı yeniden diker.
  // Her oduncu kampının yanında bir ormancı (kulübe başına bir kişi; yeni kulübe yanında ormancı olmayan kampa kurulur).
  const campCount = state.buildings.filter((b) => b.type === 'woodcutter_camp' && b.complete).length;
  const foresters = state.citizens.length >= 20 ? Math.min(budget, Math.max(1, campCount, Math.round(state.citizens.length / 50))) : 0;
  budget -= foresters;
  staff(state, 'forester_lodge', foresters, 1);

  // ---------- Taş ----------
  const stoneTarget = STONE_TARGET + lordNeed(state, 'stone');
  // M11 aşama 4: ticaret karakolu olan doymuş köy taşa yatırım yapar ve fazlasını satar
  // (taş ormanı tüketmez; yatak tükenince ocak yenisine taşınır).
  const exportQuarriers = exportsStone(state) && state.resources.stone < STONE_TARGET * 1.5 + EXPORT_STONE_STOCK
    ? Math.min(EXPORT_MAX_WORKERS, Math.floor(state.citizens.length / EXPORT_POP_PER_WORKER))
    : 0;
  const quarriers = Math.min(budget, (state.resources.stone < stoneTarget * 0.5 || lordNeed(state, 'stone') > state.resources.stone ? 2 : state.resources.stone < stoneTarget ? 1 : 0) + exportQuarriers);
  budget -= quarriers;
  staff(state, 'quarry', quarriers);

  // ---------- Depocular (M11) ----------
  budget -= haulers(state, budget);

  // ---------- Zanaat zincirleri ----------
  budget -= crafts(state, budget, workforce);

  // ---------- Hizmetler, kararlar, ticaret (M5) ----------
  budget -= services(state, budget);
  decisions(state, manualFestivals);
  trade(state, workforce);

  // ---------- İlerleme (M6) ----------
  budget -= progress(state, budget);

  // ---------- Depolama ----------
  storage(state);
}

/** Bot bu kadar ürün çıkaran ya da girdi isteyen binaya bir depocu ayırır (M11). */
const PRODUCERS_PER_HAULER = 6;
/** Depocu bu nüfustan sonra atanır (küçük kampta herkes kendi taşır). */
const HAULER_MIN_POPULATION = 30;
/** Gıda bu kadar aydan azsa bot depocu atamaz (işçiler tarlaya). */
const HAULER_MIN_FOOD_MONTHS = 6;
/** Depocular nüfusun bu oranını geçmez. */
const HAULER_MAX_SHARE = 0.05;
/** Ev, çalışanlarının toplam ev–iş yolu bu kadar karoyu geçen iş yerinin yanına kurulur (M11 aşama 3). */
const BOT_HOME_ANCHOR_MIN = 40;

/**
 * Depocular: ürün taşıyan ve girdi isteyen binaların sayısına göre, depolara (en büyük
 * depolar önce) dağıtılır. Kullanılan işçi sayısını döndürür.
 */
function haulers(state: GameState, budget: number): number {
  const stores = state.buildings.filter((b) => b.complete && BUILDINGS[b.type].job === 'hauler');
  let producers = 0;
  for (const b of state.buildings) {
    if (!b.complete || b.desiredWorkers <= 0) continue;
    const id = BUILDINGS[b.type].job;
    if (!id || id === 'hauler') continue;
    const def = JOBS[id];
    if (def.input || Object.keys(def.output).length > 0 || b.field || b.type === 'pasture') producers++;
  }
  const fed = foodMonthsLeft(state) >= HAULER_MIN_FOOD_MONTHS;
  const want = state.citizens.length < HAULER_MIN_POPULATION || !fed ? 0 : Math.min(Math.round(producers / PRODUCERS_PER_HAULER), Math.floor(state.citizens.length * HAULER_MAX_SHARE));
  let left = Math.min(budget, want);
  const used = left;
  const order = [...stores].sort((a, b) => BUILDINGS[b.type].storage!.capacity - BUILDINGS[a.type].storage!.capacity || a.id - b.id);
  for (const b of order) {
    const n = Math.min(maxWorkersOf(b), left);
    setWorkers(state, b.id, n);
    left -= n;
  }
  return used - left;
}

/** Bir yıllık alet/giysi ihtiyacının bu oranı stokta tutulur. */
const TOOL_STOCK_PER_WORKER = 0.4;
const CLOTHES_STOCK_PER_PERSON = 0.35;

/**
 * Demir (alet), deri (giysi) ve ekmek zincirleri. Stok hedefin altına inince
 * çalıştırılır. Kullanılan işçi sayısını döndürür.
 */
function crafts(state: GameState, budget: number, workforce: number): number {
  const pop = state.citizens.length;
  const r = state.resources;
  let used = 0;
  const assign = (type: BuildingType, want: number) => {
    const n = Math.min(Math.max(0, budget - used), want);
    used += n;
    staff(state, type, n);
  };

  // Büyük köyde zanaatkâr sayısı nüfusla artar (her ~100 kişiye bir).
  const scale = Math.max(1, Math.ceil(pop / 100));

  // Ara mallar yolda ya da atölye yığınında da olabilir (M9: elde taşınır): hepsini sayar.
  // Bir atölyeyi çalıştırıp çalıştırmamaya karar verirken kendi yığınındaki ürün sayılmaz
  // (işçisini çekersek o ürünü taşıyan da kalmaz).
  const have = (res: ResourceId, producer?: BuildingType) => held(state, res, producer);

  // Alet: maden → izabe → demirci.
  const needTools = r.tools < workforce * TOOL_STOCK_PER_WORKER;
  assign('iron_mine', needTools && have('iron_ore', 'iron_mine') < 8 * scale ? scale : 0);
  assign('charcoal_kiln', needTools && have('coal', 'charcoal_kiln') < 6 * scale && r.logs >= 1.5 ? scale : 0);
  assign('smelter', needTools && have('iron', 'smelter') < 4 * scale && have('iron_ore') >= 0.8 && have('coal') >= 0.4 ? scale : 0);
  assign('blacksmith', needTools && have('iron') >= 0.2 ? scale : 0);

  // Giysi: post → deri → giysi. Zincir yavaş (deri ve giysi elde taşınır): bot hedefin iki
  // katına kadar sürekli çalıştırır, yoksa eksik fark edildiğinde iş işten geçmiş olur.
  const wantClothes = r.clothes < pop * CLOTHES_STOCK_PER_PERSON * 2;
  const leather = have('leather');
  assign('tannery', wantClothes && have('hide') >= 0.4 && have('leather', 'tannery') < 4 * scale ? Math.min(scale, Math.ceil(have('hide') / 20)) : 0);
  assign('tailor', wantClothes && leather + have('cloth') >= 0.25 ? Math.min(scale, Math.max(1, Math.ceil((leather + have('cloth')) / 2))) : 0);

  // Ekmek: buğday → un → ekmek. Ekmek çabuk bozulur: bir aylık tahıl kadar.
  // Koşul sağlanmasa da staff() 0 ile çağrılır; yoksa önceki işçi değirmende kalır.
  const bread = pop >= 24 && countBuildings(state, 'field', true) >= 2;
  const grainPerMonth = (annualFoodNeed(state) / 12) * state.diet.grain;
  const wheatReserve = annualFoodNeed(state) * 0.15;
  assign('mill', bread && r.flour < 40 && r.wheat > wheatReserve ? 1 : 0);
  // Un bozulmaz ama boşa beklemesin: nüfus düşse de eldeki un ekmeğe çevrilir.
  assign('bakery', r.bread < grainPerMonth && r.flour >= 8 ? 1 : 0);
  return used;
}

/** Köyde bulunan mal: depolar + atölye yığınları ve girdileri + yoldaki yükler. */
function held(state: GameState, res: ResourceId, skipPilesOf?: BuildingType): number {
  let n = state.resources[res];
  for (const b of state.buildings) n += (b.type === skipPilesOf ? 0 : b.pile?.[res] ?? 0) + (b.input?.[res] ?? 0);
  for (const c of state.citizens) if (c.agent?.load?.res === res && c.agent.load.hh === undefined) n += c.agent.load.n;
  return n;
}

/** Hizmet binası türleri ve botun onları kurduğu nüfus eşikleri. */
const SERVICE_THRESHOLDS: [BuildingType, number][] = [
  ['well', 20],
  ['cemetery', 25],
  ['chapel', 30],
  ['healer_hut', 30],
  ['trading_post', 35],
  ['brewery', 40],
  ['tavern', 40],
];

/** Hizmet binalarını kurar ve çalıştırır. Kullanılan işçi sayısını döndürür. */
function services(state: GameState, budget: number): number {
  const pop = state.citizens.length;
  const r = state.resources;
  let used = 0;
  const assign = (type: BuildingType, want: number) => {
    const n = Math.min(Math.max(0, budget - used), want);
    used += n;
    staff(state, type, n);
  };

  // Aynı anda tek hizmet binası inşa edilir (kütük stoğunu tüketmesin).
  const serviceTypes = new Set(SERVICE_THRESHOLDS.map(([t]) => t));
  const busy = state.buildings.some((b) => !b.complete && serviceTypes.has(b.type));
  if (!busy && r.logs > 60) {
    for (const [type, min] of SERVICE_THRESHOLDS) {
      if (pop < min) continue;
      if (type === 'well') {
        // Kuyusuz evler kümesinin ortasına kuyu.
        const uncovered = state.buildings.filter((b) => b.complete && BUILDINGS[b.type].housing && b.type !== 'tent' && !inServiceRange(state, b, 'well'));
        if (uncovered.length < 4) continue;
        const near = {
          x: Math.round(uncovered.reduce((s2, b) => s2 + b.x, 0) / uncovered.length),
          y: Math.round(uncovered.reduce((s2, b) => s2 + b.y, 0) / uncovered.length),
        };
        const site = canAfford(state, 'well') ? suggestSite(state, 'well', { near }) : null;
        if (!site) continue;
        // Yer gerçekten kuyusuz evlere yakın mı? (Değilse boşuna kuyu kurulmasın.)
        const probe = { ...site, w: BUILDINGS.well.size.w, h: BUILDINGS.well.size.h } as Building;
        const served = uncovered.filter((h) => centerDistance(probe, h) <= (BUILDINGS.well.radius ?? 0)).length;
        if (served >= 3 && placeBuilding(state, 'well', site).ok) break;
        continue;
      }
      if (countBuildings(state, type, true) > 0) continue;
      if (build(state, type)) break;
    }
  }

  const sick = state.citizens.filter((c) => c.illness).length;
  assign('chapel', 1);
  // Şifacı ot mevsiminde (M10) hasta olmasa da çayırdan ot toplar.
  const herbSeason = (JOBS.healer.monthly[Math.floor((state.tick % TICKS_PER_YEAR) / (TICKS_PER_YEAR / 12))] ?? 0) > 0;
  assign('healer_hut', sick > 8 ? 2 : (sick > 0 && r.herbs >= 0.5) || (herbSeason && r.herbs < 30) ? 1 : 0);
  const wheatReserve = annualFoodNeed(state) * 0.3;
  assign('brewery', r.beer < pop * 2 + lordNeed(state, 'beer') && r.wheat > wheatReserve ? 1 : 0);
  assign('tavern', r.beer > 1 ? 1 : 0);
  return used;
}

/** Bayramı yiyecek bolsa kutlar; salgınsız göçmenleri kabul eder. */
function decisions(state: GameState, manualFestivals: boolean): void {
  for (const d of [...state.decisions]) {
    if (d.kind === 'festival') {
      if (manualFestivals) continue;
      const rich = foodMonthsLeft(state) - (d.food / Math.max(1, annualFoodNeed(state))) * 12 > 8;
      resolveDecision(state, d.id, rich ? 'celebrate' : 'skip');
    } else if (d.kind === 'lord') {
      resolveDecision(state, d.id, lordScore(state, d.options[1]) > lordScore(state, d.options[0]) ? 'second' : 'first');
    } else {
      // Makul oyuncu: salgınlıyı ve köy büyüyüp yiyecek azalınca kafileyi geri çevirir.
      const ok = !d.plague && foodMonthsLeft(state) > 6 && state.citizens.length < MIGRANT_POPULATION_LIMIT;
      resolveDecision(state, d.id, ok ? 'accept' : 'reject');
    }
  }
}

/** Teknolojileri bu sırayla açar (önce ekmek, alet, nüfus). */
const TECH_ORDER: TechId[] = [
  'milling',
  'crop_rotation',
  'ironworking',
  'midwifery',
  'herbalism',
  'masonry',
  'husbandry',
  'weaving',
  'smoking',
  'brickmaking',
  'architecture',
  'scholarship',
  'cheesemaking',
];

/** Süren teslim isteğinde bu maldan daha ne kadar gerekiyor (yoksa 0). */
function lordNeed(state: GameState, res: string): number {
  const r = state.progress.request;
  return r?.kind === 'deliver' && r.resource === res ? Math.max(0, r.amount - r.delivered) : 0;
}

/** Lord isteğinin yapılabilirliği: stokla karşılanma oranı ya da binanın gücü yetmesi. */
function lordScore(state: GameState, r: LordRequest | undefined): number {
  if (!r) return -1;
  if (r.kind === 'build') return canAfford(state, r.building) && buildingLock(state, r.building) === null ? 0.9 : 0.3;
  // Gıda isteği köyü aç bırakmasın: stok bol değilse seçilmez.
  if (isFood(r.resource) && foodMonthsLeft(state) < 12) return 0;
  return Math.min(1.5, state.resources[r.resource] / Math.max(1, r.amount));
}

/** Bina türünün bir örneği yoksa kurar (aynı anda tek inşaat). */
function ensure(state: GameState, type: BuildingType): void {
  if (buildingLock(state, type) !== null) return;
  if (state.buildings.some((b) => b.type === type)) return;
  build(state, type);
}

/**
 * M6: araştırma, okul, pazar, inşaatçı, otlak, kasaba malzemeleri, ev yükseltme,
 * lord istekleri ve lütuflar. Kullanılan işçi sayısını döndürür.
 */
function progress(state: GameState, budget: number): number {
  const pop = state.citizens.length;
  const r = state.resources;
  const p = state.progress;
  let used = 0;
  const assign = (type: BuildingType, want: number) => {
    const n = Math.min(Math.max(0, budget - used), want);
    used += n;
    staff(state, type, n);
  };

  // Araştırma.
  for (const id of TECH_ORDER) if (techProblem(state, id) === null) unlockTech(state, id);

  // Lord: bina isteğini kur, teslim isteğini stok yetince ver (gıda yedeğine dokunmadan).
  const req = p.request;
  if (req?.kind === 'build') ensure(state, req.building);
  else if (req?.kind === 'deliver') {
    const left = req.amount - req.delivered;
    // Gıda: teslimden sonra da bir yıllık gıda kalmalı; yakacak: kışın ihtiyacı kalmalı.
    const foodOk = !isFood(req.resource) || foodMonthsLeft(state) - (left / Math.max(1, annualFoodNeed(state))) * 12 >= 11;
    const reserve = req.resource === 'firewood' ? forecast(state).firewoodNeeded : req.resource === 'logs' ? 60 : 0;
    if (foodOk && r[req.resource] - reserve >= left) deliverToLord(state);
  }
  if (p.tier >= 1 && !p.townRights && pop >= 70) spendFavor(state, 'town_rights');
  else if (p.favor >= (p.townRights ? 3 : 13) && r.tools < pop * 0.2) spendFavor(state, 'supplies');

  // İnşaatçı: şantiye varsa çalışır.
  if (pop >= 30) ensure(state, 'builder_hut');
  const sites = state.buildings.filter((b) => !b.complete || b.upgrade).length;
  assign('builder_hut', sites > 0 ? Math.min(3, sites + 1) : 0);

  // Okul ve pazar.
  if (pop >= 35) ensure(state, 'school');
  const pupils = state.citizens.filter((c) => !c.educated && state.tick - c.birthTick < 12 * TICKS_PER_YEAR && state.tick - c.birthTick >= 6 * TICKS_PER_YEAR).length;
  assign('school', pupils > 0 ? Math.min(2, Math.ceil(pupils / 15)) : 0);
  if (pop >= 50) ensure(state, 'market');
  assign('market', pop >= 50 ? 1 : 0);

  // Otlak: önce inek (süt grubu), sonra tavuk; koyun yünü dokumacılıkla.
  const wantPastures: AnimalId[] = pop >= 40 ? (pop >= 80 ? ['cow', 'chicken', 'sheep'] : ['cow']) : [];
  const pastures = state.buildings.filter((b) => b.type === 'pasture');
  if (pastures.length < wantPastures.length && !pastures.some((b) => !b.complete) && build(state, 'pasture')) {
    // Yeni otlağın türü inşaat bitmeden seçilir (ilk sürü o türden gelir).
    const fresh = state.buildings[state.buildings.length - 1]!;
    setPastureAnimal(state, fresh.id, wantPastures[pastures.length]!);
    pastures.push(fresh);
  }
  let herders = 0;
  pastures.forEach((b) => {
    if (b.complete && b.herd && herdSize(b) > 0) herders += Math.ceil(herdSize(b) / ANIMALS[b.herd.kind].perHerder);
  });
  assign('pasture', herders);
  if (r.wool >= 1) ensure(state, 'weaver');
  assign('weaver', r.wool >= 0.4 && r.cloth < 20 ? 1 : 0);

  // Kasaba: kereste, kil, tuğla; kilise, manastır, hamam; peynir.
  if (p.tier >= 2) {
    ensure(state, 'sawmill');
    ensure(state, 'clay_pit');
    ensure(state, 'brick_kiln');
    const lumberGoal = 80 + lordNeed(state, 'lumber');
    const brickGoal = 80 + lordNeed(state, 'bricks');
    assign('sawmill', r.lumber < lumberGoal && r.logs > 60 ? (lumberGoal > 80 ? 2 : 1) : 0);
    assign('clay_pit', r.clay < 40 && r.bricks < brickGoal ? (brickGoal > 80 ? 2 : 1) : 0);
    assign('brick_kiln', r.bricks < brickGoal && r.clay >= 1 ? (brickGoal > 80 ? 2 : 1) : 0);
    if (pop >= 100) ensure(state, 'church');
    ensure(state, 'monastery');
    if (pop >= 110) ensure(state, 'bathhouse');
    assign('church', 1);
    assign('monastery', p.techs.length < TECH_ORDER.length ? 2 : 0);
    assign('bathhouse', 1);
    if (r.milk > 15) ensure(state, 'cheesery');
    assign('cheesery', r.milk >= 4 && r.cheese < pop ? 1 : 0);
    // Ev yükseltme: ayda bir ev. Yükseltme kapasite de artırır; vadinin taşıyabileceğini aşmasın.
    if (!state.buildings.some((b) => b.upgrade) && housingCapacity(state) < POPULATION_TARGET * 1.1) {
      const house = state.buildings.find((b) => b.type === 'house' && b.complete && upgradeProblem(state, b.id) === null);
      if (house) upgradeBuilding(state, house.id);
    }
  }
  return used;
}

/** Taş ihracatına yatırım yapılır mı? (karakol var, köy kalabalık ve doymuş) */
function exportsStone(state: GameState): boolean {
  return (
    state.citizens.length >= EXPORT_MIN_POP &&
    state.buildings.some((b) => b.type === 'trading_post' && b.complete) &&
    foodMonthsLeft(state) >= EXPORT_MIN_FOOD_MONTHS
  );
}

/**
 * Tüccar varsa fazlayı satıp eksiği alır (M11 aşama 4): alet, giysi, şifalı ot, demir, dokuma
 * girdisi; gıda azsa erzak. Satış: yatırım yapılan taş, sonra stok hedefini aşan her mal
 * (değerlisi önce). Alet, giysi, ot ve demir zinciri hiç satılmaz.
 */
function trade(state: GameState, workforce: number): void {
  const m = state.merchant;
  if (!m || m.plague) return;
  const r = state.resources;
  const pop = state.citizens.length;
  const monthNeed = annualFoodNeed(state) / 12;
  const foodShort = Math.max(0, (BOT_TRADE_FOOD_MONTHS - foodMonthsLeft(state)) * monthNeed);
  const want: [ResourceId, number][] = [
    ['tools', workforce * 0.8 - r.tools],
    ['clothes', pop * BOT_TRADE_CLOTHES_PER_PERSON - r.clothes],
    ['herbs', 20 - r.herbs],
    ['iron', 10 - r.iron],
    ['wool', countBuildings(state, 'weaver') > 0 ? 40 - r.wool : 0],
    // Kasabada lordun vergisi için gümüş biriktirir.
    ['silver', state.progress.tier >= 2 ? pop * 0.5 - r.silver : 0],
  ];
  // Gıda azsa erzak tüccarından alır (ucuzdan pahalıya).
  let food = foodShort;
  for (const res of ['vegetable', 'fish', 'fruit', 'meat'] as const) {
    if (food <= 0) break;
    const n = Math.min(food, m.stock[res] ?? 0);
    if (n >= 1) want.push([res, n]);
    food -= n;
  }
  const take: Bundle = {};
  for (const [res, n] of want) {
    const amount = Math.floor(Math.min(n, m.stock[res] ?? 0));
    if (amount > 0) take[res] = amount;
  }
  // Otlakların ilk sürüsü tüccardan (2026-12-11): her otlağa türünün ilk sürüsü kadar.
  const animals: AnimalBundle = {};
  for (const b of state.buildings) {
    if (!b.complete || !b.herd) continue;
    const k = b.herd.kind;
    // Erişkin erkeği kalmayan otlağa bir erkek (yer yoksa ay başı kesimi yer açar).
    const need = Math.max(ANIMALS[k].initial - herdSize(b), noMale(state, b) && herdSize(b) < ANIMALS[k].capacity ? 1 : 0);
    if (need > 0) animals[k] = Math.min((animals[k] ?? 0) + need, m.animals?.[k] ?? 0);
  }
  if (Object.keys(take).length === 0 && !Object.values(animals).some((n) => n > 0)) return;
  const keep = (res: ResourceId): number => {
    switch (res) {
      case 'logs': return LOG_TARGET * 1.5 + lordNeed(state, 'logs');
      case 'stone': return STONE_TARGET * 1.5 + lordNeed(state, 'stone');
      case 'firewood': return 400 + lordNeed(state, 'firewood');
      case 'silver': return Infinity;
      default:
        if (NEVER_SELL.includes(res)) return Infinity;
        // Gıda: bir yıllık ihtiyacın üstü satılabilir (toplam gıda 14 aydan çoksa).
        if (isFood(res)) return foodMonthsLeft(state) > 14 ? r[res] - (foodMonthsLeft(state) - 14) * monthNeed : Infinity;
        return 30 + pop * 0.3 + lordNeed(state, res);
    }
  };
  const surplus = (RESOURCE_IDS as readonly ResourceId[])
    .map((res): [ResourceId, number] => [res, Math.floor(r[res] - keep(res))])
    .filter(([, n]) => n >= 1)
    .sort((a, b) => (a[0] === 'stone' ? -1 : b[0] === 'stone' ? 1 : TRADE_VALUE[b[0]] - TRADE_VALUE[a[0]] || a[0].localeCompare(b[0])));
  let cost = 0;
  for (const [res, n] of Object.entries(take) as [ResourceId, number][]) cost += buyValue(res, n, state);
  cost += animalBundleValue(animals, state);
  const give: Bundle = {};
  let value = 0;
  for (const [res, n] of surplus) {
    if (value >= cost || n < 1) continue;
    // En fazla gereken kadar ver.
    let amount = Math.floor(n);
    while (amount > 1 && value + sellValue(state, res, amount / 2) >= cost) amount = Math.floor(amount / 2);
    give[res] = amount;
    value += sellValue(state, res, amount);
  }
  if (value < cost) {
    // Yetmiyorsa alınacak miktarı orantılı küçült.
    const ratio = value / cost;
    for (const k of Object.keys(take) as ResourceId[]) take[k] = Math.floor((take[k] ?? 0) * ratio);
    for (const k of Object.keys(animals) as AnimalId[]) animals[k] = Math.floor((animals[k] ?? 0) * ratio);
  }
  tradeWithMerchant(state, give, take, animals);
}

/** Depo yetmiyorsa yenisini kurar: gıda için ambar, mal için depo, ikisi için stok alanı. */
function storage(state: GameState): void {
  if (state.buildings.some((b) => !b.complete && BUILDINGS[b.type].storage)) return;
  const use = storageUse(state);
  // Hasat yaklaşırken beklenen ürüne yer açılmalı.
  let harvest = 0;
  for (const b of state.buildings) {
    if (b.field && b.field.stage !== 'fallow') harvest += (b.field.sownTiles - b.field.harvestedTiles) * yieldPerTile(state, b);
    else if (b.field) harvest += fieldTiles(b) * yieldPerTile(state, b) * 0.5;
  }
  const foodLow = use.roomFood < Math.max(300, harvest + 150);
  const goodsLow = use.roomGoods < 250;
  if (foodLow && goodsLow) build(state, 'stockpile');
  else if (foodLow) {
    if (!build(state, 'granary')) build(state, 'stockpile');
  } else if (goodsLow) {
    if (state.citizens.length < 40 || !build(state, 'storehouse')) build(state, 'stockpile');
  }
}

/** Çevresinde ağaç kalmayan oduncu kampının yerine ormanın içinde yenisini kurar. */
function relocateWoodcutters(state: GameState): void {
  const camps = state.buildings.filter((b) => b.type === 'woodcutter_camp');
  const done = camps.filter((b) => b.complete);
  if (done.length === 0) return;
  const building = camps.length > done.length;
  const good = done.filter((b) => treesAround(state, b) >= 15);
  if (!building && good.length < done.length) {
    // Tükenmeye yüz tutan kampların yerine ormanda yenisi (iyi kamp yoksa).
    if (good.length === 0) build(state, 'woodcutter_camp');
    // İyi kamp varken tükenmiş kamplar yıkılır (işçileri iyi kampa geçer).
    // Yanında ormancı olan kamp kalır: orman yeniden büyüyecek.
    else {
      const lodges = state.buildings.filter((l) => l.type === 'forester_lodge');
      for (const b of done) {
        const tended = lodges.some((l) => Math.abs(l.x - b.x) + Math.abs(l.y - b.y) <= FORESTER_RADIUS);
        if (treesAround(state, b) < 15 && !tended) demolishBuilding(state, b.id);
      }
    }
  }
}

/** Bot, tarla işinin kalan güne bu verimle yayılacağını varsayar (yürüyüş, kiler seferleri). */
const FIELD_SEASON_EFFICIENCY = 0.7;

/**
 * Ekim ve hasat aylarında işi kalan tarlalara kalan güne yetecek kadar işçi verir; işi
 * olmayan (nadas ya da ekilmiş) tarlaların çiftçileri bu tarlalara geçer. Bütçeden
 * fazladan kullanılan işçi sayısını döndürür.
 */
function fieldSeason(state: GameState, farmers: number, budget: number): number {
  const month = Math.floor((state.tick % TICKS_PER_YEAR) / (TICKS_PER_YEAR / 12));
  const monthDays = TICKS_PER_YEAR / 12 / TICKS_PER_DAY;
  const dayOfMonth = Math.floor((state.tick % (TICKS_PER_YEAR / 12)) / TICKS_PER_DAY);
  const fields = state.buildings.filter((b) => b.field && b.complete);
  const need = new Map<number, number>();
  for (const b of fields) {
    const f = b.field!;
    const sowing = sowingMonth(f.crop, month);
    if (!sowing && !harvestMonth(f.crop, month)) continue;
    const cal = cropCalendar(f.crop);
    const end = sowing ? (cal.sprout || 12) : cal.end;
    const daysLeft = Math.max(5, (end - month) * monthDays - dayOfMonth);
    const work = sowing
      ? f.stage === 'fallow' ? (fieldTiles(b) - f.sownTiles) * SOW_WORK_PER_TILE : 0
      : f.stage !== 'fallow' ? (f.sownTiles - f.harvestedTiles) * HARVEST_WORK_PER_TILE : 0;
    if (work <= 0.5) continue;
    need.set(b.id, Math.min(maxWorkersOf(b), Math.max(1, Math.ceil(work / (daysLeft * FIELD_SEASON_EFFICIENCY)))));
  }
  if (need.size === 0) return 0;
  let wanted = 0;
  for (const n of need.values()) wanted += n;
  const total = Math.min(Math.max(farmers, wanted), farmers + budget);
  // Önce işi olan tarlalar, sonra kalan çiftçiler (en çok 2) diğer tarlalara.
  let left = total;
  for (const b of fields) {
    const n = Math.min(need.get(b.id) ?? 0, left);
    setWorkers(state, b.id, n);
    left -= n;
  }
  for (const b of fields) {
    if (need.has(b.id)) continue;
    const n = Math.min(2, maxWorkersOf(b), left);
    setWorkers(state, b.id, n);
    left -= n;
  }
  return Math.max(0, total - farmers);
}

/**
 * Belirli tipteki binalara toplam `workers` işçi dağıtır; kapasite yetmezse
 * (ve malzeme varsa) yeni bina inşaatı başlatır.
 */
function staff(state: GameState, type: BuildingType, workers: number, perBuilding?: number): void {
  // Yatağı tükenen taş ocağı ve maden yıkılır, yenisi kurulur (M11 aşama 3).
  const deposit = depositKind(type);
  if (deposit) {
    for (const b of state.buildings.filter((x) => x.type === type && x.complete)) {
      if (depositLeft(state, buildingRect(b), deposit) < 1) demolishBuilding(state, b.id);
    }
  }
  const all = state.buildings.filter((b) => b.type === type);
  let done = all.filter((b) => b.complete);
  const unfinished = all.length - done.length;
  const cap = (b: (typeof all)[number]) => Math.min(perBuilding ?? Infinity, maxWorkersOf(b));
  // Oduncular önce ağacı bol kamplara gider.
  if (type === 'woodcutter_camp') done = [...done].sort((a, b) => treesAround(state, b) - treesAround(state, a) || a.id - b.id);

  const capacity = done.reduce((sum, b) => sum + cap(b), 0);
  if (workers > capacity && unfinished === 0 && canAfford(state, type)) {
    build(state, type);
  }
  let left = workers;
  for (const b of done) {
    const n = Math.min(cap(b), left);
    setWorkers(state, b.id, n);
    left -= n;
  }
}

/**
 * Uygun yere inşaat başlatır (oyuncunun yapacağı gibi). M11 aşama 3: evler çalışanları en uzaktan
 * gelen iş yerinin yanına, depolar depoya en uzak kalan üreticilerin yanına kurulur; ötekiler
 * köy meydanının yakınına.
 */
function build(state: GameState, type: BuildingType): boolean {
  if (!canAfford(state, type)) return false;
  const near = anchorFor(state, type);
  const site = (near ? suggestSite(state, type, { near }) : null) ?? suggestSite(state, type);
  return site !== null && placeBuilding(state, type, site).ok;
}

/** Bina türüne göre yerleşim odağı (yoksa köy meydanı). */
function anchorFor(state: GameState, type: BuildingType): { x: number; y: number } | undefined {
  const def = BUILDINGS[type];
  const center = (b: Building) => {
    const r = buildingRect(b);
    return { x: r.x + Math.floor(r.w / 2), y: r.y + Math.floor(r.h / 2) };
  };
  if (def.housing) {
    // Çalışanlarının toplam yolu en uzun iş yeri.
    const total = new Map<number, number>();
    for (const c of state.citizens) {
      const d = commuteOf(state, c);
      if (d !== null && c.jobBuildingId !== null) total.set(c.jobBuildingId, (total.get(c.jobBuildingId) ?? 0) + d);
    }
    let best: Building | undefined;
    let bestSum = BOT_HOME_ANCHOR_MIN;
    for (const b of state.buildings) {
      const sum = total.get(b.id) ?? 0;
      if (sum > bestSum) {
        bestSum = sum;
        best = b;
      }
    }
    return best ? center(best) : undefined;
  }
  if (def.storage && def.job === 'hauler') {
    // Depoya en uzak kalan çalışan üretici (tahıl ambarı için tarla ve gıda üreticileri).
    const stores = state.buildings.filter((b) => BUILDINGS[b.type].storage);
    let best: Building | undefined;
    let bestDist = HAULER.radius / 2;
    for (const b of state.buildings) {
      const job = BUILDINGS[b.type].job;
      if (!b.complete || !job || b.desiredWorkers <= 0 || BUILDINGS[b.type].storage || BUILDINGS[b.type].housing) continue;
      if (def.storage.kind === 'food' && !JOBS[job].food) continue;
      const d = stores.reduce((m, s) => Math.min(m, buildingDistance(s, b)), Infinity);
      if (d > bestDist) {
        bestDist = d;
        best = b;
      }
    }
    return best ? center(best) : undefined;
  }
  return undefined;
}
