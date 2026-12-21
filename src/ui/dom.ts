/** Küçük DOM yardımcıları. */

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  text = '',
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function button(label: string, onClick: () => void, className = 'btn', title = ''): HTMLButtonElement {
  const b = el('button', className, label);
  if (title) b.title = title;
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

/** Kısa süreli bildirim balonu. */
export function toast(message: string, kind: 'info' | 'error' = 'info'): void {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = el('div');
    host.id = 'toast-host';
    document.getElementById('ui-root')?.append(host);
  }
  const t = el('div', `hud-glass toast ${kind}`, message);
  host.append(t);
  setTimeout(() => t.classList.add('hide'), 2200);
  setTimeout(() => t.remove(), 2700);
}
