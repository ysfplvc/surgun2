import { TICKS_PER_DAY } from '../data/calendar';
import { RESOURCE_IDS, type ResourceId } from '../data/resources';
import { TRADE_VALUE, BUY_RATIO, REPUTATION } from '../data/trade';
import { t } from '../i18n';
import type { GameState } from '../sim/state';
import { animalBuyPrice, animalBundleValue, bundleBuyValue, bundleSellValue, reputation, tradeProblem, unitSellPrice, type AnimalBundle, type Bundle } from '../sim/trade';
import { ANIMAL_IDS, ANIMALS, type AnimalId } from '../data/livestock';
import { animalRoom } from '../sim/systems/livestock';
import { button, el } from './dom';
import { animalSvg, resourceSvg, svgIcon } from './icons';
import { Panel, section } from './panel';

export interface TradePanelActions {
  trade(give: Bundle, take: Bundle, animals: AnimalBundle): boolean;
  close(): void;
}

const STEPS = [1, 10, 50];

/** Log metinlerindeki küçük harfli tüccar adlarını başlıkta büyük harfli gösterir ("Malzeme Tüccarı"). */
function titleCaseTr(text: string): string {
  return text.replace(/(^|\s)(\S)/g, (_, sp: string, ch: string) => `${sp}${ch.toLocaleUpperCase('tr-TR')}`);
}

const fmtNum = (n: number) => Math.round(n).toLocaleString('tr-TR');
const fmtVal = (n: number) => (Math.abs(n - Math.round(n)) < 0.05 ? fmtNum(n) : n.toFixed(1));

/** Hem TradePanel hem Ekonomi → Ticaret sekmesi tarafından ortak kullanılan takas görünümü. */
export class TradeView {
  private give: Bundle = {};
  private take: Bundle = {};
  private animals: AnimalBundle = {};
  private step = 10;

  constructor(private readonly onTrade: (give: Bundle, take: Bundle, animals: AnimalBundle) => boolean) {}

  reset(): void {
    this.give = {};
    this.take = {};
    this.animals = {};
  }

  key(state: GameState): string {
    const m = state.merchant;
    return `${m ? m.leavesTick : 0}|${Math.round(reputation(state))}|${Math.round(state.trade?.volume ?? 0)}|${JSON.stringify(this.give)}|${JSON.stringify(this.take)}|${JSON.stringify(this.animals)}|${this.step}|${state.buildings.filter((b) => b.herd).map((b) => b.herd!.animals?.length ?? 0).join(',')}`;
  }

  private adjust(side: 'give' | 'take', res: ResourceId, delta: number, max: number, invalidate: () => void): void {
    const bundle = side === 'give' ? this.give : this.take;
    const v = Math.max(0, Math.min(Math.floor(max), (bundle[res] ?? 0) + delta));
    if (v > 0) bundle[res] = v;
    else delete bundle[res];
    invalidate();
  }

  private row(side: 'give' | 'take', res: ResourceId, have: number, price: number, invalidate: () => void): HTMLElement {
    const bundle = side === 'give' ? this.give : this.take;
    const amount = bundle[res] ?? 0;
    const box = el('div', 'job-row trade-row');
    const iconHost = el('span', 'job-icon');
    iconHost.append(resourceSvg(res));
    const name = el('div', 'job-name');
    name.append(
      el('span', '', t(`res.${res}`)),
      el('span', 'job-sub', `${t(side === 'give' ? 'trade.yourStock' : 'trade.theirStock', { amount: Math.floor(have) })} · ${t('trade.price', { price: price.toFixed(1) })}`),
    );
    const controls = el('div', 'job-controls');
    const minus = button('−', () => this.adjust(side, res, -this.step, have, invalidate), 'btn btn-round');
    const plus = button('+', () => this.adjust(side, res, this.step, have, invalidate), 'btn btn-round');
    minus.disabled = amount <= 0;
    plus.disabled = amount >= Math.floor(have);
    controls.append(minus, el('span', 'job-count job-count-pill', String(amount)), plus);
    box.append(iconHost, name, controls);
    return box;
  }

