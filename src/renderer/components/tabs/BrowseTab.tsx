/* Games › Browse mods (Stage H1): search Nexus Mods, Modrinth and the Steam Workshop for an
 * installed game, and read a mod's details (description, files, what it needs). Read-only:
 * downloading comes later. Everything shown comes from the mod sites, so it's plain text only,
 * and links only open the mod's own page on its own site. */
import { ArrowLeft, ExternalLink, Heart, Download, Search } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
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

function Details({ d, onBack }: { d: ModDetails; onBack: () => void }) {
  const files = d.files.filter((f) => f.kind !== 'old');
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <button type="button" className={pill} onClick={onBack}>
          <ArrowLeft size={12} /> Back
        </button>
        <button type="button" className={pill} onClick={() => open(d.url)}>
          <ExternalLink size={12} /> Open on {SOURCE_LABEL[d.source]}
        </button>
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
                <span className="text-ice">{f.name}</span>{' '}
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
            Downloading from Alton is coming next. For now, use “Open on {SOURCE_LABEL[d.source]}”.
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
  const ask = useRef(0);

  useEffect(() => {
    void window.arc.browse
      .games()
      .then((g) => {
        setGames(g);
        const first = g[0];
        if (first) {
          setGameKey(first.key);
          setSource(first.sources[0]?.source ?? '');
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
        .catch(
          (e: unknown) =>
            n === ask.current &&
            setErr(
              e instanceof Error
                ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
                : 'That didn’t work.',
            ),
        )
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
      .catch((e: unknown) =>
        setErr(
          e instanceof Error
            ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
            : 'That didn’t work.',
        ),
      );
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
      </div>

      {!games.length ? (
        <p className={`text-center text-[13px] text-ice/60 ${HALO}`}>
          None of your installed games are on Nexus Mods, Modrinth or the Steam Workshop yet. Check
          the Game library has found your games.
        </p>
      ) : details ? (
        <Details d={details} onBack={() => setDetails(null)} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <select
              aria-label="Game"
              value={gameKey}
              onChange={(e) => {
                const g = games.find((x) => x.key === e.target.value);
                setGameKey(e.target.value);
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
