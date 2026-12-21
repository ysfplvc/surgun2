import { BUILDINGS, type BuildingType } from '../data/buildings';
import { CROP_IDS, CROPS, type CropId } from '../data/crops';
import { ANIMAL_IDS, ANIMALS, type AnimalId } from '../data/livestock';
import { KNOWLEDGE_PER_DAY, SCHOOL_DAYS_TO_GRADUATE, SCHOOL_MIN_AGE, SCHOOL_TERM_MONTHS, SCHOOL_TERM_START } from '../data/progress';
import { AGE_WORK } from '../data/population';
import { upgradeProblem, upgradeTarget } from '../sim/commands';
import type { MaterialId, ResourceId } from '../data/resources';
import { HAULER, PRESENCE_FULL } from '../data/agents';
import { buildingThumb } from '../render/building-thumbs';
import { deliveredFraction, siteCost, siteDelivered, upgradeWork } from '../sim/systems/construction';
import { herdCare, herdSize, isAdult } from '../sim/systems/livestock';
import { ageOf, findBuilding, occupancyByHome } from '../sim/queries';
import { JOBS } from '../data/jobs';
import { t } from '../i18n';
import { buildingDistance, buildingRect, maxWorkersOf } from '../sim/placement';
import { reputation } from '../sim/trade';
import { invUnits, storageUse } from '../sim/storage';
import { fieldTiles, landFertility } from '../sim/systems/farming';
import { homeOf, travelFactor } from '../sim/systems/logistics';
import { depositKind, depositLeft } from '../sim/deposits';
import { treesAround } from '../sim/systems/nature';
import { wildAround } from '../sim/wild';
import { animalsNear, fishNear } from '../sim/wildlife';
import { WILDLIFE, type WildAnimal } from '../data/wildlife';
import { WILD_GATHER_RADIUS } from '../data/wild';
import type { Building, Citizen, GameState } from '../sim/state';
import { citizenJobText, householdHeadName } from './village-panel';
import { commuteOf, efficiency, workerCandidates } from '../sim/systems/workforce';
import { dateFromTick } from '../sim/calendar';
import { homesServedBy } from '../sim/systems/services';
import { HEALER_PATIENTS_PER_DAY } from '../data/society';
import { MONTHS, TICKS_PER_DAY } from '../data/calendar';
import { button, el } from './dom';
import { materialsEl, moodIconId, resourceSvg, svgIcon } from './icons';

const EXTRA_REFRESH_TICKS = 10;
const CHOOSER_ROWS = 15;

export interface BuildingCardActions {
  setWorkers(buildingId: number, count: number): void;
  setCrop(buildingId: number, crop: CropId): void;
  demolish(buildingId: number): void;
  openTrade(): void;
  upgrade(buildingId: number): void;
  setAnimal(buildingId: number, kind: AnimalId): void;
  showCitizen(citizenId: number): void;
  assignCitizen(citizenId: number, buildingId: number): void;
  releaseCitizen(citizenId: number): void;
  openGuide(type: BuildingType): void;
  focusBuilding(buildingId: number): void;
  close(): void;
}

type DetailItem =
  | { kind: 'text'; text: string }
  | { kind: 'res'; label: string; inv: Partial<Record<ResourceId, number>>; suffix?: string; emptyText?: string; boldLabel?: boolean }
  | { kind: 'site'; cost: Partial<Record<MaterialId, number>>; got: Partial<Record<MaterialId, number>>; suffix?: string }
  | { kind: 'mood'; label: string; value: number }
  | { kind: 'stats'; stats: { label: string; value: string; warn?: boolean }[] }
  | { kind: 'meter'; label: string; value: number };

export class BuildingCard {
  private readonly box = el('div', 'parchment-card building-card book-panel');
  private readonly body = el('div', 'card-body');
  private readonly pager = el('div', 'card-pager');
  private readonly titleIcon = el('span', 'card-title-icon');
  private readonly title = el('div', 'card-title font-medieval');
  private readonly status = el('div', 'card-status icon-row');
  private readonly progressWrap = el('div', 'meter card-progress');
  private readonly progressFill = el('div');
  private readonly jobBar = el('div', 'card-job-bar');
  private readonly jobLabel = el('span', 'card-job-label');
  private readonly workersRow = el('div', 'card-workers-inline');
  private readonly workersText = el('span', 'card-workers-pill');
  private readonly cropRow = el('div', 'card-row card-buttons');
  private readonly cropButtons = new Map<CropId, HTMLButtonElement>();
  private readonly animalRow = el('div', 'card-row card-buttons');
  private readonly animalButtons = new Map<AnimalId, HTMLButtonElement>();
  private readonly upgradeBtn: HTMLButtonElement;
  private readonly detail = el('div', 'card-detail');
  private readonly extra = el('div', 'card-extra');
  private extraKey = '';
  private extraTick = -1;
  private chooserOpen = false;
  private readonly demolishBtn: HTMLButtonElement;
  private readonly tradeBtn: HTMLButtonElement;
  private readonly routesBtn: HTMLButtonElement;
  private readonly footerActions = el('div', 'card-footer-actions');
  private buildingId: number | null = null;
  private lastIconType: BuildingType | null = null;
  routesOn = false;
  private demolishArmed = false;
  private lastText = '';

