import * as THREE from 'three';
import { OverlayView } from './overlay-view';
import type { BuildingType } from '../data/buildings';
import { DAYS_PER_MONTH, TICKS_PER_DAY, type SeasonId } from '../data/calendar';
import type { Site } from '../sim/entities';
import { dateFromTick } from '../sim/calendar';
import { getMap, type WorldMap } from '../sim/map';
import { footprintOf } from '../sim/placement';
import type { GameState } from '../sim/state';
import { AnimalsView } from './animals-view';
import { BuildingsView } from './buildings-view';
import { IsoCamera } from './camera';
import { CitizensView } from './citizens-view';
import { halfMap, tileToWorldX, tileToWorldZ, worldToTile } from './coords';
import { FeastView } from './feast-view';
import { EffectsView, weatherFor, type Weather } from './effects';
import { shared } from './kit';
import { graphicsDetails, loadQuality, QUALITY_SETTINGS, type Quality } from './quality';
import { TerrainView } from './terrain-view';

/** Mevsime göre ışık: güneş rengi ve gücü, gök ve yer yansıması. */
function daylight(sun: number, sunI: number, sky: number, ground: number, hemiI: number, height: number) {
  return { sun: new THREE.Color(sun), sunI, sky: new THREE.Color(sky), ground: new THREE.Color(ground), hemiI, height };
}
const LIGHTS = {
  spring: daylight(0xffe5b9, 2.86, 0xc4d6ff, 0x998878, 1.54, 43),
  summer: daylight(0xffe3ae, 3.00, 0xbfd5ff, 0xa89470, 1.46, 54),
  autumn: daylight(0xffce91, 2.91, 0xc8d1ff, 0xa37b62, 1.53, 35),
  winter: daylight(0xffdfa9, 2.83, 0xbecfff, 0xb3afc4, 1.66, 24),
};

/**
 * Kar örtüsü 0..1: Kasım sonunda yağar, Şubat sonunda erimeye başlar, Mart başında kalkar.
 * Sert kışta kar daha erken gelir.
 */
export function snowCover(state: GameState): number {
  const d = dateFromTick(state.tick);
  const f = d.month + (d.day + (state.tick % TICKS_PER_DAY) / TICKS_PER_DAY) / DAYS_PER_MONTH;
  const start = state.weather.harshWinter ? 8.3 : 8.6;
  if (f < 0.5) return 0.5 * (1 - f / 0.5);
  if (f < start) return 0;
  if (f < start + 0.7) return (f - start) / 0.7;
  if (f < 11.6) return 1;
  return 1 - ((f - 11.6) / 0.4) * 0.5;
}

/**
 * Görselleştirme katmanı. Simülasyon durumunu OKUR, asla değiştirmez.
 */
