/* "Set up a mod" on the Red Dead page: get a mod (Nexus link, newest download, or a file), see
 * exactly what goes where, then Install. Nothing in the game folder changes before Install. */
import { Download, FileArchive, Inbox } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import type {
  Rdr2Installed,
  Rdr2Prepared,
  Rdr2Preview,
  Rdr2Result,
  ScriptHookInfo,
} from '@shared/rdr2';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const field =
  'min-w-0 flex-1 rounded-[8px] border border-line/70 bg-void/50 px-3 py-1.5 text-[13px] text-ice outline-none focus:border-accent';

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

function Preview({
  p,
  busy,
  onInstall,
  onCancel,
}: {
  p: Rdr2Preview;
  busy: boolean;
  onInstall(): void;
  onCancel(): void;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? p.files : p.files.slice(0, 8);
  return (
    <section
      aria-label={`Set up ${p.name}`}
      className={`mt-4 space-y-3 text-[13px] text-ice/85 ${HALO}`}
    >
      <div className="font-alt text-[22px] text-ice">{p.name}</div>
      <p className={/^Checked/.test(p.source) ? 'text-ok' : 'text-amber'}>{p.source}</p>
      {p.problem ? (
        <p className="text-amber">{p.problem}</p>
      ) : (
        <>
          <div>
            <div className="text-ice/60">
              {p.files.length} file{p.files.length === 1 ? '' : 's'} go into the game folder:
            </div>
            <ul className="mt-1 font-mono text-[12px] text-ice/80">
              {shown.map((f) => (
                <li key={f}>
                  {f}
                  {p.replaces.includes(f) && (
                    <span className="text-amber">
                      {' '}
                      (replaces {p.owners?.[f] ? `the one from ${p.owners[f]}` : 'yours'}; the old
                      one is kept)
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {p.files.length > 8 && (
              <button
                type="button"
                className="text-[12px] text-accent"
                onClick={() => setAll(!all)}
              >
                {all ? 'Show fewer' : `Show all ${p.files.length}`}
              </button>
            )}
          </div>
          {p.missing.map((m) => (
            <p key={m} className="text-amber">
              Also needs {m}
            </p>
          ))}
          {p.hints.length > 0 && (
            <div>
              <div className="text-ice/60">In game (from its readme):</div>
              <ul className="mt-1 list-disc pl-5">
                {p.hints.map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {p.skipped.length > 0 && (
        <p className="text-[12px] text-ice/55">
          Left out:{' '}
          {p.skipped
            .slice(0, 5)
            .map((s) => `${s.path} (${s.why})`)
            .join('; ')}
          {p.skipped.length > 5 ? ` and ${p.skipped.length - 5} more` : ''}
        </p>
      )}
      <div className="flex gap-2">
        {!p.problem && (
          <button type="button" className={pill} disabled={busy} onClick={onInstall}>
            Install
          </button>
        )}
        <button type="button" className={pill} disabled={busy} onClick={onCancel}>
          {p.problem ? 'Close' : 'Cancel'}
        </button>
      </div>
    </section>
  );
}

export function Rdr2Setup({
  blocked,
  ensureWritable,
  onChanged,
}: {
  /** Why changes can't happen right now ('' when they can). */
  blocked: string;
  /** Before changing files: ask for the one-time folder permission if it's needed. */
  ensureWritable(): Promise<boolean>;
  onChanged(): void;
}) {
  const locked = !!blocked;
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const [preview, setPreview] = useState<Rdr2Preview | null>(null);
  const [mine, setMine] = useState<Rdr2Installed[]>([]);
  const [progress, setProgress] = useState<{ name: string; pct: number } | null>(null);
  const loadMine = useCallback(
    () =>
      void window.arc.rdr2
        .installed()
        .then(setMine)
        .catch(() => undefined),
    [],
  );
  useEffect(loadMine, [loadMine]);
  const [hook, setHook] = useState<ScriptHookInfo | null>(null);
  useEffect(() => {
    void window.arc.rdr2
      .scriptHookInfo()
      .then(setHook)
      .catch(() => undefined);
  }, [mine]);
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => void window.arc.rdr2.progress().then(setProgress), 700);
    return () => {
      clearInterval(t);
      setProgress(null);
    };
  }, [busy]);

  const get = async (p: Promise<Rdr2Prepared>): Promise<void> => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await p;
      setMsg(r.result);
      setPreview(r.preview ?? null);
    } finally {
      setBusy(false);
    }
  };
  const done = async (p: Promise<Rdr2Result>): Promise<void> => {
    setBusy(true);
    try {
      setMsg(await p);
    } finally {
      setBusy(false);
      setPreview(null);
      loadMine();
      onChanged();
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <Label>Set up a mod</Label>
      <p className={`mt-1 text-[13px] text-ice/60 ${HALO}`}>
        Paste a Nexus link, or use something you’ve downloaded. Alton unpacks it, shows you where
        everything goes, and only installs when you say.
      </p>
      {hook && (
        <div className={`mt-3 flex flex-wrap items-center gap-3 text-[13px] text-ice/80 ${HALO}`}>
          <span>
            Script Hook RDR2: {hook.installed ? `you have v${hook.installed}` : 'not installed'}
            {hook.latest
              ? hook.newer
                ? ` · v${hook.latest} is out${hook.released ? ` (${hook.released})` : ''}`
                : ' · that’s the newest there is'
              : ' · couldn’t check its site'}
          </span>
          {hook.newer && (
            <button
              type="button"
              className={pill}
              disabled={locked || busy}
              onClick={() => void get(window.arc.rdr2.getScriptHook())}
            >
              <Download size={12} /> {hook.installed ? 'Update Script Hook' : 'Get Script Hook'}
            </button>
          )}
        </div>
      )}
      <form
        className="mt-3 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void get(window.arc.rdr2.fromNexus(link));
        }}
      >
        <input
          className={field}
          aria-label="Nexus link"
          placeholder="https://www.nexusmods.com/reddeadredemption2/mods/…"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        />
        <button type="submit" className={pill} disabled={locked || busy || !link.trim()}>
          <Download size={12} /> Get it
        </button>
        <button
          type="button"
          className={pill}
          disabled={locked || busy}
          onClick={() => void get(window.arc.rdr2.fromDownloads())}
        >
          <Inbox size={12} /> From my Downloads
        </button>
        <button
          type="button"
          className={pill}
          disabled={locked || busy}
          onClick={() => void get(window.arc.rdr2.pickFile())}
        >
          <FileArchive size={12} /> Install a file
        </button>
      </form>
      {blocked && (
        <p className={`mt-2 text-[13px] text-amber ${HALO}`} role="status">
          {blocked}
        </p>
      )}
      {busy && (
        <p className={`mt-2 text-[13px] text-ice/70 ${HALO}`} role="status">
          {progress ? `Downloading ${progress.name}… ${progress.pct}%` : 'Working…'}
        </p>
      )}
      {msg && !busy && (
        <p
          role="status"
          className={`mt-2 text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'} ${HALO}`}
        >
          {msg.message}
        </p>
      )}
      {preview && (
        <Preview
          p={preview}
          busy={busy || locked}
          onInstall={() =>
            void ensureWritable().then((ok) => {
              if (ok) void done(window.arc.rdr2.install(preview.id));
            })
          }
          onCancel={() => {
            void window.arc.rdr2.cancel(preview.id);
            setPreview(null);
          }}
        />
      )}
      {mine.length > 0 && (
        <div className="mt-6">
          <Label>Set up by Alton</Label>
          <ul className="mt-2">
            {mine.map((m) => (
              <li
                key={m.name}
                className={`flex items-center gap-4 border-b border-line/30 py-2 ${HALO}`}
              >
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] text-ice">{m.name}</div>
                  <div className="text-[12px] text-ice/55">
                    {m.files.length} files · {new Date(m.at).toLocaleDateString('en-GB')}
                  </div>
                </div>
                <button
                  type="button"
                  className={pill}
                  disabled={locked || busy}
                  onClick={() =>
                    void askConfirm({
                      title: `Take ${m.name} out?`,
                      body: 'Its files move into “Alton disabled mods/removed” (nothing is deleted), and anything it replaced goes back.',
                      confirm: 'Take it out',
                    }).then(async (yes) => {
                      if (yes && (await ensureWritable()))
                        void done(window.arc.rdr2.remove(m.name));
                    })
                  }
                >
                  Take out
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
