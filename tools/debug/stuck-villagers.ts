// Takılan köylü ölçümü: kayıtlı köyü ekrandaki gibi (60 kare/sn) oynatır ve yolda olması
// gerekirken ilerlemeyen ya da iş yerine varamayan köylüleri sayar.
// Kullanım: npx tsx tools/debug/stuck-villagers.ts <kayıt.surgun> [gerçek saniye=60] [hız=1] [ilk ay kaydırma=0]
import { readFileSync } from 'node:fs';
import { deserialize } from '../../src/save/serialize';
import { runTicks } from '../../src/sim/simulation';
import { getMap, mapSize } from '../../src/sim/map';
import { CitizensView } from '../../src/render/citizens-view';
import { playbackRate, TICKS_PER_MONTH, TICKS_PER_REAL_SECOND_AT_1X } from '../../src/data/calendar';

const s = deserialize(readFileSync(process.argv[2]!, 'utf8'));
const seconds = Number(process.argv[3] ?? 60);
const speed = playbackRate(Number(process.argv[4] ?? 1));
runTicks(s, Number(process.argv[5] ?? 0) * TICKS_PER_MONTH);

const view = new CitizensView(getMap(s));
const agents = (view as unknown as { agents: Map<number, any> }).agents;
const FPS = 60;
/** Bu kadar oyun saniyesi boyunca bu kadar karodan az yer değiştiren yolcu takılmış sayılır. */
const WINDOW = 1.5;
const MOVE = 0.12;

interface Track { x: number; z: number; since: number; reported: boolean }
const tracks = new Map<number, Track>();
interface Event { id: number; at: number; dur: number; why: string; info: string }
const open = new Map<number, Event>();
const events: Event[] = [];
let travel = 0;
let stuck = 0;
let time = 0;
let acc = 0;
for (let f = 0; f < seconds * FPS; f++) {
  const dt = 1 / FPS;
  acc += dt * speed * TICKS_PER_REAL_SECOND_AT_1X;
  const n = Math.floor(acc);
  acc -= n;
  if (n) runTicks(s, n);
  view.update(s, dt, speed);
  time += dt * speed;
  for (const c of s.citizens) {
    const a = c.agent;
    const v = agents.get(c.id);
    if (!a?.leg || !v) continue;
    const travelling = s.tick < a.arrive;
    const route = v.local ? v.route.target : null;
    // Varış süresi dolduğu hâlde hedefinden uzakta kalan.
    const tx = route ? route.x : a.leg.to.x + 0.5;
    const tz = route ? route.z : a.leg.to.y + 0.5;
    const far = Math.hypot(tx - v.x, tz - v.z) > 1.8;
    const active = !v.hidden && (travelling || far);
    let t = tracks.get(c.id);
    if (!t || !active || Math.hypot(v.x - t.x, v.z - t.z) > MOVE) {
      t = { x: v.x, z: v.z, since: time, reported: false };
      tracks.set(c.id, t);
      const e = open.get(c.id);
      if (e) {
        events.push(e);
        open.delete(c.id);
      }
    }
    if (active) travel += dt * speed;
    const dur = time - t.since;
    if (active && dur > WINDOW) {
      stuck += dt * speed;
      const why = travelling ? (v.want ? 'sırada' : v.path ? 'yolda' : 'yol-yok') : 'varamadı';
      let e = open.get(c.id);
      if (!e) {
        const b = s.buildings.find((o) => o.id === a.leg!.to.b);
        const from = s.buildings.find((o) => o.id === a.from.b);
        open.set(c.id, (e = {
          id: c.id, at: time, dur, why,
          info: `${a.leg.kind}/${a.leg.act ?? '-'} ${from?.type ?? 'açık'}→${b?.type ?? 'açık'} konum ${v.x.toFixed(2)},${v.z.toFixed(2)} hedef ${tx.toFixed(2)},${tz.toFixed(2)} çıkış ${a.from.x},${a.from.y}`,
        }));
      }
      e.dur = dur;
    }
  }
}
events.push(...open.values());
events.sort((a, b) => b.dur - a.dur);
const by: Record<string, number> = {};
for (const e of events) by[e.why] = (by[e.why] ?? 0) + 1;
console.log(`${s.citizens.length} köylü, ${seconds} sn, harita ${mapSize()}: takılma ${events.length} olay, yol süresinin %${((100 * stuck) / Math.max(1, travel)).toFixed(2)}'i, en uzun ${(events[0]?.dur ?? 0).toFixed(1)} sn`, by);
for (const e of events.slice(0, 14)) console.log(`  #${e.id} ${e.dur.toFixed(1)} sn ${e.why}: ${e.info}`);
view.dispose();