  constructor(root: HTMLElement, private readonly actions: BuildingCardActions) {
    const prevBtn = button('◀', () => this.stepSameType(-1), 'btn btn-close card-pager-btn', t('card.prevBuilding'));
    const nextBtn = button('▶', () => this.stepSameType(1), 'btn btn-close card-pager-btn', t('card.nextBuilding'));
    this.pager.append(prevBtn, nextBtn);
    this.pager.hidden = true;

    const head = el('div', 'panel-head');
    const titleWrap = el('span', 'panel-title-wrap card-title-wrap');
    titleWrap.append(this.titleIcon, this.title);

    const guide = button('', () => {
      const b = this.state && this.buildingId !== null ? findBuilding(this.state, this.buildingId) : undefined;
      if (b) actions.openGuide(b.type);
    }, 'btn btn-close card-head-guide', t('card.guide'));
    guide.append(svgIcon('book', 'ui-svg inline-svg'));

    const closeBtn = button('', () => actions.close(), 'btn btn-close', t('ui.close'));
    closeBtn.append(svgIcon('close'));

    const headButtons = el('div', 'card-head-buttons');
    headButtons.append(this.pager, guide, closeBtn);
    head.append(titleWrap, headButtons);

    const top = el('div', 'sheet-top');
    const handle = el('div', 'sheet-handle');
    handle.title = t('card.sheetHandle');
    top.append(handle, head);
    this.attachSheetDrag(top, handle);

    this.progressWrap.append(this.progressFill);
    this.progressWrap.hidden = true;

    const minus = button('−', () => this.changeWorkers(-1), 'btn btn-round');
    const plus = button('+', () => this.changeWorkers(1), 'btn btn-round');
    this.workersRow.append(minus, this.workersText, plus);

    this.routesBtn = button('', () => {
      this.routesOn = !this.routesOn;
      this.lastText = '';
    }, 'btn card-routes-btn icon-label-btn');
    this.routesBtn.append(svgIcon('home', 'ui-svg inline-svg'), el('span', '', t('card.routes')));

    this.jobBar.append(this.jobLabel, this.workersRow, this.routesBtn);
    this.jobBar.hidden = true;

    for (const crop of CROP_IDS) {
      const b = button(t(`crop.${crop}`), () => this.buildingId !== null && actions.setCrop(this.buildingId, crop), 'btn');
      this.cropButtons.set(crop, b);
      this.cropRow.append(b);
    }

    for (const kind of ANIMAL_IDS) {
      const b = button(t(ANIMALS[kind].nameKey), () => this.buildingId !== null && actions.setAnimal(this.buildingId, kind), 'btn');
      this.animalButtons.set(kind, b);
      this.animalRow.append(b);
    }

    this.upgradeBtn = button('', () => this.buildingId !== null && actions.upgrade(this.buildingId), 'btn btn-ok btn-lg btn-wide icon-label-btn');
    this.demolishBtn = button(t('ui.demolish'), () => this.onDemolish(), 'btn btn-danger btn-wide');
    this.tradeBtn = button('', () => actions.openTrade(), 'btn btn-ok btn-lg btn-wide icon-label-btn');

    this.footerActions.append(this.upgradeBtn, this.tradeBtn, this.demolishBtn);
    this.body.append(
      this.status,
      this.progressWrap,
      this.detail,
      this.cropRow,
      this.animalRow,
      this.jobBar,
      this.extra,
      this.footerActions,
    );
    this.box.append(top, this.body);
    this.box.hidden = true;
    root.append(this.box);
  }

  private state: GameState | null = null;

  show(buildingId: number | null): void {
    this.buildingId = buildingId;
    this.demolishArmed = false;
    this.routesOn = false;
    this.chooserOpen = false;
    this.lastText = '';
    this.extraKey = '';
    this.box.hidden = buildingId === null;
    this.setCollapsed(false);
    this.body.scrollTop = 0;
  }

  private setCollapsed(on: boolean): void {
    this.box.classList.toggle('collapsed', on);
  }

  private stepSameType(dir: -1 | 1): void {
    if (this.buildingId === null || !this.state) return;
    const current = findBuilding(this.state, this.buildingId);
    if (!current || !BUILDINGS[current.type].job) return;
    const list = this.state.buildings.filter((x) => x.type === current.type).sort((a, b) => a.id - b.id);
    if (list.length <= 1) return;
    const idx = list.findIndex((x) => x.id === current.id);
    const next = list[(idx + dir + list.length) % list.length];
    if (next) this.actions.focusBuilding(next.id);
  }

