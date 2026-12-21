/**
 * M5 "hayatın dokusu" sabitleri: hastalık, mutluluk, din ve bayramlar, göç,
 * yangın ve gezgin olaylar (GDD 5.6, 10, 11, 16).
 */

// ---------- Hastalık (GDD 10) ----------
export type DiseaseId = 'cough' | 'dysentery' | 'plague';
export const DISEASE_IDS: readonly DiseaseId[] = ['cough', 'dysentery', 'plague'];

export interface DiseaseDef {
  nameKey: string;
  /** Hastalığın süresi (gün). */
  days: number;
  /** Günlük sağlık kaybı (tedavisiz). Bebek ve yaşlıda VULNERABLE_MULTIPLIER ile artar. */
  healthLoss: number;
  /** Hastanın verimi (0 = çalışamaz). */
  efficiency: number;
  /** Aynı evdeki her hasta için günlük bulaşma olasılığı. */
  householdSpread: number;
  /** Aynı iş yerindeki her hasta için günlük bulaşma olasılığı. */
  workSpread: number;
  /** Hastalıktan sonra bu kadar yıl bağışıklık. */
  immunityYears: number;
}

export const DISEASES: Record<DiseaseId, DiseaseDef> = {
  // Kış öksürüğü: sık, hafif; bebek ve yaşlı için tehlikeli.
  cough: { nameKey: 'disease.cough', days: 18, healthLoss: 0.5, efficiency: 0.7, householdSpread: 0.04, workSpread: 0.01, immunityYears: 1 },
  // İshal: kuyu yoksa ve evler kalabalıksa.
  dysentery: { nameKey: 'disease.dysentery', days: 14, healthLoss: 1.3, efficiency: 0.4, householdSpread: 0.05, workSpread: 0.005, immunityYears: 2 },
  // Salgın: nadir, ağır; yalnızca tüccar ve göçmenlerle gelir.
  plague: { nameKey: 'disease.plague', days: 24, healthLoss: 3.2, efficiency: 0, householdSpread: 0.09, workSpread: 0.03, immunityYears: 30 },
};

/** Soğuk aylarda kişi başı aylık öksürük olasılığı (ayın soğukluğuyla çarpılır). */
export const COUGH_MONTHLY_CHANCE = 0.03;
/** Kuyusuz evde, hane başı aylık ishal olasılığı. Kalabalık evde artar. */
export const DYSENTERY_MONTHLY_CHANCE = 0.025;
/** Kuyunun ishal riskini çarpanı. */
export const WELL_DYSENTERY_FACTOR = 0.15;
/** Köy bu nüfusun altındaysa ishal çıkmaz (su kirliliği yok). */
export const DYSENTERY_MIN_POPULATION = 25;
/** Köyde salgın varken evler arası (rastgele temas) günlük bulaşma olasılığı, hasta başına. */
export const PLAGUE_VILLAGE_SPREAD = 0.002;

/** Bir şifacının günde bakabildiği hasta. */
export const HEALER_PATIENTS_PER_DAY = 8;
/** Tedavi edilen hasta başına günlük şifalı bitki. */
export const HERBS_PER_PATIENT_DAY = 0.1;
/** Tedavide sağlık kaybı çarpanı ve iyileşme hızı (gün yerine bu kadar gün sayılır). */
export const TREATED_HEALTH_LOSS = 0.35;
export const TREATED_RECOVERY_SPEED = 1.6;

// ---------- Mutluluk (GDD 11) ----------
/** Kimse bir şey istemezse mutluluk buraya yerleşir. */
export const HAPPINESS_BASE = 55;
/** Mutluluk hedefe günde bu kadar yaklaşır. */
export const HAPPINESS_DAILY_STEP = 1.5;

export const HAPPINESS = {
  dietPoor: -10,
  dietRich: 6,
  hungry: -20,
  homeless: -20,
  tent: -6,
  crowded: -5,
  cold: -10,
  /** Evin kileri boş (M9 aşama 4): eksiğin oranıyla (tamamen boşsa bu kadar). */
  emptyPantry: -8,
  sick: -10,
  /** Sağlık 70'in altında her 10 puan için. */
  lowHealthPer10: -3,
  chapel: 8,
  /** Nüfus CHAPEL_EXPECTED_POPULATION'u geçtiği hâlde şapel yoksa. */
  noChapel: -4,
  tavern: 8,
  longWalk: -5,
  festival: 12,
  festivalSkipped: -6,
  // M6
  /** 4 gıda grubu (süt/yumurta dahil): dietRich yerine. */
  dietFeast: 10,
  stoneHouse: 6,
  market: 5,
  /** Kilise, şapelin üstüne. */
  church: 4,
  bath: 5,
  /** Evi kuyunun yarıçapında: "Suya Erişim". */
  well: 5,
} as const;

