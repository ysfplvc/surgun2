import { BUILDINGS, type BuildingType } from '../../data/buildings';
import { BEER_PER_PERSON_DAY, HEALER_PATIENTS_PER_DAY } from '../../data/society';
import { BATH_FIREWOOD_PER_DAY } from '../../data/progress';
import { HERBALISM_HEALER_FACTOR } from '../../data/tech';
import { hasTech } from '../progress';
import { occupancyByHome } from '../queries';
import type { Building, GameState } from '../state';
import type { WorkDay } from './production';

/**
 * Hizmet binaları (GDD 10, 11): kuyu, şapel, meyhane belirli yarıçaptaki
 * evlere hizmet eder; şifacı köyün tamamına bakar.
 *
 * Yarıçap geometrisi yerleşim sürümüne göre önbelleğe alınır (durumdan
 * türetilir); "çalışıyor mu" (rahip var mı, bira var mı) her gün belirlenir.
 */

/** Binaların merkezleri arası uzaklık (karo). */
export function centerDistance(a: Building, b: Building): number {
  const ax = a.x + (a.rot ? a.h : a.w) / 2;
  const ay = a.y + (a.rot ? a.w : a.h) / 2;
  const bx = b.x + (b.rot ? b.h : b.w) / 2;
  const by = b.y + (b.rot ? b.w : b.h) / 2;
  return Math.hypot(ax - bx, ay - by);
}

/** `target` binası, `type` türünde bir hizmet binasının yarıçapında mı? */
export function inServiceRange(state: GameState, target: Building, type: BuildingType, active?: (b: Building) => boolean): boolean {
  const radius = BUILDINGS[type].radius ?? 0;
  for (const s of state.buildings) {
    if (s.type !== type || !s.complete) continue;
    if (active && !active(s)) continue;
    if (centerDistance(s, target) <= radius) return true;
  }
  return false;
}

type RangeCache = { version: number; byType: Map<BuildingType, Map<number, number[]>> };
const rangeCache = new WeakMap<GameState, RangeCache>();

/** Ev kimliği → yarıçapında olan `type` binalarının kimlikleri (yalnızca tamamlanmış binalar). */
function homesInRange(state: GameState, type: BuildingType): Map<number, number[]> {
  let cache = rangeCache.get(state);
  if (!cache || cache.version !== state.layoutVersion) {
    cache = { version: state.layoutVersion, byType: new Map() };
    rangeCache.set(state, cache);
  }
  let map = cache.byType.get(type);
  if (map) return map;
  map = new Map();
  const radius = BUILDINGS[type].radius ?? 0;
  const services = state.buildings.filter((b) => b.type === type && b.complete);
  for (const home of state.buildings) {
    if (!home.complete || !BUILDINGS[home.type].housing) continue;
    const ids = services.filter((s) => centerDistance(s, home) <= radius).map((s) => s.id);
    if (ids.length) map.set(home.id, ids);
  }
  cache.byType.set(type, map);
  return map;
}

/** Köyde işleyen (rahibi olan) bir şapel ya da kilise var mı? */
export function hasPriest(state: GameState): boolean {
  const chapels = new Set(state.buildings.filter((b) => (b.type === 'chapel' || b.type === 'church') && b.complete).map((b) => b.id));
  return chapels.size > 0 && state.citizens.some((c) => c.jobBuildingId !== null && chapels.has(c.jobBuildingId));
}

/** En az bir işçisi atanmış binalar. */
export function staffedBuildings(state: GameState): Set<number> {
  const set = new Set<number>();
  for (const c of state.citizens) if (c.jobBuildingId !== null) set.add(c.jobBuildingId);
  return set;
}

export interface ServiceCoverage {
  /** Kuyunun yarıçapındaki evler. */
  well: Set<number>;
  /** Rahibi olan şapelin yarıçapındaki evler. */
  chapel: Set<number>;
  /** Bugün birası olan meyhanenin yarıçapındaki evler. */
  tavern: Set<number>;
  /** Köyde rahip var mı? (Düğün ve cenaze, GDD 11.1) */
  priest: boolean;
  /** Şifacıların bugün bakabileceği hasta sayısı. */
  healerCapacity: number;
  /** M6: rahipli kilisenin, pazarcılı pazarın, öğretmenli okulun, işleyen hamamın yarıçapındaki evler. */
  church: Set<number>;
  market: Set<number>;
  school: Set<number>;
  bath: Set<number>;
}

