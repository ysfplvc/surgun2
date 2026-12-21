import { describe, expect, it } from 'vitest';
import { TICKS_PER_DAY, TICKS_PER_MONTH, TICKS_PER_YEAR } from '../src/data/calendar';
import { ANIMALS } from '../src/data/livestock';
import { SCHOOL_DAYS_TO_GRADUATE, TIER_REQUIREMENTS } from '../src/data/progress';
import { TECHS } from '../src/data/tech';
import { deserialize, serialize } from '../src/save/serialize';
import {
  deliverToLord,
  placeBuilding,
  resolveDecision,
  setFieldCrop,
  spendFavor,
  unlockTech,
  setPastureAnimal,
  tradeWithMerchant,
  upgradeBuilding,
} from '../src/sim/commands';
import { createBuilding, createCitizen } from '../src/sim/entities';
import { findSite } from '../src/sim/placement';
import { buildingLock, canAdvanceTier } from '../src/sim/progress';
import { createInitialState, runTicks } from '../src/sim/simulation';
import type { GameState } from '../src/sim/state';
import { roomFor } from '../src/sim/storage';
import { dailyConstruction } from '../src/sim/systems/construction';
import { addAnimals, dailyLivestock, herdSize, monthlyLivestock } from '../src/sim/systems/livestock';
import { runProduction, type WorkDay } from '../src/sim/systems/production';
import { dailyKnowledge, dailySchool, monthlyProgress } from '../src/sim/systems/progress';
import { dailyServices } from '../src/sim/systems/services';
import { sellValue } from '../src/sim/trade';

function empty(s: GameState): void {
  for (const k of Object.keys(s.resources) as (keyof GameState['resources'])[]) s.resources[k] = 0;
}
const day = (effort: [number, number][], month = 0): WorkDay => ({ month, effort: new Map(effort), laborEffort: 0 });

describe('M6: kademeler', () => {
  it('kampta köy binaları kilitlidir; şartlar sağlanınca köy olunur', () => {
    const s = createInitialState(3, 'easy');
    expect(buildingLock(s, 'mill')).toEqual({ kind: 'tier', tier: 1 });
    expect(placeBuilding(s, 'school', findSite(s, 'school')!)).toEqual({ ok: false, reason: 'cmd.lockedTier' });
    expect(canAdvanceTier(s)).toBe(false);
    // Kolay başlangıçta 4 ev ve tarla var; beşinci evi ve nüfusu ekle.
    createBuilding(s, 'house', true, findSite(s, 'house')!);
    const need = TIER_REQUIREMENTS[1].population - s.citizens.length;
    for (let i = 0; i < need; i++) createCitizen(s, { firstName: 'X', familyName: 'Y', gender: 'M', age: 20, householdId: null }).happiness = 70;
    for (const c of s.citizens) c.happiness = 70;
    expect(canAdvanceTier(s)).toBe(true);
    monthlyProgress(s, 3);
    expect(s.progress.tier).toBe(1);
    expect(buildingLock(s, 'mill')).toBeNull();
    expect(buildingLock(s, 'weaver')).toEqual({ kind: 'tech', tech: 'weaving' });
  });

  it('arpa ancak köy kademesinde ekilebilir', () => {
    const s = createInitialState(4, 'easy');
    const field = s.buildings.find((b) => b.field)!;
    expect(setFieldCrop(s, field.id, 'barley').ok).toBe(false);
    s.progress.tier = 1;
    expect(setFieldCrop(s, field.id, 'barley').ok).toBe(true);
  });
});

