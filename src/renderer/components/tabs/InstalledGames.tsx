/* Games › Installed mods: the Cyberpunk (Vortex) and Minecraft lists, folded in from their own
 * screens. The same safe buttons those screens use: switching off moves files aside (Cyberpunk)
 * or renames them ".disabled" (Minecraft); nothing is deleted, and both refuse while the game
 * runs. Their own screens keep the deeper tools (load order, fixes, crash checks). */
import { ArrowUpCircle, Power, PowerOff, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { McProfile, McReport } from '@shared/ipc';
import type { InstalledView } from '@shared/mod-install';

type Result = { ok: boolean; message: string };
export type Act = (key: string, p: () => Promise<Result>) => void;

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const small =
  'inline-flex items-center gap-1 rounded-full border border-line/60 bg-void/40 px-2 py-0.5 text-[11px] text-ice/80 transition hover:border-accent hover:text-accent disabled:opacity-40';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const label = `font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`;

/** Long lists (Cyberpunk can have hundreds) show this many until "Show all". */
export const PAGE = 25;

function More(p: { shown: number; total: number; onMore: () => void }) {
  if (p.shown >= p.total) return null;
  return (
    <button type="button" className={`${small} self-start`} onClick={p.onMore}>
      Show all {p.total}
    </button>
  );
}

export const matches = (q: string, text: string): boolean => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const t = text.toLowerCase();
  return words.every((w) => t.includes(w));
};

function OnOff(p: {
  name: string;
  off: boolean;
  busy: boolean;
  onOff: () => void;
  onOn: () => void;
}) {
  return p.off ? (
    <button
      type="button"
      className={small}
      disabled={p.busy}
      aria-label={`Switch on ${p.name}`}
      onClick={p.onOn}
    >
      <Power size={11} /> Switch on
    </button>
  ) : (
    <button
      type="button"
      className={small}
      disabled={p.busy}
      aria-label={`Switch off ${p.name}`}
      onClick={p.onOff}
    >
      <PowerOff size={11} /> Switch off
    </button>
  );
}

/** Cyberpunk 2077: Vortex's mods. Off = files moved to "_alton_removed_mods" in the game folder. */
export function CyberpunkSection(p: {
  mods: NonNullable<InstalledView['cyberpunk']>;
  q: string;
  busy: string;
  act: Act;
  reload: () => void;
  onMsg: (r: Result) => void;
  setBusy: (b: string) => void;
}) {
  const [all, setAll] = useState(false);
  if (!p.mods.length) return null;
  // Newer versions first, then the ones switched off, then the rest (Vortex's order).
  const rank = (m: (typeof p.mods)[number]): number => (m.latest && !m.off ? 0 : m.off ? 1 : 2);
  const found = p.mods.filter((m) => matches(p.q, m.name)).sort((a, b) => rank(a) - rank(b));
  const shown = all ? found : found.slice(0, PAGE);
  const newer = p.mods.filter((m) => m.latest && !m.off).length;
  const check = (): void => {
    p.setBusy('cp-check');
    void window.arc.mods
      .check()
      .then((s) =>
        p.onMsg({
          ok: true,
          message: s.updates.length
            ? `Cyberpunk: ${s.updates.length} ${s.updates.length === 1 ? 'mod has' : 'mods have'} a newer version.`
            : s.keySet
              ? 'Cyberpunk mods are up to date.'
              : 'Add your Nexus key on the Cyberpunk mods screen to check for updates.',
        }),
      )
      .catch(() => p.onMsg({ ok: false, message: 'Couldn’t ask Nexus just now.' }))
      .finally(() => {
        p.setBusy('');
        p.reload();
      });
  };
  return (
    <section aria-label="Cyberpunk 2077" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className={label}>
          Cyberpunk 2077 (Vortex) · {p.mods.length}
          {newer ? ` · ${newer} to update` : ''}
        </h3>
        <button type="button" className={pill} disabled={!!p.busy} onClick={check}>
          <RefreshCw size={11} /> {p.busy === 'cp-check' ? 'Asking Nexus…' : 'Check for updates'}
        </button>
      </div>
      <p className={`text-[12px] text-ice/55 ${HALO}`}>
        Switching off moves a mod’s files into “_alton_removed_mods” in the game folder; switching
        on puts them back. Updates go through Vortex.
      </p>
      <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
        {shown.map((m) => (
          <li key={m.folder} className={`flex items-center gap-3 py-2 ${HALO}`}>
            <div className="min-w-0 flex-1">
              <div className="truncate text-ice">
                {m.name} {m.version && <span className="text-ice/50">{m.version}</span>}
                {m.off && <span className="ml-2 text-amber">switched off</span>}
              </div>
              {m.latest && <div className="text-[12px] text-ok">Newer: {m.latest}</div>}
            </div>
            <div className="flex shrink-0 gap-1.5">
              {m.latest && !m.off && m.modId != null && (
                <button
                  type="button"
                  className={small}
                  disabled={!!p.busy}
                  aria-label={`Update ${m.name}`}
                  onClick={() =>
                    p.act(`cp:${m.folder}`, () => window.arc.mods.update(m.modId ?? 0))
                  }
                >
                  <ArrowUpCircle size={11} /> Update
                </button>
              )}
              <OnOff
                name={m.name}
                off={m.off}
                busy={!!p.busy}
                onOff={() => p.act(`cp:${m.folder}`, () => window.arc.mods.remove([m.folder]))}
                onOn={() => p.act(`cp:${m.folder}`, () => window.arc.mods.restore([m.folder]))}
              />
            </div>
          </li>
        ))}
        {!shown.length && <li className="py-2 text-ice/55">No Cyberpunk mod matches that.</li>}
      </ul>
      <More shown={shown.length} total={found.length} onMore={() => setAll(true)} />
    </section>
  );
}

