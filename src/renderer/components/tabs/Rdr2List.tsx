/* "Set up a list" and "Check for updates" on the Red Dead page. Paste a mod list; Alton finds
 * each mod, marks what you already have, gets the rest, and installs them all after one yes. */
import { ExternalLink, ListChecks, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import type { BatchItem, BatchView, Rdr2Result } from '@shared/rdr2';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const small =
  'rounded-full border border-line/70 px-2 py-0.5 text-[11px] text-ice/80 hover:border-accent hover:text-accent disabled:opacity-40';

const WORDS: Record<BatchItem['state'], { label: string; tone: string }> = {
  looking: { label: 'Looking…', tone: 'text-ice/60' },
  found: { label: 'Will set up', tone: 'text-accent' },
  unsure: { label: 'Is this it?', tone: 'text-amber' },
  'not-found': { label: 'Not found', tone: 'text-amber' },
  have: { label: 'Already have', tone: 'text-ok' },
  update: { label: 'Update', tone: 'text-accent' },
  choice: { label: 'Other choice', tone: 'text-ice/50' },
  'by-hand': { label: 'By hand', tone: 'text-amber' },
  getting: { label: 'Getting…', tone: 'text-ice/70' },
  'waiting-download': { label: 'Waiting for download', tone: 'text-amber' },
  ready: { label: 'Ready', tone: 'text-ok' },
  installed: { label: 'Installed', tone: 'text-ok' },
  failed: { label: 'Didn’t work', tone: 'text-amber' },
  skipped: { label: 'Skipped', tone: 'text-ice/50' },
};

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

function Row({
  it,
  busy,
  onChoose,
}: {
  it: BatchItem;
  busy: boolean;
  onChoose(pick: { modId?: number; repo?: string } | 'install' | 'skip'): void;
}) {
  const w = WORDS[it.state];
  const where = it.match
    ? it.match.source === 'github'
      ? `GitHub: ${it.match.repo}`
      : `Nexus: ${it.match.name}${it.match.author ? ` by ${it.match.author}` : ''}`
    : it.scriptHook
      ? 'Script Hook’s own site'
      : '';
  const versions =
    it.have || it.latest
      ? ` · ${it.have ? `yours ${it.have}` : ''}${it.have && it.latest ? ', ' : ''}${it.latest ? `newest ${it.latest}` : ''}`
      : '';
  return (
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line/30 py-2 ${HALO}`}
    >
      <span className={`w-36 shrink-0 font-mono text-[11px] uppercase tracking-[0.12em] ${w.tone}`}>
        {w.label}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-[14px] text-ice">{it.text}</div>
        <div className="truncate text-[12px] text-ice/55">
          {where}
          {versions}
          {it.message ? ` · ${it.message}` : ''}
          {it.preview
            ? ` · ${it.preview.files.length} files${it.preview.replaces.length ? `, replaces ${it.preview.replaces.length}` : ''}${it.preview.missing.length ? ', needs more (see Set up a mod)' : ''}`
            : ''}
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-1">
        {it.link && (
          <button
            type="button"
            className={small}
            onClick={() => void window.arc.app.openUrl(it.link ?? '')}
          >
            <ExternalLink size={11} className="inline" /> Open page
          </button>
        )}
        {it.state === 'unsure' && it.others.length > 0 && (
          <select
            aria-label={`Other matches for ${it.text}`}
            className="rounded-full border border-line/70 bg-void/60 px-2 py-0.5 text-[11px] text-ice"
            disabled={busy}
            value=""
            onChange={(e) => {
              const [kind, v] = e.target.value.split(':');
              if (kind === 'n') onChoose({ modId: Number(v) });
              if (kind === 'g') onChoose({ repo: e.target.value.slice(2) });
            }}
          >
            <option value="">Something else…</option>
            {it.others.map((o) => (
              <option
                key={o.repo ?? o.modId}
                value={o.source === 'github' ? `g:${o.repo}` : `n:${o.modId}`}
              >
                {o.name} ({o.source === 'github' ? 'GitHub' : 'Nexus'})
              </option>
            ))}
          </select>
        )}
        {['unsure', 'have', 'choice', 'skipped'].includes(it.state) &&
          (it.match || it.scriptHook) && (
            <button
              type="button"
              className={small}
              disabled={busy}
              onClick={() => onChoose('install')}
            >
              {it.state === 'unsure'
                ? 'Yes, this one'
                : it.state === 'have'
                  ? 'Install anyway'
                  : 'Use this one'}
            </button>
          )}
        {['found', 'unsure', 'update', 'failed'].includes(it.state) && (
          <button type="button" className={small} disabled={busy} onClick={() => onChoose('skip')}>
            Skip
          </button>
        )}
      </div>
    </li>
  );
}

/** The list channels a game provides (RDR2: Alton installs; Skyrim: Vortex installs, so there's
 *  no listInstall and "installed" means Vortex has it). */
export interface ListApi {
  listFind(text: string): Promise<BatchView>;
  listChoose(
    key: string,
    pick: { modId?: number; repo?: string } | 'install' | 'skip',
  ): Promise<BatchView>;
  listStart(): Promise<BatchView>;
  listCancel(): Promise<BatchView>;
  listView(): Promise<BatchView>;
  checkUpdates(): Promise<BatchView>;
  listInstall?(): Promise<{ result: Rdr2Result; view: BatchView }>;
}

export function Rdr2List({
  blocked,
  ensureWritable,
  onChanged,
  api = window.arc.rdr2,
  intro,
  freeHint,
  example,
}: {
  /** Why changes can't happen right now ('' when they can). */
  blocked: string;
  /** Before changing files: ask for the one-time folder permission if it's needed. */
  ensureWritable(): Promise<boolean>;
  onChanged(): void;
  api?: ListApi;
  intro?: string;
  freeHint?: string;
  example?: string;
}) {
  const [text, setText] = useState('');
  const [view, setView] = useState<BatchView | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);

  // While Alton is getting mods, keep the list fresh.
  useEffect(() => {
    if (!view?.running) return;
    const t = setInterval(() => void api.listView().then(setView), 1200);
    return () => clearInterval(t);
  }, [view?.running, api]);

  const go = useCallback(async (p: Promise<BatchView>) => {
    setBusy(true);
    setMsg(null);
    try {
      setView(await p);
    } finally {
      setBusy(false);
    }
  }, []);

  const items = view?.items ?? [];
  const todo = items.filter((i) => i.state === 'found' || i.state === 'update').length;
  const ready = items.filter((i) => i.state === 'ready');
  const running = !!view?.running;

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <Label>Set up a list</Label>
      <p className={`mt-1 text-[13px] text-ice/60 ${HALO}`}>
        {intro ??
          'Paste your mod list: names, Nexus or GitHub links, headings and “or” choices are all fine. Alton finds each one, skips what you already have, and asks before installing.'}
      </p>
      <textarea
        aria-label="Mod list"
        className="mt-3 h-28 w-full rounded-[10px] border border-line/70 bg-void/50 p-3 font-mono text-[12px] text-ice outline-none focus:border-accent"
        placeholder={
          example ??
          'Rampage Trainer https://www.nexusmods.com/reddeadredemption2/mods/233\nBetter Horses\n…'
        }
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="mt-2 flex flex-wrap gap-2">
        <button
          type="button"
          className={pill}
          disabled={busy || running || !text.trim()}
          onClick={() => void go(api.listFind(text))}
        >
          <ListChecks size={12} /> Find them
        </button>
        <button
          type="button"
          className={pill}
          disabled={busy || running}
          onClick={() => void go(api.checkUpdates())}
        >
          <RefreshCw size={12} /> Check for updates
        </button>
      </div>

      {busy && (
        <p className={`mt-2 text-[13px] text-ice/70 ${HALO}`} role="status">
          Looking…
        </p>
      )}
      {msg && (
        <p
          role="status"
          className={`mt-2 text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'} ${HALO}`}
        >
          {msg.message}
        </p>
      )}

      {items.length > 0 && (
        <>
          <ul className="mt-3">
            {items.map((it) => (
              <Row
                key={it.key}
                it={it}
                busy={busy || running}
                onChoose={(pick) => void go(api.listChoose(it.key, pick))}
              />
            ))}
          </ul>
          {blocked && !running && (
            <p className={`mt-3 text-[13px] text-amber ${HALO}`} role="status">
              {blocked}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {running ? (
              <>
                <span className={`text-[13px] text-ice/70 ${HALO}`}>
                  {view?.premium === false
                    ? (freeHint ??
                      'Free Nexus account: press “Manual download” on each page that opens; Alton picks it up from Downloads.')
                    : 'Getting them…'}
                </span>
                <button type="button" className={pill} onClick={() => void go(api.listCancel())}>
                  Stop
                </button>
              </>
            ) : (
              <>
                {todo > 0 && (
                  <button
                    type="button"
                    className={pill}
                    disabled={busy || !!blocked}
                    onClick={() => void go(api.listStart())}
                  >
                    {view?.mode === 'updates'
                      ? `Get ${todo} update${todo === 1 ? '' : 's'}`
                      : `Get ${todo} mod${todo === 1 ? '' : 's'}`}
                  </button>
                )}
                {ready.length > 0 && (
                  <button
                    type="button"
                    className={pill}
                    disabled={busy || !!blocked}
                    onClick={async () => {
                      if (!(await ensureWritable())) return;
                      const replaces = ready.reduce(
                        (n, i) => n + (i.preview?.replaces.length ?? 0),
                        0,
                      );
                      void askConfirm({
                        title: `Install ${ready.length} mod${ready.length === 1 ? '' : 's'}?`,
                        body: `${ready.map((i) => i.match?.name ?? i.text).join(', ')}.${replaces ? ` ${replaces} existing file${replaces === 1 ? ' is' : 's are'} replaced; the old ones are kept in “Alton disabled mods/replaced”.` : ''} Nothing is run, and “Take out” undoes any of them.`,
                        confirm: 'Install them',
                      }).then(async (yes) => {
                        if (!yes) return;
                        setBusy(true);
                        try {
                          const r = await api.listInstall?.();
                          if (!r) return;
                          setView(r.view);
                          setMsg(r.result);
                          onChanged();
                        } finally {
                          setBusy(false);
                        }
                      });
                    }}
                  >
                    Install {ready.length} ready
                  </button>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
