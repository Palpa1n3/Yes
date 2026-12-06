/** Picking several mods (Stage I): the basket works out what's needed, then everything is
 *  downloaded in one go. Each download still gets its own install plan, which you review
 *  before anything changes. */
import { filesFor, normName } from './compat';
import type { ModFileInfo, ModSourceId } from './mod-sources';

export interface BasketItem {
  source: ModSourceId;
  id: string;
}

export interface BasketEntry {
  source: ModSourceId;
  id: string;
  name: string;
  /** The file that would be downloaded (empty if the mod has none to pick). */
  fileId: string;
  fileName: string;
  sizeMB?: number;
  role: 'chosen' | 'needed';
  /** For needed mods: which mod asked for it. */
  neededBy?: string;
  /** You already have it, so it isn't downloaded again. */
  have?: boolean;
}

export interface BasketPlan {
  ok: boolean;
  message: string;
  entries: BasketEntry[];
  /** Needs that couldn't be matched to a mod (named only), so install them by hand. */
  unresolved: Array<{ name: string; neededBy: string }>;
}

export const MAX_BASKET = 15;

/** A mod's own id from its page, for sources whose requirement lists give only a link. */
export function modIdFromUrl(source: ModSourceId, url: string | undefined): string {
  if (!url) return '';
  if (source === 'nexus') return /\/mods\/(\d{1,10})(?:[/?#]|$)/.exec(url)?.[1] ?? '';
  if (source === 'modrinth')
    return /modrinth\.com\/(?:mod|plugin|datapack)\/([\w-]{1,64})/.exec(url)?.[1] ?? '';
  return '';
}

/** The file to download: one made for your game version and loader if the site says (Modrinth),
 *  else the main file, else the newest that isn't old. */
export function pickFile(
  files: ModFileInfo[],
  version?: string,
  loader?: string,
): ModFileInfo | undefined {
  if (version) {
    const fit = filesFor(files, version, loader)[0];
    if (fit) return fit;
  }
  const live = files.filter((f) => f.kind !== 'old');
  return live.find((f) => f.kind === 'main') ?? live[0];
}

/** Names of mods you have, normalised, for "you already have it". */
export const ownedNames = (names: string[]): Set<string> =>
  new Set(names.map(normName).filter((n) => n.length >= 4));