/** Minecraft: one profile at a time (Lunar Client or .minecraft). Off = ".jar.disabled". */
export function MinecraftSection(p: { q: string; busy: string; act: Act }) {
  const [profiles, setProfiles] = useState<McProfile[]>([]);
  const [pid, setPid] = useState('');
  const [r, setR] = useState<McReport | null>(null);
  const [checking, setChecking] = useState(false);
  const [all, setAll] = useState(false);

  useEffect(() => {
    void window.arc.minecraft
      .profiles()
      .then((ps) => {
        setProfiles(ps);
        setPid((cur) => cur || ps.find((x) => x.current)?.id || ps[0]?.id || '');
      })
      .catch(() => setProfiles([]));
  }, []);
  const scan = (check: boolean): void => {
    if (!pid) return;
    setChecking(check);
    void (check ? window.arc.minecraft.checkUpdates(pid) : window.arc.minecraft.scan(pid))
      .then(setR)
      .catch(() => setR(null))
      .finally(() => setChecking(false));
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => scan(false), [pid]);

  if (!profiles.length) return null;
  const upd = new Map((r?.updates ?? []).map((u) => [u.file, u]));
  const rank = (m: McReport['mods'][number]): number =>
    upd.has(m.file) && m.enabled ? 0 : !m.enabled ? 1 : 2;
  const found = (r?.mods ?? [])
    .filter((m) => !m.library && matches(p.q, `${m.name} ${m.id}`))
    .sort((a, b) => rank(a) - rank(b));
  const mods = all ? found : found.slice(0, PAGE);
  const after = (key: string, f: () => Promise<Result>): void =>
    p.act(key, () => f().finally(() => scan(upd.size > 0)));

  return (
    <section aria-label="Minecraft" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <h3 className={label}>Minecraft</h3>
        <button
          type="button"
          className={pill}
          disabled={!!p.busy || checking || !pid}
          onClick={() => scan(true)}
        >
          <RefreshCw size={11} /> {checking ? 'Asking Modrinth…' : 'Check for updates'}
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Minecraft profiles">
        {profiles.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === pid}
            className={`${small} ${x.id === pid ? 'border-accent text-accent' : ''}`}
            onClick={() => setPid(x.id)}
          >
            {x.name}
          </button>
        ))}
      </div>
      <p className={`text-[12px] text-ice/55 ${HALO}`}>
        Switching off renames a mod to “.jar.disabled” so Minecraft skips it. Close Minecraft first.
      </p>
      {r?.error && <p className="text-[12px] text-amber">{r.error}</p>}
      <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
        {mods.map((m) => {
          const u = upd.get(m.file);
          return (
            <li key={m.file} className={`flex items-center gap-3 py-2 ${HALO}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-ice">
                  {m.name} {m.version && <span className="text-ice/50">{m.version}</span>}
                  {!m.enabled && <span className="ml-2 text-amber">switched off</span>}
                </div>
                {u && <div className="text-[12px] text-ok">Newer: {u.to}</div>}
              </div>
              <div className="flex shrink-0 gap-1.5">
                {u && m.enabled && (
                  <button
                    type="button"
                    className={small}
                    disabled={!!p.busy}
                    aria-label={`Update ${m.name}`}
                    onClick={() =>
                      after(`mc:${m.file}`, () => window.arc.minecraft.update(pid, m.file))
                    }
                  >
                    <ArrowUpCircle size={11} /> Update
                  </button>
                )}
                <OnOff
                  name={m.name}
                  off={!m.enabled}
                  busy={!!p.busy}
                  onOff={() =>
                    after(`mc:${m.file}`, () => window.arc.minecraft.setEnabled(pid, m.file, false))
                  }
                  onOn={() =>
                    after(`mc:${m.file}`, () => window.arc.minecraft.setEnabled(pid, m.file, true))
                  }
                />
              </div>
            </li>
          );
        })}
        {r && !found.length && (
          <li className="py-2 text-ice/55">
            {p.q ? 'No Minecraft mod matches that.' : 'No mods in this profile.'}
          </li>
        )}
      </ul>
      <More shown={mods.length} total={found.length} onMore={() => setAll(true)} />
    </section>
  );
}
