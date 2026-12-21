import * as THREE from 'three';
import {
  CAMERA_ELEVATION,
  CAMERA_ELEVATION_MAX,
  CAMERA_ELEVATION_MIN,
  CAMERA_YAW,
  loadCameraMode,
  type CameraMode,
} from './camera-config';

/**
 * İzometrik ortografik kamera (GDD Bölüm 18).
 *  - Döndürme kipi ayarlardan seçilir (`camera-config.ts`):
 *    sabit; 90° adım (Q/E veya düğmeler, yumuşak geçişle); serbest (360° dönüş ve eğme).
 *  - Tek parmak / fare sürükleme: kaydırma. İki parmak: yakınlaştırma; serbest kipte
 *    iki parmağı çevirmek döndürür, birlikte yukarı-aşağı kaydırmak eğer.
 *    Masaüstünde serbest kipte sağ (veya orta) tuşla sürükleme döndürür ve eğer; Q/E basılı tutulunca döner.
 *  - Fare tekerleği: yakınlaştırma. WASD / oklar: kaydırma.
 */

// Ortografik kamerada uzaklık görüntüyü değiştirmez; dağlar kameranın arkasında kesilmesin diye uzak.
const CAMERA_DISTANCE = 300;
// En yakın görünüm: ekranda ~4 karo yükseklik (köylüler yakından görülür).
const MIN_VIEW_HEIGHT = 4;
const MAX_VIEW_HEIGHT = 90;
const DEFAULT_VIEW_HEIGHT = 36;

export class IsoCamera {
  readonly camera: THREE.OrthographicCamera;

  private target = new THREE.Vector3(0, 0, 0);
  private yaw = CAMERA_YAW;
  private targetYaw = CAMERA_YAW;
  private elevation = CAMERA_ELEVATION;
  private targetElevation = CAMERA_ELEVATION;
  private mode: CameraMode = loadCameraMode();
  /** İki parmağın arasındaki açı ve orta noktanın yüksekliği (serbest kipte döndürme/eğme). */
  private lastTwist: { angle: number; midY: number } | null = null;
  /** Fareyle döndürme (sağ/orta tuş). */
  private orbitPointer: number | null = null;
  private viewHeight = DEFAULT_VIEW_HEIGHT;
  private aspect = 1;

  private readonly pointers = new Map<number, { x: number; y: number }>();
  private lastPinchDistance = 0;
  private readonly keys = new Set<string>();
  private home = new THREE.Vector3(0, 0, 0);
  /** Dokunma/tıklama başlangıcı (kaydırmadan ayırt etmek için). */
  private tapStart: { x: number; y: number; time: number; moved: number; multi: boolean } | null = null;

  /** Kısa dokunuş/tıklama (sürüklemeden). Ekran koordinatı verir. */
  onTap: ((clientX: number, clientY: number) => void) | null = null;
  /** Oyuncu kamerayı elle kaydırdı (sürükleme veya klavye); köylü takibini bırakmak için. */
  onUserPan: (() => void) | null = null;

