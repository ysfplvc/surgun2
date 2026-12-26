import type { BuildingType } from '../data/buildings';
import type { CropId } from '../data/crops';
import type { Difficulty } from '../data/difficulty';
import type { DiseaseId } from '../data/society';
import type { AnimalId } from '../data/livestock';
import type { AchievementId } from '../data/progress';
import type { TechId } from '../data/tech';
import type { MerchantKind } from '../data/trade';
import type { WildAnimal } from '../data/wildlife';
import type { FoodGroup, MaterialId, ResourceId } from '../data/resources';
import type { YearType } from '../data/weather';
import type { RngState } from './rng';

/**
 * Oyunun tüm durumu.
 *
 * KURAL: Burada yalnızca düz veri bulunur (sayı, metin, dizi, düz nesne).
 * Nesne referansı, sınıf örneği, fonksiyon, Map/Set YOK. Varlıklar birbirine
 * kimlik numarasıyla bağlanır. Böylece durum doğrudan JSON'a yazılıp
 * okunabilir (kayıt sistemi, GDD Bölüm 20).
 */
export interface GameState {
  /** Kayıt biçimi sürümü (save/version.ts içindeki SAVE_VERSION). */
  saveVersion: number;
  seed: number;
  /** Haritanın bir kenarındaki karo sayısı (MAP_SIZES). Eski kayıtlarda yoksa normal (128). */
  mapSize?: number;
  difficulty: Difficulty;
  rng: RngState;
  /** Oyun başından beri geçen simülasyon adımı. Takvim buradan hesaplanır. */
  tick: number;
  /** Sonraki varlık kimliği (köylü, bina, hane...). */
  nextId: number;

  citizens: Citizen[];
  households: Household[];
  buildings: Building[];
  resources: Record<ResourceId, number>;
  /**
   * Yerleşim sürümü: bina, yol veya inşaat durumu değişince artar.
   * Yol ve mesafe önbellekleri buna bakarak yenilenir (durumun parçası değildir).
   */
  layoutVersion: number;
  /** Yol karoları (karo dizini, artan sırada). Su üstündekiler köprüdür. */
  roads: number[];
  /** Haritanın başlangıç ormanına göre değişiklikler (GDD 4). */
  trees: TreeState;
  /** Toplanabilir harita nesnelerinin durumu (M10 aşama 2). Eski kayıtta yok. */
  wild?: WildState;
  /** Taş ve maden yataklarından çıkarılan miktar: karo dizini → miktar (M11 aşama 3). Eski kayıtta yok. */
  deposits?: Record<string, number>;
  /** Oyuncunun topla / kes emirleri (M10 aşama 2). */
  orders?: GatherOrder[];
  /** Yabani hayvan ve balık sürüleri (M10 aşama 3). İlk ay başında kurulur. */
  wildlife?: WildlifeState;
  /** Yürünme izi ve patikalar (M10 aşama 4). Eski kayıtta yok. */
  paths?: PathState;

  weather: WeatherState;
  /** Son ~90 günde yenen gıdanın gruplara göre payı (çeşitlilik için). */
  diet: Record<FoodGroup, number>;
  /** Oyuncunun cevabını bekleyen kararlar (bayram, göçmen kafilesi). */
  decisions: Decision[];
  /** Köydeki tüccar (karakol varsa mevsimlik gelir). */
  merchant: Merchant | null;
  /** Takas doygunluğu: köyün yakın zamanda sattığı mal miktarı (fiyatı düşürür). */
  saturation: Partial<Record<ResourceId, number>>;
  /** Ticaret itibarı ve hacmi (M11 aşama 4). Eski kayıtta yok. */
  trade?: TradeState;
  /** Süreli köy etkileri ve olay zamanlayıcıları. */
  events: VillageEvents;
  /** İlerleme (M6): kademe, bilgi ve teknoloji, lord istekleri, başarımlar. */
  progress: ProgressState;
  stats: Stats;
  /** Grafikler için aylık ve yıllık örnekler (GDD 17.3, 18). */
  history: History;
  log: LogEntry[];
}

/**
 * Kesilen ve dikilen ağaçlar. Anahtar: karo dizini.
 *  - felled: kesildiği adım. Doğal olarak NATURAL_REGROWTH_YEARS aralığında (karoya göre) geri gelir; ilkbaharda orman komşu karolara yayılır (planted).
 *  - planted: fidanın dikildiği adım. SAPLING_YEARS sonra kesilebilir ağaç olur.
 */
