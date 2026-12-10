/* Games › Browse mods (Stage H1/H2): search Nexus Mods, Modrinth and the Steam Workshop for an
 * installed game, read a mod's details (description, files, what it needs), and download a file
 * (checked against the site's hash). Everything shown comes from the mod sites, so it's plain
 * text only, and links only open the mod's own page on its own site. */
import { useUiStore } from '@renderer/stores/uiStore';
import {
  ArrowLeft,
  ExternalLink,
  FolderOpen,
  FolderSearch,
  Heart,
  Plus,
  PackageCheck,
  Download,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  PAGE_SIZE,
  SOURCE_LABEL,
  type BrowseGame,
  type BrowseResult,
  type BrowseSort,
  type ModCard,
  type ModDetails,
  type ModSourceId,
} from '@shared/mod-sources';
import { ACTIVE, steamItemPage, type ModDownload } from '@shared/mod-downloads';
import type { ModInstallPlan } from '@shared/mod-install';
import { SURE_LABEL, type CompatReport } from '@shared/compat';
import type { BasketItem, BasketPlan } from '@shared/basket';
import type { FindResult } from '@shared/mod-finder';
import type { Rdr2Result } from '@shared/rdr2';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const pillOn = 'border-accent bg-accent/20';
const small =
  'inline-flex items-center gap-1 rounded-full border border-line/60 bg-void/40 px-2 py-0.5 text-[11px] text-ice/80 transition hover:border-accent hover:text-accent';
const field =
  'rounded-full border border-line/60 bg-void/50 px-3 py-1 text-[13px] text-ice placeholder:text-ice/40 focus:border-accent focus:outline-none';

function Label({ children }: { children: ReactNode }) {
  return (
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
  );
}

export const count = (n?: number): string =>
  n === undefined
    ? ''
    : n >= 1e6
      ? `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`
      : n >= 1e3
        ? `${(n / 1e3).toFixed(1).replace(/\.0$/, '')}k`
        : String(n);

const day = (t?: number): string =>
  t
    ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';

/** A mod picture, fetched by Alton from the mod site's own image server. */
function Thumb({ url, size = 56 }: { url?: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    if (url)
      void window.arc.browse
        .image(url)
        .then((d) => live && setSrc(d))
        .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [url]);
  return (
    <div
      className="shrink-0 overflow-hidden rounded-md border border-line/40 bg-void/50"
      style={{ width: size, height: size }}
    >
      {src && <img src={src} alt="" className="h-full w-full object-cover" />}
    </div>
  );
}

const open = (url: string): void => void window.arc.browse.open(url);

export const cleanError = (e: unknown): string =>
  e instanceof Error
    ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
    : 'That didn’t work.';

const mb = (bytes: number): string => `${(bytes / 1024 ** 2).toFixed(1)} MB`;

