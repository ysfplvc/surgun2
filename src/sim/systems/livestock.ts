import { DAYS_PER_MONTH, TICKS_PER_MONTH } from '../../data/calendar';
import {
  ANIMALS,
  BREEDING_MONTHS,
  FODDER,
  ORCHARD_MATURE_MONTHS,
  STARVING_HERD_LOSS,
  WOLF_LOSS,
  WOLF_MONTHLY_CHANCE,
  type AnimalId,
} from '../../data/livestock';
import type { ResourceId } from '../../data/resources';
import { HUSBANDRY_GROWTH_FACTOR, HUSBANDRY_WOLF_FACTOR } from '../../data/tech';
import { monthDef } from '../calendar';
import { addLog } from '../log';
import { hasTech } from '../progress';
import { newId } from '../entities';
import { chance, nextFloat, nextInt } from '../rng';
import type { Building, FarmAnimal, GameState } from '../state';
import { PILE_LOADS } from '../../data/agents';
import { loadOf } from './agents';
import { toPile, type WorkDay } from './production';

/**
 * Hayvancılık ve meyve bahçeleri (GDD 7.2, 8; M6).
 *  - Günlük: çobanların bakabildiği hayvanlar ürün verir (yün, süt, yumurta).
 *  - Aylık: yaşlılık, kışın yem ve kurt, ilkbahar-yaz doğumları; otlak dolunca fazlası kesilir.
 *  - Hayvanlar tek tek (`Herd.animals`: doğum tick'i, cinsiyet); ilk sürü tüccardan alınır.
 *  - Bahçe fidanları ORCHARD_MATURE_MONTHS ayda olgunlaşır (Building.stock = olgunluk).
 */

/** Otlaktaki hayvan sayısı (eski kayıtta liste yoksa 0). */
export function herdSize(b: Building): number {
  return b.herd?.animals?.length ?? 0;
}

/** Hayvanın yaşı (ay). */
export function animalAgeMonths(state: GameState, a: FarmAnimal): number {
  return (state.tick - a.born) / TICKS_PER_MONTH;
}

export function isAdult(state: GameState, kind: AnimalId, a: FarmAnimal): boolean {
  return animalAgeMonths(state, a) >= ANIMALS[kind].adultMonths;
}

/** Hayvanı olan ama erişkin erkeği olmayan otlak (yavru doğmaz). */
export function noMale(state: GameState, b: Building): boolean {
  return herdSize(b) > 0 && !b.herd!.animals.some((a) => !a.female && isAdult(state, b.herd!.kind, a));
}

/** Otlakta bu türden kaç hayvanlık boş yer var (boş otlak her türü alır). */
export function pastureRoom(b: Building, kind: AnimalId): number {
  if (!b.herd || !b.complete) return 0;
  if (herdSize(b) > 0 && b.herd.kind !== kind) return 0;
  return Math.max(0, ANIMALS[kind].capacity - herdSize(b));
}

/** Köydeki bütün otlaklarda bu türe ayrılabilecek yer. */
export function animalRoom(state: GameState, kind: AnimalId): number {
  let n = 0;
  for (const b of state.buildings) n += pastureRoom(b, kind);
  return n;
}

/**
 * Erişkin hayvanları otlaklara yerleştirir (tüccardan alım, lordun armağanı). Önce bu türe
 * ayrılmış otlaklar (erkeksiz olan, sonra dolu olan önce), sonra boş otlaklar. Cinsiyet: erişkin erkek yoksa erkek, sonra dişi, ara ara
 * erkek (her beş hayvandan biri). Yerleşen sayıyı döndürür.
 */
export function addAnimals(state: GameState, kind: AnimalId, n: number): number {
  const def = ANIMALS[kind];
  const order = state.buildings
    .filter((b) => pastureRoom(b, kind) > 0)
    .sort((a, b) => Number(b.herd!.kind === kind) - Number(a.herd!.kind === kind) || Number(noMale(state, b)) - Number(noMale(state, a)) || herdSize(b) - herdSize(a) || a.id - b.id);
  let placed = 0;
  for (const b of order) {
    const herd = b.herd!;
    if (herd.animals.length === 0) herd.kind = kind;
    herd.animals ??= [];
    while (placed < n && herd.animals.length < def.capacity) {
      const males = herd.animals.filter((a) => !a.female && isAdult(state, kind, a)).length;
      const female = males > 0 && herd.animals.length % 5 !== 4;
      // Erişkin, yaşı erişkinlikle ömrünün ilk üçte biri arasında.
      const age = def.adultMonths + nextFloat(state.rng) * (def.lifespanYears * 12 - def.adultMonths) / 3;
      herd.animals.push({ id: newId(state), born: state.tick - Math.round(age * TICKS_PER_MONTH), female });
      placed++;
    }
    if (placed >= n) break;
  }
  return placed;
}

/** Çobanların bakımıyla sürünün ne kadarının ürün verdiği (0..1). */
export function herdCare(b: Building, effort: number): number {
  const n = herdSize(b);
  if (!b.herd || n <= 0) return 0;
  return Math.min(1, (effort * ANIMALS[b.herd.kind].perHerder) / n);
}

export function dailyLivestock(state: GameState, day: WorkDay): void {
  for (const b of state.buildings) {
    const n = herdSize(b);
    if (!b.complete || !b.herd || n <= 0) continue;
    const care = herdCare(b, day.effort.get(b.id) ?? 0);
    if (care <= 0) continue;
    const def = ANIMALS[b.herd.kind];
    // Ürün meradaki yığına gider, çoban depoya taşır (M9 aşama 5); yığın doluysa ürün boşa gider.
    for (const [res, perDay] of Object.entries(def.produce) as [ResourceId, number][]) {
      const room = Math.max(0, PILE_LOADS * loadOf(res) - (b.pile?.[res] ?? 0));
      toPile(b, res, Math.min(room, n * perDay * care));
    }
  }
}

