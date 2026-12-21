import type { AudioEngine } from './engine';

/**
 * Sentezlenmiş ses kalıpları: çalgılar (ud, kaval, çan) ve dünya sesleri
 * (kuş, balta, örs, taş, çekiç, hayvanlar). Her biri kendi düğümlerini kurar ve bitince bırakır.
 */

export interface Out {
  /** Hedef kanal (müzik, efekt, ortam). */
  bus: AudioNode;
  /** -1 sol … 1 sağ */
  pan?: number;
  gain?: number;
  /** Yankıya giden pay (0..1). */
  wet?: number;
}

/** Kanal zinciri: kazanç → (stereo konum) → kanal (+ yankı). Girişi döndürür. */
function chain(e: AudioEngine, out: Out, when: number, length: number): GainNode {
  const ctx = e.ctx!;
  const g = ctx.createGain();
  g.gain.value = out.gain ?? 1;
  let node: AudioNode = g;
  if (out.pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, out.pan));
    node.connect(p);
    node = p;
  }
  node.connect(out.bus);
  if (out.wet) {
    const w = ctx.createGain();
    w.gain.value = out.wet;
    node.connect(w).connect(e.reverb);
  }
  // Düğümler kaynak bitince çöp toplayıcıya kalır; yine de bağlantıyı kopar.
  setTimeout(() => g.disconnect(), (when - ctx.currentTime + length + 0.5) * 1000);
  return g;
}

function env(param: AudioParam, when: number, attack: number, peak: number, decay: number): void {
  param.setValueAtTime(0.0001, when);
  param.exponentialRampToValueAtTime(Math.max(0.0002, peak), when + attack);
  param.exponentialRampToValueAtTime(0.0001, when + attack + decay);
}

export const midiHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/** Telli çalgı (ud / lavta): parlak başlayıp kararan, çabuk sönen tel sesi. */
export function pluck(e: AudioEngine, when: number, midi: number, out: Out, length = 1.6): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, length);
  const amp = ctx.createGain();
  env(amp.gain, when, 0.004, 0.32, length);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(midiHz(midi) * 7, when);
  lp.frequency.exponentialRampToValueAtTime(midiHz(midi) * 1.4, when + length * 0.6);
  const f = midiHz(midi);
  for (const [type, mul, gain, det] of [['sawtooth', 1, 0.5, 0], ['triangle', 1, 0.8, 4], ['sine', 2, 0.25, 0]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f * mul;
    o.detune.value = det;
    const og = ctx.createGain();
    og.gain.value = gain;
    o.connect(og).connect(lp);
    o.start(when);
    o.stop(when + length + 0.05);
  }
  lp.connect(amp).connect(g);
}

/** Üflemeli çalgı (kaval): yumuşak giriş, hafif titreşim, nefes gürültüsü. */
export function flute(e: AudioEngine, when: number, midi: number, dur: number, out: Out): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, dur + 0.4);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(0.18, when + 0.08);
  amp.gain.setValueAtTime(0.16, when + Math.max(0.1, dur - 0.05));
  amp.gain.exponentialRampToValueAtTime(0.0001, when + dur + 0.25);
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = midiHz(midi);
  const vib = ctx.createOscillator();
  vib.frequency.value = 5.2;
  const vibG = ctx.createGain();
  vibG.gain.setValueAtTime(0, when);
  vibG.gain.linearRampToValueAtTime(midiHz(midi) * 0.006, when + 0.4);
  vib.connect(vibG).connect(o.frequency);
  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  o2.frequency.value = midiHz(midi) * 2;
  const o2g = ctx.createGain();
  o2g.gain.value = 0.12;
  o2.connect(o2g).connect(amp);
  o.connect(amp);
  // Nefes
  const n = ctx.createBufferSource();
  n.buffer = e.noise;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = midiHz(midi) * 2;
  bp.Q.value = 6;
  const ng = ctx.createGain();
  ng.gain.value = 0.05;
  n.connect(bp).connect(ng).connect(amp);
  amp.connect(g);
  for (const s of [o, vib, o2]) {
    s.start(when);
    s.stop(when + dur + 0.3);
  }
  n.start(when, Math.random() * 2);
  n.stop(when + dur + 0.3);
}