export interface TreeState {
  felled: Record<number, number>;
  planted: Record<number, number>;
  /** Temizlenen karolar (2026-12-11): ağaç ve bitki bir daha çıkmaz. Eski kayıtta yok. */
  cleared?: Record<number, number>;
}

/**
 * Toplanabilir nesnelerin durumu (M10 aşama 2). Nesnelerin yeri tohumdan gelir (sim/wild.ts);
 * burada yalnızca toplanan miktar durur: karo dizini → bu mevsim (taşta: şimdiye dek) alınan.
 */
export interface WildState {
  /** Bitkilerden bu yıl toplanan (kışın sıfırlanır). */
  picked: Record<number, number>;
  /** Taş yığınlarından alınan (kalıcı; yığın bitince kaybolur). */
  stones: Record<number, number>;
  /** Emirle kesilmekte olan ağaçlardan alınan kütük. */
  cut: Record<number, number>;
  /** Üstündeki bina yıkılan karolar (yıkıldığı adım): bitki WILD_RETURN_YEARS sonra gelir. */
  gone?: Record<number, number>;
  /** Her değişiklikte artar (görüntü yenilensin diye). */
  rev: number;
}

/**
 * Patikalar (M10 aşama 4). `use`: bu ay yürünen kapı çiftleri (çift anahtarı → sefer);
 * ay başında rotalarına dağıtılıp `wear`'e eklenir. `on`: patika karoları. Seyrek tutulur.
 */
export interface PathState {
  use: Record<number, number>;
  wear: Record<number, number>;
  on: number[];
  /** Patikalar her değişince artar (yol maliyeti ve görüntü yenilensin). */
  rev: number;
}

/** Yabani hayvan sürüsü (M10 aşama 3): ormanda bir karoda, n hayvan (kesirli). */
export interface WildHerd {
  id: number;
  kind: WildAnimal;
  x: number;
  y: number;
  n: number;
}

/** Balık sürüsü (M10 aşama 3): bir su karosunda, n birim balık. */
export interface FishSchool {
  id: number;
  x: number;
  y: number;
  n: number;
}

export interface WildlifeState {
  herds: WildHerd[];
  fish: FishSchool[];
  /** Sürü kimlikleri (köylü ve bina kimliklerinden ayrı). */
  nextId: number;
}

/** Topla / kes emri: haritada bir dikdörtgen alan (M10 aşama 2). */
export interface GatherOrder {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Temizleme emri: kesilen ağaç ve toplanan bitki bir daha çıkmaz (2026-12-11). */
  clear?: boolean;
}

export type Gender = 'M' | 'F';

/** illness: yaşa bağlı doğal ölüm (yetişkin); disease: bulaşıcı hastalık (GDD 10). */
export type DeathCause = 'oldAge' | 'illness' | 'infant' | 'starvation' | 'cold' | 'childbirth' | 'disease';
export const DEATH_CAUSES: readonly DeathCause[] = ['oldAge', 'illness', 'infant', 'starvation', 'cold', 'childbirth', 'disease'];

