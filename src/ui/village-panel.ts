import { BUILDINGS } from '../data/buildings';
import { AGE_ADULT, AGE_CHILD, AGE_ELDER, AGE_RETIRE, AGE_WORK } from '../data/population';
import { t } from '../i18n';
import { ageOf, findBuilding, findCitizen, householdHead, housingCapacity } from '../sim/queries';
import { DEATH_CAUSES, type Citizen, type GameState, type Household } from '../sim/state';
import { agePyramid, type PyramidBand } from './chart';
import { averageHappiness, happinessContext, happinessFactors } from '../sim/systems/happiness';
import { dailyServices } from '../sim/systems/services';
import { agentBusy, agentNext, type BusyKind } from '../sim/systems/agents';
import { ENERGY } from '../data/agents';
import { button, el } from './dom';
import { moodIconId, svgIcon, type UiIconId } from './icons';
import { Panel, section, segmented, statRow } from './panel';

export type VillageTab = 'overview' | 'list' | 'track';

interface TrackRow {
  row: HTMLButtonElement;
  dot: HTMLElement;
  job: HTMLElement;
  meter: HTMLElement;
  fill: HTMLElement;
  now: HTMLElement;
  next: HTMLElement;
}

const BUSY_KINDS: readonly BusyKind[] = ['work', 'walk', 'rest', 'idle'];
/** İş takibi kaç tick'te bir yenilenir (canlı ama düğmeler dokunurken kaçmasın). */
const TRACK_REFRESH_TICKS = 10;

export interface VillagePanelActions {
  drawPortrait(c: Citizen, canvas: HTMLCanvasElement): void;
  /** Kamerayı karoya kaydırır. */
  focusTile(x: number, y: number): void;
  /** Haritada görünen köylünün şu anki işi (görselden). */
  activity(id: number): { key: string; place?: string } | null;
  /** Seçili köylü değişti (haritadaki halka). */
  selectCitizen(id: number | null): void;
  /** Kamera köylüyü izlesin. */
  follow(id: number): void;
  /** Binayı haritada gösterip kartını açar (köylünün evi, iş yeri). */
  showBuilding(id: number): void;
  close(): void;
}

const BAND_YEARS = 5;
/** Yaş piramidinin açık/kapalı tercihi (arayüz ayarı, oyun durumuna girmez). */
const PYRAMID_KEY = 'surgun.pyramid';
const TOP_BAND = 75;

export function lifeStage(age: number): string {
  if (age < AGE_CHILD) return 'citizen.stage.baby';
  if (age < AGE_WORK) return 'citizen.stage.child';
  if (age < AGE_ADULT) return 'citizen.stage.apprentice';
  if (age < AGE_ELDER) return 'citizen.stage.adult';
  if (age < AGE_RETIRE) return 'citizen.stage.elder';
  return 'citizen.stage.retired';
}

/** Köylünün mesleği; işi yoksa genel işçi ya da yaş evresi (liste ve bina kartı). */
export function citizenJobText(state: GameState, c: Citizen): string {
  if (c.jobBuildingId !== null) {
    const b = findBuilding(state, c.jobBuildingId);
    const job = b ? BUILDINGS[b.type].job : undefined;
    return job ? t(`job.${job}`) : t('citizen.laborer');
  }
  const age = ageOf(state, c);
  return age >= AGE_WORK && age < AGE_RETIRE ? t('citizen.laborer') : t(lifeStage(age));
}

/** Hane reisinin adı soyadı (aynı soyadlı aileler ayırt edilsin). */
export function householdHeadName(state: GameState, h: Household): string {
  const head = householdHead(state, h);
  return head ? `${head.firstName} ${head.familyName}` : h.familyName;
}

/** Altın çerçeveli yüzde göstergesi. */
function meterCard(label: string, percent: number, warn = false, icon?: UiIconId): HTMLElement {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const card = el('div', 'village-meter-card');
  const top = el('div', 'village-meter-top');
  const labelEl = el('span', 'village-meter-label');
  if (icon) labelEl.append(svgIcon(icon, 'ui-svg meter-svg'));
  labelEl.append(el('span', '', label));
  top.append(labelEl, el('span', `village-meter-val${warn ? ' warn' : ''}`, `%${clamped}`));
  const bar = el('div', 'meter');
  const fill = el('div');
  fill.style.width = `${clamped}%`;
  fill.classList.toggle('warn', warn);
  bar.append(fill);
  card.append(top, bar);
  return card;
}

