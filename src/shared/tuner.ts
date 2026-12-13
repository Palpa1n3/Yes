/** A guitar tuner: finds the pitch in a short piece of microphone sound and says which string it
 *  is closest to and how far off. No downloads; the sound is only analysed on the device and never
 *  stored or sent. Pure; tests/tuner.test.ts. */

export interface Tuning {
  id: string;
  label: string;
  /** Strings from low to high: note name and frequency in Hz. */
  strings: Array<{ name: string; hz: number }>;
}

const hzOf = (semitonesFromA4: number): number => 440 * 2 ** (semitonesFromA4 / 12);
const s = (name: string, fromA4: number) => ({ name, hz: Math.round(hzOf(fromA4) * 100) / 100 });

export const TUNINGS: Tuning[] = [
  {
    id: 'standard',
    label: 'Standard (E A D G B E)',
    strings: [s('E2', -29), s('A2', -24), s('D3', -19), s('G3', -14), s('B3', -10), s('E4', -5)],
  },
  {
    id: 'drop-d',
    label: 'Drop D (D A D G B E)',
    strings: [s('D2', -31), s('A2', -24), s('D3', -19), s('G3', -14), s('B3', -10), s('E4', -5)],
  },
  {
    id: 'half-down',
    label: 'Half step down (Eb Ab Db Gb Bb Eb)',
    strings: [
      s('Eb2', -30),
      s('Ab2', -25),
      s('Db3', -20),
      s('Gb3', -15),
      s('Bb3', -11),
      s('Eb4', -6),
    ],
  },
  {
    id: 'dadgad',
    label: 'DADGAD',
    strings: [s('D2', -31), s('A2', -24), s('D3', -19), s('G3', -14), s('A3', -12), s('D4', -7)],
  },
];

export function tuningById(id: string): Tuning {
  return TUNINGS.find((t) => t.id === id) ?? (TUNINGS[0] as Tuning);
}

/** Lowest and highest pitch looked for (below the low E of a drop tuning, above the 12th fret). */
export const MIN_HZ = 60;
export const MAX_HZ = 700;

/** Loudness below which we treat the room as quiet and say nothing. */
export const QUIET = 0.01;

/**
 * The pitch of a piece of sound in Hz, or null when it is too quiet or has no clear pitch.
 * Normalised autocorrelation: for each delay, how well the sound matches itself; the first strong
 * peak is the pitch (the first one avoids picking an octave too low).
 */
export function detectPitch(buf: ArrayLike<number>, sampleRate: number): number | null {
  const x = Float64Array.from(buf);
  const n = x.length;
  const at = (a: Float64Array, i: number): number => a[i] ?? 0;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += at(x, i) ** 2;
  if (Math.sqrt(sum / Math.max(1, n)) < QUIET) return null;

  const minLag = Math.max(2, Math.floor(sampleRate / MAX_HZ));
  const maxLag = Math.min(n - 1, Math.ceil(sampleRate / MIN_HZ));
  if (maxLag <= minLag + 2) return null;

  const corr = new Float64Array(maxLag + 2);
  const cr = (i: number): number => corr[i] ?? 0;
  for (let lag = minLag - 1; lag <= maxLag + 1; lag++) {
    let c = 0;
    let e1 = 0;
    let e2 = 0;
    const end = n - lag;
    for (let i = 0; i < end; i++) {
      c += at(x, i) * at(x, i + lag);
      e1 += at(x, i) ** 2;
      e2 += at(x, i + lag) ** 2;
    }
    const d = Math.sqrt(e1 * e2);
    corr[lag] = d > 0 ? c / d : 0;
  }

  // The best peak overall, then the first peak that is nearly as good (not a lower octave).
  let best = 0;
  for (let lag = minLag; lag <= maxLag; lag++) best = Math.max(best, cr(lag));
  if (best < 0.8) return null;
  let pick = -1;
  for (let lag = minLag; lag <= maxLag; lag++) {
    const isPeak = cr(lag) >= cr(lag - 1) && cr(lag) > cr(lag + 1);
    if (isPeak && cr(lag) >= best * 0.9) {
      pick = lag;
      break;
    }
  }
  if (pick < 0) return null;

  // Refine between samples with a parabola through the peak and its neighbours.
  const a = cr(pick - 1);
  const b = cr(pick);
  const c = cr(pick + 1);
  const denom = a - 2 * b + c;
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0;
  const lag = pick + Math.max(-1, Math.min(1, shift));
  return sampleRate / lag;
}

export interface Reading {
  hz: number;
  /** The closest string of the tuning. */
  string: string;
  /** Position 1 (lowest string) to 6. */
  number: number;
  target: number;
  /** How far off in cents (100 cents is one fret); negative is flat, positive sharp. */
  cents: number;
  /** 'in-tune' within 5 cents. */
  state: 'in-tune' | 'flat' | 'sharp';
  /** What to do, in plain words. */
  advice: string;
}

export const IN_TUNE_CENTS = 5;

export function centsOff(hz: number, target: number): number {
  return Math.round(1200 * Math.log2(hz / target) * 10) / 10;
}

/** Which string a pitch is closest to (by distance in cents) and how to move it. */
export function read(hz: number, tuning: Tuning): Reading {
  let idx = 0;
  const first = tuning.strings[0] as { name: string; hz: number };
  let bestAbs = Infinity;
  tuning.strings.forEach((st, i) => {
    const d = Math.abs(1200 * Math.log2(hz / st.hz));
    if (d < bestAbs) {
      bestAbs = d;
      idx = i;
    }
  });
  const st = tuning.strings[idx] ?? first;
  const cents = centsOff(hz, st.hz);
  const state = Math.abs(cents) <= IN_TUNE_CENTS ? 'in-tune' : cents < 0 ? 'flat' : 'sharp';
  const advice =
    state === 'in-tune'
      ? `${st.name} is in tune.`
      : state === 'flat'
        ? `${st.name} is flat. Tighten the string a little.`
        : `${st.name} is sharp. Loosen the string a little.`;
  return {
    hz: Math.round(hz * 10) / 10,
    string: st.name,
    number: idx + 1,
    target: st.hz,
    cents,
    state,
    advice,
  };
}

/** Smooths readings so the needle does not jump: the median of the last few pitches. */
export class Steady {
  private last: number[] = [];
  constructor(private readonly size = 5) {}
  push(hz: number | null): number | null {
    if (hz === null) {
      this.last = [];
      return null;
    }
    this.last.push(hz);
    if (this.last.length > this.size) this.last.shift();
    const sorted = [...this.last].sort((x, y) => x - y);
    return sorted[Math.floor(sorted.length / 2)] ?? null;
  }
}