describe('M6: bilgi ve teknoloji', () => {
  it('okul öğretmeni bilgi üretir; puan yetince teknoloji açılır ve etkisi görülür', () => {
    const s = createInitialState(5, 'easy');
    s.progress.tier = 1;
    const school = createBuilding(s, 'school', true, findSite(s, 'school')!);
    dailyKnowledge(s, day([[school.id, 2]]));
    expect(s.progress.knowledge).toBeCloseTo(0.1);
    expect(unlockTech(s, 'milling').ok).toBe(false);
    s.progress.knowledge = TECHS.milling.cost;
    expect(unlockTech(s, 'milling').ok).toBe(true);
    expect(s.progress.knowledge).toBe(0);
    // Değirmenci %30 hızlı.
    empty(s);
    const mill = createBuilding(s, 'mill', true, findSite(s, 'mill')!);
    mill.input = { wheat: 1000 };
    runProduction(s, day([[mill.id, 1]]));
    expect(mill.pile?.flour ?? 0).toBeCloseTo(13);
  });

  it('ön koşulu ve kademesi olmayan teknoloji açılmaz', () => {
    const s = createInitialState(6);
    s.progress.knowledge = 500;
    expect(unlockTech(s, 'milling').ok).toBe(false); // kampta
    s.progress.tier = 2;
    expect(unlockTech(s, 'cheesemaking').ok).toBe(false); // hayvancılık yok
    expect(unlockTech(s, 'husbandry').ok).toBe(true);
    expect(unlockTech(s, 'cheesemaking').ok).toBe(true);
  });

  it('okula giden çocuk yeterince okuyunca eğitimli olur', () => {
    const s = createInitialState(7, 'easy');
    s.progress.tier = 1;
    const home = s.buildings.find((b) => b.type === 'house')!;
    const school = createBuilding(s, 'school', true, { x: home.x + 4, y: home.y, rot: 0 });
    const hh = s.households.find((h) => h.homeId === home.id)!;
    const kid = createCitizen(s, { firstName: 'K', familyName: hh.familyName, gender: 'F', age: 7, householdId: hh.id });
    const staffed = createCitizen(s, { firstName: 'T', familyName: 'Ö', gender: 'M', age: 30, householdId: null });
    staffed.jobBuildingId = school.id;
    const services = dailyServices(s, null);
    expect(services.school.has(home.id)).toBe(true);
    // Okul dönemi 1 Kasım – 30 Nisan: Kasım ve Mart'ta okulda, Haziran ve Eylül'de tatil.
    for (const [month, open] of [[8, true], [0, true], [3, false], [6, false]] as const) {
      dailySchool(s, day([[school.id, 1]], month), services);
      expect(!!kid.inSchool).toBe(open);
    }
    expect(kid.schooling).toBe(2);
    // Yeterince okuyunca mezun olur; yer varsa okul çağı bitene kadar devam eder.
    for (let i = 0; i < SCHOOL_DAYS_TO_GRADUATE; i++) dailySchool(s, day([[school.id, 1]], 9), services);
    expect(kid.educated).toBe(true);
    expect(kid.inSchool).toBe(true);
  });
});

