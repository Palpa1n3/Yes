/** The game library (EXPANSION-PLAN.md §3.1, Stage G): every installed game from every store,
 *  kept between scans so moves, updates and uninstalls can be noticed. Read-only: nothing here
 *  changes a game. Parsers are pure so they can be tested without the stores installed. */

export type GameStore =
  'steam' | 'epic' | 'gog' | 'xbox' | 'ea' | 'ubisoft' | 'battlenet' | 'rockstar' | 'manual';

export const STORE_LABEL: Record<GameStore, string> = {
  steam: 'Steam',
  epic: 'Epic',
  gog: 'GOG',
  xbox: 'Xbox',
  ea: 'EA app',
  ubisoft: 'Ubisoft Connect',
  battlenet: 'Battle.net',
  rockstar: 'Rockstar Games',
  manual: 'Added by you',
};

/** One game as a store reports it right now. */
export interface FoundGame {
  store: GameStore;
  /** The store's own id (Steam app id, GOG product id, folder name…). */
  id: string;
  name: string;
  dir: string;
  version?: string;
  sizeGB?: number;
  /** Xbox / Game Pass: the folder is protected, so most mods can't be added. */
  locked?: boolean;
}

export interface LibraryGame extends FoundGame {
  /** `${store}:${id}`. */
  key: string;
  status: 'installed' | 'missing' | 'uninstalled';
  firstSeen: number;
  lastSeen: number;
  /** Earlier folders (newest last) when the game moved. */
  movedFrom?: string[];
  /** The version before the latest update, and when it changed. */
  previousVersion?: string;
  updatedAt?: number;
  /** Alton's own section for this game's mods, if it has one. */
  modTab?: string;
}

/** What each store's scan found (shown, never hidden). */
export interface StoreScan {
  store: Exclude<GameStore, 'manual'>;
  /** The launcher (or its games) is on this PC. */
  present: boolean;
  /** The scan worked (false = couldn't read it; games aren't marked uninstalled then). */
  ok: boolean;
  games: number;
  note: string;
}

export interface LibraryState {
  games: LibraryGame[];
  stores: StoreScan[];
  scannedAt: number;
  scanning: boolean;
}

export const gameKey = (g: Pick<FoundGame, 'store' | 'id'>): string => `${g.store}:${g.id}`;

/** How long an uninstalled game stays listed (so "uninstalled" can be seen). */
export const KEEP_UNINSTALLED_MS = 30 * 86_400_000;

const simple = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[™®©]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Games with their own mods section in Alton. */
export function modTabFor(name: string): string | undefined {
  const n = simple(name);
  if (/^red dead redemption 2\b/.test(n)) return 'rdr2';
  if (/skyrim special edition|skyrim anniversary/.test(n)) return 'skyrim';
  if (/^sons of the forest\b/.test(n)) return 'sotf';
  if (/^cyberpunk 2077$/.test(n)) return 'mods';
  if (/^minecraft( launcher| java)?$/.test(n)) return 'minecraft';
  return undefined;
}

/**
 * Merge a scan into the library:
 * - new games are added, known ones updated (moves and version changes remembered);
 * - a game a working scan no longer reports is marked uninstalled (kept 30 days);
 * - games from a store whose scan failed are left as they were;
 * - games added by hand stay unless removed, and show "missing" when their folder is gone.
 */
export function mergeLibrary(
  prev: LibraryGame[],
  found: FoundGame[],
  scans: Array<Pick<StoreScan, 'store' | 'ok'>>,
  now: number,
  manualOk: (g: LibraryGame) => boolean = () => true,
): LibraryGame[] {
  const okStores = new Set(scans.filter((s) => s.ok).map((s) => s.store));
  const seen = new Map<string, FoundGame>();
  for (const f of found) if (!seen.has(gameKey(f))) seen.set(gameKey(f), f);
  const out: LibraryGame[] = [];
  const done = new Set<string>();
  for (const old of prev) {
    const f = seen.get(old.key);
    done.add(old.key);
    if (old.store === 'manual') {
      out.push({
        ...old,
        status: manualOk(old) ? 'installed' : 'missing',
        ...(manualOk(old) ? { lastSeen: now } : {}),
      });
      continue;
    }
    if (f) {
      const g: LibraryGame = {
        ...old,
        ...f,
        key: old.key,
        status: 'installed',
        lastSeen: now,
        modTab: modTabFor(f.name),
      };
      if (old.dir && f.dir && simple(old.dir) !== simple(f.dir))
        g.movedFrom = [...(old.movedFrom ?? []), old.dir].slice(-5);
      if (old.version && f.version && old.version !== f.version) {
        g.previousVersion = old.version;
        g.updatedAt = now;
      }
      if (!f.version) delete g.version;
      out.push(g);
    } else if (!okStores.has(old.store)) {
      out.push(old); // couldn't check this store: leave it be
    } else if (now - old.lastSeen < KEEP_UNINSTALLED_MS) {
      out.push({ ...old, status: 'uninstalled' });
    }
  }
  for (const [key, f] of seen) {
    if (done.has(key)) continue;
    out.push({
      ...f,
      key,
      status: 'installed',
      firstSeen: now,
      lastSeen: now,
      modTab: modTabFor(f.name),
    });
  }
  return out.sort(
    (a, b) =>
      Number(a.status !== 'installed') - Number(b.status !== 'installed') ||
      a.name.localeCompare(b.name),
  );
}

