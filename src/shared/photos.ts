/** Rules for the phone's photo tools: which group a picture belongs in, which ones are copies of
 *  each other, and which match a photo you picked. The phone scans and measures; this decides.
 *  Nothing here leaves the phone. Pure; tests/photos.test.ts. */

/** One picture or video as the phone's scan reports it. */
export interface PhotoItem {
  id: number;
  video: boolean;
  /** Folder path as Android gives it, such as "DCIM/Screenshots/". */
  folder: string;
  name: string;
  /** The app that saved it, when Android says. */
  owner?: string;
  size: number;
  /** When it was taken or saved, ms. */
  date: number;
  favourite?: boolean;
  trashed?: boolean;
  /** 64-bit picture fingerprint as 16 hex digits (images only). */
  dhash?: string;
  /** Exact file fingerprint; only worked out where two files have the same size. */
  sha?: string;
  /** Variance of the Laplacian: low means blurry. */
  sharp?: number;
  /** Average brightness, 0 to 255. */
  bright?: number;
  /** Share of pixels on an edge, 0 to 1: tiny means there is nothing in the picture. */
  detail?: number;
}

export const BLURRY_BELOW = 60;
export const DARK_BELOW = 35;
export const NO_DETAIL_BELOW = 0.02;
/** Fingerprints this close (of 64 bits) are the same shot, taken close together. */
export const BURST_BITS = 10;
export const BURST_MS = 10_000;
/** A picked photo matches another copy of itself within this many bits. */
export const COPY_BITS = 8;
export const LARGE_VIDEO = 50 * 1024 * 1024;

export function hamming(a: string, b: string): number {
  if (a.length !== b.length || !a.length) return 64;
  let bits = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i] ?? '0', 16) ^ parseInt(b[i] ?? '0', 16);
    while (x) {
      bits += x & 1;
      x >>= 1;
    }
  }
  return bits;
}

/** A flat fingerprint (all one value) says nothing about the picture, so it must not match. */
export function usableHash(h: string | undefined): h is string {
  return !!h && h.length === 16 && !/^(0{16}|f{16})$/.test(h);
}

const lower = (i: PhotoItem): string => `${i.folder}${i.name}`.toLowerCase();

export function isSocialSave(i: PhotoItem): boolean {
  const owner = i.owner ?? '';
  if (/^com\.(zhiliaoapp\.musically|ss\.android\.ugc\.trill|instagram\.android)$/.test(owner))
    // Your own camera shots made inside those apps land in DCIM/Camera: leave them alone.
    return !/^dcim\/camera\//i.test(i.folder);
  if (/(^|\/)(tiktok|instagram|reels)\//i.test(i.folder)) return true;
  return /^(tiktok|snaptik|ssstik|reel)[-_]/i.test(i.name) || /_tiktok\b/i.test(i.name);
}

export const isScreenshot = (i: PhotoItem): boolean =>
  /(^|\/)screenshots\//i.test(i.folder) || /^screenshot[-_]/i.test(i.name);

export const isWhatsApp = (i: PhotoItem): boolean =>
  /com\.whatsapp|(^|\/)whatsapp( business)? (images|video|animated gifs|stickers)\//i.test(
    lower(i),
  ) && !/(^|\/)sent\//i.test(i.folder);

export const isBlurry = (i: PhotoItem): boolean =>
  !i.video &&
  i.sharp !== undefined &&
  i.sharp < BLURRY_BELOW &&
  // Screenshots and stickers have flat areas, which is not blur.
  !isScreenshot(i) &&
  !/sticker/i.test(i.folder);

export const isAccidental = (i: PhotoItem): boolean =>
  !i.video &&
  !isScreenshot(i) &&
  i.bright !== undefined &&
  i.detail !== undefined &&
  i.bright < DARK_BELOW &&
  i.detail < NO_DETAIL_BELOW;

