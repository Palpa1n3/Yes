/** "Private photo cleanup" (Settings › Privacy & backup): find every copy of chosen photos,
 *  delete them for good or move them into the encrypted vault, and tick off the cloud places.
 *  Everything stays on the phone, and screenshots are blocked while this is open. */
import { batches, findCopies, sizeText, type PhotoItem } from '@shared/photos';
import { el, toast } from './dom';
import { button, cell, ensureAccess, scanWithProgress, screen } from './photoKit';
import { Photos, type ItemRef, type VaultEntry } from './photoNative';

const TICKS = 'alton-photo-checklist';

interface Place {
  id: string;
  title: string;
  steps: string;
  link?: string;
}

const PLACES: Place[] = [
  {
    id: 'gallery',
    title: 'Gallery and My Files recycle bins',
    steps:
      'Samsung’s Gallery keeps its own bin that apps can’t see. Gallery › ☰ › Recycle bin › Empty. My Files › ⋮ › Recycle bin › Empty.',
  },
  {
    id: 'gphotos',
    title: 'Google Photos',
    steps: 'Delete it in Google Photos too, then Library (or Collections) › Bin › Empty bin.',
    link: 'https://photos.google.com/trash',
  },
  {
    id: 'onedrive',
    title: 'OneDrive',
    steps: 'Delete it from Photos, then empty the Recycle bin.',
    link: 'https://onedrive.live.com/',
  },
  {
    id: 'samsung',
    title: 'Samsung Cloud',
    steps: 'Gallery sync keeps a copy: check the cloud bin and empty it.',
    link: 'https://cloud.samsung.com/',
  },
  {
    id: 'snapchat',
    title: 'Snapchat Memories and My Eyes Only',
    steps: 'In Snapchat open Memories, look in Snaps, Camera Roll and My Eyes Only, and delete it.',
  },
  {
    id: 'whatsapp',
    title: 'WhatsApp chats',
    steps:
      'Open each chat you sent it in: hold the message › Delete › Delete for me (or for everyone while WhatsApp still allows it). Sent copies are hidden from other apps.',
  },
  {
    id: 'pc',
    title: 'Copies on your PC',
    steps:
      'On the PC search Pictures, Downloads and Phone Link, and any OneDrive or Google Drive folder, then empty the Recycle Bin.',
  },
];

