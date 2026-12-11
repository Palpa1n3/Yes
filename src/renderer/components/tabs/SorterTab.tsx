/* Life › Playlist sorter: go through an old Spotify playlist one song at a time, keep or skip
 * each (swipe, arrow keys or buttons), let Alton suggest more songs in the same style, and make
 * a NEW private playlist from what you kept. Existing playlists are never changed. */
import { Check, ExternalLink, Play, Sparkles, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import {
  LIKED,
  counts,
  decide,
  msText,
  undo,
  addToDeck,
  fewSongArtists,
  newSession,
  weaveSuggestions,
  type SorterSession,
  type SpPlaylist,
  type SpTrack,
} from '@shared/playlist-sorter';
import { cleanError } from './BrowseTab';

const HALO = '[text-shadow:0_0_4px_rgb(0_0_0),0_0_14px_rgb(0_0_0/.9)]';
const pill =
  'inline-flex items-center gap-1.5 rounded-full border border-accent/40 bg-void/40 px-3 py-1 font-mono text-[11px] uppercase tracking-[0.15em] text-accent transition hover:border-accent hover:bg-accent/15 disabled:opacity-40';
const field =
  'rounded-[8px] border border-line/70 bg-void/50 px-2.5 py-1.5 text-[13px] text-ice outline-none focus:border-accent';
const SWIPE = 110;
const SAVE_EVERY = 5;

function Label({ children }: { children: ReactNode }) {
  return (
    <h2 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h2>
  );
}

type Status = Awaited<ReturnType<Window['arc']['sorter']['status']>>;

/** A cover picture, fetched through Alton (only Spotify's own picture server is allowed). */
function Cover({ url, size }: { url?: string; size: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    if (url) void window.arc.sorter.image(url).then((s) => live && setSrc(s));
    return () => {
      live = false;
    };
  }, [url]);
  return src ? (
    <img src={src} alt="" width={size} height={size} className="rounded-[10px] object-cover" />
  ) : (
    <div
      aria-hidden
      style={{ width: size, height: size }}
      className="rounded-[10px] border border-line/60 bg-void/60"
    />
  );
}