/** `type` binalarından `active` olanların yarıçapındaki evler. */
export function coveredHomes(state: GameState, type: BuildingType, active: (id: number) => boolean): Set<number> {
  const set = new Set<number>();
  for (const [home, ids] of homesInRange(state, type)) if (ids.some(active)) set.add(home);
  return set;
}

/** Bugünün hizmet kapsamı. Meyhanenin birası burada harcanır. */
export function dailyServices(state: GameState, day: WorkDay | null): ServiceCoverage {
  const staffed = staffedBuildings(state);
  const covered = (type: BuildingType, active: (id: number) => boolean) => {
    const set = new Set<number>();
    for (const [home, ids] of homesInRange(state, type)) if (ids.some(active)) set.add(home);
    return set;
  };
  const well = covered('well', () => true);
  const church = covered('church', (id) => staffed.has(id));
  const chapel = covered('chapel', (id) => staffed.has(id));
  for (const h of church) chapel.add(h);
  const priest = state.buildings.some((b) => (b.type === 'chapel' || b.type === 'church') && b.complete && staffed.has(b.id));
  const market = covered('market', (id) => staffed.has(id));
  const school = covered('school', (id) => staffed.has(id));
  // Hamam: görevlisi ve yakacağı olan hamam çalışır.
  const warm = new Set<number>();
  for (const b of state.buildings) {
    if (b.type !== 'bathhouse' || !b.complete || !staffed.has(b.id)) continue;
    if (!day) {
      if (state.resources.firewood > 0) warm.add(b.id);
    } else if (state.resources.firewood >= BATH_FIREWOOD_PER_DAY) {
      state.resources.firewood -= BATH_FIREWOOD_PER_DAY;
      warm.add(b.id);
    }
  }
  const bath = covered('bathhouse', (id) => warm.has(id));

  // Meyhane: hizmet ettiği kişi başı bira harcar; bira yetmezse ilk evler (kimlik sırası) alır.
  const tavernHomes = covered('tavern', (id) => staffed.has(id));
  const tavern = new Set<number>();
  if (tavernHomes.size > 0 && day) {
    const occupancy = occupancyByHome(state);
    for (const home of [...tavernHomes].sort((a, b) => a - b)) {
      const need = (occupancy.get(home) ?? 0) * BEER_PER_PERSON_DAY;
      if (state.resources.beer < need) break;
      state.resources.beer -= need;
      tavern.add(home);
    }
  } else if (!day) {
    // Arayüz önizlemesi: bira harcamadan, birası olan meyhanenin kapsadığı evler.
    if (state.resources.beer > 0) for (const h of tavernHomes) tavern.add(h);
  }

  let healerCapacity = 0;
  if (day) {
    for (const b of state.buildings) {
      if (b.type === 'healer_hut' && b.complete) healerCapacity += (day.effort.get(b.id) ?? 0) * HEALER_PATIENTS_PER_DAY;
    }
    if (hasTech(state, 'herbalism')) healerCapacity *= HERBALISM_HEALER_FACTOR;
  }
  return { well, chapel, tavern, priest, healerCapacity, church, market, school, bath };
}

/** Arayüz için: bir hizmet binasının yarıçapındaki ev sayısı. */
export function homesServedBy(state: GameState, b: Building): number {
  let n = 0;
  for (const ids of homesInRange(state, b.type).values()) if (ids.includes(b.id)) n++;
  return n;
}

/** Bu evin yarıçapında olan (tamamlanmış) `type` binalarının kimlikleri. */
export function servicesFor(state: GameState, type: BuildingType, homeId: number): readonly number[] {
  return homesInRange(state, type).get(homeId) ?? [];
}
