/* Life › Guitar tuner: strum along to a beat on screen and see how close you were. */
import { Mic, MicOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { PROGRESSIONS, PlayAlong, SPEEDS, type PlayView } from '@shared/play-along';
import { listenForOnsets, type TunerListener } from '@renderer/lib/tunerMic';

const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const select =
  'rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent';

export function PlayInTime({ busy, onStart }: { busy: boolean; onStart(): void }) {
  const [set, setSet] = useState<string>(PROGRESSIONS[0].id);
  const [bpm, setBpm] = useState<number>(60);
  const [view, setView] = useState<PlayView | null>(null);
  const [lines, setLines] = useState<string[]>([]);
  const [error, setError] = useState('');
  const session = useRef<{ listener: TunerListener; timer: number } | null>(null);
  const wanted = useRef(false);

  const stop = () => {
    wanted.current = false;
    if (session.current) {
      window.clearInterval(session.current.timer);
      session.current.listener.stop();
      session.current = null;
    }
    setView(null);
  };
  const start = async () => {
    stop();
    setError('');
    setLines([]);
    onStart();
    wanted.current = true;
    const chords = (PROGRESSIONS.find((p) => p.id === set) ?? PROGRESSIONS[0]).chords;
    let play: PlayAlong | null = null;
    try {
      const listener = await listenForOnsets((at) => play?.strum(at));
      // Stopped or left while the microphone was still opening.
      if (!wanted.current) return listener.stop();
      play = new PlayAlong(chords, bpm, performance.now());
      const timer = window.setInterval(() => {
        if (!play) return;
        const v = play.view(performance.now());
        if (v.done) {
          setLines(play.result().lines);
          stop();
        } else setView(v);
      }, 30);
      session.current = { listener, timer };
      setView(play.view(performance.now()));
    } catch {
      wanted.current = false;
      setError('Alton could not use the microphone. Allow it and try again.');
    }
  };
  useEffect(() => {
    if (busy) stop();
  }, [busy]);
  useEffect(() => () => stop(), []);

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-line/70 bg-void/40 p-5">
      <h2 className="font-mono text-[11px] uppercase tracking-[0.3em] text-accent">Play in time</h2>
      <p className="text-[13px] text-ice/70">
        Four counts to get ready, then strum once on every beat. Each chord lasts four beats. It
        checks your timing, not the chord.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <select
          className={select}
          value={set}
          onChange={(e) => setSet(e.target.value)}
          aria-label="Chords to play"
          disabled={!!view}
        >
          {PROGRESSIONS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <select
          className={select}
          value={bpm}
          onChange={(e) => setBpm(Number(e.target.value))}
          aria-label="Speed"
          disabled={!!view}
        >
          {SPEEDS.map((s) => (
            <option key={s} value={s}>
              {s} beats a minute
            </option>
          ))}
        </select>
        <button className={pill} onClick={view ? stop : () => void start()}>
          {view ? <MicOff size={14} /> : <Mic size={14} />}
          {view ? 'Stop' : 'Start playing'}
        </button>
      </div>
      {view && (
        <div className="text-center">
          <div className="font-mono text-5xl text-ice">
            {view.countIn ? view.countIn : view.chord}
          </div>
          <div className="mt-1 text-[12px] text-ice/60">
            {view.countIn ? `Get ready for ${view.chord}` : view.next ? `next ${view.next}` : ''}
          </div>
          <div className="mt-3 flex justify-center gap-3" aria-hidden>
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={`h-4 w-4 rounded-full ${view.beat === n ? 'bg-accent' : 'bg-line/40'}`}
              />
            ))}
          </div>
        </div>
      )}
      {error && <p className="text-[13px] text-amber-300">{error}</p>}
      <div className="text-[13px] text-ice" aria-live="polite">
        {lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </div>
    </div>
  );
}
