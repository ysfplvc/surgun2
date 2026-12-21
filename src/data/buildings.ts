import type { JobId } from './jobs';
import type { MaterialId, ResourceId } from './resources';
import type { TechId } from './tech';

/**
 * Bina tanımları (GDD Bölüm 12).
 * Boyutlar karo cinsindendir (1 karo ≈ 2 m). Döndürülen binada genişlik ve derinlik yer değiştirir.
 * Tarlanın boyutunu oyuncu çizer (data/economy.ts FIELD_MIN_SIZE..FIELD_MAX_SIZE); buradaki boyut varsayılandır.
 */

export type BuildingType =
  | 'town_square'
  | 'tent'
  | 'house'
  | 'gatherer_hut'
  | 'hunter_cabin'
  | 'fishing_dock'
  | 'field'
  | 'mill'
  | 'bakery'
  | 'woodcutter_camp'
  | 'forester_lodge'
  | 'firewood_splitter'
  | 'quarry'
  | 'iron_mine'
  | 'smelter'
  | 'charcoal_kiln'
  | 'blacksmith'
  | 'tannery'
  | 'tailor'
  | 'stockpile'
  | 'granary'
  | 'small_granary'
  | 'storehouse'
  | 'well'
  | 'healer_hut'
  | 'chapel'
  | 'cemetery'
  | 'brewery'
  | 'tavern'
  | 'trading_post'
  // M6
  | 'builder_hut'
  | 'market'
  | 'school'
  | 'pasture'
  | 'orchard'
  | 'clay_pit'
  | 'sawmill'
  | 'brick_kiln'
  | 'stone_house'
  | 'weaver'
  | 'smokehouse'
  | 'cheesery'
  | 'church'
  | 'monastery'
  | 'bathhouse';

/**
 * Konum şartları (GDD 12.4):
 *  - waterEdge: binanın bir kenarı suya değmeli.
 *  - onStone / onOre: kayalığın / demir damarının üstüne kurulur (M11 aşama 3; sim/deposits.ts).
 *  - nearForest: belirtilen uzaklıkta orman olmalı.
 */
export type PlacementRule =
  | { kind: 'waterEdge' }
  /** Kayalığın üstüne (taş ocağı; M11 aşama 3). */
  | { kind: 'onStone' }
  /** Demir damarının üstüne (maden). */
  | { kind: 'onOre' }
  | { kind: 'nearForest'; distance: number }
  /** Bir kenarı suya ya da yola değmeli (tüccar karakolu). */
  | { kind: 'waterOrRoad' };

export type BuildCategory = 'housing' | 'food' | 'materials' | 'crafts' | 'storage' | 'services';

/**
 * Depolama (GDD 7.4):
 *  - general: her şey konabilir (stok alanı, köy meydanı). Gıda açıkta bozulur.
 *  - food: yalnızca gıda; bozulma yarıya iner (ambar).
 *  - goods: yalnızca gıda dışı mallar (depo).
 */
export type StorageKind = 'general' | 'food' | 'goods';

export interface BuildingDef {
  nameKey: string;
  cost: Partial<Record<MaterialId, number>>;
  /** İnşaat için gereken işçi-günü. */
  buildWork: number;
  /** Kaplanan alan: genişlik (x) × derinlik (y), karo. */
  size: { w: number; h: number };
  /** İnşa menüsündeki grup. Yoksa oyuncu bu binayı inşa edemez (ör. köy meydanı). */
  category?: BuildCategory;
  placement?: PlacementRule;
  /** Köylüler üzerinden yürüyebilir (tarla, meydan, stok alanı). */
  walkable?: boolean;
  housing?: {
    capacity: number;
    /** Yakacak tüketimi çarpanı (çadır soğuk tutar). */
    heatMultiplier: number;
  };
  job?: JobId;
  maxWorkers?: number;
  /** `only`: yalnızca bu kaynakları kabul eder (küçük tahıl ambarı). */
  storage?: { kind: StorageKind; capacity: number; only?: readonly ResourceId[] };
  /** Hizmet yarıçapı (karo): kuyu, şapel, meyhane bu uzaklıktaki evlere hizmet eder (GDD 10, 11). */
  radius?: number;
  /** Taş / toprak yapılar yanmaz (GDD 16). Belirtilmezse ahşaptır ve yanabilir. */
  fireproof?: boolean;
  /** İnşa için gereken köy kademesi (GDD 12; belirtilmezse 0 = sürgün kampı). */
  tier?: number;
  /** İnşa için gereken teknoloji (GDD 14). */
  tech?: TechId;
  /** Ev yükseltme (GDD 14): bu bina, `from` türündeki binanın yerinde yükseltilerek de elde edilir. */
  upgrade?: { from: BuildingType; cost: Partial<Record<MaterialId, number>> };
}

