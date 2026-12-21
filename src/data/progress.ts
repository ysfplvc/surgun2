import type { BuildingType } from './buildings';
import type { ResourceId } from './resources';

/**
 * M6 "ilerleme" sabitleri (GDD 14): kademeler, bilgi, eğitim, lord istekleri,
 * iyilik puanı, vergi, başarımlar ve yeni hizmet binaları.
 */

// ---------- Kademeler (GDD 12, 14) ----------
export type Tier = 0 | 1 | 2;
export const TIER_KEYS: readonly string[] = ['tier.camp', 'tier.village', 'tier.town'];

export interface TierRequirement {
  population: number;
  /** En az bu kadar ev (çadır sayılmaz). */
  houses: number;
  /** Ortalama mutluluk. */
  happiness: number;
  /** Köyde bulunması gereken (bitmiş) binalar. Liste içindeki diziler "biri yeter" demektir. */
  buildings: (BuildingType | BuildingType[])[];
  /** Lorddan kasaba hakları alınmış olmalı. */
  townRights: boolean;
}
// Kademe 1 nüfus eşiği düşük tutulur: alet, giysi ve şifacı zinciri kademe 1'de açılır;
// küçük kalan bir köy bunlara erişemezse ölüm sarmalına girer (M6 denge koşusu).
/** İndeks: ulaşılacak kademe (1 = köy, 2 = kasaba). */
export const TIER_REQUIREMENTS: Record<1 | 2, TierRequirement> = {
  1: { population: 15, houses: 5, happiness: 45, buildings: ['field'], townRights: false },
  2: {
    population: 90,
    houses: 15,
    happiness: 55,
    buildings: [['chapel', 'church'], 'school', 'market', 'granary', 'trading_post'],
    townRights: true,
  },
};

// ---------- Bilgi (GDD 14) ----------
/** Tam verimli bir işçinin günde ürettiği bilgi puanı. */
export const KNOWLEDGE_PER_DAY: Partial<Record<BuildingType, number>> = {
  chapel: 0.02,
  church: 0.04,
  school: 0.05,
  monastery: 0.15,
};

// ---------- Eğitim (GDD 6) ----------
/** Okula giden yaş aralığı: 5'ten gençlik yaşına (AGE_WORK) kadar. */
export const SCHOOL_MIN_AGE = 5;
/**
 * Okul dönemi (kullanıcı kararı, 2026-12-11): 1 Kasım – 30 Nisan arası her gün okul, Mayıs–Ekim
 * tatil. Ay sırası takvimdeki gibi (0 = Mart): Kasım 8 … Nisan 1. Yılda ~180 okul günü.
 */
export const SCHOOL_TERM_MONTHS: readonly number[] = [8, 9, 10, 11, 0, 1];
/** Okulun açıldığı ay (tatilde kartta gösterilir). */
export const SCHOOL_TERM_START = 8;
/** Mezuniyet için gereken okul günü (~4 yıl; 5–9 yaşa sığar). */
export const SCHOOL_DAYS_TO_GRADUATE = 720;
/** Eğitimli yetişkinin verim çarpanı (GDD 6: okul mezunu daha verimli). */
export const EDUCATED_EFFICIENCY = 1.2;

// ---------- İnşaatçı, pazar, hamam ----------
/** İnşaatçının emeği genel işçininkinin bu katı sayılır. */
export const BUILDER_EFFICIENCY = 1.5;
/** Hamamın yakınındaki evlerde hastalık olasılığı çarpanı. */
export const BATH_DISEASE_FACTOR = 0.6;
/** Çalışan bir hamamın günlük yakacağı. */
export const BATH_FIREWOOD_PER_DAY = 0.6;

// ---------- Ev yükseltme (GDD 14) ----------
/** Yükseltmede inşaat işi, yeni binanın işinin bu oranı kadardır. */
export const UPGRADE_WORK_FACTOR = 0.6;

// ---------- Lord istekleri ve iyilik puanı (GDD 14.1) ----------
/** İstek ayı (Mart) ve son teslim (Aralık başı = sonbahar sonu). 0 = Mart. */
export const LORD_REQUEST_MONTH = 0;
export const LORD_DEADLINE_MONTH = 9;
/** İstek seçim kararının süresi dolarsa ilk seçenek kabul edilmiş sayılır. */
export const LORD_CHOICE_DAYS = 30;

export interface DeliveryRequest {
  resource: ResourceId;
  /** Kişi başı istenen miktar. */
  perPerson: number;
  /** En az miktar. */
  min: number;
  /** İsteğin çıkabileceği en düşük kademe. */
  tier: number;
}

