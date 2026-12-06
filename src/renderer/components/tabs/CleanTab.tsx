/* Games › Clean Mods (Stage J): look through a game's folder, tick mod files, and move them to
 * quarantine. Nothing is deleted, and files can be put back. Unknown files, the game's own files
 * and your data can't be ticked. Moving needs two steps here, the second one typing the game's
 * name: only this screen can do it (not voice, agents or the phone). */
import { History, RotateCcw, ScanSearch } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  KIND_LABEL,
  isMovable,
  type CleanGame,
  type CleanPrepared,
  type CleanResult,
  type CleanScan,
  type FileKind,
  type QuarantineBatch,
} from '@shared/clean-mods';
import { cleanError } from './BrowseTab';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const small =
  'inline-flex items-center gap-1 rounded-full border border-line/60 bg-void/40 px-2 py-0.5 text-[11px] text-ice/80 transition hover:border-accent hover:text-accent disabled:opacity-40';
const field =
  'rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent';
const TONE: Record<FileKind, string> = {
  mod: 'text-accent',
  likely: 'text-amber',
  unknown: 'text-ice/55',
  game: 'text-ice/40',
  yours: 'text-ok',
};
const SHOWN = 200;

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

const size = (b: number): string =>
  b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

export function CleanTab() {
  const [games, setGames] = useState<CleanGame[] | null>(null);
  const [key, setKey] = useState('');
  const [scan, setScan] = useState<CleanScan | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<CleanResult | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState<FileKind | 'all'>('all');
  const [more, setMore] = useState(1);
  const [prep, setPrep] = useState<CleanPrepared | null>(null);
  const [typed, setTyped] = useState('');
  const [history, setHistory] = useState<QuarantineBatch[]>([]);

  const loadHistory = useCallback(
    () =>
      void window.arc.clean
        .history()
        .then(setHistory)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    loadHistory();
    void window.arc.clean
      .games()
      .then((g) => {
        setGames(g);
        setKey((k) => k || (g.find((x) => x.supported)?.key ?? g[0]?.key ?? ''));
      })
      .catch(() => setGames([]));
  }, [loadHistory]);

  const game = games?.find((g) => g.key === key);
  const reset = (): void => {
    setScan(null);
    setTicked(new Set());
    setPrep(null);
    setTyped('');
    setMore(1);
  };
  const run = (keepMsg = false): void => {
    reset();
    if (!keepMsg) setMsg(null);
    setBusy(true);
    void window.arc.clean
      .scan(key)
      .then((s) => {
        setScan(s);
        if (!s.ok) setMsg({ ok: false, message: s.message });
      })
      .catch((e: unknown) => setMsg({ ok: false, message: cleanError(e) }))
      .finally(() => setBusy(false));
  };

  const shown = useMemo(
    () => (scan?.files ?? []).filter((f) => filter === 'all' || f.kind === filter),
    [scan, filter],
  );
  const movable = useMemo(() => (scan?.files ?? []).filter((f) => isMovable(f.kind)), [scan]);
  const tickedSize = useMemo(
    () => (scan?.files ?? []).filter((f) => ticked.has(f.path)).reduce((n, f) => n + f.size, 0),
    [scan, ticked],
  );
  const toggle = (path: string): void => {
    setPrep(null);
    setTicked((t) => {
      const n = new Set(t);
      if (n.has(path)) n.delete(path);
      else n.add(path);
      return n;
    });
  };

  if (!games) return <p className={`p-6 text-center text-ice/60 ${HALO}`}>Finding your games…</p>;
  const supported = games.filter((g) => g.supported);
  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Clean Mods</h2>
        <p className="text-[13px] text-ice/60">
          Look through a game’s folder and move mod leftovers to quarantine. Nothing is deleted, you
          can put it all back, and files Alton doesn’t recognise are never touched.
        </p>
        {msg && (
          <p role="status" className={`mt-2 text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'}`}>
            {msg.message}
          </p>
        )}
      </div>

      {!supported.length ? (
        <p className={`text-center text-[13px] text-ice/60 ${HALO}`}>
          None of your installed games are ones Clean Mods knows yet (Cyberpunk 2077, Skyrim, Red
          Dead Redemption 2 and Sons of the Forest). It won’t guess at other games’ folders.
        </p>
      ) : (
        <div className="flex flex-wrap items-center justify-center gap-2">
          <select
            aria-label="Game"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              reset();
              setMsg(null);
            }}
            className={field}
          >
            {supported.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            className={pill}
            disabled={busy || !game?.supported}
            onClick={() => run()}
          >
            <ScanSearch size={12} /> {busy ? 'Looking…' : 'Scan'}
          </button>
        </div>
      )}

      {scan?.ok && (
        <section aria-label="Scan results" className={`flex flex-col gap-2 ${HALO}`}>
          <p className="text-center text-[13px] text-ice/70">{scan.message}</p>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            {(['all', 'mod', 'likely', 'unknown', 'game', 'yours'] as const).map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                className={`${small} ${filter === k ? 'border-accent text-accent' : ''}`}
                onClick={() => {
                  setFilter(k);
                  setMore(1);
                }}
              >
                {k === 'all'
                  ? `All (${scan.files.length.toLocaleString('en-GB')})`
                  : `${KIND_LABEL[k]} (${scan.counts[k].toLocaleString('en-GB')})`}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className={small}
              onClick={() => {
                setPrep(null);
                setTicked(new Set(scan.files.filter((f) => f.kind === 'mod').map((f) => f.path)));
              }}
            >
              Tick the sure mod files ({scan.counts.mod.toLocaleString('en-GB')})
            </button>
            <button
              type="button"
              className={small}
              onClick={() => {
                setPrep(null);
                setTicked(new Set());
              }}
            >
              Clear ticks
            </button>
            <span className="text-[12px] text-ice/55">
              {ticked.size.toLocaleString('en-GB')} ticked ({size(tickedSize)}) of{' '}
              {movable.length.toLocaleString('en-GB')} that can be moved
            </span>
          </div>
          <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
            {shown.slice(0, SHOWN * more).map((f) => {
              const can = isMovable(f.kind);
              return (
                <li key={f.path} className="flex items-center gap-2 py-1">
                  <input
                    type="checkbox"
                    aria-label={`Tick ${f.path}`}
                    disabled={!can}
                    checked={ticked.has(f.path)}
                    onChange={() => toggle(f.path)}
                  />
                  <span className="min-w-0 flex-1 truncate text-ice" title={f.path}>
                    {f.path}
                  </span>
                  <span className={`shrink-0 text-[11px] ${TONE[f.kind]}`} title={f.why}>
                    {can ? KIND_LABEL[f.kind] : `${KIND_LABEL[f.kind]} · protected`}
                  </span>
                  <span className="w-16 shrink-0 text-right text-[11px] text-ice/45">
                    {size(f.size)}
                  </span>
                </li>
              );
            })}
          </ul>
          {shown.length > SHOWN * more && (
            <button
              type="button"
              className={`${pill} mx-auto`}
              onClick={() => setMore((m) => m + 1)}
            >
              Show more ({(shown.length - SHOWN * more).toLocaleString('en-GB')} left)
            </button>
          )}

          {!prep && (
            <button
              type="button"
              className={`${pill} mx-auto`}
              disabled={!ticked.size || busy}
              onClick={() => {
                setBusy(true);
                setMsg(null);
                void window.arc.clean
                  .prepare(key, [...ticked])
                  .then((p) => {
                    if (p.ok) setPrep(p);
                    else setMsg({ ok: false, message: p.message });
                  })
                  .catch((e: unknown) => setMsg({ ok: false, message: cleanError(e) }))
                  .finally(() => setBusy(false));
              }}
            >
              Review the {ticked.size.toLocaleString('en-GB')} ticked files…
            </button>
          )}
          {prep && (
            <div
              role="group"
              aria-label="Confirm moving to quarantine"
              className="mx-auto flex max-w-xl flex-col gap-2 rounded-[10px] border border-amber/50 bg-void/60 p-3 text-center"
            >
              <p className="text-[13px] text-ice">{prep.message}</p>
              <p className="text-[12px] text-ice/60">
                They move to Alton’s quarantine folder, not the bin, and can be put back from
                History below. To go ahead, type the game’s name: <b>{prep.gameName}</b>
              </p>
              <input
                aria-label="Type the game’s name"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                className={`${field} text-center`}
                placeholder={prep.gameName}
              />
              <div className="flex justify-center gap-2">
                <button
                  type="button"
                  className={pill}
                  disabled={
                    busy || typed.trim().toLowerCase() !== (prep.gameName ?? '').toLowerCase()
                  }
                  onClick={() => {
                    setBusy(true);
                    void window.arc.clean
                      .quarantine(prep.token ?? '', typed)
                      .then((r) => {
                        setMsg(r);
                        loadHistory();
                        if (r.ok) run(true);
                        else setPrep(null);
                      })
                      .catch((e: unknown) => setMsg({ ok: false, message: cleanError(e) }))
                      .finally(() => setBusy(false));
                  }}
                >
                  Move to quarantine
                </button>
                <button
                  type="button"
                  className={pill}
                  onClick={() => {
                    setPrep(null);
                    setTyped('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      <section aria-label="History" className={`flex flex-col gap-1 ${HALO}`}>
        <Label>
          <History size={11} className="mr-1 inline" /> History
        </Label>
        {!history.length && (
          <p className="text-[13px] text-ice/55">Nothing has been moved to quarantine yet.</p>
        )}
        <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
          {history.slice(0, 20).map((b) => (
            <li key={b.id} className="flex items-center gap-3 py-1.5">
              <div className="min-w-0 flex-1">
                <div className="truncate text-ice">
                  {b.gameName} · {b.files.length.toLocaleString('en-GB')} file
                  {b.files.length === 1 ? '' : 's'}
                </div>
                <div className="text-[12px] text-ice/55">
                  {new Date(b.at).toLocaleString('en-GB')}
                  {b.restoredAt
                    ? ` · put back ${new Date(b.restoredAt).toLocaleDateString('en-GB')}${b.notRestored?.length ? ` (${b.notRestored.length} stayed)` : ''}`
                    : ''}
                </div>
              </div>
              <button
                type="button"
                className={small}
                aria-label={`Put back ${b.gameName} ${new Date(b.at).toLocaleString('en-GB')}`}
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void window.arc.clean
                    .restore(b.id)
                    .then((r) => {
                      setMsg(r);
                      loadHistory();
                    })
                    .catch((e: unknown) => setMsg({ ok: false, message: cleanError(e) }))
                    .finally(() => setBusy(false));
                }}
              >
                <RotateCcw size={11} /> Put back
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
