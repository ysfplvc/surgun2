import { t } from '../i18n';
import { button, el } from './dom';

/**
 * Köylü takip şeridi: kamera bir köylüyü izlerken üstte adı ve şu anki işi görünür.
 * Şeride dokunmak kartı açar, ✕ takibi bırakır.
 */
export class FollowPill {
  private readonly box = el('div', 'hud-glass follow-pill');
  private readonly label: HTMLButtonElement;
  private readonly name = el('strong', 'follow-name');
  private readonly what = el('span', 'follow-what');
  private onOpen: (() => void) | null = null;
  private shown = '';

  constructor(root: HTMLElement, stop: () => void) {
    this.label = button('', () => this.onOpen?.(), 'follow-label');
    this.label.append(el('span', 'follow-eye', '👁'), this.name, this.what);
    this.box.append(this.label, button('✕', stop, 'btn follow-stop', t('follow.stop')));
    this.box.hidden = true;
    root.append(this.box);
  }

  show(name: string, what: string, open: () => void): void {
    this.onOpen = open;
    this.box.hidden = false;
    const sig = `${name}|${what}`;
    if (sig === this.shown) return;
    this.shown = sig;
    this.name.textContent = name;
    this.what.textContent = what;
  }

  hide(): void {
    this.box.hidden = true;
    this.shown = '';
  }
}