export interface Citizen {
  id: number;
  firstName: string;
  familyName: string;
  gender: Gender;
  birthTick: number;
  householdId: number | null;
  /** [baba, anne, babanın babası, babanın annesi, annenin babası, annenin annesi]. Akraba evliliğini önlemek için. */
  ancestors: (number | null)[];
  spouseId: number | null;
  /** 0..100 */
  health: number;
  /** 0..100 */
  nourishment: number;
  /** Çalıştığı binanın kimliği. null = genel işçi (inşaat, taşıma) veya çalışmıyor. */
  jobBuildingId: number | null;
  /**
   * Oyuncu bu köylüyü bu işe kendisi seçti (M11 aşama 6): otomatik atama onu fazla
   * işçi olarak en son çıkarır, ay başı iş takasına sokmaz. İş bitince silinir.
   */
  pinned?: boolean;
  pregnancy: { conceivedTick: number; fatherId: number } | null;
  lastBirthTick: number | null;
  widowedTick: number | null;
  /** Son sağlık kaybının sebebi (sağlık sıfırlanırsa ölüm sebebi olarak kullanılır). */
  lastHarm: 'starvation' | 'cold' | 'disease' | null;
  /** Aletin kalan ömrü (çalışılan gün). 0 = aleti yok (GDD 7.6). */
  tool: number;
  /** Giysinin kalan ömrü (gün). 0 = giysisi yok. */
  clothes: number;
  /** 0..100 (GDD 11). Hedefe her gün biraz yaklaşır. */
  happiness: number;
  /** Anılar: yas (−) ya da düğün sevinci (+); her gün sıfıra yaklaşır. */
  memory: number;
  illness: Illness | null;
  /** Hastalıktan sonra bağışıklık: hastalık → bu tick'e kadar. */
  immunity: Partial<Record<DiseaseId, number>>;
  /** Okulda geçen gün (M6). */
  schooling: number;
  /** Bugün okulda mı (M11; günlük okul sistemi yazar). Okulda olmayan 5–9 yaş çocuk yardım eder. */
  inSchool?: boolean;
  /** Okuldan mezun mu? (Eğitimli yetişkin daha verimlidir, GDD 6.) */
  educated: boolean;
  /** Enerji 0–100 (M10, GDD 7.8): azalınca eve dinlenmeye gider. Eski kayıtta ve çocuklarda yok (= dolu). */
  energy?: number;
  /** Haritadaki yaşamı: nereye gidiyor, orada ne yapıyor (M9, GDD 7.7). Bebeklerde ve eski kayıtta yok. */
  agent?: Agent;
}

/** Köylünün gittiği yerin türü (köylü kartındaki "şu an" metni bundan kurulur). */
export type GoalKind = 'home' | 'work' | 'store' | 'site' | 'water' | 'square' | 'play' | 'hunt' | 'idle' | 'healer' | 'market' | 'school';
/** Elde ya da sırtta taşınan yük. */
export type Carry = 'log' | 'sack' | 'stone' | 'bucket' | 'basket' | 'bundle';
/** Varınca yapılan iş (aletli hareket). */
export type Act = 'chop' | 'hammer' | 'dig' | 'mine' | 'gather' | 'fish';

/** Haritada bir nokta: karo ve (varsa) ait olduğu bina. */
export interface AgentPoint {
  x: number;
  y: number;
  /** Bina kimliği (kapısı ya da çalışma yeri); null = açık arazi. */
  b: number | null;
}

/** Görev zincirinin bir ayağı: bir yere yürü, orada kal. */
export interface AgentLeg {
  festivalSlot?: number;
  plot?: number;
  fieldTask?: 'sow' | 'cut' | 'tend';
  kind: GoalKind;
  to: AgentPoint;
  /** Varınca kalma süresi (tick). */
  stay: number;
  /** Varınca binaya girip görünmez olur mu. */
  hide: boolean;
  carry: Carry | null;
  act: Act | null;
  /**
   * Varınca yapılan iş (M9 aşama 2–3): şantiye malzemesini depodan al (pickup), elindeki
   * yükü bırak (deliver: şantiyeye, depoya ya da atölyeye), iş yerindeki ürün yığınını al
   * (collect) ya da atölye girdisini depodan çek (fetch).
   */
  effect?: 'pickup' | 'deliver' | 'collect' | 'fetch' | 'heal' | 'buy' | 'harvest' | null;
  /** Topla / kes emrinde işlenecek karo (M10 aşama 2). */
  tile?: number;
  /** Alınacak kaynak ve götürüleceği bina (pickup / fetch / collect). */
  res?: ResourceId;
  target?: number;
  /** Kiler seferi (M9 aşama 4): yükün götürüleceği hane. */
  hh?: number;
  /** Adı gösterilecek bina (iş yeri, şantiye). */
  place: number | null;
}

