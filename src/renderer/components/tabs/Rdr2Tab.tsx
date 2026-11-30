/* Red Dead Redemption 2 mods (Games › Red Dead mods), in the orbit look. RDR2 is modded through
 * Script Hook RDR2 + an ASI loader (.asi scripts) and Lenny's Mod Loader (the lml folder), and
 * mods must be off for Red Dead Online. Switching moves files; nothing is ever deleted. */
import { FolderOpen, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { Rdr2List } from './Rdr2List';
import { Rdr2Setup } from './Rdr2Setup';
import { rdr2Warnings, type Rdr2Mod, type Rdr2Result, type Rdr2Status } from '@shared/rdr2';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';

const STORE: Record<string, string> = {
  steam: 'Steam',
  epic: 'Epic Games',
  rockstar: 'Rockstar Games Launcher',
  chosen: 'the folder you chose',
};

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

function Piece({ label, on, note }: { label: string; on: boolean; note: string }) {
  return (
    <div className={`text-center ${HALO}`}>
      <Label>{label}</Label>
      <div className={`mt-2 font-alt text-[30px] font-light ${on ? 'text-ice' : 'text-ice/40'}`}>
        {on ? 'On' : 'Off'}
      </div>
      <div className="mt-1 text-[12px] text-ice/60">{note}</div>
    </div>
  );
}

function ModList({
  title,
  mods,
  busy,
  onToggle,
  empty,
  about = {},
}: {
  title: string;
  mods: Rdr2Mod[];
  busy: boolean;
  onToggle(m: Rdr2Mod): void;
  empty: string;
  /** What each mod does (from Nexus), by mod id. */
  about?: Record<string, string>;
}) {
  return (
    <div>
      <Label>{title}</Label>
      {!mods.length && <p className={`py-3 text-[14px] text-ice/60 ${HALO}`}>{empty}</p>}
      <ul className="mt-2">
        {mods.map((m) => (
          <li
            key={`${m.id}|${m.enabled}`}
            className={`flex items-center gap-4 border-b border-line/30 py-2.5 ${HALO}`}
          >
            <div className="min-w-0 flex-1">
              <div className={`truncate text-[15px] ${m.enabled ? 'text-ice' : 'text-ice/50'}`}>
                {m.name}
              </div>
              <div className="truncate text-[12px] text-ice/55">
                {m.about ??
                  [
                    m.author && `by ${m.author}`,
                    m.version && `v${m.version}`,
                    m.file !== m.name ? m.file : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
              </div>
              {about[m.id] && <div className="text-[12px] text-ice/65">{about[m.id]}</div>}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={m.enabled}
              aria-label={`${m.name}: ${m.enabled ? 'on' : 'off'}`}
              disabled={busy}
              onClick={() => onToggle(m)}
              className={`relative h-6 w-11 shrink-0 rounded-full border transition disabled:opacity-40 ${m.enabled ? 'border-accent bg-accent/30' : 'border-line bg-void/50'}`}
            >
              <span
                className={`absolute top-0.5 h-4 w-4 rounded-full transition-all ${m.enabled ? 'left-6 bg-accent' : 'left-1 bg-text-muted'}`}
              />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Rdr2Tab() {
  const [s, setS] = useState<Rdr2Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const [about, setAbout] = useState<Record<string, string>>({});
  useEffect(() => {
    void window.arc.rdr2
      .describe()
      .then(setAbout)
      .catch(() => undefined);
  }, []);
  const load = useCallback(
    () =>
      void window.arc.rdr2
        .status()
        .then(setS)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);
  const act = async (p: Promise<Rdr2Result>): Promise<void> => {
    setBusy(true);
    try {
      setMsg(await p);
    } finally {
      setBusy(false);
      load();
    }
  };

  if (!s)
    return (
      <p className={`p-6 text-center text-ice/60 ${HALO}`}>Looking for Red Dead Redemption 2…</p>
    );

  if (!s.found)
    return (
      <div className={`flex h-full flex-col items-center justify-center gap-4 text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">
          I can’t find Red Dead Redemption 2
        </h2>
        <p className="max-w-[460px] text-[14px] text-ice/70">
          I looked in Steam, Epic Games and the Rockstar Games Launcher. If it’s somewhere else,
          show me the folder with RDR2.exe in it.
        </p>
        <button
          type="button"
          className={pill}
          onClick={() => void act(window.arc.rdr2.pickFolder())}
        >
          <FolderOpen size={12} /> Choose the folder
        </button>
        {msg && <p className={msg.ok ? 'text-ok' : 'text-amber'}>{msg.message}</p>}
      </div>
    );

  const warnings = rdr2Warnings(s);
  const core = s.mods.filter((m) => m.kind === 'core');
  const asi = s.mods.filter((m) => m.kind === 'asi');
  const lml = s.mods.filter((m) => m.kind === 'lml');
  /** Before changing files: ask for the one-time permission on Rockstar's admin-only folder. */
  const ensureWritable = async (): Promise<boolean> => {
    if (s.writable) return true;
    const yes = await askConfirm({
      title: 'Let Alton manage mods in your RDR2 folder?',
      body: `Windows only lets administrators change files in “${s.dir}”. After one Windows prompt, your own account can change files in that folder (and only that folder), so Alton can install, switch and update mods. Nothing else about the folder or your PC changes.`,
      confirm: 'Continue',
    });
    if (!yes) return false;
    setBusy(true);
    try {
      const r = await window.arc.rdr2.allowWrites();
      setMsg(r);
      load();
      return r.ok;
    } finally {
      setBusy(false);
    }
  };
  const toggle = (m: Rdr2Mod): void =>
    void ensureWritable().then((ok) => {
      if (ok) void act(window.arc.rdr2.toggle(m.id, !m.enabled));
    });
  const locked = busy || s.running || s.onlineReady;
  const blocked = s.running
    ? 'Close Red Dead Redemption 2 to change mods.'
    : s.onlineReady
      ? 'Mods are off for Online: press “Mods back on” first.'
      : '';

  return (
    <div className="flex h-full min-h-0 flex-col gap-7 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Red Dead Redemption 2</h2>
        <p className="text-[13px] text-ice/60">
          From {STORE[s.store ?? ''] ?? 'your PC'} · {s.running ? 'running now' : 'not running'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Piece label="Script Hook" on={s.scriptHook} note="Runs script mods" />
        <Piece label="ASI loader" on={s.asiLoader} note="Loads .asi files" />
        <Piece label="Lenny’s Mod Loader" on={s.lml} note="Loads lml mods" />
        <Piece
          label="Online"
          on={s.onlineReady}
          note={s.onlineReady ? 'Mods off: safe for Online' : 'Mods on: Story Mode only'}
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        {s.onlineReady ? (
          <button
            type="button"
            className={pill}
            disabled={busy || s.running}
            onClick={() =>
              void ensureWritable().then((ok) => {
                if (ok) void act(window.arc.rdr2.online(false));
              })
            }
          >
            Mods back on
          </button>
        ) : (
          <button
            type="button"
            className={pill}
            disabled={busy || s.running}
            onClick={() =>
              void askConfirm({
                title: 'Get ready for Red Dead Online?',
                body: 'I’ll move Script Hook, the ASI loader, Lenny’s Mod Loader and every script mod into “Alton disabled mods” in the game folder. Nothing is deleted, and “Mods back on” puts back exactly the same files.',
                confirm: 'Move them out',
              }).then(async (yes) => {
                if (yes && (await ensureWritable())) void act(window.arc.rdr2.online(true));
              })
            }
          >
            Ready for Online
          </button>
        )}
        <button type="button" className={pill} onClick={() => void window.arc.rdr2.openFolder()}>
          <FolderOpen size={12} /> Game folder
        </button>
        <button type="button" className={pill} onClick={load} aria-label="Check again">
          <RefreshCw size={12} /> Check again
        </button>
      </div>

      {!s.writable && (
        <div className={`mx-auto max-w-[760px] text-center ${HALO}`}>
          <button
            type="button"
            className={pill}
            disabled={busy}
            onClick={() =>
              void askConfirm({
                title: 'Let Alton manage mods in your RDR2 folder?',
                body: `Windows only lets administrators change files in “${s.dir}”. After one Windows prompt, your own account can change files in that folder (and only that folder), so Alton can install, switch and update mods. Nothing else about the folder or your PC changes.`,
                confirm: 'Continue',
              }).then((yes) => {
                if (yes) void act(window.arc.rdr2.allowWrites());
              })
            }
          >
            Let Alton manage mods here
          </button>
        </div>
      )}

      {(warnings.length > 0 || msg) && (
        <div
          className={`mx-auto max-w-[760px] space-y-1 text-center text-[13px] ${HALO}`}
          role="status"
        >
          {msg && <p className={msg.ok ? 'text-ok' : 'text-amber'}>{msg.message}</p>}
          {warnings.map((w) => (
            <p key={w} className="text-amber">
              {w}
            </p>
          ))}
        </div>
      )}

      <Rdr2List blocked={blocked} ensureWritable={ensureWritable} onChanged={load} />

      <Rdr2Setup blocked={blocked} ensureWritable={ensureWritable} onChanged={load} />

      <div className="mx-auto grid w-full max-w-[1100px] gap-10 md:grid-cols-2">
        <ModList
          title="Script mods (.asi)"
          mods={asi}
          busy={locked}
          onToggle={toggle}
          about={about}
          empty="No script mods. They’re .asi files that go next to RDR2.exe."
        />
        <ModList
          title="Lenny’s Mod Loader mods (lml)"
          mods={lml}
          busy={locked}
          onToggle={toggle}
          about={about}
          empty="No LML mods. Each one is a folder inside the game’s lml folder."
        />
      </div>
      <div className="mx-auto w-full max-w-[1100px]">
        <ModList
          title="Loaders"
          mods={core}
          busy={locked}
          onToggle={toggle}
          about={about}
          empty="No mod loaders installed."
        />
        <p className={`mt-3 text-[12px] text-ice/50 ${HALO}`}>
          Switched-off mods wait in “Alton disabled mods” inside the game folder. Alton never
          deletes mod files or runs installers, and only changes things while the game is closed.
        </p>
      </div>
    </div>
  );
}
