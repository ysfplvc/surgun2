import { BUILDING_TYPES, BUILDINGS, type BuildCategory, type BuildingType } from '../data/buildings';
import { BRIDGE_COST } from '../data/economy';
import type { MaterialId } from '../data/resources';
import { t } from '../i18n';
import { buildingThumb } from '../render/building-thumbs';
import { canAfford } from '../sim/commands';
import { buildingLock } from '../sim/progress';
import { TIER_KEYS } from '../data/progress';
import { TECHS } from '../data/tech';
import type { Site } from '../sim/entities';
import { costOf } from '../sim/placement';
import type { GameState } from '../sim/state';
import { button, el } from './dom';
import { materialsEl, svgIcon, type UiIconId } from './icons';
import { Panel, section } from './panel';

/** Metin içi uyumluluk için boş/düz yedek (arayüzde 3D önizleme ve SVG ikon kullanılır). */
export const BUILDING_ICONS: Record<BuildingType, string> = Object.fromEntries(
  BUILDING_TYPES.map((ty) => [ty, '']),
) as Record<BuildingType, string>;

export const MATERIAL_ICONS: Record<MaterialId, string> = {
  logs: '',
  firewood: '',
  stone: '',
  flour: '',
  iron_ore: '',
  coal: '',
  iron: '',
  hide: '',
  leather: '',
  tools: '',
  clothes: '',
  beer: '',
  herbs: '',
  barley: '',
  wool: '',
  cloth: '',
  lumber: '',
  clay: '',
  bricks: '',
  silver: '',
};

const CATEGORY_ORDER: BuildCategory[] = ['housing', 'food', 'materials', 'crafts', 'storage', 'services'];

type BuildTab = BuildCategory | 'roads';

const TAB_ICONS: Record<BuildTab, UiIconId> = {
  housing: 'home',
  food: 'food',
  materials: 'axe',
  crafts: 'crafts',
  storage: 'storage',
  services: 'service',
  roads: 'road',
};

export function materialsText(cost: Partial<Record<MaterialId, number>>): string {
  return (Object.keys(cost) as MaterialId[]).map((k) => `${cost[k]} ${t(`res.${k}`)}`).join(', ');
}

export function costText(type: BuildingType, site?: Pick<Site, 'w' | 'h'>): string {
  return materialsText(costOf(type, site));
}

export interface BuildMenuActions {
  startPlacing(type: BuildingType): void;
  startRoad(remove: boolean): void;
  startOrder(mode: 'gather' | 'clear' | 'remove'): void;
  close(): void;
}

export const ORDER_ICONS = { gather: 'order_gather', clear: 'order_clear', remove: 'order_remove' } as const satisfies Record<string, UiIconId>;
const ORDER_NAMES = { gather: 'ui.order', clear: 'ui.clear', remove: 'ui.orderRemove' } as const;

export class BuildMenu extends Panel {
  private readonly cards = new Map<BuildingType, HTMLButtonElement>();
  private readonly locks = new Map<BuildingType, HTMLElement>();
  private readonly thumbHosts = new Map<BuildingType, HTMLElement>();
  private readonly tabTypes = new Map<BuildTab, BuildingType[]>();
  private readonly categoryTabs = new Map<BuildTab, HTMLButtonElement>();
  private readonly pages = new Map<BuildTab, HTMLElement>();
  private activeTab: BuildTab = 'housing';

  constructor(root: HTMLElement, actions: BuildMenuActions) {
    super(root, t('ui.build'), () => actions.close());
    this.box.classList.add('build-panel');

    const tabs = el('div', 'build-tabs');
    const content = el('div', 'build-pages');

    for (const cat of CATEGORY_ORDER) {
      const types = BUILDING_TYPES.filter((ty) => BUILDINGS[ty].category === cat);
      if (types.length === 0) continue;
      this.tabTypes.set(cat, types);
      const page = el('div', 'build-page');
      page.append(section(t(`buildcat.${cat}`)));
      const grid = el('div', 'build-grid');
      for (const type of types) {
        const card = button('', () => actions.startPlacing(type), 'build-card');
        const preview = el('span', 'build-preview');
        preview.append(svgIcon(TAB_ICONS[cat], 'ui-svg build-fallback-svg'));
        const costWrap = el('span', 'build-cost');
        costWrap.append(materialsEl(costOf(type)));
        const lock = el('span', 'build-lock');
        card.append(preview, el('span', 'build-name', t(BUILDINGS[type].nameKey)), costWrap, lock);
        this.cards.set(type, card);
        this.locks.set(type, lock);
        this.thumbHosts.set(type, preview);
        grid.append(card);
      }
      page.append(grid);
      this.addTab(tabs, content, cat, t(`buildcat.${cat}`), page);
    }

    const roadsPage = el('div', 'build-page');
    const split = el('div', 'roads-split');

    const roadsCol = el('div', 'roads-col');
    roadsCol.append(section(t('buildcat.roads')));
    const roads = el('div', 'build-grid');
    for (const remove of [false, true]) {
      const card = button('', () => actions.startRoad(remove), 'build-card');
      const preview = el('span', 'build-preview');
      preview.append(svgIcon(remove ? 'road_remove' : 'road_tile', 'ui-svg build-action-svg'));
      const costWrap = el('span', 'build-cost');
      if (remove) costWrap.textContent = '—';
      else costWrap.append(materialsEl(BRIDGE_COST));
      card.append(preview, el('span', 'build-name', t(remove ? 'ui.roadRemove' : 'ui.road')), costWrap);
      roads.append(card);
    }
    roadsCol.append(roads);

    const ordersCol = el('div', 'roads-col');
    ordersCol.append(section(t('buildcat.orders')));
    const orders = el('div', 'build-grid');
    for (const mode of ['gather', 'clear', 'remove'] as const) {
      const card = button('', () => actions.startOrder(mode), 'build-card');
      const preview = el('span', 'build-preview');
      preview.append(svgIcon(ORDER_ICONS[mode], 'ui-svg build-action-svg'));
      card.append(preview, el('span', 'build-name', t(ORDER_NAMES[mode])), el('span', 'build-cost', '—'));
      orders.append(card);
    }
    ordersCol.append(orders);

    split.append(roadsCol, ordersCol);
    roadsPage.append(split);
    this.addTab(tabs, content, 'roads', t('buildcat.roads'), roadsPage);

    this.index.append(tabs);
    this.body.append(content);
    this.selectTab('housing');
  }

