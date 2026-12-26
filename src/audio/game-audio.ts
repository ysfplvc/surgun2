import type { BuildingType } from '../data/buildings';
import { TERRAIN } from '../data/map';
import { dateFromTick } from '../sim/calendar';
import { getMap, tileIndex } from '../sim/map';
import type { GameState } from '../sim/state';
import { AudioEngine } from './engine';
import { MusicPlayer } from './music';
import { baa, bell, chirp, chop, clang, click, cluck, hammer, horn, knock, moo, oink, pluck, saw, thud, type Out } from './synth';

/**
 * Oyunun ses katmanı (M7). Durumu yalnızca OKUR; simülasyona dokunmaz.
 *  - Ortam: rüzgâr (kışın sert), nehir (kamera suya yakınsa), yağmur, bahar ve yazın kuşlar.
 *  - Dünya: kameranın baktığı yerdeki işçili atölyelerin ve şantiyelerin sesleri, otlak hayvanları.
 *  - Olaylar: doğum, ölüm, biten inşaat, kademe/başarım, lord habercisi, tüccar, yangın (günlükten).
 *  - Arayüz: düğme tıkı, bina yerleştirme.
 * Rastgelelik yalnızca sesin süslemesi içindir (Math.random serbest: render tarafı).
 */

export interface AudioView {
  /** Kameranın baktığı karo. */
  focusX: number;
  focusY: number;
  /** Ekranda görünen dünya yüksekliği (10 = en yakın, 90 = en uzak). */
  zoom: number;
  /** Kameranın sağ yönü (dünya x/z): sesi sola-sağa yerleştirmek için. */
  rightX: number;
  rightZ: number;
  weather: 'clear' | 'snow' | 'rain' | 'leaves';
  /** Oyun hızı; 0 = duraklatılmış (iş sesleri susar, ortam sürer). */
  speed: number;
}

type WorkSound = 'chop' | 'clang' | 'knock' | 'saw' | 'hammer';

const WORK_SOUNDS: Partial<Record<BuildingType, WorkSound>> = {
  woodcutter_camp: 'chop',
  firewood_splitter: 'chop',
  forester_lodge: 'chop',
  blacksmith: 'clang',
  smelter: 'clang',
  charcoal_kiln: 'chop',
  quarry: 'knock',
  iron_mine: 'knock',
  clay_pit: 'knock',
  sawmill: 'saw',
  builder_hut: 'hammer',
  tailor: 'hammer',
  tannery: 'hammer',
};

interface Loop {
  gain: GainNode;
  filter: BiquadFilterNode;
}

export class GameAudio {
  readonly engine = new AudioEngine();
  private readonly music = new MusicPlayer();
  private wind: Loop | null = null;
  private river: Loop | null = null;
  private rain: Loop | null = null;
  private nextWork = 0;
  private nextBird = 0;
  private nextAnimal = 0;
  private nextGust = 0;
  private lastLogTick = Number.POSITIVE_INFINITY;
  private waterKey = '';
  private waterNear = 0;

  constructor() {
    this.engine.whenReady(() => this.buildLoops());
    // Düğme tıkı: düğmeler tıklamayı yaymadığı için yakalama evresinde dinlenir.
    document.addEventListener(
      'click',
      (e) => {
        const target = e.target as HTMLElement | null;
        const btn = target?.closest('button');
        if (btn && !btn.disabled) this.ui('click');
      },
      { capture: true },
    );
  }

  /** Yeni oyun veya kayıt yüklenince: eski günlük kayıtları için ses çalınmaz. */
  reset(state: GameState): void {
    this.lastLogTick = state.log.length ? state.log[state.log.length - 1]!.tick : state.tick;
  }

  /** Arayüz sesleri. */
  ui(kind: 'click' | 'place'): void {
    const e = this.engine;
    if (!e.ready) return;
    if (kind === 'click') click(e, e.now, { bus: e.sfx, gain: 0.5 });
    else thud(e, e.now, { bus: e.sfx, gain: 0.9 });
  }

