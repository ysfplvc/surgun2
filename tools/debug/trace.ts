import { runOne } from '../balance/run';
const r = runOne(Number(process.argv[2] ?? 1000), (process.argv[3] ?? 'reasonable') as never, Number(process.argv[5] ?? 60), (process.argv[4] ?? 'normal') as never);
for (const s of r.samples.filter((_, i) => i % Number(process.argv[6] ?? 60) === 0)) {
  console.log(`y${s.year.toFixed(0).padStart(3)} pop ${s.population} (c${s.children}/a${s.adults}/e${s.elders}) births ${s.births} deaths ${JSON.stringify(s.deaths)} housing ${s.housing} foodM ${s.foodMonths.toFixed(1)} health ${s.avgHealth.toFixed(0)} logs ${s.logs.toFixed(0)}`);
}
const st = r.final;
console.log('marriages', st.stats.marriages, 'households', st.households.length, 'buildings', st.buildings.map(b=>b.type+(b.complete?'':'*')).join(','));
console.log('stone', st.resources.stone.toFixed(0));
