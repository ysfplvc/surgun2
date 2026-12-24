import './ui/styles.css';
import './ui/ledger.css';
import { App } from './app';
import { registerServiceWorker } from './pwa';

/**
 * Giriş noktası: uygulamayı sayfaya bağlar. Mantık burada yaşamaz.
 */

const canvasHost = document.getElementById('game-canvas');
const uiRoot = document.getElementById('ui-root');
if (!canvasHost || !uiRoot) throw new Error('index.html içinde #game-canvas veya #ui-root bulunamadı.');

// Bazı telefon tarayıcıları (Samsung İnternet, iOS Safari) "büyütme yok" ayarını dinlemeyip panel
// üstünde iki parmakla bütün sayfayı büyütüyor; çok parmaklı hareketi burada durdurulur.
// Haritanın kendi yakınlaştırması işaretçi (pointer) olaylarıyla çalışır, bundan etkilenmez.
document.addEventListener(
  'touchmove',
  (e) => {
    // Sayfa her nasılsa büyümüşse iki parmakla geri küçültmeye izin verilir.
    if (e.touches.length > 1 && (window.visualViewport?.scale ?? 1) <= 1.01) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener('gesturestart', (e) => e.preventDefault());

const app = new App(canvasHost, uiRoot);
app.start();

// Çevrimdışı oyun ve telefona yükleme (yalnızca derlenmiş sürümde).
if (import.meta.env.PROD) registerServiceWorker();

// Geliştirme sırasında konsoldan duruma bakabilmek için: surgun.state, surgun.advance(12)
if (import.meta.env.DEV) {
  (window as unknown as { surgun: unknown }).surgun = app.devHandle();
}