/** Groups of two or more, joining everything that `same` links together. */
function clusters(items: PhotoItem[], links: Array<[number, number]>): PhotoItem[][] {
  const parent = items.map((_, k) => k);
  const find = (k: number): number => {
    let x = k;
    while (parent[x] !== x) x = parent[x] as number;
    parent[k] = x;
    return x;
  };
  for (const [a, b] of links) parent[find(a)] = find(b);
  const by = new Map<number, PhotoItem[]>();
  items.forEach((i, k) => {
    const r = find(k);
    const list = by.get(r);
    if (list) list.push(i);
    else by.set(r, [i]);
  });
  return [...by.values()].filter((g) => g.length > 1);
}

/** The one to keep: a favourite, else the sharpest, else the biggest, else the oldest. */
export function bestOf(group: PhotoItem[]): PhotoItem {
  return [...group].sort(
    (a, b) =>
      Number(!!b.favourite) - Number(!!a.favourite) ||
      (b.sharp ?? 0) - (a.sharp ?? 0) ||
      b.size - a.size ||
      a.date - b.date,
  )[0] as PhotoItem;
}

export interface CopySet {
  keep: PhotoItem;
  drop: PhotoItem[];
}

const toSet = (group: PhotoItem[]): CopySet => {
  const keep = bestOf(group);
  // Favourites are never suggested for deleting, even when another copy is kept.
  return { keep, drop: group.filter((i) => i !== keep && !i.favourite) };
};

/** Files that are byte for byte the same. */
export function exactDuplicates(items: PhotoItem[]): CopySet[] {
  const by = new Map<string, PhotoItem[]>();
  for (const i of items) {
    if (!i.sha) continue;
    const list = by.get(i.sha);
    if (list) list.push(i);
    else by.set(i.sha, [i]);
  }
  return [...by.values()]
    .filter((g) => g.length > 1)
    .map(toSet)
    .filter((s) => s.drop.length);
}

/** Near-identical pictures taken within ten seconds of each other. */
export function bursts(items: PhotoItem[]): CopySet[] {
  const imgs = items.filter((i) => !i.video && usableHash(i.dhash)).sort((a, b) => a.date - b.date);
  const links: Array<[number, number]> = [];
  for (let a = 0; a < imgs.length; a++)
    for (let b = a + 1; b < imgs.length; b++) {
      const x = imgs[a] as PhotoItem;
      const y = imgs[b] as PhotoItem;
      if (y.date - x.date > BURST_MS) break;
      if (hamming(x.dhash as string, y.dhash as string) <= BURST_BITS) links.push([a, b]);
    }
  return clusters(imgs, links)
    .map(toSet)
    .filter((s) => s.drop.length);
}

export interface Picked {
  dhash?: string;
  sha?: string;
  video?: boolean;
  size?: number;
}

/** Every file that is a copy of one of the picked photos, with how sure we are. */
export function findCopies(
  picked: Picked[],
  items: PhotoItem[],
): Array<{ item: PhotoItem; exact: boolean }> {
  const out: Array<{ item: PhotoItem; exact: boolean }> = [];
  for (const item of items) {
    const exact = picked.some((p) => !!p.sha && p.sha === item.sha);
    const alike =
      !exact &&
      !item.video &&
      usableHash(item.dhash) &&
      picked.some(
        (p) =>
          !p.video && usableHash(p.dhash) && hamming(p.dhash, item.dhash as string) <= COPY_BITS,
      );
    // Android can hide a video's location details from the picker, which changes the exact
    // fingerprint but not the size.
    const sameSize = !exact && item.video && picked.some((p) => !!p.video && p.size === item.size);
    if (exact || alike || sameSize) out.push({ item, exact });
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact) || b.item.date - a.item.date);
}

export type GroupId =
  | 'social'
  | 'screenshots'
  | 'duplicates'
  | 'bursts'
  | 'blurry'
  | 'dark'
  | 'whatsapp'
  | 'videos'
  | 'old';

