import type { ResourceId } from './resources';

/**
 * Yabani hayvanlar ve balık sürüleri (M10 aşama 3, GDD 7.8).
 * Sürüler simülasyonda gerçekten vardır: konum, sayı, üreme. Avcı en yakın sürüye yürüyüp
 * avlar; aşırı av sürüyü yok eder, ormana yavaş yavaş yeni sürü gelir. Balıkçı iskelesi
 * yakınındaki balık sürüsünü avlar. Sayılar eski soyut av stoğunun sürdürülebilir verimine
 * yakın tutuldu (avcı başına yılda ~450 et).
 */
export type WildAnimal = 'deer' | 'rabbit' | 'boar';
export const WILD_ANIMALS: readonly WildAnimal[] = ['deer', 'rabbit', 'boar'];

export interface WildAnimalDef {
  nameKey: string;
  /** Bir hayvandan çıkan ürün. */
  yield: Partial<Record<ResourceId, number>>;
  /** Sürünün en çok hayvan sayısı. */
  capacity: number;
  /** Başlangıç sayısı aralığı (kapasitenin oranı). */
  initial: readonly [number, number];
  /** Üreme mevsiminde aylık büyüme hızı (lojistik). */
  growth: number;
  /** Normal haritadaki sürü sayısı (büyük haritada alanla artar). */
  herds: number;
}

export const WILDLIFE: Record<WildAnimal, WildAnimalDef> = {
  deer: { nameKey: 'wildlife.deer', yield: { meat: 10, hide: 0.6 }, capacity: 30, initial: [0.5, 0.9], growth: 0.3, herds: 16 },
  rabbit: { nameKey: 'wildlife.rabbit', yield: { meat: 2 }, capacity: 80, initial: [0.5, 0.9], growth: 0.45, herds: 16 },
  boar: { nameKey: 'wildlife.boar', yield: { meat: 18, hide: 0.8 }, capacity: 16, initial: [0.5, 0.9], growth: 0.25, herds: 10 },
};

/** Üreme ayları (0 = Mart): ilkbahar ve yaz. */
export const WILDLIFE_BREED_MONTHS: readonly number[] = [0, 1, 2, 3, 4, 5, 6];
/** Sürü her ay bu olasılıkla yakın bir orman karosuna göçer. */
export const HERD_MOVE_CHANCE = 0.35;
/** Göç uzaklığı (karo). */
export const HERD_MOVE_RANGE = 10;
/**
 * Göçen sürünün ormandan çıkıp açık çayıra (ormana en çok 6 karo) inme olasılığı. Çayırdaki
 * sürü ertesi ay ormana döner: yabani hayvan nadiren de olsa açıkta görünür (2026-12-11).
 */
export const HERD_MEADOW = { chance: 0.15, maxForestDist: 6 } as const;
/** Sürü binalara bu kadar karodan fazla yaklaşmaz; yakınına bina kurulursa uzaklaşır. */
export const HERD_SHY = 2;
/** Bu sayının altına inen sürü dağılır. */
export const HERD_MIN = 1;
/** Sürü sayısı hedefin altındaysa her ay bu olasılıkla ormanın uzak bir yerine yeni sürü gelir. */
export const HERD_ARRIVAL_CHANCE = 0.25;
/** Yeni gelen sürünün büyüklüğü (kapasitenin oranı). */
export const HERD_ARRIVAL_SIZE = 0.3;
/** Avcının sürü aradığı yarıçap (karo). */
export const HUNT_RADIUS = 24;
/**
 * Sürdürülebilir av (M11): avcı sürüyü kapasitesinin bu oranının altına indirmez. Lojistik
 * büyüme yarı dolulukta en hızlıdır; av bu yüzden sınırlı kalır ama bitmez.
 */
export const HUNT_QUOTA = 0.5;

/** Balık sürüsü: n birim balık (gıda birimi). */
export const FISH_SCHOOL = {
  capacity: 150,
  initial: [0.6, 1] as const,
  /** Aylık büyüme (lojistik; kışın durur). */
  growth: 0.6,
  /** Normal haritadaki sürü sayısı (su karosuyla orantılı, en az 4). */
  perWaterTiles: 22,
  /** Aylık sürüklenme uzaklığı (su karosu). */
  drift: 4,
  /** Balıkçının sürü aradığı yarıçap (karo). */
  radius: 12,
  min: 5,
  /** Sürdürülebilir av: balıkçı sürüyü kapasitesinin bu oranının altına indirmez. */
  quota: 0.5,
} as const;
/** Balık sürülerinin büyüdüğü aylar (0 = Mart … 8 = Kasım). */
export const FISH_BREED_MONTHS: readonly number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8];
