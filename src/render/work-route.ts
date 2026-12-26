import type { BuildingType } from '../data/buildings';
import { TERRAIN } from '../data/map';
import { mapSize, tileIndex, inBounds, type WorldMap } from '../sim/map';
import { buildingRect, type Grids } from '../sim/placement';
import { PLACES } from '../sim/festivals';
import type { AgentLeg, Building, GameState } from '../sim/state';
import { hasTree } from '../sim/trees';
import { tileHash } from './coords';
import { waterSide } from './buildings-view';
import type { ConstructionSite } from './construction';
import type { Role } from './citizen-models';

export const professions: Partial<Record<BuildingType, Role>> = {
  builder_hut: 'builder',
  sawmill: 'builder',
  field: 'farmer',
  orchard: 'farmer',
  pasture: 'farmer',
  woodcutter_camp: 'forester',
  firewood_splitter: 'forester',
  forester_lodge: 'forester',
  iron_mine: 'miner',
  quarry: 'miner',
  clay_pit: 'miner',
  brick_kiln: 'smith',
  blacksmith: 'smith',
  smelter: 'smith',
  hunter_cabin: 'hunter',
  chapel: 'cleric',
  church: 'cleric',
  school: 'cleric',
  monastery: 'cleric',
  trading_post: 'trader',
  market: 'trader',
  storehouse: 'trader',
  granary: 'trader',
};

// Sol yığın, tezgâh ve sağ yığın önünde durulacak yerler. Koordinatlar
// ilgili atölye modellerindeki örs, sehpa, tekne ve kasa konumlarına göre.
const workshops: Partial<Record<BuildingType, readonly [number, number, number, number, number, number]>> = {
  blacksmith: [-0.64, 0.86, -0.06, 0.85, 0.56, 0.87],
  sawmill: [-0.61, 1.02, 0.02, 0.91, 0.81, 1.08],
  smelter: [-0.64, 0.86, 0.04, 1.02, 0.65, 0.92],
  builder_hut: [-0.78, 0.42, 0.05, 0.35, 0.68, 0.56],
  tannery: [-0.72, 0.58, -0.32, 0.16, 0.47, 0.78],
  market: [-1.26, 1.35, 0, 1.31, 1.26, 1.35],
};

interface Station {
  x: number;
  z: number;
  y: number;
  heading: number;
  stay: number;
  pile: boolean;
  climb: boolean;
}

/** Aynı istasyonu ilk seçen çalışır. Sonradan gelenler boş bir sonrakine geçer. */
export class WorkCrew {
  size = 0;
  get crowded() {
    return this.size > 6;
  }
  readonly assigned: Station[] = [];

  occupied(p: Station): boolean {
    for (let i = 0; i < this.assigned.length; i++) {
      const other = this.assigned[i]!;
      if ((p.x - other.x) ** 2 + (p.z - other.z) ** 2 + (p.y - other.y) ** 2 < 0.29 ** 2) return true;
    }
    return false;
  }
}

export function sitePhase(site?: ConstructionSite): number {
  if (!site) return 0;
  const p = site.progress;
  return p < 0.2 ? 1 : p < 0.42 ? 2 : p < 0.56 ? 3 : p < 0.95 ? 4 : 5;
}

/** Simülasyondaki aynı vardiya içinde, modelin gerçek çalışma noktaları arasında dolaş. */
export class WorkRoute {
  private readonly points: Station[] = [];
  private count = 0;
  private index = 0;
  private direction = 1;
  private wait = 0;
  private loop = false;
  crowded = false;
  phase = 0;
  tree = -1;
  field = false;
  workshop = false;
  valid = false;

  get target(): Station {
    return this.points[this.index]!;
  }

  private add(x: number, z: number, heading: number, stay = 1.3, y = 0, pile = false, climb = false) {
    let p = this.points[this.count];
    if (!p) this.points.push((p = { x, z, heading, stay, y, pile, climb }));
    else {
      p.x = x;
      p.z = z;
      p.heading = heading;
      p.stay = stay;
      p.y = y;
      p.pile = pile;
      p.climb = climb;
    }
    this.count++;
  }