function formatContribution(avg: number): string {
  const abs = Math.abs(avg);
  const mag = abs >= 1 ? String(Math.round(abs)) : Math.max(0.1, Math.round(abs * 10) / 10).toFixed(1);
  return `${avg > 0 ? '+' : '−'}${mag}`;
}

/**
 * Köy paneli (GDD 5, 18): 3 sayfa — Genel (sağlık/mutluluk + döküm + nüfus + yaş piramidi),
 * Köylüler (arama + aile listesi + köylü kartı) ve İş takibi (canlı durum ve meslek süzgeci).
 */
export class VillagePanel extends Panel {
  private readonly summary = el('div', 'village-summary');
  private readonly filters = el('div', 'track-filters');
  private readonly profile = el('div', 'citizen-profile');
  private readonly portrait = el('canvas', 'citizen-portrait');
  private portraitKey = '';
  private readonly overview = el('div', 'village-overview');
  private readonly listBox = el('div', 'citizen-list');
  private readonly detail = el('div', 'citizen-detail');
  private readonly search = el('input', 'search-input');
  private selected: number | null = null;
  private query = '';
  private mode: VillageTab = 'overview';
  /** İş takibinde meslek süzgeci ('' = hepsi, 'laborer' = boştaki işçiler). */
  private jobFilter = '';
  /** İş takibinde durum süzgeci (null = hepsi). */
  private busyFilter: BusyKind | null = null;
  private jobMenuOpen = false;
  private readonly modeBox = el('div');
  private modeShown: VillageTab | null = null;
  private readonly trackBox = el('div', 'track-box');
  /** İş takibinin yapısı (satırlar, süzgeç) yalnızca bu anahtar değişince kurulur; metinler yerinde güncellenir. */
  private trackShape = '';
  private trackRows = new Map<number, TrackRow>();
  private trackEmpty: HTMLElement | null = null;
  private busyPct: Record<BusyKind, HTMLElement> | null = null;
  private busyBtns: Record<BusyKind, HTMLButtonElement> | null = null;
  /** Listede açılmış aileler (hane kimliği). */
  private expanded = new Set<number>();
  /** Son dokunulan aile satırı ve ekrandaki yeri (yeniden çizimde korunur). */
  private anchor: { id: number; top: number } | null = null;
  private pyramidOpen = localStorage.getItem(PYRAMID_KEY) === '1';

  constructor(root: HTMLElement, private readonly actions: VillagePanelActions) {
    super(root, t('village.title'), () => actions.close());
    this.search.type = 'search';
    this.search.placeholder = t('village.search');
    this.search.addEventListener('input', () => {
      this.query = this.search.value.trim().toLocaleLowerCase('tr-TR');
      this.invalidate();
    });
    // Arama kutusuna yazarken oyun kısayolları çalışmasın.
    this.search.addEventListener('keydown', (e) => e.stopPropagation());
    this.index.append(this.modeBox, this.summary, this.search, this.filters, this.profile);
    this.body.append(this.overview, this.listBox, this.trackBox, this.detail);
    this.detail.hidden = true;
  }

  /** Belirli bir sekmeye geçer (ör. HUD rozetlerinden). */
  showTab(tab: VillageTab): void {
    this.mode = tab;
    this.jobMenuOpen = false;
    if (this.selected !== null) {
      this.selected = null;
      this.actions.selectCitizen(null);
    }
    this.trackShape = '';
    this.invalidate();
    this.index.scrollTop = 0;
    this.body.scrollTop = 0;
  }

  /** Köylü kartını açar (ör. başka bir panelden). */
  showCitizen(id: number | null): void {
    this.selected = id;
    this.actions.selectCitizen(id);
    this.invalidate();
    this.index.scrollTop = 0;
    this.body.scrollTop = 0;
  }