export class GameRenderer {
  readonly isoCamera: IsoCamera;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly sun: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private world: {
    map: WorldMap;
    terrain: TerrainView;
    buildings: BuildingsView;
    citizens: CitizensView;
    animals: AnimalsView;
    effects: EffectsView;
    feast: FeastView;
  } | null = null;
  private quality: Quality = loadQuality();
  private windEnabled = true;
  private time = 0;
  private sunHeight = LIGHTS.spring.height;
  private lightSeason: SeasonId | null = null;
  /** Şu anki hava (ses katmanı da okur). */
  weather: Weather = 'clear';
  snow = 0;
  private readonly ghost: THREE.Mesh;
  private readonly ghostMat = new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.45, depthWrite: false });
  /** Yol önizlemesi: karo karo yarı saydam döşeme. */
  private readonly tileGhost: THREE.InstancedMesh;
  /** Ev yolları ve depo hizmet alanı (M11 aşama 3). */
  private readonly overlay = new OverlayView();
  private readonly raycaster = new THREE.Raycaster();
  private readonly groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

  constructor(private readonly container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: QUALITY_SETTINGS[loadQuality()].antialias, powerPreference: 'high-performance' });
    this.renderer.localClippingEnabled = true;
    // Telefonlarda piksel oranını sınırlamak performansın en ucuz yolu.
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    container.appendChild(this.renderer.domElement);

    this.hemi = new THREE.HemisphereLight(0xfff5e0, 0x4d6b3c, 1.3);
    this.scene.add(this.hemi);
    // Ortografik kamera odaktan 300 birim uzakta. Sis yalnız uzak yarıya düşer.
    this.scene.fog = new THREE.Fog(0xc6e0ef, 302, 438);
    this.sun = new THREE.DirectionalLight(0xffe8bd, 2.4);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const s = 40;
    Object.assign(this.sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 240 });
    this.sun.shadow.bias = -0.00018;
    this.sun.shadow.radius = 2.2;
    this.sun.shadow.normalBias = 0.03;
    this.scene.add(this.sun, this.sun.target);

    const ghostGeo = new THREE.BoxGeometry(1, 1, 1);
    ghostGeo.translate(0, 0.5, 0);
    this.ghost = new THREE.Mesh(ghostGeo, this.ghostMat);
    this.ghost.visible = false;
    this.ghost.renderOrder = 10;
    this.scene.add(this.ghost);

    const tileGeo = new THREE.BoxGeometry(0.92, 0.08, 0.92);
    tileGeo.translate(0, 0.08, 0);
    this.tileGhost = new THREE.InstancedMesh(tileGeo, this.ghostMat, 512);
    this.tileGhost.count = 0;
    this.tileGhost.renderOrder = 10;
    this.tileGhost.frustumCulled = false;
    this.scene.add(this.tileGhost);
    this.scene.add(this.overlay.group);

    this.isoCamera = new IsoCamera(this.renderer.domElement, halfMap());

    const onResize = () => {
      const w = container.clientWidth;
      const h = container.clientHeight;
      this.renderer.setSize(w, h);
      this.isoCamera.resize(w, h);
    };
    window.addEventListener('resize', onResize);
    onResize();
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  /** Yeni oyun veya kayıt yüklendiğinde dünyayı (gerekirse) yeniden kurar. */
  setWorld(state: GameState): void {
    const map = getMap(state);
    this.isoCamera.worldHalfSize = halfMap();
    if (this.world?.map !== map) {
      if (this.world) {
        const w = this.world;
        this.scene.remove(w.terrain.group, w.buildings.group, w.citizens.group, w.animals.group, w.effects.group);
        w.terrain.dispose();
        this.scene.remove(w.feast.group);
        w.feast.dispose();
        w.effects.dispose();
        w.buildings.dispose();
        w.citizens.dispose();
        w.animals.dispose();
      }
      const terrain = new TerrainView(map);
      const buildings = new BuildingsView(map);
      const citizens = new CitizensView(map,buildings);
      const animals = new AnimalsView();
      const effects = new EffectsView();
      const feast = new FeastView();
      this.scene.add(feast.group);
      this.scene.add(terrain.group, buildings.group, citizens.group, animals.group, effects.group);
      this.lightSeason = null;
      this.world = { map, terrain, buildings, citizens, animals, effects, feast };
      this.setQuality(this.quality);
    }
    this.isoCamera.lookAt(tileToWorldX(map.start.x), tileToWorldZ(map.start.y));
  }

  get currentQuality(): Quality {
    return this.quality;
  }

  /** Kameranın ekran sağı yönü (dünya x/z, birim): ses konumlandırma için. */
  cameraRight(): { x: number; z: number } {
    const e = this.isoCamera.camera.matrixWorld.elements;
    const len = Math.hypot(e[0]!, e[2]!) || 1;
    return { x: e[0]! / len, z: e[2]! / len };
  }

  /** Grafik kalitesini uygular (piksel oranı, gölge, süsler, parçacıklar). */
  setQuality(q: Quality): void {
    const details = graphicsDetails(q);
    const changedShadows = details.shadows !== this.renderer.shadowMap.enabled;
    this.quality = q;
    const cfg = QUALITY_SETTINGS[q];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.pixelRatio));
    this.renderer.shadowMap.enabled = details.shadows;
    this.sun.castShadow = details.shadows;
    if (this.sun.shadow.mapSize.x !== cfg.shadowMapSize) {
      this.sun.shadow.mapSize.set(cfg.shadowMapSize, cfg.shadowMapSize);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    if (changedShadows) {
      this.scene.traverse((o) => {
        if (o instanceof THREE.Mesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => (m.needsUpdate = true));
      });
    }
    this.world?.buildings.setQuality(q);
    this.world?.citizens.setQuality(q);
    this.world?.terrain.setDecorations(details.decorations,q);
    if (this.world) this.world.animals.showFish = details.fish;
    this.windEnabled = details.wind;
    shared.relief.value = details.relief;
    shared.waterDetail.value = details.water;
    this.world?.effects.setBudget(cfg.particles, details.lights ? Math.max(1,cfg.localLights) : 0);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
  }

  render(state: GameState, dt: number, speed: number): void {
    const w = this.world;
    if (!w) return;
    this.time += dt;
    shared.time.value = this.time;
    const season = dateFromTick(state.tick).season;
    this.snow = snowCover(state);
    shared.snow.value = this.snow;
    this.weather = weatherFor(state, this.snow);
    w.effects.weather = this.weather;
    const gust = 0.75 + 0.25 * Math.sin(this.time * 0.07) + 0.12 * Math.sin(this.time * 0.31);
    shared.wind.value = !this.windEnabled ? 0 : gust * (this.weather === 'rain' || this.weather === 'snow' ? 1.35 : 1);

    w.terrain.setSnow(this.snow);
    w.terrain.setSeason(season, this.lightSeason === null);
    w.terrain.update(dt);
    this.scene.background = w.terrain.sky;
    (this.scene.fog as THREE.Fog).color.copy(w.terrain.sky);
    this.applyLights(season, dt);

    w.buildings.sync(state);
    w.terrain.sync(state, w.buildings.waterContacts,this.weather==='rain',dt*speed);
    w.buildings.animate(dt, speed);
    this.isoCamera.update(dt);
    w.feast.update(state,this.quality,this.isoCamera.zoomHeight,dt*speed);
    w.citizens.update(state,dt,speed,this.isoCamera.camera,this.container.clientHeight);
    w.animals.update(state,dt,speed,w.citizens.visibleAgents(true),this.isoCamera.camera,this.quality);
    w.terrain.cull(this.isoCamera.camera);
    const f = this.isoCamera.focus;
    w.effects.update(state, w.buildings.smokeSources(state), w.buildings.lights, w.buildings.version, dt, f, this.isoCamera.camera);

    // Güneş ve gölge kutusu kamerayla birlikte gezer; kutu yakınlaştırmaya göre büyür.
    this.sun.position.set(f.x + 40, this.sunHeight, f.z - 15);
    this.sun.target.position.copy(f);
    const reach = THREE.MathUtils.clamp(this.isoCamera.zoomHeight * 0.95, 16, 60);
    const cam = this.sun.shadow.camera;
    if (Math.abs(cam.right - reach) > 0.5) {
      Object.assign(cam, { left: -reach, right: reach, top: reach, bottom: -reach });
      cam.updateProjectionMatrix();
    }

    this.renderer.render(this.scene, this.isoCamera.camera);
  }

  /** Mevsim ışığına yumuşak geçiş; yağışlı günlerde biraz kararır. */
  private applyLights(season: SeasonId, dt: number): void {
    const L = LIGHTS[season];
    const k = this.lightSeason === null ? 1 : Math.min(1, dt * 0.8);
    this.lightSeason = season;
    const dim = this.weather === 'rain' ? 0.72 : this.weather === 'snow' ? 0.85 : 1;
    const fog = this.scene.fog as THREE.Fog;
    fog.far += ((dim < 1 ? 398 : season === 'winter' ? 428 : 448) - fog.far) * k;
    this.sunHeight += (L.height - this.sunHeight) * k;
    this.sun.color.lerp(L.sun, k);
    this.sun.intensity += (L.sunI * dim - this.sun.intensity) * k;
    this.hemi.color.lerp(L.sky, k);
    this.hemi.groundColor.lerp(L.ground, k);
    this.hemi.intensity += (L.hemiI - this.hemi.intensity) * k;
  }

  private aim(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.isoCamera.camera);
  }

  /** Ekrandaki noktada görünen binanın kimliği (model yüksekliği hesaba katılır). */
  pickBuilding(clientX: number, clientY: number): number | null {
    if (!this.world) return null;
    this.aim(clientX, clientY);
    for (const hit of this.raycaster.intersectObjects(this.world.buildings.group.children, true)) {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
        if (!o.visible) break;
        if (typeof o.userData.buildingId === 'number') return o.userData.buildingId as number;
      }
    }
    return null;
  }

  /**
   * Ekrandaki noktaya en yakın köylü (dokunma için cömert bir yarıçapla).
   * Binaya girmiş köylüler seçilmez.
   */
  pickCitizen(clientX: number, clientY: number, radiusPx = 26): number | null {
    if (!this.world) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector3();
    let best: number | null = null;
    let bestD = radiusPx * radiusPx;
    for (const a of this.world.citizens.visibleAgents()) {
      v.set(a.x, 0.3, a.z).project(this.isoCamera.camera);
      const sx = rect.left + ((v.x + 1) / 2) * rect.width;
      const sy = rect.top + ((1 - v.y) / 2) * rect.height;
      const d = (sx - clientX) ** 2 + (sy - clientY) ** 2;
      if (d < bestD) {
        bestD = d;
        best = a.id;
      }
    }
    return best;
  }

  /** Seçili köylünün ayağının altında halka. */
  drawPortrait(state: GameState, citizen: GameState['citizens'][number], canvas: HTMLCanvasElement): void {
    this.world?.citizens.drawPortrait(this.renderer, state, citizen, canvas);
  }

  selectCitizen(id: number | null): void {
    if (this.world) this.world.citizens.selectedId = id;
  }

  /** Takip kamerası: köylünün bulunduğu yere yumuşakça kayar. Köylü görünmüyorsa false. */
  followCitizen(id: number, dt: number): boolean {
    const p = this.world?.citizens.positionOf(id);
    if (!p) return false;
    const f = this.isoCamera.focus;
    const k = Math.min(1, dt * 4);
    this.isoCamera.panTo(f.x + (p.x - f.x) * k, f.z + (p.z - f.z) * k);
    return true;
  }

  /** Ekrandaki noktanın altındaki karo. */
  pickTile(clientX: number, clientY: number): { x: number; y: number } | null {
    this.aim(clientX, clientY);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    return worldToTile(hit.x, hit.z);
  }

  /** Kameranın baktığı karo (mobilde hayalet önizleme buraya konur). */
  centerTile(): { x: number; y: number } {
    const f = this.isoCamera.focus;
    return worldToTile(f.x, f.z);
  }

  /** Kamerayı bir karoya kaydırır (ör. köylü kartından "haritada göster"). */
  focusTile(x: number, y: number): void {
    this.isoCamera.panTo(tileToWorldX(x), tileToWorldZ(y));
  }

  showGhost(type: BuildingType, site: Site, valid: boolean): void {
    const r = footprintOf(type, site);
    this.tileGhost.count = 0;
    this.ghost.visible = true;
    this.ghost.position.set(tileToWorldX(r.x + r.w / 2), 0, tileToWorldZ(r.y + r.h / 2));
    this.ghost.scale.set(r.w, type === 'field' ? 0.15 : 1.2, r.h);
    this.ghostMat.color.setHex(valid ? 0x22c55e : 0xef4444);
  }

  /** Yol çizerken geçeceği karoları gösterir. */
  showTileGhost(tiles: readonly { x: number; y: number }[], valid: boolean): void {
    const m = new THREE.Matrix4();
    const n = Math.min(tiles.length, 512);
    for (let i = 0; i < n; i++) {
      const t = tiles[i]!;
      m.makeTranslation(tileToWorldX(t.x + 0.5), 0, tileToWorldZ(t.y + 0.5));
      this.tileGhost.setMatrixAt(i, m);
    }
    this.tileGhost.count = n;
    this.tileGhost.instanceMatrix.needsUpdate = true;
    this.ghost.visible = false;
    this.ghostMat.color.setHex(valid ? 0x22c55e : 0xef4444);
  }

  hideGhost(): void {
    this.ghost.visible = false;
    this.tileGhost.count = 0;
  }

  select(buildingId: number | null): void {
    this.world?.buildings.select(buildingId);
  }

  /** İş yerinden işçilerin evlerine giden yollar (anahtar değişmedikçe yeniden çizilmez). */
  showRoutes(key: string, routes: readonly Int32Array[]): void {
    this.overlay.setRoutes(key, routes);
  }

  /** Depo hizmet alanı; null gizler. */
  showArea(key: string, area: Parameters<OverlayView['setArea']>[1]): void {
    this.overlay.setArea(key, area);
  }

  /** Kayıt önizlemesi için küçük ekran görüntüsü (JPEG data URL). */
  thumbnail(state: GameState, width = 192, height = 108): string {
    this.render(state, 0, 0);
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const ctx = out.getContext('2d');
    if (!ctx) return '';
    const src = this.canvas;
    const scale = Math.max(width / src.width, height / src.height);
    const sw = width / scale;
    const sh = height / scale;
    ctx.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, width, height);
    return out.toDataURL('image/jpeg', 0.7);
  }
}