/** Uzun süren alçak ses (dem / burdon). */
export function drone(e: AudioEngine, when: number, midi: number, dur: number, out: Out): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, dur + 1);
  const amp = ctx.createGain();
  amp.gain.setValueAtTime(0.0001, when);
  amp.gain.exponentialRampToValueAtTime(0.09, when + dur * 0.3);
  amp.gain.setValueAtTime(0.09, when + dur * 0.7);
  amp.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 600;
  for (const [mul, det, type] of [[1, -5, 'sawtooth'], [1, 5, 'sawtooth'], [1.5, 0, 'triangle']] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = midiHz(midi) * mul;
    o.detune.value = det;
    const og = ctx.createGain();
    og.gain.value = type === 'triangle' ? 0.6 : 0.35;
    o.connect(og).connect(lp);
    o.start(when);
    o.stop(when + dur + 0.1);
  }
  lp.connect(amp).connect(g);
}

/** Çan: uyumsuz kısmi tonlar, uzun sönüm (kilise çanı, bildirim). */
export function bell(e: AudioEngine, when: number, hz: number, out: Out, length = 3): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, length);
  for (const [mul, gain, dec] of [[0.5, 0.25, 1], [1, 0.4, 0.8], [1.19, 0.18, 0.6], [1.56, 0.12, 0.45], [2.0, 0.1, 0.35], [2.74, 0.06, 0.25]] as const) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = hz * mul;
    const a = ctx.createGain();
    env(a.gain, when, 0.003, gain, length * dec);
    o.connect(a).connect(g);
    o.start(when);
    o.stop(when + length * dec + 0.1);
  }
}

/** Kuş cıvıltısı: hızlı frekans kaymalı birkaç nota. */
export function chirp(e: AudioEngine, when: number, out: Out): number {
  const ctx = e.ctx!;
  const notes = 2 + Math.floor(Math.random() * 4);
  const base = 2600 + Math.random() * 1800;
  const style = Math.random();
  let t = when;
  const g = chain(e, out, when, notes * 0.2 + 0.3);
  for (let i = 0; i < notes; i++) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    const a = ctx.createGain();
    const len = style < 0.5 ? 0.06 + Math.random() * 0.05 : 0.12 + Math.random() * 0.1;
    const f0 = base * (0.85 + Math.random() * 0.3);
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * (style < 0.5 ? 1.5 : 0.7), t + len);
    env(a.gain, t, 0.008, 0.12, len);
    o.connect(a).connect(g);
    o.start(t);
    o.stop(t + len + 0.05);
    t += len + 0.03 + Math.random() * 0.08;
  }
  return t - when;
}

/** Gürültü vuruşu: süzgeçli kısa patlama (balta, taş, adım). */
function noiseHit(e: AudioEngine, when: number, out: Out, freq: number, q: number, peak: number, decay: number, type: BiquadFilterType = 'bandpass'): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, decay + 0.1);
  const n = ctx.createBufferSource();
  n.buffer = e.noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const a = ctx.createGain();
  env(a.gain, when, 0.002, peak, decay);
  n.connect(f).connect(a).connect(g);
  n.start(when, Math.random() * 2);
  n.stop(when + decay + 0.05);
}

function tone(e: AudioEngine, when: number, out: Out, hz: number, peak: number, decay: number, type: OscillatorType = 'sine', drop = 1): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, decay + 0.1);
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(hz, when);
  if (drop !== 1) o.frequency.exponentialRampToValueAtTime(hz * drop, when + decay);
  const a = ctx.createGain();
  env(a.gain, when, 0.002, peak, decay);
  o.connect(a).connect(g);
  o.start(when);
  o.stop(when + decay + 0.05);
}

/** Balta: odunda boğuk vuruş. */
export function chop(e: AudioEngine, when: number, out: Out): void {
  noiseHit(e, when, out, 900 + Math.random() * 300, 1.5, 0.5, 0.12);
  tone(e, when, out, 140, 0.35, 0.1, 'sine', 0.6);
}

/** Örs: metalik çınlama. */
export function clang(e: AudioEngine, when: number, out: Out): void {
  const base = 900 + Math.random() * 120;
  for (const [mul, gain] of [[1, 0.18], [2.76, 0.1], [5.4, 0.06], [8.9, 0.03]] as const) tone(e, when, out, base * mul, gain, 0.5);
  noiseHit(e, when, out, 3000, 1, 0.2, 0.04, 'highpass');
}

/** Taş yontma / maden: kısa tok çatırtı. */
export function knock(e: AudioEngine, when: number, out: Out): void {
  noiseHit(e, when, out, 1800 + Math.random() * 600, 3, 0.45, 0.06);
  tone(e, when, out, 380 + Math.random() * 80, 0.12, 0.05, 'triangle');
}