/** 4 gıda grubuyla beslenmenin sağlık kazancı çarpanı (3 gruba göre). */
export const FOUR_GROUP_HEALTH_FACTOR = 1.5;

/** Bu nüfustan sonra köylüler bir şapel bekler. */
export const CHAPEL_EXPECTED_POPULATION = 40;
/** İşe yürüme verimi bunun altındaysa "uzun yürüme" cezası. */
export const LONG_WALK_FACTOR = 0.65;

/** Mutluluğun etkileri: verim ±%15, doğurganlık. */
export const HAPPINESS_EFFICIENCY_RANGE = 0.3;
export const HAPPINESS_FERTILITY_MIN = 0.6;
export const HAPPINESS_FERTILITY_RANGE = 0.5;

/** Anılar (yas, düğün sevinci): günde bu kadar sıfıra yaklaşır. Mezarlık yası hızlandırır. */
export const MEMORY_DECAY_PER_DAY = 0.09;
export const CEMETERY_GRIEF_DECAY = 2;
/** Yakın ölümü: eş / çocuk ve diğer akrabalar için yas. Rahip cenazeyi kaldırırsa azalır. */
export const GRIEF_CLOSE = -30;
export const GRIEF_RELATIVE = -15;
export const FUNERAL_GRIEF_FACTOR = 0.7;
/** Rahipli düğün sevinci. */
export const WEDDING_JOY = 12;

// ---------- Meyhane ----------
/** Meyhanenin hizmet verdiği kişi başı günlük bira. */
export const BEER_PER_PERSON_DAY = 0.03;

// ---------- Bayramlar (GDD 11.1) ----------
/** Bayram ayları: 6 = Eylül (hasat bayramı), 10 = Ocak (kış ortası). */
export const FESTIVAL_MONTHS: readonly number[] = [6, 10];
/** Kutlama maliyeti: kişi başı gıda (doyuruculuk birimi) ve varsa bira. */
export const FESTIVAL_FOOD_PER_PERSON = 4;
export const FESTIVAL_BEER_PER_PERSON = 1;
/** Bayram neşesi ve kutlanmayan bayramın burukluğu (gün). */
export const FESTIVAL_DAYS = 60;
export const FESTIVAL_SKIPPED_DAYS = 30;

// ---------- Kararlar ----------
/** Oyuncu bu kadar gün içinde karar vermezse varsayılan seçenek uygulanır. */
export const DECISION_DAYS = 20;

// ---------- Göç (GDD 5.6) ----------
/** Göçmen kafilesi gelebilecek aylar (Nisan–Ağustos) ve aylık olasılık. */
export const MIGRATION_MONTHS: readonly number[] = [1, 2, 3, 4, 5];
export const MIGRATION_MONTHLY_CHANCE = 0.12;
/** Ortalama mutluluk bunun altındaysa göçmen gelmez. */
export const MIGRATION_MIN_HAPPINESS = 45;
/** İki kafile arası en az yıl. */
export const MIGRATION_MIN_GAP_YEARS = 2;
/** Kafile 1–3 aile, ailede 2–5 kişi. */
export const MIGRANT_FAMILIES_MIN = 1;
export const MIGRANT_FAMILIES_MAX = 3;
/** Kafilede salgın taşıyan biri olma olasılığı. */
export const MIGRANT_PLAGUE_CHANCE = 0.12;
/** Göçmen kişi başı yanında getirdiği gıda. */
export const MIGRANT_FOOD = 20;

/** Mutluluğu bunun altındaki genç bekârlar köyü terk edebilir (aylık olasılık). */
export const LEAVE_HAPPINESS = 20;
export const LEAVE_MONTHLY_CHANCE = 0.08;

// ---------- Yangın (GDD 16) ----------
/** Ahşap binanın günlük tutuşma olasılığı (komşu ahşap bina başına artar, kışın ocaklar yandığı için daha yüksek). */
export const FIRE_DAILY_CHANCE = 0.000004;
export const FIRE_NEIGHBOR_FACTOR = 0.25;
export const FIRE_NEIGHBOR_DISTANCE = 2;
export const FIRE_WINTER_FACTOR = 2;
/** Yanan bina bu kadar gün sonra çöker. */
export const FIRE_BURN_DAYS = 4;
/** Günlük söndürme olasılığı: kuyu yarıçapındaysa / değilse (kovalarla). */
export const FIRE_PUT_OUT_WELL = 0.5;
export const FIRE_PUT_OUT_BUCKETS = 0.25;
/** Yanan binadan komşuya sıçrama (günlük, komşu başına). */
export const FIRE_SPREAD_CHANCE = 0.06;

// ---------- Gezgin keşiş (GDD 16) ----------
export const MONK_YEARLY_CHANCE = 0.08;
export const MONK_HERBS = 15;
export const MONK_JOY = 6;