  private perimeter(b: Building, site: ConstructionSite | undefined, id: number, low: boolean) {
    const r = buildingRect(b);
    const cx = r.x + r.w / 2,
      cz = r.y + r.h / 2;
    const bounds = site?.footing;
    const base = (this.phase === 2 || this.phase === 5) && bounds && !bounds.isEmpty() ? bounds : undefined;
    const frame = !!site?.deck && this.phase >= 3 && this.phase < 5;
    const w = frame ? r.w - 0.24 : r.w;
    const d = frame ? r.h - 0.24 : r.h;
    const left = base ? cx + base.min.x : cx - w / 2,
      right = base ? cx + base.max.x : cx + w / 2;
    const back = base ? cz + base.min.z : cz - d / 2,
      front = base ? cz + base.max.z : cz + d / 2;
    // Aynı dikmeyi paylaşan işçilerin duruşu birbirinden biraz ayrılsın.
    const gap = 0.245;
    const stagger = ((id % 3) - 1) * 0.075;
    const aim = frame ? Math.atan2(stagger, gap) : 0;
    const half = (right - left) / 2,
      mid = (right + left) / 2;
    const offset = frame ? half * 0.68 : half * 0.72;
    const turn = Math.PI / 2;
    this.loop = true;
    if (this.crowded) {
      // Büyük ekiplerde kenarları omuz genişliğinden daha geniş aralıklara böl.
      // Köşeler birer geçiş noktası, istifler sağ ve sol kenardadır.
      const nx = Math.max(2, Math.ceil((right - left) / 0.41));
      const nz = Math.max(2, Math.ceil((front - back) / 0.41));
      const span = (right - left) / nx,
        depth = (front - back) / nz;
      this.add(left - gap, back - gap, 0, 0);
      for (let i = 0; i < nx; i++) this.add(left + (i + 0.5) * span, back - gap, -turn);
      this.add(right + gap, back - gap, 0, 0);
      for (let i = 0; i < nz; i++) {
        const pile = i === 0 || i === nz - 1;
        this.add(right + gap, back + (i + 0.5) * depth, Math.PI, 1.3, 0, pile);
      }
      this.add(right + gap, front + gap, 0, 0);
      for (let i = 0; i < nx; i++) {
        this.add(right - (i + 0.5) * span, front + gap, turn);
        if (i === 0 && site && this.phase === 4 && frame && id % 3 === 0) this.ladder(site, mid, offset, front);
      }
      this.add(left - gap, front + gap, 0, 0);
      for (let i = 0; i < nz; i++) this.add(left - gap, front - (i + 0.5) * depth, 0, 1.3, 0, i === Math.floor(nz / 2));
      return;
    }
    // Köşe geçişlerinde çalışılmaz. Düz kenarlarda gerçek dikmelere dönülür.
    this.add(left - gap, back - gap, 0, 0);
    this.add(frame ? left + stagger : mid - half * 0.65 + stagger, back - gap, -turn - aim);
    this.add(frame ? right + stagger : mid + half * 0.65 + stagger, back - gap, -turn - aim);
    this.add(right + gap, back - gap, 0, 0);
    if (frame && d > 2 && !low) this.add(right + gap, back + 0.31, Math.PI);
    else this.add(right + gap, back + 0.42, Math.PI, 0.72, 0, true);
    this.add(right + gap, front - gap, Math.PI, 0.72, 0, true);
    this.add(right + gap, front + gap, 0, 0);
    this.add(mid + offset + stagger, front + gap, turn + aim);
    if (site && this.phase === 4 && frame && id % 3 === 0) this.ladder(site, mid, offset, front);
    this.add(mid - offset + stagger, front + gap, turn + aim);
    this.add(left - gap, front + gap, 0, 0);
    this.add(left - gap, (back + front) / 2, 0, 0.82, 0, true);
  }

  private ladder(site: ConstructionSite, mid: number, offset: number, front: number) {
    const turn = Math.PI / 2;
    // Merdiven tabanı ve üst sahanlık, construction.walkway ile aynı ölçüler.
    const ladder = mid + offset - ((2 * offset) / Math.ceil((2 * offset) / 1.26)) * 0.34;
    const run = Math.min(0.38, site.deck * 0.37);
    this.add(ladder, front + 0.065 + run, turn, 0.12);
    this.add(ladder, front + 0.065, turn, 0, site.deck, false, true);
    this.add(ladder, front - 0.095, turn, 1.27, site.deck + 0.045);
    this.add(ladder, front + 0.065, turn, 0, site.deck);
    this.add(ladder, front + 0.065 + run, turn, 0, 0, false, true);
  }

