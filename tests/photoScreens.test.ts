// The phone's photo screens with a pretend phone: what they ask Android to delete is what counts.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PhotoItem } from '@shared/photos';

const phone = vi.hoisted(() => ({
  Photos: {
    access: vi.fn(),
    askAccess: vi.fn(),
    scan: vi.fn(),
    cancelScan: vi.fn(),
    thumbnail: vi.fn(),
    keep: vi.fn(),
    remove: vi.fn(),
    pick: vi.fn(),
    secure: vi.fn(),
    vaultStatus: vi.fn(),
    vaultAdd: vi.fn(),
    vaultList: vi.fn(),
    vaultLock: vi.fn(),
    addListener: vi.fn(),
  },
}));
vi.mock('../phone/src/photoNative', () => phone);

import { openCleanup } from '../phone/src/photoClean';
import { openPrivate } from '../phone/src/photoPrivate';

const P = phone.Photos;
const item = (id: number, over: Partial<PhotoItem> = {}): PhotoItem => ({
  id,
  video: false,
  folder: 'DCIM/Camera/',
  name: `IMG_${id}.jpg`,
  size: 1000,
  date: Date.UTC(2026, 0, 1) + id * 3_600_000,
  ...over,
});

const press = (text: string): void => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.includes(text));
  if (!b) throw new Error(`No button "${text}" in: ${document.body.textContent}`);
  b.click();
};
const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
};

beforeEach(() => {
  document.body.innerHTML = '<div id="toast"></div>';
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe(): void {}
      unobserve(): void {}
    },
  );
  for (const f of Object.values(P)) f.mockReset().mockResolvedValue({});
  P.access.mockResolvedValue({ supported: true, all: true, partial: false });
  P.addListener.mockResolvedValue({ remove: vi.fn().mockResolvedValue(undefined) });
  P.remove.mockImplementation((o: { items: unknown[] }) =>
    Promise.resolve({ done: o.items.length, cancelled: false }),
  );
});

describe('clean up my phone', () => {
  it('bins only the spare copy, never the one kept or a favourite', async () => {
    const items = [
      item(1, { sha: 'a' }),
      item(2, { sha: 'a' }),
      item(3, { sha: 'a', favourite: true }),
      item(4),
    ];
    P.scan.mockResolvedValue({ items, cancelled: false, kept: [] });
    openCleanup();
    await settle();
    press('Scan my phone');
    await settle();
    press('Exact duplicates');
    press('Delete all spares');
    await settle();
    expect(P.remove).toHaveBeenCalledTimes(1);
    expect(P.remove.mock.calls[0]?.[0]).toEqual({
      items: [
        { id: 1, video: false },
        { id: 2, video: false },
      ],
    });
    expect(document.body.textContent).toContain('recycle bin');
  });

  it('swiping keeps the kept ones and bins the rest only when you finish', async () => {
    const shots = [1, 2].map((n) => item(n, { folder: 'DCIM/Screenshots/' }));
    P.scan.mockResolvedValue({ items: shots, cancelled: false, kept: [] });
    openCleanup();
    await settle();
    press('Scan my phone');
    await settle();
    press('Screenshots');
    press('Swipe through');
    press('⬅ Delete');
    press('Keep ➡');
    expect(P.remove).not.toHaveBeenCalled();
    press('Finish: delete 1');
    await settle();
    // Newest first in the group, so the first swipe is whichever the group lists first.
    expect(P.remove.mock.calls[0]?.[0].items).toHaveLength(1);
    expect(P.keep.mock.calls[0]?.[0].keys).toHaveLength(1);
  });
});

describe('private photo cleanup', () => {
  it('leaves a video that only has the same size unticked', async () => {
    P.pick.mockResolvedValue({ picked: [{ sha: 'v', video: true, size: 9 }] });
    P.scan.mockResolvedValue({
      items: [item(7, { video: true, sha: 'other', size: 9 })],
      cancelled: false,
      kept: [],
    });
    openPrivate();
    await settle();
    press('Pick photos');
    await settle();
    expect(document.body.textContent).toContain('Delete everywhere (0)');
  });

  const found = [
    item(1, { sha: 'z', folder: 'Download/' }),
    item(2, { sha: 'z', trashed: true }),
    item(3, { sha: 'z', favourite: true }),
    item(4, { sha: 'other' }),
  ];
  const find = async (): Promise<void> => {
    P.pick.mockResolvedValue({ picked: [{ sha: 'z', video: false, size: 1000 }] });
    P.scan.mockResolvedValue({ items: found, cancelled: false, kept: [] });
    openPrivate();
    await settle();
    press('Pick photos');
    await settle();
  };

  it('deletes every ticked copy for good, including the binned one, not favourites', async () => {
    await find();
    press('Delete everywhere (2)');
    await settle();
    expect(P.scan.mock.calls[0]?.[0]).toEqual({ withTrashed: true, sizes: [1000] });
    const call = P.remove.mock.calls[0]?.[0];
    expect(call.permanent).toBe(true);
    expect(call.items.map((i: { id: number }) => i.id).sort()).toEqual([1, 2]);
    expect(P.secure).toHaveBeenCalledWith({ on: true });
  });

  it('deletes originals only once their vault copy is checked', async () => {
    await find();
    P.vaultStatus.mockResolvedValue({ hasPin: true, open: true, count: 0 });
    P.vaultAdd.mockResolvedValue({ safe: [], failed: 1 });
    press('Move to vault, then delete');
    await settle();
    expect(P.remove).not.toHaveBeenCalled();
    P.vaultAdd.mockResolvedValue({ safe: [1], failed: 0 });
    press('Move to vault, then delete');
    await settle();
    expect(P.remove.mock.calls[0]?.[0].items.map((i: { id: number }) => i.id).sort()).toEqual([
      1, 2,
    ]);
  });
});
