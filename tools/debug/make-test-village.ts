// Deneme köyü: makul bot ~100 nüfusa kadar oynar, sonra depolar gıda ve malzemeyle doldurulur.
// Kullanım: npx tsx tools/debug/make-test-village.ts [tohum] [nüfus] [harita: normal|large]
// Çıktı: reports/deneme-koyu-<nüfus>[-buyuk].surgun (oyunda "Dosyadan kayıt yükle").
import { writeFileSync, mkdirSync } from 'node:fs';
import { createInitialState, runTicks } from '../../src/sim/simulation';
import { runBot, setBotPopulationTarget } from '../../src/ai/bots';
import { MAP_SIZES, type MapSizeId } from '../../src/data/map';
import { TICKS_PER_MONTH } from '../../src/data/calendar';
import { createBuilding } from '../../src/sim/entities';
import { findSite } from '../../src/sim/placement';
import { store, syncStores, storageUse } from '../../src/sim/storage';
import { serialize } from '../../src/save/serialize';
import { dateFromTick } from '../../src/sim/calendar';
import { foodMonthsLeft } from '../../src/sim/queries';

const seed = Number(process.argv[2] ?? 4242);
const target = Number(process.argv[3] ?? 100);
const size = (process.argv[4] ?? 'normal') as MapSizeId;
const s = createInitialState(seed, 'normal', MAP_SIZES[size]);
// Bot 150'de büyümeyi bırakır; daha büyük köy istenirse hedefi yükselt.
if (target > 140) setBotPopulationTarget(Math.round(target * 1.1));
let m = 0;
while (s.citizens.length < target && m < 12 * 100) {
  runBot(s, 'reasonable');
  runTicks(s, TICKS_PER_MONTH);
  m++;
}
// Yıl başına (Mart) kadar ilerle ki deneme ilkbaharda başlasın.
while (dateFromTick(s.tick).month !== 0) {
  runBot(s, 'reasonable');
  runTicks(s, TICKS_PER_MONTH);
}
// Mallara yer: birer büyük depo ve ambar daha (hazır).
for (const type of ['storehouse', 'storehouse', 'granary', 'granary'] as const) {
  const site = findSite(s, type, { margin: 1 });
  if (site) createBuilding(s, type, true, site);
}
const add: [Parameters<typeof store>[1], number][] = [
  ['wheat', 1500], ['vegetable', 800], ['meat', 300], ['fish', 300], ['fruit', 200], ['bread', 300], ['cheese', 100], ['smoked', 150],
  ['logs', 500], ['stone', 400], ['firewood', 800], ['lumber', 100], ['bricks', 100], ['clay', 50],
  ['tools', 80], ['clothes', 120], ['herbs', 60], ['iron', 40], ['iron_ore', 40], ['coal', 40],
  ['hide', 40], ['leather', 40], ['wool', 60], ['cloth', 40], ['flour', 100], ['beer', 80],
];
for (const [res, n] of add) store(s, res, n);
for (const h of s.households) h.pantry = { ...h.pantry, wheat: Math.max(h.pantry?.wheat ?? 0, 40), vegetable: Math.max(h.pantry?.vegetable ?? 0, 30), firewood: Math.max(h.pantry?.firewood ?? 0, 30) };
for (const c of s.citizens) {
  if (c.clothes <= 0) c.clothes = 360;
  if (c.tool <= 0) c.tool = 360;
}
syncStores(s);
s.decisions = [];
mkdirSync('reports', { recursive: true });
const file = `reports/deneme-koyu-${target}${size === 'large' ? '-buyuk' : ''}.surgun`;
writeFileSync(file, serialize(s));
const d = dateFromTick(s.tick);
const use = storageUse(s);
console.log(`${file}: yıl ${d.year}, ${s.citizens.length} kişi, ${s.buildings.length} bina, gıda ${foodMonthsLeft(s).toFixed(1)} ay, depo dolu gıda ${Math.round(use.food)} mal ${Math.round(use.goods)}`);
console.log(Object.entries(s.resources).filter(([, v]) => v >= 1).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '));
