/** The CurseForge and mod.io keys: what a valid one looks like. Pure; the keys themselves are
 *  stored encrypted in main and never come back to the window. */
export type ModKeyId = 'curseforge' | 'modio';

export interface ModKeyStatus {
  curseforge: boolean;
  modio: boolean;
}

export interface CleanModKey {
  key: string;
  /** mod.io only: the "API path" shown beside the key. */
  path: string;
}

/** The key (and for mod.io its API path) tidied up, or what is wrong with it. */
export function cleanModKey(id: ModKeyId, rawKey: unknown, rawPath: unknown): CleanModKey | string {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (id === 'curseforge')
    return /^\S{30,120}$/.test(key)
      ? { key, path: '' }
      : 'That doesn’t look like a CurseForge API key.';
  if (!/^[a-f0-9]{32}$/i.test(key)) return 'That doesn’t look like a mod.io API key.';
  const path = (typeof rawPath === 'string' ? rawPath.trim() : '').replace(/\/+$/, '');
  // Only mod.io's own addresses: the key is sent there.
  return /^https:\/\/[ug]-\d{1,12}\.(modapi\.io|test\.mod\.io)\/v1$/.test(path)
    ? { key, path }
    : 'Also paste the API path from the same mod.io page (like https://u-1234.modapi.io/v1).';
}
