import type { BuildingType } from '../data/buildings';
import { TICKS_PER_MONTH, TICKS_PER_YEAR } from '../data/calendar';
import { FOOD_IDS, FOODS, MATERIAL_IDS, MATERIALS, type FoodId, type ResourceId } from '../data/resources';
import { t } from '../i18n';
import { dateFromTick, monthDef } from '../sim/calendar';
import { forecast } from '../sim/forecast';
import { totalFood } from '../sim/queries';
import type { GameState, HistorySample } from '../sim/state';
import { storageBreakdown } from '../sim/storage';
import type { AnimalBundle, Bundle } from '../sim/trade';
import { lineChart, type LinePoint } from './chart';
import { el } from './dom';
import { renderProductionTree } from './guide-panel';
import { resourceSvg, svgIcon } from './icons';
import { Panel, section, segmented } from './panel';
import { TradeView } from './trade-panel';

export type EconomyTab = 'stocks' | 'forecast' | 'charts' | 'tree' | 'trade';
export type StockGroup = 'food' | 'materials' | 'goods';

export interface EconomyPanelActions {
  close(): void;
  openBuildingGuide(type: BuildingType): void;
  trade(give: Bundle, take: Bundle, animals: AnimalBundle): boolean;
}

type Range = 'decade' | 'all';
type Series = 'population' | 'food' | 'firewood' | 'logs' | 'stone' | 'tools' | 'clothes' | 'health' | 'happiness';
const SERIES: readonly Series[] = ['population', 'food', 'firewood', 'logs', 'stone', 'tools', 'clothes', 'health', 'happiness'];

/** Metin içi uyumluluk için boş yedek. */
export const FOOD_ICONS: Record<FoodId, string> = {
  smoked: '',
  milk: '',
  eggs: '',
  cheese: '',
  wheat: '',
  bread: '',
  vegetable: '',
  fruit: '',
  meat: '',
  fish: '',
};

const TRACKED: Partial<Record<ResourceId, keyof HistorySample>> = {
  firewood: 'firewood',
  logs: 'logs',
  stone: 'stone',
  tools: 'tools',
  clothes: 'clothes',
};

const num = (x: number) => Math.round(x).toLocaleString('tr-TR');

function storageCard(label: string, used: number, cap: number): HTMLElement {
  const fill = cap > 0 ? Math.min(1, used / cap) : used > 0 ? 1 : 0;
  const card = el('div', 'village-meter-card storage-meter-card');
  const top = el('div', 'village-meter-top');
  top.append(
    el('span', 'village-meter-label', label),
    el('span', `village-meter-val${fill >= 0.95 ? ' warn' : ''}`, t('economy.capacityValue', { used: num(used), cap: num(cap) })),
  );
  const bar = el('div', 'meter');
  const inner = el('div');
  inner.style.width = `${(fill * 100).toFixed(1)}%`;
  inner.classList.toggle('warn', fill >= 0.95);
  bar.append(inner);
  card.append(top, bar);
  return card;
}

export class EconomyPanel extends Panel {
  private tab: EconomyTab = 'stocks';
  private stockGroup: StockGroup = 'food';
  private range: Range = 'decade';
  private series: Series = 'population';
  private treeResource: ResourceId = 'bread';
  private readonly tradeView: TradeView;
  private readonly tabs = el('div');
  private readonly content = el('div');

  constructor(root: HTMLElement, private readonly actions: EconomyPanelActions) {
    super(root, t('economy.title'), () => actions.close());
    this.tradeView = new TradeView((g, tk, a) => actions.trade(g, tk, a));
    this.index.append(this.tabs);
    this.body.append(this.content);
  }

  get currentTab(): EconomyTab {
    return this.tab;
  }

  get isTradeOpen(): boolean {
    return this.isOpen && this.tab === 'trade';
  }

  showTab(tab: EconomyTab): void {
    this.tab = tab;
    this.invalidate();
    this.body.scrollTop = 0;
  }

  showStocks(group: StockGroup): void {
    this.tab = 'stocks';
    this.stockGroup = group;
    this.invalidate();
    this.body.scrollTop = 0;
  }

  override setOpen(open: boolean): void {
    if (!open) this.tradeView.reset();
    super.setOpen(open);
  }