export interface Agent {
  /** Yola çıktığı nokta. */
  from: AgentPoint;
  /** Şu anki ayak (yürünen ya da varılıp kalınan). */
  leg: AgentLeg | null;
  /** Yola çıkış ve varış tick'i; varıştan sonra `until`'e kadar kalır. */
  depart: number;
  arrive: number;
  until: number;
  /** Sıradaki ayaklar. */
  queue: AgentLeg[];
  /** Kaçıncı ayak (deterministik rastgelelik ve ev/iş sırası için). */
  n: number;
  /**
   * Elde taşınan yük ve götürüldüğü bina (şantiye, depo ya da atölye). Şantiye yükü taşıyıcı
   * ölürse şantiyenin ayrılmış payına döner; öteki yükler stoğa döner (storage.returnLoad).
   */
  load?: { res: ResourceId; n: number; to: number; from?: number; hh?: number; /** Tarlada alındığı sepetin karosu. */ tile?: number } | null;
  /** Çalışma verimi (gün başında yazılır; iş yerinde ya da şantiyede geçen her tick bu kadar emek sayılır). */
  eff?: number;
}

export interface Illness {
  disease: DiseaseId;
  /** Kalan gün. */
  days: number;
  /** Bugün şifacı baktı mı? (hizmet sistemi her gün belirler) */
  treated: boolean;
  /** Hasta şifacı kulübesine gidip muayene oldu mu? Bakım ancak bundan sonra başlar (M9). */
  visited?: boolean;
}

export interface Household {
  id: number;
  familyName: string;
  /** Oturduğu konut binası. null = açıkta (zor başlangıç). */
  homeId: number | null;
  /** Evdeki kiler: yiyecek ve yakacak (M9 aşama 4). Ev halkı depodan taşır. */
  pantry?: Partial<Record<ResourceId, number>>;
  /** Dün kileri yetmeyip depodan karşılanan (0..1; mutluluk ve kart için). */
  shortfall?: number;
}

export interface Building {
  id: number;
  type: BuildingType;
  /** Sol üst karo (harita koordinatı). */
  x: number;
  y: number;
  /** 0 = tanımdaki gibi, 1 = 90° döndürülmüş (genişlik ve derinlik yer değiştirir). */
  rot: 0 | 1;
  /** Döndürülmemiş boyut (karo). Çoğu bina için tanımdaki boyut; tarlayı oyuncu çizer. */
  w: number;
  h: number;
  /**
   * Modüler tarlanın karoları (harita karo dizinleri, artan sırada; M11 aşama 3). x/y/w/h bu
   * karoların çevreleyen dikdörtgenidir. Yoksa dikdörtgenin tamamı.
   */
  mask?: number[];
  /** Av / balık stoğu (kapasiteye oranı, 0..1). Diğer binalarda 0. */
  stock: number;
  /** Oduncunun şu an kestiği karo ve o karodan çıkan kütük. */
  cut: { tile: number; logs: number } | null;
  /**
   * Çevredeki olgun ağaçlı karo sayısı (toplayıcı ve avcı için). Ay başında
   * güncellenir; -1 = henüz sayılmadı. Durumda tutulur ki kayıttan sonra da aynı olsun.
   */
  nearTrees: number;
  /** İnşaat bitti mi? */
  complete: boolean;
  /** Tamamlanan inşaat işi (işçi-günü). */
  buildProgress: number;
  /** Oyuncunun istediği işçi sayısı (Banished tarzı atama). */
  desiredWorkers: number;
  field: FieldState | null;
  /** Yangın: 0 = yanmıyor, aksi hâlde kaç gündür yanıyor (GDD 16). */
  burning: number;
  /** Otlaktaki sürü (M6). Diğer binalarda null. */
  herd: Herd | null;
  /** Süren yükseltme (ahşap ev → taş ev). Bina yükseltilirken de kullanılır. */
  upgrade: { to: BuildingType; progress: number } | null;
  /**
   * Şantiyeye taşınmış malzeme (inşaat ya da yükseltme sürerken; M9 aşama 2). Malzeme
   * yerleştirmede stoktan ayrılır; köylüler taşıdıkça buraya geçer. Yoksa (eski kayıt)
   * ilerlemeyle orantılı sayılır.
   */
  delivered?: Partial<Record<MaterialId, number>>;
  /** Bugün iş başında (ya da şantiyede) geçen, verimle tartılmış köylü-tick'i (M9 aşama 3). */
  shift?: number;
  /** Binanın emeği: günlük bulunmanın kayan ortalaması (işçi-günü). */
  duty?: number;
  /** İş yerinde biriken, depoya taşınmayı bekleyen ürün. */
  pile?: Partial<Record<ResourceId, number>>;
  /** Tarlada `pile`'daki ürünün durduğu yerler (sim/heaps.ts). Eski kayıtta yoktur. */
  heaps?: FieldHeap[];
  /** Bu ay üretilen (yığına konan) mal (M11 aşama 6; bina kartı). */
  made?: Partial<Record<ResourceId, number>>;
  /** Son 12 ayın üretimi, eskiden yeniye (ay başında `made` buraya geçer). */
  madeLog?: Partial<Record<ResourceId, number>>[];
  /** Atölyeye depodan getirilmiş, işlenmeyi bekleyen girdi. */
  input?: Partial<Record<ResourceId, number>>;
  /** Deponun kendi envanteri. Toplamı GameState.resources'tır (storage.syncStores). */
  inv?: Partial<Record<ResourceId, number>>;
  /** Pazar tezgâhı (M10): pazarcının depodan getirdiği yiyecek, yakacak, giysi ve alet. Köy stoğunun dışındadır (kiler gibi). */
  stall?: Partial<Record<ResourceId, number>>;
}

