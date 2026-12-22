import * as THREE from 'three';
import { WILD, WILD_RETURN_YEARS } from '../data/wild';
import { yearsToTicks } from '../sim/calendar';
import { TICKS_PER_MONTH } from '../data/calendar';
import { dateFromTick } from '../sim/calendar';
import { layoutGrids } from '../sim/placement';
import type { GameState } from '../sim/state';
import { isRipe, liveWildSpots, wildLeft } from '../sim/wild';
import { tileHash, tileToWorldX, tileToWorldZ } from './coords';
import { wildModels } from './animal-models';
import { lambert } from './kit';
import { crownFruit, FRUIT_ON_TREE } from './fruit';
import { CulledInstances, type CellView } from './culled';
import { orchardWood, broadleafModels, bushModels, NATURE, rockModels } from './nature-models';

/**
 * Toplanabilir harita nesneleri ve topla / kes emirleri (M10 aşama 2). Durumu OKUR:
 * böğürtlen çalısı (olgunken meyveli), yabani elma ağacı (olgunken elmalı), mantar ve şifalı
 * ot (yalnızca olgunken), taş yığını (kalan miktarla küçülür). Emir alanları sarı çerçeve.
 */

const FRUIT = lambert(0xffffff, { vertexColors: true });
const ORDER_LINE = new THREE.LineBasicMaterial({ color: 0xf5c542, transparent: true, opacity: 0.9, depthTest: false });
const CLEAR_LINE = new THREE.LineBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.95, depthTest: false });

export class WildView {
  readonly group = new THREE.Group();
  private readonly bushes: CulledInstances;
  private readonly berries: CulledInstances;
  private readonly appleTrunks: CulledInstances;
  private readonly appleCrowns: CulledInstances;
  private readonly apples: CulledInstances;
  private readonly mushrooms: CulledInstances;
  private readonly herbs: CulledInstances;
  private readonly stones: CulledInstances[];
  private readonly batches: CulledInstances[] = [];
  private readonly outline = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(),
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(1, 0, 1),
    new THREE.Vector3(0, 0, 1),
  ]);
  private readonly orders = new THREE.Group();
  private key = '';
  private orderKey = '';

  constructor() {
    const mk = (g: THREE.BufferGeometry, mat: THREE.Material, n: number, shadow = true) => {
      const m = new CulledInstances(g, mat, shadow, n);
      this.batches.push(m);
      this.group.add(m.group);
      return m;
    };
    const wm = wildModels();
    this.bushes = mk(bushModels()[2]!, NATURE.bush, 1500);
    this.berries = mk(wm.berries, FRUIT, 1500, false);
    const tree = broadleafModels()[0]!;
    this.appleTrunks = mk(orchardWood(), NATURE.bark, 400);
    this.appleCrowns = mk(tree.crown, NATURE.leaves, 400);
    this.apples = mk(crownFruit(tree.crown, 13, 0.125, [0xc63228, 0xb82c24, 0xf4aa34, 0xc63228]), FRUIT_ON_TREE, 400, false);
    this.mushrooms = mk(wm.mushrooms, FRUIT, 2500, false);
    this.herbs = mk(wm.herbs, FRUIT, 800, false);
    this.stones = rockModels().map((g) => mk(g, NATURE.rock, 200));
    this.orders.renderOrder = 5;
    this.group.add(this.orders);
  }

  cull(cells: CellView, changed: boolean) {
    for (const b of this.batches) b.apply(cells, changed);
  }

  setVisible(on: boolean): void {
    this.group.visible = on;
  }

  /** Ucuz anahtarla yalnızca toplama, ay ya da yerleşim değişince yeniden kurulur. */
  sync(state: GameState): void {
    this.syncOrders(state);
    const key = `${state.wild?.rev ?? 0}|${Math.floor(state.tick / TICKS_PER_MONTH)}|${state.layoutVersion}|${Object.keys(state.trees.felled).length}|${Object.keys(state.trees.planted).length}|${Object.keys(state.trees.cleared ?? {}).length}`;
    if (key === this.key) return;
    this.key = key;
    const month = dateFromTick(state.tick).month;
    const grids = layoutGrids(state);
    // Yıkılan binanın yerinde çalı ve meyve ağacı birkaç yıl sonra çıkar.
    const back = state.tick - yearsToTicks(WILD_RETURN_YEARS);
    const gone = (i: number) => (state.wild?.gone?.[i] ?? -Infinity) > back;
    const all = [this.bushes, this.berries, this.appleTrunks, this.appleCrowns, this.apples, this.mushrooms, this.herbs, ...this.stones];
    for (const m of all) m.reset();
    const mat = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const put = (mesh: CulledInstances, x: number, y: number, s: number) => {
      pos.set(tileToWorldX(x + 0.3 + tileHash(x, y, 71) * 0.4), 0, tileToWorldZ(y + 0.3 + tileHash(x, y, 72) * 0.4));
      q.setFromAxisAngle(up, tileHash(x, y, 73) * Math.PI * 2);
      sc.setScalar(s);
      mesh.add(x, y, mat.compose(pos, q, sc));
    };
    for (const sp of liveWildSpots(state)) {
      if (grids.occupancy[sp.i] !== 0 || grids.road[sp.i]) continue;
      const left = wildLeft(state, sp.i, month);
      const ripe = isRipe(sp.kind, month) && left > 0;
      const size = 0.85 + tileHash(sp.x, sp.y, 74) * 0.35;
      switch (sp.kind) {
        case 'berry':
          if (state.trees.cleared?.[sp.i] !== undefined || (left <= 0 && !isRipe(sp.kind, month) && gone(sp.i))) break;
          put(this.bushes, sp.x, sp.y, size);
          if (ripe) put(this.berries, sp.x, sp.y, size);
          break;
        case 'apple':
          if (state.trees.cleared?.[sp.i] !== undefined || (left <= 0 && !isRipe(sp.kind, month) && gone(sp.i))) break;
          put(this.appleTrunks, sp.x, sp.y, size * 0.75);
          put(this.appleCrowns, sp.x, sp.y, size * 0.75);
          if (ripe) put(this.apples, sp.x, sp.y, size * 0.75);
          break;
        case 'mushroom':
          // Ağaç altında görünsün diye iri.
          if (ripe) put(this.mushrooms, sp.x, sp.y, size * 1.8);
          break;
        case 'herb':
          if (ripe) put(this.herbs, sp.x, sp.y, size);
          break;
        case 'stones': {
          if (left <= 0) break;
          // Yığın azaldıkça küçülür.
          const k = 0.45 + 0.55 * (left / WILD.stones.amount);
          const set = this.stones[Math.floor(tileHash(sp.x, sp.y, 75) * this.stones.length)]!;
          put(set, sp.x, sp.y, 0.7 * k);
          break;
        }
      }
    }
    for (const m of all) {
      m.finish();
    }
  }

  /** Emir alanlarının çerçevesi. */
  private syncOrders(state: GameState): void {
    const list = state.orders ?? [];
    const key = list.map((o) => o.id).join(',');
    if (key === this.orderKey) return;
    this.orderKey = key;
    this.orders.clear();
    for (const o of list) {
      const line = new THREE.LineLoop(this.outline, o.clear ? CLEAR_LINE : ORDER_LINE);
      line.position.set(tileToWorldX(o.x), 0.12, tileToWorldZ(o.y));
      line.scale.set(o.w, 1, o.h);
      line.renderOrder = 5;
      this.orders.add(line);
    }
  }

  dispose(): void {
    this.outline.dispose();
  }
}
