/* Games › Installed mods (Stage H3): the mods Alton installed through Browse mods (its own
 * records: update, switch off and on, take out), the ones the Red Dead tool set up, and the
 * Cyberpunk (Vortex) and Minecraft lists (InstalledGames.tsx). Files are
 * only ever moved aside, never deleted, and nothing changes while the game is running. */
import { ArrowUpCircle, PackageX, Power, PowerOff, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { InstalledView } from '@shared/mod-install';
import type { Rdr2Result } from '@shared/rdr2';
import { useUiStore, type TabId } from '@renderer/stores/uiStore';
import type { BrowseGame } from '@shared/mod-sources';
import { checkupHeadline, type GameCheck } from '@shared/mod-checkup';
import { cleanError, Finder } from './BrowseTab';
import { CyberpunkSection, MinecraftSection, matches } from './InstalledGames';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const small =
  'inline-flex items-center gap-1 rounded-full border border-line/60 bg-void/40 px-2 py-0.5 text-[11px] text-ice/80 transition hover:border-accent hover:text-accent disabled:opacity-40';

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

const day = (t: number): string =>
  new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** The other games' own mod screens (deeper tools: load order, fixes, crash checks…). */
const OTHERS: Array<{ tab: TabId; label: string }> = [
  { tab: 'sotf', label: 'Sons of the Forest mods' },
  { tab: 'minecraft', label: 'Minecraft mods' },
  { tab: 'mods', label: 'Cyberpunk mods' },
  { tab: 'skyrim', label: 'Skyrim mods' },
];

/** One button: every game's checks, in one list. */
function Checkup() {
  const [list, setList] = useState<GameCheck[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const run = (): void => {
    setBusy(true);
    setErr('');
    void window.arc.installed
      .checkup()
      .then(setList)
      .catch((e: unknown) => setErr(cleanError(e)))
      .finally(() => setBusy(false));
  };
  return (
    <section aria-label="Check all my mods" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <Label>Check all my mods</Label>
        <button type="button" className={pill} disabled={busy} onClick={run}>
          <RefreshCw size={11} /> {busy ? 'Checking…' : list ? 'Check again' : 'Check now'}
        </button>
      </div>
      <p className={`text-[12px] text-ice/55 ${HALO}`}>
        Looks for missing requirements, wrong game versions, clashes and crash logs. Nothing is
        changed. It can’t promise a mod works in-game, only show what it finds.
      </p>
      {err && <p className="text-[12px] text-amber">{err}</p>}
      {list && (
        <p role="status" className={`text-[13px] text-ice ${HALO}`}>
          {checkupHeadline(list)}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
        {list?.map((g) => (
          <li key={g.game} className={`flex flex-col gap-1 py-2 ${HALO}`}>
            <div className="flex items-center justify-between gap-3">
              <span className="text-ice">
                {g.game}{' '}
                <span className={g.issues.length || g.missed ? 'text-amber' : 'text-ok'}>
                  {g.issues.length
                    ? `· ${g.issues.length} to look at`
                    : g.missed
                      ? '· not fully checked'
                      : '· no problems found'}
                </span>
              </span>
              {g.tab && g.tab !== 'installed' && g.issues.length > 0 && (
                <button
                  type="button"
                  className={small}
                  aria-label={`Fix ${g.game}`}
                  onClick={() => useUiStore.getState().setTab(g.tab as TabId)}
                >
                  Open to fix
                </button>
              )}
            </div>
            {g.issues.map((i) => (
              <p
                key={i.text}
                className={`text-[12px] ${i.level === 'problem' ? 'text-alert' : 'text-amber'}`}
              >
                {i.level === 'problem' ? 'Problem: ' : 'Watch: '}
                {i.text}
              </p>
            ))}
            <p className="text-[11px] text-ice/45">
              Checked {g.checked}.{g.missed ? ` ${g.missed}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Suggestions for the mods you have: pick a game, and Alton suggests what goes with them. */
function Suggestions() {
  const [games, setGames] = useState<BrowseGame[]>([]);
  const [key, setKey] = useState('');
  useEffect(() => {
    void window.arc.browse
      .games()
      .then((g) => {
        setGames(g);
        setKey((k) => k || (g[0]?.key ?? ''));
      })
      .catch(() => undefined);
  }, []);
  if (!games.length) return null;
  return (
    <section aria-label="Suggestions for your mods" className="flex flex-col gap-2">
      <Label>Suggestions for your mods</Label>
      <p className={`text-[12px] text-ice/55 ${HALO}`}>
        Alton looks at the mods you have for a game and suggests ones that go with them. Click one
        to open it in Browse mods, where “Will it work?” and Download are.
      </p>
      <select
        aria-label="Game for suggestions"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        className="w-fit rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent"
      >
        {games.map((g) => (
          <option key={g.key} value={g.key}>
            {g.name}
          </option>
        ))}
      </select>
      <Finder
        gameKey={key}
        onOpen={(card) => useUiStore.setState({ openMod: { gameKey: key, card }, tab: 'browse' })}
      />
    </section>
  );
}

export function InstalledTab() {
  const [v, setV] = useState<InstalledView | null>(null);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const [busy, setBusy] = useState('');
  const [sure, setSure] = useState('');
  const [q, setQ] = useState('');

  const load = useCallback(() => {
    void window.arc.installed
      .view()
      .then(setV)
      .catch(() => setV({ alton: [], rdr2: [] }));
  }, []);
  useEffect(load, [load]);

  const act = (key: string, p: () => Promise<{ ok: boolean; message: string }>): void => {
    setBusy(key);
    setSure('');
    void p()
      .then(setMsg)
      .catch((e: unknown) => setMsg({ ok: false, message: cleanError(e) }))
      .finally(() => {
        setBusy('');
        load();
      });
  };

  const check = (): void => {
    setBusy('check');
    setMsg(null);
    void window.arc.installed
      .checkUpdates()
      .then((x) => {
        setV(x);
        const n = x.alton.filter((r) => r.update).length;
        setMsg({
          ok: true,
          message: n
            ? `${n} ${n === 1 ? 'mod has' : 'mods have'} a newer file.`
            : 'All up to date.',
        });
      })
      .catch((e: unknown) => setMsg({ ok: false, message: cleanError(e) }))
      .finally(() => setBusy(''));
  };

  if (!v) return <p className={`p-6 text-center text-ice/60 ${HALO}`}>Looking at your mods…</p>;

  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Installed mods</h2>
        <p className="text-[13px] text-ice/60">
          Update, switch off or take out mods. Files are moved aside, never deleted. Close the game
          first: Alton checks for most games, and a file in use is left in place and listed.
        </p>
        {msg && (
          <p role="status" className={`mt-2 text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'}`}>
            {msg.message}
          </p>
        )}
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a mod"
          aria-label="Find a mod"
          className="mt-3 w-full max-w-sm rounded-full border border-line/60 bg-void/50 px-3 py-1 text-[13px] text-ice placeholder:text-ice/40 focus:border-accent focus:outline-none"
        />
      </div>

      <Checkup />

      <section aria-label="Installed through Browse mods" className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label>Installed through Browse mods</Label>
          {v.alton.length > 0 && (
            <button type="button" className={pill} disabled={!!busy} onClick={check}>
              <RefreshCw size={11} /> {busy === 'check' ? 'Checking…' : 'Check for updates'}
            </button>
          )}
        </div>
        {!v.alton.length ? (
          <p className={`text-[13px] text-ice/60 ${HALO}`}>
            Nothing yet. Mods you install from Browse mods show up here.
          </p>
        ) : (
          <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
            {v.alton
              .filter((r) => matches(q, `${r.name} ${r.gameName}`))
              .map((r) => (
                <li key={r.id} className={`flex items-center gap-3 py-2 ${HALO}`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ice">
                      {r.name}{' '}
                      <span className="text-ice/50">
                        {r.version ? `${r.version} · ` : ''}
                        {r.gameName}
                      </span>
                      {r.off && <span className="ml-2 text-amber">switched off</span>}
                    </div>
                    <div className="text-[12px] text-ice/55">
                      {r.files.length} {r.files.length === 1 ? 'file' : 'files'} · installed{' '}
                      {day(r.at)}
                      {r.update && (
                        <span className="ml-2 text-ok">
                          Newer: {r.update.version || r.update.name}
                        </span>
                      )}
                    </div>
                    {sure === r.id && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-amber">
                        Take out {r.name}? Its files go to “Alton disabled mods/removed” and any
                        game files it replaced go back.
                        <button
                          type="button"
                          className={small}
                          onClick={() => act(r.id, () => window.arc.installed.takeOut(r.id))}
                        >
                          Yes, take it out
                        </button>
                        <button type="button" className={small} onClick={() => setSure('')}>
                          Keep it
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    {r.update && !r.off && (
                      <button
                        type="button"
                        className={small}
                        disabled={!!busy}
                        aria-label={`Update ${r.name}`}
                        onClick={() => act(r.id, () => window.arc.installed.update(r.id))}
                      >
                        <ArrowUpCircle size={11} /> Update
                      </button>
                    )}
                    {r.off ? (
                      <button
                        type="button"
                        className={small}
                        disabled={!!busy}
                        aria-label={`Switch on ${r.name}`}
                        onClick={() => act(r.id, () => window.arc.installed.switchOn(r.id))}
                      >
                        <Power size={11} /> Switch on
                      </button>
                    ) : (
                      <button
                        type="button"
                        className={small}
                        disabled={!!busy}
                        aria-label={`Switch off ${r.name}`}
                        onClick={() => act(r.id, () => window.arc.installed.switchOff(r.id))}
                      >
                        <PowerOff size={11} /> Switch off
                      </button>
                    )}
                    <button
                      type="button"
                      className={small}
                      disabled={!!busy}
                      aria-label={`Take out ${r.name}`}
                      onClick={() => setSure(r.id)}
                    >
                      <PackageX size={11} /> Take out
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </section>

      {v.rdr2.length > 0 && (
        <section aria-label="Red Dead" className="flex flex-col gap-2">
          <Label>Red Dead (its own mod tool)</Label>
          <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
            {v.rdr2
              .filter((m) => matches(q, m.name))
              .map((m) => (
                <li key={m.name} className={`flex items-center gap-3 py-2 ${HALO}`}>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ice">
                      {m.name} {m.version && <span className="text-ice/50">{m.version}</span>}
                    </div>
                    <div className="text-[12px] text-ice/55">
                      {m.files} {m.files === 1 ? 'file' : 'files'} · installed {day(m.at)}
                    </div>
                    {sure === `rdr2:${m.name}` && (
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[12px] text-amber">
                        Take out {m.name}? Red Dead’s tool moves its files aside and puts back what
                        it replaced.
                        <button
                          type="button"
                          className={small}
                          onClick={() =>
                            act(`rdr2:${m.name}`, () => window.arc.installed.rdr2Remove(m.name))
                          }
                        >
                          Yes, take it out
                        </button>
                        <button type="button" className={small} onClick={() => setSure('')}>
                          Keep it
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className={small}
                    disabled={!!busy}
                    aria-label={`Take out ${m.name}`}
                    onClick={() => setSure(`rdr2:${m.name}`)}
                  >
                    <PackageX size={11} /> Take out
                  </button>
                </li>
              ))}
          </ul>
        </section>
      )}

      <CyberpunkSection
        mods={v.cyberpunk ?? []}
        q={q}
        busy={busy}
        act={act}
        reload={load}
        onMsg={setMsg}
        setBusy={setBusy}
      />
      <MinecraftSection q={q} busy={busy} act={act} />

      <Suggestions />

      <section aria-label="Other mod screens" className="flex flex-col gap-2">
        <Label>Other games’ own mod screens</Label>
        <p className={`text-[12px] text-ice/55 ${HALO}`}>
          Each game’s own screen keeps its deeper tools: load order, launch fixes, crash checks.
        </p>
        <div className="flex flex-wrap gap-2">
          {OTHERS.map((o) => (
            <button
              key={o.tab}
              type="button"
              className={small}
              onClick={() => useUiStore.getState().setTab(o.tab)}
            >
              {o.label}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
