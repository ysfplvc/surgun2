import { t } from '../i18n';
import { el } from './dom';

/**
 * Kare hızı izleme (M8, GDD 21: orta segment telefonda 30+ FPS).
 *  - İsteğe bağlı FPS göstergesi (Ayarlar'dan açılır).
 *  - Oyuncu kaliteyi kendisi seçmediyse ve oyun uzun süre yavaş akıyorsa kaliteyi bir kademe düşürür.
 * Arka planda kısılan kareler (sekme gizli, 5 FPS'in altı) ölçüme katılmaz.
 */

const SHOW_KEY = 'surgun.fps';
/** Bu değerin altında süren saniyeler "yavaş" sayılır. */
const SLOW_FPS = 24;
/** Kaliteyi düşürmeden önce kaç saniye üst üste yavaş olmalı. */
const SLOW_SECONDS = 8;
/** Bundan uzun kare, kısılmış (arka plan) sayılır ve ölçülmez. */
const THROTTLED_FRAME = 0.2;

export class PerfMonitor {
  private readonly box = el('div', 'hud-glass fps-meter');
  private frames = 0;
  private time = 0;
  private slowSeconds = 0;
  private visible = localStorage.getItem(SHOW_KEY) === '1';
  fps = 0;

  /**
   * @param onSlow Oyun uzun süre yavaş aktığında çağrılır.
   */
  constructor(root: HTMLElement, private readonly onSlow: () => void) {
    this.box.hidden = !this.visible;
    root.append(this.box);
  }

  get showing(): boolean {
    return this.visible;
  }

  setShowing(on: boolean): void {
    this.visible = on;
    localStorage.setItem(SHOW_KEY, on ? '1' : '0');
    this.box.hidden = !on;
  }

  /** Her karede gerçek (kırpılmamış) kare süresiyle çağrılır. measure = oyun ekranda ve oynanıyor. */
  frame(rawDt: number, measure: boolean): void {
    if (document.hidden || rawDt > THROTTLED_FRAME) return;
    this.frames++;
    this.time += rawDt;
    if (this.time < 1) return;
    this.fps = this.frames / this.time;
    this.frames = 0;
    this.time = 0;
    if (this.visible) this.box.textContent = t('perf.fps', { fps: Math.round(this.fps) });
    if (!measure) {
      this.slowSeconds = 0;
      return;
    }
    this.slowSeconds = this.fps < SLOW_FPS ? this.slowSeconds + 1 : 0;
    if (this.slowSeconds >= SLOW_SECONDS) {
      this.slowSeconds = 0;
      this.onSlow();
    }
  }
}