export interface Herd {
  kind: AnimalId;
  /** Otlaktaki hayvanlar tek tek (2026-12-11). */
  animals: FarmAnimal[];
}

export interface FarmAnimal {
  id: number;
  /** Doğduğu tick (tüccardan alınan erişkin için geriye tarihli). */
  born: number;
  female: boolean;
}

export type FieldStage = 'fallow' | 'growing' | 'ripe';

/** Tarlada biçildiği yerde biriken ürün. */
export interface FieldHeap {
  /** Durduğu karo (dizin). */
  tile: number;
  res: ResourceId;
  n: number;
  /** Birikmenin başladığı bölüm ve bölüm içindeki karo sırası. */
  plot: number;
  from: number;
  /** Bir yük doldu (ya da bölüm bitti): sepet taşınmayı bekliyor. */
  full?: boolean;
}

export interface FieldState {
  crop: CropId;
  stage: FieldStage;
  /** Bu yıl ekilen karo sayısı (kesirli olabilir). */
  sownTiles: number;
  /** Bu yıl hasat edilen karo sayısı. */
  harvestedTiles: number;
  /** Her 16 karoluk bölümde biten iş. Eski kayıtlarda toplamdan türetilir. */
  sownByPlot?: number[];
  cutByPlot?: number[];
  /** Hasattan sonra anızı kalan karo sayısı (bölüm başına); yeni ekimde silinir. Yalnız ekilmiş yerde anız olur. */
  stubble?: number[];
  /** Eski kayıtta eylülde başlamış sebze hasadı o yıl tamamlanabilir. */
  legacyAutumn?: boolean;
  /** Toprağın durumu (0,5..1): aynı ürün üst üste ekilirse düşer, münavebe ve nadas toparlar. */
  soil: number;
  /** Geçen yıl ekilen ürün (münavebe için). null = nadas. */
  lastCrop: CropId | null;
}

export interface WeatherState {
  yearType: YearType;
  /** Bu yılın hasat çarpanı (yıl karakteri × rastgele sapma). */
  cropMultiplier: number;
  harshWinter: boolean;
  /** Sert kış duyuruldu mu? (Duyurulmadan önce oyuncu bilmez.) */
  winterForecastDone: boolean;
}

export interface Stats {
  births: number;
  marriages: number;
  deaths: Record<DeathCause, number>;
  /** Ölüm yaşlarının toplamı ve 16 yaşını görenlerin sayısı (ortalama ömür hesabı). */
  adultDeathAgeSum: number;
  adultDeaths: number;
  /** Bozularak kaybedilen gıda. */
  foodSpoiled: number;
  /** Tarlada çürüyen ya da ekilemeyen için kaybedilen hasat. */
  cropsLost: number;
  /** Depo dolu olduğu için üretilemeyen mal (birim). */
  storageBlocked: number;
  /** Kullanılan alet ve giysi sayısı. */
  toolsUsed: number;
  clothesUsed: number;
  /** M5 sayaçları. */
  illnesses: number;
  migrants: number;
  leavers: number;
  fires: number;
  buildingsBurned: number;
  trades: number;
  festivals: number;
}

