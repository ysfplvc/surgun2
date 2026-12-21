import type { Difficulty } from '../../src/data/difficulty';
import { median, type CheckResult } from './checks';
import { ALL_CAUSES, type RunResult, type Sample } from './run';

/**
 * Denge raporu: tek dosyalık HTML (SVG grafikler + küçük bir fareyle-üzerine-gel
 * betiği). Renkler dataviz rehberinin doğrulanmış kategorik paletinden, sabit
 * sırayla: makul=1, açgözlü=2, gıda ihmalcisi=3, pasif=4.
 */

const BOT_META: Record<string, { label: string; slot: number }> = {
  reasonable: { label: 'Makul oyuncu', slot: 1 },
  greedy: { label: 'Açgözlü genişleyici', slot: 2 },
  foodNeglect: { label: 'Gıda ihmalcisi', slot: 3 },
  passive: { label: 'Pasif oyuncu', slot: 4 },
};

const CAUSE_LABELS: Record<string, string> = {
  oldAge: 'Yaşlılık',
  illness: 'Hastalık',
  infant: 'Bebek/çocuk ölümü',
  starvation: 'Açlık',
  cold: 'Soğuk',
  childbirth: 'Doğum',
};

interface Point {
  x: number;
  y: number;
}
interface Series {
  key: string;
  label: string;
  slot: number;
  median: Point[];
  runs: Point[][];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = (v: number, digits = 0) =>
  Number.isFinite(v) ? v.toLocaleString('tr-TR', { maximumFractionDigits: digits, minimumFractionDigits: digits }) : '—';

/** Yıllık noktalar (her 12. örnek). Yok olan köylerde nüfus 0 olarak devam eder. */
function yearly(run: RunResult, pick: (s: Sample) => number, years: number, extinctValue: number | null): Point[] {
  const pts: Point[] = [];
  for (let y = 0; y <= years; y++) {
    const s = run.samples[y * 12];
    if (s) pts.push({ x: y, y: pick(s) });
    else if (extinctValue !== null) pts.push({ x: y, y: extinctValue });
  }
  return pts;
}

function buildSeries(
  byBot: Record<string, RunResult[]>,
  pick: (s: Sample) => number,
  years: number,
  extinctValue: number | null,
): Series[] {
  return Object.entries(byBot).map(([key, runs]) => {
    const perRun = runs.map((r) => yearly(r, pick, years, extinctValue));
    const med: Point[] = [];
    for (let y = 0; y <= years; y++) {
      const vals = perRun.map((pts) => pts.find((p) => p.x === y)?.y).filter((v): v is number => v !== undefined);
      if (vals.length) med.push({ x: y, y: median(vals) });
    }
    const meta = BOT_META[key] ?? { label: key, slot: 5 };
    return { key, label: meta.label, slot: meta.slot, median: med, runs: perRun };
  });
}

const W = 560;
const H = 260;
const M = { top: 16, right: 120, bottom: 32, left: 48 };

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function lineChart(id: string, title: string, unit: string, series: Series[], years: number, digits = 0): string {
  const all = series.flatMap((s) => [...s.median, ...s.runs.flat()]).map((p) => p.y);
  const yMax = niceMax(Math.max(1, ...all));
  const iw = W - M.left - M.right;
  const ih = H - M.top - M.bottom;
  const sx = (x: number) => M.left + (x / years) * iw;
  const sy = (y: number) => M.top + ih - (y / yMax) * ih;
  const path = (pts: Point[]) => pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * yMax);
  const grid = ticks
    .map(
      (t) =>
        `<line class="grid" x1="${M.left}" x2="${M.left + iw}" y1="${sy(t)}" y2="${sy(t)}"/>` +
        `<text class="tick" x="${M.left - 6}" y="${sy(t) + 4}" text-anchor="end">${fmt(t, yMax < 10 ? 1 : 0)}</text>`,
    )
    .join('');
  const xTicks = Array.from({ length: Math.floor(years / 20) + 1 }, (_, i) => i * 20)
    .map((x) => `<text class="tick" x="${sx(x)}" y="${M.top + ih + 18}" text-anchor="middle">${x}</text>`)
    .join('');

