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
    <h3 className={`font-mono text-[11px] uppercase tracking-[0.3em] text-accent ${HALO}`}>
      {children}
    </h3>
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

  const start = async (id: string, name: string): Promise<void> => {
    setBusy(true);
    setMsg('Reading the songs…');
    try {
      const r = await window.arc.sorter.start(id, name, newName.trim() || `${name} (sorted)`);
      setMsg(r.message);
      if (r.session) {
        setSession(r.session);
        setSaved(null);
        setFinishing(false);
        setMade(null);
      }
    } catch (e) {
      fail(e);
    }
    setBusy(false);
  };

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
      const r = await window.arc.sorter.create(session);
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
          <Label>Sort which one?</Label>
          <ul className="space-y-1">
            <li>
              <button
                type="button"
                className={`${field} w-full text-left hover:border-accent`}
                disabled={busy}
                onClick={() => void start(LIKED, 'Liked Songs')}
              >
                Liked Songs
              </button>
            </li>
            {(playlists ?? []).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className={`${field} flex w-full items-center justify-between text-left hover:border-accent disabled:opacity-50`}
                  disabled={busy || !p.mine}
                  title={
                    p.mine
                      ? undefined
                      : 'Spotify only lets other apps read playlists you made or share.'
                  }
                  onClick={() => void start(p.id, p.name)}
                >
                  <span>{p.name}</span>
                  <span className="text-[11px] text-ice/60">
                    {p.mine
                      ? `${p.tracks} songs`
                      : `by ${p.owner || 'someone else'}: can’t be read`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {playlists && !playlists.length && (
            <p className="text-[13px] text-ice/60">No playlists found.</p>
          )}
          <button
            type="button"
            className={pill}
            onClick={() =>
              void window.arc.sorter
                .disconnect()
                .then(setStatus)
                .then(() => setPlaylists(null))
            }
          >
            Disconnect Spotify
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
          <p className="text-ice/60">Your old playlists aren’t changed.</p>
          <div className="flex gap-2">
            <button
              type="button"
              className={pill}
              disabled={busy || !session.newName.trim()}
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
