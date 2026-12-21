import { BUILDINGS } from '../../data/buildings';
import { extractDeposit } from '../deposits';
import { JOBS } from '../../data/jobs';
import { isFood, type ResourceId } from '../../data/resources';
import { YEAR_TYPES } from '../../data/weather';
import { PILE_LOADS } from '../../data/agents';
import { OUTPUT_LOG_MONTHS } from '../../data/economy';
import type { Building, GameState } from '../state';
import { loadOf } from './agents';
import { cutWood, plantTrees } from './nature';
import { techJobBonus, techOutputBonus } from '../progress';
import { HERB_RADIUS, WILD_GATHER_RADIUS } from '../../data/wild';
import { buildingRect } from '../placement';
import { gatherAround } from '../wild';
import { catchFish, hunt } from '../wildlife';

type Recipe = Partial<Record<ResourceId, number>>;

/** Bu tarifle en fazla kaç "iş birimi" yapılabilir (atölyedeki girdiye göre)? */
function recipeLimit(stock: Recipe, recipe: Recipe, reserved?: Recipe, reservedScale = 0): number {
  let limit = Infinity;
  for (const [res, perDay] of Object.entries(recipe) as [ResourceId, number][]) {
    const have = (stock[res] ?? 0) - (reserved?.[res] ?? 0) * reservedScale;
    if (perDay > 0) limit = Math.min(limit, Math.max(0, have) / perDay);
  }
  return limit;
}

function consume(stock: Recipe, recipe: Recipe, scale: number): void {
  for (const [res, perDay] of Object.entries(recipe) as [ResourceId, number][]) {
    const v = (stock[res] ?? 0) - perDay * scale;
    if (v > 1e-9) stock[res] = v;
    else delete stock[res];
  }
}

/** Ürünü iş yerindeki yığına koyar (köylüler depoya taşır, M9 aşama 3). */
export function toPile(b: Building, res: ResourceId, n: number): void {
  if (n <= 0) return;
  const pile = (b.pile ??= {});
  pile[res] = (pile[res] ?? 0) + n;
  // Bina kartındaki üretim geçmişi için (M11 aşama 6).
  const made = (b.made ??= {});
  made[res] = (made[res] ?? 0) + n;
}

/**
 * Ay başı: her binanın geçen ay ürettiği `madeLog`'a eklenir (son 12 ay). Hiç üretim
 * kaydı olmayan binalara (ev, hizmet) dokunulmaz.
 */
export function monthlyOutputLog(state: GameState): void {
  for (const b of state.buildings) {
    if (!b.made && !b.madeLog) continue;
    const month: Partial<Record<ResourceId, number>> = {};
    for (const k in b.made ?? {}) {
      const v = Math.round((b.made![k as ResourceId] ?? 0) * 10) / 10;
      if (v > 0) month[k as ResourceId] = v;
    }
    const log = (b.madeLog ??= []);
    log.push(month);
    if (log.length > OUTPUT_LOG_MONTHS) log.splice(0, log.length - OUTPUT_LOG_MONTHS);
    delete b.made;
  }
}

/**
 * Bir günlük iş gücü özeti: bina kimliği → çalışan işçilerin toplam verimi.
 * Her gün başında bir kez hesaplanır, sistemler paylaşır.
 */
export interface WorkDay {
  month: number;
  /** bina kimliği → toplam verim (tam verimli 1 işçi = 1, alet ve yol dahil) */
  effort: Map<number, number>;
  /** Genel işçilerin toplam verimi (inşaat için). */
  laborEffort: number;
}

/**
 * Çiftçi dışındaki üretim binalarını çalıştırır.
 *  - Girdi yetmezse yetecek kadar üretir (kaynak korunumu).
 *  - Girdi atölyenin kendi stoğundan (b.input) gelir; köylüler depodan getirir (M9 aşama 3).
 *  - Ürün iş yerindeki yığına (b.pile) gider, köylüler depoya taşır; yığın dolunca üretim durur.
 *  - Doğadan toplayanlar haritadaki stoğa bağlıdır (orman, av, balık).
 */