  protected override key(state: GameState): string {
    if (this.selected !== null) {
      return `${super.key(state)}|${this.selected}|${this.activityText(this.selected)}|${Math.round((state.citizens.find((c) => c.id === this.selected)?.energy ?? 0) / 5)}`;
    }
    if (this.mode === 'overview') {
      return `overview|${super.key(state)}|${state.citizens.length}|${state.households.length}|${state.stats.births}|${state.layoutVersion}|${this.pyramidOpen}`;
    }
    if (this.mode === 'track') {
      return `track|${this.jobFilter}|${this.busyFilter ?? ''}|${this.jobMenuOpen ? 1 : 0}|${Math.floor(state.tick / TRACK_REFRESH_TICKS)}|${state.citizens.length}`;
    }
    const sig = state.citizens.map((c) => `${c.id}:${Math.floor(ageOf(state, c))}:${c.jobBuildingId ?? ''}:${c.householdId}`).join(',');
    return `list|${this.query}|${sig}|${state.households.map((h) => `${h.id}:${h.homeId ?? ''}`).join(',')}|${state.stats.births}|${[...this.expanded].join(',')}`;
  }

  protected render(state: GameState): void {
    const c = this.selected !== null ? findCitizen(state, this.selected) : undefined;
    if (this.selected !== null && !c) this.selected = null;
    const inDetail = !!c;
    const isOverview = !inDetail && this.mode === 'overview';
    const isList = !inDetail && this.mode === 'list';
    const isTrack = !inDetail && this.mode === 'track';
    this.modeBox.hidden = inDetail;
    this.overview.hidden = !isOverview;
    this.search.hidden = !isList;
    this.listBox.hidden = !isList;
    this.trackBox.hidden = !isTrack;
    this.detail.hidden = !inDetail;
    this.profile.hidden = !inDetail;
    this.summary.hidden = !isOverview;
    this.filters.hidden = !isTrack;

    if (c) {
      this.renderDetail(state, c);
      return;
    }

    if (this.modeShown !== this.mode) {
      this.modeShown = this.mode;
      this.modeBox.replaceChildren(
        segmented<VillageTab>(
          [
            { id: 'overview', label: t('village.modeOverview') },
            { id: 'list', label: t('village.modeList') },
            { id: 'track', label: t('village.modeTrack') },
          ],
          this.mode,
          (m) => {
            this.body.scrollTop = 0;
            this.index.scrollTop = 0;
            this.mode = m;
            this.jobMenuOpen = false;
            this.trackShape = '';
            this.invalidate();
          },
        ),
      );
    }

    if (isOverview) this.renderOverview(state);
    else if (isList) this.renderList(state);
    else this.renderTrack(state);
  }

  private renderOverview(state: GameState): void {
    const homeless = state.households.filter((h) => h.homeId === null).length;
    const yearStart = state.history.yearly[state.history.yearly.length - 1];
    const deathsNow = DEATH_CAUSES.reduce((s, k) => s + state.stats.deaths[k], 0);
    const births = state.stats.births - (yearStart?.births ?? 0);
    const deaths = deathsNow - (yearStart?.deaths ?? 0);
    const pop = state.citizens.length;
    const health = pop ? state.citizens.reduce((s, x) => s + x.health, 0) / pop : 0;
    const mood = averageHappiness(state);

    const meters = el('div', 'village-meters');
    meters.append(
      meterCard(t('village.health'), health, health < 50, 'health'),
      meterCard(t('village.happiness'), mood, mood < 40, moodIconId(mood)),
    );

    this.summary.replaceChildren(meters);

    // Mutluluğu etkileyenler dökümü: happinessFactors tüm köylüler için toplanır.
    const breakdownHead = section(t('village.happyBreakdown'));
    const breakdownBox = el('div', 'happy-breakdown');
    if (pop > 0) {
      const ctx = happinessContext(state, dailyServices(state, null));
      const agg = new Map<string, { total: number; count: number }>();
      for (const c of state.citizens) {
        for (const f of happinessFactors(state, c, ctx)) {
          const cur = agg.get(f.key);
          if (cur) {
            cur.total += f.value;
            cur.count++;
          } else {
            agg.set(f.key, { total: f.value, count: 1 });
          }
        }
      }
      const sorted = [...agg.entries()]
        .map(([key, v]) => ({ key, avg: v.total / pop, total: v.total, count: v.count }))
        .sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || b.count - a.count);

      if (sorted.length === 0) {
        breakdownBox.append(el('p', 'panel-empty', t('village.happyNone')));
      } else {
        const list = el('div', 'stat-grid happy-grid');
        for (const item of sorted) {
          const row = el('div', `stat-row happy-row ${item.total > 0 ? 'good' : 'warn'}`);
          const right = el('span', 'happy-val-wrap');
          right.append(
            el('span', 'happy-people', t('village.happyPeople', { n: item.count })),
            el('span', 'stat-value', formatContribution(item.avg)),
          );
          row.append(el('span', 'stat-label', t(item.key)), right);
          list.append(row);
        }
        breakdownBox.append(list);
      }
    } else {
      breakdownBox.append(el('p', 'panel-empty', t('village.happyNone')));
    }

