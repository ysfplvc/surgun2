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
  localStorage.setItem(KEY, q);
}