  private rows(job: Building) {
    this.field = true;
    const r = buildingRect(job);
    if (!job.mask?.length) {
      for (let row = 0; row < r.h * 2; row++) {
        const z = r.y + 0.25 + row * 0.5;
        const a = r.x + 0.27,
          b = r.x + r.w - 0.27;
        this.add(row % 2 ? b : a, z, 0, 0, 0.043);
        this.add(row % 2 ? a : b, z, 0, 0.16, 0.043);
      }
      return;
    }
    // Girintili tarlada yalnız komşu boyalı karolara geç, çıkmazdan geri dön.
    const tiles = new Set(job.mask),
      stack = [job.mask[0]!],
      size = mapSize();
    while (stack.length) {
      const i = stack[stack.length - 1]!;
      const x = i % size,
        z = Math.floor(i / size);
      this.add(x + 0.5, z + 0.5, 0, 0.08, 0.043);
      tiles.delete(i);
      const delta = z % 2 ? 1 : -1;
      const next = tiles.has(i + delta)
        ? i + delta
        : tiles.has(i - delta)
          ? i - delta
          : tiles.has(i + size)
            ? i + size
            : tiles.has(i - size)
              ? i - size
              : -1;
      if (next < 0) stack.pop();
      else stack.push(next);
    }
  }

