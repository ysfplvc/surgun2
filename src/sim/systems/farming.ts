import { CROPS, cropCalendar, HARVEST_WORK_PER_TILE, SOW_WORK_PER_TILE } from '../../data/crops';
import { CARRY_LOAD_FOOD, FIELD_PILE_LOADS } from '../../data/agents';
import { CROP_VARIANCE, YEAR_TYPES } from '../../data/weather';
import { closeHeaps, addToHeap } from '../heaps';
import { fieldRows, fieldTask, plotLeft, plotProgress } from '../field-rows';
import {
  FIELD_TILES_PER_WORKER as SIZE,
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
import { toPile } from './production';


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

/** Tarla hasattan nadasa döner; ekilmiş karolarda anız kalır. */
function finishHarvest(b: Building): void {
  const f = b.field!;
  const plots = Math.ceil(fieldTiles(b) / SIZE);
  f.stubble = Array.from({ length: plots }, (_, i) => plotProgress(f, i, false));
  f.stage = 'fallow';
  f.sownTiles = f.harvestedTiles = 0;
  delete f.sownByPlot;
  delete f.cutByPlot;
  delete f.legacyAutumn;
  closeHeaps(b);
}

/** Ay başında tarla evrelerini ilerletir. */
export function monthlyFarming(state: GameState, month: number): void {
  for (const b of state.buildings) {
    const f = b.field;
    if (!b.complete || !f) continue;

    const tiles = fieldTiles(b);
    const cal = cropCalendar(f.crop);
    // Önceki takvimde ilkbaharda ekilen tahılları eski kayıttan devral.
    const legacy = f.sownTiles > 0 && !f.sownByPlot && month > cal.sprout && month <= cal.ripe;
    if ((month === cal.sprout || legacy) && f.stage === 'fallow') {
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
      delete f.stubble;
      f.soil = Math.max(SOIL_CONDITION_MIN, Math.min(1, f.soil));
      const unsown = tiles - f.sownTiles;
      if (f.sownTiles > 0 && unsown > 0.5) {
        addLog(state, 'log.field.partlySown', 'warn', { percent: Math.round((f.sownTiles / tiles) * 100) });
      }
    }
    if (month >= cal.ripe && month < cal.end && f.stage === 'growing') {
      f.stage = 'ripe';
      f.harvestedTiles = 0;
    }
    if (month >= (f.legacyAutumn ? 8 : cal.end) && (f.stage === 'ripe' || f.stage === 'growing')) {
      const lostTiles = f.sownTiles - f.harvestedTiles;
      if (lostTiles > 0.5) {
        const lost = lostTiles * yieldPerTile(state, b);
        state.stats.cropsLost += lost;
        addLog(state, 'log.field.rotted', 'bad', { amount: Math.round(lost) });
      }
      finishHarvest(b);
    }
  }
}

const maxHarvest = Math.max(...Object.values(CROPS).map(c => c.yieldPerTile)) *
  SOIL_FACTOR_MAX * (YEAR_TYPES.bountiful.cropMultiplier + CROP_VARIANCE);

/** Tüm tarla tek seferde biçilebilir. Yıllarca sınırsız stok tutulamaz. */
export function fieldCapacity(b: Building) {
  return Math.max(FIELD_PILE_LOADS * CARRY_LOAD_FOOD, Math.ceil(fieldTiles(b) * maxHarvest));
}

/** Yalnızca tarlaya ulaşan çiftçinin o anki emeği. Taşıma ve yol süresi ekinleri ilerletmez. */
export function workField(state: GameState, b: Building, month: number, effort: number, plot: number): void {
  const f = b.field;
  if (!f || !b.complete || b.burning || effort <= 0) return;
  const cut = f.stage === 'ripe';
  if (fieldTask(f, month) !== (cut ? 'cut' : 'sow')) return;
  const left = plotLeft(b, plot, cut);
  if (left <= 0) return;
  let counts = cut ? f.cutByPlot : f.sownByPlot;
  if (!counts) {
    counts = Array.from({ length: Math.ceil(fieldTiles(b) / SIZE) }, (_, i) => plotProgress(f, i, cut));
    if (cut) f.cutByPlot = counts;
    else f.sownByPlot = counts;
  }
  const amount = Math.min(left, effort / (cut ? HARVEST_WORK_PER_TILE : SOW_WORK_PER_TILE));
  if (!cut) {
    counts[plot] = counts[plot]! + amount;
    f.sownTiles = Math.min(fieldTiles(b), f.sownTiles + amount);
    return;
  }
  // Tarladaki sepetler yalnız taşıma tamamlandığında köy stoklarına girer.
  const food = CROPS[f.crop].food;
  const room = Math.max(0, fieldCapacity(b) - (b.pile?.[food] ?? 0));
  const perTile = yieldPerTile(state, b);
  const done = perTile > 0 ? Math.min(amount, room / perTile) : amount;
  if (done < amount) state.stats.storageBlocked += (amount - done) * perTile;
  const at = counts[plot]!;
  counts[plot] = at + done;
  toPile(b, food, done * perTile);
  addToHeap(b, food, done * perTile, plot, fieldRows(b)[Math.floor(plot * SIZE + at)]!, at);
  f.harvestedTiles += done;
  if (f.harvestedTiles >= f.sownTiles - 1e-6) {
    finishHarvest(b);
  }
}