export type FestivalKind = 'harvest' | 'midwinter';
export type FeastSize = 'small' | 'normal' | 'grand';
export interface VillageEvents {
  feast?: { kind: FestivalKind; size: FeastSize; until: number; guests: number[]; joy: number };
  traditions?: Partial<Record<FestivalKind, { year: number; streak: number; count: number }>>;
  /** Bayram neşesi / kutlanmayan bayramın burukluğu bu tick'e kadar sürer. */
  festivalUntil: number;
  festivalSkippedUntil: number;
  /** Son göçmen kafilesinin geldiği (ya da reddedildiği) tick. */
  lastMigrationTick: number;
}

export interface MigrantPerson {
  firstName: string;
  gender: Gender;
  age: number;
}

export interface MigrantFamily {
  familyName: string;
  /** İlk ikisi (varsa) evli çift, gerisi çocukları. */
  members: MigrantPerson[];
  /** Aile çift ise true. */
  couple: boolean;
}

export type Decision =
  | { id: number; kind: 'festival'; festival: FestivalKind; expiresTick: number; food: number; beer: number }
  | { id: number; kind: 'migrants'; expiresTick: number; families: MigrantFamily[]; plague: boolean }
  | { id: number; kind: 'lord'; expiresTick: number; options: LordRequest[] };

/** Lordun bir isteği (GDD 14.1). */
export type LordRequest =
  | { kind: 'deliver'; resource: ResourceId; amount: number; delivered: number; deadlineTick: number; reward: number }
  | { kind: 'build'; building: BuildingType; deadlineTick: number; reward: number };

export interface ProgressState {
  /** 0 = sürgün kampı, 1 = köy, 2 = kasaba. */
  tier: number;
  /** Harcanmamış bilgi puanı. */
  knowledge: number;
  /** Oyun boyunca üretilen toplam bilgi. */
  knowledgeTotal: number;
  techs: TechId[];
  /** Lordun iyilik puanı. */
  favor: number;
  townRights: boolean;
  /** Bu yılın kabul edilmiş isteği. */
  request: LordRequest | null;
  requestsDone: number;
  requestsFailed: number;
  /** Ardışık ihmal sayısı (sonraki isteği ağırlaştırır). */
  neglect: number;
  /** Tüccar indirimi bu tick'e kadar sürer. */
  discountUntil: number;
  /** Kazanılan başarımlar ve kazanıldıkları tick. */
  achievements: Partial<Record<AchievementId, number>>;
}

export interface TradeState {
  /** Alışveriş itibarı (0..REPUTATION.tradeMax); her ay biraz söner. */
  rep: number;
  /** Oyun boyunca takasların toplam değeri. */
  volume: number;
  /** İthal edilen ve satılan mal miktarı (denge raporu ve ekonomi paneli için). */
  imported: Partial<Record<ResourceId, number>>;
  exported: Partial<Record<ResourceId, number>>;
}

export interface Merchant {
  kind: MerchantKind;
  leavesTick: number;
  stock: Partial<Record<ResourceId, number>>;
  /** Getirdiği hayvanlar (2026-12-11; eski kayıtta yok). */
  animals?: Partial<Record<AnimalId, number>>;
  /** Salgın taşıyor mu? (Varışta duyurulur; takas yapılırsa bulaşabilir.) */
  plague: boolean;
}

/** Bir anın özeti (grafikler). Doğum ve ölüm oyun başından beri toplamdır. */
export interface HistorySample {
  tick: number;
  population: number;
  children: number;
  elders: number;
  food: number;
  firewood: number;
  logs: number;
  stone: number;
  tools: number;
  clothes: number;
  health: number;
  /** Ortalama mutluluk (M5; eski kayıtlarda yok). */
  happiness?: number;
  births: number;
  deaths: number;
}

export interface History {
  /** Ay başı örnekleri (son HISTORY_MONTHS ay). */
  monthly: HistorySample[];
  /** Yıl başı örnekleri (oyunun tamamı). */
  yearly: HistorySample[];
}

export interface LogEntry {
  tick: number;
  key: string;
  params?: Record<string, string | number>;
  severity: 'info' | 'good' | 'warn' | 'bad';
}

export type Speed = 0 | 1 | 2 | 4 | 8 | 16;
export const SPEEDS: readonly Speed[] = [0, 1, 2, 4, 8, 16];
/** Deneme hızları: arayüzde tek düğmede dönüşümlü (telefonda yer dar). */
export const FAST_SPEEDS: readonly Speed[] = [8, 16];
