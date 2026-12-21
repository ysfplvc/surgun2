import type { Difficulty } from '../data/difficulty';
import { dateFromTick } from '../sim/calendar';
import type { GameState } from '../sim/state';
import { deserialize, serialize } from './serialize';

/**
 * Kayıt yuvaları (GDD 20): tarayıcıda IndexedDB.
 *  - Otomatik kayıt: her mevsim başında, 3 dönen yuva (auto-1..3).
 *  - Elle kayıt: 5 yuva (slot-1..5), isim ve küçük önizleme görseliyle.
 *  - Dışa / içe aktarma: sıkıştırılmış JSON dosyası.
 */

export const AUTO_SLOTS = ['auto-1', 'auto-2', 'auto-3'] as const;
export const MANUAL_SLOTS = ['slot-1', 'slot-2', 'slot-3', 'slot-4', 'slot-5'] as const;
export type SlotId = (typeof AUTO_SLOTS)[number] | (typeof MANUAL_SLOTS)[number];

export interface SaveSummary {
  year: number;
  month: number;
  population: number;
  difficulty: Difficulty;
}

export interface SaveRecord {
  slot: SlotId;
  name: string;
  savedAt: string;
  summary: SaveSummary;
  thumbnail: string;
  /** Sıkıştırılmış kayıt (gzip) ya da tarayıcı sıkıştırmayı desteklemiyorsa düz JSON metni. */
  data: Blob | string;
}

export type SaveMeta = Omit<SaveRecord, 'data'>;

const DB_NAME = 'surgun2';
const STORE = 'saves';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'slot' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB açılamadı.'));
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = run(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Kayıt işlemi başarısız.'));
    });
  } finally {
    db.close();
  }
}

// ---------- Sıkıştırma ----------

const canCompress = typeof CompressionStream !== 'undefined';

export async function compress(json: string): Promise<Blob | string> {
  if (!canCompress) return json;
  const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Response(stream).blob();
}

export async function decompress(data: Blob | string): Promise<string> {
  if (typeof data === 'string') return data;
  const head = new Uint8Array(await data.slice(0, 2).arrayBuffer());
  const gzipped = head[0] === 0x1f && head[1] === 0x8b;
  if (!gzipped) return data.text();
  if (typeof DecompressionStream === 'undefined') throw new Error('Bu tarayıcı sıkıştırılmış kayıtları açamıyor.');
  return new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text();
}

// ---------- Yuvalar ----------

export function summarize(state: GameState): SaveSummary {
  const d = dateFromTick(state.tick);
  return { year: d.year, month: d.month, population: state.citizens.length, difficulty: state.difficulty };
}

export async function saveToSlot(slot: SlotId, name: string, state: GameState, thumbnail: string): Promise<void> {
  const record: SaveRecord = {
    slot,
    name,
    savedAt: new Date().toISOString(),
    summary: summarize(state),
    thumbnail,
    data: await compress(serialize(state)),
  };
  await tx('readwrite', (s) => s.put(record));
}

export async function loadFromSlot(slot: SlotId): Promise<GameState> {
  const record = await tx<SaveRecord | undefined>('readonly', (s) => s.get(slot) as IDBRequest<SaveRecord | undefined>);
  if (!record) throw new Error('Bu yuvada kayıt yok.');
  return deserialize(await decompress(record.data));
}

export async function deleteSlot(slot: SlotId): Promise<void> {
  await tx('readwrite', (s) => s.delete(slot));
}

/** Tüm kayıtların özetleri (veri olmadan), en yeni önce. */
export async function listSaves(): Promise<SaveMeta[]> {
  const all = await tx<SaveRecord[]>('readonly', (s) => s.getAll() as IDBRequest<SaveRecord[]>);
  return all
    .map(({ data: _data, ...meta }) => meta)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

/** Sıradaki otomatik kayıt yuvası: boş olan ya da en eskisi. */
export async function nextAutoSlot(): Promise<SlotId> {
  const saves = await listSaves();
  for (const slot of AUTO_SLOTS) if (!saves.some((s) => s.slot === slot)) return slot;
  const autos = saves.filter((s) => (AUTO_SLOTS as readonly string[]).includes(s.slot));
  return autos[autos.length - 1]!.slot;
}

// ---------- Dosya ----------

export async function exportToFile(state: GameState): Promise<void> {
  const data = await compress(serialize(state));
  const blob = typeof data === 'string' ? new Blob([data], { type: 'application/json' }) : data;
  const d = dateFromTick(state.tick);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `surgun-yil${d.year}-${state.citizens.length}kisi.surgun`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

export async function importFromFile(file: File): Promise<GameState> {
  return deserialize(await decompress(file));
}