/** Kış yemi: verilen oranı döndürür (1 = hepsi doydu). */
function feed(state: GameState, need: number): number {
  if (need <= 0) return 1;
  let left = need;
  for (const res of FODDER) {
    const take = Math.min(state.resources[res], left);
    state.resources[res] -= take;
    left -= take;
  }
  return 1 - left / need;
}

/** Kesirli kaybı olasılıkla tam sayıya çevirir (2,3 → %30 olasılıkla 3, yoksa 2). */
function whole(state: GameState, x: number): number {
  const n = Math.floor(x);
  return n + (chance(state.rng, x - n) ? 1 : 0);
}

/** Hayvanları kesip et ve postu meranın yığınına koyar. */
function slaughter(b: Building, gone: FarmAnimal[]): void {
  if (!b.herd || gone.length === 0) return;
  for (const [res, per] of Object.entries(ANIMALS[b.herd.kind].slaughter) as [ResourceId, number][]) toPile(b, res, gone.length * per);
  remove(b, gone);
}

function remove(b: Building, gone: FarmAnimal[]): void {
  const ids = new Set(gone.map((a) => a.id));
  b.herd!.animals = b.herd!.animals.filter((a) => !ids.has(a.id));
}

export function monthlyLivestock(state: GameState, month: number): void {
  const cold = monthDef(month).cold;
  const husbandry = hasTech(state, 'husbandry');
  for (const b of state.buildings) {
    if (!b.complete) continue;
    if (b.type === 'orchard') b.stock = Math.min(1, b.stock + 1 / ORCHARD_MATURE_MONTHS);
    const herd = b.herd;
    if (!herd || herdSize(b) <= 0) continue;
    const def = ANIMALS[herd.kind];
    const age = (a: FarmAnimal) => animalAgeMonths(state, a);

    // Yaşlılık.
    const old = herd.animals.filter((a) => age(a) >= def.lifespanYears * 12);
    if (old.length) {
      remove(b, old);
      addLog(state, 'log.herd.old', 'info', { animal: def.nameKey, count: old.length });
    }

    if (cold > 0) {
      const fed = feed(state, herd.animals.length * def.fodder * cold * DAYS_PER_MONTH);
      if (fed < 0.999) {
        // Önce yavrular ve yaşlılar (en zayıflar).
        const lost = whole(state, herd.animals.length * STARVING_HERD_LOSS * (1 - fed));
        const weak = [...herd.animals].sort((x, y) => Math.min(age(x), def.lifespanYears * 12 - age(x)) - Math.min(age(y), def.lifespanYears * 12 - age(y)) || x.id - y.id);
        remove(b, weak.slice(0, lost));
        if (lost > 0) addLog(state, 'log.herd.starving', 'bad', { animal: def.nameKey, count: lost });
      }
      if (chance(state.rng, WOLF_MONTHLY_CHANCE)) {
        const lost = Math.min(herd.animals.length, whole(state, herd.animals.length * WOLF_LOSS * (husbandry ? HUSBANDRY_WOLF_FACTOR : 1)));
        const victims: FarmAnimal[] = [];
        const pool = [...herd.animals];
        for (let k = 0; k < lost; k++) victims.push(...pool.splice(nextInt(state.rng, 0, pool.length - 1), 1));
        remove(b, victims);
        if (lost > 0) addLog(state, 'log.herd.wolves', 'bad', { animal: def.nameKey, count: lost });
      }
    }

    // Doğumlar: erişkin bir erkek varsa erişkin dişiler doğurur.
    if (BREEDING_MONTHS.includes(month) && herd.animals.some((a) => !a.female && isAdult(state, herd.kind, a))) {
      const p = def.birth * (husbandry ? HUSBANDRY_GROWTH_FACTOR : 1);
      let born = 0;
      for (const mother of herd.animals.filter((a) => a.female && isAdult(state, herd.kind, a))) {
        if (!chance(state.rng, p)) continue;
        const litter = nextInt(state.rng, def.litter[0], def.litter[1]);
        for (let k = 0; k < litter; k++) {
          herd.animals.push({ id: newId(state), born: state.tick, female: chance(state.rng, 0.5) });
          born++;
        }
      }
      if (born > 0) addLog(state, 'log.herd.born', 'good', { animal: def.nameKey, count: born });
    }

    // Otlak dolunca fazlası kesilir: önce genç erkekler (bir erişkin erkek kalır), sonra en yaşlı dişiler.
    const excess = herd.animals.length - def.capacity;
    if (excess > 0) {
      const adultMales = herd.animals.filter((a) => !a.female && isAdult(state, herd.kind, a)).sort((x, y) => age(x) - age(y) || x.id - y.id);
      // Bir erişkin erkek ve onun yerini alacak en büyük genç erkek kalır.
      const heir = herd.animals.filter((a) => !a.female && !isAdult(state, herd.kind, a)).sort((x, y) => age(y) - age(x) || x.id - y.id)[0]?.id;
      const keep = new Set([adultMales[0]?.id, heir]);
      const order = [
        ...herd.animals.filter((a) => !a.female && !keep.has(a.id)).sort((x, y) => age(x) - age(y) || x.id - y.id),
        ...herd.animals.filter((a) => a.female).sort((x, y) => age(y) - age(x) || x.id - y.id),
      ];
      slaughter(b, order.slice(0, excess));
    }
  }
}

/** Otlaktaki toplam hayvan (başarım ve arayüz için). */
export function totalAnimals(state: GameState): number {
  let n = 0;
  for (const b of state.buildings) n += herdSize(b);
  return n;
}
