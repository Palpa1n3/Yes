/** The playlist sorter on the phone: swipe or tap through the songs of an old playlist, and
 *  make a new private one from the ones you keep. The PC does the Spotify work (the sign-in
 *  stays there); the deck is the same one as the PC's Playlist sorter screen. */
import type { PhonePlaylist, PhoneSorter, PhoneSorterDeck } from '@shared/phone-sorter';

export interface SorterDeps {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  toast(text: string): void;
  confirm(text: string): boolean;
}

type View = PhoneSorter & { message?: string };

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function button(text: string, tap: () => void, cls = 'btn'): HTMLButtonElement {
  const b = make('button', cls, text);
  b.type = 'button';
  b.onclick = tap;
  return b;
}

/** Draw the sorter into the box. Returns once the first screen is up. */
export async function openSorter(box: HTMLElement, d: SorterDeps): Promise<void> {
  const art = new Map<string, string>();
  let busy = false;

  /** One thing at a time, with the problem shown if it fails. */
  const run = async (job: () => Promise<void>): Promise<void> => {
    if (busy) return;
    busy = true;
    box.setAttribute('aria-busy', 'true');
    try {
      await job();
    } catch (e) {
      d.toast(e instanceof Error ? e.message : 'That didn’t work.');
    } finally {
      busy = false;
      box.removeAttribute('aria-busy');
    }
  };
  const act = (path: string, body: unknown = {}): Promise<void> =>
    run(async () => draw(await d.post<View>(`/api/sorter/${path}`, body)));

  async function showArt(img: HTMLImageElement, url: string): Promise<void> {
    let data = art.get(url);
    if (data === undefined) {
      const r = await d
        .post<{ data: string | null }>('/api/sorter/image', { url })
        .catch(() => ({ data: null }));
      data = r.data ?? '';
      art.set(url, data);
    }
    if (data) {
      img.src = data;
      img.hidden = false;
    }
  }

  async function choose(): Promise<void> {
    box.replaceChildren(make('p', 'muted', 'Reading your playlists…'));
    const r = await d.get<{ message: string; playlists: PhonePlaylist[] }>('/api/sorter/playlists');
    const picked = new Set<PhonePlaylist>();
    const list = make('div', 'sorter-list');
    for (const p of [{ id: 'liked', name: 'Liked Songs', tracks: 0 }, ...r.playlists]) {
      const row = make('label', 'sorter-pick');
      const tick = make('input');
      tick.type = 'checkbox';
      tick.onchange = () => (tick.checked ? picked.add(p) : picked.delete(p));
      row.append(tick, make('span', '', p.tracks ? `${p.name} (${p.tracks})` : p.name));
      list.append(row);
    }
    const name = make('input', 'input');
    name.placeholder = 'Name for the new playlist';
    name.setAttribute('aria-label', 'Name for the new playlist');
    name.maxLength = 100;
    const pasted = make('textarea', 'input');
    pasted.placeholder = 'A friend’s songs: paste song links or “Title - Artist” lines';
    pasted.setAttribute('aria-label', 'Pasted songs');
    const go = button(
      'Start sorting',
      () => {
        if (!picked.size && !pasted.value.trim())
          return d.toast('Tick a playlist or paste some songs.');
        const first = [...picked][0]?.name ?? 'Pasted songs';
        void act('start', {
          sources: [...picked],
          newName: name.value.trim() || `${first} (sorted)`,
          pasted: pasted.value,
        });
      },
      'btn acc full',
    );
    box.replaceChildren(
      make('p', 'muted', r.message || 'Tick what to sort. Nothing you already have is changed.'),
      list,
      name,
      pasted,
      go,
    );
  }

  function deck(k: PhoneSorterDeck, message: string): void {
    const top = k.top;
    const head = make(
      'p',
      'muted',
      `${k.from}: ${k.left} to go · ${k.kept} kept · ${k.skipped} skipped`,
    );
    const parts: HTMLElement[] = [head];
    if (message) parts.push(make('p', 'muted', message));
    if (top) {
      const card = make('div', 'sorter-card');
      const img = make('img');
      img.alt = '';
      img.hidden = true;
      if (top.image) void showArt(img, top.image);
      card.append(
        img,
        make('div', 'sorter-title', top.title),
        make('div', 'muted', top.artists.join(', ')),
      );
      const why = top.suggested?.why || top.from;
      if (why) card.append(make('div', 'muted', why));
      const decide = (keep: boolean): void => void act('decide', { id: top.id, keep });
      // Swipe right to keep, left to skip.
      let x0: number | null = null;
      card.onpointerdown = (e) => (x0 = e.clientX);
      card.onpointercancel = () => (x0 = null);
      card.onpointerup = (e) => {
        const dx = x0 == null ? 0 : e.clientX - x0;
        x0 = null;
        if (Math.abs(dx) > 70) decide(dx > 0);
      };
      const listen = make('a', 'btn', 'Listen in Spotify');
      listen.href = `https://open.spotify.com/track/${encodeURIComponent(top.id)}`;
      listen.target = '_blank';
      listen.rel = 'noopener';
      const row = make('div', 'sorter-row');
      row.append(
        button('✕ Skip', () => decide(false)),
        button('✓ Keep', () => decide(true), 'btn acc'),
      );
      parts.push(card, row, listen);
    } else parts.push(make('p', '', 'That was the last song.'));

    const more = make('div', 'sorter-row');
    const undo = button('Undo', () => void act('undo'));
    undo.disabled = !k.canUndo;
    more.append(undo);
    if (k.kept >= 3)
      more.append(
        button('Suggest more like these', () => {
          d.toast('Looking for songs…');
          void act('suggest', { mode: 'both' });
        }),
      );
    parts.push(more);
    if (k.lastKept.length) parts.push(make('p', 'muted', `Last kept: ${k.lastKept.join('; ')}`));

    const create = button(
      `Make “${k.newName}” (${k.kept})`,
      () => {
        if (
          !d.confirm(
            `Make a new private Spotify playlist “${k.newName}” with ${k.kept} songs? Your other playlists aren’t changed.`,
          )
        )
          return;
        void run(async () => {
          const r = await d.post<{ message: string; url: string }>('/api/sorter/create', {
            confirm: true,
          });
          const link = make('a', 'btn acc full', 'Open it in Spotify');
          link.href = r.url;
          link.target = '_blank';
          link.rel = 'noopener';
          box.replaceChildren(
            make('p', '', r.message),
            link,
            button('Sort another', () => void run(choose), 'btn full'),
          );
        });
      },
      'btn acc full',
    );
    create.disabled = !k.kept;
    parts.push(
      create,
      button(
        'Start again',
        () => {
          if (d.confirm('Throw away this sorting and pick again? Your playlists aren’t changed.'))
            void act('discard');
        },
        'btn full',
      ),
    );
    box.replaceChildren(...parts);
  }

  function draw(v: View): void {
    if (!v.connected)
      box.replaceChildren(
        make('p', 'muted', 'Connect Spotify first, on the PC: Life › Playlist sorter.'),
      );
    else if (v.deck) deck(v.deck, v.message ?? '');
    else void run(choose);
  }

  const first = await d.get<View>('/api/sorter');
  draw(first);
}
