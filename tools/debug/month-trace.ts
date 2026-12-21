import { TICKS_PER_MONTH } from '../../src/data/calendar';
import { BUILDINGS } from '../../src/data/buildings';
import { runBot } from '../../src/ai/bots';
import { createInitialState, runTicks } from '../../src/sim/simulation';
import { foodMonthsLeft } from '../../src/sim/queries';
import { t } from '../../src/i18n';

const seed = Number(process.argv[2]);
const from = Number(process.argv[3] ?? 4);
const to = Number(process.argv[4] ?? 7);
const bot = (process.argv[5] ?? 'reasonable') as 'reasonable';
const s = createInitialState(seed, 'normal');
let logAt = 0;
for (let m = 0; m < to * 12; m++) {
  runBot(s, bot);
  runTicks(s, TICKS_PER_MONTH);
  if (m < from * 12) { logAt = s.log.length; continue; }
  const jobs: Record<string, number> = {};
  for (const c of s.citizens) if (c.jobBuildingId !== null) {
    const b = s.buildings.find((x) => x.id === c.jobBuildingId)!;
    jobs[b.type] = (jobs[b.type] ?? 0) + 1;
  }
  const r = s.resources;
  console.log(`ay ${m} nüfus ${s.citizens.length} gıda ${foodMonthsLeft(s).toFixed(1)} buğday ${r.wheat.toFixed(0)} sebze ${r.vegetable.toFixed(0)} et ${r.meat.toFixed(0)} meyve ${r.fruit.toFixed(0)} tokluk ${(s.citizens.reduce((a, c) => a + c.nourishment, 0) / Math.max(1, s.citizens.length)).toFixed(0)} işler ${JSON.stringify(jobs)}`);
  for (const e of s.log.slice(logAt)) console.log('   · ' + t(e.key as never, e.params as never));
  logAt = s.log.length;
}
void BUILDINGS;
