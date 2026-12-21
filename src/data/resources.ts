/**
 * Kaynak tanımları (GDD Bölüm 7).
 * Aylık bozulma oranları GDD 7.5'ten alınmıştır.
 */

/** Gıda grupları (GDD 8): tahıl/ekmek, sebze/meyve, et/balık, süt/yumurta (M6). */
export type FoodGroup = 'grain' | 'produce' | 'protein' | 'dairy';
export const FOOD_GROUPS: readonly FoodGroup[] = ['grain', 'produce', 'protein', 'dairy'];

export type FoodId = 'wheat' | 'bread' | 'vegetable' | 'fruit' | 'meat' | 'fish' | 'smoked' | 'milk' | 'eggs' | 'cheese';
/** Gıda dışı her şey: yapı malzemesi, yakacak, ara ürün ve eşya. */
export type MaterialId =
  | 'logs'
  | 'firewood'
  | 'stone'
  | 'flour'
  | 'iron_ore'
  | 'coal'
  | 'iron'
  | 'hide'
  | 'leather'
  | 'tools'
  | 'clothes'
  | 'beer'
  | 'herbs'
  // M6
  | 'barley'
  | 'wool'
  | 'cloth'
  | 'lumber'
  | 'clay'
  | 'bricks'
  | 'silver';
export type ResourceId = FoodId | MaterialId;

export interface FoodDef {
  nameKey: string;
  group: FoodGroup;
  /** Aylık bozulma oranı, açıkta. */
  spoilOpen: number;
  /** Aylık bozulma oranı, ambarda. */
  spoilGranary: number;
  /**
   * Bir birimin karşıladığı gıda ihtiyacı. Ekmek daha doyurucudur (GDD 7.3):
   * 1 un → 1 ekmek olur (birim sayısı artmaz) ama ekmek 1,4 kişi-öğünü doyurur.
   */
  nutrition: number;
}

export const FOODS: Record<FoodId, FoodDef> = {
  wheat: { nameKey: 'res.wheat', group: 'grain', spoilOpen: 0.01, spoilGranary: 0.005, nutrition: 1 },
  bread: { nameKey: 'res.bread', group: 'grain', spoilOpen: 0.08, spoilGranary: 0.04, nutrition: 1.4 },
  vegetable: { nameKey: 'res.vegetable', group: 'produce', spoilOpen: 0.05, spoilGranary: 0.025, nutrition: 1 },
  fruit: { nameKey: 'res.fruit', group: 'produce', spoilOpen: 0.12, spoilGranary: 0.06, nutrition: 1 },
  meat: { nameKey: 'res.meat', group: 'protein', spoilOpen: 0.1, spoilGranary: 0.05, nutrition: 1 },
  fish: { nameKey: 'res.fish', group: 'protein', spoilOpen: 0.1, spoilGranary: 0.05, nutrition: 1 },
  // M6: işlenmiş gıda ve hayvan ürünleri (GDD 7.5)
  smoked: { nameKey: 'res.smoked', group: 'protein', spoilOpen: 0.02, spoilGranary: 0.01, nutrition: 1.1 },
  milk: { nameKey: 'res.milk', group: 'dairy', spoilOpen: 0.1, spoilGranary: 0.05, nutrition: 1 },
  eggs: { nameKey: 'res.eggs', group: 'dairy', spoilOpen: 0.08, spoilGranary: 0.04, nutrition: 1 },
  cheese: { nameKey: 'res.cheese', group: 'dairy', spoilOpen: 0.02, spoilGranary: 0.01, nutrition: 1.3 },
};

export const FOOD_IDS = Object.keys(FOODS) as FoodId[];

/** Önce çabuk bozulan yenir: bozulma hızına göre azalan sıra. */
export const FOOD_EAT_ORDER: readonly FoodId[] = [...FOOD_IDS].sort(
  (a, b) => FOODS[b].spoilOpen - FOODS[a].spoilOpen,
);

/** currency: gümüş depoda yer kaplamaz (kasaba kademesi, GDD 15). */
export type MaterialKind = 'building' | 'fuel' | 'intermediate' | 'goods' | 'currency';

export const MATERIALS: Record<MaterialId, { nameKey: string; kind: MaterialKind }> = {
  logs: { nameKey: 'res.logs', kind: 'building' },
  firewood: { nameKey: 'res.firewood', kind: 'fuel' },
  stone: { nameKey: 'res.stone', kind: 'building' },
  flour: { nameKey: 'res.flour', kind: 'intermediate' },
  iron_ore: { nameKey: 'res.iron_ore', kind: 'intermediate' },
  coal: { nameKey: 'res.coal', kind: 'intermediate' },
  iron: { nameKey: 'res.iron', kind: 'intermediate' },
  hide: { nameKey: 'res.hide', kind: 'intermediate' },
  leather: { nameKey: 'res.leather', kind: 'intermediate' },
  tools: { nameKey: 'res.tools', kind: 'goods' },
  clothes: { nameKey: 'res.clothes', kind: 'goods' },
  beer: { nameKey: 'res.beer', kind: 'goods' },
  herbs: { nameKey: 'res.herbs', kind: 'goods' },
  barley: { nameKey: 'res.barley', kind: 'intermediate' },
  wool: { nameKey: 'res.wool', kind: 'intermediate' },
  cloth: { nameKey: 'res.cloth', kind: 'intermediate' },
  lumber: { nameKey: 'res.lumber', kind: 'building' },
  clay: { nameKey: 'res.clay', kind: 'building' },
  bricks: { nameKey: 'res.bricks', kind: 'building' },
  silver: { nameKey: 'res.silver', kind: 'currency' },
};

export const MATERIAL_IDS = Object.keys(MATERIALS) as MaterialId[];
export const RESOURCE_IDS: readonly ResourceId[] = [...FOOD_IDS, ...MATERIAL_IDS];

export function isFood(id: ResourceId): id is FoodId {
  return id in FOODS;
}