    const grid = el('div', 'stat-grid');
    grid.append(
      statRow(t('village.people'), String(pop)),
      statRow(t('village.families'), String(state.households.length)),
      statRow(t('village.housing'), t('village.housingValue', { people: pop, capacity: housingCapacity(state) })),
      statRow(t('village.homeless'), String(homeless), homeless > 0 ? 'warn' : ''),
      statRow(t('village.thisYear'), t('village.thisYearValue', { births, deaths })),
      statRow(
        t('village.lifespan'),
        state.stats.adultDeaths > 0
          ? t('village.lifespanValue', { years: Math.round(state.stats.adultDeathAgeSum / state.stats.adultDeaths) })
          : t('citizen.none'),
      ),
      statRow(t('village.sick'), String(state.citizens.filter((x) => x.illness).length), state.citizens.some((x) => x.illness?.disease === 'plague') ? 'warn' : ''),
    );

    const bands: PyramidBand[] = [];
    for (let from = 0; from <= TOP_BAND; from += BAND_YEARS) {
      bands.push({ label: from === TOP_BAND ? `${from}+` : `${from}–${from + BAND_YEARS - 1}`, men: 0, women: 0 });
    }
    for (const x of state.citizens) {
      const i = Math.min(bands.length - 1, Math.floor(ageOf(state, x) / BAND_YEARS));
      if (x.gender === 'M') bands[i]!.men++;
      else bands[i]!.women++;
    }
    const toggle = button(`${this.pyramidOpen ? '▾' : '▸'} ${t('village.pyramid')}`, () => {
      this.pyramidOpen = !this.pyramidOpen;
      localStorage.setItem(PYRAMID_KEY, this.pyramidOpen ? '1' : '0');
      this.invalidate();
    }, 'section-toggle');

