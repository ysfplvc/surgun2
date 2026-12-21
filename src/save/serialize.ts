import { TICKS_PER_MONTH } from '../data/calendar';
import { newProgress } from '../sim/setup';
import { RESOURCE_IDS } from '../data/resources';
import type { GameState } from '../sim/state';
import { SAVE_VERSION } from './version';

/**
 * Kayıt dosyası biçimi (GDD Bölüm 20).
 *
 * Serileştirme ve sürüm kontrolü. Kayıt yuvaları (IndexedDB) ve dosyaya
 * aktarma save/storage.ts içinde.
 */
export interface SaveFile {
  format: 'surgun-save';
  saveVersion: number;
  savedAt: string;
  state: GameState;
}

/** Eski sürüm kayıtları bir üst sürüme taşıyan adımlar.
 * Anahtar: kaynak sürüm. Ör. 1: (s) => s'yi 2. sürüme çevir. */
const MIGRATIONS: Record<number, (state: Record<string, unknown>) => Record<string, unknown>> = {};

export function serialize(state: GameState, now: Date = new Date()): string {
  const file: SaveFile = {
    format: 'surgun-save',
    saveVersion: SAVE_VERSION,
    savedAt: now.toISOString(),
    state,
  };
  return JSON.stringify(file);
}

export function deserialize(json: string): GameState {
  const raw = JSON.parse(json) as Partial<SaveFile>;
  if (raw.format !== 'surgun-save' || typeof raw.saveVersion !== 'number' || !raw.state) {
    throw new Error('Bu dosya bir Sürgün kaydı değil.');
  }
  if (raw.saveVersion > SAVE_VERSION) {
    throw new Error('Bu kayıt oyunun daha yeni bir sürümüyle yapılmış.');
  }
  let state = raw.state as unknown as Record<string, unknown>;
  for (let v = raw.saveVersion; v < SAVE_VERSION; v++) {
    const migrate = MIGRATIONS[v];
    if (!migrate) throw new Error(`Kayıt sürümü ${v} için dönüştürme adımı yok.`);
    state = migrate(state);
  }
  const result = state as unknown as GameState;
  // M4 öncesi geliştirme kayıtlarında grafik geçmişi yok (M8'e kadar sürüm 1'de kalınır).
  result.history ??= { monthly: [], yearly: [] };
  // M5 öncesi geliştirme kayıtları: yeni alanlar varsayılan değerle doldurulur.
  result.decisions ??= [];
  result.merchant ??= null;
  result.saturation ??= {};
  result.events ??= { festivalUntil: 0, festivalSkippedUntil: 0, lastMigrationTick: 0 };
  result.resources.beer ??= 0;
  result.resources.herbs ??= 0;
  result.stats.deaths.disease ??= 0;
  for (const k of ['illnesses', 'migrants', 'leavers', 'fires', 'buildingsBurned', 'trades', 'festivals'] as const) result.stats[k] ??= 0;
  for (const c of result.citizens) {
    c.happiness ??= 60;
    c.memory ??= 0;
    c.illness ??= null;
    c.immunity ??= {};
  }
  for (const bld of result.buildings) bld.burning ??= 0;
  // M6 öncesi geliştirme kayıtları.
  result.progress ??= newProgress();
  result.diet.dairy ??= 0;
  for (const id of RESOURCE_IDS) result.resources[id] ??= 0;
  for (const c of result.citizens) {
    c.schooling ??= 0;
    c.educated ??= false;
  }
  const month = Math.floor(result.tick / TICKS_PER_MONTH) % 12;
  for (const bld of result.buildings) {
    const f = bld.field;
    if (f?.crop === 'vegetable' && f.stage === 'ripe' && !f.sownByPlot && month >= 6 && month < 8) f.legacyAutumn = true;
    bld.herd ??= null;
    bld.upgrade ??= null;
  }
  result.saveVersion = SAVE_VERSION;
  return result;
}