export const BUILDINGS: Record<BuildingType, BuildingDef> = {
  // Meydan aynı zamanda kampın açık stok alanıdır.
  town_square: {
    nameKey: 'building.town_square',
    fireproof: true,
    cost: {},
    buildWork: 0,
    size: { w: 4, h: 4 },
    walkable: true,
    storage: { kind: 'general', capacity: 1000 },
    job: 'hauler',
    maxWorkers: 2,
  },
  tent: {
    nameKey: 'building.tent',
    cost: { logs: 4 },
    buildWork: 2,
    size: { w: 2, h: 2 },
    category: 'housing',
    housing: { capacity: 4, heatMultiplier: 1.3 },
  },
  house: {
    nameKey: 'building.house',
    cost: { logs: 20, stone: 6 },
    buildWork: 30,
    size: { w: 3, h: 2 },
    category: 'housing',
    housing: { capacity: 6, heatMultiplier: 1 },
  },
  gatherer_hut: {
    nameKey: 'building.gatherer_hut',
    cost: { logs: 12 },
    buildWork: 12,
    size: { w: 2, h: 2 },
    category: 'food',
    placement: { kind: 'nearForest', distance: 10 },
    job: 'gatherer',
    maxWorkers: 3,
  },
  hunter_cabin: {
    nameKey: 'building.hunter_cabin',
    cost: { logs: 14, stone: 2 },
    buildWork: 14,
    size: { w: 2, h: 2 },
    category: 'food',
    placement: { kind: 'nearForest', distance: 8 },
    job: 'hunter',
    maxWorkers: 2,
  },
  fishing_dock: {
    nameKey: 'building.fishing_dock',
    cost: { logs: 16 },
    buildWork: 16,
    size: { w: 3, h: 2 },
    category: 'food',
    placement: { kind: 'waterEdge' },
    job: 'fisher',
    maxWorkers: 3,
  },
  // Tarlanın maliyeti ve işçi sınırı alanına göre hesaplanır (sim/placement.ts fieldCost, fieldMaxWorkers).
  field: {
    nameKey: 'building.field',
    fireproof: true,
    cost: { logs: 4 },
    buildWork: 6,
    size: { w: 8, h: 8 },
    category: 'food',
    walkable: true,
    job: 'farmer',
    maxWorkers: 4,
  },
  mill: {
    nameKey: 'building.mill',
    tier: 1,
    cost: { logs: 24, stone: 8 },
    buildWork: 30,
    size: { w: 3, h: 3 },
    category: 'food',
    job: 'miller',
    maxWorkers: 2,
  },
  bakery: {
    nameKey: 'building.bakery',
    tier: 1,
    cost: { logs: 16, stone: 10 },
    buildWork: 20,
    size: { w: 2, h: 2 },
    category: 'food',
    job: 'baker',
    maxWorkers: 2,
  },
  woodcutter_camp: {
    nameKey: 'building.woodcutter_camp',
    cost: { logs: 10 },
    buildWork: 10,
    size: { w: 2, h: 2 },
    category: 'materials',
    placement: { kind: 'nearForest', distance: 6 },
    job: 'woodcutter',
    maxWorkers: 4,
  },
  forester_lodge: {
    nameKey: 'building.forester_lodge',
    cost: { logs: 12 },
    buildWork: 10,
    size: { w: 2, h: 2 },
    category: 'materials',
    job: 'forester',
    maxWorkers: 2,
  },
  firewood_splitter: {
    nameKey: 'building.firewood_splitter',
    cost: { logs: 14 },
    buildWork: 12,
    size: { w: 2, h: 2 },
    category: 'materials',
    job: 'splitter',
    maxWorkers: 2,
  },
  quarry: {
    nameKey: 'building.quarry',
    fireproof: true,
    cost: { logs: 15 },
    buildWork: 20,
    size: { w: 3, h: 3 },
    category: 'materials',
    placement: { kind: 'onStone' },
    job: 'quarrier',
    maxWorkers: 3,
  },
  iron_mine: {
    nameKey: 'building.iron_mine',
    tier: 1,
    fireproof: true,
    cost: { logs: 20, stone: 6 },
    buildWork: 30,
    size: { w: 3, h: 3 },
    category: 'crafts',
    placement: { kind: 'onOre' },
    job: 'miner',
    maxWorkers: 4,
  },
  smelter: {
    nameKey: 'building.smelter',
    tier: 1,
    cost: { logs: 10, stone: 20 },
    buildWork: 25,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'smelter',
    maxWorkers: 2,
  },
  charcoal_kiln: {
    nameKey: 'building.charcoal_kiln',
    tier: 1,
    cost: { logs: 12, stone: 8 },
    buildWork: 15,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'collier',
    maxWorkers: 2,
  },
  blacksmith: {
    nameKey: 'building.blacksmith',
    tier: 1,
    cost: { logs: 16, stone: 8 },
    buildWork: 20,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'blacksmith',
    maxWorkers: 2,
  },
  tannery: {
    nameKey: 'building.tannery',
    tier: 1,
    cost: { logs: 14 },
    buildWork: 12,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'tanner',
    maxWorkers: 2,
  },
  tailor: {
    nameKey: 'building.tailor',
    tier: 1,
    cost: { logs: 14, stone: 2 },
    buildWork: 12,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'tailor',
    maxWorkers: 2,
  },
  stockpile: {
    nameKey: 'building.stockpile',
    cost: { logs: 4 },
    buildWork: 3,
    size: { w: 4, h: 4 },
    category: 'storage',
    walkable: true,
    storage: { kind: 'general', capacity: 800 },
    job: 'hauler',
    maxWorkers: 2,
  },
  granary: {
    nameKey: 'building.granary',
    tier: 0, // M6: depolama temel ihtiyaç; kampta da kurulabilir (GDD 23)
    cost: { logs: 30, stone: 12 },
    buildWork: 40,
    size: { w: 3, h: 3 },
    category: 'storage',
    storage: { kind: 'food', capacity: 1500 },
    job: 'hauler',
    maxWorkers: 3,
  },
  // M11: tarla kenarına küçük tahıl ambarı; yalnızca tahıl (buğday, arpa) alır.
  small_granary: {
    nameKey: 'building.small_granary',
    tier: 0,
    cost: { logs: 12, stone: 4 },
    buildWork: 14,
    size: { w: 2, h: 2 },
    category: 'storage',
    storage: { kind: 'food', capacity: 400, only: ['wheat', 'barley'] },
    job: 'hauler',
    maxWorkers: 1,
  },
  storehouse: {
    nameKey: 'building.storehouse',
    tier: 0,
    cost: { logs: 25, stone: 10 },
    buildWork: 30,
    size: { w: 3, h: 3 },
    category: 'storage',
    storage: { kind: 'goods', capacity: 1500 },
    job: 'hauler',
    maxWorkers: 3,
  },
  // ---------- Hizmetler (M5: GDD 10, 11, 15, 16) ----------
  well: {
    nameKey: 'building.well',
    cost: { stone: 12, logs: 2 },
    buildWork: 15,
    size: { w: 2, h: 2 },
    category: 'services',
    walkable: true,
    radius: 14,
    fireproof: true,
  },
  healer_hut: {
    nameKey: 'building.healer_hut',
    tier: 1,
    cost: { logs: 18, stone: 4 },
    buildWork: 18,
    size: { w: 2, h: 2 },
    category: 'services',
    job: 'healer',
    maxWorkers: 2,
  },
  chapel: {
    nameKey: 'building.chapel',
    tier: 1,
    cost: { logs: 30, stone: 20 },
    buildWork: 45,
    size: { w: 3, h: 3 },
    category: 'services',
    job: 'priest',
    maxWorkers: 1,
    radius: 26,
  },
  cemetery: {
    nameKey: 'building.cemetery',
    cost: { logs: 4, stone: 6 },
    buildWork: 8,
    size: { w: 4, h: 4 },
    category: 'services',
    walkable: true,
    fireproof: true,
  },
  brewery: {
    nameKey: 'building.brewery',
    tier: 1,
    cost: { logs: 20, stone: 6 },
    buildWork: 20,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'brewer',
    maxWorkers: 2,
  },
  tavern: {
    nameKey: 'building.tavern',
    tier: 1,
    cost: { logs: 26, stone: 6 },
    buildWork: 25,
    size: { w: 3, h: 2 },
    category: 'services',
    job: 'tavernkeeper',
    maxWorkers: 1,
    radius: 22,
  },
  trading_post: {
    nameKey: 'building.trading_post',
    tier: 1,
    cost: { logs: 40, stone: 10 },
    buildWork: 40,
    size: { w: 3, h: 3 },
    category: 'services',
    placement: { kind: 'waterOrRoad' },
  },
  // ---------- M6: ilerleme (GDD 12, 14) ----------
  builder_hut: {
    nameKey: 'building.builder_hut',
    cost: { logs: 14, stone: 2 },
    buildWork: 10,
    size: { w: 2, h: 2 },
    category: 'services',
    job: 'builder',
    maxWorkers: 3,
  },
  market: {
    nameKey: 'building.market',
    tier: 1,
    cost: { logs: 30, stone: 10 },
    buildWork: 30,
    size: { w: 4, h: 3 },
    category: 'services',
    walkable: true,
    job: 'vendor',
    maxWorkers: 2,
    radius: 24,
  },
  school: {
    nameKey: 'building.school',
    tier: 1,
    cost: { logs: 30, stone: 15 },
    buildWork: 35,
    size: { w: 3, h: 3 },
    category: 'services',
    job: 'teacher',
    maxWorkers: 2,
    radius: 30,
  },
  // Otlağın boyutu sabittir; hayvan türünü oyuncu seçer (sim/systems/livestock.ts).
  pasture: {
    nameKey: 'building.pasture',
    tier: 1,
    fireproof: true,
    cost: { logs: 12 },
    buildWork: 10,
    size: { w: 6, h: 6 },
    category: 'food',
    walkable: true,
    job: 'herder',
    maxWorkers: 2,
  },
  orchard: {
    nameKey: 'building.orchard',
    tier: 1,
    fireproof: true,
    cost: { logs: 8 },
    buildWork: 12,
    size: { w: 5, h: 5 },
    category: 'food',
    walkable: true,
    job: 'orchardist',
    maxWorkers: 2,
  },
  clay_pit: {
    nameKey: 'building.clay_pit',
    tier: 1,
    fireproof: true,
    cost: { logs: 10 },
    buildWork: 10,
    size: { w: 3, h: 3 },
    category: 'materials',
    placement: { kind: 'waterEdge' },
    job: 'clay_digger',
    maxWorkers: 3,
  },
  weaver: {
    nameKey: 'building.weaver',
    tier: 1,
    tech: 'weaving',
    cost: { logs: 16, stone: 4 },
    buildWork: 15,
    size: { w: 2, h: 2 },
    category: 'crafts',
    job: 'weaver',
    maxWorkers: 2,
  },
  sawmill: {
    nameKey: 'building.sawmill',
    tier: 2,
    cost: { logs: 30, stone: 10 },
    buildWork: 30,
    size: { w: 3, h: 2 },
    category: 'materials',
    job: 'sawyer',
    maxWorkers: 2,
  },
  brick_kiln: {
    nameKey: 'building.brick_kiln',
    tier: 2,
    tech: 'brickmaking',
    fireproof: true,
    cost: { stone: 25, logs: 10 },
    buildWork: 30,
    size: { w: 3, h: 2 },
    category: 'materials',
    job: 'brickmaker',
    maxWorkers: 2,
  },
  // Taş ev: yanmaz, yarı yakacak, daha mutlu eder; ahşap evin yerinde yükseltilebilir.
  stone_house: {
    nameKey: 'building.stone_house',
    tier: 2,
    tech: 'masonry',
    fireproof: true,
    cost: { stone: 24, bricks: 12, lumber: 12 },
    buildWork: 45,
    size: { w: 3, h: 2 },
    category: 'housing',
    housing: { capacity: 6, heatMultiplier: 0.5 },
    upgrade: { from: 'house', cost: { stone: 18, bricks: 10, lumber: 8 } },
  },
  smokehouse: {
    nameKey: 'building.smokehouse',
    tier: 2,
    tech: 'smoking',
    cost: { logs: 16, stone: 12, bricks: 6 },
    buildWork: 20,
    size: { w: 2, h: 2 },
    category: 'food',
    job: 'smoker',
    maxWorkers: 2,
  },
  cheesery: {
    nameKey: 'building.cheesery',
    tier: 2,
    tech: 'cheesemaking',
    cost: { lumber: 14, stone: 10 },
    buildWork: 20,
    size: { w: 2, h: 2 },
    category: 'food',
    job: 'cheesemaker',
    maxWorkers: 2,
  },
  church: {
    nameKey: 'building.church',
    tier: 2,
    fireproof: true,
    cost: { stone: 60, bricks: 20, lumber: 20 },
    buildWork: 80,
    size: { w: 4, h: 4 },
    category: 'services',
    job: 'priest',
    maxWorkers: 2,
    radius: 40,
  },
  monastery: {
    nameKey: 'building.monastery',
    tier: 2,
    fireproof: true,
    cost: { stone: 40, lumber: 20, bricks: 10 },
    buildWork: 60,
    size: { w: 6, h: 4 },
    category: 'services',
    job: 'scholar',
    maxWorkers: 4,
  },
  bathhouse: {
    nameKey: 'building.bathhouse',
    tier: 2,
    fireproof: true,
    cost: { stone: 30, bricks: 12, lumber: 10 },
    buildWork: 40,
    size: { w: 3, h: 3 },
    category: 'services',
    job: 'bath_attendant',
    maxWorkers: 1,
    radius: 24,
  },
};

export const BUILDING_TYPES = Object.keys(BUILDINGS) as BuildingType[];
