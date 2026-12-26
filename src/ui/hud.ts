import { TIER_KEYS } from '../data/progress';
import { SEASONS, TICKS_PER_DAY } from '../data/calendar';
import { t } from '../i18n';
import { dateFromTick, monthDef } from '../sim/calendar';
import { foodMonthsLeft, totalFood } from '../sim/queries';
import { averageHappiness } from '../sim/systems/happiness';
import { FAST_SPEEDS, SPEEDS, type GameState, type Speed } from '../sim/state';
import type { Alert } from '../sim/forecast';
import { loadCameraMode } from '../render/camera-config';
import { button, el } from './dom';
import { moodIconId, svgIcon, type UiIconId } from './icons';
import type { PanelId } from './panel';

export interface HudActions {
  setSpeed(speed: Speed): void;
  rotateCamera(direction: 1 | -1): void;
  zoomCamera(factor: number): void;
  resetCamera(): void;
  openPanel(panel: PanelId): void;
  openVillageOverview(): void;
  openEconomyStocks(group: 'food' | 'materials' | 'goods'): void;
  openTrade(): void;
  openAlerts(): void;
  openCalendar(): void;
}

const SEASON_ORDER = ['spring', 'summer', 'autumn', 'winter'] as const;

/** El boyaması pirinç mevsim kadranı + merkezden dönen ibre. */
function createSeasonWheel(): { wrap: HTMLElement; needle: HTMLImageElement } {
  const wrap = el('div', 'season-wheel');

  const dial = document.createElement('img');
  dial.className = 'season-wheel-dial';
  dial.src = './icons/game/season_wheel.webp';
  dial.alt = '';
  dial.draggable = false;

  const needle = document.createElement('img');
  needle.className = 'season-wheel-needle';
  needle.src = './icons/game/season_needle.webp';
  needle.alt = '';
  needle.draggable = false;

  wrap.append(dial, needle);
  return { wrap, needle };
}

function resourceGroup(id: string, heading: string): HTMLElement {
  const group = el('div', 'hud-group ' + id);
  group.append(el('span', 'group-title', heading));
  return group;
}

export class Hud {
  private readonly wheel = createSeasonWheel();
  private readonly year = el('span', 'year');
  private readonly date = el('span', 'date');
  private readonly speeds = new Map<Speed, HTMLButtonElement>();
  private shownSpeed?: Speed;
  private lastDateText = '';
  private readonly rotateButtons: HTMLButtonElement[] = [];
  private readonly banner: HTMLButtonElement;
  private readonly bannerText = el('span');
  private readonly treasury = resourceGroup('treasury', t('hud.treasury'));
  private readonly supplies = resourceGroup('supplies', t('hud.supplies'));
  private readonly villagers = resourceGroup('villagers', t('hud.villagers'));
  private readonly tier = resourceGroup('tier', t('nav.progress'));
  private readonly logBox = el('div', 'hud-glass log-box');
  private readonly chips = new Map<string, { box: HTMLElement; iconHost: HTMLElement; value: HTMLElement; lastIcon: UiIconId }>();
  private lastLogTick = -1;