/** Downloads: progress, what was checked, and Try again / Cancel / Show. */
function List({ title, items, tone }: { title: string; items: string[]; tone?: string }) {
  if (!items.length) return null;
  return (
    <div>
      <div className="text-[12px] text-ice/60">
        {title} ({items.length})
      </div>
      <ul className={`ml-3 max-h-32 overflow-y-auto text-[12px] ${tone ?? 'text-ice/80'}`}>
        {items.slice(0, 200).map((f) => (
          <li key={f} className="truncate">
            {f}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The install plan: read it, choose if asked, then Install (or Cancel). */
function PlanPanel({
  plan,
  onPlan,
  onDone,
}: {
  plan: ModInstallPlan;
  onPlan: (p: ModInstallPlan | null) => void;
  onDone: (r: Rdr2Result) => void;
}) {
  const [busy, setBusy] = useState(false);
  const fail = (e: unknown): void => onDone({ ok: false, message: cleanError(e) });
  const choose = (c?: string): void =>
    void window.arc.browse.choose(plan.id, c).then(onPlan).catch(fail);
  const install = (): void => {
    setBusy(true);
    void window.arc.browse
      .install(plan.id)
      .then((r) => {
        onDone(r);
        if (r.ok) onPlan(null);
      })
      .catch(fail)
      .finally(() => setBusy(false));
  };
  const cancel = (): void => {
    void window.arc.browse.cancelPlan(plan.id);
    onPlan(null);
  };
  return (
    <section
      aria-label="Install plan"
      className={`flex flex-col gap-2 rounded-lg border border-accent/40 bg-void/50 p-3 text-[13px] ${HALO}`}
    >
      <Label>Install plan: nothing changes until you press Install</Label>
      <div className="text-[15px] text-ice">
        {plan.name} <span className="text-ice/55">→ {plan.gameName}</span>
      </div>
      <div>
        <span className="text-ice/60">Where: </span>
        <span className="text-ice">{plan.where}</span>
      </div>
      {plan.why && <div className="text-ice/70">Why there: {plan.why}</div>}
      {plan.choices && plan.choices.length > 0 && (
        <label className="flex items-center gap-2">
          <span className="text-ice/60">Minecraft profile:</span>
          <select
            aria-label="Minecraft profile"
            value={plan.chosen ?? ''}
            onChange={(e) => choose(e.target.value)}
            className={field}
          >
            {!plan.chosen && <option value="">Choose…</option>}
            {plan.choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label} · {c.note}
              </option>
            ))}
          </select>
        </label>
      )}
      {plan.route === 'folder' && (
        <div>
          <button type="button" className={small} onClick={() => choose()}>
            <FolderSearch size={11} />{' '}
            {plan.needsFolder ? 'Choose the folder' : 'Choose another folder'}
          </button>
        </div>
      )}
      <List title="Adds" items={plan.files} />
      <List
        title="Replaces (the old ones are moved aside and kept)"
        items={plan.replaces.map((f) =>
          plan.owners
            ? `${f} (${plan.owners[f] ? `from ${plan.owners[f]}` : 'not from a mod Alton installed'})`
            : f,
        )}
        tone="text-amber/90"
      />
      <List
        title="Older version's files (moved aside and kept)"
        items={plan.older ?? []}
        tone="text-amber/90"
      />
      <List title="Already there, exactly the same" items={plan.same} tone="text-ice/50" />
      <List
        title="Skipped"
        items={plan.skipped.map((x) => `${x.path}: ${x.why}`)}
        tone="text-ice/50"
      />
      {plan.missing.map((m) => (
        <div key={m} className="text-amber">
          {m}
        </div>
      ))}
      {plan.hints.map((h) => (
        <div key={h} className="text-[12px] text-ice/60">
          From its readme: {h}
        </div>
      ))}
      <div className="text-[12px] text-ice/60">{plan.source}</div>
      {plan.undo && <div className="text-[12px] text-ice/60">To undo: {plan.undo}</div>}
      {plan.problem && (
        <div role="alert" className="text-amber">
          {plan.problem}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className={pill} disabled={!!plan.problem || busy} onClick={install}>
          <PackageCheck size={12} /> {busy ? 'Installing…' : 'Install'}
        </button>
        <button type="button" className={pill} onClick={cancel}>
          <X size={12} /> Cancel
        </button>
      </div>
    </section>
  );
}

function Downloads({
  list,
  onMsg,
  onPlan,
}: {
  list: ModDownload[];
  onMsg: (r: Rdr2Result) => void;
  onPlan: (p: ModInstallPlan) => void;
}) {
  if (!list.length) return null;
  const act = (p: Promise<Rdr2Result>): void => void p.then(onMsg).catch(() => undefined);
  return (
    <section aria-label="Downloads" className="flex flex-col gap-1">
      <Label>Downloads</Label>
      <ul className="flex flex-col divide-y divide-line/30 text-[13px]">
        {list.slice(0, 8).map((x) => {
          const pct = x.total ? Math.min(100, Math.round((x.got / x.total) * 100)) : 0;
          return (
            <li key={x.id} className={`flex items-center gap-3 py-1.5 ${HALO}`}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-ice">
                  {x.fileName || x.modName}{' '}
                  <span className="text-ice/50">
                    · {x.gameName} · {SOURCE_LABEL[x.source]}
                  </span>
                </div>
                {x.state === 'downloading' && (
                  <div
                    role="progressbar"
                    aria-label={`Downloading ${x.fileName || x.modName}`}
                    aria-valuenow={pct}
                    className="mt-1 h-1 w-full overflow-hidden rounded-full bg-line/40"
                  >
                    <div className="h-full bg-accent" style={{ width: `${pct}%` }} />
                  </div>
                )}
                <div
                  className={`text-[12px] ${x.state === 'failed' ? 'text-amber' : x.state === 'done' ? 'text-ok' : 'text-ice/55'}`}
                >
                  {x.state === 'downloading' && x.total
                    ? `${mb(x.got)} of ${mb(x.total)} (${pct}%)${x.tries > 1 ? ` · try ${x.tries}` : ''}`
                    : x.message}
                </div>
              </div>
              <div className="flex shrink-0 gap-1.5">
                {x.state === 'done' && (
                  <button
                    type="button"
                    className={small}
                    aria-label={`Install ${x.fileName || x.modName}`}
                    onClick={() =>
                      void window.arc.browse
                        .plan(x.id)
                        .then(onPlan)
                        .catch((e: unknown) => onMsg({ ok: false, message: cleanError(e) }))
                    }
                  >
                    <PackageCheck size={11} /> Install
                  </button>
                )}
                {x.state === 'done' && (
                  <button
                    type="button"
                    className={small}
                    onClick={() => act(window.arc.browse.showFile(x.id))}
                  >
                    <FolderOpen size={11} /> Show
                  </button>
                )}
                {(x.state === 'failed' || x.state === 'cancelled') && (
                  <button
                    type="button"
                    className={small}
                    onClick={() => act(window.arc.browse.retry(x.id))}
                  >
                    <RotateCcw size={11} /> Try again
                  </button>
                )}
                {ACTIVE.includes(x.state) ? (
                  <button
                    type="button"
                    className={small}
                    onClick={() => act(window.arc.browse.cancel(x.id))}
                  >
                    <X size={11} /> Cancel
                  </button>
                ) : (
                  <button
                    type="button"
                    className={small}
                    aria-label={`Take ${x.fileName || x.modName} off the list`}
                    onClick={() => act(window.arc.browse.forget(x.id))}
                  >
                    <X size={11} />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Several mods at once: pick them, see what they need, download the lot. */
function Basket({
  gameKey,
  items,
  onRemove,
  onClear,
  onMsg,
}: {
  gameKey: string;
  items: Array<BasketItem & { name: string }>;
  onRemove(it: BasketItem): void;
  onClear(): void;
  onMsg(r: Rdr2Result): void;
}) {
  const [plan, setPlan] = useState<BasketPlan | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => setPlan(null), [items.length, gameKey]);
  if (!items.length) return null;
  const todo = plan?.entries.filter((e) => !e.have && e.fileId) ?? [];
  return (
    <section aria-label="Your basket" className={`flex flex-col gap-2 ${HALO}`}>
      <Label>Your basket ({items.length})</Label>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((i) => (
          <li key={`${i.source}:${i.id}`}>
            <button
              type="button"
              className={small}
              aria-label={`Take ${i.name} out of the basket`}
              onClick={() => onRemove(i)}
            >
              {i.name} <X size={10} />
            </button>
          </li>
        ))}
      </ul>
      {plan && (
        <div className="text-[13px]">
          <p className={plan.ok ? 'text-ice/70' : 'text-amber'}>{plan.message}</p>
          <ul className="mt-1 flex flex-col divide-y divide-line/30">
            {plan.entries.map((e) => (
              <li key={`${e.source}:${e.id}`} className="py-1.5">
                <span className="text-ice">{e.name}</span>{' '}
                <span className="text-[12px] text-ice/55">
                  {e.have
                    ? '· you already have it'
                    : e.role === 'needed'
                      ? `· needed by ${e.neededBy}`
                      : '· your pick'}
                  {!e.have &&
                    (e.fileId ? ` · ${e.fileName}` : ' · no file to pick, get it by hand')}
                  {!e.have && e.sizeMB ? ` (${e.sizeMB.toFixed(1)} MB)` : ''}
                </span>
              </li>
            ))}
          </ul>
          {plan.unresolved.length > 0 && (
            <p className="mt-1 text-[12px] text-amber">
              Also needed, but Alton can’t match them to a mod to download:{' '}
              {plan.unresolved.map((u) => `${u.name} (for ${u.neededBy})`).join(', ')}.
            </p>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={pill}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void window.arc.browse
              .basket(
                gameKey,
                items.map(({ source, id }) => ({ source, id })),
              )
              .then(setPlan)
              .catch((e: unknown) => onMsg({ ok: false, message: cleanError(e) }))
              .finally(() => setBusy(false));
          }}
        >
          Work out what’s needed
        </button>
        {plan && todo.length > 0 && (
          <button
            type="button"
            className={pill}
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void window.arc.browse
                .basketGet(gameKey, plan.entries)
                .then((r) => {
                  onMsg(r);
                  if (r.ok) onClear();
                })
                .catch((e: unknown) => onMsg({ ok: false, message: cleanError(e) }))
                .finally(() => setBusy(false));
            }}
          >
            <Download size={12} /> Download all ({todo.length})
          </button>
        )}
        <button type="button" className={small} onClick={onClear}>
          Empty basket
        </button>
      </div>
      <p className="text-[12px] text-ice/50">
        Nothing is installed from here: each download gets its own install plan to review.
      </p>
    </section>
  );
}

function Details({
  d,
  gameKey,
  onBack,
  onMsg,
  inBasket,
  onBasket,
}: {
  d: ModDetails;
  gameKey: string;
  onBack: () => void;
  onMsg: (r: Rdr2Result) => void;
  inBasket: boolean;
  onBasket: () => void;
}) {
  const [best, setBest] = useState('');
  // The file that suits your game goes first, so it's never cut off the list.
  const files = d.files
    .filter((f) => f.kind !== 'old')
    .sort((a, b) => Number(b.id === best) - Number(a.id === best));
  const get = (fileId: string): void =>
    void window.arc.browse
      .download(gameKey, d.source, d.id, fileId, d.name)
      .then(onMsg)
      .catch((e: unknown) => onMsg({ ok: false, message: cleanError(e) }));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <button type="button" className={pill} onClick={onBack}>
          <ArrowLeft size={12} /> Back
        </button>
        <button type="button" className={pill} onClick={() => open(d.url)}>
          <ExternalLink size={12} /> Open on {SOURCE_LABEL[d.source]}
        </button>
        {d.source !== 'workshop' && (
          <button type="button" className={pill} aria-pressed={inBasket} onClick={onBasket}>
            <Plus size={12} /> {inBasket ? 'In your basket' : 'Add to basket'}
          </button>
        )}
        {d.source === 'workshop' && !d.installed && (
          <button type="button" className={pill} onClick={() => open(steamItemPage(d.id))}>
            <Download size={12} /> Subscribe in Steam
          </button>
        )}
      </div>
      <div className={`flex gap-4 ${HALO}`}>
        <Thumb url={d.image} size={96} />
        <div className="min-w-0">
          <h3 className="font-alt text-[22px] font-light text-ice">{d.name}</h3>
          <p className="text-[12px] text-ice/60">
            {[
              d.author && `by ${d.author}`,
              d.version && `version ${d.version}`,
              d.downloads ? `${count(d.downloads)} downloads` : '',
              d.likes
                ? `${count(d.likes)} ${d.source === 'workshop' ? 'subscribers' : d.source === 'nexus' ? 'endorsements' : 'followers'}`
                : '',
              d.updatedAt && `updated ${day(d.updatedAt)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {d.installed && <p className="text-[12px] text-ok">Installed</p>}
          {d.tags.length > 0 && <p className="text-[12px] text-ice/50">{d.tags.join(' · ')}</p>}
        </div>
      </div>
      {d.source !== 'workshop' && <Compat d={d} gameKey={gameKey} onFile={setBest} />}
      {d.requires.length > 0 && (
        <section aria-label="Needs">
          <Label>Needs these too</Label>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {d.requires.map((r) => (
              <li key={r.name}>
                {r.url ? (
                  <button type="button" className={small} onClick={() => open(r.url ?? '')}>
                    {r.name} <ExternalLink size={10} />
                  </button>
                ) : (
                  <span className={small}>{r.name}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      {files.length > 0 && (
        <section aria-label="Files">
          <Label>Files</Label>
          <ul className="mt-1.5 flex flex-col divide-y divide-line/30 text-[13px]">
            {files.slice(0, 12).map((f) => (
              <li key={f.id} className={`py-1.5 ${HALO}`}>
                {d.source !== 'workshop' && (
                  <button
                    type="button"
                    className={`${small} float-right ml-2`}
                    aria-label={`Download ${f.name}`}
                    onClick={() => get(f.id)}
                  >
                    <Download size={11} /> Download
                  </button>
                )}
                <span className="text-ice">{f.name}</span>{' '}
                {f.id === best && <span className="text-ok">for your game · </span>}
                <span className="text-ice/55">
                  {[
                    f.version,
                    f.kind !== 'other' && f.kind,
                    f.sizeMB !== undefined && `${f.sizeMB} MB`,
                    day(f.uploadedAt),
                    f.for,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {f.note && <div className="text-[12px] text-ice/50">{f.note}</div>}
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[12px] text-ice/45">
            {d.source === 'workshop'
              ? 'Steam downloads Workshop items: subscribe in Steam.'
              : d.source === 'nexus'
                ? 'Downloads are checked against Nexus. Nexus only lets Premium members download from other apps; otherwise Alton opens the file on Nexus for you.'
                : 'Downloads are checked against Modrinth (SHA-512). Pick the file for your game version and loader.'}{' '}
            When it’s downloaded, press Install on it: you’ll see a plan first.
          </p>
        </section>
      )}
      <section aria-label="Description">
        <Label>About this mod</Label>
        <p className={`mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-ice/80 ${HALO}`}>
          {d.description || d.summary || 'No description.'}
        </p>
      </section>
    </div>
  );
}

const VERDICT_TONE: Record<CompatReport['verdict'], string> = {
  incompatible: 'text-alert',
  conflict: 'text-amber',
  needs: 'text-amber',
  installed: 'text-ok',
  works: 'text-ok',
  probably: 'text-ice',
};

/** Will it work? (Stage I): the verdict, how sure it is, and each finding with its source. */
export function Compat({
  d,
  gameKey,
  onFile,
}: {
  d: ModDetails;
  gameKey: string;
  onFile?: (id: string) => void;
}) {
  const [r, setR] = useState<CompatReport | null | 'error'>(null);
  useEffect(() => {
    setR(null);
    let live = true;
    void window.arc.browse
      .compat(gameKey, d.source, d.id)
      .then((x) => {
        if (!live) return;
        setR(x);
        if (x.file) onFile?.(x.file.id);
      })
      .catch(() => live && setR('error'));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameKey, d.source, d.id]);
  return (
    <section aria-label="Will it work?" className="rounded-lg border border-line/40 bg-void/30 p-3">
      <Label>Will it work?</Label>
      {r === null ? (
        <p className={`mt-1.5 text-[13px] text-ice/60 ${HALO}`}>Checking against your game…</p>
      ) : r === 'error' ? (
        <p className={`mt-1.5 text-[13px] text-ice/60 ${HALO}`}>
          Alton couldn’t check this one just now.
        </p>
      ) : (
        <>
          <p className={`mt-1.5 text-[14px] ${VERDICT_TONE[r.verdict]} ${HALO}`}>
            {r.headline}{' '}
            <span className="ml-1 rounded-full border border-line/60 px-2 py-0.5 text-[11px] text-ice/70">
              How sure: {SURE_LABEL[r.sure]}
            </span>
          </p>
          <ul className="mt-2 flex flex-col gap-1 text-[13px]">
            {r.findings.map((f) => (
              <li key={f.text} className={`flex gap-2 ${HALO}`}>
                <span
                  aria-hidden
                  className={
                    f.ok === true ? 'text-ok' : f.ok === false ? 'text-amber' : 'text-ice/50'
                  }
                >
                  {f.ok === true ? '✓' : f.ok === false ? '✗' : '?'}
                </span>
                <span className="min-w-0">
                  <span className="text-ice/90">{f.text}</span>{' '}
                  <span className="text-[11.5px] text-ice/45">
                    {SURE_LABEL[f.sure]} · from {f.source}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          {r.file && (
            <p className={`mt-2 text-[12px] text-ok ${HALO}`}>
              The file for your game: {r.file.name} (marked below).
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** "Find mods that…": describe what you want; Alton searches and picks. */
export function Finder({ gameKey, onOpen }: { gameKey: string; onOpen(c: ModCard): void }) {
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<FindResult | null>(null);
  useEffect(() => setRes(null), [gameKey]);
  const run = (text: string): void => {
    setBusy(true);
    setRes(null);
    void window.arc.browse
      .find(gameKey, text)
      .then(setRes)
      .catch((err: unknown) =>
        setRes({ ok: false, message: cleanError(err), found: [], queries: [] }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <section aria-label="Find mods by idea" className="flex flex-col gap-2">
      <form
        className="flex flex-wrap items-center justify-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run(wish);
        }}
      >
        <input
          value={wish}
          onChange={(e) => setWish(e.target.value)}
          placeholder="Or say what you want: “make it more realistic”…"
          aria-label="Describe the mods you want"
          maxLength={300}
          className={`${field} w-96 max-w-full`}
        />
        <button type="submit" className={pill} disabled={busy || wish.trim().length < 3}>
          <Sparkles size={12} /> {busy ? 'Finding…' : 'Find mods'}
        </button>
        <button type="button" className={pill} disabled={busy} onClick={() => run('')}>
          Suggest for me
        </button>
      </form>
      {res && (
        <div className={HALO}>
          <p
            role="status"
            className={`text-center text-[12px] ${res.ok ? 'text-ice/60' : 'text-amber'}`}
          >
            {res.message}
            {res.queries.length ? ` Searched for: ${res.queries.join(', ')}.` : ''}
          </p>
          <ul className="mt-1 flex flex-col divide-y divide-line/30">
            {res.found.map((f) => (
              <Fragment key={`${f.card.source}:${f.card.id}`}>
                <Card c={f.card} onOpen={() => onOpen(f.card)} />
                <li className="pb-2 pl-[68px] text-[12px] text-accent">
                  {f.reason}
                  {f.caution && <span className="ml-2 text-amber">⚠ {f.caution}</span>}
                </li>
              </Fragment>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Card({ c, onOpen }: { c: ModCard; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={`flex w-full gap-3 py-2.5 text-left transition hover:bg-accent/5 ${HALO}`}
      >
        <Thumb url={c.image} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14px] text-ice">
            {c.name}
            {c.installed && <span className="ml-2 text-[11px] text-ok">Installed</span>}
          </div>
          <div className="line-clamp-2 text-[12px] text-ice/60">{c.summary}</div>
          <div className="mt-0.5 flex gap-3 text-[11px] text-ice/45">
            {c.author && <span>by {c.author}</span>}
            {c.downloads ? (
              <span className="inline-flex items-center gap-1">
                <Download size={10} /> {count(c.downloads)}
              </span>
            ) : null}
            {c.likes ? (
              <span className="inline-flex items-center gap-1">
                <Heart size={10} /> {count(c.likes)}
              </span>
            ) : null}
            {c.updatedAt ? <span>{day(c.updatedAt)}</span> : null}
          </div>
        </div>
      </button>
    </li>
  );
}

export function BrowseTab() {
  const [games, setGames] = useState<BrowseGame[] | null>(null);
  const [gameKey, setGameKey] = useState('');
  const [source, setSource] = useState<ModSourceId | ''>('');
  const [text, setText] = useState('');
  const [sort, setSort] = useState<BrowseSort>('popular');
  const [res, setRes] = useState<BrowseResult | null>(null);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [details, setDetails] = useState<ModDetails | null>(null);
  const [dl, setDl] = useState<ModDownload[]>([]);
  const [msg, setMsg] = useState<Rdr2Result | null>(null);
  const [plan, setPlan] = useState<ModInstallPlan | null>(null);
  const [basket, setBasket] = useState<Array<BasketItem & { name: string }>>([]);
  const ask = useRef(0);

  useEffect(() => {
    void window.arc.browse
      .downloads()
      .then(setDl)
      .catch(() => undefined);
    return window.arc.browse.onDownloads(setDl);
  }, []);

  useEffect(() => {
    void window.arc.browse
      .games()
      .then((g) => {
        setGames(g);
        // A suggestion clicked on Installed mods opens straight onto that mod.
        const want = useUiStore.getState().openMod;
        const asked = want && g.find((x) => x.key === want.gameKey);
        const first = asked || g[0];
        if (first) {
          setGameKey(first.key);
          setSource(asked ? want.card.source : (first.sources[0]?.source ?? ''));
        }
        if (asked) {
          useUiStore.setState({ openMod: null });
          void window.arc.browse
            .details(asked.key, want.card.source, want.card.id)
            .then(setDetails)
            .catch((e: unknown) => setErr(cleanError(e)));
        }
      })
      .catch(() => setGames([]));
  }, []);

  const game = games?.find((g) => g.key === gameKey);

  const run = useCallback(
    (p: number) => {
      if (!gameKey || !source) return;
      const n = ++ask.current;
      setBusy(true);
      setErr('');
      void window.arc.browse
        .search(gameKey, source, text, sort, p)
        .then((r) => {
          if (n !== ask.current) return;
          setRes((old) => (p > 0 && old ? { ...r, cards: [...old.cards, ...r.cards] } : r));
          setPage(p);
        })
        .catch((e: unknown) => n === ask.current && setErr(cleanError(e)))
        .finally(() => n === ask.current && setBusy(false));
    },
    [gameKey, source, text, sort],
  );

  // New game, site or order: look again from the top (typing waits for Enter).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => run(0), [gameKey, source, sort]);

  const showMod = (c: ModCard): void => {
    setErr('');
    void window.arc.browse
      .details(gameKey, c.source, c.id)
      .then(setDetails)
      .catch((e: unknown) => setErr(cleanError(e)));
  };

  if (!games)
    return (
      <p className={`p-6 text-center text-ice/60 ${HALO}`}>Finding your games on the mod sites…</p>
    );

  const srcInfo = game?.sources.find((s) => s.source === source);
  return (
    <div className="flex h-full min-h-0 flex-col gap-5 overflow-y-auto px-2 pb-4 pt-2">
      <div className={`text-center ${HALO}`}>
        <h2 className="font-alt text-[30px] font-light text-ice">Browse mods</h2>
        <p className="text-[13px] text-ice/60">
          Nexus Mods, Modrinth and the Steam Workshop, for the games you have installed.
        </p>
        {msg && (
          <p role="status" className={`mt-2 text-[13px] ${msg.ok ? 'text-ok' : 'text-amber'}`}>
            {msg.message}
          </p>
        )}
      </div>

      {plan && <PlanPanel plan={plan} onPlan={setPlan} onDone={setMsg} />}
      <Basket
        gameKey={gameKey}
        items={basket}
        onRemove={(i) =>
          setBasket((b) => b.filter((x) => !(x.source === i.source && x.id === i.id)))
        }
        onClear={() => setBasket([])}
        onMsg={setMsg}
      />
      <Downloads list={dl} onMsg={setMsg} onPlan={setPlan} />

      {!games.length ? (
        <p className={`text-center text-[13px] text-ice/60 ${HALO}`}>
          None of your installed games are on Nexus Mods, Modrinth or the Steam Workshop yet. Check
          the Game library has found your games.
        </p>
      ) : details ? (
        <Details
          d={details}
          gameKey={gameKey}
          onBack={() => setDetails(null)}
          onMsg={setMsg}
          inBasket={basket.some((b) => b.source === details.source && b.id === details.id)}
          onBasket={() =>
            setBasket((b) =>
              b.some((x) => x.source === details.source && x.id === details.id)
                ? b.filter((x) => !(x.source === details.source && x.id === details.id))
                : [...b, { source: details.source, id: details.id, name: details.name }],
            )
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <select
              aria-label="Game"
              value={gameKey}
              onChange={(e) => {
                const g = games.find((x) => x.key === e.target.value);
                setGameKey(e.target.value);
                setBasket([]);
                setRes(null);
                setSource(
                  g?.sources.find((s) => s.source === source)?.source ??
                    g?.sources[0]?.source ??
                    '',
                );
              }}
              className={field}
            >
              {games.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.name}
                </option>
              ))}
            </select>
            {game?.sources.map((s) => (
              <button
                key={s.source}
                type="button"
                aria-pressed={s.source === source}
                className={`${pill} ${s.source === source ? pillOn : ''}`}
                onClick={() => {
                  setRes(null);
                  setSource(s.source);
                }}
              >
                {SOURCE_LABEL[s.source]}
              </button>
            ))}
          </div>
          <form
            className="flex flex-wrap items-center justify-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(0);
            }}
          >
            <input
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={
                srcInfo?.searchable === false ? 'Filter installed items…' : 'Search mods…'
              }
              aria-label="Search mods"
              maxLength={100}
              className={`${field} w-72`}
            />
            <button type="submit" className={pill} disabled={busy}>
              <Search size={12} /> Search
            </button>
            {srcInfo?.searchable !== false && (
              <select
                aria-label="Order"
                value={sort}
                onChange={(e) => setSort(e.target.value as BrowseSort)}
                className={field}
              >
                <option value="popular">Most popular</option>
                <option value="updated">Recently updated</option>
                <option value="new">Newest</option>
              </select>
            )}
          </form>

          <Finder gameKey={gameKey} onOpen={showMod} />

          {err && (
            <p role="alert" className={`text-center text-[13px] text-amber ${HALO}`}>
              {err}
            </p>
          )}
          {res?.note && (
            <p className={`text-center text-[12px] text-ice/60 ${HALO}`}>
              {res.note}{' '}
              {res.openUrl && (
                <button type="button" className={small} onClick={() => open(res.openUrl ?? '')}>
                  Search the Workshop in Steam <ExternalLink size={10} />
                </button>
              )}
            </p>
          )}

          <section aria-label="Mods" className="flex flex-col">
            <Label>
              {res
                ? `${res.total.toLocaleString('en-GB')} mod${res.total === 1 ? '' : 's'}`
                : 'Mods'}
            </Label>
            <ul className="mt-1 flex flex-col divide-y divide-line/30">
              {res?.cards.map((c) => (
                <Card key={`${c.source}:${c.id}`} c={c} onOpen={() => showMod(c)} />
              ))}
              {res && !res.cards.length && !busy && (
                <li className="py-6 text-center text-[13px] text-ice/60">Nothing found.</li>
              )}
              {busy && <li className="py-4 text-center text-[13px] text-ice/60">Looking…</li>}
            </ul>
            {res &&
              !busy &&
              res.cards.length < res.total &&
              res.cards.length >= (page + 1) * PAGE_SIZE && (
                <button
                  type="button"
                  className={`${pill} mx-auto mt-2`}
                  onClick={() => run(page + 1)}
                >
                  Show more
                </button>
              )}
          </section>
        </>
      )}
    </div>
  );
}
