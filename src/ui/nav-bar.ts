import { t } from '../i18n';
import { button, el } from './dom';
import { svgIcon, type UiIconId } from './icons';
import type { PanelId } from './panel';

export interface NavActions {
  toggle(panel: PanelId): void;
  openMenu(): void;
}

/** Klavye kısayolları (masaüstü). Menü: Esc. */
export const PANEL_SHORTCUTS: Record<PanelId, { code: string; key: string }> = {
  build: { code: 'KeyB', key: 'B' },
  jobs: { code: 'KeyJ', key: 'J' },
  village: { code: 'KeyK', key: 'K' },
  economy: { code: 'KeyG', key: 'G' },
  progress: { code: 'KeyP', key: 'P' },
  alerts: { code: 'KeyN', key: 'N' },
  trade: { code: 'KeyT', key: 'T' },
  guide: { code: 'KeyH', key: 'H' },
};

const ITEMS: { id: PanelId; icon: UiIconId; label: string }[] = [
  { id: 'build', icon: 'hammerMark', label: 'nav.build' },
  { id: 'jobs', icon: 'wheatMark', label: 'nav.jobs' },
  { id: 'village', icon: 'houseMark', label: 'nav.village' },
  { id: 'economy', icon: 'scaleMark', label: 'nav.economy' },
  { id: 'progress', icon: 'crownMark', label: 'nav.progress' },
];

export class NavBar {
  private readonly host = el('nav', 'corner-nav');
  private readonly buttons = new Map<PanelId, HTMLButtonElement>();
  private readonly badge = el('span', 'nav-badge');

  constructor(root: HTMLElement, actions: NavActions) {
    const menu = button('', () => actions.openMenu(), 'nav-btn hud-menu', t('nav.shortcut', { label: t('nav.menu'), key: 'Esc' }));
    menu.append(svgIcon('cogMark'));

    const alertsLabel = t('nav.alerts');
    const alertsBtn = button('', () => actions.toggle('alerts'), 'nav-btn nav-alerts-btn', t('nav.shortcut', { label: alertsLabel, key: PANEL_SHORTCUTS.alerts.key }));
    alertsBtn.dataset.panel = 'alerts';
    alertsBtn.append(svgIcon('bellMark'), this.badge);
    this.buttons.set('alerts', alertsBtn);
    const dock = el('div', 'nav-dock');
    for (const item of ITEMS) {
      const label = t(item.label);
      const b = button(
        '',
        () => actions.toggle(item.id),
        'nav-btn',
        t('nav.shortcut', { label, key: PANEL_SHORTCUTS[item.id].key }),
      );
      b.dataset.panel = item.id;
      b.append(svgIcon(item.icon), el('span', 'nav-tip', label));
      this.buttons.set(item.id, b);
      dock.append(b);
    }

    this.badge.hidden = true;
    this.host.append(menu, alertsBtn, dock);
    root.append(this.host);
  }

  setVisible(visible: boolean): void {
    this.host.hidden = !visible;
  }

  /** Öğreticinin gösterdiği düğme parlar. */
  setHint(panel: PanelId | null): void {
    for (const [id, b] of this.buttons) b.classList.toggle('hint', id === panel);
  }

  setActive(panel: PanelId | null): void {
    for (const [id, b] of this.buttons) b.classList.toggle('active', id === panel);
  }

  /** Bildirim rozeti: uyarı sayısı, kritik varsa kırmızı. */
  setBadge(count: number, critical: boolean): void {
    this.badge.hidden = count === 0;
    this.badge.textContent = count > 9 ? '9+' : String(count);
    this.badge.classList.toggle('critical', critical);
  }
}
