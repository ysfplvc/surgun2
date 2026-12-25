import { runBot } from './ai/bots';
import { BUILDINGS, type BuildingType } from './data/buildings';
import { ORDER_MAX_SIDE } from './data/wild';
import { FIELD_TILES_PER_WORKER, FORESTER_RADIUS, WOODCUTTER_RADIUS } from './data/economy';
import { fieldPaintPlan } from './sim/fields';
import { mapSize } from './sim/map';
import type { MaterialId } from './data/resources';
import { playbackRate, TICKS_PER_DAY, TICKS_PER_MONTH } from './data/calendar';
import type { Difficulty } from './data/difficulty';
import { MAP_SIZES, type MapSizeId } from './data/map';
import { t } from './i18n';
import { GameRenderer } from './render/renderer';
import { saveCameraMode } from './render/camera-config';
import { QUALITIES, qualityChosen, saveQuality, type Quality } from './render/quality';
import { GameAudio } from './audio/game-audio';
import {
  deleteSlot,
  exportToFile,
  importFromFile,
  listSaves,
  loadFromSlot,
  nextAutoSlot,
  saveToSlot,
  type SlotId,
} from './save/storage';
import { dateFromTick, monthDef } from './sim/calendar';
import {
  buildRoad,
  canAfford,
  demolishBuilding,
  paintField,
  placeBuilding,
  removeRoad,
  addGatherOrder,
  cancelGatherOrders,
  resolveDecision,
  deliverToLord,
  spendFavor,
  unlockTech,
  upgradeBuilding,
  setPastureAnimal,
  setFieldCrop,
  setJobWorkers,
  setWorkers,
  assignCitizen,
  releaseCitizen,
  tradeWithMerchant,
} from './sim/commands';
import { activeAlerts, type Alert } from './sim/forecast';
import type { Site } from './sim/entities';
import { buildingAt, buildingRect, footprintOf, maxWorkersOf, placementProblem, snapMine, type Rect } from './sim/placement';
import { findBuilding, findCitizen } from './sim/queries';
import { agentActivity, haulerArea } from './sim/systems/agents';
import { commuteRoutes } from './sim/systems/logistics';
import { HAULER } from './data/agents';
import { planRoad, roadLine } from './sim/roads';
import { createInitialState, FixedStepClock, runTicks } from './sim/simulation';
import type { GameState, Speed } from './sim/state';
import { AlertsPanel } from './ui/alerts-panel';
import { EconomyPanel } from './ui/economy-panel';
import { JobsPanel } from './ui/jobs-panel';
import { NavBar, PANEL_SHORTCUTS } from './ui/nav-bar';
import type { Panel, PanelId } from './ui/panel';
import { VillagePanel } from './ui/village-panel';
import { GuidePanel } from './ui/guide-panel';
import type { AnimalBundle, Bundle } from './sim/trade';
import { TradePanel } from './ui/trade-panel';
import { ProgressPanel } from './ui/progress-panel';
import { FestivalNotice } from './ui/festival-notice';
import { DecisionDialog } from './ui/decision-dialog';
import { BuildingCard } from './ui/building-card';
import { BUILDING_ICONS, BuildMenu, costText, materialsText, PlacementBar } from './ui/build-menu';
import { toast } from './ui/dom';
import { Hud } from './ui/hud';
import { FollowPill } from './ui/follow-pill';
import { Tutorial } from './ui/tutorial';
import { PerfMonitor } from './ui/perf-monitor';
import { GameMenu, MainMenu, SavePanel, SettingsPanel, storedMapSize } from './ui/menus';

const STEWARD_KEY = 'surgun.steward';
const AUTO_PAUSE_KEY = 'surgun.autoPause';
const AUTO_ACCEPT_KEY = 'surgun.autoAcceptMigrants';
/** Bu genişliğin altında telefon düzeni: paneller alttan açılır, aynı anda tek şey görünür. */
const MOBILE_QUERY = window.matchMedia('(max-width: 899px)');

type Tile = { x: number; y: number };

/**
 * Yerleştirme modları:
 *  - building: tek dokunuşla yer seç, döndür, onayla.
 *  - field: iki dokunuşla tarlanın köşeleri (4–12 karo kenar).
 *  - road: iki dokunuşla yolun başı ve sonu; onaydan sonra çizgi sondan devam eder.
 *  - order: iki dokunuşla topla / kes alanının (ya da kaldırılacak emirlerin) köşeleri (M10).
 */
type Placing =
  | { kind: 'building'; type: BuildingType; site: Site }
  | { kind: 'field'; a: Tile | null; b: Tile | null; remove: boolean }
  | { kind: 'road'; remove: boolean; a: Tile | null; b: Tile | null }
  | { kind: 'order'; mode: 'gather' | 'clear' | 'remove'; a: Tile | null; b: Tile | null };

/**
 * Oyun oturumu: simülasyon, görselleştirme, arayüz ve kayıt katmanlarını bir araya getirir.
 * Durumu yalnızca komutlarla (sim/commands) değiştirir.
 */
/** Haritada çalışma dairesi gösterilen binalar: depolar (depocu), oduncu ve ormancı. */
function areaRadius(type: BuildingType): number {
  const job = BUILDINGS[type].job;
  if (job === 'hauler') return HAULER.radius;
  if (type === 'forester_lodge') return FORESTER_RADIUS;
  if (type === 'woodcutter_camp') return WOODCUTTER_RADIUS;
  return 0;
}

