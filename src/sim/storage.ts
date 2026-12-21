import { BUILDINGS } from '../data/buildings';
import { FOOD_IDS, isFood, MATERIAL_IDS, MATERIALS, type ResourceId } from '../data/resources';
import type { Building, GameState } from './state';

/**
 * Depolama (GDD 7.4): "küresel ama yerleşik" envanter.
 * Mallar ortak stokta tutulur ama tamamlanmış depoların kapasitesi kadar.
 *  - Genel (meydan, stok alanı): her şey.
 *  - Gıda (ambar): yalnızca gıda; bozulma yarıya iner.
 *  - Mal (depo): yalnızca gıda dışı.
 * Kapasite dolunca üretim durur; var olan stok yok edilmez (başlangıç stoğu taşabilir).
 */

export interface StorageCapacity {
  general: number;
  food: number;
  goods: number;
}

const capCache = new WeakMap<GameState, { version: number; cap: StorageCapacity }>();

/** Tamamlanmış depoların kapasitesi (yerleşim değişene kadar önbellekte). */
export function storageCapacity(state: GameState): StorageCapacity {
  const cached = capCache.get(state);
  if (cached && cached.version === state.layoutVersion) return { ...cached.cap };
  const cap: StorageCapacity = { general: 0, food: 0, goods: 0 };
  for (const b of state.buildings) {
    const s = BUILDINGS[b.type].storage;
    if (b.complete && s) cap[s.kind] += s.capacity;
  }
  capCache.set(state, { version: state.layoutVersion, cap });
  return { ...cap };
}

/** Depolardaki gıda birimi (doyuruculuk değil, kapladığı yer). */
export function storedFoodUnits(state: GameState): number {
  let sum = 0;
  for (const id of FOOD_IDS) sum += state.resources[id];
  return sum;
}

export function storedGoodsUnits(state: GameState): number {
  let sum = 0;
  for (const id of MATERIAL_IDS) if (MATERIALS[id].kind !== 'currency') sum += state.resources[id];
  return sum;
}

export interface StorageUse {
  capacity: StorageCapacity;
  food: number;
  goods: number;
  /** Kalan yer: gıda için ve mal için (genel alan ikisine de sayılır). */
  roomFood: number;
  roomGoods: number;
}

export function storageUse(state: GameState): StorageUse {
  const capacity = storageCapacity(state);
  const food = storedFoodUnits(state);
  const goods = storedGoodsUnits(state);
  const generalUsed = Math.max(0, food - capacity.food) + Math.max(0, goods - capacity.goods);
  const freeGeneral = Math.max(0, capacity.general - generalUsed);
  return {
    capacity,
    food,
    goods,
    roomFood: Math.max(0, capacity.food - food) + freeGeneral,
    roomGoods: Math.max(0, capacity.goods - goods) + freeGeneral,
  };
}

/** Bu kaynaktan kaç birim daha konabilir? */
export function roomFor(state: GameState, res: ResourceId): number {
  if (!isFood(res) && MATERIALS[res].kind === 'currency') return Infinity;
  const use = storageUse(state);
  return isFood(res) ? use.roomFood : use.roomGoods;
}

/**
 * Üretilen malı depoya koyar; sığmayan kısım üretilmemiş sayılır.
 * Konan miktarı döndürür.
 */
export function store(state: GameState, res: ResourceId, amount: number): number {
  if (amount <= 0) return 0;
  const put = Math.min(amount, roomFor(state, res));
  state.resources[res] += put;
  if (put < amount) state.stats.storageBlocked += amount - put;
  return put;
}

/** Ambarda korunan (yarı hızla bozulan) gıda miktarı. */
export function granaryProtected(state: GameState): number {
  return Math.min(storedFoodUnits(state), storageCapacity(state).food);
}

// ---------- Depo envanterleri (M9 aşama 3, GDD 7.7) ----------

/**
 * Her deponun kendi envanteri vardır (`Building.inv`); köy toplamı `GameState.resources`'tır.
 * Köylülerin taşıdığı mal belirli bir depoya girer ve belirli bir depodan çıkar. Öteki
 * sistemler (yemek, aşınma, takas, ilerleme...) toplamı değiştirir; envanterler
 * `syncStores` ile toplama uydurulur: azalan miktar depolardan orantılı düşülür, artan
 * miktar yeri olan depolara (önce türüne uygun, eski depo önce) konur. Böylece toplam her
 * zaman depoların toplamına eşittir ve kayıt düz veri olarak kalır.
 */

type Inv = Partial<Record<ResourceId, number>>;

/** Envanter tutan kaynak mı (para ve depo dışı birimler hariç)? */
export function isStorable(res: ResourceId): boolean {
  return isFood(res) || MATERIALS[res].kind !== 'currency';
}

const STORABLE: readonly ResourceId[] = [...FOOD_IDS, ...MATERIAL_IDS.filter((id) => MATERIALS[id].kind !== 'currency')];

/** Tamamlanmış depolar (kimlik sırasıyla). */
export function storeBuildings(state: GameState): Building[] {
  return state.buildings.filter((b) => b.complete && BUILDINGS[b.type].storage);
}

/** Bu depo bu kaynağı kabul eder mi (ambar yalnızca gıda, depo yalnızca mal)? */
export function accepts(b: Building, res: ResourceId): boolean {
  const s = BUILDINGS[b.type].storage;
  if (!s) return false;
  if (s.only) return s.only.includes(res);
  return s.kind === 'general' || (s.kind === 'food') === isFood(res);
}