  constructor(root: HTMLElement, private readonly actions: HudActions) {
    const top = el('div', 'hud-top-left');
    top.append(this.treasury, this.supplies, this.villagers, this.tier);
    const seasonBox = button('', actions.openCalendar, 'season-cluster', t('calendar.title'));
    const dateBadge = el('div', 'hud-strip date-pill');
    dateBadge.append(this.year, el('span', 'sep', '•'), this.date);
    seasonBox.append(dateBadge, this.wheel.wrap);

    this.banner = button('', () => actions.openAlerts(), 'alert-banner');
    this.banner.append(svgIcon('danger', 'ui-svg inline-svg'), this.bannerText);
    this.banner.hidden = true;

    const speedWrap = el('div', 'corner-left-speed');
    const controls = el('div', 'clock-controls');
    for (const speed of SPEEDS) {
      const fast = FAST_SPEEDS.includes(speed);
      if (fast && speed !== FAST_SPEEDS[0]) continue;
      const title = fast ? t('hud.fast') : speed ? t('hud.speed', { speed }) : t('hud.pause');
      const btn = button('', () => {
        const next = fast && this.shownSpeed === speed ? FAST_SPEEDS[1]! : speed;
        actions.setSpeed(next);
      }, 'clock-btn', title);
      if (!speed) btn.append(svgIcon('pause'));
      else if (fast) btn.append(svgIcon('fast'));
      else btn.textContent = speed + '×';
      this.speeds.set(speed, btn);
      controls.append(btn);
    }
    speedWrap.append(seasonBox, controls);

    const cam = el('div', 'camera-controls');
    const camButtons: [UiIconId, string, () => void, boolean][] = [
      ['rotL', t('camera.rotateLeft'), () => actions.rotateCamera(-1), true],
      ['rotR', t('camera.rotateRight'), () => actions.rotateCamera(1), true],
      ['plus', t('camera.zoomIn'), () => actions.zoomCamera(0.8), false],
      ['minus', t('camera.zoomOut'), () => actions.zoomCamera(1.25), false],
      ['home', t('camera.reset'), () => actions.resetCamera(), false],
    ];
    for (const [iconId, title, onClick, isRot] of camButtons) {
      const btn = button('', onClick, 'cam-pill-btn', title);
      btn.append(svgIcon(iconId));
      if (isRot) this.rotateButtons.push(btn);
      cam.append(btn);
    }
    this.setCameraRotation(loadCameraMode() !== 'fixed');

    root.append(top, this.banner, speedWrap, cam, this.logBox);
  }

  /** Kamera döndürme düğmeleri yalnızca döndürme açıkken görünür (Ayarlar → Kamera). */
  setCameraRotation(on: boolean): void {
    for (const b of this.rotateButtons) b.hidden = !on;
  }

  /** Kritik uyarı şeridi: ilk kritik uyarı ve toplam sayısı. */
  setAlerts(alerts: readonly Alert[]): void {
    const critical = alerts.filter((a) => a.level === 'critical');
    const first = critical[0];
    this.banner.hidden = !first;
    if (first) this.bannerText.textContent = `${t(first.key, first.params)}${critical.length > 1 ? ` (+${critical.length - 1})` : ''}`;
  }

  /** Yeni oyun / kayıt yüklemede günlüğün yeniden çizilmesi için. */
  reset(): void {
    this.lastLogTick = -1;
    this.lastDateText = '';
  }

  private chip(group: HTMLElement, id: string, iconId: UiIconId, label: string, onClick: () => void): { box: HTMLElement; iconHost: HTMLElement; value: HTMLElement; lastIcon: UiIconId } {
    let c = this.chips.get(id);
    if (!c) {
      const box = button('', onClick, 'chip');
      const iconHost = svgIcon(iconId, 'ui-svg chip-svg');
      const value = el('span', 'chip-value');
      box.title = label;
      box.append(iconHost, value);
      group.append(box);
      c = { box, iconHost, value, lastIcon: iconId };
      this.chips.set(id, c);
    } else if (c.lastIcon !== iconId) {
      // Yüz ikonu mutluluğa göre değişir.
      const next = svgIcon(iconId, 'ui-svg chip-svg');
      c.iconHost.replaceWith(next);
      c.iconHost = next;
      c.lastIcon = iconId;
    }
    return c;
  }