describe('M6: hayvancılık ve yeni zincirler', () => {
  it('çobanlı inek otlağı süt verir; kışın yemsiz sürü küçülür', () => {
    const s = createInitialState(8, 'easy');
    empty(s);
    const pasture = createBuilding(s, 'pasture', true, findSite(s, 'pasture')!);
    s.tick = TICKS_PER_YEAR * 3;
    expect(addAnimals(s, 'cow', 4)).toBe(4);
    expect(pasture.herd!.kind).toBe('cow');
    dailyLivestock(s, day([[pasture.id, 1]]));
    // M9 aşama 5: ürün meradaki yığına gider, çoban depoya taşır.
    expect(pasture.pile?.milk ?? 0).toBeCloseTo(4 * ANIMALS.cow.produce.milk!);
    for (let i = 0; i < 6; i++) monthlyLivestock(s, 10); // Ocak, yem yok
    expect(herdSize(pasture)).toBeLessThan(4);
  });

  it('otlak dolunca fazlası kesilir (et ve post)', () => {
    const s = createInitialState(9, 'easy');
    empty(s);
    const pasture = createBuilding(s, 'pasture', true, findSite(s, 'pasture')!);
    s.tick = TICKS_PER_YEAR * 3;
    addAnimals(s, 'sheep', ANIMALS.sheep.capacity);
    // Fazladan iki genç erkek (tüccardan değil, doğmuş gibi).
    pasture.herd!.animals.push({ id: 9001, born: s.tick, female: false }, { id: 9002, born: s.tick, female: false });
    monthlyLivestock(s, 6); // Eylül: doğum yok
    expect(herdSize(pasture)).toBe(ANIMALS.sheep.capacity);
    // Genç erkeklerden biri yaşlı erkeğin yerini almak için kalır, diğeri kesilir.
    expect(pasture.herd!.animals.some((a) => a.id === 9001)).toBe(true);
    expect(pasture.herd!.animals.some((a) => a.id === 9002)).toBe(false);
    expect(pasture.pile?.meat ?? 0).toBeGreaterThan(0);
  });

  it('otlak boş kurulur; tüccardan hayvan alınır, yavrular doğar, yaşlılar ölür', () => {
    const s = createInitialState(12, 'easy');
    empty(s);
    s.tick = TICKS_PER_YEAR * 3;
    const pasture = createBuilding(s, 'pasture', true, findSite(s, 'pasture')!);
    expect(herdSize(pasture)).toBe(0);
    // Tüccardan iki koyun: biri erkek, biri dişi.
    s.merchant = { kind: 'grocer', leavesTick: s.tick + 1000, stock: {}, plague: false, animals: { sheep: 3 } };
    s.resources.logs = 500;
    expect(tradeWithMerchant(s, { logs: 200 }, {}, { sheep: 2 }).ok).toBe(true);
    expect(herdSize(pasture)).toBe(2);
    expect(pasture.herd!.animals.filter((a) => a.female)).toHaveLength(1);
    expect(s.merchant.animals!.sheep).toBe(1);
    // Otlakta yer yoksa alınamaz; tür yalnızca boş otlakta değişir.
    expect(tradeWithMerchant(s, { logs: 200 }, {}, { cow: 1 }).ok).toBe(false);
    expect(setPastureAnimal(s, pasture.id, 'cow').ok).toBe(false);
    // İlkbahar-yazda yavru doğar.
    for (let y = 0; y < 3; y++) for (let m = 0; m < 12; m++) {
      s.tick += TICKS_PER_YEAR / 12;
      s.resources.barley = 1000;
      monthlyLivestock(s, m);
    }
    expect(herdSize(pasture)).toBeGreaterThan(2);
    expect(pasture.herd!.animals.some((a) => a.born > TICKS_PER_YEAR * 3)).toBe(true);
    // Ömrünü dolduran ölür.
    const first = pasture.herd!.animals[0]!;
    first.born = s.tick - ANIMALS.sheep.lifespanYears * TICKS_PER_YEAR - 1;
    monthlyLivestock(s, 6);
    expect(pasture.herd!.animals.some((a) => a.id === first.id)).toBe(false);
  });

  it('terzi deri yoksa kumaştan giysi diker; tütsücü ortak yakacağı fazla harcamaz', () => {
    const s = createInitialState(10, 'easy');
    empty(s);
    // M9: girdi atölyenin stoğundan, ürün iş yerindeki yığına.
    const tailor = createBuilding(s, 'tailor', true, findSite(s, 'tailor')!);
    tailor.input = { cloth: 10 };
    runProduction(s, day([[tailor.id, 1]]));
    expect(tailor.pile?.clothes ?? 0).toBeCloseTo(0.25);
    expect(tailor.input.cloth ?? 0).toBeCloseTo(9.75);

    empty(s);
    const smoke = createBuilding(s, 'smokehouse', true, findSite(s, 'smokehouse')!);
    const inp = (smoke.input = { meat: 1.5, fish: 10, firewood: 0.2 }); // yakacak ~0,67 iş birimine yeter
    runProduction(s, day([[smoke.id, 1]]));
    const smoked = smoke.pile?.smoked ?? 0;
    expect(smoked / 3).toBeCloseTo(0.2 / 0.3, 5);
    expect(inp.firewood ?? 0).toBeCloseTo(0, 6);
    expect((inp.meat ?? 0) + (inp.fish ?? 0) + smoked).toBeCloseTo(11.5, 5); // korunum
  });
});

describe('M6: lord istekleri ve lütuflar', () => {
  function village(): GameState {
    const s = createInitialState(11, 'easy');
    s.progress.tier = 1;
    s.tick = Math.ceil(s.tick / TICKS_PER_MONTH + 1) * TICKS_PER_MONTH;
    return s;
  }

  it('ilkbaharda iki seçenekli istek gelir; teslim edilince iyilik puanı kazanılır', () => {
    const s = village();
    monthlyProgress(s, 0);
    const d = s.decisions.find((x) => x.kind === 'lord');
    expect(d).toBeTruthy();
    if (d?.kind !== 'lord') return;
    expect(d.options.length).toBeGreaterThanOrEqual(1);
    const idx = d.options.findIndex((o) => o.kind === 'deliver');
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(resolveDecision(s, d.id, idx === 0 ? 'first' : 'second').ok).toBe(true);
    const r = s.progress.request!;
    expect(r.kind).toBe('deliver');
    if (r.kind !== 'deliver') return;
    s.resources[r.resource] = r.amount + 5;
    expect(deliverToLord(s).ok).toBe(true);
    expect(s.progress.request).toBeNull();
    expect(s.progress.favor).toBe(r.reward);
    expect(s.progress.requestsDone).toBe(1);
  });

  it('süresi dolan istek ihmal sayılır: puan düşer, sonraki istek ağırlaşır', () => {
    const s = village();
    s.progress.request = { kind: 'deliver', resource: 'tools', amount: 999, delivered: 0, deadlineTick: s.tick, reward: 3 };
    monthlyProgress(s, 9);
    expect(s.progress.favor).toBeLessThan(0);
    expect(s.progress.requestsFailed).toBe(1);
    expect(s.progress.neglect).toBe(1);
  });

  it('lütuflar iyilik puanıyla alınır', () => {
    const s = village();
    expect(spendFavor(s, 'supplies').ok).toBe(false);
    s.progress.favor = 20;
    const tools = s.resources.tools;
    expect(spendFavor(s, 'supplies').ok).toBe(true);
    expect(s.resources.tools).toBeGreaterThan(tools);
    expect(spendFavor(s, 'town_rights').ok).toBe(true);
    expect(s.progress.townRights).toBe(true);
    expect(spendFavor(s, 'town_rights').ok).toBe(false);
    expect(s.progress.favor).toBe(7);
  });
});

