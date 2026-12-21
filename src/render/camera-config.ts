/**
 * Kamera ayarları (GDD Bölüm 18). Three.js kullanmaz; arayüz de buradan okur.
 *
 * Döndürme kipi oyuncu ayarıdır (Ayarlar → Kamera), tarayıcıda saklanır:
 *  - fixed: tek açıda sabit;
 *  - step: Q/E ve ↺ ↻ düğmeleriyle 90° döner (varsayılan);
 *  - free: 360° serbest dönüş ve eğme (iki parmak çevirme / yukarı-aşağı, masaüstünde sağ tuşla sürükleme).
 */

export type CameraMode = 'fixed' | 'step' | 'free';
export const CAMERA_MODES: readonly CameraMode[] = ['fixed', 'step', 'free'];

const KEY = 'surgun.camera';

export function loadCameraMode(): CameraMode {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'fixed' || saved === 'step' || saved === 'free') return saved;
  } catch {
    // depolama kapalıysa varsayılan
  }
  return 'step';
}

export function saveCameraMode(mode: CameraMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // yok say
  }
}

/** Kameranın yere bakış açısı: ≈35,26°, klasik izometrik açı (sabit ve 90° kipinde). */
export const CAMERA_ELEVATION = Math.atan(1 / Math.SQRT2);
/** Serbest kipte eğme sınırları (radyan). */
export const CAMERA_ELEVATION_MIN = (20 * Math.PI) / 180;
export const CAMERA_ELEVATION_MAX = (70 * Math.PI) / 180;
/** Kameranın başlangıç yönü (45°). */
export const CAMERA_YAW = Math.PI / 4;
