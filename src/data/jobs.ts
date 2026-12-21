import type { ResourceId } from './resources';

/**
 * Meslekler ve üretim tarifleri (GDD Bölüm 6–7).
 *
 * Oranlar "bir yetişkinin tam verimle bir günde ürettiği" miktardır.
 * Hedef: Bir gıda işçisi yılda ~450–480 gıda üretir. Böylece bir işçi kendisi
 * dahil yaklaşık 4 kişiyi besler (GDD Bölüm 8).
 *
 * KAYNAK KORUNUMU (GDD 7.3): `input` tanımlı tarifler girdiyi tüketmeden
 * çıktı üretemez. Doğal kaynaktan toplayanlar (`source`) haritadaki stoğa
 * bağlıdır: orman kesilir, av ve balık azalır (sim/systems/nature.ts).
 */

export type JobId =
  | 'farmer'
  | 'gatherer'
  | 'hunter'
  | 'fisher'
  | 'woodcutter'
  | 'splitter'
  | 'quarrier'
  | 'forester'
  | 'miner'
  | 'smelter'
  | 'collier'
  | 'blacksmith'
  | 'tanner'
  | 'tailor'
  | 'miller'
  | 'baker'
  | 'brewer'
  | 'healer'
  | 'priest'
  | 'tavernkeeper'
  // M6
  | 'builder'
  | 'hauler'
  | 'herder'
  | 'orchardist'
  | 'vendor'
  | 'teacher'
  | 'scholar'
  | 'clay_digger'
  | 'brickmaker'
  | 'sawyer'
  | 'weaver'
  | 'smoker'
  | 'cheesemaker'
  | 'bath_attendant';

/** Doğal kaynak türü: üretim bu kaynağın durumuna bağlıdır. */
export type NaturalSource = 'forest' | 'wild' | 'game' | 'fish' | 'herbs' | 'stone' | 'ore';

export interface JobDef {
  nameKey: string;
  /** Günlük girdi (tam verimli bir işçi için). */
  input?: Partial<Record<ResourceId, number>>;
  /**
   * Seçenek girdi: ana girdi yetmezse işin kalanı bununla yapılır
   * (terzi deri yerine kumaş, tütsücü et yerine balık, biracı arpa yerine buğday).
   */
  altInput?: Partial<Record<ResourceId, number>>;
  /** Günlük çıktı (tam verimli bir işçi için). */
  output: Partial<Record<ResourceId, number>>;
  /** Ay başına verim çarpanı. İndeks 0 = Mart. */
  monthly: readonly number[];
  /** Gıda üreticisi mi? (Botlar ve istatistikler için.) */
  food: boolean;
  /** Doğal kaynaktan toplayan meslekler. */
  source?: NaturalSource;
  /**
   * Günde depoya kaç kez gidip gelinir (GDD 7.4, 13). Yürüme mesafesi verimi
   * düşürür: depo uzaksa iş yerinde daha az vakit kalır.
   */
  storageTrips: number;
}

const ALL_YEAR = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] as const;

