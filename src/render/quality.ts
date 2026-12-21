/**
 * Grafik kalitesi (GDD 21: gölge, çizim ayrıntısı, piksel oranı).
 * Telefonlarda varsayılan "orta", masaüstünde "yüksek". Seçim tarayıcıda saklanır.
 */

export type Quality = 'low' | 'medium' | 'high';
export const QUALITIES: readonly Quality[] = ['low', 'medium', 'high'];

export interface QualitySettings {
  /** En yüksek piksel oranı. */
  pixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  /** Ot, çiçek gibi süsler. */
  decorations: boolean;
  meadowDensity: number;
  pollen: number;
  /** Duman ve hava parçacıklarının çarpanı. */
  particles: number;
  /** Gölgesiz yerel ışık havuzu ve yüzey kabartması. */
  localLights: number;
  relief: boolean;
  antialias: boolean;
}

export const QUALITY_SETTINGS: Record<Quality, QualitySettings> = {
  low: {
    pixelRatio: 1,
    shadows: false,
    shadowMapSize: 512,
    decorations: false,
    meadowDensity: 0,
    pollen: 0,
    particles: 0.35,
    localLights: 0,
    relief: false,
    antialias: false,
  },
  medium: {
    pixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    decorations: true,
    meadowDensity: 0.56,
    pollen: 0.025,
    particles: 0.7,
    localLights: 1,
    relief: true,
    antialias: true,
  },
  high: {
    pixelRatio: 2,
    shadows: true,
    shadowMapSize: 2048,
    decorations: true,
    meadowDensity: 1,
    pollen: 0.087,
    particles: 1,
    localLights: 3,
    relief: true,
    antialias: true,
  },
};

export const DETAIL_KEYS = ['shadows', 'decorations', 'wind', 'relief', 'water', 'fish', 'lights'] as const;
export type DetailKey = (typeof DETAIL_KEYS)[number];
export type GraphicsDetails = Record<DetailKey, boolean>;
const DETAILS = 'surgun2.graphics';

export function graphicsDetails(q: Quality): GraphicsDetails {
  const cfg = QUALITY_SETTINGS[q];
  const result: GraphicsDetails = {
    shadows: cfg.shadows,
    decorations: cfg.decorations,
    wind: true,
    relief: cfg.relief,
    water: cfg.relief,
    fish: q !== 'low',
    lights: cfg.localLights > 0,
  };
  if (typeof localStorage !== 'undefined') {
    try {
      const overrides = JSON.parse(localStorage.getItem(DETAILS) ?? '{}');
      if (overrides?.preset === q) for (const key of DETAIL_KEYS) if (typeof overrides[key] === 'boolean') result[key] = overrides[key];
    } catch {
      /* Geçersiz eski ayarları yok say. */
    }
  }
  return result;
}

export function saveDetail(q: Quality, key: DetailKey, enabled: boolean) {
  localStorage.setItem(DETAILS, JSON.stringify({ ...graphicsDetails(q), preset: q, [key]: enabled }));
  localStorage.setItem(KEY, q);
}

const KEY = 'surgun.quality';

export function loadQuality(): Quality {
  const saved = localStorage.getItem(KEY);
  if (saved === 'low' || saved === 'medium' || saved === 'high') return saved;
  return window.matchMedia('(pointer: coarse)').matches ? 'medium' : 'high';
}

/** Oyuncu kaliteyi Ayarlar'dan kendisi seçti mi? Seçtiyse otomatik düşürme yapılmaz. */
export function qualityChosen(): boolean {
  return localStorage.getItem(KEY) !== null;
}

export function saveQuality(q: Quality): void {
  localStorage.removeItem(DETAILS);
  localStorage.setItem(KEY, q);
}