  private attachSheetDrag(top: HTMLElement, handle: HTMLElement): void {
    let startY: number | null = null;
    const end = (dy: number, onHandle: boolean) => {
      startY = null;
      this.box.style.transform = '';
      const collapsed = this.box.classList.contains('collapsed');
      if (dy > 40) {
        if (collapsed) this.actions.close();
        else this.setCollapsed(true);
      } else if (dy < -30) this.setCollapsed(false);
      else if (onHandle && Math.abs(dy) < 6) this.setCollapsed(!collapsed);
    };
    top.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button') || getComputedStyle(handle).display === 'none') return;
      startY = e.clientY;
      try {
        top.setPointerCapture(e.pointerId);
      } catch {
        // yapay olaylarda yakalama yapılamaz
      }
    });
    top.addEventListener('pointermove', (e) => {
      if (startY !== null) this.box.style.transform = `translateY(${Math.max(0, e.clientY - startY)}px)`;
    });
    top.addEventListener('pointerup', (e) => {
      if (startY !== null) end(e.clientY - startY, e.target === handle);
    });
    top.addEventListener('pointercancel', () => {
      if (startY !== null) end(0, false);
    });
  }

  get selected(): number | null {
    return this.buildingId;
  }

  private setHeaderIcon(type: BuildingType): void {
    if (this.lastIconType === type) return;
    this.lastIconType = type;
    const url = buildingThumb(type);
    if (url) {
      const img = document.createElement('img');
      img.className = 'card-title-thumb';
      img.src = url;
      img.alt = '';
      img.draggable = false;
      this.titleIcon.replaceChildren(img);
    } else {
      this.titleIcon.replaceChildren(svgIcon('home', 'ui-svg res-svg'));
    }
  }

  private changeWorkers(delta: number): void {
    if (this.buildingId === null || !this.state) return;
    const b = findBuilding(this.state, this.buildingId);
    if (b) this.actions.setWorkers(b.id, b.desiredWorkers + delta);
  }

  private onDemolish(): void {
    if (this.buildingId === null) return;
    if (!this.demolishArmed) {
      this.demolishArmed = true;
      this.lastText = '';
      return;
    }
    this.actions.demolish(this.buildingId);
  }

  update(state: GameState): void {
    this.state = state;
    if (this.buildingId === null) return;
    const b = findBuilding(state, this.buildingId);
    if (!b) {
      this.actions.close();
      return;
    }
    const def = BUILDINGS[b.type];
    const sameTypeCount = def.job ? state.buildings.filter((x) => x.type === b.type).length : 0;
    const assigned = state.citizens.filter((c) => c.jobBuildingId === b.id);
    const distances = assigned.map((c) => commuteOf(state, c));
    const names = assigned.map((c) => c.firstName);
    this.updateExtra(state, b, assigned);
    const lines = this.describe(state, b, names);
    const known = distances.filter((d): d is number => d !== null);
    const avg = known.length ? t('card.commuteAvg', { d: Math.round(known.reduce((a, d) => a + d, 0) / known.length) }) : '';
    const detailItems: DetailItem[] = [...lines.items, ...(avg ? [{ kind: 'text' as const, text: avg }] : [])];

    const merchantHere = state.merchant !== null;
    const tradeHere = (b.type === 'trading_post' && b.complete) || (b.type === 'pasture' && b.complete && merchantHere);
    const target = upgradeTarget(b.type);
    const upgradeIssue = target ? upgradeProblem(state, b.id) : null;
    const progressPct = !b.complete
      ? Math.min(100, Math.max(0, Math.floor((b.buildProgress / Math.max(1, def.buildWork)) * 100)))
      : b.upgrade
        ? Math.min(100, Math.max(0, Math.floor((b.upgrade.progress / Math.max(1, upgradeWork(b))) * 100)))
        : null;

    const text = JSON.stringify([
      b.type,
      sameTypeCount > 1,
      b.desiredWorkers,
      assigned.length,
      b.complete,
      progressPct,
      lines.status,
      detailItems,
      b.field?.crop,
      b.field?.stage,
      this.demolishArmed,
      tradeHere,
      merchantHere,
      b.burning,
      b.herd?.kind,
      b.herd?.animals?.length,
      upgradeIssue,
      state.progress.tier,
      this.routesOn,
    ]);
    if (text === this.lastText) return;
    this.lastText = text;

    const hasJob = !!def.job && b.complete;
    const jobText = def.job ? t(`job.${def.job}`) : '';

    this.pager.hidden = sameTypeCount <= 1;
    this.setHeaderIcon(b.type);
    this.title.textContent = t(def.nameKey);

    if (b.burning > 0) {
      this.status.replaceChildren(svgIcon('fire', 'ui-svg inline-svg'), el('span', '', `${t('card.burning')} ${lines.status}`.trim()));
      this.status.hidden = false;
    } else if (hasJob && lines.status === jobText) {
      this.status.textContent = '';
      this.status.hidden = true;
    } else {
      this.status.textContent = lines.status;
      this.status.hidden = !lines.status;
    }
    this.status.classList.toggle('warn', b.burning > 0);

    this.progressWrap.hidden = progressPct === null;
    if (progressPct !== null) this.progressFill.style.width = `${progressPct}%`;

    this.tradeBtn.hidden = !tradeHere;
    this.tradeBtn.replaceChildren(svgIcon('trade', 'ui-svg inline-svg'), el('span', '', t(merchantHere ? 'card.openTrade' : 'card.openTradePanel')));

    this.renderDetail(detailItems, !!def.housing && b.complete);

    this.jobBar.hidden = !hasJob;
    this.routesBtn.hidden = !hasJob || assigned.length === 0;
    this.routesBtn.classList.toggle('active', this.routesOn);
    if (hasJob) {
      this.jobLabel.textContent = jobText;
      this.workersText.textContent = t('card.workers', {
        assigned: assigned.length,
        desired: b.desiredWorkers,
        max: maxWorkersOf(b),
      });
    }

    this.cropRow.hidden = !b.field || !b.complete;
    if (b.field) {
      const locked = b.field.stage !== 'fallow' || b.field.sownTiles > 0;
      for (const [crop, btn] of this.cropButtons) {
        const tierLocked = CROPS[crop].minTier > state.progress.tier;
        btn.hidden = tierLocked && b.field.crop !== crop;
        btn.classList.toggle('active', b.field.crop === crop);
        btn.disabled = (locked || tierLocked) && b.field.crop !== crop;
      }
    }

    this.animalRow.hidden = !b.herd;
    if (b.herd) {
      for (const [kind, btn] of this.animalButtons) {
        btn.classList.toggle('active', b.herd.kind === kind);
        btn.disabled = herdSize(b) > 0 && b.herd.kind !== kind;
      }
    }

    this.upgradeBtn.hidden = !target || !b.complete || !!b.upgrade;
    if (target) {
      const cost = BUILDINGS[target].upgrade?.cost ?? {};
      this.upgradeBtn.replaceChildren(
        svgIcon('arrowUp', 'ui-svg inline-svg'),
        el('span', '', t('card.upgradeTo', { building: BUILDINGS[target].nameKey })),
        materialsEl(cost),
      );
      this.upgradeBtn.disabled = upgradeIssue !== null;
      this.upgradeBtn.title = upgradeIssue ? t(upgradeIssue) : '';
    }

    this.demolishBtn.hidden = !def.category;
    this.demolishBtn.textContent = this.demolishArmed
      ? t(b.complete ? 'ui.demolishConfirm' : 'ui.cancelConfirm')
      : t(b.complete ? 'ui.demolish' : 'ui.cancelConstruction');
    this.footerActions.hidden = this.upgradeBtn.hidden && this.tradeBtn.hidden && this.demolishBtn.hidden;
  }

  private renderDetail(items: DetailItem[], isHouse: boolean): void {
    this.detail.classList.toggle('card-detail-house', isHouse);
    if (items.length === 0) {
      this.detail.replaceChildren();
      this.detail.hidden = true;
      return;
    }
    const nodes: HTMLElement[] = [];
    for (const item of items) {
      if (item.kind === 'text') {
        if (!item.text) continue;
        nodes.push(el('div', 'card-detail-line', item.text));
      } else if (item.kind === 'mood') {
        const row = el('div', 'card-detail-line card-detail-kv');
        const val = el('span', `card-mood-val icon-row${item.value < 40 ? ' warn' : ''}`);
        val.append(svgIcon(moodIconId(item.value), 'ui-svg cost-svg'), el('span', '', `%${Math.round(item.value)}`));
        row.append(el('span', 'card-detail-key bold', `${item.label}:`), val);
        nodes.push(row);
      } else if (item.kind === 'stats') {
        const grid = el('div', 'card-stats');
        for (const stat of item.stats) {
          const tile = el('div', `card-stat${stat.warn ? ' warn' : ''}`);
          tile.append(el('span', 'card-stat-label', stat.label), el('span', 'card-stat-value', stat.value));
          grid.append(tile);
        }
        nodes.push(grid);
      } else if (item.kind === 'meter') {
        const row = el('div', 'card-detail-line card-meter-row');
        const meter = el('div', 'meter');
        const fill = el('div');
        fill.style.width = `${item.value}%`;
        meter.append(fill);
        row.append(el('span', 'card-detail-key', item.label), meter, el('span', 'card-meter-value', `%${item.value}`));
        nodes.push(row);
      } else if (item.kind === 'site') {
        const row = el('div', 'card-detail-line card-detail-kv');
        const list = el('span', 'card-res-list');
        for (const k of Object.keys(item.cost) as MaterialId[]) {
          const chip = el('span', 'card-res-chip');
          chip.title = t(`res.${k}`);
          chip.append(resourceSvg(k, 'ui-svg cost-svg'), el('span', '', `${Math.floor(item.got[k] ?? 0)}/${item.cost[k]}`));
          list.append(chip);
        }
        if (item.suffix) list.append(el('span', 'card-res-suffix', `· ${item.suffix}`));
        row.append(el('span', 'card-detail-key', `${t('card.siteMaterialsLabel')}:`), list);
        nodes.push(row);
      } else {
        const row = el('div', 'card-detail-line card-detail-kv');
        const list = resourceListEl(item.inv, item.emptyText);
        if (item.suffix) list.append(el('span', 'card-res-suffix', item.suffix));
        row.append(el('span', `card-detail-key${item.boldLabel ? ' bold' : ''}`, `${item.label}:`), list);
        nodes.push(row);
      }
    }
    this.detail.replaceChildren(...nodes);
    this.detail.hidden = nodes.length === 0;
  }

  private updateExtra(state: GameState, b: Building, assigned: Citizen[]): void {
    const tickStep = Math.floor(state.tick / EXTRA_REFRESH_TICKS);
    if (tickStep === this.extraTick && this.extraKey) return;
    this.extraTick = tickStep;
    const def = BUILDINGS[b.type];
    const residents = def.housing && b.complete ? this.residentsOf(state, b) : [];
    const hasJob = !!def.job && b.complete;
    const candidates = hasJob && this.chooserOpen ? workerCandidates(state, b).slice(0, CHOOSER_ROWS) : [];
    const pupils = b.type === 'school' && b.complete ? this.pupilsOf(state, b) : null;
    const log = b.madeLog ?? [];
    const eff = assigned.length ? assigned.reduce((s, c) => s + efficiency(state, c), 0) / assigned.length : null;
    const homeFamilies = def.housing && b.complete ? state.households.filter((h) => h.homeId === b.id) : [];
    const key = JSON.stringify([
      b.id,
      homeFamilies.map((h) => h.id),
      residents.map((c) => [c.id, c.jobBuildingId, Math.floor(ageOf(state, c)), commuteOf(state, c)]),
      pupils?.map((c) => [c.id, Math.floor(ageOf(state, c)), c.schooling, !!c.inSchool]),
      hasJob && assigned.map((c) => [c.id, c.pinned, commuteOf(state, c)]),
      this.chooserOpen,
      candidates.map((x) => [x.citizen.id, x.citizen.jobBuildingId, x.distance]),
      log.length,
      log[log.length - 1],
      eff === null ? null : Math.round(eff * 100),
      maxWorkersOf(b),
    ]);
    if (key === this.extraKey) return;
    this.extraKey = key;
    const parts: HTMLElement[] = [];
    const person = (c: Citizen, meta: string, onTap: () => void, cls = 'card-person', pinned = false): HTMLElement => {
      const row = button('', onTap, cls);
      const metaEl = el('span', 'citizen-meta icon-row');
      if (pinned) metaEl.append(svgIcon('pin', 'ui-svg lock-svg'));
      metaEl.append(el('span', '', meta));
      row.append(
        el('span', 'citizen-gender', c.gender === 'M' ? '♂' : '♀'),
        el('span', 'citizen-name', `${c.firstName} ${c.familyName}`),
        metaEl,
      );
      return row;
    };

    if (def.housing && b.complete) {
      const cap = def.housing.capacity;
      const headBar = el('div', 'card-family-head');
      const famNames = homeFamilies.map((h) => {
        const headName = householdHeadName(state, h);
        const count = residents.filter((c) => c.householdId === h.id).length;
        return count > 1 ? t('village.family', { name: headName }) : headName;
      });
      headBar.append(
        el('span', 'card-family-title', famNames.length ? famNames.join(', ') : t('card.emptyShort')),
        el('span', 'card-housing-badge', t('card.residents', { people: residents.length, capacity: cap })),
      );
      parts.push(headBar);
      for (const c of residents) {
        const ageText = t('card.ageShort', { age: Math.floor(ageOf(state, c)) });
        const jobText = citizenJobText(state, c);
        const dist = commuteOf(state, c);
        const metaParts = [ageText, jobText, ...(dist !== null ? [t('card.workDist', { d: Math.round(dist) })] : [])];
        parts.push(person(c, metaParts.join(' · '), () => this.actions.showCitizen(c.id)));
      }
    }

    if (pupils) {
      parts.push(el('div', 'card-sub', t('card.pupilList', { n: pupils.length })));
      if (pupils.length === 0) parts.push(el('div', 'card-hint', t('card.pupilNone')));
      const holiday = !SCHOOL_TERM_MONTHS.includes(dateFromTick(state.tick).month);
      for (const c of pupils) {
        const meta = t('card.pupil', { age: Math.floor(ageOf(state, c)), days: c.schooling, total: SCHOOL_DAYS_TO_GRADUATE });
        const status = c.inSchool ? t('card.pupilToday') : holiday ? t('card.pupilHoliday', { month: t(MONTHS[SCHOOL_TERM_START]!.nameKey) }) : t('card.pupilNoSeat');
        parts.push(person(c, `${meta} · ${status}`, () => this.actions.showCitizen(c.id)));
      }
    }

    if (hasJob) {
      if (assigned.length) {
        parts.push(el('div', 'card-sub', t('card.workerList')));
        for (const c of assigned) {
          const d = commuteOf(state, c);
          const line = el('div', 'card-person-line');
          const relBtn = button('', () => this.actions.releaseCitizen(c.id), 'btn card-release icon-btn', t('card.release'));
          relBtn.append(svgIcon('close', 'ui-svg inline-svg'));
          line.append(
            person(c, d !== null ? t('card.tiles', { d: Math.round(d) }) : t('citizen.homeless'), () => this.actions.showCitizen(c.id), 'card-person', c.pinned),
            relBtn,
          );
          parts.push(line);
        }
      }
      const pick = button('', () => {
        this.chooserOpen = !this.chooserOpen;
        this.extraKey = '';
        this.extraTick = -1;
      }, `btn btn-wide icon-label-btn${this.chooserOpen ? ' active' : ''}`);
      if (!this.chooserOpen) pick.append(svgIcon('user', 'ui-svg inline-svg'));
      pick.append(el('span', '', t(this.chooserOpen ? 'card.chooseClose' : 'card.choose')));
      pick.disabled = !this.chooserOpen && assigned.length >= maxWorkersOf(b) && assigned.every((c) => c.pinned);
      parts.push(pick);
      if (this.chooserOpen) {
        parts.push(el('div', 'card-hint', t('card.chooseHint')));
        if (candidates.length === 0) parts.push(el('div', 'card-hint', t('card.chooseNone')));
        for (const x of candidates) {
          const c = x.citizen;
          const meta = `${citizenJobText(state, c)} · ${x.distance !== null ? t('card.tiles', { d: Math.round(x.distance) }) : t('citizen.homeless')}`;
          parts.push(person(c, meta, () => this.actions.assignCitizen(c.id, b.id), 'card-person pick'));
        }
      }
      if (eff !== null) parts.push(el('div', 'card-line', t('card.efficiency', { percent: Math.round(eff * 100) })));
    }

    if (log.some((m) => Object.keys(m).length > 0)) {
      parts.push(el('div', 'card-sub', t('card.madeTitle', { months: log.length })));
      const totals: Partial<Record<ResourceId, number>> = {};
      const sums = log.map((m) => {
        let s = 0;
        for (const k in m) {
          const v = m[k as ResourceId] ?? 0;
          s += v;
          totals[k as ResourceId] = (totals[k as ResourceId] ?? 0) + v;
        }
        return s;
      });
      const top = Math.max(1, ...sums);
      const chartBox = el('div', 'card-chart-box');
      const chart = el('div', 'made-chart');
      const now = dateFromTick(state.tick).month;
      sums.forEach((s, i) => {
        const col = el('div', 'made-col');
        const bar = el('div', 'made-bar');
        bar.style.height = `${Math.round((s / top) * 100)}%`;
        const month = (now - (sums.length - i) + 12 * 4) % 12;
        col.title = `${t(MONTHS[month]!.nameKey)}: ${Math.round(s)}`;
        col.append(bar, el('span', 'made-label', t(MONTHS[month]!.nameKey).slice(0, 3)));
        chart.append(col);
      });
      const totalRow = el('div', 'card-line card-detail-kv');
      totalRow.append(el('span', 'card-detail-key', `${t('card.madeTotalLabel')}:`), resourceListEl(totals));
      chartBox.append(chart, totalRow);
      parts.push(chartBox);
    }
    this.extra.replaceChildren(...parts);
    this.extra.hidden = parts.length === 0;
  }

  private pupilsOf(state: GameState, school: Building): Citizen[] {
    const schools = state.buildings.filter((x) => x.type === 'school' && x.complete);
    const nearest = (c: Citizen): number | undefined => {
      const home = homeOf(state, c);
      if (!home || schools.length < 2) return school.id;
      return schools.reduce((a, x) => (buildingDistance(home, x) < buildingDistance(home, a) ? x : a)).id;
    };
    return state.citizens
      .filter((c) => {
        const age = ageOf(state, c);
        return age >= SCHOOL_MIN_AGE && age < AGE_WORK && nearest(c) === school.id;
      })
      .sort((x, y) => x.birthTick - y.birthTick);
  }

  private residentsOf(state: GameState, b: Building): Citizen[] {
    const homes = new Set(state.households.filter((h) => h.homeId === b.id).map((h) => h.id));
    return state.citizens.filter((c) => c.householdId !== null && homes.has(c.householdId)).sort((x, y) => (x.householdId! - y.householdId!) || x.birthTick - y.birthTick);
  }

  private siteMaterialsItem(state: GameState, b: Building): DetailItem | null {
    const cost = siteCost(b);
    if (Object.keys(cost).length === 0) return null;
    const got = siteDelivered(b);
    const loads = state.citizens.filter((c) => c.agent?.load?.to === b.id).length;
    const suffix = loads > 0 ? t('card.loadsOnWay', { n: loads }) : deliveredFraction(b) < 1 ? t('card.waitingCarriers') : undefined;
    return { kind: 'site', cost, got, suffix };
  }

  private describe(state: GameState, b: Building, workerNames: string[]): { status: string; items: DetailItem[] } {
    const def = BUILDINGS[b.type];
    const txt = (text: string): DetailItem[] => (text ? [{ kind: 'text', text }] : []);

    if (!b.complete) {
      const mat = this.siteMaterialsItem(state, b);
      return {
        status: t('card.construction', { percent: Math.floor((b.buildProgress / Math.max(1, def.buildWork)) * 100) }),
        items: [...(mat ? [mat] : []), ...txt(t('card.constructionHint'))],
      };
    }

    if (def.housing) {
      const residents = this.residentsOf(state, b);
      const homeFamilies = state.households.filter((h) => h.homeId === b.id);
      const items: DetailItem[] = [];
      if (residents.length === 0) {
        items.push({ kind: 'text', text: t('card.empty') });
      } else {
        const avgMood = residents.reduce((s, c) => s + c.happiness, 0) / residents.length;
        items.push({ kind: 'mood', label: t('village.happiness'), value: avgMood });
        const pantryGoods: Partial<Record<ResourceId, number>> = {};
        let firewood = 0;
        for (const h of homeFamilies) {
          if (!h.pantry) continue;
          for (const [k, v] of Object.entries(h.pantry) as [ResourceId, number][]) {
            if (k === 'firewood') firewood += v;
            else if (v >= 0.5) pantryGoods[k] = (pantryGoods[k] ?? 0) + v;
          }
        }
        items.push({ kind: 'res', label: t('card.pantryLabel'), inv: pantryGoods, emptyText: t('card.emptyShort'), boldLabel: true });
        items.push({
          kind: 'res',
          label: t('card.firewoodLabel'),
          inv: firewood >= 0.5 ? { firewood } : {},
          emptyText: '0',
          boldLabel: true,
        });
      }
      if (b.upgrade) {
        items.push({ kind: 'text', text: t('card.upgrading', { building: BUILDINGS[b.upgrade.to].nameKey, percent: Math.floor((b.upgrade.progress / Math.max(1, upgradeWork(b))) * 100) }) });
        const mat = this.siteMaterialsItem(state, b);
        if (mat) items.push(mat);
      } else if (upgradeTarget(b.type)) {
        const issue = upgradeProblem(state, b.id);
        if (issue && issue !== 'cmd.notEnoughMaterials') items.push({ kind: 'text', text: t('card.upgradeLocked', { reason: t(issue) }) });
      }
      return { status: '', items };
    }

    if (b.herd) {
      const effort = state.citizens.filter((c) => c.jobBuildingId === b.id).length;
      const a = ANIMALS[b.herd.kind];
      const care = Math.round(herdCare(b, effort) * 100);
      const herd = b.herd.animals ?? [];
      if (herd.length === 0) {
        return {
          status: t('card.herdEmpty', { animal: a.nameKey }),
          items: txt(t(state.merchant ? 'card.herdBuyNow' : 'card.herdBuy')),
        };
      }
      const young = herd.filter((x) => !isAdult(state, b.herd!.kind, x)).length;
      const females = herd.filter((x) => x.female).length;
      const males = herd.length - females;
      const items: DetailItem[] = [
        {
          kind: 'stats',
          stats: [
            { label: t('card.herdYoung'), value: String(young) },
            { label: t('card.herdFemale'), value: String(females) },
            { label: t('card.herdMale'), value: String(males) },
            { label: t('card.herdCare'), value: `%${care}`, warn: care < 50 },
          ],
        },
      ];
      if (!herd.some((x) => !x.female && isAdult(state, b.herd!.kind, x))) items.push({ kind: 'text', text: t('card.herdNoMale') });
      if (!workerNames.length) items.push({ kind: 'text', text: t('card.noWorkers') });
      if (invUnits(b.pile) >= 0.5) items.push({ kind: 'res', label: t('card.pileLabel'), inv: b.pile ?? {} });
      return { status: t('card.herd', { count: herd.length, capacity: a.capacity, animal: a.nameKey }), items };
    }

    if (b.field) {
      const f = b.field;
      const tiles = fieldTiles(b);
      const percent = (x: number) => Math.round((x / tiles) * 100);
      const status =
        f.stage === 'fallow'
          ? f.sownTiles > 0
            ? t('card.field.sowing', { percent: percent(f.sownTiles) })
            : t(f.crop === 'vegetable' ? 'card.field.fallowVeg' : 'card.field.fallow')
          : f.stage === 'growing'
            ? t(f.crop === 'vegetable' ? 'card.field.growingVeg' : 'card.field.growing', { percent: percent(f.sownTiles) })
            : t('card.field.ripe', { percent: Math.round((f.harvestedTiles / Math.max(1, f.sownTiles)) * 100) });
      const items: DetailItem[] = [
        {
          kind: 'stats',
          stats: [
            { label: t('card.field.tiles'), value: String(tiles) },
            { label: t('card.field.fertility'), value: `%${Math.round(landFertility(state, b) * 100)}` },
          ],
        },
        { kind: 'meter', label: t('card.field.health'), value: Math.round(f.soil * 100) },
      ];
      const lines = [
        workerNames.length ? '' : t('card.noWorkers'),
        f.soil < 0.95 ? t('card.field.rotation') : '',
        this.travelLine(state, b),
      ];
      for (const text of lines) if (text) items.push({ kind: 'text', text });
      if (invUnits(b.pile) >= 0.5) items.push({ kind: 'res', label: t('card.pileLabel'), inv: b.pile ?? {} });
      return { status, items };
    }

    const storageItems = (): DetailItem[] => {
      const cap = def.storage?.capacity ?? 1;
      const here = invUnits(b.inv);
      const use = storageUse(state);
      const free = Math.max(0, use.capacity.general + use.capacity.food + use.capacity.goods - use.food - use.goods);
      return [
        { kind: 'meter', label: t('card.fill'), value: Math.min(100, Math.round((here / cap) * 100)) },
        here < 0.5 ? { kind: 'text', text: t('card.storeEmpty') } : { kind: 'res', label: t('card.storeHereLabel'), inv: b.inv ?? {} },
        { kind: 'text', text: t(workerNames.length ? 'card.haulersArea' : 'card.noHaulers', { radius: HAULER.radius }) },
        {
          kind: 'stats',
          stats: [
            { label: t('card.villageFood'), value: String(Math.round(use.food)) },
            { label: t('card.villageGoods'), value: String(Math.round(use.goods)) },
            { label: t('card.villageFree'), value: String(Math.round(free)), warn: free < 1 },
          ],
        },
      ];
    };

    if (b.type === 'town_square') {
      return { status: t('card.square', { people: state.citizens.length }), items: storageItems() };
    }
    if (def.storage) {
      const kind = def.storage.only ? 'grain' : def.storage.kind;
      return {
        status: t('card.storage', { capacity: def.storage.capacity, kind: t(`card.storageKind.${kind}`) }),
        items: storageItems(),
      };
    }

    const service = this.serviceLines(state, b, workerNames.length);
    if (service) return service;

    const items: DetailItem[] = [];
    if (!workerNames.length) items.push({ kind: 'text', text: t('card.noWorkers') });
    const source = def.job ? JOBS[def.job].source : undefined;
    if (source === 'forest') {
      const trees = treesAround(state, b);
      items.push({ kind: 'text', text: trees > 0 ? t('card.trees', { trees }) : t('card.noTrees') });
    } else if (source === 'wild') {
      const r = buildingRect(b);
      const ripe = wildAround(state, r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2), WILD_GATHER_RADIUS, ['berry', 'apple', 'mushroom']);
      items.push({ kind: 'text', text: ripe >= 1 ? t('card.wildFood', { amount: Math.round(ripe) }) : t('card.wildFoodNone') });
    } else if (source === 'game') {
      const r = buildingRect(b);
      const near = animalsNear(state, r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2));
      const list = (Object.keys(near) as WildAnimal[]).map((k) => `${t(WILDLIFE[k].nameKey)} ${Math.round(near[k] ?? 0)}`).join(', ');
      items.push({ kind: 'text', text: list ? t('card.herdsNear', { list }) : t('card.noHerds') });
    } else if (source === 'fish') {
      const r = buildingRect(b);
      const fish = fishNear(state, r.x + Math.floor(r.w / 2), r.y + Math.floor(r.h / 2)).reduce((n, s) => n + s.n, 0);
      items.push({ kind: 'text', text: fish >= 1 ? t('card.fishNear', { amount: Math.round(fish) }) : t('card.noFish') });
    } else if (source === 'stone' || source === 'ore') {
      const kind = depositKind(b.type);
      const left = kind ? Math.floor(depositLeft(state, buildingRect(b), kind)) : 0;
      items.push({ kind: 'text', text: left >= 1 ? t(source === 'stone' ? 'card.depositStone' : 'card.depositOre', { amount: left }) : t('card.depositEmpty') });
    } else if (def.job === 'forester') {
      items.push({ kind: 'text', text: t('card.saplings', { count: Object.keys(state.trees.planted).length }) });
    } else if (b.type === 'orchard') {
      items.push({ kind: 'text', text: t('card.orchard', { percent: Math.round(b.stock * 100) }) });
    }
    if (invUnits(b.input) >= 0.5) items.push({ kind: 'res', label: t('card.inputLabel'), inv: b.input ?? {} });
    if (invUnits(b.pile) >= 0.5) items.push({ kind: 'res', label: t('card.pileLabel'), inv: b.pile ?? {} });
    if (def.job) {
      const tr = this.travelLine(state, b);
      if (tr) items.push({ kind: 'text', text: tr });
    }
    return { status: def.job ? t(`job.${def.job}`) : '', items };
  }

  private serviceLines(state: GameState, b: Building, workers: number): { status: string; items: DetailItem[] } | null {
    const def = BUILDINGS[b.type];
    const job = def.job ? t(`job.${def.job}`) : '';
    const who: DetailItem[] = workers ? [] : [{ kind: 'text', text: t('card.noWorkers') }];
    const stat = (label: string, value: string | number, warn = false) => ({ label: t(label), value: String(value), warn });
    const tiles = (...stats: ReturnType<typeof stat>[]): DetailItem => ({ kind: 'stats', stats });
    const homes = () => stat('card.stat.homes', homesServedBy(state, b));
    const knowledge = (rate: number) => stat('card.stat.knowledge', (rate * 360).toFixed(0));
    const text = (key: string): DetailItem => ({ kind: 'text', text: t(key) });
    switch (b.type) {
      case 'well':
        return { status: '', items: [tiles(homes())] };
      case 'cemetery':
        return { status: '', items: [text('card.cemetery')] };
      case 'chapel':
      case 'church':
        return {
          status: job,
          items: [tiles(workers ? homes() : stat('card.stat.homes', 0, true), knowledge(KNOWLEDGE_PER_DAY[b.type] ?? 0)), ...(workers ? [] : [text('card.chapelNoPriest')])],
        };
      case 'monastery':
        return { status: job, items: [tiles(knowledge(KNOWLEDGE_PER_DAY.monastery ?? 0)), ...who] };
      case 'school': {
        const pupils = state.citizens.filter((c) => ageOf(state, c) >= SCHOOL_MIN_AGE && ageOf(state, c) < AGE_WORK).length;
        const educated = state.citizens.filter((c) => c.educated).length;
        return {
          status: job,
          items: [
            tiles(stat('card.stat.pupils', pupils), stat('card.stat.educated', educated), knowledge(KNOWLEDGE_PER_DAY.school ?? 0)),
            ...who,
          ],
        };
      }
      case 'market': {
        const hasStall = invUnits(b.stall) >= 0.5;
        return {
          status: job,
          items: [
            ...who,
            hasStall ? { kind: 'res', label: t('card.stallLabel'), inv: b.stall ?? {} } : text('card.stallEmpty'),
          ],
        };
      }
      case 'bathhouse':
        return { status: job, items: [tiles(homes()), ...who] };
      case 'builder_hut': {
        const sites = state.buildings.filter((x) => !x.complete || x.upgrade).length;
        return { status: job, items: [tiles(stat('card.stat.sites', sites)), ...who] };
      }
      case 'tavern': {
        const beer = Math.floor(state.resources.beer);
        return {
          status: job,
          items: [tiles(homes(), stat('card.stat.beer', beer, beer < 1)), ...who, ...(beer < 1 ? [text('card.tavernNoBeer')] : [])],
        };
      }
      case 'healer_hut': {
        const sick = state.citizens.filter((c) => c.illness).length;
        const capacity = workers * HEALER_PATIENTS_PER_DAY;
        const herbs = Math.floor(state.resources.herbs);
        return {
          status: job,
          items: [
            tiles(stat('card.stat.sick', sick, sick > capacity), stat('card.stat.capacity', capacity), stat('card.stat.herbs', herbs, herbs < 1)),
            ...who,
          ],
        };
      }
      case 'trading_post': {
        const m = state.merchant;
        const rep = stat('card.stat.reputation', `${Math.round(reputation(state))}/100`);
        if (!m) return { status: '', items: [tiles(rep), text('card.merchantWaiting')] };
        const days = Math.max(0, Math.ceil((m.leavesTick - state.tick) / TICKS_PER_DAY));
        return {
          status: '',
          items: [
            tiles(stat('card.stat.merchant', t(`merchant.${m.kind}`)), stat('card.stat.daysLeft', days), rep),
            ...(m.plague ? [text('trade.sick')] : []),
          ],
        };
      }
      default:
        return null;
    }
  }

  private travelLine(state: GameState, b: Building): string {
    const workers = state.citizens.filter((c) => c.jobBuildingId === b.id);
    if (travelFactor(state, workers.length ? homeOf(state, workers[0]!) : null, b) <= 0) return t('card.unreachable');
    if (workers.length === 0 || b.duty === undefined) return '';
    const staff = workers.reduce((n, c) => n + (c.agent?.eff ?? 1), 0);
    const share = Math.min(1, (b.duty * PRESENCE_FULL) / Math.max(1e-6, staff));
    return t('card.presence', { percent: Math.round(share * 100) });
  }
}

/** Envanterdeki kalemleri ikon + miktar rozetleri olarak oluşturur. */
function resourceListEl(inv: Partial<Record<ResourceId, number>> | undefined, emptyText?: string): HTMLElement {
  const wrap = el('span', 'card-res-list');
  const entries = inv
    ? (Object.entries(inv) as [ResourceId, number][])
        .filter(([, n]) => n >= 0.5)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
    : [];
  if (entries.length === 0) {
    if (emptyText) wrap.append(el('span', 'card-res-empty', emptyText));
    return wrap;
  }
  for (const [k, n] of entries) {
    const chip = el('span', 'card-res-chip');
    chip.title = t(`res.${k}`);
    chip.append(resourceSvg(k, 'ui-svg cost-svg'), el('span', '', String(Math.floor(n))));
    wrap.append(chip);
  }
  return wrap;
}
