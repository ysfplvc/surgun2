/**
 * Nüfus, sağlık ve ihtiyaç sabitleri (GDD Bölüm 5, 8, 9, 10).
 * Denge ayarı burada yapılır; sistem kodunda sayı gömülü olmaz.
 */

// ---------- Yaş evreleri (GDD 5.2) ----------
/** Okul çağı ve çocuk yardımı başlar (5–9). */
export const AGE_CHILD = 5;
/** Gençlik (10–14): mesleğe atanabilir, YOUTH_EFFICIENCY ile çalışır, evlenmez. */
export const AGE_WORK = 10;
/** Tam verim ve evlilik yaşı. */
export const AGE_ADULT = 15;
export const AGE_ELDER = 55;
export const AGE_RETIRE = 65;

/** Yaşa göre tüketim çarpanı (yetişkin = 1). */
export function consumptionFactor(age: number): number {
  if (age < AGE_CHILD) return 0.4;
  if (age < AGE_WORK) return 0.6;
  if (age < AGE_ADULT) return 0.8;
  if (age < AGE_ELDER) return 1;
  return 0.8;
}

// ---------- İhtiyaçlar (GDD 8, 9) ----------
/** Yetişkinin aylık gıda tüketimi. */
export const FOOD_PER_ADULT_PER_MONTH = 10;
/** Ahşap evin, soğuk katsayısı 1 olan bir ayda yaktığı yakacak. */
export const FIREWOOD_PER_HOUSE_PER_COLD_MONTH = 12;
export const HARSH_WINTER_FIREWOOD_MULTIPLIER = 1.5;
/**
 * Yakacak bitince köylüler kütüğü doğrudan yakar: 1 kütük = bu kadar yakacak.
 * (Kesme yerinde 1 kütük 3 yakacak eder; doğrudan yakmak israftır ama donmaktan iyidir.)
 */
export const RAW_LOG_HEAT_VALUE = 1;

/** Beslenme çeşitliliği: son ~90 günün yeme oranları izlenir. */
export const DIET_MEMORY_DAYS = 90;
/** Bir gıda grubunun "çeşitliliğe sayılması" için gereken asgari pay. */
export const DIET_GROUP_MIN_SHARE = 0.15;

// ---------- Tokluk ve sağlık (GDD 5.5, 10) ----------
/** Tam beslenen köylünün günlük tokluk artışı. */
export const NOURISHMENT_GAIN_PER_DAY = 10;
/** Hiç yemek bulamayan köylünün günlük tokluk kaybı (yarım porsiyon yarısı kadar). */
export const NOURISHMENT_LOSS_PER_DAY = 8;
/** Tokluk bunun altındaysa sağlık düşer. */
export const STARVING_THRESHOLD = 25;
/** Tokluk 0 iken günlük sağlık kaybı (eşiğe doğru doğrusal azalır). */
export const STARVATION_HEALTH_LOSS_PER_DAY = 4;
/** Yakacaksız evde, soğuk katsayısı 1 iken günlük sağlık kaybı. */
export const COLD_HEALTH_LOSS_PER_DAY = 1.2;
/** Bebek (<5) ve yaşlılar (60+) soğuk ve açlıktan daha çok etkilenir. */
export const VULNERABLE_MULTIPLIER = 1.5;
/** İyi koşullarda günlük sağlık toparlanması. */
export const HEALTH_RECOVERY_PER_DAY = 0.25;
/** Tek gıda grubuyla beslenmenin günlük sağlık cezası. */
export const MONOTONOUS_DIET_PENALTY_PER_DAY = 0.15;
/** Üç gıda grubuyla beslenmenin ek günlük toparlanması. */
export const VARIED_DIET_BONUS_PER_DAY = 0.1;

// ---------- Ölüm (GDD 5.5) ----------
/**
 * Gompertz eğrisi: yıllık risk = A · e^(B · yaş). 40 yaşta ~%0,8, 60'ta ~%4,5, 70'te ~%11, 80'de ~%27.
 * İdeal koşullarda 16 yaşını gören ortalama ~61 yaşında ölür (GDD 5.5 hedefi: 60–65).
 */