export const JOBS: Record<JobId, JobDef> = {
  // Çiftçinin işi tarım sistemi tarafından yürütülür (sim/systems/farming.ts).
  farmer: { nameKey: 'job.farmer', output: {}, monthly: ALL_YEAR, food: true, storageTrips: 1 },
  gatherer: {
    nameKey: 'job.gatherer',
    // Meyve: haritadaki olgun böğürtlen, yabani elma ve mantardan (M10 aşama 2, sim/wild.ts).
    output: { fruit: 2.0 },
    //        Mar  Nis  May  Haz  Tem  Ağu  Eyl  Eki  Kas  Ara Oca Şub
    monthly: [0.3, 0.8, 1.0, 1.0, 1.2, 1.2, 1.3, 0.8, 0.3, 0, 0, 0],
    food: true,
    source: 'wild',
    storageTrips: 2,
  },
  hunter: {
    nameKey: 'job.hunter',
    // Av eti ve post (deri → giysi zinciri).
    output: { meat: 1.4, hide: 0.08 },
    monthly: [1, 1, 1, 1, 1, 1, 1, 1, 0.9, 0.7, 0.7, 0.7],
    food: true,
    source: 'game',
    storageTrips: 1,
  },
  fisher: {
    nameKey: 'job.fisher',
    output: { fish: 1.6 },
    monthly: [0.8, 1, 1, 1, 1, 1, 1, 0.9, 0.7, 0.4, 0.4, 0.5],
    food: true,
    source: 'fish',
    storageTrips: 2,
  },
  woodcutter: {
    nameKey: 'job.woodcutter',
    output: { logs: 1.5 },
    monthly: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0.8, 0.8, 0.8],
    food: false,
    source: 'forest',
    storageTrips: 2,
  },
  splitter: {
    nameKey: 'job.splitter',
    input: { logs: 1 },
    output: { firewood: 3 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  quarrier: {
    nameKey: 'job.quarrier',
    output: { stone: 1 },
    monthly: [1, 1, 1, 1, 1, 1, 1, 1, 1, 0.8, 0.8, 0.8],
    food: false,
    source: 'stone',
    storageTrips: 2,
  },
  // Ormancının işi doğa sistemi tarafından yürütülür: fidan diker (sim/systems/nature.ts).
  forester: { nameKey: 'job.forester', output: {}, monthly: [1, 1, 1, 1, 1, 1, 1, 1, 0.5, 0, 0, 0.5], food: false, storageTrips: 0 },
  // ---- Demir zinciri: cevher → külçe → alet (GDD 7.2) ----
  miner: {
    nameKey: 'job.miner',
    output: { iron_ore: 0.6 },
    monthly: ALL_YEAR,
    food: false,
    source: 'ore',
    storageTrips: 1,
  },
  // Kömürcü kütüğü kömüre çevirir; izabe ocağı yalnızca kömürle yanar (yakacak odunla demir erimez).
  collier: {
    nameKey: 'job.collier',
    input: { logs: 1.5 },
    output: { coal: 1 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  smelter: {
    nameKey: 'job.smelter',
    input: { iron_ore: 0.8, coal: 0.4 },
    output: { iron: 0.4 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  blacksmith: {
    nameKey: 'job.blacksmith',
    input: { iron: 0.2, logs: 0.2 },
    output: { tools: 0.2 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 1,
  },
  // ---- Deri zinciri: post → deri → giysi ----
  tanner: {
    nameKey: 'job.tanner',
    input: { hide: 0.4 },
    output: { leather: 0.4 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 1,
  },
  tailor: {
    nameKey: 'job.tailor',
    input: { leather: 0.25 },
    // Yün zinciri (M6): koyun → yün → dokumacı → kumaş → terzi.
    altInput: { cloth: 0.25 },
    output: { clothes: 0.25 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 1,
  },
  // ---- Ekmek zinciri: buğday → un → ekmek ----
  miller: {
    nameKey: 'job.miller',
    input: { wheat: 10 },
    output: { flour: 10 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  baker: {
    nameKey: 'job.baker',
    input: { flour: 8, firewood: 0.5 },
    output: { bread: 8 },
    monthly: ALL_YEAR,
    food: true,
    storageTrips: 2,
  },
  // ---- Bira: arpa (yoksa buğday) → bira (meyhane ve bayramlar, GDD 11) ----
  brewer: {
    nameKey: 'job.brewer',
    input: { barley: 5, firewood: 0.3 },
    altInput: { wheat: 5, firewood: 0.3 },
    output: { beer: 5 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  // Hizmet meslekleri: işleri hizmet sistemi yürütür (sim/systems/services.ts).
  // Şifacı hastalara bakar; ilkbahar–yazda çayırdaki şifalı otları da kendisi toplar (M10 aşama 2).
  healer: { nameKey: 'job.healer', output: { herbs: 0.06 }, monthly: [0.4, 1, 1, 1, 1, 0.8, 0, 0, 0, 0, 0, 0], food: false, source: 'herbs', storageTrips: 1 },
  priest: { nameKey: 'job.priest', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 0 },
  tavernkeeper: { nameKey: 'job.tavernkeeper', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 1 },

  // ---------- M6 ----------
  // İnşaatçı: emeği şantiyelere gider, genel işçiden verimlidir (sim/systems/construction.ts).
  builder: { nameKey: 'job.builder', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 0 },
  // Depocu (M11): atölyelere girdi getirir, ürün yığınlarını depoya taşır (agents.ts).
  hauler: { nameKey: 'job.hauler', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 0 },
  // Çoban: sürüye bakar; ürünü hayvan sayısına bağlıdır (sim/systems/livestock.ts).
  herder: { nameKey: 'job.herder', output: {}, monthly: ALL_YEAR, food: true, storageTrips: 1 },
  // Bahçıvan: meyve bahçesi olgunlaştıkça (3 yıl) tam verim verir.
  orchardist: {
    nameKey: 'job.orchardist',
    output: { fruit: 3 },
    //        Mar Nis May  Haz  Tem  Ağu  Eyl  Eki Kas Ara Oca Şub
    monthly: [0.2, 0.2, 0.3, 0.6, 1.2, 1.5, 1.5, 0.8, 0.2, 0, 0, 0],
    food: true,
    storageTrips: 2,
  },
  // Hizmet ve bilgi meslekleri: işleri hizmet / ilerleme sistemleri yürütür.
  vendor: { nameKey: 'job.vendor', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 2 },
  teacher: { nameKey: 'job.teacher', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 0 },
  scholar: { nameKey: 'job.scholar', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 0 },
  bath_attendant: { nameKey: 'job.bath_attendant', output: {}, monthly: ALL_YEAR, food: false, storageTrips: 1 },
  // ---- Yapı malzemeleri: kil → tuğla, kütük → kereste ----
  clay_digger: {
    nameKey: 'job.clay_digger',
    output: { clay: 1.2 },
    monthly: [1, 1, 1, 1, 1, 1, 1, 1, 0.8, 0.4, 0.4, 0.6],
    food: false,
    storageTrips: 2,
  },
  brickmaker: {
    nameKey: 'job.brickmaker',
    input: { clay: 1, firewood: 0.25 },
    output: { bricks: 1 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  sawyer: {
    nameKey: 'job.sawyer',
    input: { logs: 1.2 },
    output: { lumber: 1.2 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 2,
  },
  // ---- Tekstil ve gıda işleme ----
  weaver: {
    nameKey: 'job.weaver',
    input: { wool: 0.4 },
    output: { cloth: 0.4 },
    monthly: ALL_YEAR,
    food: false,
    storageTrips: 1,
  },
  smoker: {
    nameKey: 'job.smoker',
    input: { meat: 3, firewood: 0.3 },
    altInput: { fish: 3, firewood: 0.3 },
    output: { smoked: 3 },
    monthly: ALL_YEAR,
    food: true,
    storageTrips: 2,
  },
  cheesemaker: {
    nameKey: 'job.cheesemaker',
    input: { milk: 4 },
    output: { cheese: 4 },
    monthly: ALL_YEAR,
    food: true,
    storageTrips: 2,
  },
};