  const faint = series
    .map((s) => s.runs.map((r) => `<path class="faint" style="stroke:var(--series-${s.slot})" d="${path(r)}"/>`).join(''))
    .join('');
  const lines = series
    .map((s) => `<path class="line" style="stroke:var(--series-${s.slot})" d="${path(s.median)}"/>`)
    .join('');

  // Doğrudan etiketler (çizgi sonunda); çakışmayı önlemek için dikey olarak aralanır.
  const ends = series
    .map((s) => ({ s, y: sy(s.median[s.median.length - 1]?.y ?? 0) }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i]!.y = Math.max(ends[i]!.y, ends[i - 1]!.y + 14);
  const labels = ends
    .map(
      ({ s, y }) =>
        `<circle cx="${M.left + iw + 8}" cy="${y - 4}" r="4" style="fill:var(--series-${s.slot})"/>` +
        `<text class="direct" x="${M.left + iw + 16}" y="${y}">${esc(s.label)}</text>`,
    )
    .join('');

  const data = JSON.stringify({
    unit,
    digits,
    years,
    left: M.left,
    width: iw,
    top: M.top,
    height: ih,
    yMax,
    series: series.map((s) => ({ label: s.label, slot: s.slot, values: s.median.map((p) => p.y) })),
  });

  return `
<figure class="card">
  <figcaption><h3>${esc(title)}</h3><span class="unit">${esc(unit)} · çizgi: tohumların medyanı, soluk: tek tek tohumlar</span></figcaption>
  <div class="chart" id="${id}" data-chart='${data.replace(/'/g, '&#39;')}'>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">
      ${grid}
      <line class="axis" x1="${M.left}" x2="${M.left + iw}" y1="${M.top + ih}" y2="${M.top + ih}"/>
      ${xTicks}
      <text class="tick" x="${M.left + iw / 2}" y="${H - 2}" text-anchor="middle">oyun yılı</text>
      ${faint}${lines}${labels}
      <line class="crosshair" x1="0" x2="0" y1="${M.top}" y2="${M.top + ih}" visibility="hidden"/>
      <rect class="hit" x="${M.left}" y="${M.top}" width="${iw}" height="${ih}"/>
    </svg>
    <div class="tooltip" hidden></div>
  </div>
</figure>`;
}

function barChart(title: string, subtitle: string, rows: { label: string; value: number }[], digits = 0): string {
  const max = niceMax(Math.max(1, ...rows.map((r) => r.value)));
  const rowH = 22;
  const labelW = 130;
  const iw = W - labelW - 60;
  const h = rows.length * rowH + 8;
  const bars = rows
    .map((r, i) => {
      const w = Math.max(r.value > 0 ? 2 : 0, (r.value / max) * iw);
      const y = 4 + i * rowH;
      return (
        `<g class="bar-row"><title>${esc(r.label)}: ${fmt(r.value, digits)}</title>` +
        `<text class="tick" x="${labelW - 8}" y="${y + 14}" text-anchor="end">${esc(r.label)}</text>` +
        `<rect x="${labelW}" y="${y + 3}" width="${w.toFixed(1)}" height="${rowH - 8}" rx="4" style="fill:var(--series-1)"/>` +
        `<text class="value" x="${labelW + w + 6}" y="${y + 14}">${fmt(r.value, digits)}</text></g>`
      );
    })
    .join('');
  return `
<figure class="card">
  <figcaption><h3>${esc(title)}</h3><span class="unit">${esc(subtitle)}</span></figcaption>
  <svg viewBox="0 0 ${W} ${h}" role="img" aria-label="${esc(title)}">${bars}</svg>
</figure>`;
}

export function renderReport(opts: {
  byBot: Record<string, RunResult[]>;
  checks: CheckResult[];
  years: number;
  difficulty: Difficulty;
}): string {
  const { byBot, checks, years, difficulty } = opts;
  const anyRuns = Object.values(byBot)[0] ?? [];
  const seedCount = anyRuns.length;

  const charts = [
    lineChart('pop', 'Nüfus', 'kişi', buildSeries(byBot, (s) => s.population, years, 0), years),
    lineChart('food', 'Gıda stoğu', 'kaç aylık tüketim', buildSeries(byBot, (s) => s.foodMonths, years, null), years, 1),
    lineChart('health', 'Ortalama sağlık', '0–100', buildSeries(byBot, (s) => s.avgHealth, years, null), years),
    lineChart('firewood', 'Yakacak stoğu', 'birim', buildSeries(byBot, (s) => s.firewood, years, null), years),
  ].join('');

  const reasonable = byBot.reasonable ?? anyRuns;
  const causeRows = ALL_CAUSES.map((cause) => ({
    label: CAUSE_LABELS[cause] ?? cause,
    value: median(reasonable.map((r) => r.samples[r.samples.length - 1]!.deaths[cause])),
  }));
  const pyramid = Array.from({ length: 20 }, (_, i) => ({
    label: i === 19 ? '95+' : `${i * 5}–${i * 5 + 4}`,
    value: median(reasonable.map((r) => r.ageHistogram[i] ?? 0)),
  })).reverse();
  // Üstteki (en yaşlı) boş dilimleri at.
  while (pyramid.length > 1 && pyramid[0]!.value === 0) pyramid.shift();

  const checkRows = checks
    .map(
      (c) => `<tr><td class="status ${c.pass ? 'ok' : 'bad'}">${c.pass ? '✔ Geçti' : '✘ Kaldı'}</td>
        <td>${esc(c.name)}</td><td>${esc(c.target)}</td><td>${esc(c.actual)}</td></tr>`,
    )
    .join('');

  const summaryRows = Object.entries(byBot)
    .map(([key, runs]) => {
      const last = runs.map((r) => r.samples[r.samples.length - 1]!);
      const meta = BOT_META[key] ?? { label: key, slot: 5 };
      return `<tr><td><span class="swatch" style="background:var(--series-${meta.slot})"></span>${esc(meta.label)}</td>
        <td class="num">${fmt(median(last.map((s) => s.population)))}</td>
        <td class="num">${runs.filter((r) => r.extinctAtYear !== null).length}/${runs.length}</td>
        <td class="num">${fmt(median(last.map((s) => s.births)))}</td>
        <td class="num">${fmt(median(last.map((s) => Object.values(s.deaths).reduce((a, b) => a + b, 0))))}</td>
        <td class="num">${fmt(median(last.map((s) => s.deaths.starvation)))}</td>
        <td class="num">${fmt(median(runs.map((r) => r.adultLifeExpectancy)), 1)}</td></tr>`;
    })
    .join('');

  const passed = checks.filter((c) => c.pass).length;

  return `<!DOCTYPE html>
<html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sürgün — Denge Raporu</title>
<style>
.viz-root{color-scheme:light;--surface-1:#fff;--page:#f9f9f9;--text-primary:#191919;--text-secondary:#666;
  --grid:#e7e7e7;--axis:#c2c2c2;--border:rgba(11,11,11,.10);--good:#006c10;--critical:#dc3c3d;
  --series-1:#257de0;--series-2:#f47230;--series-3:#00b894;--series-4:#f2a600;}
@media (prefers-color-scheme:dark){:root:where(:not([data-theme="light"])) .viz-root{color-scheme:dark;--surface-1:#191919;--page:#0b0b0b;
  --text-primary:#efefef;--text-secondary:#9c9c9c;--grid:#303030;--axis:#474747;--border:rgba(255,255,255,.10);--good:#53c556;
  --series-1:#338ced;--series-2:#e76624;--series-3:#00a888;--series-4:#d28e05;}}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.viz-root{background:var(--page);color:var(--text-primary);min-height:100vh;padding:24px;max-width:1240px;margin:0 auto}
h1{font-size:22px;margin:0 0 4px} h2{font-size:16px;margin:28px 0 10px} h3{font-size:14px;margin:0}
.sub{color:var(--text-secondary);font-size:13px;margin:0 0 16px}
.grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:16px}
.table-wrap{overflow-x:auto}
.card{background:var(--surface-1);border:1px solid var(--border);border-radius:12px;padding:14px 16px;margin:0}
figcaption{margin-bottom:6px} .unit{color:var(--text-secondary);font-size:12px}
svg{width:100%;height:auto;display:block;overflow:visible}
.grid{stroke:var(--grid);stroke-width:1} .axis{stroke:var(--axis);stroke-width:1}
.tick{fill:var(--text-secondary);font-size:11px;font-variant-numeric:tabular-nums}
.value{fill:var(--text-primary);font-size:11px;font-variant-numeric:tabular-nums}
.direct{fill:var(--text-primary);font-size:11px}
.line{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}
.faint{fill:none;stroke-width:1;opacity:.18}
.crosshair{stroke:var(--axis);stroke-width:1}
.hit{fill:transparent;cursor:crosshair}
.chart{position:relative}
.tooltip{position:absolute;pointer-events:none;background:var(--surface-1);border:1px solid var(--border);border-radius:8px;
  padding:8px 10px;font-size:12px;box-shadow:0 4px 14px rgba(0,0,0,.15);white-space:nowrap;z-index:2}
.tooltip .row{display:flex;align-items:center;gap:6px;font-variant-numeric:tabular-nums}
.swatch{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}
.legend{display:flex;flex-wrap:wrap;gap:14px;font-size:13px;color:var(--text-secondary);margin:0 0 12px}
table{width:100%;border-collapse:collapse;background:var(--surface-1);border:1px solid var(--border);border-radius:12px;overflow:hidden;font-size:13px}
th,td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--grid)} th{color:var(--text-secondary);font-weight:600}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums}
.status{font-weight:700;white-space:nowrap} .status.ok{color:var(--good)} .status.bad{color:var(--critical)}
</style></head>
<body><div class="viz-root">
<h1>Sürgün — Denge Raporu</h1>
<p class="sub">${seedCount} tohum × ${years} oyun yılı · zorluk: ${esc(difficulty)} · ${new Date().toLocaleString('tr-TR')} · denetimler: ${passed}/${checks.length} geçti</p>

<h2>Denge denetimleri (GDD 17.1)</h2>
<table><thead><tr><th>Durum</th><th>Denetim</th><th>Hedef</th><th>Sonuç</th></tr></thead><tbody>${checkRows}</tbody></table>

<h2>Bot özeti (son durum, tohum medyanı)</h2>
<table><thead><tr><th>Bot</th><th class="num">Son nüfus</th><th class="num">Yok olan</th><th class="num">Doğum</th>
<th class="num">Ölüm</th><th class="num">Açlıktan ölüm</th><th class="num">Yetişkin ömrü</th></tr></thead><tbody>${summaryRows}</tbody></table>

<h2>Eğriler</h2>
<div class="legend">${Object.keys(byBot)
    .map((k) => {
      const m = BOT_META[k] ?? { label: k, slot: 5 };
      return `<span><span class="swatch" style="background:var(--series-${m.slot})"></span>${esc(m.label)}</span>`;
    })
    .join('')}</div>
<div class="grid2">${charts}</div>

<h2>Makul oyuncu: ölüm sebepleri ve yaş piramidi</h2>
<div class="grid2">
${barChart('Ölüm sebepleri', `${years} yıl boyunca toplam, tohum medyanı`, causeRows)}
${barChart('Yaş dağılımı', `${years}. yılın sonunda, 5 yıllık dilimler, tohum medyanı`, pyramid)}
</div>
</div>
<script>
for (const el of document.querySelectorAll('.chart')) {
  const d = JSON.parse(el.dataset.chart);
  const svg = el.querySelector('svg'), hit = el.querySelector('.hit'), cross = el.querySelector('.crosshair'), tip = el.querySelector('.tooltip');
  const fmt = (v) => v.toLocaleString('tr-TR', { maximumFractionDigits: d.digits, minimumFractionDigits: d.digits });
  hit.addEventListener('pointermove', (e) => {
    const pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    const year = Math.max(0, Math.min(d.years, Math.round(((p.x - d.left) / d.width) * d.years)));
    const x = d.left + (year / d.years) * d.width;
    cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('visibility', 'visible');
    const rows = d.series.filter((s) => s.values[year] !== undefined).sort((a, b) => b.values[year] - a.values[year])
      .map((s) => '<div class="row"><span class="swatch" style="background:var(--series-' + s.slot + ')"></span>' + s.label + ': <b>' + fmt(s.values[year]) + '</b></div>').join('');
    tip.innerHTML = '<div><b>' + year + '. yıl</b> · ' + d.unit + '</div>' + rows;
    tip.hidden = false;
    const box = el.getBoundingClientRect();
    const left = e.clientX - box.left + 14;
    tip.style.left = Math.min(left, box.width - tip.offsetWidth - 4) + 'px';
    tip.style.top = Math.max(0, e.clientY - box.top - tip.offsetHeight - 10) + 'px';
  });
  hit.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
}
</script>
</body></html>`;
}