  protected override key(state: GameState): string {
    if (this.tab === 'trade') return `trade|${super.key(state)}|${this.tradeView.key(state)}`;
    if (this.tab === 'tree') return `tree|${this.treeResource}`;
    const time = this.tab === 'charts' ? Math.floor(state.tick / TICKS_PER_MONTH) : super.key(state);
    return `${this.tab}|${this.stockGroup}|${this.range}|${this.series}|${time}`;
  }

  private select(patch: Partial<{ tab: EconomyTab; stockGroup: StockGroup; range: Range; series: Series }>): void {
    const tabChanged = patch.tab !== undefined && patch.tab !== this.tab;
    Object.assign(this, patch);
    this.invalidate();
    if (tabChanged) this.body.scrollTop = 0;
  }

  protected render(state: GameState): void {
    const seg = segmented<EconomyTab>(
      [
        { id: 'stocks', label: t('economy.tab.stocks') },
        { id: 'forecast', label: t('economy.tab.forecast') },
        { id: 'charts', label: t('economy.tab.charts') },
        { id: 'tree', label: t('economy.tab.tree') },
        { id: 'trade', label: t('economy.tab.trade') },
      ],
      this.tab,
      (tab) => this.select({ tab }),
    );
    seg.classList.add('tabs-nowrap');
    this.tabs.replaceChildren(seg);

    if (this.tab === 'stocks') this.renderStocks(state);
    else if (this.tab === 'forecast') this.renderForecast(state);
    else if (this.tab === 'charts') this.renderCharts(state);
    else if (this.tab === 'tree') this.renderTree();
    else this.tradeView.render(state, this.content, () => this.invalidate());
  }

  private renderStocks(state: GameState): void {
    const monthly = state.history.monthly;
    const yearAgo = monthly.length > 12 ? monthly[monthly.length - 13] : undefined;
    const now = monthly[monthly.length - 1];
    const row = (iconEl: HTMLElement, nameKey: string, value: number, change?: number, summary = false) => {
      const r = el('div', `stock-row stock-pill${summary ? ' stock-summary' : ''}`);
      const iconHost = el('span', 'stock-icon');
      iconHost.append(iconEl);
      r.append(iconHost, el('span', 'stock-name', t(nameKey)), el('span', 'stock-value', num(value)));
      const delta = el('span', 'stock-delta');
      if (change !== undefined && Math.round(change) !== 0) {
        delta.textContent = `${change > 0 ? '▲' : '▼'} ${num(Math.abs(change))}`;
        delta.classList.add(change > 0 ? 'up' : 'down');
        delta.title = t('economy.change', { change: num(change) });
      }
      r.append(delta);
      return r;
    };

    const bd = storageBreakdown(state);
    const meters = el('div', 'village-meters storage-meters');
    meters.append(
      storageCard(t('economy.warehouse'), bd.warehouseUsed, bd.warehouseCap),
      storageCard(t('economy.granary'), bd.granaryUsed, bd.granaryCap),
    );

    const subTabs = segmented<StockGroup>(
      [
        { id: 'food', label: t('economy.group.food') },
        { id: 'materials', label: t('economy.group.materials') },
        { id: 'goods', label: t('economy.group.goods') },
      ],
      this.stockGroup,
      (stockGroup) => this.select({ stockGroup }),
    );
    subTabs.classList.add('tabs-nowrap', 'sub-tabs');

    this.tabs.append(meters);
    const parts: HTMLElement[] = [subTabs];
    if (this.stockGroup === 'food') {
      const foodChange = yearAgo && now ? now.food - yearAgo.food : undefined;
      const food = el('div', 'stock-list');
      for (const id of FOOD_IDS) food.append(row(resourceSvg(id), FOODS[id].nameKey, state.resources[id]));
      parts.push(row(svgIcon('food', 'ui-svg res-svg'), 'hud.food', totalFood(state), foodChange, true), food);
    } else {
      const list = el('div', 'stock-list');
      for (const id of MATERIAL_IDS) {
        const isGoods = MATERIALS[id].kind === 'goods';
        if ((this.stockGroup === 'goods') !== isGoods) continue;
        const field = TRACKED[id];
        const change = field && yearAgo && now ? (now[field] as number) - (yearAgo[field] as number) : undefined;
        list.append(row(resourceSvg(id), MATERIALS[id].nameKey, state.resources[id], change));
      }
      parts.push(list);
    }
    this.content.replaceChildren(...parts);
  }

