/* Life › Guitar tuner: listens through the microphone while this page is open and shows which
 * string you played and whether to tighten or loosen it. The sound is never saved or sent. */
import { Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { TUNINGS, read, tuningById, type Reading } from '@shared/tuner';
import { listenForPitch, listenForStrums, type TunerListener } from '@renderer/lib/tunerMic';
import { checkChord, type ChordCheck } from '@shared/chord-check';
import { CHORD_NAMES, drawChord } from '@shared/guitar';
import { PlayInTime } from './PlayInTime';

const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';

/** Strum a chord and hear which of its notes came through. */
function ChordListen({ busy, onStart }: { busy: boolean; onStart(): void }) {
  const [chord, setChord] = useState('Em');
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ChordCheck | null>(null);
  const listener = useRef<TunerListener | null>(null);
  const wanted = useRef(chord);
  wanted.current = chord;

  const stop = () => {
    listener.current?.stop();
    listener.current = null;
    setOn(false);
  };
  const start = async () => {
    setError('');
    setResult(null);
    onStart();
    try {
      listener.current = await listenForStrums((sound, rate) =>
        setResult(checkChord(wanted.current, sound, rate)),
      );
      setOn(true);
    } catch {
      setError('Alton could not use the microphone. Allow it and try again.');
    }
  };
  // The tuner and the chord check don't listen at once.
  useEffect(() => {
    if (busy) stop();
  }, [busy]);
  useEffect(() => () => listener.current?.stop(), []);

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-line/70 bg-void/40 p-5">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-accent">
        Check a chord
      </h2>
      <p className="text-[13px] text-ice/70">
        Pick a chord, press listen, strum once and let it ring. It’s an estimate: a quiet room
        helps.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent"
          value={chord}
          onChange={(e) => {
            setChord(e.target.value);
            setResult(null);
          }}
          aria-label="Chord to check"
        >
          {CHORD_NAMES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <button className={pill} onClick={on ? stop : () => void start()}>
          {on ? <MicOff size={14} /> : <Mic size={14} />}
          {on ? 'Stop listening' : 'Listen'}
        </button>
      </div>
      <pre className="font-mono text-[12px] leading-tight text-ice/80">
        {drawChord(chord)?.diagram}
      </pre>
      {error && <p className="text-[13px] text-amber-300">{error}</p>}
      <div className="min-h-[2.5rem] text-[13px]" aria-live="polite">
        {result ? (
          <>
            <p className={result.ok ? 'text-emerald-300' : 'text-amber-300'}>
              Heard: {result.heard.join(' ') || 'none of its notes'}
              {result.missing.length ? ` · missing ${result.missing.join(' ')}` : ''}
              {result.extra.length ? ` · also ${result.extra.join(' ')}` : ''}
            </p>
            {result.advice.map((a) => (
              <p key={a} className="text-ice/80">
                {a}
              </p>
            ))}
          </>
        ) : (
          <p className="text-ice/60">{on ? 'Listening… strum the chord' : 'Not listening'}</p>
        )}
      </div>
    </div>
  );
}

export function TunerTab() {
  const [tuningId, setTuningId] = useState('standard');
  const [on, setOn] = useState(false);
  const [error, setError] = useState('');
  const [hz, setHz] = useState<number | null>(null);
  const listener = useRef<TunerListener | null>(null);
  const tuning = tuningById(tuningId);
  const reading: Reading | null = hz === null ? null : read(hz, tuning);

  const stop = () => {
    listener.current?.stop();
    listener.current = null;
    setOn(false);
    setHz(null);
  };
  const start = async () => {
    setError('');
    try {
      listener.current = await listenForPitch(setHz);
      setOn(true);
    } catch {
      setError('Alton could not use the microphone. Allow it and try again.');
    }
  };
  useEffect(() => () => listener.current?.stop(), []);

  // The needle: -50 to +50 cents across the bar.
  const pos = reading ? Math.max(-50, Math.min(50, reading.cents)) + 50 : 50;
  const colour =
    reading?.state === 'in-tune' ? 'bg-emerald-400' : reading ? 'bg-amber-400' : 'bg-line';

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 p-6">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-accent">Guitar tuner</h2>
      <p className="text-[13px] text-ice/70">
        Press start, then play one string at a time. Alton listens through the microphone while this
        page is open. The sound is only used to find the note: it is never saved or sent.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          className="rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent"
          value={tuningId}
          onChange={(e) => setTuningId(e.target.value)}
          aria-label="Tuning"
        >
          {TUNINGS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <button className={pill} onClick={on ? stop : () => void start()}>
          {on ? <MicOff size={14} /> : <Mic size={14} />}
          {on ? 'Stop' : 'Start'}
        </button>
      </div>
      {error && <p className="text-[13px] text-amber-300">{error}</p>}
      <div className="rounded-[12px] border border-line/70 bg-void/40 p-5 text-center">
        <div className="font-mono text-5xl text-ice">{reading ? reading.string : '–'}</div>
        <div className="mt-1 font-mono text-[12px] text-ice/60">
          {reading
            ? `${reading.hz} Hz · string ${reading.number} · ${reading.cents > 0 ? '+' : ''}${reading.cents} cents`
            : on
              ? 'Listening… play a string'
              : 'Not listening'}
        </div>
        <div className="relative mx-auto mt-4 h-3 w-full rounded-full bg-line/40">
          <div className="absolute left-1/2 top-[-4px] h-5 w-[2px] bg-ice/60" />
          <div
            className={`absolute top-[-2px] h-4 w-2 -translate-x-1/2 rounded-full transition-all ${colour}`}
            style={{ left: `${pos}%` }}
          />
        </div>
        <div className="mt-1 flex justify-between font-mono text-[10px] text-ice/50">
          <span>flat</span>
          <span>in tune</span>
          <span>sharp</span>
        </div>
        <p className="mt-3 min-h-[1.25rem] text-[13px] text-ice">{reading ? reading.advice : ''}</p>
      </div>
      <div className="flex flex-wrap gap-2 font-mono text-[11px] text-ice/60">
        {tuning.strings.map((st, i) => (
          <span
            key={st.name + i}
            className={`rounded border px-2 py-0.5 ${reading?.number === i + 1 ? 'border-accent text-accent' : 'border-line/50'}`}
          >
            {i + 1}: {st.name}
          </span>
        ))}
      </div>
      <ChordListen busy={on} onStart={stop} />
      <PlayInTime busy={on} onStart={stop} />
    </div>
  );
}
