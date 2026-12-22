/**
 * Tarla denge ölçümü. İki kipi vardır; her çağrı tek ölçüm yapar, çok sayıda çağrı yan yana çalıştırılabilir.
 *
 *   npx tsx tools/balance/fields.ts deney <karo> <çiftçi> <ürün> <ambar uzaklığı> [yardımcı=0] [yıl=4]
 *     Boş köyde tek tarla: köylüler tok ve sağlıklı tutulur, yalnız tarla işi ölçülür.
 *   npx tsx tools/balance/fields.ts köy <tohum> [yıl=40]
 *     Makul oyuncunun yönettiği köyde bütün tarlaların toplamı.
 *
 * Çıktı: tek satır JSON.
 */
import { runBot } from '../../src/ai/bots';
import { TICKS_PER_MONTH } from '../../src/data/calendar';
import type { CropId } from '../../src/data/crops';
import { FOOD_IDS } from '../../src/data/resources';
import { createBuilding } from '../../src/sim/entities';
import { findSite, placementProblem } from '../../src/sim/placement';
import { ageOf, foodMonthsLeft } from '../../src/sim/queries';
import { createInitialState, runTicks } from '../../src/sim/simulation';
import type { Building, GameState } from '../../src/sim/state';
import { yieldPerTile } from '../../src/sim/systems/farming';

/** Tarlaların bir yıllık özeti: her ayın başında ve sonunda bakılır. */
class Ledger {
  tiles = 0;
  sown = 0;
  cut = 0;
  made = 0;
  lost = 0;
  /** Hasat bittikten sonra ürünün tarlada beklediği toplam gün. */
  waiting = 0;
  private readonly peak = new Map<number, { sown: number; cut: number; per: number }>();

  tick(state: GameState) {
    for (const b of state.buildings) {
      const f = b.field;
      if (!f || !b.complete) continue;
      const p = this.peak.get(b.id);
      if (f.stage !== 'ripe' && Object.values(b.pile ?? {}).some((n) => (n ?? 0) > 1)) this.waiting += 1 / 20;
      if (f.stage === 'ripe') this.peak.set(b.id, { sown: Math.max(p?.sown ?? 0, f.sownTiles), cut: Math.max(p?.cut ?? 0, f.harvestedTiles), per: yieldPerTile(state, b) });
      else if (p) {
        // Hasat kapandı: ya bitti (hepsi biçildi) ya da süre doldu (kalan çürüdü).
        this.peak.delete(b.id);
        const done = this.closedLost === state.stats.cropsLost ? p.sown : p.cut;
        this.sown += p.sown;
        this.cut += done;
        this.made += done * p.per;
        this.lost += (p.sown - done) * p.per;
        this.tiles += b.mask?.length ?? b.w * b.h;
      }
    }
    this.closedLost = state.stats.cropsLost;
  }
  private closedLost = 0;
}

const pct = (a: number, b: number) => (b > 0 ? Math.round((1000 * a) / b) / 10 : 0);
const [mode, ...args] = process.argv.slice(2);
const started = performance.now();