  private updateResources(state: GameState): void {
    const pop = this.chip(this.villagers, 'pop', 'pop', t('hud.population'), () => this.actions.openVillageOverview());
    pop.value.textContent = String(state.citizens.length);

    const food = this.chip(this.supplies, 'food', 'bread', t('hud.food'), () => this.actions.openEconomyStocks('food'));
    food.value.textContent = Math.round(totalFood(state)).toLocaleString('tr-TR');
    const months = foodMonthsLeft(state);
    food.value.classList.toggle('warn', Number.isFinite(months) && months < 1.5);

    const wood = this.chip(this.supplies, 'wood', 'fire', t('hud.firewood'), () => this.actions.openEconomyStocks('materials'));
    wood.value.textContent = Math.round(state.resources.firewood).toLocaleString('tr-TR');
    wood.value.classList.toggle('warn', state.resources.firewood < 15);

    const sick = state.citizens.filter((c) => c.illness).length;
    const mood = averageHappiness(state);
    const happy = this.chip(this.villagers, 'happy', moodIconId(mood), t('hud.happiness'), () => this.actions.openVillageOverview());
    happy.value.textContent = `%${Math.round(mood)}`;
    happy.value.classList.toggle('warn', mood < 40 || sick >= 3);

    const silver = this.chip(this.treasury, 'silver', 'silver', t('res.silver'), () => this.actions.openTrade());
    silver.value.textContent = Math.floor(state.resources.silver).toLocaleString('tr-TR');
    for (const id of ['stone', 'iron'] as const) {
      const item = this.chip(this.supplies, id, id, t('res.' + id), () => this.actions.openEconomyStocks('materials'));
      item.box.classList.add('secondary-stock');
      item.value.textContent = Math.floor(state.resources[id]).toLocaleString('tr-TR');
    }
    const progress = this.chip(this.tier, 'tier', 'progress', t('nav.progress'), () => this.actions.openPanel('progress'));
    progress.value.textContent = t(TIER_KEYS[state.progress.tier]!);

    const m = state.merchant;
    const merchant = this.chip(this.treasury, 'merchant', 'trade', t('nav.trade'), () => this.actions.openTrade());
    merchant.box.hidden = !m;
    if (m) {
      const days = Math.max(0, Math.ceil((m.leavesTick - state.tick) / TICKS_PER_DAY));
      merchant.value.textContent = `${days}g`;
      merchant.value.classList.toggle('warn', m.plague);
    }
  }

  private updateLog(state: GameState): void {
    const last = state.log[state.log.length - 1];
    if (!last || last.tick === this.lastLogTick) return;
    this.lastLogTick = last.tick;
    this.logBox.replaceChildren(
      ...state.log.slice(-4).reverse().map((entry) => {
        const d = dateFromTick(entry.tick);
        const row = el('div', `log-row ${entry.severity}`);
        row.append(
          el('span', 'log-date', `${t(monthDef(d.month).nameKey)} ${d.year}`),
          el('span', '', t(entry.key, entry.params)),
        );
        return row;
      }),
    );
  }

  update(state: GameState, speed: Speed): void {
    this.updateResources(state);
    this.updateLog(state);
    const d = dateFromTick(state.tick);
    const dateText = t('hud.date', { day: d.day + 1, month: t(monthDef(d.month).nameKey) });
    const dateKey = `${d.year}|${dateText}`;
    if (dateKey !== this.lastDateText) {
      this.lastDateText = dateKey;
      this.date.textContent = dateText;
      this.year.textContent = t('hud.year', { year: d.year });
      const season = SEASONS[d.season];
      this.wheel.wrap.title = t(season.nameKey);
      const idx = Math.max(0, SEASON_ORDER.indexOf(d.season as (typeof SEASON_ORDER)[number]));
      const angle = (idx + d.seasonProgress) * 90;
      this.wheel.needle.style.transform = `translate(-50%, -87%) rotate(${angle.toFixed(1)}deg)`;
    }
    if (speed !== this.shownSpeed) {
      this.shownSpeed = speed;
      for (const [rate, btn] of this.speeds) {
        const fast = FAST_SPEEDS.includes(rate);
        const active = fast ? FAST_SPEEDS.includes(speed) : speed === rate;
        btn.setAttribute('aria-pressed', String(active));
        if (fast) btn.replaceChildren(active ? speed + '×' : svgIcon('fast'));
      }
    }
  }
}