function readTicks(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(TICKS) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

export function openPrivate(): void {
  void Photos.secure({ on: true }).catch(() => undefined);
  const { body } = screen('Private photo cleanup', () => {
    void Photos.cancelScan();
    void Photos.vaultLock().catch(() => undefined);
    void Photos.secure({ on: false }).catch(() => undefined);
  });
  const tabs = el('div', 'photo-acts');
  const page = el('div');
  body.append(tabs, page);
  const show = (draw: () => void | Promise<void>): void => {
    page.textContent = '';
    void Promise.resolve(draw()).catch((e: Error) => toast(e.message));
  };
  tabs.append(
    button('Find copies', 'btn', () => show(find)),
    button('Cloud checklist', 'btn', () => show(checklist)),
    button('Vault', 'btn', () => show(vault)),
  );

  /* ── Find every copy ── */
  let matches: Array<{ item: PhotoItem; exact: boolean }> = [];
  const picks = new Set<number>();

  const refs = (list: PhotoItem[]): ItemRef[] =>
    list.map((i) => ({ id: i.id, video: i.video, name: i.name, date: i.date }));

  const erase = async (list: PhotoItem[]): Promise<void> => {
    for (const batch of batches(list)) {
      const r = await Photos.remove({ items: refs(batch), permanent: true });
      if (r.cancelled) break;
      const gone = new Set(batch.map((i) => i.id));
      matches = matches.filter((m) => !gone.has(m.item.id));
      toast(`Deleted ${r.done} for good. Now work through the cloud checklist.`);
    }
    show(results);
  };

  const toVault = async (list: PhotoItem[]): Promise<void> => {
    const state = await Photos.vaultStatus();
    if (!state.open) {
      toast(state.hasPin ? 'Unlock the vault first.' : 'Set up the vault first.');
      show(vault);
      return;
    }
    const live = list.filter((i) => !i.trashed);
    toast('Encrypting and checking the copies…');
    const r = await Photos.vaultAdd({ items: refs(live) });
    const safe = new Set(r.safe);
    const safeShas = new Set(live.filter((i) => safe.has(i.id)).map((i) => i.sha));
    // Only originals with a checked copy in the vault are deleted (and exact twins in the bin).
    const done = list.filter(
      (i) => safe.has(i.id) || (i.trashed && !!i.sha && safeShas.has(i.sha)),
    );
    if (r.failed) toast(`${r.failed} couldn’t be copied, so they were not deleted.`);
    if (done.length) await erase(done);
  };

  const results = (): void => {
    if (!matches.length) {
      page.append(el('p', 'muted', 'No copies left to show.'));
      page.append(button('Pick photos again', 'btn acc full', () => show(find)));
      return;
    }
    const chosen = (): PhotoItem[] =>
      matches.filter((m) => picks.has(m.item.id)).map((m) => m.item);
    const del = button('', 'btn red', () => {
      void erase(chosen()).catch((e: Error) => toast(e.message));
    });
    const move = button('Move to vault, then delete', 'btn acc', () => {
      void toVault(chosen()).catch((e: Error) => toast(e.message));
    });
    const count = (): void => {
      const n = picks.size;
      del.textContent = `Delete everywhere (${n})`;
      del.disabled = move.disabled = !n;
    };
    const grid = el('div', 'photo-grid');
    for (const { item, exact } of matches) {
      const tag = [
        item.trashed ? 'In bin' : item.folder.replace(/\/$/, '').split('/').slice(-2).join('/'),
        exact ? 'exact' : 'looks same',
        item.favourite ? '★ favourite' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      grid.append(
        cell(item, picks.has(item.id), tag, (on) => {
          if (on) picks.add(item.id);
          else picks.delete(item.id);
          count();
        }),
      );
    }
    const total = matches.reduce((n, m) => n + m.item.size, 0);
    const acts = el('div', 'photo-acts');
    acts.append(del, move);
    page.append(
      el(
        'p',
        undefined,
        `Found ${matches.length} file${matches.length === 1 ? '' : 's'} (${sizeText(total)}). Check the ticks: “looks same” ones may be a different shot.`,
      ),
      grid,
      el(
        'p',
        'muted small',
        'Deleting here is for good: it does not go to a recycle bin. Heavily cropped edits, WhatsApp Sent copies and files inside other apps can’t be found this way.',
      ),
      acts,
    );
    count();
  };

  const find = async (): Promise<void> => {
    if (!(await ensureAccess(page, () => show(find)))) return;
    page.append(
      el(
        'p',
        'muted',
        'Pick the photos (or videos) you want gone. Alton looks for every copy it can see: Downloads, Pictures, Screenshots, WhatsApp, Snapchat saves, edited copies and the recycle bin.',
      ),
      button('Pick photos', 'btn acc full', () => {
        show(async () => {
          const { picked } = await Photos.pick();
          const usable = picked.filter((p) => !p.unreadable);
          if (!usable.length) {
            toast(picked.length ? 'Couldn’t read those.' : 'Nothing picked.');
            return find();
          }
          const sizes = usable.map((p) => p.size ?? 0).filter(Boolean);
          const r = await scanWithProgress(page, { withTrashed: true, sizes });
          matches = findCopies(usable, r.items);
          picks.clear();
          // Favourites start unticked, and so do videos that are only the same size.
          for (const m of matches)
            if (!m.item.favourite && (m.exact || !m.item.video)) picks.add(m.item.id);
          if (r.cancelled) toast('Stopped early: there may be more copies.');
          results();
        });
      }),
    );
    if (matches.length) page.append(button('Back to the results', 'btn full', () => show(results)));
  };

  /* ── Cloud checklist ── */
  const checklist = (): void => {
    const ticks = readTicks();
    page.append(
      el(
        'p',
        'muted',
        'Copies can also live in the cloud. Alton can’t reach these, so tick them off.',
      ),
    );
    for (const p of PLACES) {
      const card = el('div', 'card');
      const row = el('label', 'row');
      row.style.gap = '10px';
      const tick = el('input');
      tick.type = 'checkbox';
      tick.checked = ticks.has(p.id);
      tick.onchange = () => {
        if (tick.checked) ticks.add(p.id);
        else ticks.delete(p.id);
        localStorage.setItem(TICKS, JSON.stringify([...ticks]));
      };
      row.append(tick, el('b', undefined, p.title));
      card.append(row, el('p', 'muted small', p.steps));
      if (p.link) {
        const url = p.link;
        card.append(button('Open', 'btn', () => window.open(url, '_blank', 'noopener')));
      }
      page.append(card);
    }
    page.append(
      button('Clear the ticks', 'btn full', () => {
        localStorage.removeItem(TICKS);
        show(checklist);
      }),
    );
  };

  /* ── Vault ── */
  const pinInput = (label: string): HTMLInputElement => {
    const i = el('input', 'input');
    i.type = 'password';
    i.inputMode = 'numeric';
    i.autocomplete = 'off';
    i.maxLength = 10;
    i.placeholder = label;
    i.style.marginBottom = '8px';
    return i;
  };

  const vault = async (): Promise<void> => {
    let state;
    try {
      state = await Photos.vaultStatus();
    } catch (e) {
      page.append(el('p', 'muted', (e as Error).message));
      return;
    }
    if (!state.hasPin) {
      const a = pinInput('New PIN (4 to 10 digits)');
      const b = pinInput('The same PIN again');
      page.append(
        el(
          'p',
          'muted',
          'The vault keeps encrypted copies inside Alton, out of the Gallery, backups and sync. There is no way back in without the PIN, and removing Alton or clearing its data deletes everything in it for good.',
        ),
        a,
        b,
        button('Set up the vault', 'btn acc full', () => {
          if (a.value !== b.value) return toast('The two PINs don’t match.');
          void Photos.vaultSetPin({ pin: a.value })
            .then(() => show(vault))
            .catch((e: Error) => toast(e.message));
        }),
      );
      return;
    }
    if (!state.open) {
      const pin = pinInput('Vault PIN');
      page.append(
        el('p', 'muted', `Locked. ${state.count} item${state.count === 1 ? '' : 's'} inside.`),
        pin,
        button('Unlock', 'btn acc full', () => {
          void Photos.vaultUnlock({ pin: pin.value })
            .then(() => show(vault))
            .catch((e: Error) => toast(e.message));
        }),
      );
      return;
    }
    const { items } = await Photos.vaultList();
    page.append(
      el(
        'p',
        'muted small',
        'To add photos, use Find copies, then “Move to vault”. Removing Alton or clearing its data deletes the vault for good.',
      ),
    );
    const grid = el('div', 'photo-grid');
    for (const entry of items) {
      const box = button('', 'photo-cell', () => show(() => one(entry)));
      if (entry.thumb) {
        const img = el('img');
        img.src = entry.thumb;
        img.alt = entry.video ? 'Video' : 'Picture';
        box.append(img);
      } else box.textContent = entry.video ? '▶ Video' : 'Picture';
      grid.append(box);
    }
    page.append(
      grid,
      items.length ? '' : el('p', undefined, 'The vault is empty.'),
      button('Lock the vault', 'btn full', () => {
        void Photos.vaultLock().then(() => show(vault));
      }),
    );
  };

  const one = async (entry: VaultEntry): Promise<void> => {
    if (!entry.video) {
      const img = el('img', 'photo-full');
      img.alt = 'Picture from the vault';
      img.src = (await Photos.vaultView({ key: entry.key })).url;
      page.append(img);
    } else page.append(el('p', 'muted', 'Export a video to watch it.'));
    page.append(
      el(
        'p',
        'muted small',
        `${new Date(entry.date).toLocaleDateString('en-GB')} · ${sizeText(entry.size)}`,
      ),
    );
    const acts = el('div', 'photo-acts');
    acts.append(
      button('Back', 'btn', () => show(vault)),
      button('Export to Gallery', 'btn acc', () => {
        void Photos.vaultExport({ key: entry.key })
          .then(() => toast('Copied to the Gallery, in “Alton restored”. It’s still in the vault.'))
          .catch((e: Error) => toast(e.message));
      }),
      button('Delete from vault', 'btn red', () => {
        if (!confirm('Delete this from the vault for good? There is no bin and no copy.')) return;
        void Photos.vaultDelete({ key: entry.key })
          .then(() => show(vault))
          .catch((e: Error) => toast(e.message));
      }),
    );
    page.append(acts);
  };

  show(find);
}