  update(state: GameState | null, view: AudioView): void {
    const e = this.engine;
    if (!e.ready) return;
    const season = state ? dateFromTick(state.tick).season : 'summer';
    const feast = state?.events.feast;
    this.music.update(e, season, state && feast && feast.until > state.tick ? feast.kind : null);
    if (!state) return;
    const now = e.now;
    const closeness = clamp01((90 - view.zoom) / 75); // 1 = en yakın

    // Rüzgâr: kışın sert, yazın hafif; ara sıra esinti.
    if (this.wind) {
      const base = season === 'winter' ? 0.32 : season === 'autumn' ? 0.2 : 0.11;
      if (now >= this.nextGust) {
        this.nextGust = now + 3 + Math.random() * 6;
        const g = base * (0.6 + Math.random() * 0.9) * (0.7 + 0.3 * (1 - closeness));
        this.wind.gain.gain.setTargetAtTime(g, now, 1.5);
        this.wind.filter.frequency.setTargetAtTime(300 + Math.random() * 500, now, 2);
      }
    }
    // Nehir: kameranın çevresindeki su karoları.
    if (this.river) {
      const key = `${state.seed}|${view.focusX >> 1}|${view.focusY >> 1}`;
      if (key !== this.waterKey) {
        this.waterKey = key;
        this.waterNear = waterAround(state, view.focusX, view.focusY, 10);
      }
      const frozen = season === 'winter' ? 0.25 : 1;
      this.river.gain.gain.setTargetAtTime(Math.min(1, this.waterNear * 4) * 0.35 * frozen * (0.3 + 0.7 * closeness), now, 0.8);
    }
    if (this.rain) this.rain.gain.gain.setTargetAtTime(view.weather === 'rain' ? 0.3 : 0, now, 1.5);

    // Kuşlar: bahar ve yaz, yağmursuz.
    if (now >= this.nextBird) {
      this.nextBird = now + 2 + Math.random() * 6;
      const birds = (season === 'spring' || season === 'summer') && view.weather !== 'rain';
      if (birds && Math.random() < 0.8) {
        const len = chirp(e, now + 0.05, { bus: e.ambience, gain: 0.25 + 0.25 * closeness, pan: Math.random() * 1.6 - 0.8, wet: 0.3 });
        if (Math.random() < 0.4) chirp(e, now + len + 0.2 + Math.random() * 0.5, { bus: e.ambience, gain: 0.2, pan: Math.random() * 1.6 - 0.8, wet: 0.3 });
      }
    }

    if (view.speed > 0) {
      if (now >= this.nextWork) {
        this.nextWork = now + (0.35 + Math.random() * 0.6) / Math.min(2, Math.sqrt(view.speed));
        this.workSound(state, view, now, closeness);
      }
      if (now >= this.nextAnimal) {
        this.nextAnimal = now + 4 + Math.random() * 7;
        this.animalSound(state, view, now, closeness);
      }
    }
    this.events(state, now);
  }

  // ---------- Dünya sesleri ----------

  /** Kameraya yakın, çalışan bir yerden bir iş sesi. */
  private workSound(state: GameState, view: AudioView, now: number, closeness: number): void {
    const radius = 6 + view.zoom * 0.35;
    const workers = new Map<number, number>();
    for (const c of state.citizens) if (c.jobBuildingId !== null) workers.set(c.jobBuildingId, (workers.get(c.jobBuildingId) ?? 0) + 1);
    const candidates: { sound: WorkSound; x: number; y: number }[] = [];
    for (const b of state.buildings) {
      if (b.burning > 0) continue;
      const cx = b.x + (b.rot ? b.h : b.w) / 2;
      const cy = b.y + (b.rot ? b.w : b.h) / 2;
      if (Math.abs(cx - view.focusX) > radius || Math.abs(cy - view.focusY) > radius) continue;
      let sound: WorkSound | undefined;
      if (!b.complete || b.upgrade) sound = b.buildProgress > 0 || b.upgrade ? 'hammer' : undefined;
      else if ((workers.get(b.id) ?? 0) > 0) sound = WORK_SOUNDS[b.type];
      if (sound) candidates.push({ sound, x: cx, y: cy });
    }
    if (!candidates.length) return;
    const c = candidates[Math.floor(Math.random() * candidates.length)]!;
    const out = this.spatial(view, c.x, c.y, radius, 0.55 * (0.35 + 0.65 * closeness));
    if (!out) return;
    const e = this.engine;
    const t = now + 0.02;
    switch (c.sound) {
      case 'chop':
        chop(e, t, out);
        if (Math.random() < 0.5) chop(e, t + 0.45, out);
        break;
      case 'clang':
        clang(e, t, out);
        if (Math.random() < 0.6) clang(e, t + 0.32, { ...out, gain: (out.gain ?? 1) * 0.6 });
        break;
      case 'knock':
        knock(e, t, out);
        break;
      case 'saw':
        saw(e, t, out);
        break;
      case 'hammer':
        hammer(e, t, out);
        if (Math.random() < 0.7) hammer(e, t + 0.22, out);
        break;
    }
  }

  private animalSound(state: GameState, view: AudioView, now: number, closeness: number): void {
    const radius = 6 + view.zoom * 0.35;
    const near = state.buildings.filter(
      (b) => b.type === 'pasture' && b.complete && (b.herd?.animals?.length ?? 0) >= 1 && Math.abs(b.x - view.focusX) < radius && Math.abs(b.y - view.focusY) < radius,
    );
    const b = near[Math.floor(Math.random() * near.length)];
    if (!b?.herd) return;
    const out = this.spatial(view, b.x + 2, b.y + 2, radius, 0.5 * (0.35 + 0.65 * closeness));
    if (!out) return;
    const fn = b.herd.kind === 'sheep' ? baa : b.herd.kind === 'cow' ? moo : b.herd.kind === 'pig' ? oink : cluck;
    fn(this.engine, now + 0.02, out);
  }

