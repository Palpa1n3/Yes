/** Mods on the phone (Stage K): pick a game, see what's installed, ask for suggestions, search,
 *  check a mod will work, and start a hash-checked download on the PC. Installing and taking
 *  mods out stay on the PC. Data comes from the PC's /api/mods/*. */
import type { FoundMod } from '@shared/mod-finder';
import type { CompatReport } from '@shared/compat';
import type { BrowseResult, ModCard } from '@shared/mod-sources';
import type { PhonePlan } from '@shared/phone-mods';

export interface PhoneModGame {
  key: string;
  name: string;
}
export interface PhoneInstalled {
  alton: Array<{
    id: string;
    name: string;
    version: string;
    game: string;
    off: boolean;
    files?: number;
    restores?: number;
    newer?: string;
  }>;
  others: Array<{ name: string; version: string; game: string; newer?: string }>;
}
export interface PhoneDownload {
  id: string;
  name: string;
  file: string;
  game: string;
  state: string;
  got: number;
  total: number;
  message: string;
}
export interface ModsDeps {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  toast(text: string): void;
}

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

/** "42%" or "12.3 MB" for a download line. */
export function progressText(
  d: Pick<PhoneDownload, 'got' | 'total' | 'state' | 'message'>,
): string {
  if (d.state === 'downloading' && d.total > 0)
    return `${Math.min(99, Math.floor((d.got / d.total) * 100))}%`;
  if (d.state === 'downloading') return `${(d.got / 1e6).toFixed(1)} MB`;
  return d.message || d.state;
}

/** Downloads that just finished (so the phone can say so once). */
export function newlyDone(before: Map<string, string>, now: PhoneDownload[]): PhoneDownload[] {
  return now.filter((d) => d.state === 'done' && before.has(d.id) && before.get(d.id) !== 'done');
}

export function renderMods(
  box: HTMLElement,
  games: PhoneModGame[],
  state: { game: string },
  deps: ModsDeps,
  onGame: (key: string) => void,
): void {
  box.replaceChildren();
  if (!games.length) {
    box.appendChild(make('p', 'muted', 'No games to browse mods for yet.'));
    return;
  }
  const sel = make('select', 'input');
  for (const g of games) {
    const o = make('option', undefined, g.name);
    o.value = g.key;
    if (g.key === state.game) o.selected = true;
    sel.appendChild(o);
  }
  sel.onchange = () => onGame(sel.value);
  box.appendChild(sel);

  const out = make('div');
  const note = (t: string) => {
    out.replaceChildren(make('p', 'muted', t));
  };
  const showCompat = (host: HTMLElement, c: ModCard, r: CompatReport) => {
    host.replaceChildren();
    host.appendChild(make('p', undefined, r.headline));
    for (const f of r.findings.slice(0, 6))
      host.appendChild(make('p', 'muted', `${f.ok === false ? '✗' : f.ok ? '✓' : '·'} ${f.text}`));
    if (r.file && (r.verdict === 'works' || r.verdict === 'probably')) {
      const b = make('button', 'btn acc', 'Download to the PC');
      b.onclick = async () => {
        b.disabled = true;
        try {
          const res = await deps.post<{ ok: boolean; message: string }>('/api/mods/download', {
            game: state.game,
            source: c.source,
            id: c.id,
            file: r.file?.id,
            name: c.name,
          });
          deps.toast(res.message);
        } catch (e) {
          deps.toast((e as Error).message);
        }
        b.disabled = false;
      };
      host.append(b, make('p', 'muted', 'You press Install on the PC to see the plan.'));
    }
  };
  const card = (c: ModCard, why?: string): HTMLElement => {
    const li = make('div', 'li');
    li.style.flexDirection = 'column';
    li.style.alignItems = 'stretch';
    li.appendChild(make('b', undefined, c.name));
    li.appendChild(make('p', 'muted', why || c.summary.slice(0, 140)));
    const res = make('div');
    const chk = make('button', 'btn', 'Will it work?');
    chk.onclick = async () => {
      chk.disabled = true;
      res.replaceChildren(make('p', 'muted', 'Checking…'));
      try {
        showCompat(
          res,
          c,
          await deps.post<CompatReport>('/api/mods/compat', {
            game: state.game,
            source: c.source,
            id: c.id,
          }),
        );
      } catch (e) {
        res.replaceChildren(make('p', 'muted', (e as Error).message));
      }
      chk.disabled = false;
    };
    li.append(chk, res);
    return li;
  };

  const wish = make('input', 'input');
  wish.placeholder = 'What would you like? (or leave empty)';
  wish.maxLength = 300;
  const sug = make('button', 'btn acc', 'Suggest for me');
  sug.onclick = async () => {
    sug.disabled = true;
    note('Alton is looking…');
    try {
      const r = await deps.post<{ message: string; found: FoundMod[] }>('/api/mods/suggest', {
        game: state.game,
        wish: wish.value.trim(),
      });
      out.replaceChildren(make('p', 'muted', r.message));
      for (const f of r.found) out.appendChild(card(f.card, f.reason));
    } catch (e) {
      note((e as Error).message);
    }
    sug.disabled = false;
  };
  const q = make('input', 'input');
  q.placeholder = 'Search mods…';
  q.maxLength = 100;
  const go = make('button', 'btn', 'Search');
  go.onclick = async () => {
    const g = games.find((x) => x.key === state.game);
    if (!g || !q.value.trim()) return;
    go.disabled = true;
    note('Searching…');
    try {
      const r = await deps.post<BrowseResult>('/api/mods/search', {
        game: state.game,
        source: '',
        text: q.value.trim(),
      });
      out.replaceChildren();
      if (!r.cards.length) note('Nothing found.');
      for (const c of r.cards.slice(0, 10)) out.appendChild(card(c));
    } catch (e) {
      note((e as Error).message);
    }
    go.disabled = false;
  };
  const row1 = make('div', 'row');
  wish.style.flex = '1';
  row1.append(wish, sug);
  const row2 = make('div', 'row');
  q.style.flex = '1';
  row2.append(q, go);
  box.append(row1, row2, out);
}

