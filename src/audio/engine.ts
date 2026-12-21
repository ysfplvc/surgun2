/**
 * Ses motoru (M7): Web Audio ile tarayıcıda üretilen sesler. Dosya yok, telif yok.
 *
 * Tarayıcılar sesi ancak bir kullanıcı dokunuşundan sonra açar; motor ilk dokunuşta kurulur.
 * Üç kanal: müzik, efektler, ortam. Ayarlar tarayıcıda saklanır.
 */

export interface AudioSettings {
  /** 0..1 */
  music: number;
  sfx: number;
  ambience: number;
  muted: boolean;
}

const KEY = 'surgun.audio';
const DEFAULTS: AudioSettings = { music: 0.5, sfx: 0.7, ambience: 0.6, muted: false };

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULTS, ...(JSON.parse(raw) as Partial<AudioSettings>) };
  } catch {
    // bozuk ayar: varsayılana dön
  }
  return { ...DEFAULTS };
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  master!: GainNode;
  music!: GainNode;
  sfx!: GainNode;
  ambience!: GainNode;
  /** Hafif yankı (müzik ve uzak sesler için). */
  reverb!: ConvolverNode;
  noise!: AudioBuffer;
  settings: AudioSettings = loadAudioSettings();
  private readonly onReady: (() => void)[] = [];

  constructor() {
    const unlock = () => {
      this.start();
      if (this.ctx?.state === 'suspended') void this.ctx.resume();
    };
    window.addEventListener('pointerdown', unlock, { capture: true });
    window.addEventListener('keydown', unlock, { capture: true });
    // Sekme gizlenince sesi durdur, dönünce sürdür.
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else void this.ctx.resume();
    });
  }

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === 'running';
  }

  get now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  whenReady(fn: () => void): void {
    if (this.ctx) fn();
    else this.onReady.push(fn);
  }

  private start(): void {
    if (this.ctx) return;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);
    this.music = ctx.createGain();
    this.sfx = ctx.createGain();
    this.ambience = ctx.createGain();
    for (const g of [this.music, this.sfx, this.ambience]) g.connect(this.master);
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = impulse(ctx, 2.2, 2.5);
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    this.reverb.connect(wet).connect(this.master);
    this.noise = noiseBuffer(ctx, 3);
    this.apply();
    for (const fn of this.onReady.splice(0)) fn();
  }

  setSettings(s: Partial<AudioSettings>): void {
    this.settings = { ...this.settings, ...s };
    localStorage.setItem(KEY, JSON.stringify(this.settings));
    this.apply();
  }

  private apply(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const s = this.settings;
    this.master.gain.setTargetAtTime(s.muted ? 0 : 0.9, t, 0.05);
    // Algılanan ses yüksekliği için karesel eğri.
    this.music.gain.setTargetAtTime(s.music * s.music * 0.8, t, 0.1);
    this.sfx.gain.setTargetAtTime(s.sfx * s.sfx, t, 0.05);
    this.ambience.gain.setTargetAtTime(s.ambience * s.ambience, t, 0.1);
  }
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

/** Sönümlenen gürültüden yapay yankı. */
function impulse(ctx: AudioContext, seconds: number, decay: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
  }
  return buf;
}