  private renderForecast(state: GameState): void {
    const f = forecast(state);
    const line = (ok: boolean, text: string) => {
      const r = el('div', `forecast-row ${ok ? 'ok' : 'bad'} icon-row`);
      const iconWrap = el('span', 'forecast-icon');
      iconWrap.append(svgIcon(ok ? 'check' : 'warn', 'ui-svg inline-svg'));
      r.append(iconWrap, el('span', '', text));
      return r;
    };
    const rows: HTMLElement[] = [];
    rows.push(
      Number.isFinite(f.foodMonths)
        ? line(f.foodMonths >= 6, t('forecast.food', { months: f.foodMonths.toFixed(1) }))
        : line(true, t('forecast.foodInfinite')),
    );
    if (f.firewoodNeeded > 0) {
      const percent = Math.floor(f.firewoodCoverage * 100);
      rows.push(line(f.firewoodCoverage >= 1, t('forecast.firewood', { need: num(f.firewoodNeeded), percent: percent > 999 ? '999+' : percent })));
    } else rows.push(line(true, t('forecast.firewoodNone')));
    if (state.weather.harshWinter && state.weather.winterForecastDone) rows.push(line(false, t('forecast.harshWinter')));
    const toolPercent = f.toolHolders > 0 ? Math.round((f.toolsExpiring / f.toolHolders) * 100) : 0;
    rows.push(
      line(state.resources.tools >= f.toolsExpiring, t('forecast.tools', { percent: toolPercent, count: f.toolsExpiring, stock: Math.floor(state.resources.tools) })),
      line(state.resources.clothes >= f.clothesExpiring, t('forecast.clothes', { count: f.clothesExpiring, stock: Math.floor(state.resources.clothes) })),
      line(true, t('forecast.workforce', { count: f.workforce })),
      line(f.joiningSoon >= f.retiringSoon, t('forecast.retiring', { count: f.retiringSoon })),
      line(true, t('forecast.joining', { count: f.joiningSoon })),
    );
    const box = el('div', 'forecast-list');
    box.append(...rows);
    this.content.replaceChildren(box);
  }

  private renderCharts(state: GameState): void {
    const samples = this.range === 'decade' ? state.history.monthly : [...state.history.yearly, ...state.history.monthly.slice(-1)];
    const series = this.series;
    const unit = series === 'health' || series === 'happiness' ? '%' : '';
    const points: LinePoint[] = samples.filter((s) => s[series] !== undefined).map((s) => {
      const d = dateFromTick(s.tick);
      return {
        x: s.tick / TICKS_PER_YEAR,
        y: s[series] ?? 0,
        label: `${t(monthDef(d.month).nameKey)} ${t('hud.year', { year: d.year })}`,
      };
    });

    const controls = el('div', 'charts-controls');
    const chips = el('div', 'chip-row charts-chips');
    for (const s of SERIES) {
      const b = el('button', `btn seg chart-chip${s === series ? ' active' : ''}`, t(`series.${s}`));
      b.addEventListener('click', () => this.select({ series: s }));
      chips.append(b);
    }
    const ranges = segmented<Range>(
      [
        { id: 'decade', label: t('economy.range.decade') },
        { id: 'all', label: t('economy.range.all') },
      ],
      this.range,
      (range) => this.select({ range }),
    );
    ranges.classList.add('tabs-nowrap', 'charts-range');
    controls.append(chips, ranges);

    const chartBox = el('div', 'economy-chart-box');
    if (points.length < 2) {
      chartBox.append(el('p', 'panel-empty', t('economy.noData')));
    } else {
      const fmt = (y: number) => `${unit}${num(y)}`;
      chartBox.append(
        lineChart(points, {
          format: fmt,
          tooltip: (p) => t('economy.chartTip', { date: p.label, value: fmt(p.y) }),
          xLabel: (x) => t('hud.year', { year: Math.floor(x) + 1 }),
        }),
        el(
          'div',
          'panel-hint chart-minmax',
          `${t(`series.${series}`)} · ${t('economy.chartMinMax', { min: fmt(Math.min(...points.map((p) => p.y))), max: fmt(Math.max(...points.map((p) => p.y))) })}`,
        ),
      );
    }
    this.content.replaceChildren(controls, chartBox);
  }

  private renderTree(): void {
    const parts = renderProductionTree(this.treeResource, {
      onSelectResource: (r) => {
        this.treeResource = r;
        this.invalidate();
      },
      onOpenBuilding: (type) => this.actions.openBuildingGuide(type),
    });
    this.content.replaceChildren(...parts);
  }
}