  private animalRow(state: GameState, kind: AnimalId, have: number, invalidate: () => void): HTMLElement {
    const amount = this.animals[kind] ?? 0;
    const max = Math.min(have, animalRoom(state, kind));
    const box = el('div', 'job-row trade-row');
    const iconHost = el('span', 'job-icon');
    iconHost.append(animalSvg(kind));
    const name = el('div', 'job-name');
    name.append(
      el('span', '', t(ANIMALS[kind].nameKey)),
      el('span', 'job-sub', `${t('trade.theirStock', { amount: have })} · ${t('trade.price', { price: animalBuyPrice(kind, state).toFixed(1) })}`),
    );
    const set = (v: number) => {
      if (v > 0) this.animals[kind] = v;
      else delete this.animals[kind];
      invalidate();
    };
    const controls = el('div', 'job-controls');
    const minus = button('−', () => set(Math.max(0, amount - 1)), 'btn btn-round');
    const plus = button('+', () => set(Math.min(max, amount + 1)), 'btn btn-round');
    minus.disabled = amount <= 0;
    plus.disabled = amount >= max;
    controls.append(minus, el('span', 'job-count job-count-pill', String(amount)), plus);
    box.append(iconHost, name, controls);
    return box;
  }

  private reputationParams(state: GameState) {
    const rep = Math.round(reputation(state));
    const k = reputation(state) / 100;
    return {
      rep,
      stock: Math.round(k * REPUTATION.stockBonus * 100),
      price: Math.round(k * REPUTATION.priceBonus * 100),
      volume: fmtNum(state.trade?.volume ?? 0),
    };
  }

  private reputationLine(state: GameState): HTMLElement {
    return el('p', 'panel-hint trade-rep-line', t('trade.reputation', this.reputationParams(state)));
  }

  private renderEmpty(state: GameState, target: HTMLElement): void {
    const hasPost = state.buildings.some((b) => b.type === 'trading_post' && b.complete);
    const p = this.reputationParams(state);

    const card = el('div', 'trade-empty-card');
    const lead = el('div', 'trade-empty-lead icon-row');
    lead.append(svgIcon('trade', 'ui-svg res-svg'), el('span', '', t(hasPost ? 'trade.waiting' : 'trade.noPost')));

    const meterWrap = el('div', 'village-meter-card trade-rep-meter');
    const top = el('div', 'village-meter-top');
    top.append(
      el('span', 'village-meter-label', t('trade.reputationTitle')),
      el('span', 'village-meter-val', `${p.rep} / 100`),
    );
    const bar = el('div', 'meter');
    const fill = el('div');
    fill.style.width = `${Math.max(0, Math.min(100, p.rep))}%`;
    bar.append(fill);
    meterWrap.append(top, bar);

    card.append(
      lead,
      meterWrap,
      this.reputationLine(state),
      el('p', 'panel-hint trade-rep-hint', t('trade.reputationHint')),
    );
    target.replaceChildren(card);
  }

