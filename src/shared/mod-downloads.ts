/** Mod downloads (Stage H2): one list of downloads from the mod sites, with progress, retries
 *  and a hash check on every file. Downloads only come from each site's own servers. */
import type { ModSourceId } from './mod-sources';

export type DownloadState =
  | 'queued'
  | 'downloading'
  | 'checking'
  | 'done'
  | 'failed'
  | 'cancelled'
  /** Nexus without Premium: its page was opened to download by hand. */
  | 'manual';

export interface ModDownload {
  id: string;
  gameKey: string;
  gameName: string;
  source: ModSourceId;
  modId: string;
  fileId: string;
  /** The site's own game id (as in GameSource.ref). */
  ref?: string;
  modName: string;
  fileName: string;
  version: string;
  /** Bytes so far and in all (0 if the site didn't say). */
  got: number;
  total: number;
  state: DownloadState;
  /** Attempts made (retries happen by themselves for network trouble). */
  tries: number;
  message: string;
  /** Where the file is, once done. */
  path?: string;
  /** How it was checked: "SHA-512 matched Modrinth", "MD5 matched Nexus". */
  checked?: string;
  /** Modrinth: the loaders and Minecraft versions the file is for. */
  meta?: { loaders: string[]; gameVersions: string[] };
  startedAt: number;
  finishedAt?: number;
}

export const ACTIVE: DownloadState[] = ['queued', 'downloading', 'checking'];

/** The servers each site's downloads may come from, after any redirects. */
export const DOWNLOAD_HOSTS: Partial<Record<ModSourceId, RegExp>> = {
  modrinth: /^cdn\.modrinth\.com$/i,
  nexus: /(^|\.)(nexusmods\.com|nexus-cdn\.com)$/i,
};

export const hostAllowed = (source: ModSourceId, url: string): boolean => {
  const re = DOWNLOAD_HOSTS[source];
  if (!re) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && re.test(u.hostname);
  } catch {
    return false;
  }
};

/** Worth trying again by itself? (Network trouble, busy or broken servers; never a bad file.) */
export const retryable = (status: number): boolean =>
  status === 0 || status === 408 || status === 429 || status >= 500;

/** A safe file name for Windows (no folders, no reserved names). */
export function safeFileName(raw: string, fallback = 'mod'): string {
  const last =
    String(raw ?? '')
      .split(/[\\/]/)
      .pop() ?? '';
  const name = [...last]
    .map((c) => (c.charCodeAt(0) < 32 || '<>:"|?*'.includes(c) ? '_' : c))
    .join('')
    .replace(/_+/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 150);
  if (!name || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return fallback;
  return name;
}

/** Seconds to wait from a Retry-After header (capped at 2 minutes), else the default. */
export function retryAfter(header: string | null, fallbackMs: number): number {
  if (!header?.trim()) return fallbackMs;
  const n = Number(header);
  if (Number.isFinite(n) && n >= 0) return Math.min(120_000, n * 1000);
  const t = header ? Date.parse(header) : NaN;
  return Number.isFinite(t) ? Math.min(120_000, Math.max(0, t - Date.now())) : fallbackMs;
}

/** The Nexus Files page, opened at one file (to download by hand). */
export const nexusFilePage = (domain: string, modId: string, fileId: string): string =>
  `https://www.nexusmods.com/${encodeURIComponent(domain)}/mods/${encodeURIComponent(modId)}?tab=files&file_id=${encodeURIComponent(fileId)}`;

/** Steam's own page for a Workshop item (Steam does the subscribing and downloading). */
export const steamItemPage = (id: string): string =>
  `steam://url/CommunityFilePage/${String(id).replace(/\D/g, '')}`;
