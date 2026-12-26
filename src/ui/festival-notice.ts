import { t } from '../i18n';
import { TICKS_PER_DAY } from '../data/calendar';
import { feastPreview } from '../sim/festivals';
import { storedFood } from '../sim/queries';
import type { Decision, FeastSize, GameState } from '../sim/state';
import type { DecisionChoice } from '../sim/systems/events';
import { button, el } from './dom';
import { svgIcon } from './icons';

type Festival = Extract<Decision, { kind: 'festival' }>;

export class FeastOptions {
  readonly root = el('div', 'feast-options');
  private readonly cost = el('div', 'festival-cost');
  private readonly effect = el('p', 'festival-effect');
  private readonly reserve = el('p', 'festival-reserve');
  private readonly yes: HTMLButtonElement;
  private readonly sizes = el('div', 'feast-sizes');
  private size: FeastSize = 'normal';
  private lastDay = -1;
  private lastFood = -1;
  private lastBeer = -1;
  private lastText = '';

  constructor(private state: GameState, private offer: Festival, answer: (id: number, choice: DecisionChoice) => void) {
    for (const size of ['small','normal','grand'] as const) {
      const pick = button(t('feast.' + size), () => {
        this.size = size;
        this.lastDay = -1;
        this.refresh();
      }, 'feast-size');
      pick.dataset.size = size;
      this.sizes.append(pick);
    }
    this.yes = button(t('decision.celebrate'), () => answer(offer.id, this.size === 'normal' ? 'celebrate' : this.size), 'festival-yes');
    const skip = button(t('decision.skip'), () => answer(offer.id, 'skip'), 'festival-skip');
    const actions = el('div', 'festival-actions');
    actions.append(this.yes, skip);
    this.root.append(this.sizes, this.cost, this.effect, this.reserve, el('p', '', t('decision.festival.timeout')), actions);
    this.refresh();
  }

  refresh(): void {
    // Hane ve nüfus taramasını yalnızca stok, gün veya seçim değişince yap.
    const day = Math.floor(this.state.tick / TICKS_PER_DAY);
    const food = storedFood(this.state);
    const beer = this.state.resources.beer;
    if (day === this.lastDay && food === this.lastFood && beer === this.lastBeer) return;
    if (this.lastDay < 0) {
      for (const b of this.sizes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.size === this.size));
    }
    this.lastDay = day;
    this.lastFood = food;
    this.lastBeer = beer;
    const p = feastPreview(this.state, this.offer, this.size);
    const months = p.months.toFixed(1).replace('.', ',');
    const key = [this.size, p.affordable, months, p.days, p.bonus, Math.floor(p.beer)].join('/');
    if (this.lastText === key) return;
    this.lastText = key;
    const amount = p.beer < p.wanted ? Math.floor(p.beer) + '/' + p.wanted : p.wanted;
    this.cost.replaceChildren(svgIcon('food'), t('decision.festival.food', { food: p.food }),
      svgIcon('beer'), t('decision.festival.beer', { beer: amount }));
    this.effect.textContent = t('feast.effect', { joy: p.joy, days: p.days }) +
      (p.bonus ? t('feast.bonus', { n: p.bonus }) : '');
    this.reserve.textContent = p.affordable ? t('feast.reserve', { months }) : t('cmd.notEnoughFood');
    this.reserve.classList.toggle('warn', !p.affordable || p.months < 3);
    this.yes.disabled = !p.affordable;
  }
}