export function renderInstalled(box: HTMLElement, v: PhoneInstalled): void {
  box.replaceChildren();
  const all = [
    ...v.alton.map((m) => ({ ...m })),
    ...v.others.map((m) => ({ ...m, off: false, files: undefined, restores: undefined })),
  ];
  if (!all.length) {
    box.appendChild(make('p', 'muted', 'No mods installed yet.'));
    return;
  }
  for (const m of all.slice(0, 40)) {
    const li = make('div', 'li');
    li.style.flexDirection = 'column';
    li.style.alignItems = 'stretch';
    li.append(
      make('span', undefined, `${m.name}${m.version ? ` ${m.version}` : ''}`),
      make('small', 'muted', `${m.off ? 'off · ' : ''}${m.newer ? `update: ${m.newer}` : m.game}`),
    );
    if (m.files != null)
      li.appendChild(make('small', 'muted', takeOutLine(m.files, m.restores ?? 0)));
    box.appendChild(li);
  }
}

/** What taking a mod out would do (the phone only shows this; taking out is done on the PC). */
export function takeOutLine(files: number, restores: number): string {
  return `Taking it out moves its ${files} file${files === 1 ? '' : 's'} aside (kept)${restores ? ` and puts back ${restores} game file${restores === 1 ? '' : 's'}` : ''}. Do it on the PC.`;
}

/** An install plan, ready to read. Install asks first; the PC checks the rest. */
export function renderPlan(
  host: HTMLElement,
  p: PhonePlan,
  deps: ModsDeps & { confirm(text: string): boolean },
  close: () => void,
): void {
  host.replaceChildren();
  host.appendChild(make('b', undefined, `${p.name} → ${p.game}`));
  host.appendChild(make('p', 'muted', p.why));
  host.appendChild(
    make(
      'p',
      undefined,
      `${p.files} file${p.files === 1 ? '' : 's'} would be added${p.replaces ? `; ${p.replaces} already there would be moved aside (kept)` : ''}${p.same ? `; ${p.same} are the same already` : ''}${p.older ? `; ${p.older} from an older version moved aside` : ''}.`,
    ),
  );
  const list = (title: string, items: string[], more = 0) => {
    if (!items.length) return;
    host.appendChild(make('small', 'muted', title));
    const ul = make('div');
    for (const t of items) ul.appendChild(make('div', 'muted', `· ${t}`));
    if (more > 0) ul.appendChild(make('div', 'muted', `· and ${more} more`));
    host.appendChild(ul);
  };
  list('Files', p.fileNames, p.files - p.fileNames.length);
  list('Moved aside first', p.replaceNames, p.replaces - p.replaceNames.length);
  list(
    'Skipped (never copied)',
    p.skipped.map((x) => `${x.path}: ${x.why}`),
    p.skippedCount - p.skipped.length,
  );
  list('Needs first', p.missing);
  list('Notes', p.hints);
  host.appendChild(make('p', 'muted', p.source));
  const row = make('div', 'row');
  const stop = make('button', 'btn', 'Close');
  stop.onclick = () => {
    void deps.post('/api/mods/cancel', { id: p.id }).catch(() => undefined);
    close();
  };
  row.appendChild(stop);
  if (p.ready) {
    const go = make('button', 'btn acc', 'Install');
    go.onclick = async () => {
      if (!deps.confirm(`Install ${p.name} into ${p.game} on the PC?`)) return;
      go.disabled = true;
      try {
        const r = await deps.post<{ ok: boolean; message: string }>('/api/mods/install', {
          id: p.id,
        });
        deps.toast(r.message);
        if (r.ok) close();
      } catch (e) {
        deps.toast((e as Error).message);
      }
      go.disabled = false;
    };
    row.appendChild(go);
  } else host.appendChild(make('p', undefined, p.blocked));
  host.appendChild(row);
}

export function renderDownloads(
  box: HTMLElement,
  list: PhoneDownload[],
  onReview?: (d: PhoneDownload) => void,
): void {
  box.replaceChildren();
  for (const d of list.slice(0, 6)) {
    const li = make('div', 'li');
    li.append(make('span', undefined, d.name || d.file), make('small', 'muted', progressText(d)));
    if (d.state === 'done' && onReview) {
      const b = make('button', 'btn', 'Review install');
      b.onclick = () => onReview(d);
      li.appendChild(b);
    }
    box.appendChild(li);
  }
}
