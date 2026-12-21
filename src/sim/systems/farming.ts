import {
  CROPS,
  GROWTH_START_MONTH,
  HARVEST_MONTHS,
  HARVEST_WORK_PER_TILE,
  RIPE_MONTH,
  ROT_MONTH,
  SOW_MONTHS,
  SOW_WORK_PER_TILE,
} from '../../data/crops';
import {
  SOIL_CONDITION_MIN,
  SOIL_FACTOR_MAX,
  SOIL_FACTOR_MIN,
  SOIL_FALLOW_GAIN,
  SOIL_REFERENCE,
  SOIL_ROTATION_GAIN,
  SOIL_SAME_CROP_LOSS,
} from '../../data/economy';
import { addLog } from '../log';
import { ROTATION_GAIN_FACTOR, ROTATION_SAME_CROP_LOSS_FACTOR } from '../../data/tech';
import { hasTech } from '../progress';
import { getMap } from '../map';
import { buildingTiles, tileCountOf } from '../placement';
import type { Building, GameState } from '../state';
import { CARRY_LOAD_FOOD, FIELD_PILE_LOADS } from '../../data/agents';
import { toPile } from './production';

/**
 * Tarım takvimi (GDD 8): Mart–Nisan ekim, Eylül–Ekim hasat.
 * Pencere kaçarsa kayıp olur, ama kısmi: ne kadar ekildiyse/hasat edildiyse o kadar.
 */

/** Tarlanın karo sayısı (oyuncu alanı kendisi çizer). */
export function fieldTiles(b: Pick<Building, 'w' | 'h' | 'mask'>): number {
  return tileCountOf(b);
}

/** Haritadaki ortalama toprak verimine göre çarpan (yorgunluk hariç). */
export function landFertility(state: GameState, b: Building): number {
  const map = getMap(state);
  const tiles = buildingTiles(b);
  let sum = 0;
  for (const i of tiles) sum += map.fertility[i]!;
  const avg = sum / Math.max(1, tiles.length);
  return Math.max(SOIL_FACTOR_MIN, Math.min(SOIL_FACTOR_MAX, avg / SOIL_REFERENCE));
}

/** Tarlanın verim çarpanı: toprak × yorgunluk (GDD 8). */
export function soilFactor(state: GameState, b: Building): number {
  return landFertility(state, b) * (b.field?.soil ?? 1);
}

/** Karo başına beklenen hasat (bu yılın havasıyla). */
export function yieldPerTile(state: GameState, b: Building): number {
  if (!b.field) return 0;
  return CROPS[b.field.crop].yieldPerTile * state.weather.cropMultiplier * soilFactor(state, b);
}

/** Ay başında tarla evrelerini ilerletir. */
export function monthlyFarming(state: GameState, month: number): void {
  for (const b of state.buildings) {
    const f = b.field;
    if (!b.complete || !f) continue;

    const tiles = fieldTiles(b);
    if (month === GROWTH_START_MONTH && f.stage === 'fallow') {
      // Toprak yorgunluğu: aynı ürün yorar, nöbetleşe ekim ve nadas dinlendirir.
      // Münavebe (M6): yorgunluk yarıya iner, nöbet ve nadas kazancı artar.
      const rotation = hasTech(state, 'crop_rotation');
      const loss = SOIL_SAME_CROP_LOSS * (rotation ? ROTATION_SAME_CROP_LOSS_FACTOR : 1);
      const gain = rotation ? ROTATION_GAIN_FACTOR : 1;
      if (f.sownTiles > 0) {
        if (f.lastCrop === f.crop) f.soil -= loss;
        else if (f.lastCrop !== null) f.soil += SOIL_ROTATION_GAIN * gain;
        f.lastCrop = f.crop;
        f.stage = 'growing';
      } else {
        f.soil += SOIL_FALLOW_GAIN * gain;
        f.lastCrop = null;
      }
      f.soil = Math.max(SOIL_CONDITION_MIN, Math.min(1, f.soil));
      const unsown = tiles - f.sownTiles;
      if (f.sownTiles > 0 && unsown > 0.5) {
        addLog(state, 'log.field.partlySown', 'warn', { percent: Math.round((f.sownTiles / tiles) * 100) });
      }
    }
    if (month === RIPE_MONTH && f.stage === 'growing') {
      f.stage = 'ripe';
      f.harvestedTiles = 0;
    }
    if (month === ROT_MONTH && f.stage === 'ripe') {
      const lostTiles = f.sownTiles - f.harvestedTiles;
      if (lostTiles > 0.5) {
        const lost = lostTiles * yieldPerTile(state, b);
        state.stats.cropsLost += lost;
        addLog(state, 'log.field.rotted', 'bad', { amount: Math.round(lost) });
      }
      f.stage = 'fallow';
      f.sownTiles = 0;
      f.harvestedTiles = 0;
    }
  }
}

/** Yalnızca tarlaya ulaşan çiftçinin o anki emeği. Taşıma ve yol süresi ekinleri ilerletmez. */
export function workField(state: GameState, b: Building, month: number, effort: number): void {
  const f = b.field;
  if (!f || !b.complete || b.burning || effort <= 0) return;
  if (SOW_MONTHS.includes(month) && f.stage === 'fallow') {
    f.sownTiles = Math.min(fieldTiles(b), f.sownTiles + effort / SOW_WORK_PER_TILE);
    return;
  }
  if (!HARVEST_MONTHS.includes(month) || f.stage !== 'ripe') return;
  const perTile = yieldPerTile(state, b);
  const food = CROPS[f.crop].food;
  const room = Math.max(0, FIELD_PILE_LOADS * CARRY_LOAD_FOOD - (b.pile?.[food] ?? 0));
  const want = Math.min(f.sownTiles - f.harvestedTiles, effort / HARVEST_WORK_PER_TILE);
  const tiles = Math.min(want, perTile > 0 ? room / perTile : Infinity);
  if (tiles < want) state.stats.storageBlocked += (want - tiles) * perTile;
  if (tiles <= 0) return;
  f.harvestedTiles += tiles;
  toPile(b, food, tiles * perTile);
  if (f.harvestedTiles >= f.sownTiles - 1e-6) {
    f.stage = 'fallow';
    f.sownTiles = f.harvestedTiles = 0;
  }
}
