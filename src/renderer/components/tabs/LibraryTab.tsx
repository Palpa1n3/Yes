/* Games › Library (Stage G): every installed game from every store, in the orbit look. Shows
 * what each store's scan found (including what couldn't be found), versions, moves, updates and
 * uninstalls, and links to a game's mods section. Read-only apart from games you add by hand. */
import { FolderOpen, FolderPlus, Puzzle, RefreshCw, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { STORE_LABEL, type LibraryGame, type LibraryState } from '@shared/game-library';
import type { Rdr2Result } from '@shared/rdr2';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { useUiStore, type TabId } from '@renderer/stores/uiStore';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const small =
  'inline-flex items-center gap-1 rounded-full border border-line/60 bg-void/40 px-2 py-0.5 text-[11px] text-ice/80 transition hover:border-accent hover:text-accent';

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

const when = (t: number): string =>
  t
    ? new Date(t).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'never';

/** Short notes about a game: moved, updated, uninstalled, protected. */
export function gameNotes(g: LibraryGame): string[] {
  const out: string[] = [];
  if (g.status === 'uninstalled') out.push(`Uninstalled (last seen ${when(g.lastSeen)})`);
  if (g.status === 'missing') out.push('Its folder isn’t there any more');
  if (g.updatedAt && g.previousVersion)
    out.push(`Updated ${when(g.updatedAt)} (was ${g.previousVersion})`);
  const moved = g.movedFrom?.at(-1);
  if (moved) out.push(`Moved from ${moved}`);
  if (g.locked) out.push('Protected by Xbox: most mods can’t be added');
  return out;
}

export function LibraryTab() {
  const [s, setS] = useState<LibraryState | null>(null);
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const load = useCallback(
    () =>
      void window.arc.library
        .state()
        .then((st) => {
          setS(st);
          // Never looked yet (first run): look now.
          if (!st.scannedAt && !st.scanning) void window.arc.library.refresh().then(setS);
        })
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    load();
    return window.arc.library.onChange(setS);
  }, [load]);

  const act = async (p: Promise<Rdr2Result>): Promise<void> => {
    const r = await p;
    setMsg(r);
    load();
  };
  const refresh = (): void => {
    setS((x) => (x ? { ...x, scanning: true } : x));
    void window.arc.library.refresh().then(setS);
  };

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (s?.games ?? []).filter((g) =>
      words.every((w) => `${g.name} ${STORE_LABEL[g.store]}`.toLowerCase().includes(w)),
    );
  }, [s, q]);

  if (!s) return <p className={`p-6 text-center text-ice/60 ${HALO}`}>Looking at your games…</p>;

  const installed = s.games.filter((g) => g.status === 'installed').length;
  const remove = (g: LibraryGame): void =>
    void askConfirm({
      title: `Take ${g.name} off the list?`,
      body: 'Only the list changes. No game files are touched.',
      confirm: 'Take it off',
    }).then((yes) => {
      if (yes) void act(window.arc.library.remove(g.key));
    });

  return (
    <div className="flex h-full min-h-0 flex-col gap-6 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Game library</h2>
        <p className="text-[13px] text-ice/60">
          {installed} installed game{installed === 1 ? '' : 's'} ·{' '}
          {s.scanning ? 'looking now…' : `last looked ${when(s.scannedAt)}`}
        </p>
        <div className="mt-3 flex justify-center gap-2">
          <button type="button" className={pill} disabled={s.scanning} onClick={refresh}>
            <RefreshCw size={12} className={s.scanning ? 'animate-spin' : ''} /> Look again
          </button>
          <button type="button" className={pill} onClick={() => void act(window.arc.library.add())}>
            <FolderPlus size={12} /> Add a game by hand
          </button>
        </div>
        {msg && (
          <p role="status" className={`mt-2 text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'}`}>
            {msg.message}
          </p>
        )}
      </div>

      <section aria-label="Stores">
        <Label>Stores</Label>
        <ul className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[13px]">
          {s.stores.map((st) => (
            <li key={st.store} className={HALO}>
              <b className={st.present ? 'text-ice' : 'text-ice/50'}>{STORE_LABEL[st.store]}</b>{' '}
              <span className={!st.ok ? 'text-amber' : st.present ? 'text-ice/70' : 'text-ice/45'}>
                {st.note}
              </span>
            </li>
          ))}
          {!s.stores.length && <li className="text-ice/60">Not looked yet. Press “Look again”.</li>}
        </ul>
      </section>

      <section aria-label="Games" className="flex min-h-0 flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <Label>Games</Label>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter games…"
            aria-label="Filter games"
            className="w-56 rounded-full border border-line/60 bg-void/50 px-3 py-1 text-[13px] text-ice placeholder:text-ice/40 focus:border-accent focus:outline-none"
          />
        </div>
        <ul className="flex flex-col divide-y divide-line/30">
          {shown.map((g) => {
            const notes = gameNotes(g);
            return (
              <li key={g.key} className={`flex items-start gap-3 py-2.5 ${HALO}`}>
                <div className="min-w-0 flex-1">
                  <div
                    className={`truncate text-[14px] ${g.status === 'installed' ? 'text-ice' : 'text-ice/50 line-through'}`}
                  >
                    {g.name}
                  </div>
                  <div className="truncate text-[12px] text-ice/55">
                    {STORE_LABEL[g.store]}
                    {g.version ? ` · ${g.version}` : ''}
                    {g.sizeGB ? ` · ${g.sizeGB} GB` : ''}
                    {g.dir ? ` · ${g.dir}` : ''}
                  </div>
                  {notes.map((n) => (
                    <div key={n} className="text-[12px] text-amber/90">
                      {n}
                    </div>
                  ))}
                </div>
                <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
                  {g.modTab && g.status === 'installed' && (
                    <button
                      type="button"
                      className={small}
                      aria-label={`Mods for ${g.name}`}
                      onClick={() => useUiStore.getState().setTab(g.modTab as TabId)}
                    >
                      <Puzzle size={11} /> Mods
                    </button>
                  )}
                  {g.status === 'installed' && g.dir && (
                    <button
                      type="button"
                      className={small}
                      aria-label={`Open the folder for ${g.name}`}
                      onClick={() => void act(window.arc.library.openFolder(g.key))}
                    >
                      <FolderOpen size={11} /> Folder
                    </button>
                  )}
                  {(g.store === 'manual' || g.status !== 'installed') && (
                    <button
                      type="button"
                      className={small}
                      aria-label={`Remove ${g.name} from the list`}
                      onClick={() => remove(g)}
                    >
                      <X size={11} /> Remove
                    </button>
                  )}
                </div>
              </li>
            );
          })}
          {!shown.length && (
            <li className="py-6 text-center text-[13px] text-ice/60">
              {s.games.length
                ? 'No games match that.'
                : s.scanning
                  ? 'Looking at every store…'
                  : 'No games found. If one is missing, add it by hand.'}
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}