if (mode === 'deney') {
  const [tiles, workers, , distance] = args.map(Number) as [number, number, number, number];
  const crop = args[2] as CropId;
  const helpers = Number(args[4] ?? 0);
  const years = Number(args[5] ?? 4);
  const s = createInitialState(4242);
  const w = tiles <= 16 ? 4 : tiles <= 96 ? 8 : 12;
  const h = tiles / w;
  // Yetişkinleri seç, gerisini çıkar: çiftçiler ve istenen kadar boşta yardımcı.
  const adults = s.citizens.filter((c) => ageOf(s, c) >= 16);
  while (adults.length < workers + helpers) adults.push({ ...structuredClone(adults[adults.length % 4]!), id: s.nextId++ });
  s.citizens = adults.slice(0, workers + helpers);
  s.households = s.households.filter((o) => s.citizens.some((c) => c.householdId === o.id));
  for (const b of s.buildings) b.desiredWorkers = 0;
  const site = findSite(s, 'field', { margin: 1, size: { w, h } })!;
  const field = createBuilding(s, 'field', true, { ...site, w, h });
  field.field!.crop = crop;
  field.desiredWorkers = workers;
  // Ambarı istenen uzaklığa en yakın uygun yere koy.
  let granary: Building | null = null;
  const cx = field.x + w / 2, cy = field.y + h / 2;
  let best: { x: number; y: number; d: number } | null = null;
  for (let y = 2; y < 124; y++)
    for (let x = 2; x < 124; x++) {
      const d = Math.abs(Math.hypot(x + 1.5 - cx, y + 1.5 - cy) - distance);
      if (best && d >= best.d) continue;
      if (!placementProblem(s, 'granary', { x, y, rot: 0 })) best = { x, y, d };
    }
  if (best) granary = createBuilding(s, 'granary', true, { x: best.x, y: best.y, rot: 0 });
  s.layoutVersion++;
  const book = new Ledger();
  for (let t = 0; t < (years + 1) * 12 * TICKS_PER_MONTH; t++) {
    if (t % 20 === 0) {
      s.decisions = [];
      field.desiredWorkers = workers;
      field.field!.crop = crop;
      s.weather.cropMultiplier = 1;
      // Toprak yorgunluğu ayrı bir kuraldır; burada iş gücü ölçülür.
      field.field!.soil = 1;
      for (const id of FOOD_IDS) s.resources[id] = 60;
      for (const o of s.buildings) if (o.inv) for (const id of FOOD_IDS) o.inv[id] = id === 'wheat' || id === 'vegetable' ? 60 : 0;
      s.resources.firewood = 100;
      for (const o of s.households) o.pantry = { ...o.pantry, meat: 30, fruit: 30, firewood: 30 };
      for (const c of s.citizens) Object.assign(c, { health: 100, clothes: 360, tool: 360, illness: null });
    }
    runTicks(s, 1);
    // İlk yıl (yarım ekim dönemi) sayılmaz.
    if (t === 12 * TICKS_PER_MONTH) Object.assign(book, { tiles: 0, sown: 0, cut: 0, made: 0, lost: 0, waiting: 0 });
    book.tick(s);
  }
  const seasons = book.tiles / tiles;
  console.log(
    JSON.stringify({
      karo: tiles, ciftci: workers, urun: crop, uzaklik: granary ? Math.round(Math.hypot(granary.x + 1.5 - cx, granary.y + 1.5 - cy)) : null, yardimci: helpers,
      kisi: s.citizens.length, mevsim: seasons, ekilen: pct(book.sown, book.tiles), bicilen: pct(book.cut, book.sown),
      tasimaGun: Math.round((10 * book.waiting) / Math.max(1, seasons)) / 10,
      yilda: Math.round(book.made / Math.max(1, seasons)), kisiBasi: Math.round(book.made / Math.max(1, seasons) / workers), sn: Math.round((performance.now() - started) / 100) / 10,
    }),
  );
} else {
  const seed = Number(args[0]);
  const years = Number(args[1] ?? 40);
  const s = createInitialState(seed);
  const book = new Ledger();
  let low = Infinity, sum = 0, n = 0, workers = 0;
  for (let m = 0; m < years * 12; m++) {
    runBot(s, 'reasonable');
    for (let i = 0; i < TICKS_PER_MONTH; i += 5) {
      runTicks(s, 5);
      book.tick(s);
    }
    if (!s.citizens.length) break;
    if (m > 36) {
      const f = Math.min(60, foodMonthsLeft(s));
      low = Math.min(low, f);
      sum += f;
      n++;
      workers += s.citizens.filter((c) => s.buildings.some((b) => b.id === c.jobBuildingId && b.field)).length / s.citizens.length;
    }
  }
  console.log(
    JSON.stringify({
      tohum: seed, nufus: s.citizens.length, aclik: s.stats.deaths.starvation ?? 0, tarla: s.buildings.filter((b) => b.field).length,
      ekilen: pct(book.sown, book.tiles), bicilen: pct(book.cut, book.sown), hasat: Math.round(book.made), curuyen: Math.round(book.lost),
      gidaAy: Math.round((10 * sum) / n) / 10, enAzAy: Math.round(10 * low) / 10, ciftciOrani: pct(workers, n), sn: Math.round((performance.now() - started) / 100) / 10,
    }),
  );
}