function used(b: Building): number {
  let n = 0;
  const inv = b.inv;
  if (inv) for (const k in inv) n += inv[k as ResourceId] ?? 0;
  return n;
}

/** Depoda bu kaynak için kalan yer. */
export function storeRoom(b: Building, res: ResourceId): number {
  const s = BUILDINGS[b.type].storage;
  if (!s || !accepts(b, res)) return 0;
  return Math.max(0, s.capacity - used(b));
}

/** Depoların envanterini köy toplamına uydurur (yalnızca fark varsa dokunur). */
export function syncStores(state: GameState): void {
  const stores = storeBuildings(state);
  if (stores.length === 0) return;
  for (const s of stores) if (!s.inv) s.inv = {};
  for (const res of STORABLE) {
    const total = state.resources[res];
    let have = 0;
    for (const s of stores) have += s.inv![res] ?? 0;
    const diff = total - have;
    if (Math.abs(diff) < 1e-6) continue;
    if (diff < 0) {
      // Azaldı: depolardan orantılı düş.
      const k = have > 0 ? Math.max(0, total) / have : 0;
      for (const s of stores) {
        const v = s.inv![res];
        if (v === undefined) continue;
        const nv = v * k;
        if (nv > 1e-9) s.inv![res] = nv;
        else delete s.inv![res];
      }
      continue;
    }
    // Arttı: önce türüne uygun depolar, sonra genel; yer kalmazsa ilk uygun depo taşar.
    let left = diff;
    const ordered = [...stores.filter((s) => accepts(s, res) && BUILDINGS[s.type].storage!.kind !== 'general'), ...stores.filter((s) => BUILDINGS[s.type].storage!.kind === 'general')];
    for (const s of ordered) {
      if (left <= 1e-9) break;
      const put = Math.min(left, storeRoom(s, res));
      if (put <= 0) continue;
      s.inv![res] = (s.inv![res] ?? 0) + put;
      left -= put;
    }
    if (left > 1e-9) {
      const s = ordered[0] ?? stores[0]!;
      s.inv![res] = (s.inv![res] ?? 0) + left;
    }
  }
}

/** Taşınan malı bu depoya koyar (yeri kadar); konan miktarı döndürür. */
export function depositAt(state: GameState, b: Building, res: ResourceId, n: number): number {
  if (n <= 0) return 0;
  if (!isStorable(res)) {
    state.resources[res] += n;
    return n;
  }
  syncStores(state);
  const put = Math.min(n, storeRoom(b, res));
  if (put <= 0) return 0;
  const inv = (b.inv ??= {});
  inv[res] = (inv[res] ?? 0) + put;
  state.resources[res] += put;
  return put;
}

/** Bu depodan (yetmezse ötekilerden) en fazla n birim alır; alınan miktarı döndürür. */
export function takeAt(state: GameState, b: Building | null, res: ResourceId, n: number): number {
  const take = Math.max(0, Math.min(n, state.resources[res]));
  if (take <= 0) return 0;
  syncStores(state);
  let left = take;
  if (b?.inv) {
    const here = Math.min(left, b.inv[res] ?? 0);
    if (here > 0) {
      const v = (b.inv[res] ?? 0) - here;
      if (v > 1e-9) b.inv[res] = v;
      else delete b.inv[res];
      left -= here;
    }
  }
  state.resources[res] -= take;
  // Kalanı öteki depolardan: syncStores orantılı düşer.
  if (left > 0) syncStores(state);
  return take;
}

/** Ölen ya da köyü terk eden köylünün elindeki yük stoğa döner (şantiye yükü şantiyenin payına kendiliğinden döner). */
export function returnLoad(state: GameState, load: { res: ResourceId; n: number; to: number; hh?: number } | null | undefined): void {
  if (!load) return;
  if (load.hh !== undefined) {
    state.resources[load.res] += load.n;
    return;
  }
  const site = state.buildings.find((b) => b.id === load.to);
  if (site && (!site.complete || site.upgrade) && !BUILDINGS[site.type].storage) return;
  state.resources[load.res] += load.n;
}

/** Bir envanterin birimleri (arayüz için). */
export function invUnits(inv: Inv | undefined): number {
  let n = 0;
  if (inv) for (const k in inv) n += inv[k as ResourceId] ?? 0;
  return n;
}

export interface StorageBreakdown {
  /** Ambar: storage.kind === 'food' (küçük tahıl ambarı dahil). */
  granaryUsed: number;
  granaryCap: number;
  /** Depo: storage.kind === 'general' | 'goods'. */
  warehouseUsed: number;
  warehouseCap: number;
}

/** Depo (general + goods) ve Ambar (food) doluluk/kapasite dökümü (bina inv içeriğinden). */
export function storageBreakdown(state: GameState): StorageBreakdown {
  let granaryUsed = 0;
  let granaryCap = 0;
  let warehouseUsed = 0;
  let warehouseCap = 0;
  for (const b of state.buildings) {
    const s = BUILDINGS[b.type].storage;
    if (!b.complete || !s) continue;
    const u = invUnits(b.inv);
    if (s.kind === 'food') {
      granaryUsed += u;
      granaryCap += s.capacity;
    } else {
      warehouseUsed += u;
      warehouseCap += s.capacity;
    }
  }
  return { granaryUsed, granaryCap, warehouseUsed, warehouseCap };
}