  /** Uzaklığa göre kısılan, kameraya göre sola-sağa yerleşen çıkış. */
  private spatial(view: AudioView, x: number, y: number, radius: number, gain: number): Out | null {
    const dx = x - view.focusX;
    const dy = y - view.focusY;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) return null;
    const fall = 1 - dist / radius;
    // Karo y'si dünya z'sidir.
    const pan = ((dx * view.rightX + dy * view.rightZ) / radius) * 0.9;
    return { bus: this.engine.sfx, gain: gain * fall * fall, pan, wet: 0.15 + 0.3 * (1 - fall) };
  }

  // ---------- Olaylar ----------

  private events(state: GameState, now: number): void {
    const log = state.log;
    if (!log.length) return;
    const last = log[log.length - 1]!.tick;
    if (last <= this.lastLogTick) {
      if (last < this.lastLogTick && this.lastLogTick !== Number.POSITIVE_INFINITY) this.lastLogTick = last;
      return;
    }
    const fresh: string[] = [];
    for (let i = log.length - 1; i >= 0 && log[i]!.tick > this.lastLogTick; i--) fresh.push(log[i]!.key);
    this.lastLogTick = last;
    // Hızlı ileri sarmada üst üste binmesin: en önemli birkaç olay.
    const kinds = new Set(fresh.map(eventKind).filter((k): k is EventKind => k !== null));
    let t = now + 0.05;
    for (const k of EVENT_ORDER) {
      if (!kinds.has(k)) continue;
      this.playEvent(k, t);
      t += 0.6;
    }
  }

  private playEvent(kind: EventKind, t: number): void {
    const e = this.engine;
    const out: Out = { bus: e.sfx, gain: 0.5, wet: 0.4 };
    switch (kind) {
      case 'fanfare':
        horn(e, t, { ...out, gain: 0.7 });
        [67, 71, 74, 79].forEach((m, i) => pluck(e, t + 0.7 + i * 0.14, m, { ...out, gain: 0.7 }, 1.8));
        break;
      case 'built':
        [62, 66, 69].forEach((m, i) => pluck(e, t + i * 0.12, m, { ...out, gain: 0.55 }, 1.4));
        break;
      case 'birth':
        bell(e, t, 1046, { ...out, gain: 0.22 }, 1.6);
        bell(e, t + 0.18, 1318, { ...out, gain: 0.18 }, 1.6);
        break;
      case 'death':
        bell(e, t, 196, { ...out, gain: 0.45, wet: 0.6 }, 5);
        break;
      case 'lord':
        horn(e, t, { ...out, gain: 0.8 });
        break;
      case 'merchant':
        bell(e, t, 660, { ...out, gain: 0.3 }, 2);
        bell(e, t + 0.35, 880, { ...out, gain: 0.3 }, 2);
        break;
      case 'fire':
        for (let i = 0; i < 4; i++) bell(e, t + i * 0.28, 587, { ...out, gain: 0.35 }, 0.8);
        break;
      case 'arrival':
        [57, 64, 69].forEach((m) => pluck(e, t, m, { ...out, gain: 0.45 }, 2.4));
        break;
    }
  }

  // ---------- Ortam döngüleri ----------

  private buildLoops(): void {
    this.wind = this.loop('bandpass', 500, 0.8);
    this.river = this.loop('lowpass', 800, 0.5);
    this.rain = this.loop('highpass', 1500, 0.3);
  }

  private loop(type: BiquadFilterType, freq: number, q: number): Loop {
    const e = this.engine;
    const ctx = e.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = e.noise;
    src.loop = true;
    // Aynı gürültü üç döngüde aynı yerden başlamasın.
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter).connect(gain).connect(e.ambience);
    src.start(ctx.currentTime, Math.random() * 2);
    return { gain, filter };
  }
}

type EventKind = 'fanfare' | 'built' | 'birth' | 'death' | 'lord' | 'merchant' | 'fire' | 'arrival';
const EVENT_ORDER: readonly EventKind[] = ['fanfare', 'fire', 'lord', 'death', 'merchant', 'arrival', 'built', 'birth'];

function eventKind(key: string): EventKind | null {
  if (key === 'log.tier' || key === 'log.achievement' || key === 'log.tech') return 'fanfare';
  if (key === 'log.constructionDone' || key === 'log.upgradeDone' || key === 'log.bridgeBuilt') return 'built';
  if (key === 'log.birth') return 'birth';
  if (key.startsWith('log.death.')) return 'death';
  if (key === 'log.lord.request') return 'lord';
  if (key.startsWith('log.merchant.arrived')) return 'merchant';
  if (key === 'log.fire.started') return 'fire';
  if (key === 'log.migrants.arrived') return 'arrival';
  return null;
}

/** Bir karonun çevresindeki su karolarının oranı (0..1). */
function waterAround(state: GameState, x: number, y: number, r: number): number {
  const map = getMap(state);
  let water = 0;
  let total = 0;
  for (let dy = -r; dy <= r; dy += 2) {
    for (let dx = -r; dx <= r; dx += 2) {
      const tx = x + dx;
      const ty = y + dy;
      if (tx < 0 || ty < 0 || tx >= map.size || ty >= map.size) continue;
      total++;
      if (map.terrain[tileIndex(tx, ty)] === TERRAIN.water) water++;
    }
  }
  return total ? water / total : 0;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}
