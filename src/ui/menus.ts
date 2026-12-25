import type { Difficulty } from '../data/difficulty';
import { MAP_SIZES, type MapSizeId } from '../data/map';
import { t } from '../i18n';
import { monthDef } from '../sim/calendar';
import type { AudioSettings } from '../audio/engine';
import { CAMERA_MODES, type CameraMode } from '../render/camera-config';
import { DETAIL_KEYS, graphicsDetails, saveDetail, QUALITIES, type Quality } from '../render/quality';
import { AUTO_SLOTS, MANUAL_SLOTS, type SaveMeta, type SlotId } from '../save/storage';
import { button, el } from './dom';
import { svgIcon } from './icons';
import { setTutorialEnabledForNewGames, tutorialEnabledForNewGames } from './tutorial';

const MAP_SIZE_KEY = 'surgun.mapSize';

export function storedMapSize(): MapSizeId {
  return localStorage.getItem(MAP_SIZE_KEY) === 'large' ? 'large' : 'normal';
}

abstract class Overlay {
  protected readonly root = el('div', 'overlay');
  protected readonly card = el('div', 'parchment-card overlay-card');

  constructor(host: HTMLElement) {
    this.root.append(this.card);
    this.root.hidden = true;
    host.append(this.root);
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  close(): void {
    this.root.hidden = true;
  }
}

function modalHead(titleEl: HTMLElement, onClose: () => void): HTMLElement {
  const head = el('div', 'panel-head');
  const wrap = el('span', 'panel-title-wrap');
  wrap.append(svgIcon('star', 'ui-svg inline-svg panel-crest-svg'), titleEl);
  const closeBtn = button('', onClose, 'btn btn-close', t('ui.close'));
  closeBtn.append(svgIcon('close'));
  head.append(wrap, closeBtn);
  return head;
}

function saveLine(meta: SaveMeta): string {
  const s = meta.summary;
  return t('save.summary', {
    year: s.year,
    month: t(monthDef(s.month).nameKey),
    people: s.population,
    difficulty: `difficulty.${s.difficulty}`,
  });
}

function savedAtText(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString('tr-TR')} ${d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}`;
}

function slotName(slot: SlotId): string {
  const n = slot.split('-')[1];
  return slot.startsWith('auto') ? t('save.autoSlot', { n: n ?? '' }) : t('save.manualSlot', { n: n ?? '' });
}

export interface MainMenuActions {
  continueLatest(): void;
  newGame(difficulty: Difficulty, mapSize: MapSizeId): void;
  previewMapSize(mapSize: MapSizeId): void;
  openLoad(): void;
  importFile(file: File): void;
  openSettings(): void;
}

export class MainMenu extends Overlay {
  private readonly continueBtn: HTMLButtonElement;
  private readonly mainButtons = el('div', 'menu-buttons');
  private readonly difficultyBox = el('div', 'menu-buttons');
  private mapSize: MapSizeId = storedMapSize();

  constructor(host: HTMLElement, actions: MainMenuActions) {
    super(host);
    this.root.classList.add('main-menu');
    const front = el('div', 'frontispiece');
    front.append(
      el('h1', 'game-title font-medieval', t('game.title')),
      el('p', 'game-subtitle', t('menu.subtitle')),
    );

    this.continueBtn = button(t('menu.continue'), () => actions.continueLatest(), 'btn btn-lg btn-wide');
    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = '.surgun,.json,application/json,application/gzip';
    fileInput.hidden = true;
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) actions.importFile(file);
      fileInput.value = '';
    });
    this.mainButtons.append(
      this.continueBtn,
      button(t('menu.newGame'), () => this.showDifficulty(true), 'btn btn-lg btn-wide'),
      button(t('menu.load'), () => actions.openLoad(), 'btn btn-lg btn-wide'),
      button(t('menu.importFile'), () => fileInput.click(), 'btn btn-lg btn-wide'),
      button(t('menu.settings'), () => actions.openSettings(), 'btn btn-lg btn-wide'),
      fileInput,
    );

    this.mainButtons.classList.add('title-actions');
    const marks = ['play', 'houseMark', 'saveMark', 'folderMark', 'cogMark'] as const;
    marks.forEach((mark, i) => this.mainButtons.children[i]!.prepend(svgIcon(mark)));
    this.difficultyBox.append(el('div', 'panel-section', t('menu.mapSize')));
    const sizeRow = el('div', 'map-size-row');
    const sizeBtns = (Object.keys(MAP_SIZES) as MapSizeId[]).map((id) => {
      const b = button(
        '',
        () => {
          this.mapSize = id;
          localStorage.setItem(MAP_SIZE_KEY, id);
          paintSize();
          actions.previewMapSize(id);
        },
        'difficulty-card map-size-card',
      );
      b.dataset.size = id;
      b.append(el('strong', '', t(`mapSize.${id}`)), el('span', '', t('mapSize.tiles', { n: MAP_SIZES[id] })));
      return b;
    });
    const paintSize = () => sizeBtns.forEach((b) => b.classList.toggle('active', b.dataset.size === this.mapSize));
    paintSize();
    sizeRow.append(...sizeBtns);
    this.difficultyBox.append(sizeRow);

    this.difficultyBox.append(el('div', 'panel-section', t('menu.chooseDifficulty')));
    for (const d of ['easy', 'normal', 'hard'] as Difficulty[]) {
      const b = button('', () => actions.newGame(d, this.mapSize), 'difficulty-card');
      b.append(el('strong', '', t(`difficulty.${d}`)), el('span', '', t(`difficulty.${d}.desc`)));
      this.difficultyBox.append(b);
    }
    const tutorialBtn = button('', () => {
      setTutorialEnabledForNewGames(!tutorialEnabledForNewGames());
      paintTutorial();
    }, 'btn btn-wide');
    const paintTutorial = () => {
      const on = tutorialEnabledForNewGames();
      tutorialBtn.textContent = t(on ? 'menu.tutorialOn' : 'menu.tutorialOff');
      tutorialBtn.classList.toggle('active', on);
    };
    paintTutorial();
    this.difficultyBox.append(tutorialBtn, button(t('ui.back'), () => this.showDifficulty(false), 'btn'));
    this.card.append(front, this.mainButtons, this.difficultyBox);
    this.showDifficulty(false);
  }

  open(hasSaves: boolean): void {
    this.continueBtn.hidden = !hasSaves;
    this.showDifficulty(false);
    this.root.hidden = false;
  }

  private showDifficulty(show: boolean): void {
    this.mainButtons.hidden = show;
    this.difficultyBox.hidden = !show;
    this.root.classList.toggle('in-difficulty', show);
  }
}

export interface GameMenuActions {
  save(): void;
  load(): void;
  exportFile(): void;
  importFile(file: File): void;
  toggleSteward(): void;
  openSettings(): void;
  restartTutorial(): void;
  mainMenu(): void;
  resume(): void;
  openGuide(): void;
}

export class GameMenu extends Overlay {
  private readonly stewardBtn: HTMLButtonElement;

  constructor(host: HTMLElement, actions: GameMenuActions) {
    super(host);
    this.root.classList.add('game-menu-overlay');
    const fileInput = el('input');
    fileInput.type = 'file';
    fileInput.accept = '.surgun,.json,application/json,application/gzip';
    fileInput.hidden = true;
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) actions.importFile(file);
      fileInput.value = '';
    });
    this.stewardBtn = button('', () => actions.toggleSteward(), 'btn btn-lg btn-wide');
    const head = modalHead(el('span', 'font-medieval', t('ui.menu')), () => actions.resume());

    const savePair = el('div', 'menu-pair');
    savePair.append(
      button(t('menu.save'), () => actions.save(), 'btn btn-lg'),
      button(t('menu.load'), () => actions.load(), 'btn btn-lg'),
    );

    const filePair = el('div', 'menu-pair');
    filePair.append(
      button(t('menu.exportFile'), () => actions.exportFile(), 'btn'),
      button(t('menu.importFile'), () => fileInput.click(), 'btn'),
    );

    const guideBtn = button('', () => actions.openGuide(), 'btn btn-lg icon-label-btn');
    guideBtn.append(svgIcon('book', 'ui-svg inline-svg'), el('span', '', t('menu.guide')));
    const extraPair = el('div', 'menu-pair');
    extraPair.append(guideBtn, button(t('menu.settings'), () => actions.openSettings(), 'btn btn-lg'));

    const bottomPair = el('div', 'menu-pair');
    bottomPair.append(
      button(t('menu.tutorialRestart'), () => actions.restartTutorial(), 'btn'),
      button(t('menu.mainMenu'), () => actions.mainMenu(), 'btn btn-danger'),
    );

    const list = el('div', 'menu-buttons');
    const left = el('div', 'menu-buttons book-index');
    left.append(
      button(t('menu.resume'), () => actions.resume(), 'btn btn-lg btn-wide btn-ok'),
      savePair,
      filePair,
    );
    list.append(
      this.stewardBtn,
      el('p', 'menu-hint', t('menu.stewardHint')),
      extraPair,
      bottomPair,
      fileInput,
    );
    this.card.classList.add('folio');
    this.card.append(head, left, list);
  }

  open(steward: boolean): void {
    this.stewardBtn.textContent = t(steward ? 'menu.stewardOn' : 'menu.stewardOff');
    this.stewardBtn.classList.toggle('active', steward);
    this.root.hidden = false;
  }
}

export interface SettingsActions {
  audio(): AudioSettings;
  setAudio(s: Partial<AudioSettings>): void;
  quality(): Quality;
  setQuality(q: Quality): void;
  refreshGraphics(): void;
  cameraMode(): CameraMode;
  setCameraMode(m: CameraMode): void;
  showFps(): boolean;
  setShowFps(on: boolean): void;
  back(): void;
}

export class SettingsPanel extends Overlay {
  private readonly body = el('div', 'menu-buttons');

  private readonly preferences = el('div', 'menu-buttons book-index');

  constructor(host: HTMLElement, private readonly actions: SettingsActions) {
    super(host);
    this.root.classList.add('top', 'settings-overlay');
    this.card.classList.add('folio');
    this.card.append(modalHead(el('span', 'font-medieval', t('settings.title')), () => actions.back()), this.preferences, this.body);
  }

  open(): void {
    if (this.isOpen) return;
    this.root.hidden = false;
    this.render();
  }

  private render(): void {
    const top = this.body.scrollTop, cardTop = this.card.scrollTop;
    const preferencesTop = this.preferences.scrollTop;
    const a = this.actions.audio();
    let q = this.actions.quality();
    const toggle = (key: string, enabled: boolean, change: (value: boolean) => void) => {
      const row = el('label', 'graphic-switch ledger-switch');
      const input = el('input');
      input.type = 'checkbox';
      input.checked = enabled;
      input.addEventListener('change', () => change(input.checked));
      row.append(t(key), input);
      return row;
    };
    const mute = toggle('settings.audioEnabled', !a.muted, on => this.actions.setAudio({ muted: !on }));
    const qualityRow = el('div', 'chip-row');
    for (const level of QUALITIES) {
      const b = button(t(`settings.quality.${level}`), () => {
        this.actions.setQuality(level);
        q = this.actions.quality();
        QUALITIES.forEach((value, i) => qualityRow.children[i]!.classList.toggle('active', value === q));
        const next = graphicsDetails(q);
        details.querySelectorAll('input').forEach((input, i) => { input.checked = next[DETAIL_KEYS[i]!]; });
      }, 'btn seg');
      b.classList.toggle('active', level === q);
      qualityRow.append(b);
    }
    const details = el('details','graphic-options');
    details.append(el('summary','',t('settings.details')));
    const values = graphicsDetails(q);
    for (const key of DETAIL_KEYS) {
      const row = el('label','graphic-switch');
      const toggle = el('input');
      toggle.type = 'checkbox';
      toggle.checked = values[key];
      toggle.addEventListener('change', () => {
        saveDetail(q,key,toggle.checked);
        this.actions.refreshGraphics();
      });
      row.append(t('settings.detail.'+key),toggle);
      details.append(row);
    }
    details.append(el('p','menu-hint',t('settings.resetDetails')));
    const cameraRow = el('div', 'chip-row');
    for (const mode of CAMERA_MODES) {
      const b = button(t(`settings.camera.${mode}`), () => {
        this.actions.setCameraMode(mode);
        CAMERA_MODES.forEach((value, i) => cameraRow.children[i]!.classList.toggle('active', value === this.actions.cameraMode()));
      }, 'btn seg');
      b.classList.toggle('active', mode === this.actions.cameraMode());
      cameraRow.append(b);
    }
    const audio = el('details', 'graphic-options audio-options');
    audio.append(
      el('summary', '', t('settings.sound')),
      this.slider('settings.music', a.music, (v) => this.actions.setAudio({ music: v })),
      this.slider('settings.sfx', a.sfx, (v) => this.actions.setAudio({ sfx: v })),
      this.slider('settings.ambience', a.ambience, (v) => this.actions.setAudio({ ambience: v })),
      mute,
      el('p', 'menu-hint', t('settings.soundHint')),
    );
    this.preferences.replaceChildren(
      audio,
      el('div', 'panel-section', t('settings.camera')),
      cameraRow,
      el('p', 'menu-hint', t('settings.cameraHint')),
    );
    this.body.replaceChildren(
      el('div', 'panel-section', t('settings.graphics')),
      qualityRow,
      el('p', 'menu-hint', t('settings.qualityHint')),
      details,
      toggle('settings.fps', this.actions.showFps(), on => this.actions.setShowFps(on)),
      button(t('ui.back'), () => this.actions.back(), 'btn btn-lg btn-wide'),
    );
    this.preferences.scrollTop = preferencesTop;
    this.body.scrollTop = top;
    this.card.scrollTop = cardTop;
  }

  private slider(key: string, value: number, onChange: (v: number) => void): HTMLElement {
    const row = el('label', 'setting-slider');
    const out = el('span', 'setting-value', `%${Math.round(value * 100)}`);
    const input = el('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    input.step = '5';
    input.value = String(Math.round(value * 100));
    input.addEventListener('input', () => {
      out.textContent = `%${input.value}`;
      onChange(Number(input.value) / 100);
    });
    const top = el('div', 'setting-top');
    top.append(el('span', '', t(key)), out);
    // Dokunmatik ekranda yerel range, yön belli olmadan basılan değere sıçrar.
    const track = el('div', 'audio-track');
    track.append(input);
    let id = -1, x = 0, y = 0, horizontal = false;
    track.addEventListener('pointerdown', e => {
      if (e.target === input || !e.isPrimary) return;
      id = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      horizontal = false;
      track.setPointerCapture(id);
    });
    track.addEventListener('pointermove', e => {
      if (e.pointerId !== id) return;
      if (!horizontal) {
        const dx = Math.abs(e.clientX - x), dy = Math.abs(e.clientY - y);
        if (Math.max(dx, dy) < 7) return;
        if (dy >= dx) { id = -1; return; }
        horizontal = true;
      }
      const rect = input.getBoundingClientRect();
      const value = Math.max(0, Math.min(100, Math.round(20 * (e.clientX - rect.left) / rect.width) * 5));
      if (Number(input.value) === value) return;
      input.value = String(value);
      input.dispatchEvent(new Event('input'));
    });
    track.addEventListener('lostpointercapture', () => { id = -1; });
    row.append(top, track);
    return row;
  }
}

export interface SavePanelActions {
  saveTo(slot: SlotId): void;
  loadFrom(slot: SlotId): void;
  remove(slot: SlotId): void;
  back(): void;
}

export class SavePanel extends Overlay {
  private readonly title = el('span', 'font-medieval');
  private readonly recent = el('div', 'book-index recent-saves');
  private readonly list = el('div', 'save-list');
  private armed: string | null = null;

  constructor(host: HTMLElement, private readonly actions: SavePanelActions) {
    super(host);
    this.root.classList.add('top', 'save-overlay');
    this.card.classList.add('folio');
    this.card.append(modalHead(this.title, () => actions.back()), this.recent, this.list);
  }

  open(mode: 'save' | 'load', saves: SaveMeta[]): void {
    this.armed = null;
    this.title.textContent = t(mode === 'save' ? 'menu.save' : 'menu.load');
    this.render(mode, saves);
    this.root.hidden = false;
  }

  private render(mode: 'save' | 'load', saves: SaveMeta[]): void {
    this.recent.replaceChildren();
    this.list.replaceChildren();
    const ordered = [...saves].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt));
    const auto = ordered.find(s => AUTO_SLOTS.some(id => id === s.slot));
    const manual = ordered.find(s => MANUAL_SLOTS.some(id => id === s.slot));
    const slots: SlotId[] = mode === 'save' ? [...MANUAL_SLOTS] : ordered.map(s => s.slot);
    const bySlot = new Map(saves.map((s) => [s.slot, s]));
    if (mode === 'load' && saves.length === 0) {
      this.list.append(el('p', 'menu-hint', t('save.none')));
      return;
    }
    for (const slot of slots) {
      const meta = bySlot.get(slot);
      if (mode === 'load' && !meta) continue;
      const row = el('div', 'save-row');
      const thumb = el('div', 'save-thumb');
      if (meta?.thumbnail) thumb.style.backgroundImage = `url(${meta.thumbnail})`;
      const info = el('div', 'save-info');
      info.append(el('strong', '', meta ? meta.name : slotName(slot)));
      info.append(el('span', '', meta ? saveLine(meta) : t('save.empty')));
      if (meta) info.append(el('span', 'save-date', `${slotName(slot)} · ${savedAtText(meta.savedAt)}`));
      const buttons = el('div', 'save-buttons');
      const key = `${mode}:${slot}`;
      if (mode === 'save') {
        const overwrite = !!meta && this.armed !== key;
        buttons.append(
          button(overwrite ? t('save.overwrite') : t('save.saveHere'), () => {
            if (overwrite) {
              this.armed = key;
              this.render(mode, saves);
            } else this.actions.saveTo(slot);
          }, 'btn'),
        );
      } else {
        buttons.append(button(t('save.loadThis'), () => this.actions.loadFrom(slot), 'btn'));
        const delKey = `del:${slot}`;
        const delBtn = button(this.armed === delKey ? t('save.deleteConfirm') : '', () => {
          if (this.armed === delKey) this.actions.remove(slot);
          else {
            this.armed = delKey;
            this.render(mode, saves);
          }
        }, 'btn btn-danger icon-btn', t('save.delete'));
        if (this.armed !== delKey) delBtn.append(svgIcon('trash', 'ui-svg inline-svg'));
        buttons.append(delBtn);
      }
      row.append(thumb, info, buttons);
      if (mode === 'load' && meta && (meta === manual || meta === auto)) {
        this.recent.append(el('div', 'panel-section', t(meta === auto ? 'save.latestAuto' : 'save.latestManual')), row);
      } else if (mode === 'save' && slot === MANUAL_SLOTS[0]) {
        this.recent.append(row);
      } else {
        if (mode === 'load' && !this.list.childElementCount) this.list.append(el('div', 'panel-section', t('save.archive')));
        this.list.append(row);
      }
    }
  }
}
