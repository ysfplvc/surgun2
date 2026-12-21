import type { JobId } from './jobs';
import type { ResourceId } from './resources';

/**
 * Teknoloji ağacı (GDD 14). Bilgi puanı şapel/kilise, okul ve manastırda
 * üretilir; oyuncu puanı harcayarak teknoloji açar. Her teknolojinin etkisi
 * aşağıdaki verilerle tanımlıdır; özel etkiler (münavebe, ebelik...) ilgili
 * sistemde `hasTech` ile okunur.
 */

export type TechId =
  | 'crop_rotation'
  | 'milling'
  | 'masonry'
  | 'ironworking'
  | 'midwifery'
  | 'herbalism'
  | 'weaving'
  | 'husbandry'
  | 'smoking'
  | 'brickmaking'
  | 'cheesemaking'
  | 'architecture'
  | 'scholarship';

export interface TechDef {
  nameKey: string;
  descKey: string;
  /** Bilgi puanı. */
  cost: number;
  /** Araştırmak için gereken köy kademesi. */
  tier: number;
  requires?: TechId[];
  /** Meslek verim çarpanları (girdi ve çıktı birlikte ölçeklenir). */
  jobBonus?: Partial<Record<JobId, number>>;
  /** Yalnızca belirli çıktının çarpanı (ör. şifalı ot). */
  outputBonus?: Partial<Record<ResourceId, number>>;
}

export const TECHS: Record<TechId, TechDef> = {
  crop_rotation: { nameKey: 'tech.crop_rotation', descKey: 'tech.crop_rotation.desc', cost: 25, tier: 1 },
  milling: { nameKey: 'tech.milling', descKey: 'tech.milling.desc', cost: 20, tier: 1, jobBonus: { miller: 1.3, baker: 1.3 } },
  masonry: { nameKey: 'tech.masonry', descKey: 'tech.masonry.desc', cost: 40, tier: 1, jobBonus: { quarrier: 1.3 } },
  ironworking: { nameKey: 'tech.ironworking', descKey: 'tech.ironworking.desc', cost: 40, tier: 1, jobBonus: { smelter: 1.25, blacksmith: 1.25 } },
  midwifery: { nameKey: 'tech.midwifery', descKey: 'tech.midwifery.desc', cost: 35, tier: 1 },
  herbalism: { nameKey: 'tech.herbalism', descKey: 'tech.herbalism.desc', cost: 25, tier: 1, outputBonus: { herbs: 2 } },
  weaving: { nameKey: 'tech.weaving', descKey: 'tech.weaving.desc', cost: 30, tier: 1 },
  husbandry: { nameKey: 'tech.husbandry', descKey: 'tech.husbandry.desc', cost: 30, tier: 1 },
  smoking: { nameKey: 'tech.smoking', descKey: 'tech.smoking.desc', cost: 35, tier: 1 },
  brickmaking: { nameKey: 'tech.brickmaking', descKey: 'tech.brickmaking.desc', cost: 50, tier: 2 },
  cheesemaking: { nameKey: 'tech.cheesemaking', descKey: 'tech.cheesemaking.desc', cost: 40, tier: 2, requires: ['husbandry'] },
  architecture: { nameKey: 'tech.architecture', descKey: 'tech.architecture.desc', cost: 60, tier: 2, requires: ['masonry'] },
  scholarship: { nameKey: 'tech.scholarship', descKey: 'tech.scholarship.desc', cost: 60, tier: 2 },
};

export const TECH_IDS = Object.keys(TECHS) as TechId[];

// ---------- Özel etkiler ----------
/** Münavebe: aynı ürünün yorgunluğu ve nöbet/nadas kazancı çarpanları. */
export const ROTATION_SAME_CROP_LOSS_FACTOR = 0.5;
export const ROTATION_GAIN_FACTOR = 2;
/** Ebelik: ölü doğum ve doğumda anne ölümü riski çarpanı; bebek ölüm riski çarpanı. */
export const MIDWIFERY_BIRTH_RISK_FACTOR = 0.5;
export const MIDWIFERY_INFANT_RISK_FACTOR = 0.75;
/** Demir işçiliği: alet ömrü çarpanı. */
export const IRONWORKING_TOOL_LIFE_FACTOR = 1.5;
/** Şifacılık: şifacının baktığı hasta sayısı çarpanı. */
export const HERBALISM_HEALER_FACTOR = 1.5;
/** Hayvancılık: sürü büyümesi çarpanı ve kurt kaybı çarpanı. */
export const HUSBANDRY_GROWTH_FACTOR = 1.5;
export const HUSBANDRY_WOLF_FACTOR = 0.5;
/** Mimarlık: inşaat emeği çarpanı. */
export const ARCHITECTURE_BUILD_FACTOR = 1.3;
/** Yazı ve kitap: bilgi üretimi çarpanı. */
export const SCHOLARSHIP_KNOWLEDGE_FACTOR = 1.3;