  render(state: GameState, target: HTMLElement, invalidate: () => void): void {
    const m = state.merchant;
    if (!m) {
      this.renderEmpty(state, target);
      return;
    }

    const days = Math.max(0, Math.ceil((m.leavesTick - state.tick) / TICKS_PER_DAY));
    const kindName = titleCaseTr(t(`merchant.${m.kind}`));
    const head = el('div', 'panel-summary trade-head-line');
    head.append(
      el('strong', 'trade-merchant-name', t('trade.title', { kind: kindName })),
      el('span', 'trade-head-sep', '·'),
      el('span', 'trade-leaves', t('trade.leaves', { days })),
    );

    const giveValue = bundleSellValue(state, this.give);
    const takeValue = bundleBuyValue(this.take, state) + animalBundleValue(this.animals, state);
    const problem = tradeProblem(state, this.give, this.take, this.animals);
    const unfair = takeValue > 0 && giveValue + 1e-9 < takeValue;
    const overpay = !problem && giveValue > 0 && (takeValue === 0 || giveValue > takeValue * 1.1 + 1e-9);
    const overpayPct = takeValue > 0 ? Math.round(((giveValue - takeValue) / takeValue) * 100) : 100;

    // Yapışkan üst kontrol çubuğu: [×1 ×10 ×50] [Alınacak X | Verilecek Y] [Temizle] [Takas yap]
    const barWrap = el('div', 'trade-sticky-bar');
    const bar = el('div', 'trade-toolbar');

    const steps = el('div', 'trade-steps');
    for (const s of STEPS) {
      steps.append(button(`×${s}`, () => {
        this.step = s;
        invalidate();
      }, `btn trade-step-btn${s === this.step ? ' active' : ''}`));
    }

    const balanceBox = el('div', `trade-balance-pill${unfair ? ' warn' : overpay ? ' overpay' : ''}`);
    balanceBox.append(
      el('span', 'trade-bal-part', t('trade.balanceTake', { take: fmtVal(takeValue) })),
      el('span', 'trade-bal-sep', '|'),
      el('span', 'trade-bal-part', t('trade.balanceGive', { give: fmtVal(giveValue) })),
    );

    const actions = el('div', 'trade-toolbar-actions');
    const clear = button(t('trade.clear'), () => {
      this.reset();
      invalidate();
    }, 'btn trade-clear-btn');
    clear.disabled = giveValue === 0 && takeValue === 0;

    const doBtn = button(t('trade.do'), () => {
      if (this.onTrade(this.give, this.take, this.animals)) this.reset();
      invalidate();
    }, 'btn btn-ok trade-do-btn');
    doBtn.disabled = problem !== null;
    if (problem && problem !== 'trade.empty') doBtn.title = t(problem);

    actions.append(clear, doBtn);
    bar.append(steps, balanceBox, actions);
    barWrap.append(bar);
    if (problem && problem !== 'trade.empty') {
      barWrap.append(el('div', 'panel-hint warn trade-bar-problem', t(problem)));
    } else if (overpay) {
      const msg = takeValue === 0 ? t('trade.overpayFree') : t('trade.overpay', { percent: overpayPct });
      barWrap.append(el('div', 'panel-hint overpay trade-bar-problem', msg));
    }

    const parts: HTMLElement[] = [head, this.reputationLine(state)];
    if (m.plague) parts.push(el('p', 'panel-hint warn', t('trade.sick')));
    parts.push(barWrap);

    const takeList = el('div', 'job-list');
    for (const res of RESOURCE_IDS) {
      const have = m.stock[res] ?? 0;
      if (have >= 1) takeList.append(this.row('take', res, have, TRADE_VALUE[res] * BUY_RATIO, invalidate));
    }
    parts.push(section(t('trade.take')), takeList);

    if (state.buildings.some((b) => b.herd && b.complete)) {
      const rows = ANIMAL_IDS.filter((k) => (m.animals?.[k] ?? 0) > 0).map((k) => this.animalRow(state, k, m.animals![k]!, invalidate));
      if (rows.length) {
        const animalList = el('div', 'job-list');
        animalList.append(...rows);
        parts.push(section(t('trade.animals')), animalList);
      }
    }

    const giveList = el('div', 'job-list');
    for (const res of RESOURCE_IDS) {
      const have = state.resources[res];
      if (have >= 1) giveList.append(this.row('give', res, have, unitSellPrice(state, res), invalidate));
    }
    parts.push(section(t('trade.give')), giveList, el('p', 'panel-hint', t('trade.hint')));
    target.replaceChildren(...parts);
  }
}

export class TradePanel extends Panel {
  private readonly view: TradeView;

  constructor(root: HTMLElement, actions: TradePanelActions) {
    super(root, t('nav.trade'), () => actions.close());
    this.view = new TradeView((g, tk, a) => actions.trade(g, tk, a));
  }

  override setOpen(open: boolean): void {
    if (!open) this.view.reset();
    super.setOpen(open);
  }

  protected override key(state: GameState): string {
    return `${super.key(state)}|${this.view.key(state)}`;
  }

  protected render(state: GameState): void {
    this.view.render(state, this.body, () => this.invalidate());
  }
}