/** Çekiç (inşaat): tahtaya çivi. */
export function hammer(e: AudioEngine, when: number, out: Out): void {
  tone(e, when, out, 520 + Math.random() * 60, 0.22, 0.07, 'triangle', 0.8);
  noiseHit(e, when, out, 2400, 2, 0.25, 0.03);
}

/** Testere: ileri geri iki hışırtı. */
export function saw(e: AudioEngine, when: number, out: Out): void {
  for (let i = 0; i < 2; i++) noiseHit(e, when + i * 0.28, out, 3200 + i * 400, 4, 0.18, 0.22);
}

/** Koyun melemesi: titreşimli testere dalgası, ağız boşluğu süzgeci. */
export function baa(e: AudioEngine, when: number, out: Out): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, 0.8);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  const f = 280 + Math.random() * 60;
  o.frequency.setValueAtTime(f, when);
  o.frequency.linearRampToValueAtTime(f * 0.9, when + 0.6);
  const vib = ctx.createOscillator();
  vib.frequency.value = 18;
  const vg = ctx.createGain();
  vg.gain.value = f * 0.04;
  vib.connect(vg).connect(o.frequency);
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 1100;
  bp.Q.value = 3;
  const a = ctx.createGain();
  env(a.gain, when, 0.05, 0.2, 0.55);
  o.connect(bp).connect(a).connect(g);
  for (const s of [o, vib]) {
    s.start(when);
    s.stop(when + 0.7);
  }
}

/** İnek böğürmesi. */
export function moo(e: AudioEngine, when: number, out: Out): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, 1.4);
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(120, when);
  o.frequency.linearRampToValueAtTime(150, when + 0.35);
  o.frequency.linearRampToValueAtTime(105, when + 1.1);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(400, when);
  lp.frequency.linearRampToValueAtTime(900, when + 0.4);
  lp.frequency.linearRampToValueAtTime(350, when + 1.1);
  const a = ctx.createGain();
  env(a.gain, when, 0.15, 0.22, 1.0);
  o.connect(lp).connect(a).connect(g);
  o.start(when);
  o.stop(when + 1.3);
}

/** Domuz homurtusu: kısa, burundan, iki üç kez. */
export function oink(e: AudioEngine, when: number, out: Out): void {
  const ctx = e.ctx!;
  const g = chain(e, out, when, 0.8);
  for (let i = 0; i < 2 + Math.floor(Math.random() * 2); i++) {
    const t = when + i * 0.18;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(190, t);
    o.frequency.linearRampToValueAtTime(140, t + 0.12);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 700;
    bp.Q.value = 3;
    const a = ctx.createGain();
    env(a.gain, t, 0.02, 0.18, 0.12);
    o.connect(bp).connect(a).connect(g);
    o.start(t);
    o.stop(t + 0.16);
  }
}

/** Tavuk gıdaklaması. */
export function cluck(e: AudioEngine, when: number, out: Out): void {
  for (let i = 0; i < 3; i++) tone(e, when + i * 0.11, out, 700 + Math.random() * 200, 0.08, 0.06, 'square', 0.7);
}

/** Arayüz tıkı: tahta düğme. */
export function click(e: AudioEngine, when: number, out: Out): void {
  tone(e, when, out, 900, 0.12, 0.04, 'triangle', 0.6);
  noiseHit(e, when, out, 2500, 2, 0.06, 0.02);
}

/** Bina yerleştirme: yere konan ağır yük. */
export function thud(e: AudioEngine, when: number, out: Out): void {
  tone(e, when, out, 110, 0.5, 0.25, 'sine', 0.5);
  noiseHit(e, when, out, 400, 1, 0.3, 0.15, 'lowpass');
}

/** Boru (lord habercisi): iki notalı kısa çağrı. */
export function horn(e: AudioEngine, when: number, out: Out): void {
  const ctx = e.ctx!;
  for (const [i, m, d] of [[0, 62, 0.25], [1, 69, 0.55]] as const) {
    const t = when + i * 0.3;
    const g = chain(e, out, t, d + 0.3);
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = midiHz(m);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(500, t);
    lp.frequency.linearRampToValueAtTime(2200, t + 0.08);
    const a = ctx.createGain();
    a.gain.setValueAtTime(0.0001, t);
    a.gain.exponentialRampToValueAtTime(0.16, t + 0.05);
    a.gain.setValueAtTime(0.14, t + d);
    a.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.2);
    o.connect(lp).connect(a).connect(g);
    o.start(t);
    o.stop(t + d + 0.25);
  }
}
