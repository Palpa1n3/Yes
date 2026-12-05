/* Sons of the Forest mods (Games › Sons of the Forest), in the orbit look. The game's mods run
 * through RedLoader. Shows what's wrong in plain words (with a button to find a missing mod),
 * every mod with what it does, and a switch to turn each one on or off. */
import { FolderOpen, RefreshCw, Search } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { dependentsOf, sotfIssues, type SotfIssue, type SotfStatus } from '@shared/sotf';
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

const TONE: Record<SotfIssue['level'], string> = {
  problem: 'text-amber',
  warning: 'text-amber/80',
  ok: 'text-ok',
};

export function SotfTab() {
  const [s, setS] = useState<SotfStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const load = useCallback(
    () =>
      void window.arc.sotf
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

  if (!s)
    return <p className={`p-6 text-center text-ice/60 ${HALO}`}>Looking for Sons of the Forest…</p>;

  if (!s.found)
    return (
      <div className={`flex h-full flex-col items-center justify-center gap-4 text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">
          I can’t find Sons of the Forest
        </h2>
        <p className="max-w-[460px] text-[14px] text-ice/70">
          I looked in Steam. If it’s somewhere else, show me the folder with SonsOfTheForest.exe in
          it.
        </p>
        <button
          type="button"
          className={pill}
          onClick={() => void act(window.arc.sotf.pickFolder())}
        >
          <FolderOpen size={12} /> Choose the folder
        </button>
        {msg && <p className={msg.ok ? 'text-ok' : 'text-amber'}>{msg.message}</p>}
      </div>
    );

  const issues = sotfIssues(s);
  const on = s.mods.filter((m) => m.on).length;
  const blocked = s.running ? 'Close Sons of the Forest to switch mods on or off.' : '';
  const toggle = (id: string, name: string, turnOn: boolean): void => {
    if (turnOn) return void act(window.arc.sotf.toggle(id, true));
    const needs = dependentsOf(s.mods, id);
    if (!needs.length) return void act(window.arc.sotf.toggle(id, false));
    void askConfirm({
      title: `Switch off ${name}?`,
      body: `${needs.join(', ')} need${needs.length === 1 ? 's' : ''} ${name} and won’t work without it. It’s only moved aside (nothing is deleted), so you can switch it back on any time.`,
      confirm: 'Switch it off',
      danger: true,
    }).then((yes) => {
      if (yes) void act(window.arc.sotf.toggle(id, false));
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-7 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Sons of the Forest</h2>
        <p className="text-[13px] text-ice/60">
          {s.store === 'steam' ? 'From Steam' : 'From the folder you chose'} · mods load through
          RedLoader · {s.running ? 'running now' : 'not running'}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-6">
        <Piece label="Mods on" value={String(on)} note={`${s.mods.length - on} switched off`} />
        <Piece label="RedLoader" value={s.loader ? 'Yes' : 'Missing'} note="the mod loader" />
        <Piece
          label="Last start"
          value={s.lastStart ? new Date(s.lastStart).toLocaleDateString() : '—'}
          note="with mods"
        />
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" className={pill} onClick={load} aria-label="Check again">
          <RefreshCw size={12} /> Check again
        </button>
      </div>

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
              {i.find && (
                <button
                  type="button"
                  className={pill}
                  disabled={busy}
                  onClick={() => void act(window.arc.sotf.find(i.find ?? ''))}
                >
                  <Search size={12} /> Find {i.find}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {s.mods.length > 0 && (
        <section aria-label="Your mods" className="mx-auto w-full max-w-[1100px]">
          <Label>Your mods ({s.mods.length}) and what they do</Label>
          {blocked && <p className={`mt-1 text-[12px] text-amber ${HALO}`}>{blocked}</p>}
          <ul className="mt-2 columns-1 gap-8 md:columns-2">
            {s.mods.map((m) => (
              <li
                key={`${m.on}-${m.id}`}
                className={`flex break-inside-avoid items-start gap-3 border-b border-line/30 py-1.5 text-[13px] ${HALO}`}
              >
                <span className="min-w-0 flex-1">
                  <span className={m.on ? 'text-ice' : 'text-ice/45 line-through'}>{m.name}</span>
                  <span className="text-ice/50">
                    {m.version ? ` · v${m.version}` : ''}
                    {/library/i.test(m.type) ? ' · needed by other mods' : ''}
                    {m.author ? ` · by ${m.author}` : ''}
                  </span>
                  {m.description && (
                    <span className="block text-[12px] text-ice/60">{m.description}</span>
                  )}
                  {m.url && (
                    <button
                      type="button"
                      className="text-[11px] text-accent/80 underline-offset-2 hover:underline"
                      onClick={() => void act(window.arc.sotf.openPage(m.id))}
                    >
                      Mod page
                    </button>
                  )}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={m.on}
                  aria-label={`${m.name} ${m.on ? 'on' : 'off'}`}
                  className={pill}
                  disabled={busy || !!blocked || !s.canWrite}
                  onClick={() => toggle(m.id, m.name, !m.on)}
                >
                  {m.on ? 'On' : 'Off'}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Rdr2List
        api={window.arc.sotf}
        blocked={s.running ? 'Close Sons of the Forest to install mods.' : ''}
        ensureWritable={async () => s.canWrite}
        onChanged={load}
        intro="Paste a Sons of the Forest mod list: names, or links from Nexus, GitHub or sotf-mods.com. Alton skips what you already have, gets the rest, shows exactly what goes where, and installs them all after one yes. For sotf-mods.com (where most of these mods live) Alton opens each page: you press download, and Alton picks the file up from your Downloads."
        example={
          'SimpleNetworkEvents https://sotf-mods.com/mods/smokyace/simplenetworkevents\nBetter Tooltips for RedLoader\n…'
        }
        freeHint="Free Nexus account: press “Manual download” (then “Slow download”) on each page that opens; Alton picks it up from your Downloads."
      />
    </div>
  );
}
