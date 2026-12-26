import { calendarPages } from './village-calendar';
import { TICKS_PER_DAY } from '../data/calendar';
import { t } from '../i18n';
import { dateFromTick, monthDef } from '../sim/calendar';
import type { Alert } from '../sim/forecast';
import type { GameState, LogEntry } from '../sim/state';
import { button, el } from './dom';
import { svgIcon } from './icons';
import { Panel, segmented } from './panel';

export type AlertsTab = 'active' | 'log' | 'calendar';

export interface AlertsPanelActions {
  entries: HTMLElement;
  toggleAutoPause(): void;
  autoPause(): boolean;
  close(): void;
}

type Filter = 'all' | 'people' | 'problems';

const PEOPLE_KEYS = ['log.birth', 'log.death.', 'log.marriage', 'log.stillbirth', 'log.orphansAdopted', 'log.movedIn', 'log.movedUp'];

function matches(entry: LogEntry, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'problems') return entry.severity === 'warn' || entry.severity === 'bad';
  return PEOPLE_KEYS.some((k) => entry.key.startsWith(k));
}

export function logDate(tick: number): string {
  const d = dateFromTick(tick);
  return `${d.day + 1} ${t(monthDef(d.month).nameKey)} ${d.year}`;
}

export class AlertsPanel extends Panel {
  private tab: AlertsTab = 'active';
  private filter: Filter = 'all';
  private alerts: readonly Alert[] = [];
  private readonly autoPauseBtn: HTMLButtonElement;
  private readonly traditions = el('div','traditions');
  private readonly tabs = el('div');
  private readonly content = el('div');

  constructor(root: HTMLElement, private readonly actions: AlertsPanelActions) {
    super(root, t('alerts.title'), () => actions.close());
    this.autoPauseBtn = button('', () => {
      actions.toggleAutoPause();
      this.invalidate();
    }, 'btn btn-lg btn-wide');
    this.index.append(this.tabs, actions.entries, this.traditions);
    this.body.append(this.content);
  }

  showTab(tab: AlertsTab): void {
    this.tab = tab;
    this.invalidate();
    this.body.scrollTop = 0;
  }

  setAlerts(alerts: readonly Alert[]): void {
    this.alerts = alerts;
  }

  protected override key(state: GameState): string {
    if (this.tab === 'calendar') return 'calendar/' + Math.floor(state.tick/TICKS_PER_DAY) + '/' + state.stats.festivals;
    const last = state.log[state.log.length - 1];
    const alerts = this.alerts.map((a) => `${a.key}${JSON.stringify(a.params ?? {})}`).join(';');
    return `${this.tab}|${this.filter}|${last?.tick}|${state.log.length}|${alerts}|${this.actions.autoPause()}|${this.actions.entries.childElementCount}`;
  }

  protected render(state: GameState): void {
    const seg = segmented<AlertsTab>(
      [
        { id: 'active', label: t('alerts.tab.active') },
        { id: 'calendar', label: t('calendar.tab') },
        { id: 'log', label: t('alerts.tab.log') },
      ],
      this.tab,
      (tab) => {
        this.tab = tab;
        this.invalidate();
        this.body.scrollTop = 0;
      },
    );
    seg.classList.add('tabs-nowrap');
    this.tabs.replaceChildren(seg);

    const calendar = this.tab === 'calendar';
    this.actions.entries.hidden = this.tab !== 'active';
    this.traditions.hidden = !calendar;
    if (calendar) {
      calendarPages(state, this.traditions, this.content);
      return;
    }
    if (this.tab === 'active') {
      const active = el('div', 'alert-list');
      if (this.alerts.length === 0 && !this.actions.entries.childElementCount) {
        const ok = el('div', 'alert-row ok icon-row');
        ok.append(svgIcon('check', 'ui-svg inline-svg'), el('span', '', t('alerts.none')));
        active.append(ok);
      }
      for (const a of this.alerts) {
        const row = el('div', `alert-row ${a.level} icon-row`);
        const text = t(a.key, a.params?.place ? { ...a.params, place: t(String(a.params.place)) } : a.params);
        row.append(svgIcon(a.level === 'critical' ? 'danger' : 'warn', 'ui-svg inline-svg'), el('span', '', text));
        active.append(row);
      }
      const on = this.actions.autoPause();
      this.autoPauseBtn.textContent = t(on ? 'alerts.autoPauseOn' : 'alerts.autoPauseOff');
      this.autoPauseBtn.classList.toggle('active', on);
      this.content.replaceChildren(active, this.autoPauseBtn);
      return;
    }

    const log = el('div', 'log-list');
    const entries = state.log.filter((e) => matches(e, this.filter)).reverse();
    if (entries.length === 0) log.append(el('p', 'panel-empty', t('alerts.empty')));
    for (const e of entries) {
      const row = el('div', `log-row ${e.severity}`);
      row.append(el('span', 'log-date', logDate(e.tick)), el('span', '', t(e.key, e.params)));
      log.append(row);
    }
    this.content.replaceChildren(
      segmented<Filter>(
        [
          { id: 'all', label: t('alerts.filter.all') },
          { id: 'people', label: t('alerts.filter.people') },
          { id: 'problems', label: t('alerts.filter.problems') },
        ],
        this.filter,
        (filter) => {
          this.filter = filter;
          this.invalidate();
        },
      ),
      log,
    );
  }
}
