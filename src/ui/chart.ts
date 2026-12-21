import { el } from './dom';

/**
 * Basit SVG grafikler (GDD 18): tek seri çizgi grafik ve yaş piramidi.
 * Parşömen defter sayfası içinde sıcak mürekkep ve mühür tonlarıyla çizilir.
 */

const SVG = 'http://www.w3.org/2000/svg';

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** Eksende okunaklı yuvarlak adım (1, 2, 5 × 10^n). */
function niceStep(max: number, ticks: number): number {
  const raw = max / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

export interface LinePoint {
  /** Yatay eksen değeri (ör. yıl, kesirli). */
  x: number;
  y: number;
  /** İpucunda gösterilecek tarih. */
  label: string;
}

export interface LineChartOptions {
  format(y: number): string;
  /** İpucu metni: tarih + değer. */
  tooltip(p: LinePoint): string;
  /** Yatay eksen etiketi (ör. "Yıl 12"). */
  xLabel(x: number): string;
}

const W = 340;
const H = 170;
const PAD = { left: 42, right: 12, top: 12, bottom: 22 };

/**
 * Çizgi grafik: parşömen çerçeveli 2.2 px çizgi, hafif alan dolgusu, yatay kılavuz
 * çizgileri ve dokunma/fareyle izlenen artı imleci + ipucu.
 */
export function lineChart(points: readonly LinePoint[], opts: LineChartOptions): HTMLElement {
  const wrap = el('div', 'chart chart-frame');
  if (points.length < 2) return wrap;
  const xs = points.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const maxY = Math.max(1, ...points.map((p) => p.y));
  const step = niceStep(maxY, 3);
  const top = Math.ceil(maxY / step) * step;
  const iw = W - PAD.left - PAD.right;
  const ih = H - PAD.top - PAD.bottom;
  const sx = (x: number) => PAD.left + ((x - minX) / Math.max(1e-9, maxX - minX)) * iw;
  const sy = (y: number) => PAD.top + ih - (y / top) * ih;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart-svg', role: 'img' });
  for (let v = 0; v <= top + 1e-9; v += step) {
    const y = sy(v);
    svg.append(svgEl('line', { x1: PAD.left, x2: W - PAD.right, y1: y, y2: y, class: v === 0 ? 'chart-base' : 'chart-grid' }));
    const label = svgEl('text', { x: PAD.left - 6, y: y + 3.5, 'text-anchor': 'end', class: 'chart-axis' });
    label.textContent = opts.format(v);
    svg.append(label);
  }
  for (const [x, anchor] of [
    [minX, 'start'],
    [maxX, 'end'],
  ] as const) {
    const label = svgEl('text', { x: sx(x), y: H - 6, 'text-anchor': anchor, class: 'chart-axis' });
    label.textContent = opts.xLabel(x);
    svg.append(label);
  }

  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
  const base = sy(0).toFixed(1);
  svg.append(
    svgEl('path', { d: `${d}L${sx(maxX).toFixed(1)},${base}L${sx(minX).toFixed(1)},${base}Z`, class: 'chart-area' }),
    svgEl('path', { d, class: 'chart-line' }),
  );

  const cross = svgEl('line', { y1: PAD.top, y2: PAD.top + ih, class: 'chart-cross' });
  const dot = svgEl('circle', { r: 4.5, class: 'chart-dot' });
  cross.style.display = dot.style.display = 'none';
  svg.append(cross, dot);
  const tip = el('div', 'chart-tip');
  tip.hidden = true;
  wrap.append(svg, tip);

  const show = (clientX: number) => {
    const r = svg.getBoundingClientRect();
    const vx = ((clientX - r.left) / r.width) * W;
    let best = points[0]!;
    for (const p of points) if (Math.abs(sx(p.x) - vx) < Math.abs(sx(best.x) - vx)) best = p;
    const px = sx(best.x);
    cross.setAttribute('x1', String(px));
    cross.setAttribute('x2', String(px));
    dot.setAttribute('cx', String(px));
    dot.setAttribute('cy', String(sy(best.y)));
    cross.style.display = dot.style.display = '';
    tip.hidden = false;
    tip.textContent = opts.tooltip(best);
    const left = (px / W) * r.width;
    tip.style.left = `${Math.max(0, Math.min(r.width - tip.offsetWidth, left - tip.offsetWidth / 2))}px`;
  };
  const hide = () => {
    cross.style.display = dot.style.display = 'none';
    tip.hidden = true;
  };
  svg.addEventListener('pointermove', (e) => show(e.clientX));
  svg.addEventListener('pointerdown', (e) => show(e.clientX));
  svg.addEventListener('pointerleave', hide);
  return wrap;
}

export interface PyramidBand {
  label: string;
  men: number;
  women: number;
}

/**
 * Yaş piramidi: erkekler solda, kadınlar sağda; gençler altta.
 * Dokununca / üzerine gelince bandın sayıları ipucunda görünür.
 */
export function agePyramid(bands: readonly PyramidBand[], labels: { men: string; women: string }, tooltip: (b: PyramidBand) => string): HTMLElement {
  const wrap = el('div', 'chart chart-frame');
  const rowH = 14;
  const gap = 2.5;
  const mid = W / 2;
  const labelW = 36;
  const half = mid - labelW / 2 - 6;
  const h = bands.length * (rowH + gap) + 22;
  const max = Math.max(1, ...bands.map((b) => Math.max(b.men, b.women)));
  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${h}`, class: 'chart-svg', role: 'img' });
  const tip = el('div', 'chart-tip');
  tip.hidden = true;

  const legend = (x: number, anchor: 'start' | 'end', text: string, cls: string) => {
    const sq = svgEl('rect', { x: anchor === 'start' ? x : x - 10, y: 3, width: 10, height: 10, rx: 3, class: cls });
    const tx = svgEl('text', { x: anchor === 'start' ? x + 14 : x - 14, y: 12, 'text-anchor': anchor, class: 'chart-axis' });
    tx.textContent = text;
    svg.append(sq, tx);
  };
  legend(6, 'start', labels.men, 'pyr-men');
  legend(W - 6, 'end', labels.women, 'pyr-women');

  bands.forEach((b, i) => {
    const y = 20 + (bands.length - 1 - i) * (rowH + gap);
    const wm = (b.men / max) * half;
    const ww = (b.women / max) * half;
    const row = svgEl('g', { class: 'pyr-row' });
    row.append(
      svgEl('rect', { x: 0, y, width: W, height: rowH, class: 'pyr-hit' }),
      svgEl('rect', { x: mid - labelW / 2 - wm, y, width: Math.max(0, wm), height: rowH, rx: 3, class: 'pyr-men' }),
      svgEl('rect', { x: mid + labelW / 2, y, width: Math.max(0, ww), height: rowH, rx: 3, class: 'pyr-women' }),
    );
    const tx = svgEl('text', { x: mid, y: y + rowH - 3.5, 'text-anchor': 'middle', class: 'chart-axis' });
    tx.textContent = b.label;
    row.append(tx);
    const show = () => {
      tip.hidden = false;
      tip.textContent = tooltip(b);
      tip.style.left = '50%';
      tip.style.transform = 'translateX(-50%)';
      tip.style.top = `${((y - 22) / h) * 100}%`;
    };
    row.addEventListener('pointerenter', show);
    row.addEventListener('pointerdown', show);
    svg.append(row);
  });
  svg.addEventListener('pointerleave', () => (tip.hidden = true));
  wrap.append(svg, tip);
  return wrap;
}