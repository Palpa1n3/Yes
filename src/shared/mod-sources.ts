/** Mod sources (EXPANSION-PLAN.md §3.2, Stage H1): one shape for browsing mods on Nexus Mods,
 *  Modrinth and the Steam Workshop. Everything a source returns (names, descriptions, links) is
 *  untrusted: it's shown as plain text and links are only followed to the source's own site. */

export type ModSourceId = 'nexus' | 'modrinth' | 'workshop';

export const SOURCE_LABEL: Record<ModSourceId, string> = {
  nexus: 'Nexus Mods',
  modrinth: 'Modrinth',
  workshop: 'Steam Workshop',
};

/** A source a game can be browsed on. `ref` is the source's own game id. */
export interface GameSource {
  source: ModSourceId;
  /** Nexus: "domain:gameId" ("raft:3240"); Modrinth: "minecraft"; Workshop: the Steam app id. */
  ref: string;
  /** Can be searched from Alton (the Workshop can't without a Steam key: it opens Steam). */
  searchable: boolean;
}

export interface BrowseGame {
  key: string;
  name: string;
  sources: GameSource[];
}

export type BrowseSort = 'popular' | 'updated' | 'new';

export interface ModCard {
  source: ModSourceId;
  id: string;
  name: string;
  summary: string;
  author: string;
  version?: string;
  downloads?: number;
  /** Endorsements (Nexus), follows (Modrinth) or subscribers (Workshop). */
  likes?: number;
  image?: string;
  updatedAt?: number;
  /** The mod's page on its own site. */
  url: string;
  /** Already installed (where Alton can tell). */
  installed?: boolean;
}

export interface ModFileInfo {
  id: string;
  name: string;
  version: string;
  sizeMB?: number;
  uploadedAt?: number;
  kind: 'main' | 'optional' | 'update' | 'old' | 'other';
  note?: string;
  /** Game versions and loaders it's for (Modrinth). */
  for?: string;
  /** The same, in full, for the compatibility check (Modrinth). */
  gameVersions?: string[];
  loaders?: string[];
}

export interface ModDetails extends ModCard {
  /** Plain text (HTML, BBCode and Markdown taken out). */
  description: string;
  files: ModFileInfo[];
  /** Other mods it needs (id: the source's own id for that mod, when known). */
  requires: Array<{ name: string; url?: string; id?: string }>;
  /** Mods its source lists as not working with it (Modrinth "incompatible"). */
  incompatible?: Array<{ name: string; url?: string; id?: string }>;
  images: string[];
  tags: string[];
}

export interface BrowseResult {
  cards: ModCard[];
  total: number;
  /** Shown above the results ("Search the Workshop in Steam…"). */
  note?: string;
  /** For the Workshop: the page to search on in Steam. */
  openUrl?: string;
}

export const PAGE_SIZE = 20;

/* ── Untrusted text and links ──────────────────────────────────────────────────────────── */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  '#39': "'",
};

/** HTML / BBCode / Markdown from a mod page → plain text, safe to show as text. */
export function plainText(raw: unknown, max = 6000): string {
  if (typeof raw !== 'string') return '';
  const s = raw
    .replace(/\r\n?/g, '\n')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li|h\d)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/\[(\/)?(h\d|p|list|\*|li)\]/gi, '\n')
    .replace(/\[img\][^[]*\[\/img\]/gi, '')
    .replace(/\[url=([^\]]*)\]([^[]*)\[\/url\]/gi, '$2')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\((https?:[^)]+)\)/g, '$1')
    .replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/&(#?\w+);/g, (m, e: string) =>
      e.startsWith('#x')
        ? String.fromCodePoint(Number.parseInt(e.slice(2), 16) || 32)
        : e.startsWith('#') && e !== '#39'
          ? String.fromCodePoint(Number(e.slice(1)) || 32)
          : (ENTITIES[e.toLowerCase()] ?? m),
    )
    .replace(/[ \t\f\v\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s;
}

/** One line of untrusted text. */
export const oneLine = (raw: unknown, max = 200): string =>
  plainText(raw, max).replace(/\s+/g, ' ');

/** Sites a source's pages may be opened on (anything else is refused). */
const PAGE_HOSTS: Record<ModSourceId, RegExp> = {
  nexus: /^https:\/\/(www\.)?nexusmods\.com\//i,
  modrinth: /^https:\/\/(www\.)?modrinth\.com\//i,
  workshop:
    /^(https:\/\/steamcommunity\.com\/(sharedfiles|workshop|app)\/|steam:\/\/url\/CommunityFilePage\/\d+$)/i,
};

export const isSourcePage = (source: ModSourceId, url: string): boolean =>
  PAGE_HOSTS[source].test(url);

export const isAnySourcePage = (url: string): boolean =>
  (Object.keys(PAGE_HOSTS) as ModSourceId[]).some((s) => isSourcePage(s, url));

/** Where mod pictures may come from (fetched by main, shown as data: URLs). */
export const IMAGE_HOSTS =
  /^https:\/\/(staticdelivery\.nexusmods\.com|[a-z0-9-]+\.nexusmods\.com|cdn\.modrinth\.com|images\.steamusercontent\.com|steamuserimages-a\.akamaihd\.net)\//i;

/** Builds each source's page links. */
export const pageUrl = {
  nexus: (domain: string, modId: string): string =>
    `https://www.nexusmods.com/${encodeURIComponent(domain)}/mods/${encodeURIComponent(modId)}`,
  modrinth: (slug: string): string => `https://modrinth.com/mod/${encodeURIComponent(slug)}`,
  workshop: (id: string): string =>
    `https://steamcommunity.com/sharedfiles/filedetails/?id=${encodeURIComponent(id)}`,
  workshopSearch: (appId: string, text: string): string =>
    `https://steamcommunity.com/workshop/browse/?appid=${encodeURIComponent(appId)}${text ? `&searchtext=${encodeURIComponent(text)}` : ''}`,
};

/** Nexus file categories → our kinds. */
export function nexusFileKind(category: unknown): ModFileInfo['kind'] {
  switch (String(category).toUpperCase()) {
    case 'MAIN':
      return 'main';
    case 'OPTIONAL':
      return 'optional';
    case 'UPDATE':
      return 'update';
    case 'OLD_VERSION':
    case 'ARCHIVED':
      return 'old';
    default:
      return 'other';
  }
}

/** Installed Workshop items from steamapps/workshop/appworkshop_<appid>.acf. */
export function workshopInstalled(
  acf: string,
): Array<{ id: string; sizeMB: number; updatedAt: number }> {
  const block = /"WorkshopItemsInstalled"\s*\{([\s\S]*?)\n\t\}/.exec(acf)?.[1] ?? '';
  const out: Array<{ id: string; sizeMB: number; updatedAt: number }> = [];
  for (const m of block.matchAll(/"(\d+)"\s*\{([^}]*)\}/g)) {
    const body = m[2] ?? '';
    const size = Number(/"size"\s+"(\d+)"/.exec(body)?.[1] ?? 0);
    const t = Number(/"timeupdated"\s+"(\d+)"/.exec(body)?.[1] ?? 0);
    out.push({
      id: m[1] ?? '',
      sizeMB: Math.round((size / 1024 ** 2) * 10) / 10,
      updatedAt: t * 1000,
    });
  }
  return out;
}

/** "Minecraft", "Minecraft Launcher", "Minecraft: Java Edition" → browse on Modrinth. */
export const isMinecraft = (name: string): boolean =>
  /^minecraft( launcher|: java edition| java edition)?$/i.test(name.trim());
