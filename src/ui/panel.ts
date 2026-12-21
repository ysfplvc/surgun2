import { TICKS_PER_DAY } from '../data/calendar';
import { t } from '../i18n';
import type { GameState } from '../sim/state';
import { button, el } from './dom';
import { svgIcon, type UiIconId } from './icons';

export type PanelId = 'build' | 'jobs' | 'village' | 'economy' | 'progress' | 'alerts' | 'trade' | 'guide';

const BOOK_TABS: { id: PanelId; icon: UiIconId; labelKey: string }[] = [
  { id: 'build', icon: 'build', labelKey: 'nav.build' },
  { id: 'jobs', icon: 'jobs', labelKey: 'nav.jobs' },
  { id: 'village', icon: 'village', labelKey: 'nav.village' },
  { id: 'economy', icon: 'economy', labelKey: 'nav.economy' },
  { id: 'progress', icon: 'progress', labelKey: 'nav.progress' },
  { id: 'alerts', icon: 'alerts', labelKey: 'nav.alerts' },
];

/**
 * Açık Kitap (Parşömen Defteri) panel tabanı:
 * - Ekran ortasında deri ciltli, cilt gölgeli ve çift sayfa düzenli parşömen kitap.
 * - Sol kenardan taşan kırmızı kumaş sekmelerle diğer kitap bölümlerine tek dokunuşla geçilir.
 * - Sağ kenardan taşan kırmızı kurdele ile kitap kapatılır.
 */
export abstract class Panel {
  readonly box = el('div', 'open-book side-panel');
  protected readonly head = el('div', 'book-head');
  protected readonly body = el('div', 'panel-body book-body');
  private readonly tabButtons = new Map<PanelId, HTMLButtonElement>();
  private lastKey = '';

  constructor(root: HTMLElement, title: string, onClose: () => void) {
    const leftTabs = el('div', 'book-left-tabs');
    for (const tab of BOOK_TABS) {
      const label = t(tab.labelKey);
      const b = button('', () => this.switchBookTab(tab.id, onClose), 'book-ribbon-tab', label);
      b.dataset.tab = tab.id;
      b.append(svgIcon(tab.icon));
      this.tabButtons.set(tab.id, b);
      leftTabs.append(b);
    }

    const closeRibbon = button('', onClose, 'book-close-ribbon btn-close', t('ui.close'));
    closeRibbon.append(svgIcon('close'));

    const sheet = el('div', 'book-sheet');
    const titleEl = el('span', 'book-title font-medieval', title);
    const mobileClose = button('', onClose, 'book-mobile-close btn-close', t('ui.close'));
    mobileClose.append(svgIcon('close'));
    this.head.append(titleEl, mobileClose);
    sheet.append(this.head, this.body);

    this.box.append(leftTabs, sheet, closeRibbon);
    this.box.hidden = true;
    root.append(this.box);
  }

  private switchBookTab(targetId: PanelId, onClose: () => void): void {
    const navBtn = document.querySelector<HTMLButtonElement>(`.corner-nav .nav-btn[data-panel="${targetId}"]`);
    if (navBtn) {
      if (!navBtn.classList.contains('active')) navBtn.click();
      return;
    }
    onClose();
  }

  private syncTabs(): void {
    const active = document.querySelector<HTMLButtonElement>('.corner-nav .nav-btn.active')?.dataset.panel as PanelId | undefined;
    for (const [id, b] of this.tabButtons) b.classList.toggle('active', id === active);
  }

  get isOpen(): boolean {
    return !this.box.hidden;
  }

  setOpen(open: boolean): void {
    if (open === this.isOpen) return;
    this.box.hidden = !open;
    if (open) {
      this.syncTabs();
      queueMicrotask(() => this.syncTabs());
    }
    this.invalidate();
  }

  invalidate(): void {
    this.lastKey = '';
  }

  update(state: GameState): void {
    if (!this.isOpen) return;
    const key = this.key(state);
    if (key === this.lastKey) return;
    this.lastKey = key;
    const top = this.body.scrollTop;
    const boxTop = this.box.scrollTop;
    this.render(state);
    this.body.scrollTop = top;
    this.box.scrollTop = boxTop;
  }

  /** Değişince yeniden çizim tetiklenen anahtar. */
  protected key(state: GameState): string {
    return String(Math.floor(state.tick / TICKS_PER_DAY));
  }

  protected abstract render(state: GameState): void;
}

/** Bölüm başlığı. */
export function section(title: string): HTMLElement {
  return el('div', 'panel-section', title);
}

/** "Etiket ··· değer" satırı. */
export function statRow(label: string, value: string, className = ''): HTMLElement {
  const row = el('div', `stat-row ${className}`.trim());
  row.append(el('span', 'stat-label', label), el('span', 'stat-value', value));
  return row;
}

/** Sekme / süzgeç düğmeleri. Seçim değişince onChange çağrılır. */
export function segmented<T extends string>(
  options: readonly { id: T; label: string }[],
  selected: T,
  onChange: (id: T) => void,
): HTMLElement {
  const box = el('div', 'segmented');
  for (const o of options) {
    const b = button(o.label, () => onChange(o.id), `btn seg${o.id === selected ? ' active' : ''}`);
    box.append(b);
  }
  return box;
}