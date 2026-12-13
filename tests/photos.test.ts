import { describe, expect, it } from 'vitest';
import {
  BLURRY_BELOW,
  batches,
  bestOf,
  bursts,
  byMonth,
  cleanGroups,
  exactDuplicates,
  findCopies,
  hamming,
  isAccidental,
  isBlurry,
  isScreenshot,
  isSocialSave,
  isWhatsApp,
  keptKey,
  sizeText,
  usableHash,
  type PhotoItem,
} from '@shared/photos';

let next = 0;
const item = (over: Partial<PhotoItem> = {}): PhotoItem => ({
  id: ++next,
  video: false,
  folder: 'DCIM/Camera/',
  name: `IMG_${next}.jpg`,
  size: 1000 + next,
  date: Date.UTC(2026, 5, 1) + next * 60_000,
  ...over,
});
const H = 'a5a5a5a5a5a5a5a5';
const near = 'a5a5a5a5a5a5a5a7'; // one bit different
const far = '5a5a5a5a5a5a5a5a';

describe('fingerprints', () => {
  it('counts the different bits and refuses flat fingerprints', () => {
    expect(hamming(H, H)).toBe(0);
    expect(hamming(H, near)).toBe(1);
    expect(hamming(H, far)).toBe(64);
    expect(hamming(H, 'ab')).toBe(64);
    expect(usableHash('0000000000000000')).toBe(false);
    expect(usableHash('ffffffffffffffff')).toBe(false);
    expect(usableHash(H)).toBe(true);
  });
});

describe('which group', () => {
  it('spots saved TikToks and Reels without taking your camera shots', () => {
    expect(isSocialSave(item({ folder: 'Movies/TikTok/' }))).toBe(true);
    expect(isSocialSave(item({ folder: 'Pictures/Instagram/' }))).toBe(true);
    expect(isSocialSave(item({ folder: 'Download/', name: 'snaptik_123.mp4' }))).toBe(true);
    expect(isSocialSave(item({ folder: 'Movies/', owner: 'com.zhiliaoapp.musically' }))).toBe(true);
    expect(isSocialSave(item({ owner: 'com.instagram.android' }))).toBe(false);
    expect(isSocialSave(item())).toBe(false);
  });

  it('spots screenshots and received WhatsApp media', () => {
    expect(isScreenshot(item({ folder: 'DCIM/Screenshots/' }))).toBe(true);
    expect(isScreenshot(item({ folder: 'Pictures/', name: 'Screenshot_20260101.png' }))).toBe(true);
    const wa = 'Android/media/com.whatsapp/WhatsApp/Media/WhatsApp Images/';
    expect(isWhatsApp(item({ folder: wa }))).toBe(true);
    expect(isWhatsApp(item({ folder: `${wa}Sent/` }))).toBe(false);
    expect(isWhatsApp(item())).toBe(false);
  });

  it('calls a photo blurry or accidental only past the thresholds', () => {
    expect(isBlurry(item({ sharp: BLURRY_BELOW - 1 }))).toBe(true);
    expect(isBlurry(item({ sharp: BLURRY_BELOW }))).toBe(false);
    expect(isBlurry(item({ sharp: 1, folder: 'DCIM/Screenshots/' }))).toBe(false);
    expect(isBlurry(item({ sharp: 1, video: true }))).toBe(false);
    expect(isBlurry(item())).toBe(false);
    expect(isAccidental(item({ bright: 5, detail: 0.001 }))).toBe(true);
    expect(isAccidental(item({ bright: 5, detail: 0.3 }))).toBe(false);
    expect(isAccidental(item({ bright: 120, detail: 0.001 }))).toBe(false);
  });
});

describe('copies', () => {
  it('finds exact duplicates, keeping a favourite and never suggesting one', () => {
    const fav = item({ sha: 'x', favourite: true });
    const a = item({ sha: 'x' });
    const b = item({ sha: 'x', favourite: true });
    const sets = exactDuplicates([a, fav, b, item({ sha: 'y' })]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.keep.favourite).toBe(true);
    expect(sets[0]?.drop.map((i) => i.id)).toEqual([a.id]);
  });

  it('groups bursts only when alike and close in time, keeping the sharpest', () => {
    const t = Date.UTC(2026, 0, 1);
    const soft = item({ dhash: H, date: t, sharp: 100 });
    const sharp = item({ dhash: near, date: t + 3000, sharp: 400 });
    const later = item({ dhash: H, date: t + 60_000, sharp: 900 });
    const other = item({ dhash: far, date: t + 1000, sharp: 900 });
    const sets = bursts([later, sharp, soft, other]);
    expect(sets).toHaveLength(1);
    expect(sets[0]?.keep.id).toBe(sharp.id);
    expect(sets[0]?.drop.map((i) => i.id)).toEqual([soft.id]);
    expect(bestOf([soft, sharp]).id).toBe(sharp.id);
  });

  it('matches a picked photo to exact and look-alike copies, not to flat or different ones', () => {
    const exact = item({ sha: 's1', dhash: far });
    const resaved = item({ sha: 's2', dhash: near });
    const flat = item({ dhash: '0000000000000000' });
    const other = item({ dhash: far });
    const video = item({ video: true, sha: 'v1', dhash: H });
    const found = findCopies([{ sha: 's1', dhash: H }], [other, resaved, flat, video, exact]);
    expect(found.map((f) => [f.item.id, f.exact])).toEqual([
      [exact.id, true],
      [resaved.id, false],
    ]);
    expect(findCopies([{ sha: 'v1', video: true }], [video, resaved])).toHaveLength(1);
    expect(findCopies([{ sha: 'zz', video: true, size: video.size }], [video])[0]?.exact).toBe(
      false,
    );
  });
});

describe('the clean-up list', () => {
  it('leaves out favourites, binned and kept items, and ticks only spare copies', () => {
    const shot = item({ folder: 'DCIM/Screenshots/' });
    const favShot = item({ folder: 'DCIM/Screenshots/', favourite: true });
    const binned = item({ folder: 'DCIM/Screenshots/', trashed: true });
    const keptShot = item({ folder: 'DCIM/Screenshots/' });
    const d1 = item({ sha: 'q', size: 5 });
    const d2 = item({ sha: 'q', size: 5 });
    const groups = cleanGroups([shot, favShot, binned, keptShot, d1, d2], {
      kept: [keptKey(keptShot)],
    });
    const by = Object.fromEntries(groups.map((g) => [g.id, g]));
    expect(by.screenshots?.items.map((i) => i.id)).toEqual([shot.id]);
    expect(by.screenshots?.suggested).toEqual([]);
    expect(by.duplicates?.suggested).toEqual([d2.id]);
    expect(by.duplicates?.items.map((i) => i.id)).toEqual([d1.id, d2.id]);
    expect(by.old).toBeUndefined();
    expect(cleanGroups([shot], { before: shot.date + 1 }).some((g) => g.id === 'old')).toBe(true);
  });

  it('splits by month, batches and writes sizes', () => {
    const jan = item({ date: Date.UTC(2026, 0, 15) });
    const feb = item({ date: Date.UTC(2026, 1, 15) });
    expect(byMonth([jan, feb]).map(([m]) => m)).toEqual(['February 2026', 'January 2026']);
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(sizeText(1536 * 1024 * 1024)).toBe('1.5 GB');
    expect(sizeText(0)).toBe('0 KB');
  });
});
