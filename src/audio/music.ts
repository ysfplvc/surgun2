import type { SeasonId } from '../data/calendar';
import type { AudioEngine } from './engine';
import { drone, flute, pluck } from './synth';

/**
 * Üretken ortaçağ müziği (M7): ud arpejleri, kaval ezgisi ve dem.
 * Her parça birkaç cümleden oluşur; parçalar arasında uzun sessizlikler bırakılır
 * (sürekli müzik yorar). Mevsim makamı ve hızı belirler; kış daha ağır ve hüzünlüdür.
 */

const MODES = {
  dorian: [0, 2, 3, 5, 7, 9, 10],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  ionian: [0, 2, 4, 5, 7, 9, 11],
};

interface SeasonStyle {
  root: number;
  mode: readonly number[];
  bpm: number;
  /** Kavalın çalma olasılığı (cümle başına). */
  flute: number;
}

const STYLES: Record<SeasonId, SeasonStyle> = {
  spring: { root: 62, mode: MODES.dorian, bpm: 76, flute: 0.75 },
  summer: { root: 67, mode: MODES.mixolydian, bpm: 82, flute: 0.8 },
  autumn: { root: 57, mode: MODES.aeolian, bpm: 70, flute: 0.6 },
  winter: { root: 62, mode: MODES.aeolian, bpm: 58, flute: 0.4 },
};

/** Akor dizileri (makamın derece numaraları). */
const PROGRESSIONS = [
  [0, 6, 3, 0],
  [0, 3, 4, 0],
  [0, 6, 5, 6],
  [0, 2, 3, 4],
  [0, 4, 6, 0],
  [5, 6, 0, 0],
];

/** Ud kalıpları: 3/4 ölçüde altı sekizlik, akor içi adım (0 kök, 2 üçlü, 4 beşli, 7 oktav). */
const ARPS = [
  [0, 4, 7, 4, 2, 4],
  [0, 2, 4, 7, 4, 2],
  [0, null, 4, 7, null, 4],
  [0, 4, 2, 4, 7, 4],
];

/** Kaval ritimleri (vuruş). Her ölçü 3 vuruş. */
const RHYTHMS = [
  [2, 1],
  [1, 1, 1],
  [3],
  [1, 0.5, 0.5, 1],
  [1.5, 0.5, 1],
];

const pick = <T>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)]!;

function note(root: number, mode: readonly number[], degree: number): number {
  const n = mode.length;
  const oct = Math.floor(degree / n);
  const d = ((degree % n) + n) % n;
  return root + oct * 12 + mode[d]!;
}

export class MusicPlayer {
  private restUntil = 0;
  private started = false;

  update(e: AudioEngine, season: SeasonId): void {
    if (!e.ready) return;
    const now = e.now;
    if (!this.started) {
      this.started = true;
      this.restUntil = now + 4;
    }
    if (now < this.restUntil) return;
    if (e.settings.music <= 0.001 || e.settings.muted) {
      this.restUntil = now + 5;
      return;
    }
    const end = this.playPiece(e, now + 0.3, STYLES[season]);
    this.restUntil = end + 25 + Math.random() * 35;
  }

  /** Bir parçayı baştan sona zamanlar; bitiş zamanını döndürür. */
  private playPiece(e: AudioEngine, start: number, style: SeasonStyle): number {
    const beat = 60 / style.bpm;
    const bar = beat * 3;
    const phrases = 3 + Math.floor(Math.random() * 2);
    const out = { bus: e.music, wet: 0.5 };
    let t = start;
    let melody = 7 + Math.floor(Math.random() * 3); // kavalın başladığı derece (bir oktav yukarıda)
    for (let p = 0; p < phrases; p++) {
      const prog = pick(PROGRESSIONS);
      const arp = pick(ARPS);
      const phraseLen = bar * prog.length;
      // Dem: cümle boyunca kök ve beşli.
      drone(e, t, style.root - 24, phraseLen + bar * 0.5, { ...out, gain: 0.8 });
      const withFlute = p > 0 && Math.random() < style.flute;
      for (let b = 0; b < prog.length; b++) {
        const chord = prog[b]!;
        const bt = t + b * bar;
        // Ud
        arp.forEach((step, i) => {
          if (step === null) return;
          const deg = chord + (step === 7 ? 7 : step);
          const midi = note(style.root - 12, style.mode, deg);
          pluck(e, bt + i * (beat / 2) + (Math.random() - 0.5) * 0.012, midi, { ...out, gain: i === 0 ? 0.9 : 0.6, pan: -0.25 }, i === 0 ? 2.2 : 1.4);
        });
        // Kaval: güçlü vuruşlarda akor notalarına yaslanan rastgele yürüyüş.
        if (withFlute) {
          const rhythm = pick(RHYTHMS);
          let off = 0;
          rhythm.forEach((len, i) => {
            if (i === 0) {
              // İlk vuruşta akorun bir notasına çekil.
              const targets = [chord + 7, chord + 9, chord + 11];
              melody = targets.reduce((a, c) => (Math.abs(c - melody) < Math.abs(a - melody) ? c : a), targets[0]!);
            } else melody += pick([-1, -1, 1, 1, 2, -2, 0]);
            melody = Math.max(5, Math.min(14, melody));
            flute(e, bt + off * beat, note(style.root, style.mode, melody), len * beat * 0.92, { ...out, gain: 0.85, pan: 0.2 });
            off += len;
          });
        }
      }
      t += phraseLen;
    }
    // Kapanış: kök notada uzun bir tel.
    pluck(e, t, note(style.root - 12, style.mode, 0), { ...out, gain: 0.9 }, 3);
    drone(e, t - bar * 0.2, style.root - 24, bar * 2, { ...out, gain: 0.6 });
    return t + bar * 2;
  }
}
