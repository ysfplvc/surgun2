import { TICKS_PER_DAY } from '../data/calendar';
import { t } from '../i18n';
import type { Decision, GameState } from '../sim/state';
import type { DecisionChoice } from '../sim/systems/events';
import { button, el } from './dom';
import { svgIcon } from './icons';
import { requestText } from './progress-panel';

export interface DecisionActions {
  resolve(id: number, choice: DecisionChoice): void;
  autoAccept(): boolean;
  setAutoAccept(on: boolean): void;
}

export class DecisionDialog {
  private readonly root = el('div', 'overlay top decision-overlay');
  private readonly card = el('div', 'parchment-card overlay-card decision-card');
  private shownId: number | null = null;

  constructor(host: HTMLElement, private readonly actions: DecisionActions) {
    this.root.append(this.card);
    this.root.hidden = true;
    host.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  get currentId(): number | null {
    return this.isOpen ? this.shownId : null;
  }

  close(): void {
    this.root.hidden = true;
    this.shownId = null;
  }

  show(state: GameState, d: Decision): void {
    this.shownId = d.id;
    this.root.hidden = false;
    const days = Math.max(0, Math.ceil((d.expiresTick - state.tick) / TICKS_PER_DAY));
    const head = el('div', 'panel-head');
    const titleWrap = el('span', 'panel-title-wrap');
    const body = el('div', 'decision-body');
    const buttons = el('div', 'menu-buttons');

    if (d.kind === 'festival') {
      const name = `festival.${d.festival}`;
      titleWrap.append(
        svgIcon(d.festival === 'harvest' ? 'food' : 'snowflake', 'ui-svg inline-svg panel-crest-svg'),
        el('span', 'font-medieval', t('decision.festival.title', { festival: name })),
      );
      body.append(el('p', 'decision-text', t('decision.festival.body', { food: d.food, beer: d.beer })));
      if (state.resources.beer < d.beer) body.append(el('p', 'panel-hint warn', t('decision.festival.noBeer')));
      buttons.append(
        button(t('decision.celebrate'), () => this.actions.resolve(d.id, 'celebrate'), 'btn btn-ok btn-lg btn-wide'),
        button(t('decision.skip'), () => this.actions.resolve(d.id, 'skip'), 'btn btn-lg btn-wide'),
      );
    } else if (d.kind === 'lord') {
      titleWrap.append(svgIcon('castle', 'ui-svg inline-svg panel-crest-svg'), el('span', 'font-medieval', t('decision.lord.title')));
      body.append(el('p', 'decision-text', t('decision.lord.body')));
      d.options.forEach((o, i) => {
        const reward = t('decision.lord.reward', { favor: o.reward });
        const label = `${requestText(o)} — ${reward}`;
        buttons.append(button(label, () => this.actions.resolve(d.id, i === 0 ? 'first' : 'second'), `btn btn-lg btn-wide${i === 0 ? ' btn-ok' : ''}`));
      });
      body.append(el('p', 'panel-hint', t('decision.lord.hint')));
    } else {
      const people = d.families.reduce((s, f) => s + f.members.length, 0);
      titleWrap.append(svgIcon('bag', 'ui-svg inline-svg panel-crest-svg'), el('span', 'font-medieval', t('decision.migrants.title')));
      body.append(el('p', 'decision-text', t('decision.migrants.body', { people })));
      const list = el('ul', 'decision-list');
      for (const f of d.families) {
        const members = f.members.map((m) => t('decision.migrants.member', { name: m.firstName, age: m.age })).join(', ');
        list.append(el('li', '', t('decision.migrants.family', { family: f.familyName, members })));
      }
      body.append(list, el('p', d.plague ? 'panel-hint warn' : 'panel-hint', t(d.plague ? 'decision.migrants.plague' : 'decision.migrants.healthy')));
      const auto = el('label', 'decision-auto');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = this.actions.autoAccept();
      box.addEventListener('change', () => this.actions.setAutoAccept(box.checked));
      auto.append(box, el('span', '', t('decision.autoAccept')));
      buttons.append(
        button(t('decision.accept'), () => this.actions.resolve(d.id, 'accept'), 'btn btn-ok btn-lg btn-wide'),
        button(t('decision.reject'), () => this.actions.resolve(d.id, 'reject'), 'btn btn-lg btn-wide'),
        auto,
      );
    }

    head.append(titleWrap);
    body.append(el('p', 'menu-hint', t('decision.expires', { days })), buttons);
    this.card.replaceChildren(head, body);
  }
}