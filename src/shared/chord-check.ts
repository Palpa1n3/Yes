/** Listening to a strummed chord: which of its notes ring, which are missing and what else is
 *  sounding. Works on one short piece of microphone sound, on the device; nothing is stored or
 *  sent. An estimate, not a judge. Pure; tests/chordCheck.test.ts. */
import { shapeFrets } from './guitar';
import { QUIET } from './tuner';

const PITCHES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
/** Open strings, low E to high e, as MIDI note numbers. */
const OPEN = [40, 45, 50, 55, 59, 64];
/** How much sound one check needs (a power of two; about two thirds of a second). */
export const CHECK_SIZE = 32768;

const at = (a: ArrayLike<number>, i: number): number => a[i] ?? 0;

export function loudness(buf: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += at(buf, i) ** 2;
  return Math.sqrt(sum / Math.max(1, buf.length));
}

/** Strength of each frequency (in-place radix-2 FFT of a windowed copy). */
function spectrum(buf: ArrayLike<number>): Float64Array {
  let n = 1;
  while (n * 2 <= buf.length) n *= 2;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < n; i++)
    re[i] = at(buf, i) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const t = at(re, i);
      re[i] = at(re, j);
      re[j] = t;
    }
  }
  for (let len = 2; len <= n; len *= 2) {
    const step = (-2 * Math.PI) / len;
    for (let start = 0; start < n; start += len) {
      for (let k = 0; k < len / 2; k++) {
        const c = Math.cos(step * k);
        const s = Math.sin(step * k);
        const a = start + k;
        const b = a + len / 2;
        const x = at(re, b) * c - at(im, b) * s;
        const y = at(re, b) * s + at(im, b) * c;
        re[b] = at(re, a) - x;
        im[b] = at(im, a) - y;
        re[a] = at(re, a) + x;
        im[a] = at(im, a) + y;
      }
    }
  }
  const mag = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(at(re, i), at(im, i));
  return mag;
}

export interface HeardNote {
  midi: number;
  strength: number;
}

/** The notes being played: clear peaks that aren't just overtones of a lower note. */
export function notesIn(buf: ArrayLike<number>, sampleRate: number): HeardNote[] {
  return listen(buf, sampleRate).notes;
}

const midiOf = (hz: number): number => Math.round(69 + 12 * Math.log2(hz / 440));

/** The notes, and every pitch with a clear peak (overtones included). */
function listen(
  buf: ArrayLike<number>,
  sampleRate: number,
): { notes: HeardNote[]; sounding: Set<number> } {
  if (loudness(buf) < QUIET) return { notes: [], sounding: new Set() };
  const mag = spectrum(buf);
  const binHz = sampleRate / (mag.length * 2);
  const first = Math.max(2, Math.floor(75 / binHz));
  const last = Math.min(mag.length - 2, Math.ceil(700 / binHz));
  let top = 0;
  for (let i = first; i <= last; i++) top = Math.max(top, at(mag, i));
  const peaks: Array<{ hz: number; strength: number }> = [];
  for (let i = first; i <= last; i++) {
    const m = at(mag, i);
    if (m < top * 0.08) continue;
    // The strongest point of its own neighbourhood.
    if (m < at(mag, i - 1) || m <= at(mag, i + 1) || m < at(mag, i - 2) || m < at(mag, i + 2))
      continue;
    const a = at(mag, i - 1);
    const c = at(mag, i + 1);
    const d = a - 2 * m + c;
    const shift = d ? (0.5 * (a - c)) / d : 0;
    peaks.push({ hz: (i + shift) * binHz, strength: m / top });
  }
  const bases: Array<{ hz: number; strength: number }> = [];
  for (const p of peaks) {
    const overtone = bases.some((b) => {
      const h = Math.round(p.hz / b.hz);
      return (
        h >= 2 &&
        h <= 9 &&
        Math.abs(1200 * Math.log2(p.hz / (b.hz * h))) < 30 &&
        p.strength < b.strength * 1.3
      );
    });
    if (!overtone) bases.push(p);
  }
  return {
    notes: bases.map((b) => ({ midi: midiOf(b.hz), strength: b.strength })),
    sounding: new Set(peaks.map((p) => midiOf(p.hz))),
  };
}

export interface ChordCheck {
  chord: string;
  /** Note names of the chord that were heard, and those that weren't. */
  heard: string[];
  missing: string[];
  /** Notes sounding that aren't part of the chord. */
  extra: string[];
  ok: boolean;
  advice: string[];
}

const ordinal = (string: number): string =>
  ['6th', '5th', '4th', '3rd', '2nd', '1st'][string] ?? '';
const where = (string: number, fret: number): string =>
  `${ordinal(string)} string ${fret === 0 ? 'open' : `fret ${fret}`}`;

/** Compare what's sounding with a chord shape; null when nothing clear was heard. */
export function checkChord(
  chord: string,
  buf: ArrayLike<number>,
  sampleRate: number,
): ChordCheck | null {
  const frets = shapeFrets(chord);
  const { notes, sounding: peaks } = listen(buf, sampleRate);
  if (!frets || !notes.length) return null;
  const played = frets.flatMap((f, i) => (f === null ? [] : [{ i, f, midi: at(OPEN, i) + f }]));
  const wanted = [...new Set(played.map((p) => p.midi % 12))];
  const sounding = new Set(notes.map((n) => n.midi % 12));
  // A string can sit exactly on a lower string's overtone (F# over B): sound at its own pitch
  // counts, because the two can't be told apart.
  const there = (p: number): boolean =>
    sounding.has(p) || played.some((x) => x.midi % 12 === p && peaks.has(x.midi));
  const heard = wanted.filter(there);
  const missing = wanted.filter((p) => !there(p));
  const extra = [...sounding].filter((p) => !wanted.includes(p));
  const name = (p: number): string => PITCHES[p] ?? '?';

  const advice: string[] = [];
  for (const p of missing) {
    const spots = played.filter((x) => x.midi % 12 === p).map((x) => where(x.i, x.f));
    advice.push(
      `I didn’t hear ${name(p)} (${spots.join(', ')}). Check it is strummed and no finger is muting it.`,
    );
  }
  for (const p of extra) {
    // The likeliest slips: a string that should be skipped, or one not pressed down.
    const slip = frets
      .map((f, i) => ({ f, i }))
      .find(({ f, i }) => f !== 0 && at(OPEN, i) % 12 === p);
    advice.push(
      slip
        ? slip.f === null
          ? `I also heard ${name(p)}: that could be the ${ordinal(slip.i)} string, which you skip for ${chord}.`
          : `I also heard ${name(p)}: that could be the ${ordinal(slip.i)} string ringing open. Press fret ${slip.f} firmly.`
        : `I also heard ${name(p)}, which isn’t in ${chord}. Check your fingers are on the right frets.`,
    );
  }
  const ok = !missing.length && !extra.length;
  if (ok) advice.push(`That sounds like ${chord}. Nice.`);
  return {
    chord,
    heard: heard.map(name),
    missing: missing.map(name),
    extra: extra.map(name),
    ok,
    advice,
  };
}

/** Waits for a strum (a jump in loudness), then says when the chord has had time to ring. */
export class StrumWaiter {
  private level = 0;
  private due = 0;
  constructor(private readonly wait = 750) {}

  /** Feed the latest loudness; true when it's time to check the chord. */
  push(loud: number, now: number): boolean {
    const jumped = loud > QUIET * 2 && loud > this.level * 1.8;
    this.level = loud;
    if (jumped) this.due = now + this.wait;
    if (this.due && now >= this.due) {
      this.due = 0;
      return true;
    }
    return false;
  }
}
