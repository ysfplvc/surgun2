import { TICKS_PER_DAY } from '../data/calendar';
import { t } from '../i18n';
import { storedFood } from '../sim/queries';
import type { Decision, GameState } from '../sim/state';
import { button, el } from './dom';
import { svgIcon } from './icons';

type Festival = Extract<Decision, { kind: 'festival' }>;

/** Bildirim ve çandaki kısayol aynı teklifin simülasyon saatini izler. */
export class FestivalNotice {
  private readonly root = el('aside', 'festival-notice');
  private readonly toggle = button('', () => this.expand(!!this.details.hidden), 'festival-toggle');
  private readonly details = el('div', 'festival-details');
  private readonly remaining = el('span', 'festival-time');
  private readonly cost = el('div', 'festival-cost');
  private readonly effect = el('p', 'festival-effect');
  private readonly yes: HTMLButtonElement;
  readonly entry: HTMLButtonElement;
  private id: number | null = null;
  private days = -1;
  private tick = -1;
  private beer = -1;

  constructor(host: HTMLElement, open: () => void, answer: (id: number, choice: 'celebrate' | 'skip') => void) {
    this.entry = button('', () => { open(); this.expand(true); }, 'btn festival-shortcut');
    this.yes = button(t('decision.celebrate'), () => {
      if (this.id !== null) answer(this.id, 'celebrate');
    }, 'festival-yes');
    const skip = button(t('decision.skip'), () => {
      if (this.id !== null) answer(this.id, 'skip');
    }, 'festival-skip');
    const actions = el('div', 'festival-actions');
    actions.append(this.yes, skip);
    this.details.append(this.cost, this.effect, el('p', '', t('decision.festival.timeout')), actions);
    this.root.append(this.toggle, this.details);
    this.close();
    host.append(this.root);
  }

  private expand(on: boolean): void {
    this.details.hidden = !on;
    this.toggle.setAttribute('aria-expanded', String(on));
    this.toggle.title = t(on ? 'decision.festival.collapse' : 'decision.festival.expand');
    this.root.classList.toggle('compact', !on);
    this.root.scrollTop = 0;
  }

  close(): void {
    this.id = null;
    this.root.hidden = this.entry.hidden = true;
  }

  update(state: GameState, offer: Festival | undefined): void {
    if (!offer) {
      if (this.id !== null) this.close();
      return;
    }
    const fresh = this.id !== offer.id;
    if (!fresh && state.tick === this.tick) return;
    this.tick = state.tick;
    const days = Math.max(0, Math.ceil((offer.expiresTick - state.tick) / TICKS_PER_DAY));
    if (fresh) {
      this.id = offer.id;
      const icon = svgIcon(offer.festival === 'harvest' ? 'food' : 'snowflake');
      this.toggle.replaceChildren(icon, el('strong', '', t('festival.' + offer.festival)), this.remaining, el('span', 'festival-fold'));
      this.root.hidden = this.entry.hidden = false;
      this.expand(true);
    }
    if (fresh || this.days !== days) {
      this.days = days;
      const left = t('decision.festival.remaining', { days });
      this.remaining.textContent = left;
      this.root.classList.toggle('ending', days <= 3);
      this.entry.textContent = t('decision.festival.title', { festival: 'festival.' + offer.festival }) + ' · ' + left;
    }
    const beer = Math.min(offer.beer, Math.floor(state.resources.beer));
    const shortage = storedFood(state) < offer.food;
    if (fresh || beer !== this.beer || this.yes.disabled !== shortage) {
      this.beer = beer;
      this.yes.disabled = shortage;
      const amount = beer < offer.beer ? `${beer}/${offer.beer}` : beer;
      this.cost.replaceChildren(svgIcon('food'), t('decision.festival.food', { food: offer.food }),
        svgIcon('beer'), t('decision.festival.beer', { beer: amount }));
      this.effect.textContent = t(shortage ? 'cmd.notEnoughFood' : beer < offer.beer ? 'decision.festival.noBeer' : 'decision.festival.body');
    }
  }
}
