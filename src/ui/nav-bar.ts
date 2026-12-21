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

const RIGHT_BOTTOM_ITEMS: { id: PanelId; icon: UiIconId; label: string }[] = [
  { id: 'progress', icon: 'progress', label: 'nav.progress' },
  { id: 'economy', icon: 'economy', label: 'nav.economy' },
  { id: 'village', icon: 'village', label: 'nav.village' },
  { id: 'jobs', icon: 'jobs', label: 'nav.jobs' },
];

/**
 * Köşe gezinme madalyonları:
 * - Sol alt: Sistem Menüsü (yanında kamera butonları).
 * - Sağ üst (mevsim çarkının altı): Bildirimler.
 * - Sağ alt: Üst sırada İnşa (çekiç), alt sırada Gelişim, Ekonomi, Köy ve en sağda İşler (çark).
 */
export class NavBar {
  private readonly host = el('nav', 'corner-nav');
  private readonly buttons = new Map<PanelId, HTMLButtonElement>();
  private readonly badge = el('span', 'nav-badge');

  constructor(root: HTMLElement, actions: NavActions) {
    // Sol alt: yalnızca Sistem Menüsü
    const leftCluster = el('div', 'nav-cluster nav-cluster-left');
    const menu = button('', () => actions.openMenu(), 'medallion-btn nav-btn', t('nav.shortcut', { label: t('nav.menu'), key: 'Esc' }));
    menu.append(svgIcon('menu'));
    leftCluster.append(menu);

    // Sağ üst, mevsim çarkının altı: Bildirimler
    const alertsSlot = el('div', 'nav-alerts-slot');
    const alertsLabel = t('nav.alerts');
    const alertsBtn = button('', () => actions.toggle('alerts'), 'medallion-btn nav-btn nav-alerts-btn', t('nav.shortcut', { label: alertsLabel, key: PANEL_SHORTCUTS.alerts.key }));
    alertsBtn.dataset.panel = 'alerts';
    alertsBtn.append(svgIcon('alerts'), this.badge);
    this.buttons.set('alerts', alertsBtn);
    alertsSlot.append(alertsBtn);

    // Sağ alt: üst sırada İnşa (çekiç), alt sırada İşler (çark) en sağda
    const rightCluster = el('div', 'nav-cluster nav-cluster-right');
    const rightTop = el('div', 'nav-right-top');
    const buildLabel = t('nav.build');
    const buildBtn = button(
      '',
      () => actions.toggle('build'),
      'medallion-btn nav-btn medallion-primary',
      t('nav.shortcut', { label: buildLabel, key: PANEL_SHORTCUTS.build.key }),
    );
    buildBtn.dataset.panel = 'build';
    buildBtn.append(svgIcon('build'), el('span', 'nav-tip', buildLabel));
    this.buttons.set('build', buildBtn);
    rightTop.append(buildBtn);

    const rightBottom = el('div', 'nav-right-bottom');
    for (const item of RIGHT_BOTTOM_ITEMS) {
      const label = t(item.label);
      const b = button(
        '',
        () => actions.toggle(item.id),
        'medallion-btn nav-btn',
        t('nav.shortcut', { label, key: PANEL_SHORTCUTS[item.id].key }),
      );
      b.dataset.panel = item.id;
      b.append(svgIcon(item.icon), el('span', 'nav-tip', label));
      this.buttons.set(item.id, b);
      rightBottom.append(b);
    }

    rightCluster.append(rightTop, rightBottom);
    this.badge.hidden = true;
    this.host.append(leftCluster, alertsSlot, rightCluster);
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