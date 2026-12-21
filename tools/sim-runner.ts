/**
 * Grafiksiz denge koşucusu (GDD Bölüm 17.2).
 *
 * Kullanım:
 *   npm run sim                         → tüm botlar, 8 tohum, 100 yıl, rapor
 *   npm run sim -- --years 60 --seeds 4
 *   npm run sim -- --bot reasonable --difficulty easy
 *
 * Rapor: reports/denge-raporu.html (tarayıcıda açılır).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BotId } from '../src/ai/bots';
import type { Difficulty } from '../src/data/difficulty';
import { runChecks, median } from './balance/checks';
import { renderReport } from './balance/report';
import { runOne, type RunResult } from './balance/run';

function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
}

const years = Number(arg('years', '100'));
const seedCount = Number(arg('seeds', '8'));
const difficulty = arg('difficulty', 'normal') as Difficulty;
const botArg = arg('bot', 'all');
const bots: BotId[] = botArg === 'all' ? ['reasonable', 'greedy', 'foodNeglect', 'passive'] : [botArg as BotId];
const seeds = Array.from({ length: seedCount }, (_, i) => 1000 + i * 7919);

const started = performance.now();
const byBot: Record<string, RunResult[]> = {};
for (const bot of bots) {
  byBot[bot] = seeds.map((seed) => runOne(seed, bot, years, difficulty));
  const results = byBot[bot]!;
  const finalPop = median(results.map((r) => r.samples[r.samples.length - 1]!.population));
  const extinct = results.filter((r) => r.extinctAtYear !== null).length;
  console.log(
    `${bot.padEnd(12)} son nüfus medyanı: ${String(finalPop).padStart(5)}   yok olan: ${extinct}/${results.length}`,
  );
}

const checks = runChecks(byBot, years);
console.log('\nDenge denetimleri:');
for (const c of checks) {
  console.log(`  ${c.pass ? '✔' : '✘'} ${c.name}\n      hedef: ${c.target}   sonuç: ${c.actual}`);
}
const elapsed = ((performance.now() - started) / 1000).toFixed(1);
console.log(`\n${bots.length} bot × ${seeds.length} tohum × ${years} yıl, ${elapsed} sn`);

mkdirSync('reports', { recursive: true });
const file = join('reports', 'denge-raporu.html');
writeFileSync(file, renderReport({ byBot, checks, years, difficulty }), 'utf8');
console.log(`Rapor: ${file}`);
