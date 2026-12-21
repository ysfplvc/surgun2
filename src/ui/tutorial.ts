import type { BuildingType } from '../data/buildings';
import { t } from '../i18n';
import type { GameState } from '../sim/state';
import { button, el } from './dom';
import { svgIcon } from './icons';
import type { PanelId } from './panel';

/**
 * Öğretici rehber (M8, GDD 18.1): yeni oyunda köşede beliren kısa adımlar.
 * Adımlar durumdan kendiliğinden tamamlanır (ör. "bir ev kur"); bilgi adımları "Tamam" ile geçer.
 * Rehber yalnızca arayüzdür: oyun durumunu değiştirmez ve kayda girmez. Hangi adımda
 * kalındığı tarayıcıda köy tohumuna göre saklanır.
 */

interface StepContext {
  /** Bu oyunda açılmış paneller. */
  opened: ReadonlySet<PanelId>;
}

interface Step {
  id: string;
  /** Parlatılacak alt menü düğmesi. */
  nav?: PanelId;
  /** Yoksa bilgi adımıdır: "Tamam" ile geçilir. */
  done?(state: GameState, ctx: StepContext): boolean;
}

const has = (state: GameState, type: BuildingType, complete = false): boolean =>
  state.buildings.some((b) => b.type === type && (!complete || b.complete));

const STEPS: readonly Step[] = [
  { id: 'welcome' },
  { id: 'camera' },
  { id: 'resources' },
  { id: 'house', nav: 'build', done: (s) => has(s, 'house') },
  { id: 'houseDone', nav: 'jobs', done: (s) => has(s, 'house', true) },
  { id: 'firewood', nav: 'build', done: (s) => has(s, 'firewood_splitter') },
  { id: 'field', nav: 'build', done: (s) => has(s, 'field') },
  { id: 'farmers', nav: 'jobs', done: (s) => s.buildings.some((b) => b.type === 'field' && b.complete && b.desiredWorkers > 0) },
  { id: 'granary', nav: 'build', done: (s) => has(s, 'granary') },
  { id: 'carry' },
  { id: 'economy', nav: 'economy', done: (_s, c) => c.opened.has('economy') },
  { id: 'winter', nav: 'alerts' },
  { id: 'progress', nav: 'progress', done: (_s, c) => c.opened.has('progress') },
  { id: 'done' },
];

const KEY = 'surgun.tutorial';
const PREF_KEY = 'surgun.tutorialEnabled';
/** Kayıtlı en fazla köy sayısı (eski köyler silinir). */
const MAX_ENTRIES = 12;
/** Kapalı. */
const OFF = -1;

type Progress = Record<string, number>;

/** Harfle başlayan anahtar: sayısal anahtarlar eklenme sırasını korumaz (eski köyleri silerken gerekli). */
const keyOf = (seed: number): string => `s${seed}`;

function loadProgress(): Progress {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Progress;
  } catch {
    return {};
  }
}

export function tutorialEnabledForNewGames(): boolean {
  return localStorage.getItem(PREF_KEY) !== '0';
}

export function setTutorialEnabledForNewGames(on: boolean): void {
  localStorage.setItem(PREF_KEY, on ? '1' : '0');
}

export interface TutorialActions {
  /** Alt menüde bir düğmeyi parlatır (null: hiçbiri). */
  hint(panel: PanelId | null): void;
}

export class Tutorial {
  private readonly box = el('div', 'parchment-card tutorial-card');
  private readonly counter = el('span', 'tutorial-step');
  private readonly title = el('strong', 'tutorial-title font-medieval');
  private readonly text = el('p', 'tutorial-text');
  private readonly okBtn: HTMLButtonElement;
  private seed = 0;
  private step = OFF;
  private hidden = false;
  private readonly opened = new Set<PanelId>();
  private shownStep = -2;

  constructor(root: HTMLElement, private readonly actions: TutorialActions) {
    this.okBtn = button(t('tutorial.ok'), () => this.advance(), 'btn btn-ok');
    const close = button('', () => this.stop(), 'btn tutorial-close', t('tutorial.close'));
    close.append(svgIcon('close'));

    const head = el('div', 'tutorial-head');
    const stepWrap = el('span', 'panel-title-wrap');
    stepWrap.append(el('span', 'panel-crest', '✦'), this.counter);
    head.append(stepWrap, close);

    const body = el('div', 'tutorial-body');
    const foot = el('div', 'tutorial-foot');
    foot.append(this.okBtn);
    body.append(this.title, this.text, foot);

    this.box.append(head, body);
    this.box.hidden = true;
    root.append(this.box);
  }

  /** Yeni oyun (fresh = true) veya kayıt yükleme. */
  begin(state: GameState, fresh: boolean): void {
    this.seed = state.seed;
    this.opened.clear();
    const saved = loadProgress()[keyOf(state.seed)];
    if (saved !== undefined && !fresh) this.step = saved;
    else this.step = fresh && tutorialEnabledForNewGames() ? 0 : OFF;
    this.save();
    this.shownStep = -2;
  }

  /** Rehberi bu köy için baştan başlatır (oyun menüsünden). */
  restart(): void {
    this.step = 0;
    this.save();
    this.shownStep = -2;
  }

  get active(): boolean {
    return this.step !== OFF;
  }

  /** Yerleştirme sırasında veya menülerde gizlenir. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
  }

  notePanel(panel: PanelId | null): void {
    if (panel) this.opened.add(panel);
  }

  update(state: GameState): void {
    if (this.step !== OFF) {
      // Tamamlanan adımları geç (birkaçı aynı anda tamamlanmış olabilir).
      const before = this.step;
      let s = STEPS[this.step];
      while (s?.done?.(state, { opened: this.opened })) {
        this.step++;
        s = STEPS[this.step];
      }
      if (!s) this.step = OFF;
      if (this.step !== before) this.save();
    }
    this.box.hidden = this.step === OFF || this.hidden;
    document.body.classList.toggle('tutorial-on', !this.box.hidden);
    if (this.step === this.shownStep) return;
    this.shownStep = this.step;
    const step = STEPS[this.step];
    this.actions.hint(step?.nav ?? null);
    if (!step) return;
    this.counter.textContent = t('tutorial.counter', { n: this.step + 1, total: STEPS.length });
    this.title.textContent = t(`tutorial.${step.id}.title`);
    this.text.textContent = t(`tutorial.${step.id}.text`);
    this.okBtn.hidden = !!step.done;
    this.okBtn.textContent = t(step.id === 'done' ? 'tutorial.finish' : 'tutorial.ok');
  }

  private advance(): void {
    if (this.step === OFF) return;
    this.step = this.step + 1 >= STEPS.length ? OFF : this.step + 1;
    this.save();
  }

  private stop(): void {
    this.step = OFF;
    this.save();
  }

  private save(): void {
    if (!this.seed) return;
    const all = loadProgress();
    const key = keyOf(this.seed);
    delete all[key];
    all[key] = this.step;
    const keys = Object.keys(all);
    for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) delete all[k];
    localStorage.setItem(KEY, JSON.stringify(all));
  }
}