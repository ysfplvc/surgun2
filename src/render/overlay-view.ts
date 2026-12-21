import * as THREE from 'three';
import { mapSize } from '../sim/map';
import { tileToWorldX, tileToWorldZ } from './coords';

/**
 * Harita üstü bilgi katmanı (M11 aşama 3): iş yerinden işçilerin evlerine giden yollar ve
 * depo hizmet alanı. Durumu OKUR; çizgiler zeminin biraz üstünde, her şeyin önünde çizilir.
 */
export class OverlayView {
  readonly group = new THREE.Group();
  private readonly routeMat = new THREE.LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.95, depthTest: false });
  private readonly areaMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9, depthTest: false });
  private readonly fillMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.1, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  private readonly markMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, depthTest: false, depthWrite: false });
  private readonly dotMat = new THREE.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false });
  private routes: THREE.Group | null = null;
  private area: THREE.Group | null = null;
  private routesKey = '';
  private areaKey = '';

  constructor() {
    this.group.renderOrder = 20;
  }

  /** Rotaları (karo dizini dizileri) çizer; boş liste katmanı temizler. */
  setRoutes(key: string, routes: readonly Int32Array[]): void {
    if (key === this.routesKey) return;
    this.routesKey = key;
    this.clearRoutes();
    if (routes.length === 0) return;
    const pts: number[] = [];
    const s = mapSize();
    const tiles = new Set<number>();
    for (const r of routes) {
      for (let k = 1; k < r.length; k++) {
        const a = r[k - 1]!;
        const b = r[k]!;
        pts.push(tileToWorldX((a % s) + 0.5), 0.35, tileToWorldZ(Math.floor(a / s) + 0.5));
        pts.push(tileToWorldX((b % s) + 0.5), 0.35, tileToWorldZ(Math.floor(b / s) + 0.5));
      }
      for (const i of r) tiles.add(i);
    }
    const g = new THREE.Group();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const line = new THREE.LineSegments(geo, this.routeMat);
    line.renderOrder = 20;
    line.frustumCulled = false;
    g.add(line);
    // Karo başına yassı işaret: ince çizgi telefonda zor görünür.
    const dot = new THREE.PlaneGeometry(0.42, 0.42);
    dot.rotateX(-Math.PI / 2);
    const dots = new THREE.InstancedMesh(dot, this.dotMat, tiles.size);
    const m = new THREE.Matrix4();
    let n = 0;
    for (const i of tiles) dots.setMatrixAt(n++, m.makeTranslation(tileToWorldX((i % s) + 0.5), 0.36, tileToWorldZ(Math.floor(i / s) + 0.5)));
    dots.renderOrder = 20;
    dots.frustumCulled = false;
    g.add(dots);
    this.routes = g;
    this.group.add(g);
  }

  /**
   * Hizmet alanı: merkezden yarıçaplı daire ve alandaki binaların üstünde yarı saydam işaret.
   */
  setArea(key: string, area: { cx: number; cy: number; radius: number; marks: readonly { x: number; y: number; w: number; h: number }[] } | null): void {
    if (key === this.areaKey) return;
    this.areaKey = key;
    this.clearArea();
    if (!area) return;
    const g = new THREE.Group();
    const { cx, cy, radius: r } = area;
    const y = 0.3;
    const pts = Array.from({ length: 65 }, (_, i) => {
      const a = (i / 64) * Math.PI * 2;
      return new THREE.Vector3(tileToWorldX(cx + Math.cos(a) * r), y, tileToWorldZ(cy + Math.sin(a) * r));
    });
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), this.areaMat);
    line.renderOrder = 20;
    line.frustumCulled = false;
    g.add(line);
    // Alanın içi hafif boyanır (ince çizgi telefonda zor seçilir).
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, p.z)));
    const fillGeo = new THREE.ShapeGeometry(shape);
    fillGeo.rotateX(Math.PI / 2);
    fillGeo.translate(0, y, 0);
    const fill = new THREE.Mesh(fillGeo, this.fillMat);
    fill.renderOrder = 18;
    fill.frustumCulled = false;
    g.add(fill);
    const box = new THREE.PlaneGeometry(1, 1);
    box.rotateX(-Math.PI / 2);
    for (const m of area.marks) {
      const mesh = new THREE.Mesh(box, this.markMat);
      mesh.position.set(tileToWorldX(m.x + m.w / 2), 0.4, tileToWorldZ(m.y + m.h / 2));
      mesh.scale.set(m.w, 1, m.h);
      mesh.renderOrder = 19;
      g.add(mesh);
    }
    this.area = g;
    this.group.add(g);
  }

  private clearRoutes(): void {
    if (!this.routes) return;
    this.group.remove(this.routes);
    this.routes.traverse((o) => {
      if (o instanceof THREE.LineSegments || o instanceof THREE.InstancedMesh) o.geometry.dispose();
    });
    this.routes = null;
  }

  private clearArea(): void {
    if (!this.area) return;
    this.group.remove(this.area);
    const geos = new Set<THREE.BufferGeometry>();
    this.area.traverse((o) => {
      if (o instanceof THREE.Line || o instanceof THREE.Mesh) geos.add(o.geometry);
    });
    for (const g of geos) g.dispose();
    this.area = null;
  }
}