    if (!this.pyramidOpen) {
      this.overview.replaceChildren(breakdownHead, breakdownBox, section(t('village.people')), grid, toggle);
      return;
    }
    const pyramid = agePyramid(bands, { men: t('village.men'), women: t('village.women') }, (b) =>
      t('village.pyramidTip', { band: b.label, men: b.men, women: b.women }),
    );
    this.overview.replaceChildren(breakdownHead, breakdownBox, section(t('village.people')), grid, toggle, pyramid);
  }

  private jobText(state: GameState, c: Citizen): string {
    return citizenJobText(state, c);
  }

  /**
   * Köylü listesi aileye (haneye) göre gruplanır: aile satırına dokununca üyeleri açılır.
   * Arama yapılırken eşleşen üyeler açık gösterilir.
   */
  private renderList(state: GameState): void {
    const match = (c: Citizen) => !this.query || `${c.firstName} ${c.familyName}`.toLocaleLowerCase('tr-TR').includes(this.query);
    const byHousehold = new Map<number, Citizen[]>();
    for (const c of state.citizens) {
      if (!match(c) || c.householdId === null) continue;
      const list = byHousehold.get(c.householdId);
      if (list) list.push(c);
      else byHousehold.set(c.householdId, [c]);
    }
    const families = state.households
      .filter((h) => byHousehold.has(h.id))
      .map((h) => ({ h, headName: householdHeadName(state, h) }))
      .sort((a, b) => a.headName.localeCompare(b.headName, 'tr') || a.h.id - b.h.id);
    const rows: HTMLElement[] = [];
    for (const { h, headName } of families) {
      const members = byHousehold.get(h.id)!.sort((a, b) => a.birthTick - b.birthTick);
      const open = !!this.query || this.expanded.has(h.id);
      const home = h.homeId !== null ? findBuilding(state, h.homeId) : undefined;
      const head = button('', () => {
        this.anchor = { id: h.id, top: head.getBoundingClientRect().top };
        if (this.expanded.has(h.id)) this.expanded.delete(h.id);
        else this.expanded.add(h.id);
        this.invalidate();
      }, `family-row${open ? ' open' : ''}`);
      head.dataset.household = String(h.id);
      const total = state.citizens.filter((c) => c.householdId === h.id).length;
      head.append(
        el('span', 'family-caret', open ? '▾' : '▸'),
        el('span', 'citizen-name', total > 1 ? t('village.family', { name: headName }) : headName),
        el('span', `citizen-meta${home ? '' : ' warn'}`, `${t('village.familySize', { n: total })} · ${home ? t(BUILDINGS[home.type].nameKey) : t('citizen.homeless')}`),
      );
      rows.push(head);
      if (!open) continue;
      for (const c of members) {
        const row = button('', () => this.showCitizen(c.id), 'citizen-row member');
        row.append(
          el('span', 'citizen-gender', c.gender === 'M' ? '♂' : '♀'),
          el('span', 'citizen-name', `${c.firstName} ${c.familyName}`),
          el('span', 'citizen-meta', `${Math.floor(ageOf(state, c))} · ${this.jobText(state, c)}`),
        );
        rows.push(row);
      }
      if (this.query) continue;
      const inHome = new Set(members.map((m) => m.id));
      const relatives = state.citizens.filter(
        (x) => !inHome.has(x.id) && members.some((m) => m.ancestors[0] === x.id || m.ancestors[1] === x.id || x.ancestors[0] === m.id || x.ancestors[1] === m.id),
      );
      for (const c of relatives.sort((a, b) => a.birthTick - b.birthTick)) {
        const row = button('', () => this.showCitizen(c.id), 'citizen-row member elsewhere');
        row.append(
          el('span', 'citizen-gender', c.gender === 'M' ? '♂' : '♀'),
          el('span', 'citizen-name', `${c.firstName} ${c.familyName}`),
          el('span', 'citizen-meta', `${Math.floor(ageOf(state, c))} · ${t('village.elsewhere')}`),
        );
        rows.push(row);
      }
    }
    this.listBox.replaceChildren(...rows);
    if (this.anchor) {
      const row = this.listBox.querySelector<HTMLElement>(`[data-household="${this.anchor.id}"]`);
      if (row) this.body.scrollTop += row.getBoundingClientRect().top - this.anchor.top;
      this.anchor = null;
    }
  }

  /** Meslek süzgeci için anahtar: binanın mesleği ya da 'laborer'. */
  private jobKey(state: GameState, c: Citizen): string {
    if (c.jobBuildingId === null) return 'laborer';
    const b = findBuilding(state, c.jobBuildingId);
    return (b && BUILDINGS[b.type].job) ?? 'laborer';
  }

  /**
   * Canlı iş takibi (GDD 7.8): çalışabilir yaştaki herkes; ad, meslek, şu an, sıradaki iş,
   * enerji. Üstte dokunulabilir durum kutuları ve oyun içi meslek seçicisi; satırlar bir kez
   * kurulup yerinde güncellenir (dokunuş kaçmasın).
   */
  private renderTrack(state: GameState): void {
    const adults = state.citizens.filter((c) => c.agent && ageOf(state, c) >= AGE_WORK);
    const jobs = new Map<string, number>();
    for (const c of adults) {
      const k = this.jobKey(state, c);
      jobs.set(k, (jobs.get(k) ?? 0) + 1);
    }
    if (this.jobFilter && !jobs.has(this.jobFilter)) this.jobFilter = '';
    const jobLabel = (k: string) => (k === 'laborer' ? t('citizen.laborer') : t(`job.${k}`));
    const shown = adults
      .filter((c) => !this.jobFilter || this.jobKey(state, c) === this.jobFilter)
      .sort((a, b) => jobLabel(this.jobKey(state, a)).localeCompare(jobLabel(this.jobKey(state, b)), 'tr') || a.firstName.localeCompare(b.firstName, 'tr') || a.id - b.id);

    const shape = `${this.jobFilter}|${this.jobMenuOpen ? 1 : 0}|${[...jobs.entries()].map(([k, n]) => k + n).join(',')}|${shown.map((c) => c.id).join(',')}`;
    if (shape !== this.trackShape || !this.busyPct || !this.busyBtns) {
      this.trackShape = shape;
      const busy = el('div', 'busy-bar');
      const pct = {} as Record<BusyKind, HTMLElement>;
      const btns = {} as Record<BusyKind, HTMLButtonElement>;
      for (const k of BUSY_KINDS) {
        const cell = button('', () => {
          this.busyFilter = this.busyFilter === k ? null : k;
          this.invalidate();
        }, `busy-cell busy-${k}${this.busyFilter === k ? ' active' : ''}`);
        pct[k] = el('span', 'busy-pct');
        cell.append(pct[k], el('span', 'busy-label', t(`track.${k}`)));
        btns[k] = cell;
        busy.append(cell);
      }
      this.busyPct = pct;
      this.busyBtns = btns;

      // Oyun içi açılır meslek seçicisi (tarayıcı <select> yerine)
      const currentJobText = this.jobFilter
        ? `${jobLabel(this.jobFilter)} (${jobs.get(this.jobFilter) ?? 0})`
        : t('track.allJobs', { n: adults.length });
      const pickerWrap = el('div', 'track-picker');
      const pickerBtn = button('', () => {
        this.jobMenuOpen = !this.jobMenuOpen;
        this.invalidate();
      }, `track-picker-btn${this.jobMenuOpen ? ' open' : ''}`);
      pickerBtn.append(el('span', 'track-picker-label', currentJobText), el('span', 'track-picker-caret', this.jobMenuOpen ? '▴' : '▾'));
      pickerWrap.append(pickerBtn);

      if (this.jobMenuOpen) {
        const menu = el('div', 'track-job-menu');
        const addOpt = (value: string, label: string) => {
          menu.append(
            button(label, () => {
              this.jobFilter = value;
              this.jobMenuOpen = false;
              this.invalidate();
            }, `btn track-job-opt${value === this.jobFilter ? ' active' : ''}`),
          );
        };
        addOpt('', t('track.allJobs', { n: adults.length }));
        [...jobs.entries()]
          .sort((a, b) => jobLabel(a[0]).localeCompare(jobLabel(b[0]), 'tr'))
          .forEach(([k, n]) => addOpt(k, `${jobLabel(k)} (${n})`));
        pickerWrap.append(menu);
      }

      const rows = el('div', 'citizen-list');
      this.trackRows = new Map();
      for (const c of shown) {
        const row = button('', () => this.actions.follow(c.id), 'track-row');
        const top = el('div', 'track-top');
        const r: TrackRow = {
          row,
          dot: el('span', 'busy-dot'),
          job: el('span', 'citizen-meta'),
          meter: el('span', 'track-energy'),
          fill: el('span', 'track-energy-fill'),
          now: el('div', 'track-line'),
          next: el('div', 'track-line muted-line'),
        };
        r.meter.append(r.fill);
        top.append(r.dot, el('span', 'citizen-name', `${c.firstName} ${c.familyName}`), r.job, r.meter);
        row.append(top, r.now, r.next);
        rows.append(row);
        this.trackRows.set(c.id, r);
      }
      this.trackEmpty = el('p', 'panel-empty', t('track.filterEmpty'));
      this.trackEmpty.hidden = true;
      this.filters.replaceChildren(busy, pickerWrap);
      this.trackBox.replaceChildren(this.trackEmpty, rows, el('div', 'track-hint', t('track.hint')));
    }

    // Metinler ve durum süzgeci görünürlüğü: her yenilemede yerinde.
    const counts: Record<BusyKind, number> = { work: 0, walk: 0, rest: 0, idle: 0 };
    for (const c of shown) counts[agentBusy(state, c)]++;
    const total = Math.max(1, shown.length);
    for (const k of BUSY_KINDS) {
      this.busyPct![k].textContent = `%${Math.round((counts[k] / total) * 100)}`;
      this.busyBtns![k].classList.toggle('active', this.busyFilter === k);
    }

    const text = (a: { key: string; place?: string }) => (a.place ? `${t(a.key)} · ${t(a.place)}` : t(a.key));
    let visibleCount = 0;
    for (const c of shown) {
      const r = this.trackRows.get(c.id);
      if (!r) continue;
      const busyKind = agentBusy(state, c);
      const hidden = this.busyFilter !== null && busyKind !== this.busyFilter;
      r.row.hidden = hidden;
      if (hidden) continue;
      visibleCount++;
      const energy = Math.round(c.energy ?? ENERGY.max);
      r.dot.className = `busy-dot busy-${busyKind}`;
      r.job.textContent = jobLabel(this.jobKey(state, c));
      r.meter.className = `track-energy${energy < ENERGY.restBelow ? ' low' : ''}`;
      r.meter.title = `${t('citizen.energy')} %${energy}`;
      r.fill.style.width = `${energy}%`;
      r.now.textContent = `${t('track.now')}: ${this.activityText(c.id)}`;
      const next = agentNext(state, c);
      r.next.textContent = `${t('track.next')}: ${next ? text(next) : t('track.decide')}`;
    }
    if (this.trackEmpty) this.trackEmpty.hidden = visibleCount > 0;
  }

  private personLink(state: GameState, id: number | null): HTMLElement {
    if (id === null) return el('span', '', t('citizen.none'));
    const p = findCitizen(state, id);
    if (!p) return el('span', 'muted', t('citizen.deceased'));
    return button(`${p.firstName} ${p.familyName}`, () => this.showCitizen(p.id), 'link-btn');
  }

  private renderDetail(state: GameState, c: Citizen): void {
    const age = ageOf(state, c);
    const head = el('div', 'citizen-head');
    head.append(
      button(t('citizen.back'), () => this.showCitizen(null), 'btn'),
      el('strong', 'citizen-title font-medieval', `${c.gender === 'M' ? '♂' : '♀'} ${c.firstName} ${c.familyName}`),
    );
    const sub = el('div', 'citizen-sub', `${t('citizen.age', { age: Math.floor(age) })} · ${t(lifeStage(age))}${c.pregnancy ? ` · ${t('citizen.pregnant')}` : ''}`);

    const household = state.households.find((h) => h.id === c.householdId);
    const home = household?.homeId != null ? findBuilding(state, household.homeId) : undefined;
    const job = c.jobBuildingId !== null ? findBuilding(state, c.jobBuildingId) : undefined;

    const meters = el('div', 'village-meters citizen-meters');
    meters.append(
      meterCard(t('citizen.health'), c.health, c.health < 50, 'health'),
      meterCard(t('citizen.nourishment'), c.nourishment, c.nourishment < 40, 'food'),
      meterCard(t('citizen.happiness'), c.happiness, c.happiness < 30, moodIconId(c.happiness)),
      ...(c.energy !== undefined ? [meterCard(t('citizen.energy'), c.energy, c.energy < 20)] : []),
    );

    const rows = el('div', 'stat-grid');
    const needs = this.needs(c, !!home);
    rows.append(
      statRow(t('citizen.now'), this.activityText(c.id)),
      statRow(t('citizen.needs'), needs.length ? needs.map((n) => t(n)).join(', ') : t('citizen.needs.none'), needs.length ? 'warn' : ''),
      statRow(t('citizen.job'), this.jobText(state, c)),
      statRow(t('citizen.home'), home ? t(BUILDINGS[home.type].nameKey) : t('citizen.homeless'), home ? '' : 'warn'),
      statRow(
        t('citizen.illness'),
        c.illness
          ? `${t('citizen.illnessValue', { disease: `disease.${c.illness.disease}`, days: Math.ceil(c.illness.days) })}${c.illness.treated ? ` · ${t('citizen.treated')}` : ''}`
          : t('citizen.healthy'),
        c.illness ? 'warn' : '',
      ),
      statRow(t('citizen.tool'), c.tool > 0 ? t('citizen.days', { days: Math.round(c.tool) }) : t('citizen.noItem'), c.tool <= 0 && c.jobBuildingId !== null ? 'warn' : ''),
      statRow(t('citizen.clothes'), c.clothes > 0 ? t('citizen.days', { days: Math.round(c.clothes) }) : t('citizen.noItem'), c.clothes <= 0 ? 'warn' : ''),
      statRow(t('citizen.education'), c.educated ? t('citizen.educated') : c.schooling > 0 ? t('citizen.schooling', { days: c.schooling }) : t('citizen.noEducation')),
    );

    const family = el('div', 'stat-grid');
    const spouseRow = el('div', 'stat-row');
    spouseRow.append(
      el('span', 'stat-label', t('citizen.spouse')),
      c.spouseId !== null
        ? this.personLink(state, c.spouseId)
        : el('span', '', t(age < AGE_ADULT ? 'citizen.none' : c.widowedTick !== null ? 'citizen.widowed' : 'citizen.single')),
    );
    const parentsRow = el('div', 'stat-row');
    const parents = el('span', 'stat-links');
    parents.append(this.personLink(state, c.ancestors[0] ?? null), this.personLink(state, c.ancestors[1] ?? null));
    parentsRow.append(el('span', 'stat-label', t('citizen.parents')), parents);
    const kids = state.citizens.filter((x) => x.ancestors[0] === c.id || x.ancestors[1] === c.id);
    const kidsRow = el('div', 'stat-row');
    const kidLinks = el('span', 'stat-links');
    if (kids.length === 0) kidLinks.append(el('span', '', t('citizen.none')));
    for (const k of kids) kidLinks.append(this.personLink(state, k.id));
    kidsRow.append(el('span', 'stat-label', t('citizen.children')), kidLinks);
    family.append(spouseRow, parentsRow, kidsRow);

    const homeBtn = button(t('citizen.showHome'), () => home && this.actions.showBuilding(home.id), 'btn btn-lg btn-wide');
    homeBtn.disabled = !home;
    const jobBtn = button(t('citizen.showJob'), () => job && this.actions.showBuilding(job.id), 'btn btn-lg btn-wide');
    jobBtn.disabled = !job;
    const follow = button(t('citizen.follow'), () => this.actions.follow(c.id), 'btn btn-lg btn-wide');
    follow.disabled = this.actions.activity(c.id) === null;
    const btns = el('div', 'citizen-actions');
    follow.prepend(svgIcon('user'));
    homeBtn.prepend(svgIcon('houseMark'));
    jobBtn.prepend(svgIcon('hammerMark'));
    btns.append(follow, homeBtn, jobBtn);

    const factors = happinessFactors(state, c, happinessContext(state, dailyServices(state, null)));
    const mood = el('div', 'stat-grid');
    for (const f of factors) mood.append(statRow(t(f.key), `${f.value > 0 ? '+' : ''}${f.value}`, f.value < 0 ? 'warn' : 'good'));
    const key = [c.id, Math.floor(age), job?.type, c.gender].join('|');
    if (this.portraitKey !== key) {
      this.actions.drawPortrait(c, this.portrait);
      this.portraitKey = key;
    }
    this.profile.replaceChildren(head, sub, this.portrait, btns);
    this.detail.replaceChildren(meters, rows, section(t('citizen.happyFactors')), mood, section(t('citizen.family')), family);
  }

  private activityText(id: number): string {
    const a = this.actions.activity(id);
    if (!a) return t('activity.unknown');
    return a.place ? `${t(a.key)} · ${t(a.place)}` : t(a.key);
  }

  private needs(c: Citizen, housed: boolean): string[] {
    const out: string[] = [];
    if (c.nourishment < 40) out.push('citizen.needs.food');
    if (!housed) out.push('citizen.needs.home');
    if (c.illness) out.push('citizen.needs.healer');
    if (c.clothes <= 0) out.push('citizen.needs.clothes');
    if (c.tool <= 0 && c.jobBuildingId !== null) out.push('citizen.needs.tool');
    if (c.happiness < 30) out.push('citizen.needs.joy');
    return out;
  }

  /** Panel kapanınca köylü kartı da kapanır; seçili sekme hatırlanır. */
  override setOpen(open: boolean): void {
    if (!open) this.portraitKey = '';
    if (!open && this.selected !== null) {
      this.selected = null;
      this.actions.selectCitizen(null);
    }
    super.setOpen(open);
  }
}
