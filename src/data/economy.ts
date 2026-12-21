import type { MaterialId } from './resources';

/**
 * M3 ekonomi derinliği sabitleri: aşınma, lojistik, yollar, doğal kaynaklar,
 * toprak verimi ve tarla alanları (GDD 4, 7.4, 7.6, 8, 13).
 */

// ---------- Aşınma (GDD 7.6) ----------
/** Bir aletin dayanıklılığı (çalışılan gün). ~2,5 yıl. */
export const TOOL_LIFE_DAYS = 900;
/** Bir giysinin dayanıklılığı (gün). ~2 yıl. */
export const CLOTHES_LIFE_DAYS = 720;
/** Çocuklar giysiyi daha yavaş eskitir (küçük beden, az iş). */
export const CHILD_CLOTHES_WEAR = 0.7;
/** Aletsiz çalışan köylünün verimi. */
export const NO_TOOL_EFFICIENCY = 0.5;
/**
 * Giysisiz köylü soğuk aylarda, ısınan bir evde yaşasa bile üşür: bu çarpan
 * kadar soğuk hasarı alır. Evi soğuksa ya da evsizse hasar bu kadar artar.
 */
export const NO_CLOTHES_COLD_EXPOSURE = 0.3;
export const NO_CLOTHES_EXTRA_EXPOSURE = 0.5;

// ---------- Lojistik (GDD 7.4, 13) ----------
/**
 * Köylünün bir günde yürüyebileceği karo. İşe gidip gelme ve depoya taşıma bu
 * süreden yer; kalan süre çalışmaya gider. 1 karo ≈ 2 m.
 */
export const WALK_TILES_PER_DAY = 600;
/** Mesafe ne kadar uzun olursa olsun ulaşılabilen iş yerinde verim bunun altına düşmez. */
export const MIN_TRAVEL_FACTOR = 0.3;
/** Toprak yolda yürüyüş hızı çarpanı (GDD 4: +%30). */
export const ROAD_SPEED = 1.3;
/** Köprü karosu maliyeti (yol ücretsizdir). */
export const BRIDGE_COST: Partial<Record<MaterialId, number>> = { logs: 6, stone: 2 };
/** Bir köprü en fazla bu kadar karo su geçebilir. */
export const MAX_BRIDGE_LENGTH = 8;

// ---------- Orman (GDD 4) ----------
/** Ağaçlı bir karodan çıkan kütük. */
export const LOGS_PER_TREE_TILE = 30;
/** Oduncunun kesim yarıçapı (karo). */
export const WOODCUTTER_RADIUS = 10;
/** Ormancının fidan dikme yarıçapı. */
export const FORESTER_RADIUS = 10;
/** Tam verimli bir ormancının günde diktiği karo. */
export const FORESTER_TILES_PER_DAY = 0.25;
/** Fidanın kesilebilir ağaca dönüşme süresi (yıl). GDD: 4–6 yıl. */
export const SAPLING_YEARS = 5;
/**
 * Kesilen ormanın kendiliğinden geri gelmesi (yıl aralığı; her karo için tohumdan seçilir).
 * Ormancı bu süreyi beklemeden diker. M11: 30 yıldan 10–15 yıla indi.
 */
export const NATURAL_REGROWTH_YEARS: readonly [number, number] = [10, 15];
/**
 * Ormanın yayılması (M11): her ilkbahar, en az `neighbors` olgun ağaca komşu boş ya da kesik
 * çimen karo `chance` olasılıkla kendiliğinden fidanlanır. Fidan SAPLING_YEARS'ta büyür; kenar
 * karoları ortalama ~13 yılda ağaçlanır. Komşu şartı açık çayırların ormana dönmesini engeller.
 */
export const FOREST_SPREAD = { neighbors: 3, chance: 0.12 } as const;
/**
 * Binaya bu kadar karo yakın yerde ağaç kendiliğinden çıkmaz, geri gelmez ve ormancı
 * dikmez: orman köyün içine yayılmaz (2026-12-11).
 */
export const TREE_FREE_RADIUS = 2;

// ---------- Yabani yiyecek, av, balık ----------
/** Toplayıcının çalıştığı yarıçap ve tam verim için gereken ağaçlı karo. */
export const GATHER_RADIUS = 10;
export const GATHER_FULL_TREES = 60;
/** Av alanı: yarıçap, tam kapasite için gereken ağaçlı karo, kapasite (et birimi), aylık yenilenme hızı. */
export const GAME_RADIUS = 12;
export const GAME_FULL_TREES = 150;
export const GAME_CAPACITY = 1500;
export const GAME_REGROWTH = 0.25;
/** Balık: yarıçap, tam kapasite için gereken su karosu, kapasite, aylık yenilenme. */
export const FISH_RADIUS = 8;
export const FISH_FULL_WATER = 60;
export const FISH_CAPACITY = 1500;
export const FISH_REGROWTH = 0.3;
/** Stok bu oranın altına inse de tamamen tükenmez (birkaç hayvan hep kalır). */
export const MIN_NATURAL_STOCK = 0.02;
/** Av/balık stoğu bu oranın altındayken av zorlaşır: verim = stok / bu oran. */
export const SCARCITY_THRESHOLD = 0.5;

