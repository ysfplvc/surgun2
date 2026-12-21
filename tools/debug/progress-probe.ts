import { TICKS_PER_MONTH, TICKS_PER_YEAR } from '../../src/data/calendar';
import { runBot } from '../../src/ai/bots';
import { createInitialState, runTicks } from '../../src/sim/simulation';

const seed = Number(process.argv[2] ?? 1);
const years = Number(process.argv[3] ?? 60);
const s = createInitialState(seed, 'normal');
for (let y = 0; y < years; y++) {
  for (let m = 0; m < 12; m++) {
    runBot(s, 'reasonable');
    runTicks(s, TICKS_PER_MONTH);
  }
  if ((y + 1) % 5 === 0) {
    const p = s.progress;
    const animals = s.buildings.filter((b) => b.herd).map((b) => `${b.herd!.kind}:${b.herd!.animals.length}`).join(',');
    console.log(
      `yıl ${y + 1} nüfus ${s.citizens.length} kademe ${p.tier} bilgi ${p.knowledge.toFixed(0)}/${p.knowledgeTotal.toFixed(0)} tek ${p.techs.length} iyilik ${p.favor} lord ${p.requestsDone}/${p.requestsFailed} hak ${p.townRights} eğitimli ${s.citizens.filter((c) => c.educated).length} taşev ${s.buildings.filter((b) => b.type === 'stone_house').length} ${animals} süt ${s.resources.milk.toFixed(0)} gümüş ${s.resources.silver.toFixed(0)} başarım ${Object.keys(p.achievements).length}`,
    );
  }
}
void TICKS_PER_YEAR;