/* ── Parsers ───────────────────────────────────────────────────────────────────────────── */

/** A registry key's subkey and its values (value names lower-cased). */
export interface RegRecord {
  key: string;
  values: Record<string, string>;
}

const lastPart = (key: string): string => key.split('\\').pop() ?? key;
const trimDir = (d: string): string => d.replace(/^"|"$/g, '').replace(/[\\/]+$/, '');

/** GOG Galaxy's registry entries (HKLM\SOFTWARE\WOW6432Node\GOG.com\Games). DLC are left out. */
export function gogGames(records: RegRecord[]): FoundGame[] {
  return records.flatMap((r) => {
    const v = r.values;
    const id = v.gameid || v.productid || lastPart(r.key);
    if (!v.gamename || !v.path || !/^\d+$/.test(id)) return [];
    if (v.dependson) return []; // a DLC of another game
    return [
      {
        store: 'gog' as const,
        id,
        name: v.gamename,
        dir: trimDir(v.path),
        ...(v.ver ? { version: v.ver } : {}),
      },
    ];
  });
}

/** Which launcher installed a program, from its Windows "Apps & features" entry. */
export type LauncherStore = 'ea' | 'ubisoft' | 'battlenet' | 'rockstar';
export const LAUNCHERS: LauncherStore[] = ['ea', 'ubisoft', 'battlenet', 'rockstar'];

export function launcherOf(v: Record<string, string>): LauncherStore | null {
  const u = `${v.uninstallstring ?? ''} ${v.quietuninstallstring ?? ''}`.toLowerCase();
  const pub = (v.publisher ?? '').toLowerCase();
  const name = (v.displayname ?? '').toLowerCase();
  // The launchers themselves (and their helpers) aren't games.
  if (
    /^(ea app|origin)$/.test(name) ||
    /battle\.net$/.test(name) ||
    /^ubisoft connect$/.test(name) ||
    /^rockstar games (launcher|sdk|social club)/.test(name)
  )
    return null;
  if (u.includes('eainstaller') || (pub.startsWith('electronic arts') && v.installlocation))
    return 'ea';
  if (u.includes('uplay://uninstall') || u.includes('ubisoft game launcher')) return 'ubisoft';
  if (u.includes('battle.net') || pub.startsWith('blizzard')) return 'battlenet';
  if (pub.startsWith('rockstar games') && v.installlocation) return 'rockstar';
  return null;
}

/** EA app, Ubisoft Connect, Battle.net and Rockstar games, from Windows' uninstall entries. */
export function launcherGames(records: RegRecord[]): FoundGame[] {
  const out: FoundGame[] = [];
  const seen = new Set<string>();
  for (const r of records) {
    const v = r.values;
    const store = launcherOf(v);
    if (!store || !v.displayname) continue;
    const id = lastPart(r.key).replace(/^Uplay Install /i, '');
    const key = `${store}:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    // REG_DWORD, in KB ("0x1a2b" from reg.exe, decimal from PowerShell).
    const raw = (v.estimatedsize ?? '').trim();
    const size = /^0x/i.test(raw) ? Number.parseInt(raw, 16) : Number(raw);
    out.push({
      store,
      id,
      name: v.displayname,
      dir: trimDir(v.installlocation ?? ''),
      ...(v.displayversion ? { version: v.displayversion } : {}),
      ...(size > 0 ? { sizeGB: Math.round((size / 1024 ** 2) * 10) / 10 } : {}),
    });
  }
  return out;
}

/** A drive's `.GamingRoot` file → the Xbox app's games folder on it ("XboxGames"). */
export function parseGamingRoot(buf: Uint8Array): string | null {
  if (
    buf.length < 10 ||
    String.fromCharCode(buf[0] ?? 0, buf[1] ?? 0, buf[2] ?? 0, buf[3] ?? 0) !== 'RGBX'
  )
    return null;
  let s = '';
  for (let i = 8; i + 1 < buf.length; i += 2) {
    const c = (buf[i] ?? 0) | ((buf[i + 1] ?? 0) << 8);
    if (!c) break;
    s += String.fromCharCode(c);
  }
  return s.trim() || null;
}

/** An Xbox game's Content\MicrosoftGame.config → its name, id and version. */
export function parseMsGameConfig(
  xml: string,
): { id: string; name: string; version: string } | null {
  const attr = (tag: string, a: string): string =>
    new RegExp(`<${tag}\\b[^>]*\\b${a}="([^"]*)"`).exec(xml)?.[1] ?? '';
  const id = attr('Identity', 'Name');
  const name = attr('ShellVisuals', 'DefaultDisplayName');
  if (!id || !name || name.startsWith('ms-resource:'))
    return id ? { id, name: id, version: attr('Identity', 'Version') } : null;
  return { id, name, version: attr('Identity', 'Version') };
}

/** What a store's scan found, in a few words (shown after the store's name). */
export function storeNote(
  store: StoreScan['store'],
  present: boolean,
  ok: boolean,
  games: number,
): string {
  if (!ok) return 'Couldn’t be read this time. Its games are kept as they were.';
  if (!present) return 'Not installed.';
  if (store === 'xbox')
    return games
      ? `${games} game${games === 1 ? '' : 's'}. Xbox keeps game files protected, so most mods can’t be added.`
      : 'Set up, but no games are installed.';
  return games ? `${games} game${games === 1 ? '' : 's'}.` : 'Installed, but no games are.';
}
