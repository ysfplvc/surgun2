import { BUILDINGS, type BuildingType } from '../data/buildings';
import { FORESTER_RADIUS, GAME_RADIUS, GATHER_RADIUS, WOODCUTTER_RADIUS } from '../data/economy';
import { JOBS } from '../data/jobs';
import type { Site } from './entities';
import { getMap, tileIndex } from './map';
import { reachableFrom } from './pathfinding';
import { buildingRect, doorTile, findSite, layoutGrids, villageCenter, type SiteSearch } from './placement';
import type { Building, GameState } from './state';
import { forestAnchor } from './trees';

/**
 * Akıllı yer seçimi (başlangıç yerleşimi ve botlar için). Ormandan
 * toplayan binalar ormanın kenarına, ormancı oduncunun yanına kurulur.
 * Oyuncu yerini kendisi seçer; bu yalnızca otomatik yerleşim içindir.
 */
export function suggestSite(state: GameState, type: BuildingType, opts: SiteSearch = {}): Site | null {
  const job = BUILDINGS[type].job;
  const source = job ? JOBS[job].source : undefined;
  const map = getMap(state);
  const grids = layoutGrids(state);
  const from = villageCenter(state, map);
  const reach = reachableFrom(map, grids, from, state, state.layoutVersion);
  const center = opts.near ?? from;
  let near = center;
  const inForest = source === 'forest' || source === 'wild' || source === 'game' || job === 'forester';
  if (source === 'forest' || source === 'wild' || source === 'game') {
    const [radius, minTrees] =
      source === 'forest' ? [WOODCUTTER_RADIUS, 110] : source === 'wild' ? [GATHER_RADIUS, 70] : [GAME_RADIUS, 150];
    near = forestAnchor(state, map, grids, center, radius, minTrees, 50, reach);
  } else if (job === 'forester') {
    // Önce yanında ormancı olmayan kamp (dikilen orman o kampa yarasın).
    const camps = state.buildings.filter((b) => b.type === 'woodcutter_camp' && b.complete);
    const lodges = state.buildings.filter((b) => b.type === 'forester_lodge');
    const close = (a: Building, b: Building) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= FORESTER_RADIUS;
    const camp = camps.find((c) => !lodges.some((l) => close(c, l))) ?? camps[0];
    if (camp) {
      const r = buildingRect(camp);
      near = { x: r.x + 1, y: r.y + 1 };
    }
  }
  // Köy meydanından yürüyerek ulaşılabilmeli (nehrin öte yakası köprüsüz olmaz).
  const accept = (site: Site) => {
    const probe = { type, x: site.x, y: site.y, rot: site.rot, w: site.w ?? BUILDINGS[type].size.w, h: site.h ?? BUILDINGS[type].size.h } as Building;
    const door = doorTile(probe, map, grids);
    return door !== null && reach[tileIndex(door.x, door.y)] === 1;
  };
  return findSite(state, type, { inForest, ...opts, near, accept: opts.accept ?? accept });
}