export function runProduction(state: GameState, day: WorkDay): void {
  for (const b of state.buildings) {
    if (!b.complete) continue;
    const jobId = BUILDINGS[b.type].job;
    if (!jobId || jobId === 'farmer') continue;
    const effort = day.effort.get(b.id) ?? 0;
    if (effort <= 0) continue;

    const job = JOBS[jobId];
    // Ürünü başka sistemde hesaplanan meslekler (çoban, inşaatçı, hizmetler).
    if (jobId !== 'forester' && Object.keys(job.output).length === 0) continue;
    let scale = effort * (job.monthly[day.month] ?? 1) * techJobBonus(state, jobId);
    // Meyve bahçesi fidanları büyüdükçe verim artar (M6).
    if (b.type === 'orchard') scale *= b.stock;
    if (jobId === 'gatherer') scale *= YEAR_TYPES[state.weather.yearType].gatherMultiplier;
    if (scale <= 0) continue;

    if (jobId === 'forester') {
      plantTrees(state, b, scale);
      continue;
    }

    // Girdi sınırı: ana tarif yetmezse kalanı seçenek tarifle (M6: terzi kumaş, tütsücü balık...).
    let mainScale = 0;
    let altScale = 0;
    const stock: Recipe = job.input ? (b.input ??= {}) : {};
    if (job.input) {
      mainScale = Math.min(scale, recipeLimit(stock, job.input));
      if (job.altInput && mainScale < scale) altScale = Math.min(scale - mainScale, recipeLimit(stock, job.altInput, job.input, mainScale));
      scale = mainScale + altScale;
    }
    // Yığın sınırı: iş yerindeki yığın doluysa (taşıyan yok, depolar dolu) üretim durur.
    // Yan ürün (avcının postu) yığını durdurmaz.
    const [main, mainPerDay] = (Object.entries(job.output) as [ResourceId, number][])[0] ?? [];
    if (main && mainPerDay && mainPerDay > 0) {
      const room = Math.max(0, PILE_LOADS * loadOf(main) - (b.pile?.[main] ?? 0));
      const perDay = mainPerDay * techOutputBonus(state, main);
      if (perDay * scale > room) {
        const keep = room / perDay / Math.max(1e-12, scale);
        scale *= keep;
        mainScale *= keep;
        altScale *= keep;
      }
    }
    if (scale <= 1e-9) continue;

    // Toplayıcı ve şifacı: ancak haritadaki olgun bitki kadar (M10 aşama 2).
    if (job.source === 'wild' || job.source === 'herbs') {
      const [res, perDay] = (Object.entries(job.output) as [ResourceId, number][])[0]!;
      const r = buildingRect(b);
      const kinds = job.source === 'wild' ? (['berry', 'apple', 'mushroom'] as const) : (['herb'] as const);
      const radius = job.source === 'wild' ? WILD_GATHER_RADIUS : HERB_RADIUS;
      // Teknoloji (şifalı otlar) daha çok toplatır ama bitkide olandan fazlası çıkmaz.
      const per = perDay * techOutputBonus(state, res);
      const got = gatherAround(state, r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2), radius, kinds, per * scale);
      scale = per > 0 ? got / per : 0;
      if (scale <= 1e-9) continue;
    }

    // Avcı ve balıkçı: haritadaki sürülerden avlar (M10 aşama 3). Aşırı av sürüyü yok eder.
    if (job.source === 'game' || job.source === 'fish') {
      const r = buildingRect(b);
      const cx = r.x + Math.floor(r.w / 2);
      const cy = r.y + Math.floor(r.h / 2);
      if (job.source === 'game') {
        const got = hunt(state, cx, cy, (job.output.meat ?? 0) * techOutputBonus(state, 'meat') * scale);
        for (const [res, v] of Object.entries(got) as [ResourceId, number][]) toPile(b, res, v);
      } else toPile(b, 'fish', catchFish(state, cx, cy, (job.output.fish ?? 0) * techOutputBonus(state, 'fish') * scale));
      continue;
    }

    // Taş ocağı ve maden: ancak yatakta kalan kadar (M11 aşama 3).
    if (job.source === 'stone' || job.source === 'ore') {
      const [res, perDay] = (Object.entries(job.output) as [ResourceId, number][])[0]!;
      const per = perDay * techOutputBonus(state, res);
      const got = extractDeposit(state, b, buildingRect(b), per * scale);
      scale = per > 0 ? got / per : 0;
      if (scale <= 1e-9) continue;
    }

    // Oduncu: ancak kesilecek ağaç kadar.
    if (job.source === 'forest') {
      const perDay = job.output.logs ?? 0;
      const got = cutWood(state, b, perDay * scale);
      scale = perDay > 0 ? got / perDay : 0;
      if (scale <= 1e-9) continue;
    }

    if (job.input) consume(stock, job.input, mainScale);
    if (job.altInput && altScale > 0) consume(stock, job.altInput, altScale);
    for (const [res, perDay] of Object.entries(job.output) as [ResourceId, number][]) toPile(b, res, perDay * scale * techOutputBonus(state, res));
  }
}
