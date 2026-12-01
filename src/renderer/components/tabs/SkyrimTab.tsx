/* Skyrim Special Edition mods (Games › Skyrim mods), in the orbit look. For someone new to
 * modding: what's set up, what's wrong in plain words with a button to fix it, Play with mods
 * (through SKSE), and a mod list that Alton gets into Vortex. */
import { FolderOpen, Play, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { skyrimIssues, type PluginFix, type SkyrimIssue, type SkyrimStatus } from '@shared/skyrim';
import type { Rdr2Result } from '@shared/rdr2';
import { askConfirm } from '@renderer/components/ui/ConfirmDialog';
import { Rdr2List } from './Rdr2List';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

function Piece({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className={`text-center ${HALO}`}>
      <Label>{label}</Label>
      <div className="mt-2 font-alt text-[26px] font-light text-ice">{value}</div>
      <div className="mt-1 text-[12px] text-ice/60">{note}</div>
    </div>
  );
}

const TONE: Record<SkyrimIssue['level'], string> = {
  problem: 'text-amber',
  warning: 'text-amber/80',
  ok: 'text-ok',
};

export function SkyrimTab() {
  const [s, setS] = useState<SkyrimStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const [about, setAbout] = useState<Record<string, string>>({});
  const [plan, setPlan] = useState<PluginFix[]>([]);
  const problems = s?.pluginProblems.length ?? 0;
  useEffect(() => {
    if (!problems) return setPlan([]);
    void window.arc.skyrim
      .pluginPlan()
      .then(setPlan)
      .catch(() => undefined);
  }, [problems]);
  const fix = async (folder: string, action: 'update' | 'off'): Promise<void> => {
    await act(window.arc.skyrim.fixPlugin(folder, action));
    void window.arc.skyrim
      .pluginPlan()
      .then(setPlan)
      .catch(() => undefined);
  };
  useEffect(() => {
    void window.arc.skyrim
      .describe()
      .then(setAbout)
      .catch(() => undefined);
  }, []);
  const load = useCallback(
    () =>
      void window.arc.skyrim
        .status()
        .then(setS)
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    load();
    const t = setInterval(load, 15_000);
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

  if (!s) return <p className={`p-6 text-center text-ice/60 ${HALO}`}>Looking for Skyrim…</p>;

  if (!s.found)
    return (
      <div className={`flex h-full flex-col items-center justify-center gap-4 text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">
          I can’t find Skyrim Special Edition
        </h2>
        <p className="max-w-[460px] text-[14px] text-ice/70">
          I looked in Steam. If it’s somewhere else, show me the folder with SkyrimSE.exe in it.
        </p>
        <button
          type="button"
          className={pill}
          onClick={() => void act(window.arc.skyrim.pickFolder())}
        >
          <FolderOpen size={12} /> Choose the folder
        </button>
        {msg && <p className={msg.ok ? 'text-ok' : 'text-amber'}>{msg.message}</p>}
      </div>
    );

  const issues = skyrimIssues(s);
  const mods = s.vortex.staged.filter((m) => !m.collection);
  const fixButton = (i: SkyrimIssue): ReactNode =>
    i.fix === 'get-skse' ? (
      <button
        type="button"
        className={pill}
        disabled={busy}
        onClick={() => void act(window.arc.skyrim.getSkse())}
      >
        Get SKSE
      </button>
    ) : i.fix === 'open-vortex' ? (
      <button
        type="button"
        className={pill}
        disabled={busy}
        onClick={() => void act(window.arc.skyrim.openVortex())}
      >
        Open Vortex
      </button>
    ) : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-7 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Skyrim Special Edition</h2>
        <p className="text-[13px] text-ice/60">
          {s.store === 'steam' ? 'From Steam' : 'From the folder you chose'} · version{' '}
          {s.version || 'unknown'} · {s.running ? 'running now' : 'not running'}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-6 sm:grid-cols-4">
        <Piece
          label="Mods in Vortex"
          value={String(mods.length)}
          note={
            s.vortex.running
              ? 'Vortex is open'
              : s.vortex.installed
                ? 'Vortex is closed'
                : 'No Vortex yet'
          }
        />
        <Piece
          label="In the game"
          value={s.deployed ? 'Yes' : 'Not yet'}
          note={`${s.dataPlugins.length} mod plugin${s.dataPlugins.length === 1 ? '' : 's'} in Data`}
        />
        <Piece
          label="SKSE"
          value={s.skse.installed ? (s.skse.version ? `v${s.skse.version}` : 'Yes') : 'Missing'}
          note="Script Extender"
        />
        <Piece
          label="Address Library"
          value={s.addressLibrary || '—'}
          note="must match your game"
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          className={pill}
          disabled={busy || !s.skse.installed || s.running}
          title={
            s.skse.installed ? 'Starts Skyrim through SKSE so your mods load' : 'Needs SKSE first'
          }
          onClick={() => void act(window.arc.skyrim.play())}
        >
          <Play size={12} /> Play with mods
        </button>
        <button
          type="button"
          className={pill}
          disabled={busy}
          onClick={() => void act(window.arc.skyrim.openVortex())}
        >
          Open Vortex
        </button>
        <button type="button" className={pill} onClick={load} aria-label="Check again">
          <RefreshCw size={12} /> Check again
        </button>
      </div>

      {plan.length > 0 && (
        <section
          aria-label="Plugins that won’t load"
          className="mx-auto w-full max-w-[860px] space-y-3"
        >
          <Label>Plugins that won’t load, and what to do</Label>
          <ul className="space-y-3">
            {plan.map((f) => (
              <li key={f.folder} className={`border-b border-line/30 pb-3 text-[14px] ${HALO}`}>
                <div className="text-ice">
                  {f.name}
                  <span className="text-ice/50">
                    {' '}
                    · v{f.version || '?'} · {f.dlls.join(', ')}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-ice/75">{f.advice}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {f.canUpdate && (
                    <button
                      type="button"
                      className={pill}
                      disabled={busy}
                      onClick={() => void fix(f.folder, 'update')}
                    >
                      Update to {f.latest}
                    </button>
                  )}
                  <button
                    type="button"
                    className={pill}
                    disabled={busy}
                    onClick={() =>
                      void askConfirm({
                        title: `Switch off ${f.name} in Vortex?`,
                        body: `${f.hasGamePlugins ? 'This mod has its own game plugins: switching it off in the middle of a playthrough can damage your saves. Only do this before starting a new game. ' : ''}Close Vortex first. Alton backs up Vortex’s settings, switches the mod off (nothing is deleted), and you then press Deploy in Vortex. You can switch it back on in Vortex any time.`,
                        confirm: 'Switch it off',
                        danger: f.hasGamePlugins,
                      }).then((yes) => {
                        if (yes) void fix(f.folder, 'off');
                      })
                    }
                  >
                    Switch off in Vortex
                  </button>
                  {f.modId && (
                    <button
                      type="button"
                      className={pill}
                      onClick={() =>
                        void window.arc.app.openUrl(
                          `https://www.nexusmods.com/skyrimspecialedition/mods/${f.modId}`,
                        )
                      }
                    >
                      Nexus page
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-label="What Alton found" className="mx-auto w-full max-w-[860px] space-y-3">
        <Label>What Alton found</Label>
        {msg && (
          <p role="status" className={`text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'} ${HALO}`}>
            {msg.message}
          </p>
        )}
        <ul className="space-y-2">
          {issues.map((i) => (
            <li
              key={i.text}
              className={`flex flex-wrap items-center gap-3 border-b border-line/30 pb-2 text-[14px] ${HALO}`}
            >
              <span className={`flex-1 ${TONE[i.level]}`}>{i.text}</span>
              {fixButton(i)}
            </li>
          ))}
        </ul>
      </section>

      {mods.length > 0 && (
        <section aria-label="Mods in Vortex" className="mx-auto w-full max-w-[1100px]">
          <Label>Your mods ({mods.length}) and what they do</Label>
          <ul className="mt-2 columns-1 gap-8 md:columns-2">
            {mods
              .slice()
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((m) => (
                <li
                  key={m.folder}
                  className={`break-inside-avoid border-b border-line/30 py-1.5 text-[13px] ${HALO}`}
                >
                  <span className="text-ice">{m.name}</span>
                  <span className="text-ice/50">
                    {m.version ? ` · v${m.version}` : ''}
                    {m.skse ? ' · needs SKSE' : ''}
                  </span>
                  {about[m.folder] && (
                    <span className="block text-[12px] text-ice/60">{about[m.folder]}</span>
                  )}
                </li>
              ))}
          </ul>
        </section>
      )}

      <Rdr2List
        api={window.arc.skyrim}
        blocked={s.running ? 'Close Skyrim to change mods.' : ''}
        ensureWritable={async () => true}
        onChanged={load}
        intro="Paste a Skyrim mod list (names or Nexus links, headings and “or” choices are fine). Alton finds each one, skips what Vortex already has, and gets the rest into Vortex, which installs them (and asks you about any options)."
        example={
          'SkyUI https://www.nexusmods.com/skyrimspecialedition/mods/12604\nUnofficial Skyrim Special Edition Patch\n…'
        }
        freeHint="Free Nexus account: press “Mod manager download” on each page that opens; Vortex catches it and Alton moves to the next."
      />
    </div>
  );
}