export class App {
  private state: GameState;
  /** Ana menü açıkken arkada görünen, oynanmayan köy. */
  private playing = false;
  private readonly clock = new FixedStepClock();
  private speed: Speed = 1;
  private steward = localStorage.getItem(STEWARD_KEY) === '1';
  private lastStewardMonth = -1;
  private lastSeasonKey = -1;
  private placing: Placing | null = null;
  private routesKey = '';
  private areaKey = '';
  private savePanelFrom: 'main' | 'game' = 'game';
  private autoPause = localStorage.getItem(AUTO_PAUSE_KEY) !== '0';
  private autoAccept = localStorage.getItem(AUTO_ACCEPT_KEY) === '1';
  private openPanelId: PanelId | null = null;
  private alerts: Alert[] = [];
  private alertDay = -1;

  private readonly renderer: GameRenderer;
  private readonly audio = new GameAudio();
  private readonly hud: Hud;
  private readonly buildMenu: BuildMenu;
  private readonly nav: NavBar;
  private readonly panels: Record<PanelId, Panel>;
  private readonly villagePanel: VillagePanel;
  private readonly guidePanel: GuidePanel;
  private readonly alertsPanel: AlertsPanel;
  private readonly economyPanel: EconomyPanel;
  private readonly placementBar: PlacementBar;
  private readonly card: BuildingCard;
  private readonly mainMenu: MainMenu;
  private readonly gameMenu: GameMenu;
  private readonly savePanel: SavePanel;
  private readonly settingsPanel: SettingsPanel;
  private readonly tutorial: Tutorial;
  private readonly perf: PerfMonitor;
  private readonly festivalNotice: FestivalNotice;
  private readonly decisionDialog: DecisionDialog;
  private readonly followPill: FollowPill;
  /** Kameranın izlediği köylü. */
  private followId: number | null = null;