export interface CleanGroup {
  id: GroupId;
  title: string;
  hint: string;
  items: PhotoItem[];
  /** Ticked to start with (only spare copies are). */
  suggested: number[];
  bytes: number;
}

export const keptKey = (i: PhotoItem): string => `${i.id}:${i.size}`;

const month = (ms: number): string =>
  new Date(ms).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

/** Screenshots split by month, newest first. */
export function byMonth(items: PhotoItem[]): Array<[string, PhotoItem[]]> {
  const out = new Map<string, PhotoItem[]>();
  for (const i of [...items].sort((a, b) => b.date - a.date)) {
    const m = month(i.date);
    const list = out.get(m);
    if (list) list.push(i);
    else out.set(m, [i]);
  }
  return [...out];
}

/** The clean-up groups. Favourites, things in the bin and things you chose to keep are left out
 *  of every group. */
export function cleanGroups(
  all: PhotoItem[],
  opts: { kept?: Iterable<string>; before?: number } = {},
): CleanGroup[] {
  const kept = new Set(opts.kept ?? []);
  const live = all.filter((i) => !i.trashed);
  const open = (i: PhotoItem): boolean => !i.favourite && !kept.has(keptKey(i));
  const items = live.filter(open);
  const group = (
    id: GroupId,
    title: string,
    hint: string,
    list: PhotoItem[],
    suggested: PhotoItem[] = [],
  ): CleanGroup => ({
    id,
    title,
    hint,
    items: list,
    suggested: suggested.map((i) => i.id),
    bytes: list.reduce((n, i) => n + i.size, 0),
  });
  const copies = (sets: CopySet[]): { list: PhotoItem[]; drop: PhotoItem[] } => {
    const drop = sets.flatMap((s) => s.drop).filter(open);
    const keeps = sets.filter((s) => s.drop.some(open)).map((s) => s.keep);
    return { list: [...keeps, ...drop], drop };
  };
  const dup = copies(exactDuplicates(live));
  const dupIds = new Set(dup.drop.map((i) => i.id));
  const near = copies(bursts(live.filter((i) => !dupIds.has(i.id))));
  const out = [
    group(
      'social',
      'Saved TikToks and Reels',
      'Videos and pictures saved from TikTok and Instagram.',
      items.filter(isSocialSave),
    ),
    group('screenshots', 'Screenshots', 'By month, newest first.', items.filter(isScreenshot)),
    group(
      'duplicates',
      'Exact duplicates',
      'The same file more than once. The first of each set stays; the spares are ticked.',
      dup.list,
      dup.drop,
    ),
    group(
      'bursts',
      'Near-duplicates and bursts',
      'Almost the same shot within ten seconds. The sharpest of each stays; the rest are ticked.',
      near.list,
      near.drop,
    ),
    group(
      'blurry',
      'Blurry',
      'Check these: soft backgrounds can look blurry.',
      items.filter(isBlurry),
    ),
    group(
      'dark',
      'Dark or accidental',
      'Nearly black with nothing in it.',
      items.filter(isAccidental),
    ),
    group(
      'whatsapp',
      'WhatsApp received',
      'Pictures, videos and stickers.',
      items.filter(isWhatsApp),
    ),
    group(
      'videos',
      'Large videos',
      'Biggest first.',
      items.filter((i) => i.video && i.size >= LARGE_VIDEO).sort((a, b) => b.size - a.size),
    ),
    group(
      'old',
      'Older than your date',
      'Everything from before the date you pick.',
      opts.before ? items.filter((i) => i.date < (opts.before as number)) : [],
    ),
  ];
  return out.filter((g) => g.items.length);
}

export function sizeText(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  return `${Math.max(bytes ? 1 : 0, Math.round(bytes / 1024))} KB`;
}

/** Split into batches so Android's confirmation can carry them. */
export function batches<T>(list: T[], size = 400): T[][] {
  const out: T[][] = [];
  for (let k = 0; k < list.length; k += size) out.push(list.slice(k, k + size));
  return out;
}