  private addTab(tabs: HTMLElement, content: HTMLElement, id: BuildTab, label: string, page: HTMLElement): void {
    const b = button('', () => this.selectTab(id), 'build-tab', label);
    b.append(svgIcon(TAB_ICONS[id], 'ui-svg build-tab-svg'), el('span', '', label));
    this.categoryTabs.set(id, b);
    this.pages.set(id, page);
    tabs.append(b);
    content.append(page);
  }

  private selectTab(tab: BuildTab): void {
    this.activeTab = tab;
    for (const [id, b] of this.categoryTabs) b.classList.toggle('active', id === tab);
    for (const [id, page] of this.pages) page.hidden = id !== tab;
    this.body.scrollTop = 0;
    if (this.isOpen) this.hydrateThumbs(tab);
  }

  override setOpen(open: boolean): void {
    super.setOpen(open);
    if (open) this.hydrateThumbs(this.activeTab);
  }

  private hydrateThumbs(tab: BuildTab): void {
    const types = this.tabTypes.get(tab);
    if (!types) return;
    for (const type of types) {
      const host = this.thumbHosts.get(type);
      if (!host || host.dataset.ready) continue;
      const url = buildingThumb(type);
      if (!url) return;
      const img = document.createElement('img');
      img.className = 'build-thumb';
      img.src = url;
      img.alt = '';
      img.draggable = false;
      host.replaceChildren(img);
      host.dataset.ready = '1';
    }
  }

  protected render(state: GameState): void {
    for (const [type, card] of this.cards) {
      const lock = buildingLock(state, type);
      const label = this.locks.get(type)!;
      if (lock) {
        const text = lock.kind === 'tier' ? t(TIER_KEYS[lock.tier]!) : t(TECHS[lock.tech].nameKey);
        label.replaceChildren(svgIcon('lock', 'ui-svg lock-svg'), el('span', '', text));
      } else {
        label.replaceChildren();
      }
      label.hidden = !lock;
      card.disabled = !!lock;
      card.classList.toggle('locked', !!lock);
      card.classList.toggle('disabled', !lock && !canAfford(state, type));
    }
  }

  protected override key(state: GameState): string {
    return `${super.key(state)}|${state.progress.tier}|${state.progress.techs.length}|${this.activeTab}`;
  }
}

export interface PlacementActions {
  toggleErase(): void;
  rotate(): void;
  confirm(): void;
  cancel(): void;
}

export interface PlacementView {
  title: string;
  info: string;
  problem: string | null;
  canRotate: boolean;
  erasing?: boolean;
}

/** Yerleştirme sırasında görünen çubuk: döndür / onayla / iptal. */
export class PlacementBar {
  private readonly box = el('div', 'hud-glass placement-bar');
  private readonly title = el('div', 'placement-title');
  private readonly problem = el('div', 'placement-problem');
  private readonly confirmBtn: HTMLButtonElement;
  private readonly rotateBtn: HTMLButtonElement;
  private readonly eraseBtn: HTMLButtonElement;

  constructor(root: HTMLElement, actions: PlacementActions) {
    const info = el('div', 'placement-info');
    info.append(this.title, this.problem);
    const buttons = el('div', 'placement-buttons');
    this.confirmBtn = button('', () => actions.confirm(), 'btn btn-lg btn-ok icon-btn', t('ui.confirm'));
    this.confirmBtn.append(svgIcon('check'));
    this.rotateBtn = button('', () => actions.rotate(), 'btn btn-lg icon-btn', t('ui.rotate'));
    this.rotateBtn.append(svgIcon('rotR'));
    this.eraseBtn = button('', () => actions.toggleErase(), 'btn btn-lg icon-btn', t('ui.fieldErase'));
    this.eraseBtn.append(svgIcon('ban'));
    const cancelBtn = button('', () => actions.cancel(), 'btn btn-lg icon-btn', t('ui.cancel'));
    cancelBtn.append(svgIcon('close'));
    buttons.append(this.eraseBtn, this.rotateBtn, cancelBtn, this.confirmBtn);
    this.box.append(info, buttons);
    this.box.hidden = true;
    root.append(this.box);
  }

  show(view: PlacementView): void {
    this.box.hidden = false;
    this.title.textContent = view.title;
    this.problem.textContent = view.problem ? t(view.problem) : view.info;
    this.problem.classList.toggle('bad', !!view.problem);
    this.confirmBtn.disabled = !!view.problem;
    this.rotateBtn.hidden = !view.canRotate;
    this.eraseBtn.hidden = view.erasing === undefined;
    this.eraseBtn.classList.toggle('active', !!view.erasing);
  }

  disableConfirm(): void {
    this.confirmBtn.disabled = true;
  }

  hide(): void {
    this.box.hidden = true;
  }
}