// ---------- Toprak verimi ve tarlalar (GDD 4, 8) ----------
/** Haritadaki ortalama verim; bu değerde tarla çarpanı 1'dir. */
export const SOIL_REFERENCE = 60;
export const SOIL_FACTOR_MIN = 0.6;
export const SOIL_FACTOR_MAX = 1.4;
/** Tarlanın yorgunluğu (0..1 çarpan): aynı ürün tekrar ekilirse düşer. */
export const SOIL_SAME_CROP_LOSS = 0.1;
export const SOIL_ROTATION_GAIN = 0.05;
export const SOIL_FALLOW_GAIN = 0.15;
export const SOIL_CONDITION_MIN = 0.5;
/** Oyuncunun çizdiği tarla boyutu sınırları (karo). */
export const FIELD_MIN_SIZE = 2;
export const FIELD_MAX_SIZE = 12;
/**
 * Tarla (M11, GDD 22.1): oyuncu iki köşeyle dikdörtgen çizer; yandaki tarlayla birlikte yine
 * dikdörtgen oluyorsa ona katılır. Yeni tarla en az 2×2, bir tarla en çok `FIELD_MAX_TILES` karo.
 */
export const FIELD_MIN_TILES = FIELD_MIN_SIZE * FIELD_MIN_SIZE;
export const FIELD_MAX_TILES = 144;
/** Tarlada işçi sınırı: her bu kadar karo için bir çiftçi. */
export const FIELD_TILES_PER_WORKER = 16;
/** Tarla maliyeti: her bu kadar karo için 1 kütük (çit ve sınır taşları). */
export const FIELD_TILES_PER_LOG = 16;

// ---------- Uyarılar ve tahminler (GDD 17.3, 18) ----------
/** Gıda bu kadar ayın altına inerse kritik uyarı (otomatik duraklatma). */
export const ALERT_FOOD_CRITICAL_MONTHS = 2;
/** Gıda bu kadar ayın altına inerse uyarı. */
export const ALERT_FOOD_LOW_MONTHS = 6;
/** Depo doluluğu bu oranı geçerse uyarı. */
export const ALERT_STORAGE_FULL = 0.95;
/** Ürün yığını kapasitesinin bu oranına gelince "ürün taşınmayı bekliyor" uyarısı (M11). */
export const ALERT_PILE_FULL = 0.9;
/** Bu kadar hasta olunca uyarı (salgın her zaman kritik). */
export const ALERT_SICK = 3;
/** Ortalama mutluluk bunun altına inerse uyarı. */
export const ALERT_UNHAPPY = 40;
/** Grafikler için tutulan aylık örnek sayısı (10 yıl). Daha eskisi yıllık örneklerde kalır. */
export const HISTORY_MONTHS = 120;

// ---------- Taş ve maden yatakları (M11 aşama 3, GDD 22.1) ----------
/**
 * Taş ocağı kayalığın, demir madeni demir damarının üstüne kurulur ve kaynağı o yataktan alır.
 * Yatak: binanın altındaki ve çevresinde `reach` karo içindeki kaya (ya da damar) karoları.
 * Her karonun taşı/cevheri sınırlıdır; tükenince ocak yeni bir yatağa taşınmalıdır.
 */
export const DEPOSIT = {
  /** Bir kaya karosundaki taş. */
  stonePerTile: 300,
  /** Bir damar karosundaki demir cevheri. */
  orePerTile: 200,
  /** Binanın kenarından kaç karo öteye kadar kazılır. */
  reach: 2,
  /** Taş ocağının altında en az bu kadar kaya karosu olmalı. */
  minRockTiles: 3,
  /** Madenin altında en az bu kadar damar karosu olmalı. */
  minOreTiles: 2,
} as const;

/** Bina kartındaki üretim geçmişinde tutulan ay sayısı (M11 aşama 6). */
export const OUTPUT_LOG_MONTHS = 12;

/** Tarla dışındaki yapılar arasında bırakılması gereken en az boş karo (GDD 23, 2026-12-12). */
export const BUILDING_GAP = 1;
/** Balıkçı iskelesinin uzun kenarında olması gereken en az su karosu (kıyı girintili olabilir). */
export const DOCK_SHORE_WATER = 2;