export function SorterTab() {
  const [status, setStatus] = useState<Status | null>(null);
  const [clientId, setClientId] = useState('');
  const [playlists, setPlaylists] = useState<SpPlaylist[] | null>(null);
  const [session, setSession] = useState<SorterSession | null>(null);
  const [saved, setSaved] = useState<SorterSession | null>(null);
  const [newName, setNewName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [paste, setPaste] = useState('');
  const [addText, setAddText] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [artistName, setArtistName] = useState('');
  const [artistCount, setArtistCount] = useState(25);
  const [extras, setExtras] = useState<Array<{ artist: string; tracks: SpTrack[] }>>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [made, setMade] = useState<{ message: string; url: string } | null>(null);
  const [mode, setMode] = useState<'both' | 'same' | 'new'>('both');
  const [drag, setDrag] = useState(0);
  const since = useRef(0);
  const live = useRef<SorterSession | null>(null);
  live.current = session;

  const fail = (e: unknown): void => setMsg(cleanError(e));

  const loadPlaylists = useCallback(async () => {
    const r = await window.arc.sorter.playlists();
    if (r.ok) setPlaylists(r.playlists);
    else setMsg(r.message);
  }, []);

  useEffect(() => {
    void window.arc.sorter.status().then(setStatus).catch(fail);
    void window.arc.sorter
      .resume()
      .then(setSaved)
      .catch(() => undefined);
    return () => {
      if (live.current) void window.arc.sorter.save(live.current);
    };
  }, []);
  useEffect(() => {
    if (status?.connected && !playlists) void loadPlaylists().catch(fail);
  }, [status?.connected, playlists, loadPlaylists]);

  const change = useCallback((next: SorterSession): void => {
    setSession(next);
    since.current++;
    if (since.current % SAVE_EVERY === 0) void window.arc.sorter.save(next);
  }, []);
  const choose = useCallback(
    (keep: boolean): void => {
      setDrag(0);
      if (live.current?.queue.length) change(decide(live.current, keep));
    },
    [change],
  );
  const back = useCallback((): void => {
    if (live.current) change(undo(live.current));
  }, [change]);

  // Arrow keys: left skips, right keeps, Backspace undoes.
  useEffect(() => {
    if (!session || finishing) return;
    const on = (e: KeyboardEvent): void => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
      if (e.key === 'ArrowRight') choose(true);
      else if (e.key === 'ArrowLeft') choose(false);
      else if (e.key === 'Backspace') back();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [session, finishing, choose, back]);

  const connect = async (): Promise<void> => {
    setBusy(true);
    setMsg('Spotify opened in your browser. Sign in there, then come back.');
    try {
      const r = await window.arc.sorter.connect(clientId.trim() || undefined);
      setMsg(r.message);
      setStatus(await window.arc.sorter.status());
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  const accounts = status?.accounts ?? [];
  const many = accounts.length > 1;
  const keyOf = (p: { id: string; account?: string }): string => `${p.account ?? ''}|${p.id}`;
  /** Each account's Liked Songs and playlists. A playlist another connected account made is
   *  listed once, under that account (not as "can't be read" under this one too). */
  const sources: SpPlaylist[] = [
    ...accounts.map((a): SpPlaylist => ({
      id: LIKED,
      name: 'Liked Songs',
      tracks: 0,
      mine: true,
      owner: '',
      account: a.id,
      accountName: a.name,
    })),
    ...(playlists ?? []).filter(
      (p) => p.mine || !accounts.some((a) => a.id !== p.account && a.name === p.owner),
    ),
  ].sort((a, b) => (a.accountName ?? '').localeCompare(b.accountName ?? ''));
  const [makeIn, setMakeIn] = useState('');

  const start = async (): Promise<void> => {
    const chosen = sources
      .filter((p) => picked.has(keyOf(p)))
      .map((p) => ({
        id: p.id,
        name: many ? `${p.name} (${p.accountName ?? 'account'})` : p.name,
        ...(p.account ? { account: p.account } : {}),
      }));
    if (!chosen.length && !paste.trim() && !extras.length)
      return setMsg('Tick a playlist, paste some songs, or add an artist.');
    setBusy(true);
    setMsg('Reading the songs…');
    try {
      const label = chosen[0]?.name ?? extras[0]?.artist ?? 'Pasted songs';
      const name =
        newName.trim() || `${label}${chosen.length > 1 || extras.length ? ' + more' : ''} (sorted)`;
      const fromArtists = extras.flatMap((e) =>
        e.tracks.map((t) => ({ ...t, from: `By ${e.artist} (you asked for them)` })),
      );
      let r: Awaited<ReturnType<typeof window.arc.sorter.start>>;
      if (!chosen.length && !paste.trim()) {
        // Only artists: build the deck here (their songs are already looked up).
        const only = newSession(
          { id: 'mix', name: extras.map((e) => e.artist).join(' + ') },
          fromArtists,
          name,
        );
        await window.arc.sorter.save(only);
        r = { ok: true, message: `${only.queue.length} songs to go through.`, session: only };
      } else {
        r = await window.arc.sorter.start(chosen, name, paste.trim() || undefined);
        if (r.session && fromArtists.length) {
          let withArtists = r.session;
          for (const e of extras)
            withArtists = addToDeck(withArtists, e.tracks, `By ${e.artist} (you asked for them)`);
          await window.arc.sorter.save(withArtists);
          r = { ...r, session: withArtists };
        }
      }
      setMsg(r.message);
      if (r.session) {
        setExtras([]);
        setSession(r.session);
        setSaved(null);
        setFinishing(false);
        setMade(null);
        setPaste('');
      }
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  const addSongs = async (): Promise<void> => {
    if (!addText.trim() || !live.current) return;
    setBusy(true);
    setMsg('Looking the songs up…');
    try {
      const r = await window.arc.sorter.importPasted(addText);
      setMsg(r.message);
      if (r.tracks.length && live.current) {
        change(addToDeck(live.current, r.tracks));
        setAddText('');
        setShowAdd(false);
      }
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  /** Songs by an artist, looked up on Spotify. */
  const lookUpArtist = async (name: string): Promise<SpTrack[]> => {
    setBusy(true);
    setMsg(`Looking for songs by ${name}…`);
    try {
      const r = await window.arc.sorter.artistSongs(name, artistCount);
      setMsg(r.message);
      return r.tracks;
    } catch (e) {
      fail(e);
      return [];
    } finally {
      setBusy(false);
    }
  };
  const addArtistToStart = async (): Promise<void> => {
    const name = artistName.trim();
    if (name.length < 2) return;
    const tracks = await lookUpArtist(name);
    if (!tracks.length) return;
    setExtras((cur) => [
      ...cur.filter((e) => e.artist.toLowerCase() !== name.toLowerCase()),
      { artist: name, tracks },
    ]);
    setArtistName('');
  };
  const addArtistToDeck = async (name: string): Promise<void> => {
    if (!live.current || name.trim().length < 2) return;
    const tracks = await lookUpArtist(name.trim());
    if (tracks.length && live.current) {
      change(addToDeck(live.current, tracks, `By ${name.trim()} (you asked for them)`));
      setArtistName('');
    }
  };
  const artistRow = (go: () => void, label: string): ReactNode => (
    <div className="flex flex-wrap items-center gap-2">
      <input
        className={`${field} min-w-[12rem] flex-1`}
        value={artistName}
        maxLength={100}
        placeholder="Artist name, e.g. Radiohead"
        aria-label="Artist name"
        onChange={(e) => setArtistName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && go()}
      />
      <select
        className={field}
        aria-label="How many songs"
        value={artistCount}
        onChange={(e) => setArtistCount(Number(e.target.value))}
      >
        <option value={10}>about 10 songs</option>
        <option value={25}>about 25 songs</option>
        <option value={50}>up to 50 songs</option>
      </select>
      <button
        type="button"
        className={pill}
        disabled={busy || artistName.trim().length < 2}
        onClick={go}
      >
        {label}
      </button>
    </div>
  );

  const accountsBlock = (): ReactNode =>
    status ? (
      <div className="space-y-1 text-[13px] text-ice/85">
        <Label>Spotify accounts</Label>
        {status.accounts.map((a) => (
          <div key={a.id} className="flex items-center gap-2">
            <span className={a.active ? 'text-accent' : ''}>
              {a.name}
              {a.active ? ' (in use)' : ''}
            </span>
            {!a.active && (
              <button
                type="button"
                className={pill}
                onClick={() =>
                  void window.arc.sorter.switchAccount(a.id).then((st) => {
                    setStatus(st);
                    setPlaylists(null);
                    setPicked(new Set());
                  })
                }
              >
                Use
              </button>
            )}
            <button
              type="button"
              className={pill}
              aria-label={`Disconnect ${a.name}`}
              onClick={() =>
                void window.arc.sorter.disconnect(a.id).then((st) => {
                  setStatus(st);
                  setPlaylists(null);
                })
              }
            >
              Disconnect
            </button>
          </div>
        ))}
        <button
          type="button"
          className={pill}
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setMsg('Spotify opened in your browser. Sign in with the other account there.');
            void window.arc.sorter
              .connect(undefined, true)
              .then(async (r) => {
                setMsg(r.message);
                setStatus(await window.arc.sorter.status());
                setPlaylists(null);
                setPicked(new Set());
              })
              .catch(fail)
              .finally(() => setBusy(false));
          }}
        >
          Add another Spotify account
        </button>
        <p className="text-[11px] text-ice/55">
          A second account (it can be a free one) must first be added in your Spotify app’s{' '}
          <b>User Management</b> on developer.spotify.com/dashboard (its name and email). Only your
          own account needs Premium. If Spotify keeps signing in as the first account, log out of
          Spotify in your browser first.
        </p>
      </div>
    ) : null;

  const suggest = async (): Promise<void> => {
    if (!session) return;
    setBusy(true);
    setMsg('Alton is picking songs that fit what you kept…');
    try {
      const r = await window.arc.sorter.suggest(session, mode);
      setMsg(r.message);
      if (r.found.length && live.current) change(weaveSuggestions(live.current, r.found));
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  const create = async (): Promise<void> => {
    if (!session) return;
    setBusy(true);
    try {
      const r = await window.arc.sorter.create(session, makeIn || undefined);
      if (r.ok) {
        setMade({ message: r.message, url: r.url });
        setSession(null);
        setFinishing(false);
      } else setMsg(r.message);
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

  const top: SpTrack | undefined = session?.queue[0];
  const c = session ? counts(session) : null;

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4" aria-label="Playlist sorter">
      <div>
        <Label>Playlist sorter</Label>
        <p className="mt-1 max-w-2xl text-[13px] text-ice/75">
          Go through an old playlist one song at a time. Keep or skip each one, and Alton suggests
          more in the same style. Then it makes a new private playlist. Your old playlists are never
          changed.
        </p>
      </div>
      <p aria-live="polite" className="min-h-[1.25rem] text-[13px] text-accent">
        {msg}
      </p>

      {made && (
        <div className="max-w-xl rounded-[10px] border border-ok/50 p-3 text-[13px] text-ice">
          <p>{made.message}</p>
          {made.url && (
            <button
              type="button"
              className={`${pill} mt-2`}
              onClick={() => void window.arc.sorter.openPlaylist(made.url)}
            >
              <ExternalLink size={13} /> Open in Spotify
            </button>
          )}
        </div>
      )}

      {status && !status.connected && !session && (
        <div className="max-w-xl space-y-3 rounded-[10px] border border-line/60 p-3 text-[13px] text-ice/85">
          <p className="font-medium text-ice">Connect Spotify (once)</p>
          {!status.hasClientId && (
            <ol className="list-decimal space-y-1 pl-5 text-ice/75">
              <li>
                Open <b>developer.spotify.com/dashboard</b> and make an app (any name). Spotify
                needs Premium on your account for this.
              </li>
              <li>
                Under Redirect URIs add exactly{' '}
                <code className="text-accent">{status.redirectUri}</code>
              </li>
              <li>Tick “Web API”, save, then copy the app’s Client ID here.</li>
            </ol>
          )}
          {!status.hasClientId && (
            <input
              className={`${field} w-full font-mono`}
              placeholder="Client ID (32 letters and numbers)"
              aria-label="Spotify Client ID"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              maxLength={40}
            />
          )}
          <button type="button" className={pill} disabled={busy} onClick={() => void connect()}>
            Connect Spotify
          </button>
          <p className="text-ice/60">
            You sign in on Spotify’s own page. Alton never sees your password, and only keeps a
            sign-in token, encrypted on this PC.
          </p>
        </div>
      )}

      {status?.connected && !session && !made && (
        <div className="max-w-2xl space-y-3">
          {saved && (
            <div className="rounded-[10px] border border-accent/40 p-3 text-[13px] text-ice">
              <p>
                You were sorting <b>{saved.source.name}</b>: {saved.kept.length} kept,{' '}
                {saved.skipped.length} skipped, {saved.queue.length} left.
              </p>
              <div className="mt-2 flex gap-2">
                <button type="button" className={pill} onClick={() => setSession(saved)}>
                  Carry on
                </button>
                <button
                  type="button"
                  className={pill}
                  onClick={() => {
                    void window.arc.sorter.discard();
                    setSaved(null);
                  }}
                >
                  Throw away
                </button>
              </div>
            </div>
          )}
          {accountsBlock()}
          <label className="block text-[12px] text-ice/70">
            Name of the new playlist (leave empty to use “… (sorted)”)
            <input
              className={`${field} mt-1 w-full`}
              value={newName}
              maxLength={100}
              onChange={(e) => setNewName(e.target.value)}
              aria-label="New playlist name"
            />
          </label>
          <Label>Sort which ones? (tick one or more)</Label>
          <ul className="space-y-1">
            {sources.map((p, i) => (
              <li key={keyOf(p)}>
                {many && p.accountName !== sources[i - 1]?.accountName && (
                  <p className="mb-1 mt-2 text-[11px] uppercase tracking-[0.2em] text-accent">
                    {p.accountName}
                  </p>
                )}
                <label
                  className={`${field} flex w-full items-center gap-2 ${p.mine ? 'cursor-pointer hover:border-accent' : 'opacity-50'}`}
                  title={
                    p.mine
                      ? undefined
                      : 'Spotify only lets other apps read playlists you made or share. Paste its songs below instead.'
                  }
                >
                  <input
                    type="checkbox"
                    disabled={busy || !p.mine}
                    checked={picked.has(keyOf(p))}
                    aria-label={p.name}
                    onChange={(e) =>
                      setPicked((cur) => {
                        const next = new Set(cur);
                        if (e.target.checked) next.add(keyOf(p));
                        else next.delete(keyOf(p));
                        return next;
                      })
                    }
                  />
                  <span className="flex-1">{p.name}</span>
                  <span className="text-[11px] text-ice/60">
                    {p.id === LIKED
                      ? ''
                      : p.mine
                        ? `${p.tracks} songs`
                        : `by ${p.owner || 'someone else'}: can’t be read`}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          {playlists && !playlists.length && (
            <p className="text-[13px] text-ice/60">No playlists found.</p>
          )}
          <label className="block text-[12px] text-ice/70">
            Songs from a friend’s playlist (optional)
            <textarea
              className={`${field} mt-1 h-20 w-full`}
              value={paste}
              maxLength={30000}
              placeholder="Paste song links, or lines like: Song title - Artist"
              aria-label="Pasted songs"
              onChange={(e) => setPaste(e.target.value)}
            />
          </label>
          <p className="text-[11px] text-ice/55">
            Spotify only lets Alton read playlists you made or share. For a friend’s: open it in
            Spotify, press Ctrl+A to select the songs, Ctrl+C to copy, and paste here. Or ask them
            to make it collaborative and it shows up in your list.
          </p>
          <div className="space-y-2">
            <p className="text-[12px] text-ice/70">Songs by an artist you pick (optional)</p>
            {artistRow(() => void addArtistToStart(), 'Add artist')}
            {extras.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label="Artists added">
                {extras.map((e) => (
                  <li
                    key={e.artist}
                    className="flex items-center gap-1 rounded-full border border-accent/50 px-2 py-0.5 text-[12px] text-ice"
                  >
                    {e.artist} ({e.tracks.length})
                    <button
                      type="button"
                      aria-label={`Remove ${e.artist}`}
                      onClick={() => setExtras((cur) => cur.filter((x) => x.artist !== e.artist))}
                    >
                      <X size={11} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button type="button" className={pill} disabled={busy} onClick={() => void start()}>
            Start sorting
          </button>
        </div>
      )}

      {session && c && !finishing && (
        <div className="flex max-w-xl flex-col items-center gap-3">
          <p className="text-[12px] text-ice/70" aria-live="polite">
            {session.source.name} · {c.kept} kept · {c.skipped} skipped · {c.left} left
          </p>
          {top ? (
            <div
              role="group"
              aria-label={`${top.title} by ${top.artists.join(', ')}`}
              className="w-full touch-none select-none rounded-[14px] border border-line/70 bg-void/50 p-4 text-center"
              style={{
                transform: `translateX(${drag}px) rotate(${drag / 25}deg)`,
                transition: drag ? 'none' : 'transform .2s',
                borderColor:
                  drag > 30
                    ? 'rgb(var(--ok, 80 200 120))'
                    : drag < -30
                      ? 'rgb(var(--alert, 230 80 80))'
                      : undefined,
              }}
              onPointerDown={(e: PointerEvent<HTMLDivElement>) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                (e.currentTarget as HTMLElement).dataset['x'] = String(e.clientX);
              }}
              onPointerMove={(e) => {
                const x0 = Number((e.currentTarget as HTMLElement).dataset['x']);
                if (Number.isFinite(x0) && e.buttons) setDrag(e.clientX - x0);
              }}
              onPointerUp={(e) => {
                const x0 = Number((e.currentTarget as HTMLElement).dataset['x']);
                delete (e.currentTarget as HTMLElement).dataset['x'];
                const d = Number.isFinite(x0) ? e.clientX - x0 : 0;
                if (d > SWIPE) choose(true);
                else if (d < -SWIPE) choose(false);
                else setDrag(0);
              }}
            >
              <div className="flex justify-center">
                <Cover url={top.image} size={220} />
              </div>
              {top.from && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-line/60 px-2 py-0.5 text-[11px] text-ice/80">
                  {top.from}
                </p>
              )}
              {top.pasted && !top.from && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-line/60 px-2 py-0.5 text-[11px] text-ice/80">
                  From a pasted list
                </p>
              )}
              {top.suggested && (
                <p className="mt-2 inline-flex items-center gap-1 rounded-full border border-accent/50 px-2 py-0.5 text-[11px] text-accent">
                  <Sparkles size={11} />{' '}
                  {top.suggested.kind === 'same'
                    ? 'More by an artist you kept'
                    : 'New artist for you'}
                </p>
              )}
              <h4 className="mt-2 text-[18px] font-medium text-ice">{top.title}</h4>
              <p className="text-[14px] text-ice/80">{top.artists.join(', ')}</p>
              <p className="text-[12px] text-ice/55">
                {top.album}
                {top.ms ? ` · ${msText(top.ms)}` : ''}
              </p>
              {top.suggested?.why && (
                <p className="mt-1 text-[12px] text-ice/70">{top.suggested.why}</p>
              )}
            </div>
          ) : (
            <p className="text-[14px] text-ice">That’s the end of the playlist.</p>
          )}
          <div className="flex items-center gap-3">
            <button
              type="button"
              className={pill}
              disabled={!top}
              onClick={() => choose(false)}
              aria-label="Skip this song"
            >
              <X size={14} /> Skip
            </button>
            <button
              type="button"
              className={pill}
              disabled={!c.kept && !c.skipped}
              onClick={back}
              aria-label="Undo the last choice"
            >
              <Undo2 size={14} />
            </button>
            {top && (
              <button
                type="button"
                className={pill}
                onClick={() => void window.arc.sorter.play(top.uri)}
                aria-label="Play this song in Spotify"
              >
                <Play size={14} />
              </button>
            )}
            <button
              type="button"
              className={pill}
              disabled={!top}
              onClick={() => choose(true)}
              aria-label="Keep this song"
            >
              <Check size={14} /> Keep
            </button>
          </div>
          <p className="text-[11px] text-ice/50">
            Arrow keys: ← skip, → keep, Backspace undo. Or drag the card.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <select
              className={field}
              value={mode}
              aria-label="What to suggest"
              onChange={(e) => setMode(e.target.value as typeof mode)}
            >
              <option value="both">Same artists and new ones</option>
              <option value="same">More by artists I kept</option>
              <option value="new">New artists, same style</option>
            </select>
            <button
              type="button"
              className={pill}
              disabled={busy || c.kept < 3}
              onClick={() => void suggest()}
            >
              <Sparkles size={13} /> Suggest songs
            </button>
            <button
              type="button"
              className={pill}
              disabled={!c.kept}
              onClick={() => setFinishing(true)}
            >
              Finish
            </button>
          </div>
          <div className="w-full">
            <button type="button" className={pill} onClick={() => setShowAdd((v) => !v)}>
              Add songs from a friend’s playlist or an artist
            </button>
            {showAdd && (
              <div className="mt-2 space-y-2">
                <p className="text-[12px] text-ice/70">Or songs by an artist</p>
                {artistRow(() => void addArtistToDeck(artistName), 'Add this artist’s songs')}
                {fewSongArtists(session).length > 0 && (
                  <div>
                    <p className="text-[11px] text-ice/60">Artists you have only a few songs by:</p>
                    <ul className="mt-1 flex flex-wrap gap-1.5" aria-label="Artists with few songs">
                      {fewSongArtists(session).map((a) => (
                        <li key={a.name}>
                          <button
                            type="button"
                            className={pill}
                            disabled={busy}
                            onClick={() => void addArtistToDeck(a.name)}
                          >
                            {a.name} ({a.have})
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <textarea
                  className={`${field} h-20 w-full`}
                  value={addText}
                  maxLength={30000}
                  placeholder="Paste song links, or lines like: Song title - Artist"
                  aria-label="Songs to add"
                  onChange={(e) => setAddText(e.target.value)}
                />
                <button
                  type="button"
                  className={pill}
                  disabled={busy || !addText.trim()}
                  onClick={() => void addSongs()}
                >
                  Add to the deck
                </button>
              </div>
            )}
          </div>
          {c.kept < 3 && (
            <p className="text-[11px] text-ice/50">Keep 3 songs to unlock suggestions.</p>
          )}
        </div>
      )}

      {session && finishing && (
        <div className="max-w-xl space-y-3 rounded-[10px] border border-line/60 p-3 text-[13px] text-ice">
          <p>
            Make a new <b>private</b> playlist with <b>{session.kept.length}</b> songs
            {session.kept.some((t) => t.suggested) &&
              ` (${session.kept.filter((t) => t.suggested).length} of them suggestions)`}
            .
          </p>
          <input
            className={`${field} w-full`}
            value={session.newName}
            maxLength={100}
            aria-label="Playlist name"
            onChange={(e) => setSession({ ...session, newName: e.target.value })}
          />
          {session.skipped.length > 0 && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-2 text-[12px] text-ice/80">
                <input
                  type="checkbox"
                  checked={session.otherName !== undefined}
                  onChange={(e) => {
                    const { otherName: _o, ...rest } = session;
                    void _o;
                    setSession(
                      e.target.checked
                        ? { ...rest, otherName: `${session.source.name} (the rest)` }
                        : rest,
                    );
                  }}
                />
                Also make a second playlist from the {session.skipped.length} songs I skipped
              </label>
              {session.otherName !== undefined && (
                <input
                  className={`${field} w-full`}
                  value={session.otherName}
                  maxLength={100}
                  aria-label="Second playlist name"
                  onChange={(e) => setSession({ ...session, otherName: e.target.value })}
                />
              )}
            </div>
          )}
          {many && (
            <label className="block text-[12px] text-ice/70">
              Make it in which Spotify account?
              <select
                className={`${field} ml-2`}
                aria-label="Make the playlist in"
                value={makeIn || accounts.find((a) => a.active)?.id || ''}
                onChange={(e) => setMakeIn(e.target.value)}
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <p className="text-ice/60">Your old playlists aren’t changed.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={pill}
              disabled={busy || !session.newName.trim() || session.otherName === ''}
              onClick={() => void create()}
            >
              Make the playlist
            </button>
            <button type="button" className={pill} onClick={() => setFinishing(false)}>
              Back to sorting
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