  constructor(canvasHost: HTMLElement, uiRoot: HTMLElement) {
    this.state = createInitialState(randomSeed(), 'normal', MAP_SIZES[storedMapSize()]);
    this.renderer = new GameRenderer(canvasHost);
    this.renderer.setWorld(this.state);
    this.renderer.isoCamera.onTap = (x, y) => this.onTap(x, y);
    this.renderer.isoCamera.onUserPan = () => this.stopFollow();
    this.followPill = new FollowPill(uiRoot, () => this.stopFollow());

    this.hud = new Hud(uiRoot, {
      setSpeed: (s) => (this.speed = s),
      rotateCamera: (dir) => this.renderer.isoCamera.rotate(dir),
      zoomCamera: (factor) => this.renderer.isoCamera.zoomBy(factor),
      resetCamera: () => this.renderer.isoCamera.reset(),
      openPanel: (id) => this.openPanel(id),
      openVillageOverview: () => {
        this.openPanel('village');
        this.villagePanel.showTab('overview');
      },
      openEconomyStocks: (group) => {
        this.openPanel('economy');
        this.economyPanel.showStocks(group);
      },
      openTrade: () => this.openTradeTab(),
      openAlerts: () => {
        this.openPanel('alerts');
        this.alertsPanel.showTab('active');
      },
    });
    this.buildMenu = new BuildMenu(uiRoot, {
      startPlacing: (type) => this.startPlacing(type),
      startRoad: (remove) => this.startRoad(remove),
      startOrder: (mode) => this.startOrder(mode),
      close: () => this.openPanel(null),
    });
    const close = () => this.openPanel(null);
    this.villagePanel = new VillagePanel(uiRoot, {
      drawPortrait: (citizen, canvas) => this.renderer.drawPortrait(this.state, citizen, canvas),
      focusTile: (x, y) => {
        this.renderer.focusTile(x, y);
        if (MOBILE_QUERY.matches) this.openPanel(null);
      },
      activity: (id) => this.citizenActivity(id),
      selectCitizen: (id) => this.renderer.selectCitizen(id ?? this.followId),
      follow: (id) => this.startFollow(id),
      showBuilding: (id) => {
        const b = findBuilding(this.state, id);
        if (!b) return;
        this.renderer.focusTile(b.x + Math.floor(b.w / 2), b.y + Math.floor(b.h / 2));
        if (MOBILE_QUERY.matches) this.openPanel(null);
        this.selectBuilding(id);
      },
      close,
    });
    this.festivalNotice = new FestivalNotice(uiRoot, close, (id, choice) => {
      const result = resolveDecision(this.state, id, choice);
      if (!result.ok) toast(t(result.reason), 'error');
      this.updateDecisions();
    });
    this.alertsPanel = new AlertsPanel(uiRoot, {
      festivalEntry: this.festivalNotice.entry,
      toggleAutoPause: () => {
        this.autoPause = !this.autoPause;
        localStorage.setItem(AUTO_PAUSE_KEY, this.autoPause ? '1' : '0');
      },
      autoPause: () => this.autoPause,
      close,
    });
    this.guidePanel = new GuidePanel(uiRoot, { close });
    const doTrade = (give: Bundle, take: Bundle, animals: AnimalBundle): boolean => {
      const r = tradeWithMerchant(this.state, give, take, animals);
      toast(t(r.ok ? 'trade.done' : r.reason), r.ok ? 'info' : 'error');
      return r.ok;
    };
    this.economyPanel = new EconomyPanel(uiRoot, {
      close,
      openBuildingGuide: (type) => {
        this.openPanel('guide');
        this.guidePanel.showBuilding(type);
      },
      trade: doTrade,
    });
    this.panels = {
      guide: this.guidePanel,
      build: this.buildMenu,
      jobs: new JobsPanel(uiRoot, {
        setJobWorkers: (type, n) => setJobWorkers(this.state, type, n),
        showBuilding: (id) => {
          const b = findBuilding(this.state, id);
          if (!b) return;
          this.openPanel(null);
          this.renderer.focusTile(b.x + Math.floor(b.w / 2), b.y + Math.floor(b.h / 2));
          this.selectBuilding(id);
        },
        close,
      }),
      village: this.villagePanel,
      economy: this.economyPanel,
      alerts: this.alertsPanel,
      progress: new ProgressPanel(uiRoot, {
        unlockTech: (id) => {
          const r = unlockTech(this.state, id);
          toast(t(r.ok ? 'progress.unlocked' : r.reason), r.ok ? 'info' : 'error');
          this.panels.progress.invalidate();
        },
        deliver: () => {
          const r = deliverToLord(this.state);
          if (!r.ok) toast(t(r.reason), 'error');
          this.panels.progress.invalidate();
        },
        spendFavor: (id) => {
          const r = spendFavor(this.state, id);
          toast(t(r.ok ? 'favor.done' : r.reason), r.ok ? 'info' : 'error');
          this.panels.progress.invalidate();
        },
        close,
      }),
      trade: new TradePanel(uiRoot, { trade: doTrade, close }),
    };
    this.nav = new NavBar(uiRoot, {
      toggle: (id) => this.openPanel(this.openPanelId === id ? null : id),
      openMenu: () => this.openGameMenu(),
    });
    this.placementBar = new PlacementBar(uiRoot, {
      toggleErase: () => {
        if (this.placing?.kind !== 'field') return;
        this.placing.remove = !this.placing.remove;
        this.placing.a = null;
        this.placing.b = null;
      },
      rotate: () => this.rotatePlacement(),
      confirm: () => this.confirmPlacement(),
      cancel: () => this.stopPlacing(),
    });
    this.card = new BuildingCard(uiRoot, {
      setWorkers: (id, n) => setWorkers(this.state, id, n),
      setCrop: (id, crop) => {
        const r = setFieldCrop(this.state, id, crop);
        if (!r.ok) toast(t(r.reason), 'error');
      },
      demolish: (id) => {
        const r = demolishBuilding(this.state, id);
        if (!r.ok) toast(t(r.reason), 'error');
        this.selectBuilding(null);
      },
      openTrade: () => this.openTradeTab(),
      upgrade: (id) => {
        const r = upgradeBuilding(this.state, id);
        toast(t(r.ok ? 'card.upgradeStarted' : r.reason), r.ok ? 'info' : 'error');
      },
      setAnimal: (id, kind) => {
        const r = setPastureAnimal(this.state, id, kind);
        if (!r.ok) toast(t(r.reason), 'error');
      },
      showCitizen: (id) => {
        this.openPanel('village');
        this.villagePanel.showCitizen(id);
      },
      assignCitizen: (cid, bid) => {
        const r = assignCitizen(this.state, cid, bid);
        if (!r.ok) toast(t(r.reason), 'error');
      },
      releaseCitizen: (cid) => {
        const r = releaseCitizen(this.state, cid);
        if (!r.ok) toast(t(r.reason), 'error');
      },
      openGuide: (type) => {
        this.openPanel('guide');
        this.guidePanel.showBuilding(type);
      },
      focusBuilding: (id) => {
        const b = findBuilding(this.state, id);
        if (!b) return;
        this.renderer.focusTile(b.x + Math.floor(b.w / 2), b.y + Math.floor(b.h / 2));
        this.selectBuilding(id);
      },
      close: () => this.selectBuilding(null),
    });
    this.mainMenu = new MainMenu(uiRoot, {
      continueLatest: () => void this.continueLatest(),
      newGame: (d, size) => this.newGame(d, size),
      previewMapSize: (size) => this.previewMapSize(size),
      openLoad: () => void this.openSavePanel('load', 'main'),
      importFile: (f) => void this.importFile(f),
      openSettings: () => this.settingsPanel.open(),
    });
    this.gameMenu = new GameMenu(uiRoot, {
      resume: () => this.gameMenu.close(),
      save: () => void this.openSavePanel('save', 'game'),
      load: () => void this.openSavePanel('load', 'game'),
      exportFile: () => void exportToFile(this.state).catch((e: unknown) => toast(errorText(e), 'error')),
      importFile: (f) => void this.importFile(f),
      toggleSteward: () => {
        this.steward = !this.steward;
        localStorage.setItem(STEWARD_KEY, this.steward ? '1' : '0');
        this.gameMenu.open(this.steward);
      },
      openSettings: () => this.settingsPanel.open(),
      openGuide: () => {
        this.gameMenu.close();
        this.openPanel('guide');
      },
      restartTutorial: () => {
        this.tutorial.restart();
        this.gameMenu.close();
      },
      mainMenu: () => void this.showMainMenu(),
    });
    this.settingsPanel = new SettingsPanel(uiRoot, {
      audio: () => this.audio.engine.settings,
      setAudio: (s) => this.audio.engine.setSettings(s),
      quality: () => this.renderer.currentQuality,
      setQuality: (q: Quality) => {
        saveQuality(q);
        this.renderer.setQuality(q);
      },
      refreshGraphics: () => this.renderer.setQuality(this.renderer.currentQuality),
      cameraMode: () => this.renderer.isoCamera.cameraMode,
      setCameraMode: (mode) => {
        this.renderer.isoCamera.setMode(mode);
        saveCameraMode(mode);
        this.hud.setCameraRotation(mode !== 'fixed');
      },
      showFps: () => this.perf.showing,
      setShowFps: (on) => this.perf.setShowing(on),
      back: () => this.settingsPanel.close(),
    });
    this.savePanel = new SavePanel(uiRoot, {
      saveTo: (slot) => void this.saveTo(slot),
      loadFrom: (slot) => void this.loadFrom(slot),
      remove: (slot) => void this.removeSave(slot),
      back: () => this.closeSavePanel(),
    });

    this.decisionDialog = new DecisionDialog(uiRoot, {
      resolve: (id, choice) => {
        const r = resolveDecision(this.state, id, choice);
        if (!r.ok) toast(t(r.reason), 'error');
        else this.decisionDialog.close();
      },
      autoAccept: () => this.autoAccept,
      setAutoAccept: (on) => {
        this.autoAccept = on;
        localStorage.setItem(AUTO_ACCEPT_KEY, on ? '1' : '0');
      },
    });

    this.tutorial = new Tutorial(uiRoot, { hint: (p) => this.nav.setHint(p) });
    this.perf = new PerfMonitor(uiRoot, () => this.lowerQuality());

    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  start(): void {
    void this.showMainMenu();
    let last = performance.now();
    const frame = (now: number) => {
      const raw = (now - last) / 1000;
      last = now;
      this.perf.frame(raw, this.playing && this.effectiveSpeed > 0);
      this.frame(Math.min(0.25, raw));
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  /** Menüler açıkken oyun durur. */
  private openTradeTab(): void {
    this.openPanel('economy');
    this.economyPanel.showTab('trade');
  }

  private get effectiveSpeed(): Speed {
    if (!this.playing || this.gameMenu.isOpen || this.savePanel.isOpen || this.settingsPanel.isOpen || this.decisionDialog.isOpen) return 0;
    // Takas ekranı açıkken oyun durur (tüccar takas sırasında gitmesin).
    if ((this.openPanelId === 'trade' || this.economyPanel.isTradeOpen) && this.state.merchant) return 0;
    return this.speed;
  }

  private frame(dt: number): void {
    const speed = this.effectiveSpeed;
    const rate = playbackRate(speed);
    if (speed > 0) {
      this.runSteward();
      this.clock.update(this.state, dt, rate);
      this.checkAutosave();
    }
    if (this.placing) this.updatePlacement();
    if (this.followId !== null) this.updateFollow(dt);
    this.renderer.render(this.state, dt, rate);
    this.updateAudio(speed);
    if (this.playing) {
      this.hud.update(this.state, this.speed);
      this.card.update(this.state);
      this.updateOverlay();
      this.updateAlerts();
      this.updateDecisions();
      if (this.openPanelId) this.panels[this.openPanelId].update(this.state);
      this.tutorial.setHidden(this.placing !== null || (MOBILE_QUERY.matches && this.card.selected !== null));
      this.tutorial.update(this.state);
    }
  }

/** Oyun uzun süre yavaşsa (ve oyuncu kaliteyi kendisi seçmediyse) kaliteyi bir kademe düşürür. */
  private lowerQuality(): void {
    if (qualityChosen()) return;
    const i = QUALITIES.indexOf(this.renderer.currentQuality);
    if (i <= 0) return;
    const q = QUALITIES[i - 1]!;
    this.renderer.setQuality(q);
    toast(t('perf.lowered', { quality: t(`settings.quality.${q}`) }));
  }

  private updateAudio(speed: Speed): void {
    const c = this.renderer.centerTile();
    const right = this.renderer.cameraRight();
    this.audio.update(this.state, {
      focusX: c.x,
      focusY: c.y,
      zoom: this.renderer.isoCamera.zoomHeight,
      rightX: right.x,
      rightZ: right.z,
      weather: this.renderer.weather,
      speed,
    });
  }

  // ---------- Oturum ----------

  private beginSession(state: GameState, fresh = false): void {
    this.state = state;
    this.playing = true;
    this.lastStewardMonth = Math.floor(state.tick / TICKS_PER_MONTH);
    this.lastSeasonKey = seasonKey(state);
    this.stopPlacing();
    this.selectBuilding(null);
    this.stopFollow();
    this.renderer.setWorld(state);
    this.audio.reset(state);
    this.tutorial.begin(state, fresh);
    this.hud.reset();
    this.openPanel(null);
    this.nav.setVisible(true);
    // Yüklenen köyde zaten olan uyarılar oyunu durdurmasın.
    this.alertDay = -1;
    this.alerts = [];
    this.festivalNotice.close();
    this.updateAlerts(true);
    this.mainMenu.close();
    this.gameMenu.close();
    this.savePanel.close();
    this.settingsPanel.close();
    this.decisionDialog.close();
    document.body.classList.remove('in-menu');
  }

  private newGame(difficulty: Difficulty, size: MapSizeId): void {
    // Ana menünün arkasında görünen vadi, yeni oyunun haritası olur.
    this.beginSession(createInitialState(this.state.seed, difficulty, MAP_SIZES[size]), true);
    this.speed = 1;
  }

  /** Ana menüde harita boyutu değişince arkadaki vadiyi o boyutta yeniden üretir. */
  private previewMapSize(size: MapSizeId): void {
    if (this.playing) return;
    this.state = createInitialState(this.state.seed, 'normal', MAP_SIZES[size]);
    this.renderer.setWorld(this.state);
  }

  private async showMainMenu(): Promise<void> {
    if (this.playing) {
      // Ana menüye dönmeden önce kaybolmasın.
      await this.autosave();
    }
    this.playing = false;
    this.stopPlacing();
    this.selectBuilding(null);
    this.openPanel(null);
    this.nav.setVisible(false);
    this.gameMenu.close();
    this.savePanel.close();
    this.decisionDialog.close();
    this.festivalNotice.close();
    this.state = createInitialState(randomSeed(), 'normal', MAP_SIZES[storedMapSize()]);
    this.renderer.setWorld(this.state);
    document.body.classList.add('in-menu');
    const saves = await listSaves().catch(() => []);
    this.mainMenu.open(saves.length > 0);
  }

  private async continueLatest(): Promise<void> {
    const saves = await listSaves();
    const latest = saves[0];
    if (latest) await this.loadFrom(latest.slot);
  }

  private runSteward(): void {
    if (!this.steward) return;
    const month = Math.floor(this.state.tick / TICKS_PER_MONTH);
    if (month !== this.lastStewardMonth) {
      this.lastStewardMonth = month;
      runBot(this.state, 'reasonable', { manualFestivals: true });
    }
  }

  // ---------- Kayıt ----------

  private defaultSaveName(): string {
    const d = dateFromTick(this.state.tick);
    return t('save.defaultName', { year: d.year, month: t(monthDef(d.month).nameKey), people: this.state.citizens.length });
  }

  private checkAutosave(): void {
    const key = seasonKey(this.state);
    if (key !== this.lastSeasonKey) {
      this.lastSeasonKey = key;
      void this.autosave();
    }
  }

  private async autosave(): Promise<void> {
    try {
      const slot = await nextAutoSlot();
      await saveToSlot(slot, this.defaultSaveName(), this.state, this.renderer.thumbnail(this.state));
    } catch (e) {
      toast(t('save.autoFailed', { error: errorText(e) }), 'error');
    }
  }

  private async openSavePanel(mode: 'save' | 'load', from: 'main' | 'game'): Promise<void> {
    this.savePanelFrom = from;
    this.gameMenu.close();
    if (from === 'main') this.mainMenu.close();
    const saves = await listSaves().catch((e: unknown) => {
      toast(errorText(e), 'error');
      return [];
    });
    this.savePanel.open(mode, saves);
  }

  private closeSavePanel(): void {
    this.savePanel.close();
    if (this.savePanelFrom === 'main' && !this.playing) void this.showMainMenu();
    else this.gameMenu.open(this.steward);
  }

  private async saveTo(slot: SlotId): Promise<void> {
    try {
      this.savePanel.close();
      await saveToSlot(slot, this.defaultSaveName(), this.state, this.renderer.thumbnail(this.state));
      toast(t('save.saved'));
    } catch (e) {
      toast(errorText(e), 'error');
    }
  }

  private async loadFrom(slot: SlotId): Promise<void> {
    try {
      this.beginSession(await loadFromSlot(slot));
      toast(t('save.loaded'));
    } catch (e) {
      toast(errorText(e), 'error');
    }
  }

  private async removeSave(slot: SlotId): Promise<void> {
    await deleteSlot(slot);
    this.savePanel.open('load', await listSaves());
  }

  private async importFile(file: File): Promise<void> {
    try {
      this.beginSession(await importFromFile(file));
      toast(t('save.loaded'));
    } catch (e) {
      toast(errorText(e), 'error');
    }
  }

  private openGameMenu(): void {
    this.stopPlacing();
    this.openPanel(null);
    this.gameMenu.open(this.steward);
  }

  // ---------- Paneller ve uyarılar ----------

  /** Tek panel açık kalır. Telefonda panel açılınca bina kartı kapanır. */
  private openPanel(id: PanelId | null): void {
    if (!this.playing) id = null;
    if (id && this.placing) this.stopPlacing();
    this.openPanelId = id;
    this.tutorial?.notePanel(id);
    for (const [pid, panel] of Object.entries(this.panels) as [PanelId, Panel][]) panel.setOpen(pid === id);
    this.nav.setActive(id);
    document.body.classList.toggle('panel-open', id !== null);
    if (id && MOBILE_QUERY.matches) this.selectBuilding(null);
  }

  /**
   * Uyarılar günde bir hesaplanır. Yeni bir kritik uyarı çıkarsa ve ayar
   * açıksa oyun duraklar (GDD 18).
   */
  private updateAlerts(initial = false): void {
    const day = Math.floor(this.state.tick / TICKS_PER_DAY);
    if (day === this.alertDay) return;
    this.alertDay = day;
    const before = new Set(this.alerts.filter((a) => a.level === 'critical').map((a) => a.key));
    this.alerts = activeAlerts(this.state);
    const fresh = this.alerts.find((a) => a.level === 'critical' && !before.has(a.key));
    if (fresh && !initial && this.autoPause && this.speed !== 0) {
      this.speed = 0;
      toast(t('alerts.paused', { text: t(fresh.key, fresh.params) }), 'error');
    }
    this.updateBadge();
    this.hud.setAlerts(this.alerts);
    this.alertsPanel.setAlerts(this.alerts);
  }

  private updateBadge(): void {
    const count = this.alerts.length + (this.festivalNotice.entry.hidden ? 0 : 1);
    this.nav.setBadge(count, this.alerts.some(a => a.level === 'critical'));
  }

  private updateDecisions(): void {
    // Şenlik haritada kalır. Kuyruktaki göçmen veya lord kararını engellemez.
    const pending = this.state.decisions;
    const hidden = this.festivalNotice.entry.hidden;
    this.festivalNotice.update(this.state, pending.find(d => d.kind === 'festival'));
    if (hidden !== this.festivalNotice.entry.hidden) this.updateBadge();
    const d = pending.find(item => item.kind !== 'festival');
    if (!d) {
      if (this.decisionDialog.isOpen) this.decisionDialog.close();
      return;
    }
    if (this.decisionDialog.currentId === d.id) return;
    if (d.kind === 'migrants' && !d.plague && this.autoAccept) {
      resolveDecision(this.state, d.id, 'accept');
      toast(t('log.migrants.accepted', { people: d.families.reduce((s, f) => s + f.members.length, 0) }));
      return;
    }
    this.stopPlacing();
    this.decisionDialog.show(this.state, d);
  }

  // ---------- Seçim ve yerleştirme ----------

  private onTap(clientX: number, clientY: number): void {
    if (!this.playing) return;
    if (!this.placing) {
      // Binanın üstündeki köylü ancak tam üstüne dokunulursa seçilir; yoksa bina seçilir.
      const onBuilding = this.renderer.pickBuilding(clientX, clientY) !== null;
      const citizen = this.renderer.pickCitizen(clientX, clientY, onBuilding ? 12 : 26);
      if (citizen !== null) {
        this.selectCitizen(citizen);
        return;
      }
    }
    const tile = this.renderer.pickTile(clientX, clientY);
    if (!tile) return;
    const p = this.placing;
    if (p) {
      if (p.kind === 'building') {
        p.site = snapMine(this.state, p.type, centeredSite(p.type, tile, p.site.rot));
        // Balıkçı iskelesi dokunulan kıyının yönüne kendiliğinden döner.
        if (p.type === 'fishing_dock' && placementProblem(this.state, p.type, p.site) !== null) {
          const alt = centeredSite(p.type, tile, p.site.rot === 0 ? 1 : 0);
          if (placementProblem(this.state, p.type, alt) === null) p.site = alt;
        }
      }
      else if (p.a === null || p.b !== null) {
        // Yeni çizgi başlar.
        p.a = tile;
        p.b = null;
      } else p.b = tile;
      return;
    }
    this.selectBuilding(this.renderer.pickBuilding(clientX, clientY) ?? buildingAt(this.state, tile.x, tile.y)?.id ?? null);
  }

  private citizenActivity(id: number): { key: string; place?: string } | null {
    const c = findCitizen(this.state, id);
    return c ? agentActivity(this.state, c) : null;
  }

  /** Haritada dokunulan köylünün kartını açar. */
  private selectCitizen(id: number): void {
    this.selectBuilding(null);
    if (this.followId !== null && this.followId !== id) this.stopFollow();
    this.openPanel('village');
    this.villagePanel.showCitizen(id);
  }

  private startFollow(id: number): void {
    this.followId = id;
    this.renderer.selectCitizen(id);
    this.selectBuilding(null);
    if (MOBILE_QUERY.matches) this.openPanel(null);
  }

  private stopFollow(): void {
    if (this.followId === null) return;
    this.followId = null;
    this.followPill.hide();
    if (this.openPanelId !== 'village') this.renderer.selectCitizen(null);
  }

  private updateFollow(dt: number): void {
    const id = this.followId!;
    const c = findCitizen(this.state, id);
    if (!c || !this.renderer.followCitizen(id, dt)) {
      this.stopFollow();
      toast(t('follow.lost'));
      return;
    }
    const a = agentActivity(this.state, c);
    const what = a ? (a.place ? `${t(a.key)} · ${t(a.place)}` : t(a.key)) : '';
    this.followPill.show(`${c.firstName} ${c.familyName}`, what, () => this.selectCitizen(id));
  }

  /**
   * Harita katmanı (M11 aşama 3): iş yeri kartında "ev yolları" açıksa işçilerin evden işe
   * yolları; depo yerleştirilirken ya da depo seçiliyken depocuların hizmet alanı.
   */
  private updateOverlay(): void {
    const s = this.state;
    const sel = this.card.selected;
    const routesKey = sel !== null && this.card.routesOn ? `${sel}:${Math.floor(s.tick / TICKS_PER_DAY)}:${s.layoutVersion}` : '';
    if (routesKey !== this.routesKey) {
      this.routesKey = routesKey;
      const b = sel !== null && routesKey ? findBuilding(s, sel) : undefined;
      this.renderer.showRoutes(routesKey, b ? commuteRoutes(s, b) : []);
    }
    let rect: Rect | null = null;
    let areaKey = '';
    let radius = 0;
    const p = this.placing;
    if (p?.kind === 'building' && areaRadius(p.type)) {
      rect = footprintOf(p.type, p.site);
      radius = areaRadius(p.type);
      areaKey = `p:${p.type}:${rect.x}:${rect.y}:${rect.w}:${s.layoutVersion}`;
    } else if (!p && sel !== null) {
      const b = findBuilding(s, sel);
      if (b && areaRadius(b.type)) {
        rect = buildingRect(b);
        radius = areaRadius(b.type);
        areaKey = `b:${b.id}:${s.layoutVersion}`;
      }
    }
    if (areaKey === this.areaKey) return;
    this.areaKey = areaKey;
    if (!rect) {
      this.renderer.showArea('', null);
      return;
    }
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    // Depoda hizmet alanındaki iş yerleri işaretlenir; oduncu ve ormancıda yalnızca daire.
    const marks = radius === HAULER.radius ? haulerArea(s, cx, cy).map(buildingRect) : [];
    this.renderer.showArea(areaKey, { cx, cy, radius, marks });
  }

  private selectBuilding(id: number | null): void {
    if (id !== null && MOBILE_QUERY.matches && this.openPanelId) this.openPanel(null);
    this.card.show(id);
    this.renderer.select(id);
  }

  private startPlacing(type: BuildingType): void {
    this.openPanel(null);
    this.selectBuilding(null);
    if (type === 'field') {
      this.placing = { kind: 'field', a: null, b: null, remove: false };
      return;
    }
    this.placing = { kind: 'building', type, site: snapMine(this.state, type, centeredSite(type, this.renderer.centerTile(), 0)) };
  }

  private startRoad(remove: boolean): void {
    this.openPanel(null);
    this.selectBuilding(null);
    this.placing = { kind: 'road', remove, a: null, b: null };
  }

  private startOrder(mode: 'gather' | 'clear' | 'remove'): void {
    this.openPanel(null);
    this.selectBuilding(null);
    this.placing = { kind: 'order', mode, a: null, b: null };
  }

  private stopPlacing(): void {
    this.placing = null;
    this.renderer.hideGhost();
    this.placementBar.hide();
  }

  private rotatePlacement(): void {
    const p = this.placing;
    if (p?.kind !== 'building') return;
    const center = footprintOf(p.type, p.site);
    const tile = { x: center.x + Math.floor(center.w / 2), y: center.y + Math.floor(center.h / 2) };
    p.site = snapMine(this.state, p.type, centeredSite(p.type, tile, p.site.rot === 0 ? 1 : 0));
  }

  private confirmPlacement(): void {
    const p = this.placing;
    if (!p) return;
    if (p.kind === 'order') {
      if (!p.a || !p.b) return;
      const r = p.mode === 'remove' ? cancelGatherOrders(this.state, p.a, p.b) : addGatherOrder(this.state, p.a, p.b, p.mode === 'clear');
      if (!r.ok) toast(t(r.reason), 'error');
      else this.audio.ui('place');
      p.a = null;
      p.b = null;
      return;
    }
    if (p.kind === 'road') {
      if (!p.a || !p.b) return;
      const r = p.remove ? removeRoad(this.state, p.a, p.b) : buildRoad(this.state, p.a, p.b);
      if (!r.ok) toast(t(r.reason), 'error');
      else {
        // Yol çizgisi bittiği yerden devam eder.
        p.a = p.b;
        p.b = null;
      }
      return;
    }
    if (p.kind === 'field') {
      if (!p.a || !p.b) return;
      const painted = paintField(this.state, p.a, p.b, p.remove);
      if (!painted.ok) toast(t(painted.reason), 'error');
      else {
        this.audio.ui('place');
        p.a = null;
        p.b = null;
      }
      return;
    }
    const r = placeBuilding(this.state, p.type, p.site);
    if (!r.ok) toast(t(r.reason), 'error');
    else this.audio.ui('place');
  }

  private updatePlacement(): void {
    const p = this.placing!;
    if (p.kind === 'order') {
      const a = p.a;
      const b = p.b ?? p.a;
      const tiles: Tile[] = [];
      if (a && b) {
        const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
        // Yalnızca çevre karoları (alan büyük olabilir).
        for (let x = x0; x <= x1; x++) tiles.push({ x, y: y0 }, { x, y: y1 });
        for (let y = y0 + 1; y < y1; y++) tiles.push({ x: x0, y }, { x: x1, y });
      }
      const big = !!(a && b && (Math.abs(a.x - b.x) >= ORDER_MAX_SIDE || Math.abs(a.y - b.y) >= ORDER_MAX_SIDE));
      if (tiles.length) this.renderer.showTileGhost(tiles, !big);
      else this.renderer.hideGhost();
      this.placementBar.show({
        title: t(p.mode === 'remove' ? 'ui.orderRemove' : p.mode === 'clear' ? 'ui.clear' : 'ui.order'),
        info: t(!p.b ? 'ui.orderHint' : p.mode === 'remove' ? 'ui.orderRemoveInfo' : p.mode === 'clear' ? 'ui.clearInfo' : 'ui.orderInfo'),
        problem: big ? 'cmd.orderTooBig' : null,
        canRotate: false,
      });
      if (!p.b) this.placementBar.disableConfirm();
      return;
    }
    if (p.kind === 'road') {
      const path = p.a ? roadLine(p.a, p.b ?? p.a) : [];
      const plan = planRoad(this.state, path);
      const cost = plan.cost;
      const affordable = (Object.keys(cost) as MaterialId[]).every((k) => this.state.resources[k] >= (cost[k] ?? 0));
      const problem = !p.b ? null : p.remove ? null : plan.problem ?? (affordable ? null : 'cmd.notEnoughMaterials');
      if (path.length) this.renderer.showTileGhost(path, problem === null);
      else this.renderer.hideGhost();
      const info = !p.b
        ? t('ui.roadHint')
        : p.remove
          ? t('ui.roadRemoveInfo')
          : `${t('ui.roadInfo', { tiles: plan.tiles.length - plan.bridges, bridges: plan.bridges })} ${materialsText(cost)}`;
      this.placementBar.show({
        title: `${p.remove ? '🚫' : '🛤️'} ${t(p.remove ? 'ui.roadRemove' : 'ui.road')}`,
        info,
        problem: p.b ? problem : null,
        canRotate: false,
      });
      // Onay yalnızca iki uç seçilince.
      if (!p.b) this.placementBar.disableConfirm();
      return;
    }
    if (p.kind === 'field') {
      // Tarla çizimi (M11): ilk dokunuşta tek karo, ikincide dikdörtgen.
      const title = p.remove ? `🚫 ${t('ui.fieldErase')}` : `${BUILDING_ICONS.field} ${t(BUILDINGS.field.nameKey)}`;
      if (!p.a || !p.b) {
        if (p.a) this.renderer.showTileGhost([p.a], true);
        else this.renderer.hideGhost();
        this.placementBar.show({ title, info: t(p.a ? 'ui.fieldSecondCorner' : 'ui.fieldHint'), problem: null, canRotate: false, erasing: p.remove });
        this.placementBar.disableConfirm();
        return;
      }
      const plan = fieldPaintPlan(this.state, p.a, p.b, p.remove);
      const s = mapSize();
      const tiles = plan.tiles.map((i) => ({ x: i % s, y: Math.floor(i / s) }));
      if (tiles.length) this.renderer.showTileGhost(tiles, plan.problem === null);
      else this.renderer.hideGhost();
      const info = p.remove
        ? t('ui.fieldEraseInfo', { tiles: plan.tiles.length })
        : plan.target !== null
          ? t('ui.fieldExtendInfo', { tiles: plan.tiles.length })
          : t('ui.fieldNewInfo', { tiles: plan.tiles.length, workers: Math.max(1, Math.ceil(plan.tiles.length / FIELD_TILES_PER_WORKER)) });
      this.placementBar.show({
        title: !p.remove && plan.logs > 0 ? `${title}  ${materialsText({ logs: plan.logs })}` : title,
        info,
        problem: plan.problem,
        canRotate: false,
        erasing: p.remove,
      });
      return;
    }
    const type = p.type;
    const site = p.site;
    const problem = placementProblem(this.state, type, site) ?? (canAfford(this.state, type, site) ? null : 'cmd.notEnoughMaterials');
    this.renderer.showGhost(type, site, problem === null);
    const info = t('ui.placeHint');
    this.placementBar.show({
      title: `${BUILDING_ICONS[type]} ${t(BUILDINGS[type].nameKey)}  ${costText(type, site)}`,
      info,
      problem,
      canRotate: p.kind === 'building',
    });
  }

  private onKey(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement) return;
    if (!this.playing) return;
    if (e.code === 'Space') {
      this.speed = this.speed === 0 ? 1 : 0;
      e.preventDefault();
    } else if (e.code === 'Digit1') this.speed = 1;
    else if (e.code === 'Digit2') this.speed = 2;
    else if (e.code === 'Digit3') this.speed = 4;
    else if (e.code === 'Digit4') this.speed = 8;
    else if (e.code === 'Digit5') this.speed = 16;
    else if (e.code === 'KeyR' && this.placing) this.rotatePlacement();
    else if (e.code === 'KeyY') this.startRoad(false);
    else if (e.code === 'Enter' && this.placing) this.confirmPlacement();
    else if (e.code === 'Escape') {
      if (this.settingsPanel.isOpen) this.settingsPanel.close();
      else if (this.placing) this.stopPlacing();
      else if (this.openPanelId) this.openPanel(null);
      else if (this.card.selected !== null) this.selectBuilding(null);
      else if (this.gameMenu.isOpen) this.gameMenu.close();
      else this.openGameMenu();
    } else {
      const panel = (Object.keys(PANEL_SHORTCUTS) as PanelId[]).find((id) => PANEL_SHORTCUTS[id].code === e.code);
      if (panel === 'trade') {
        if (this.economyPanel.isTradeOpen) this.openPanel(null);
        else this.openTradeTab();
      } else if (panel) this.openPanel(this.openPanelId === panel ? null : panel);
    }
  }

  // ---------- Geliştirici ----------

  /** Konsoldan erişim (yalnızca geliştirme sürümünde). */
  devHandle(): unknown {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const app = this;
    return {
      get state() {
        return app.state;
      },
      renderer: this.renderer,
      audio: this.audio,
      /** surgun.advance(12) → 12 ay ileri sar ve ekranı çiz. */
      advance: (months: number) => {
        for (let m = 0; m < months; m++) {
          this.runSteward();
          runTicks(this.state, TICKS_PER_MONTH);
        }
        this.renderer.render(this.state, 5, 1);
        this.hud.update(this.state, this.speed);
      },
      tap: (x: number, y: number) => this.onTap(x, y),
    };
  }
}

function centeredSite(type: BuildingType, tile: { x: number; y: number }, rot: 0 | 1): Site {
  const r = footprintOf(type, { x: 0, y: 0, rot });
  return { x: tile.x - Math.floor(r.w / 2), y: tile.y - Math.floor(r.h / 2), rot };
}


function seasonKey(state: GameState): number {
  const d = dateFromTick(state.tick);
  return d.year * 4 + Math.floor(d.month / 3);
}

function randomSeed(): number {
  return Math.floor(Math.random() * 2 ** 31); // Tohum seçimi simülasyon dışında yapılır.
}

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
