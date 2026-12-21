import { BUILDINGS, type BuildingType } from '../data/buildings';
import type { JobId } from '../data/jobs';
import { TIER_REQUIREMENTS, type TierRequirement } from '../data/progress';
import type { ResourceId } from '../data/resources';
import { TECHS, type TechId } from '../data/tech';
import type { GameState } from './state';

/**
 * İlerleme sorguları (GDD 14): kademe ve teknoloji kilitleri, teknoloji etkileri,
 * kademe şartlarının durumu. Durumu DEĞİŞTİRMEZ (komutlar ve sistemler kullanır).
 */

export function hasTech(state: GameState, id: TechId): boolean {
  return state.progress.techs.includes(id);
}

/** Açılmış teknolojilerin bu mesleğe verdiği verim çarpanı. */
export function techJobBonus(state: GameState, job: JobId): number {
  let m = 1;
  for (const id of state.progress.techs) m *= TECHS[id].jobBonus?.[job] ?? 1;
  return m;
}

/** Açılmış teknolojilerin bu ürüne verdiği çarpan (yalnızca çıktı). */
export function techOutputBonus(state: GameState, res: ResourceId): number {
  let m = 1;
  for (const id of state.progress.techs) m *= TECHS[id].outputBonus?.[res] ?? 1;
  return m;
}

export type Lock = { kind: 'tier'; tier: number } | { kind: 'tech'; tech: TechId };

/** Bina neden kurulamıyor? (Kademe ya da teknoloji eksik.) null = açık. */
export function buildingLock(state: GameState, type: BuildingType): Lock | null {
  const def = BUILDINGS[type];
  if ((def.tier ?? 0) > state.progress.tier) return { kind: 'tier', tier: def.tier ?? 0 };
  if (def.tech && !hasTech(state, def.tech)) return { kind: 'tech', tech: def.tech };
  return null;
}

export type TechProblem = 'tech.known' | 'tech.needTier' | 'tech.needPrereq' | 'tech.needKnowledge';

/** Teknoloji şimdi açılabilir mi? */
export function techProblem(state: GameState, id: TechId): TechProblem | null {
  const def = TECHS[id];
  if (hasTech(state, id)) return 'tech.known';
  if (def.tier > state.progress.tier) return 'tech.needTier';
  if (def.requires?.some((r) => !hasTech(state, r))) return 'tech.needPrereq';
  if (state.progress.knowledge + 1e-9 < def.cost) return 'tech.needKnowledge';
  return null;
}

export interface RequirementLine {
  /** Metin anahtarı (tierReq.*). */
  key: string;
  params: Record<string, string | number>;
  ok: boolean;
}

/** Ev sayısı: ahşap ve taş evler (çadır sayılmaz). */
export function houseCount(state: GameState): number {
  return state.buildings.filter((b) => b.complete && (b.type === 'house' || b.type === 'stone_house')).length;
}

function averageMood(state: GameState): number {
  if (state.citizens.length === 0) return 0;
  return state.citizens.reduce((s, c) => s + c.happiness, 0) / state.citizens.length;
}

/** Bir sonraki kademenin şartları ve sağlanıp sağlanmadıkları. */
export function tierRequirements(state: GameState, tier: 1 | 2): RequirementLine[] {
  const req: TierRequirement = TIER_REQUIREMENTS[tier];
  const lines: RequirementLine[] = [];
  const pop = state.citizens.length;
  lines.push({ key: 'tierReq.population', params: { have: pop, need: req.population }, ok: pop >= req.population });
  const houses = houseCount(state);
  lines.push({ key: 'tierReq.houses', params: { have: houses, need: req.houses }, ok: houses >= req.houses });
  const mood = Math.round(averageMood(state));
  lines.push({ key: 'tierReq.happiness', params: { have: mood, need: req.happiness }, ok: mood >= req.happiness });
  for (const need of req.buildings) {
    const types = Array.isArray(need) ? need : [need];
    const ok = state.buildings.some((b) => b.complete && types.includes(b.type));
    lines.push({ key: 'tierReq.building', params: { building: BUILDINGS[types[0]!].nameKey }, ok });
  }
  if (req.townRights) lines.push({ key: 'tierReq.townRights', params: {}, ok: state.progress.townRights });
  return lines;
}

/** Bir sonraki kademeye geçilebilir mi? */
export function canAdvanceTier(state: GameState): boolean {
  const next = state.progress.tier + 1;
  if (next > 2) return false;
  return tierRequirements(state, next as 1 | 2).every((l) => l.ok);
}