  reset(
    state: GameState,
    map: WorldMap,
    grids: Grids,
    b: Building | undefined,
    leg: AgentLeg,
    id: number,
    x: number,
    z: number,
    site: ConstructionSite | undefined,
    low: boolean,
    winter: boolean,
    crew?: WorkCrew,
    initial = false,
    child = false,
  ) {
    this.crowded = crew?.crowded ?? false;
    this.count = this.index = this.wait = 0;
    this.tree = -1;
    this.loop = this.field = this.workshop = false;
    this.direction = 1;
    this.phase = sitePhase(site);
    const tx = leg.to.x + 0.5,
      tz = leg.to.y + 0.5;
    if (leg.kind === 'site' || leg.act === 'hammer') {
      if (b && (!b.complete || b.upgrade)) {
        if (b.mask?.length) {
          const size = mapSize(),
            cells = new Set(b.mask);
          for (const k of cells) {
            const a = k % size,
              c = Math.floor(k / size);
            if (!cells.has(k - size)) this.add(a + 0.5, c - 0.23, -Math.PI / 2);
            if (!cells.has(k + size)) this.add(a + 0.5, c + 1.23, Math.PI / 2);
          }
        } else this.perimeter(b, site, id, low);
      }
    } else if (b?.type === 'field' && leg.act === 'dig') this.rows(b);
    else if ((b?.type === 'orchard' || b?.type === 'pasture') && leg.kind === 'work' && !leg.carry && !leg.effect && leg.stay > 18) {
      // Çit içindeki iş noktalarına kapıdan devam et. Çıkışta aynı eşiğe dönülür.
      const r = buildingRect(b),
        cx = r.x + r.w / 2,
        cz = r.y + r.h / 2;
      const side = id % 2 ? 1 : -1;
      const aisle = b.type === 'orchard' ? 0.78 : 1.24;
      this.add(cx - 0.2, cz + r.h / 2 - 0.84, Math.PI / 2, 1, 0.03);
      this.add(cx + side * aisle, cz + 0.84, Math.PI / 2, 1.8, 0.03);
      this.add(cx + side * aisle, cz - 0.12, side > 0 ? 0 : Math.PI, 1.6, 0.03);
    } else if (leg.act === 'fish' && b) {
      const r = buildingRect(b),
        dir = waterSide(map, r);
      const along = (dir.x ? r.w : r.h) / 2 + 1.39;
      const side = (dir.x ? r.h : r.w) / 2 - 0.62 + ((id % 3) - 1) * 0.15;
      this.add(r.x + r.w / 2 + dir.x * along + dir.z * side, r.y + r.h / 2 + dir.z * along - dir.x * side, Math.atan2(-dir.z, dir.x), 1, 0.14);
    } else if (leg.act === 'chop' && b?.type === 'firewood_splitter') {
      this.add(b.x + b.w / 2 + 0.25, b.y + b.h / 2 + 0.89, Math.PI / 2);
    } else if (leg.act === 'chop' || leg.act === 'mine') {
      const chop = leg.act === 'chop';
      let best = Infinity,
        px = 0,
        pz = 0;
      for (let a = leg.to.x - 3; a <= leg.to.x + 3; a++)
        for (let c = leg.to.y - 3; c <= leg.to.y + 3; c++) {
          if (!inBounds(a, c)) continue;
          const i = tileIndex(a, c);
          if (chop ? !hasTree(state, map, grids, i) : map.terrain[i] !== TERRAIN.rock) continue;
          const dist = (a - leg.to.x) ** 2 + (c - leg.to.y) ** 2;
          if (dist >= best) continue;
          best = dist;
          this.tree = chop ? i : -1;
          px = a + (chop ? 0.25 + tileHash(a, c, 1) * 0.5 : 0.5);
          pz = c + (chop ? 0.25 + tileHash(a, c, 2) * 0.5 : 0.5);
        }
      if (best < Infinity) {
        const angle = Math.atan2(pz - tz, tx - px) + Math.PI;
        const gap = chop ? 0.425 : 0.64;
        this.add(px - gap * Math.cos(angle), pz + gap * Math.sin(angle), angle);
      } else if (chop && b?.type === 'woodcutter_camp') this.add(b.x + b.w / 2 + 0.18, b.y + b.h / 2 + 0.84, Math.PI / 2);
    } else if (leg.kind === 'square') {
      const square = state.buildings.find((o) => o.type === 'town_square');
      const spot = leg.festivalSlot === undefined ? undefined : PLACES[leg.festivalSlot];
      if (square && spot) {
        const [dx, dz] = spot;
        this.add(square.x + 2 + dx, square.y + 2 + dz, Math.atan2(dz, -dx), 1, 0.025);
        // Çocuklar ateşe yaklaşmadan, kendi yerlerinin iki yanında adımlasın.
        if (child && leg.festivalSlot !== 0) {
          const shift = 0.19 / Math.hypot(dx, dz);
          for (const side of [-1, 1]) {
            const x = dx + dz * shift * side, z = dz - dx * shift * side;
            this.add(square.x + 2 + x, square.y + 2 + z, Math.atan2(z, -x), 0.85, 0.025);
          }
        }
      } else if (square) {
        const a = id * 2.4,
          rad = winter ? 0.92 : 1.35;
        this.add(square.x + square.w / 2 + Math.cos(a) * rad, square.y + square.h / 2 - Math.sin(a) * rad, a + Math.PI, 1, 0.052);
      }
    } else if (b && leg.kind === 'work' && leg.stay > 18 && !leg.carry && !leg.effect && workshops[b.type]) {
      this.workshop = true;
      const r = buildingRect(b),
        points = workshops[b.type]!;
      const rotated = r.h > r.w && (b.type === 'market' || b.type === 'sawmill');
      for (let i = 0; i < 6; i += 2) {
        const dx = points[i]!,
          dz = points[i + 1]!;
        this.add(r.x + r.w / 2 + (rotated ? dz : dx), r.y + r.h / 2 + (rotated ? -dx : dz), rotated ? Math.PI : Math.PI / 2, 1.4, 0.024, i !== 2);
      }
    }
    this.valid = this.count > 0;
    let nearest = Infinity;
    for (let i = 0; i < this.count; i++) {
      const p = this.points[i]!;
      if (p.climb || p.y > 0.2 || (!p.stay && !this.field)) continue;
      // Kayıt yüklenirken boş istasyon seç. Yürüyerek varışta karşı duvara kestirme yapma.
      const busy = crew?.occupied(p) ? (initial ? 1e4 : 1) : 0;
      const dist = (x - p.x) ** 2 + (z - p.z) ** 2 + 0.08 * tileHash(i, id, 6) + busy;
      if (dist < nearest) {
        nearest = dist;
        this.index = i;
      }
    }
  }

  advance(dt: number, skip = false) {
    if (this.count < 2 || dt <= 0) return;
    this.wait += dt;
    if (!skip && this.wait < this.target.stay) return;
    this.wait = 0;
    if (this.loop) this.index = (this.index + 1) % this.count;
    else {
      if (this.index === 0) this.direction = 1;
      if (this.index === this.count - 1) this.direction = -1;
      this.index += this.direction;
    }
  }
}