export const GOMPERTZ_A = 0.0002;
export const GOMPERTZ_B = 0.09;
/** Yaştan bağımsız taban risk (kaza, bilinmeyen sebepler). */
export const BACKGROUND_ANNUAL_RISK = 0.001;
/** 0–4 yaş yıllık ölüm riski (sağlık çarpanından önce). */
export const INFANT_ANNUAL_RISK = 0.03;
/** 5–14 yaş yıllık ölüm riski. */
export const CHILD_ANNUAL_RISK = 0.005;
/** Sağlık çarpanı: risk × (1 + K · ((100 − sağlık)/100)²). Sağlık 0 → ×4. */
export const HEALTH_RISK_K = 3;

export function baseAnnualMortality(age: number): number {
  if (age < AGE_CHILD) return INFANT_ANNUAL_RISK;
  if (age < 15) return CHILD_ANNUAL_RISK;
  return Math.min(0.95, BACKGROUND_ANNUAL_RISK + GOMPERTZ_A * Math.exp(GOMPERTZ_B * age));
}

// ---------- Evlilik (GDD 5.3) ----------
export const MARRIAGE_MIN_AGE = 15;
export const MARRIAGE_MAX_AGE_GAP = 12;
export const WIDOW_MOURNING_YEARS = 1;
/** Boş ev ve uygun çift varken bir ayda evlenme olasılığı. */
export const MARRIAGE_MONTHLY_CHANCE = 0.5;

// ---------- Doğum (GDD 5.4) ----------
export const FERTILE_MIN_AGE = 18;
export const FERTILE_MAX_AGE = 44;
/**
 * Gebe kalmaya uygun evli bir kadının yıllık gebe kalma olasılığı (çarpanlardan önce).
 * Ortalama bekleme ~14 ay → doğum aralığı ~2,5–3 yıl (tarihsel doğal doğurganlık).
 */
export const BASE_ANNUAL_CONCEPTION = 0.6;
export const PREGNANCY_MONTHS = 9;
/** İki DOĞUM arası asgari süre (emzirme dahil). Gebelik süresini içerir. */
export const MIN_MONTHS_BETWEEN_BIRTHS = 18;
export const MATERNAL_DEATH_RISK = 0.015;
export const STILLBIRTH_RISK = 0.05;

/** Kadının yaşına göre doğurganlık çarpanı. */
export function fertilityAgeFactor(age: number): number {
  if (age < FERTILE_MIN_AGE || age > FERTILE_MAX_AGE) return 0;
  if (age <= 35) return 1;
  if (age <= 42) return 1 - ((age - 35) / 7) * 0.7; // 1 → 0,3
  return 0.1;
}

/** Ev doluluğuna göre doğurganlık çarpanı (kapasite dolunca neredeyse sıfır). */
export function crowdingFactor(occupants: number, capacity: number): number {
  if (occupants >= capacity) return 0.05;
  const r = occupants / capacity;
  return 1 - r * r * r * 0.8;
}

// ---------- Verim (GDD 6) ----------
/** Genç (10–14) köylünün verimi. */
export const YOUTH_EFFICIENCY = 0.7;
/**
 * Okulda olmayan çocuk (5–9) genel işçi gibi hafif işlerde yardım eder (M11): verimi ve
 * taşıdığı yük (el arabası yok) bu oranlardadır; alet gerekmez.
 */
export const CHILD_HELP = { efficiency: 0.3, load: 0.5 } as const;
export const ELDER_EFFICIENCY_LOSS_PER_YEAR = 0.03;
export const ELDER_MIN_EFFICIENCY = 0.4;
/** Gebeliğin son iki ayında verim. */
export const LATE_PREGNANCY_EFFICIENCY = 0.5;
export const HUNGRY_EFFICIENCY = 0.6;