describe('M6: ev yükseltme, gümüş, kayıt', () => {
  it('ahşap ev taş eve yükseltilir; aile evde kalır', () => {
    const s = createInitialState(12, 'easy');
    const home = s.buildings.find((b) => b.type === 'house')!;
    expect(upgradeBuilding(s, home.id).ok).toBe(false); // kademe yok
    s.progress.tier = 2;
    s.progress.techs.push('masonry');
    s.resources.stone = 100;
    s.resources.bricks = 100;
    s.resources.lumber = 100;
    expect(upgradeBuilding(s, home.id).ok).toBe(true);
    expect(s.households.some((h) => h.homeId === home.id)).toBe(true);
    // Malzemeyi köylüler taşır (M9); taşınmadan iş ilerlemez.
    for (let i = 0; i < 20; i++) dailyConstruction(s, new Map([[home.id, 4]]));
    expect(home.type).toBe('house');
    for (let d = 0; d < 120 && home.upgrade; d++) runTicks(s, 20);
    expect(home.type).toBe('stone_house');
    expect(home.upgrade).toBeNull();
  });

  it('gümüş depoda yer kaplamaz ve sabit değerle takas edilir', () => {
    const s = createInitialState(13);
    expect(roomFor(s, 'silver')).toBe(Infinity);
    expect(sellValue(s, 'silver', 50)).toBe(50);
  });

  it('M6 durumu kayıttan sonra korunur; eski kayıt varsayılanlarla açılır', () => {
    const s = createInitialState(14, 'easy');
    s.progress.techs.push('milling');
    s.progress.favor = 5;
    createBuilding(s, 'pasture', true, findSite(s, 'pasture')!);
    expect(deserialize(serialize(s))).toEqual(s);

    const file = JSON.parse(serialize(s));
    delete file.state.progress;
    delete file.state.diet.dairy;
    delete file.state.resources.silver;
    for (const c of file.state.citizens) {
      delete c.educated;
      delete c.schooling;
    }
    for (const b of file.state.buildings) {
      delete b.herd;
      delete b.upgrade;
    }
    const back = deserialize(JSON.stringify(file));
    expect(back.progress.tier).toBe(0);
    expect(back.resources.silver).toBe(0);
    runTicks(back, TICKS_PER_MONTH + TICKS_PER_DAY);
    expect(back.citizens.length).toBeGreaterThan(0);
  });

  it('ilk kış atlatılınca başarım kazanılır', () => {
    const s = createInitialState(15, 'easy');
    runTicks(s, 13 * TICKS_PER_MONTH);
    expect(s.progress.achievements.firstWinter).toBeGreaterThan(0);
  });
  it('kömürcü kütükten kömür yapar; izabe ocağı kömürsüz demir eritmez', () => {
    const s = createInitialState(12, 'easy');
    empty(s);
    const kiln = createBuilding(s, 'charcoal_kiln', true, findSite(s, 'charcoal_kiln')!);
    kiln.input = { logs: 3 };
    runProduction(s, day([[kiln.id, 1]]));
    expect(kiln.pile?.coal ?? 0).toBeCloseTo(1);
    expect(kiln.input.logs ?? 0).toBeCloseTo(1.5);

    const smelter = createBuilding(s, 'smelter', true, findSite(s, 'smelter')!);
    smelter.input = { iron_ore: 5, firewood: 5 };
    runProduction(s, day([[smelter.id, 1]]));
    expect(smelter.pile?.iron ?? 0).toBe(0);
    smelter.input.coal = 5;
    runProduction(s, day([[smelter.id, 1]]));
    expect(smelter.pile?.iron ?? 0).toBeGreaterThan(0);
  });
});
