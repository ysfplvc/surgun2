import { TICKS_PER_DAY } from '../data/calendar';
import { t } from '../i18n';
import type { Decision, GameState, Merchant } from '../sim/state';
import type { DecisionChoice } from '../sim/systems/events';
import { button, el } from './dom';
import { svgIcon, type UiIconId } from './icons';
import { FeastOptions } from './festival-notice';
import { requestText } from './progress-panel';

type Notice = Decision | Merchant;
interface DecisionActions {
  resolve(id: number, choice: DecisionChoice): void;
  autoAccept(): boolean;
  setAutoAccept(on: boolean): void;
  closePanel(): void;
  trade(): void;
}

function title(item: Notice): string {
  if ('leavesTick' in item) return t('inbox.merchant');
  return item.kind === 'festival' ? t('festival.' + item.festival) : t('decision.' + item.kind + '.title');
}

function left(item: Notice, tick: number): number {
  return Math.max(0, Math.ceil((('leavesTick' in item ? item.leavesTick : item.expiresTick) - tick) / TICKS_PER_DAY));
}

/** Tek bir küçük kart, çanda ise tüm bekleyen mesajlar. Bildirimler oyun saatini durdurmaz. */
export class NoticeCenter {
  readonly entries = el('div', 'notice-entries');
  private readonly root = el('aside', 'festival-notice');
  private readonly toggle = button('', () => this.expand(!!this.body.hidden), 'festival-toggle');
  private readonly body = el('div', 'festival-details');
  private readonly remaining = el('span', 'festival-time');
  private readonly next = button('', () => {
    const index = this.items.indexOf(this.current!);
    this.show(this.items[(index+1)%this.count]!, true);
  }, 'notice-next');
  private readonly items: Notice[] = [];
  private current?: Notice;
  private feast?: FeastOptions;
  private state?: GameState;
  private day = -1;

  constructor(host: HTMLElement, private actions: DecisionActions) {
    this.root.append(this.toggle, this.body);
    this.root.hidden = true;
    host.append(this.root);
  }

  get count(): number { return this.items.length; }

  close(): void {
    this.current = this.state = this.feast = undefined;
    this.items.length = 0;
    this.entries.replaceChildren();
    this.body.replaceChildren();
    this.root.hidden = true;
  }

  private expand(on: boolean): void {
    this.body.hidden = !on;
    this.toggle.setAttribute('aria-expanded', String(on));
    this.toggle.title = t(on ? 'decision.festival.collapse' : 'inbox.expand');
    this.root.classList.toggle('compact', !on);
    this.root.scrollTop = 0;
  }

  update(state: GameState): void {
    const pending = state.decisions;
    const count = pending.length + (state.merchant ? 1 : 0);
    if (!count) {
      if (this.current) this.close();
      return;
    }
    const changed = count !== this.count || (state.merchant && state.merchant !== this.items[count-1]) ||
      pending.some((item,i) => this.items[i] !== item);
    if (changed) {
      this.state = state;
      this.items.length = 0;
      this.items.push(...pending);
      if (state.merchant) this.items.push(state.merchant);
      this.entries.replaceChildren();
      for (const item of this.items) {
        this.entries.append(button('', () => {
          this.actions.closePanel();
          this.show(item, true);
        }, 'btn festival-shortcut'));
      }
      const keep = this.current && this.items.includes(this.current);
      if (!keep) this.show(this.items[0]!, true);
      this.next.hidden = count < 2;
      this.next.textContent = t('inbox.next', { n: count });
    }
    const day = Math.floor(state.tick / TICKS_PER_DAY);
    if (changed || this.day !== day) {
      this.day = day;
      this.items.forEach((item,i) => {
        this.entries.children[i]!.textContent = title(item) + ' · ' + t('decision.festival.remaining', { days: left(item, state.tick) });
      });
    }
    if (this.current) {
      const days = left(this.current,state.tick);
      if (this.remaining.dataset.days !== String(days)) {
        this.remaining.dataset.days = String(days);
        this.remaining.textContent = t('decision.festival.remaining', { days });
        this.root.classList.toggle('ending', days <= 3);
      }
    }
    if (!this.body.hidden) this.feast?.refresh();
  }

  private show(item: Notice, expanded: boolean): void {
    const state = this.state!;
    this.current = item;
    this.feast = undefined;
    const icon: UiIconId = 'leavesTick' in item ? 'trade' : item.kind === 'festival' ?
      (item.festival === 'harvest' ? 'food' : 'snowflake') : item.kind === 'lord' ? 'castle' : 'bag';
    this.toggle.replaceChildren(svgIcon(icon), el('strong','', title(item)), this.remaining, el('span','festival-fold'));
    this.root.hidden = false;
    this.body.replaceChildren();
    this.expand(expanded);
    if ('leavesTick' in item) {
      this.body.append(el('p','',t(item.plague ? 'log.merchant.arrivedSick' : 'log.merchant.arrived', {kind:'merchant.'+item.kind})),
        button(t('nav.trade'), () => { this.expand(false); this.actions.trade(); }, 'btn btn-wide'));
    } else if (item.kind === 'festival') {
      this.feast = new FeastOptions(state, item, this.actions.resolve);
      this.body.append(this.feast.root);
    } else this.question(item);
    this.body.append(this.next);
  }

  private question(d: Exclude<Decision, { kind: 'festival' }>): void {
    const body = this.body;
    const buttons = el('div', 'menu-buttons');
    if (d.kind === 'lord') {
      body.append(el('p', 'decision-text', t('decision.lord.body')));
      d.options.forEach((o, i) => {
        const reward = t('decision.lord.reward', { favor: o.reward });
        const label = `${requestText(o)} — ${reward}`;
        buttons.append(button(label, () => this.actions.resolve(d.id, i === 0 ? 'first' : 'second'), `btn btn-lg btn-wide${i === 0 ? ' btn-ok' : ''}`));
      });
      body.append(el('p', 'panel-hint', t('decision.lord.hint')));
    } else {
      const people = d.families.reduce((s, f) => s + f.members.length, 0);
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

    body.append(el('p','menu-hint', t(d.kind === 'lord' ? 'inbox.lordDefault' : 'inbox.migrantDefault')), buttons);
  }
}
