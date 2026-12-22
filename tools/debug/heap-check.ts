// Tarladaki sepetlerin toplamı her an yığınla aynı mı? Kullanım: npx tsx tools/debug/heap-check.ts <kayıt> [ay=24]
import { readFileSync } from 'node:fs';
import { deserialize } from '../../src/save/serialize';
import { runTicks } from '../../src/sim/simulation';
import { runBot } from '../../src/ai/bots';
import { TICKS_PER_MONTH } from '../../src/data/calendar';

const s = deserialize(readFileSync(process.argv[2]!, 'utf8'));
const months = Number(process.argv[3] ?? 24);
let worst = 0, checks = 0, baskets = 0;
for (let t = 0; t < months * TICKS_PER_MONTH; t++) {
  if (t % TICKS_PER_MONTH === 0) runBot(s, 'reasonable');
  runTicks(s, 1);
  s.decisions = [];
  for (const b of s.buildings) {
    if (!b.field) continue;
    const pile = Object.values(b.pile ?? {}).reduce((n, v) => n + (v ?? 0), 0);
    const heaps = (b.heaps ?? []).reduce((n, h) => n + h.n, 0);
    worst = Math.max(worst, Math.abs(pile - heaps));
    baskets = Math.max(baskets, b.heaps?.length ?? 0);
    checks++;
  }
}
console.log(`${checks} denetim, en büyük fark ${worst.toFixed(6)}, bir tarlada en çok ${baskets} sepet`);