/** Teslim istekleri: köy o malı üretiyorsa (ya da stoğu varsa) seçeneklere girer. */
export const LORD_DELIVERIES: readonly DeliveryRequest[] = [
  { resource: 'wheat', perPerson: 4, min: 80, tier: 1 },
  { resource: 'logs', perPerson: 3, min: 60, tier: 1 },
  { resource: 'stone', perPerson: 1.5, min: 30, tier: 1 },
  { resource: 'firewood', perPerson: 3, min: 60, tier: 1 },
  { resource: 'tools', perPerson: 0.12, min: 4, tier: 1 },
  { resource: 'clothes', perPerson: 0.12, min: 4, tier: 1 },
  { resource: 'bread', perPerson: 2, min: 40, tier: 1 },
  { resource: 'beer', perPerson: 1, min: 20, tier: 1 },
  { resource: 'wool', perPerson: 0.25, min: 6, tier: 1 },
  { resource: 'cheese', perPerson: 1, min: 20, tier: 2 },
  { resource: 'lumber', perPerson: 1, min: 20, tier: 2 },
  { resource: 'bricks', perPerson: 0.8, min: 20, tier: 2 },
];

/** Bina istekleri: köyde yoksa ve kurulabiliyorsa seçeneklere girer. */
export const LORD_BUILDINGS: readonly BuildingType[] = ['chapel', 'school', 'market', 'healer_hut', 'well', 'granary', 'tavern', 'church', 'bathhouse', 'monastery'];

/** Ödül (iyilik puanı): teslim ve bina isteği. */
export const LORD_DELIVERY_REWARD = 3;
export const LORD_BUILD_REWARD = 4;
/** İhmal: puan kaybı; her ardışık ihmal sonraki isteği bu oranda ağırlaştırır (en çok ×2). */
export const LORD_FAIL_PENALTY = 3;
export const LORD_NEGLECT_STEP = 0.25;
export const LORD_NEGLECT_MAX = 2;
/** İyilik puanı sınırları. */
export const FAVOR_MIN = -10;
export const FAVOR_MAX = 40;
/** Zorluğa göre istek büyüklüğü (GDD 12.0). */
export const LORD_DIFFICULTY_FACTOR: Record<string, number> = { easy: 0.7, normal: 1, hard: 1.3 };

export type LordRewardId = 'supplies' | 'migrants' | 'livestock' | 'discount' | 'merchant' | 'town_rights';
export const LORD_REWARD_IDS: readonly LordRewardId[] = ['supplies', 'livestock', 'merchant', 'discount', 'migrants', 'town_rights'];

/** Lordun lütufları: iyilik puanı karşılığı. */
export const LORD_REWARDS: Record<LordRewardId, { cost: number; tier: number }> = {
  supplies: { cost: 3, tier: 1 },
  livestock: { cost: 3, tier: 1 },
  merchant: { cost: 2, tier: 1 },
  discount: { cost: 4, tier: 1 },
  migrants: { cost: 5, tier: 1 },
  town_rights: { cost: 10, tier: 1 },
};
/** "Erzak" lütfu: gelen alet ve giysi. */
export const SUPPLIES_TOOLS = 15;
export const SUPPLIES_CLOTHES = 15;
/** "Hayvan" lütfu: otlaklara eklenen hayvan. */
export const LIVESTOCK_GIFT = 4;
/** İndirimin süresi (yıl). */
export const DISCOUNT_YEARS = 3;

/** Kasaba kademesinde yıllık gümüş vergisi (Aralık başı): kişi başı. Ödenmezse iyilik puanı düşer. */
export const TAX_MONTH = 9;
export const TAX_PER_PERSON = 0.3;
export const TAX_FAIL_PENALTY = 2;

// ---------- Başarımlar (GDD 14) ----------
export type AchievementId =
  | 'firstWinter'
  | 'pop50'
  | 'pop100'
  | 'pop200'
  | 'village'
  | 'town'
  | 'firstTech'
  | 'allTechs'
  | 'lord5'
  | 'lord15'
  | 'stoneHouses10'
  | 'fourGroups'
  | 'scholars10'
  | 'herds50'
  | 'festivals10'
  | 'trader20'
  | 'century';

export const ACHIEVEMENT_IDS: readonly AchievementId[] = [
  'firstWinter',
  'pop50',
  'pop100',
  'pop200',
  'village',
  'town',
  'firstTech',
  'allTechs',
  'lord5',
  'lord15',
  'stoneHouses10',
  'fourGroups',
  'scholars10',
  'herds50',
  'festivals10',
  'trader20',
  'century',
];