  constructor(
    private readonly dom: HTMLElement,
    /** Kameranın kayabileceği alanın yarı kenarı; harita boyutu değişince güncellenir. */
    public worldHalfSize: number,
  ) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 900);
    this.attachInput();
    this.resize(dom.clientWidth, dom.clientHeight);
  }

  resize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    this.applyProjection();
  }

  get cameraMode(): CameraMode {
    return this.mode;
  }

  /** Döndürme kipini değiştirir. Sabit ve 90° kipinde kamera izometrik açıya döner. */
  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.targetElevation = CAMERA_ELEVATION;
    if (mode === 'fixed') {
      // En yakın "başlangıç yönüne" (45° + k·360°) döner.
      this.targetYaw = CAMERA_YAW + Math.round((this.targetYaw - CAMERA_YAW) / (Math.PI * 2)) * Math.PI * 2;
    } else if (mode === 'step') {
      this.targetYaw = CAMERA_YAW + Math.round((this.targetYaw - CAMERA_YAW) / (Math.PI / 2)) * (Math.PI / 2);
    }
  }

  /** Düğme / Q-E: 90° kipinde 90°, serbest kipte 45° döner. */
  rotate(direction: 1 | -1): void {
    if (this.mode === 'fixed') return;
    this.targetYaw += (direction * Math.PI) / (this.mode === 'step' ? 2 : 4);
  }

  zoomBy(factor: number): void {
    this.viewHeight = THREE.MathUtils.clamp(this.viewHeight * factor, MIN_VIEW_HEIGHT, MAX_VIEW_HEIGHT);
    this.applyProjection();
  }

  /** Kamerayı bir noktaya odaklar ve orayı "ev" (sıfırlama noktası) yapar. */
  lookAt(x: number, z: number): void {
    this.home.set(x, 0, z);
    this.target.copy(this.home);
  }

  /** Kamerayı bir noktaya kaydırır (ev noktası değişmez). */
  panTo(x: number, z: number): void {
    this.target.set(x, 0, z);
  }

  reset(): void {
    this.target.copy(this.home);
    this.viewHeight = DEFAULT_VIEW_HEIGHT;
    this.targetElevation = CAMERA_ELEVATION;
    this.applyProjection();
  }

  /** Her karede çağrılır: dönüş animasyonu ve klavye kaydırması. */
  update(dt: number): void {
    // Serbest kipte Q/E basılı tutulunca sürekli döner.
    if (this.mode === 'free') {
      if (this.keys.has('KeyQ')) this.targetYaw -= dt * 1.6;
      if (this.keys.has('KeyE')) this.targetYaw += dt * 1.6;
    }
    this.yaw += (this.targetYaw - this.yaw) * Math.min(1, dt * 10);
    if (Math.abs(this.targetYaw - this.yaw) < 1e-4) this.yaw = this.targetYaw;
    this.elevation += (this.targetElevation - this.elevation) * Math.min(1, dt * 10);
    if (Math.abs(this.targetElevation - this.elevation) < 1e-4) this.elevation = this.targetElevation;

    const speed = this.viewHeight * 0.9 * dt;
    let dx = 0;
    let dy = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx += 1;
    if (dx || dy) {
      this.panWorld(dx * speed, dy * speed);
      this.onUserPan?.();
    }

    const horizontal = Math.cos(this.elevation) * CAMERA_DISTANCE;
    this.camera.position.set(
      this.target.x + Math.sin(this.yaw) * horizontal,
      this.target.y + Math.sin(this.elevation) * CAMERA_DISTANCE,
      this.target.z + Math.cos(this.yaw) * horizontal,
    );
    this.camera.lookAt(this.target);
  }

  get focus(): THREE.Vector3 {
    return this.target;
  }

  /** Ekranda görünen dikey dünya yüksekliği (yakınlaştırma düzeyi). */
  get zoomHeight(): number {
    return this.viewHeight;
  }

  private applyProjection(): void {
    const h = this.viewHeight / 2;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.left = -h * this.aspect;
    this.camera.right = h * this.aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Ekran yönünde (sağ, aşağı) dünya birimi kadar kaydırır. */
  private panWorld(right: number, down: number): void {
    // Kameranın yere izdüşümü: sağ ve "ekranda aşağı" yönleri.
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);
    const downX = Math.sin(this.yaw);
    const downZ = Math.cos(this.yaw);
    this.target.x += rightX * right + downX * down;
    this.target.z += rightZ * right + downZ * down;
    const limit = this.worldHalfSize;
    this.target.x = THREE.MathUtils.clamp(this.target.x, -limit, limit);
    this.target.z = THREE.MathUtils.clamp(this.target.z, -limit, limit);
  }

  private panPixels(dxPx: number, dyPx: number): void {
    const unitsPerPixel = this.viewHeight / Math.max(1, this.dom.clientHeight);
    // Yer düzlemi ekranda sin(yükseklik açısı) oranında basık görünür.
    this.panWorld(-dxPx * unitsPerPixel, -dyPx * unitsPerPixel / Math.sin(this.elevation));
  }

  private attachInput(): void {
    const el = this.dom;
    el.style.touchAction = 'none';

    el.addEventListener('contextmenu', (e) => {
      if (this.mode === 'free') e.preventDefault();
    });

    el.addEventListener('pointerdown', (e) => {
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // yapay (betikle üretilmiş) olaylarda yakalama yapılamaz
      }
      // Serbest kipte farenin sağ/orta tuşu: döndür ve eğ (kaydırma ve dokunma sayılmaz).
      if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2) && this.mode === 'free') {
        this.orbitPointer = e.pointerId;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) this.tapStart = { x: e.clientX, y: e.clientY, time: performance.now(), moved: 0, multi: false };
      else if (this.tapStart) this.tapStart.multi = true;
      if (this.pointers.size === 2) {
        this.lastPinchDistance = this.pinchDistance();
        this.lastTwist = this.twist();
      }
    });

    el.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;
      if (e.pointerId === this.orbitPointer) {
        this.orbit(e.clientX - prev.x, e.clientY - prev.y);
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        return;
      }
      if (this.pointers.size === 1) {
        this.panPixels(e.clientX - prev.x, e.clientY - prev.y);
        if (this.tapStart) this.tapStart.moved += Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
        if (!this.tapStart || this.tapStart.moved >= 10) this.onUserPan?.();
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) {
        const dist = this.pinchDistance();
        if (this.lastPinchDistance > 0 && dist > 0) this.zoomBy(this.lastPinchDistance / dist);
        this.lastPinchDistance = dist;
        const tw = this.twist();
        if (this.mode === 'free' && tw && this.lastTwist) {
          let da = tw.angle - this.lastTwist.angle;
          if (da > Math.PI) da -= Math.PI * 2;
          if (da < -Math.PI) da += Math.PI * 2;
          // Sahne parmaklarla aynı yönde döner.
          this.targetYaw += da;
          this.yaw = this.targetYaw;
          this.tilt(tw.midY - this.lastTwist.midY);
        }
        this.lastTwist = tw;
      }
    });

    const release = (e: PointerEvent) => {
      if (e.pointerId === this.orbitPointer) {
        this.orbitPointer = null;
        this.pointers.delete(e.pointerId);
        return;
      }
      const t = this.tapStart;
      if (e.type === 'pointerup' && t && this.pointers.size === 1 && !t.multi && t.moved < 10 && performance.now() - t.time < 450) {
        this.onTap?.(e.clientX, e.clientY);
      }
      if (this.pointers.size <= 1) this.tapStart = null;
      this.pointers.delete(e.pointerId);
      this.lastPinchDistance = this.pointers.size === 2 ? this.pinchDistance() : 0;
      this.lastTwist = this.pointers.size === 2 ? this.twist() : null;
    };
    el.addEventListener('pointerup', release);
    el.addEventListener('pointercancel', release);

    el.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.zoomBy(Math.exp(e.deltaY * 0.001));
      },
      { passive: false },
    );

    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement) return;
      if ((e.code === 'KeyQ' || e.code === 'KeyE') && this.mode !== 'free') {
        if (!e.repeat) this.rotate(e.code === 'KeyQ' ? -1 : 1);
      } else this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  /** Serbest kip: fareyle döndürme (yatay) ve eğme (dikey). */
  private orbit(dxPx: number, dyPx: number): void {
    this.targetYaw -= dxPx * 0.008;
    this.yaw = this.targetYaw;
    this.tilt(dyPx);
  }

  /** Aşağı sürükleme kamerayı yukarı kaldırır (yere daha dik bakar). */
  private tilt(dyPx: number): void {
    this.targetElevation = THREE.MathUtils.clamp(this.targetElevation + dyPx * 0.005, CAMERA_ELEVATION_MIN, CAMERA_ELEVATION_MAX);
    this.elevation = this.targetElevation;
  }

  private twist(): { angle: number; midY: number } | null {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return null;
    return { angle: Math.atan2(b.y - a.y, b.x - a.x), midY: (a.y + b.y) / 2 };
  }

  private pinchDistance(): number {
    const [a, b] = [...this.pointers.values()];
    if (!a || !b) return 0;
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
}
