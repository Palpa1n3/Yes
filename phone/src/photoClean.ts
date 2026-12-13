/** "Clean up my phone" (Settings › Phone health): scan, show groups, and move what you tick to
 *  Android's recycle bin. Everything stays on the phone. */
import {
  batches,
  byMonth,
  cleanGroups,
  keptKey,
  sizeText,
  type CleanGroup,
  type GroupId,
  type PhotoItem,
} from '@shared/photos';
import { el, toast } from './dom';
import { button, cell, ensureAccess, preview, scanWithProgress, screen } from './photoKit';
import { Photos } from './photoNative';

const PAGE = 60;

export function openCleanup(): void {
  const { body } = screen('Clean up my phone', () => void Photos.cancelScan());

  let items: PhotoItem[] = [];
  let kept = new Set<string>();
  let before: number | undefined;
  let binned = 0;
  let binnedBytes = 0;
  /** What is ticked in each group, so it stays while you look around. */
  const ticked = new Map<GroupId, Set<number>>();
  const shown = new Map<GroupId, number>();
  let openGroup: GroupId | null = null;

  const scan = async (): Promise<void> => {
    body.textContent = '';
    try {
      const r = await scanWithProgress(body, {});
      items = r.items;
      kept = new Set(r.kept);
      ticked.clear();
      if (r.cancelled) toast('Stopped early: showing what was checked.');
      draw();
    } catch (e) {
      body.append(el('p', 'muted', (e as Error).message));
    }
  };

  const keep = async (list: PhotoItem[]): Promise<void> => {
    const keys = list.map(keptKey);
    await Photos.keep({ keys });
    for (const k of keys) kept.add(k);
  };

  /** Move to the recycle bin, one Android confirmation per batch. */
  const bin = async (list: PhotoItem[]): Promise<void> => {
    for (const batch of batches(list)) {
      const r = await Photos.remove({ items: batch.map((i) => ({ id: i.id, video: i.video })) });
      if (r.cancelled) break;
      const gone = new Set(batch.filter((i) => !i.favourite).map((i) => i.id));
      items = items.filter((i) => !gone.has(i.id));
      binned += r.done;
      binnedBytes += batch.filter((i) => gone.has(i.id)).reduce((n, i) => n + i.size, 0);
    }
    // Which copy is "the one kept" may have changed, so the copy groups start ticking afresh.
    ticked.delete('duplicates');
    ticked.delete('bursts');
    draw();
  };

  const run = (job: () => Promise<void>): void => {
    void job().catch((e: Error) => toast(e.message));
  };

  const swipe = (group: CleanGroup): void => {
    const queue = [...group.items];
    const choices: Array<'bin' | 'keep'> = [];
    const view = screen(`Swipe: ${group.title}`, () => finish(false));
    let done = false;
    const finish = (apply: boolean): void => {
      if (done) return;
      done = true;
      view.root.remove();
      if (!apply) return;
      run(async () => {
        await keep(queue.filter((_, k) => choices[k] === 'keep'));
        await bin(queue.filter((_, k) => choices[k] === 'bin'));
      });
    };
    const choose = (c: 'bin' | 'keep'): void => {
      if (choices.length >= queue.length) return;
      choices.push(c);
      step();
    };
    const step = (): void => {
      view.body.textContent = '';
      const item = queue[choices.length];
      const binCount = choices.filter((c) => c === 'bin').length;
      const wrap = el('div', 'photo-swipe');
      wrap.append(el('p', 'muted', `${choices.length} of ${queue.length} · ${binCount} to delete`));
      if (item) {
        const img = el('img');
        img.alt = item.video ? 'Video preview' : 'Picture';
        img.draggable = false;
        void preview(item, 800)
          .then((u) => (img.src = u))
          .catch(() => (img.alt = 'No preview'));
        let from: number | null = null;
        img.onpointerdown = (e) => {
          from = e.clientX;
          img.setPointerCapture(e.pointerId);
        };
        img.onpointermove = (e) => {
          if (from === null) return;
          const dx = e.clientX - from;
          img.style.transform = `translateX(${dx}px) rotate(${dx / 30}deg)`;
        };
        img.onpointerup = img.onpointercancel = (e) => {
          const dx = from === null ? 0 : e.clientX - from;
          from = null;
          img.style.transform = '';
          if (Math.abs(dx) > 80) choose(dx < 0 ? 'bin' : 'keep');
        };
        wrap.append(
          img,
          el('p', 'muted small', `${item.folder} · ${sizeText(item.size)}`),
          el('p', 'muted small', 'Swipe left to delete, right to keep'),
        );
      } else wrap.append(el('p', undefined, 'That’s all of them.'));
      const acts = el('div', 'photo-acts');
      acts.style.width = '100%';
      if (item)
        acts.append(
          button('⬅ Delete', 'btn red', () => choose('bin')),
          button('Keep ➡', 'btn acc', () => choose('keep')),
        );
      const undo = button('Undo', 'btn', () => {
        choices.pop();
        step();
      });
      undo.disabled = !choices.length;
      acts.append(
        undo,
        button(binCount ? `Finish: delete ${binCount}` : 'Finish', 'btn acc', () => finish(true)),
      );
      wrap.append(acts);
      view.body.append(wrap);
    };
    step();
  };

  const groupBody = (g: CleanGroup): HTMLElement => {
    const box = el('div');
    let picks = ticked.get(g.id);
    if (!picks) {
      picks = new Set(g.suggested);
      ticked.set(g.id, picks);
    }
    const chosen = (): PhotoItem[] => g.items.filter((i) => picks.has(i.id));
    const del = button('', 'btn red', () => run(() => bin(chosen())));
    const count = (): void => {
      const list = chosen();
      del.textContent = list.length
        ? `Delete ${list.length} (${sizeText(list.reduce((n, i) => n + i.size, 0))})`
        : 'Delete ticked';
      del.disabled = !list.length;
    };
    const acts = el('div', 'photo-acts');
    // Copy groups never offer "all": that would delete the one being kept too.
    const copies = g.id === 'duplicates' || g.id === 'bursts';
    const all = copies ? g.items.filter((i) => g.suggested.includes(i.id)) : g.items;
    acts.append(
      button(copies ? 'Tick the spares' : 'Tick all', 'btn', () => {
        for (const i of all) picks.add(i.id);
        draw();
      }),
      button('Untick all', 'btn', () => {
        picks.clear();
        draw();
      }),
      del,
      button(copies ? 'Delete all spares' : 'Delete whole group', 'btn red', () =>
        run(() => bin(all)),
      ),
      button('Swipe through', 'btn acc', () => swipe(g)),
      button('Keep the unticked (don’t suggest again)', 'btn', () =>
        run(async () => {
          await keep(g.items.filter((i) => !picks.has(i.id)));
          draw();
        }),
      ),
    );
    box.append(acts);
    const limit = shown.get(g.id) ?? PAGE;
    const visible = g.items.slice(0, limit);
    const sections: Array<[string, PhotoItem[]]> =
      g.id === 'screenshots' ? byMonth(visible) : [['', visible]];
    for (const [label, list] of sections) {
      if (label) box.append(el('h3', 'sub', label));
      const grid = el('div', 'photo-grid');
      for (const i of list)
        grid.append(
          cell(i, picks.has(i.id), `${i.video ? '▶ ' : ''}${sizeText(i.size)}`, (on) => {
            if (on) picks.add(i.id);
            else picks.delete(i.id);
            count();
          }),
        );
      box.append(grid);
    }
    if (g.items.length > limit)
      box.append(
        button(`Show more (${g.items.length - limit} left)`, 'btn full', () => {
          shown.set(g.id, limit + PAGE);
          draw();
        }),
      );
    count();
    return box;
  };

  const draw = (): void => {
    const groups = cleanGroups(items, { kept, before });
    body.textContent = '';
    if (binned)
      body.append(
        el(
          'p',
          undefined,
          `Moved ${binned} to the recycle bin (${sizeText(binnedBytes)}). The space is freed when the bin is emptied: after 30 days, or now from your Gallery’s bin.`,
        ),
      );
    const date = el('input', 'input');
    date.type = 'date';
    if (before) date.value = new Date(before).toISOString().slice(0, 10);
    date.onchange = () => {
      before = date.value ? new Date(date.value).getTime() : undefined;
      ticked.delete('old');
      draw();
    };
    const label = el('label', 'muted', 'Also show everything older than ');
    label.append(date);
    body.append(label);
    if (!groups.length) body.append(el('p', undefined, 'Nothing to suggest. Nicely kept.'));
    for (const g of groups) {
      const card = el('div', 'card');
      card.style.marginTop = '10px';
      const head = button(
        `${openGroup === g.id ? '▾' : '▸'} ${g.title} · ${g.items.length} · ${sizeText(g.bytes)}`,
        'btn full',
        () => {
          openGroup = openGroup === g.id ? null : g.id;
          draw();
        },
      );
      card.append(head, el('p', 'muted small', g.hint));
      if (openGroup === g.id) card.append(groupBody(g));
      body.append(card);
    }
    const acts = el('div', 'photo-acts');
    acts.append(
      button('Scan again', 'btn', () => void scan()),
      button('Suggest kept ones again', 'btn', () =>
        run(async () => {
          await Photos.keep({ keys: [], clear: true });
          kept.clear();
          draw();
        }),
      ),
    );
    body.append(acts);
  };

  const start = async (): Promise<void> => {
    body.textContent = '';
    if (!(await ensureAccess(body, () => void start()))) return;
    body.append(
      el(
        'p',
        'muted',
        'Looks for saved TikToks and Reels, screenshots, duplicates, bursts, blurry or dark shots, WhatsApp media and large videos. Favourites are left alone. Nothing leaves your phone, and nothing is deleted until you say so.',
      ),
      button('Scan my phone', 'btn acc full', () => void scan()),
    );
  };
  void start();
}
