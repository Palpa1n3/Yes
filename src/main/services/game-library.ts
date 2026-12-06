/** The game library (Stage G): scans Steam, Epic, GOG, Xbox, EA app, Ubisoft Connect and
 *  Battle.net, plus games added by hand, and remembers them between scans so moves, updates and
 *  uninstalls show. Read-only: it never changes a game or a store. */
import { basename, join } from 'node:path';
import {
  gogGames,
  launcherGames,
  mergeLibrary,
  parseGamingRoot,
  parseMsGameConfig,
  LAUNCHERS,
  storeNote,
  type FoundGame,
  type LibraryGame,
  type RegRecord,
  type LibraryState,
  type StoreScan,
} from '@shared/game-library';
import { epicGames, steamGames } from './installed-games';

export interface LibraryFs {
  exists(p: string): boolean;
  isDir(p: string): boolean;
  readdir(p: string): string[];
  read(p: string): Buffer;
  write(p: string, text: string): void;
}

export interface GameLibraryDeps {
  /** Where the library is saved (game-library.json). */
  file: string;
  fs: LibraryFs;
  steamPath(): Promise<string | null>;
  /** Epic's manifests folder. */
  epicDir: string;
  /** Each key's subkeys and their values ([] when a key isn't there). Rejects if it can't run. */
  reg(keys: string[]): Promise<RegRecord[][]>;
  /** Fixed drives ("C:\\", "D:\\"). */
  drives(): string[];
  /** Where each launcher lives when installed. */
  launcherDirs: Partial<Record<StoreScan['store'], string[]>>;
  now?(): number;
  onChange?(s: LibraryState): void;
}

const UNINSTALL_KEYS = [
  'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKCU\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
];
const GOG_KEY = 'HKLM\\SOFTWARE\\WOW6432Node\\GOG.com\\Games';
const ORDER: StoreScan['store'][] = ['steam', 'epic', 'gog', 'xbox', ...LAUNCHERS];

export class GameLibrary {
  private games: LibraryGame[] = [];
  private stores: StoreScan[] = [];
  private scannedAt = 0;
  private running: Promise<LibraryState> | null = null;
  private readonly now: () => number;

  constructor(private readonly d: GameLibraryDeps) {
    this.now = d.now ?? Date.now;
    try {
      const j = JSON.parse(d.fs.read(d.file).toString('utf8')) as Partial<LibraryState>;
      if (Array.isArray(j.games))
        this.games = j.games.filter((g) => g && typeof g.key === 'string');
      if (Array.isArray(j.stores)) this.stores = j.stores;
      if (typeof j.scannedAt === 'number') this.scannedAt = j.scannedAt;
    } catch {
      /* first run */
    }
  }

  state(): LibraryState {
    return {
      games: this.games,
      stores: this.stores,
      scannedAt: this.scannedAt,
      scanning: !!this.running,
    };
  }

  /** Installed games (for launching, search and the chat tools). */
  installed(): LibraryGame[] {
    return this.games.filter((g) => g.status === 'installed');
  }

  private save(): void {
    try {
      this.d.fs.write(
        this.d.file,
        JSON.stringify({ games: this.games, stores: this.stores, scannedAt: this.scannedAt }),
      );
    } catch {
      /* try again next time */
    }
    this.d.onChange?.(this.state());
  }

  private present(store: StoreScan['store']): boolean {
    return (this.d.launcherDirs[store] ?? []).some((p) => this.d.fs.exists(p));
  }

  private async scanSteam(): Promise<{ found: FoundGame[]; scan: StoreScan }> {
    const sp = await this.d.steamPath();
    const found = sp ? steamGames(sp) : [];
    return { found, scan: this.scan('steam', !!sp, true, found.length) };
  }

  private scanEpic(): { found: FoundGame[]; scan: StoreScan } {
    const present = this.d.fs.exists(this.d.epicDir);
    const found = epicGames(this.d.epicDir);
    return { found, scan: this.scan('epic', present || this.present('epic'), true, found.length) };
  }

  private async scanGog(): Promise<{ found: FoundGame[]; scan: StoreScan }> {
    const [records = []] = await this.d.reg([GOG_KEY]);
    const found = gogGames(records);
    return {
      found,
      scan: this.scan('gog', found.length > 0 || this.present('gog'), true, found.length),
    };
  }

  private scanXbox(): { found: FoundGame[]; scan: StoreScan } {
    const fs = this.d.fs;
    const found: FoundGame[] = [];
    let present = false;
    for (const drive of this.d.drives()) {
      const rootFile = join(drive, '.GamingRoot');
      if (!fs.exists(rootFile)) continue;
      const folder = parseGamingRoot(new Uint8Array(fs.read(rootFile)));
      if (!folder) continue;
      present = true;
      const root = join(drive, folder);
      if (!fs.isDir(root)) continue;
      for (const sub of fs.readdir(root)) {
        const cfg = join(root, sub, 'Content', 'MicrosoftGame.config');
        if (!fs.exists(cfg)) continue;
        const g = parseMsGameConfig(fs.read(cfg).toString('utf8'));
        if (!g) continue;
        found.push({
          store: 'xbox',
          id: g.id,
          name: g.name,
          dir: join(root, sub, 'Content'),
          ...(g.version ? { version: g.version } : {}),
          locked: true,
        });
      }
    }
    return { found, scan: this.scan('xbox', present, true, found.length) };
  }

  private async scanLaunchers(): Promise<{ found: FoundGame[]; scans: StoreScan[] }> {
    const found = launcherGames((await this.d.reg(UNINSTALL_KEYS)).flat());
    const scans = LAUNCHERS.map((s) => {
      const n = found.filter((g) => g.store === s).length;
      return this.scan(s, n > 0 || this.present(s), true, n);
    });
    return { found, scans };
  }

  private scan(store: StoreScan['store'], present: boolean, ok: boolean, games: number): StoreScan {
    return { store, present, ok, games, note: storeNote(store, present, ok, games) };
  }

  /** Look at every store again. Only one scan runs at a time. */
  refresh(): Promise<LibraryState> {
    if (this.running) return this.running;
    this.running = (async () => {
      const failed = (store: StoreScan['store']) => ({
        found: [] as FoundGame[],
        scan: this.scan(
          store,
          this.stores.find((s) => s.store === store)?.present ?? false,
          false,
          0,
        ),
      });
      const [steam, epic, gog, xbox, launchers] = await Promise.all([
        this.scanSteam().catch(() => failed('steam')),
        Promise.resolve()
          .then(() => this.scanEpic())
          .catch(() => failed('epic')),
        this.scanGog().catch(() => failed('gog')),
        Promise.resolve()
          .then(() => this.scanXbox())
          .catch(() => failed('xbox')),
        this.scanLaunchers().catch(() => ({
          found: [] as FoundGame[],
          scans: LAUNCHERS.map((s) => failed(s).scan),
        })),
      ]);
      const scans = [steam.scan, epic.scan, gog.scan, xbox.scan, ...launchers.scans].sort(
        (a, b) => ORDER.indexOf(a.store) - ORDER.indexOf(b.store),
      );
      const found = [
        ...steam.found,
        ...epic.found,
        ...gog.found,
        ...xbox.found,
        ...launchers.found,
      ];
      this.games = mergeLibrary(this.games, found, scans, this.now(), (g) =>
        this.d.fs.isDir(g.dir),
      );
      this.stores = scans;
      this.scannedAt = this.now();
      return this.state();
    })().finally(() => {
      this.running = null;
      this.save();
    });
    return this.running;
  }

  /** Add a game from its folder (for games no store reports). */
  addManual(dir: string, name?: string): { ok: boolean; message: string } {
    const folder = dir.trim().replace(/[\\/]+$/, '');
    if (!folder || !this.d.fs.isDir(folder))
      return { ok: false, message: 'That folder isn’t there.' };
    const id = folder.toLowerCase();
    const same = this.games.find((g) => g.status === 'installed' && g.dir.toLowerCase() === id);
    if (same) return { ok: false, message: `${same.name} is already in your library.` };
    const title = (name ?? '').trim().slice(0, 120) || basename(folder);
    const now = this.now();
    this.games = mergeLibrary(
      [
        ...this.games.filter((g) => g.key !== `manual:${id}`),
        {
          store: 'manual',
          id,
          name: title,
          dir: folder,
          key: `manual:${id}`,
          status: 'installed',
          firstSeen: now,
          lastSeen: now,
        },
      ],
      [],
      [],
      now,
      (g) => this.d.fs.isDir(g.dir),
    );
    this.save();
    return { ok: true, message: `Added ${title}.` };
  }

  /** Take a game you added, or one that's been uninstalled, off the list (files are untouched). */
  remove(key: string): { ok: boolean; message: string } {
    const g = this.games.find((x) => x.key === key);
    if (!g) return { ok: false, message: 'That game isn’t in the library.' };
    if (g.store !== 'manual' && g.status === 'installed')
      return {
        ok: false,
        message: `${g.name} is installed through ${g.store}; uninstall it there.`,
      };
    this.games = this.games.filter((x) => x.key !== key);
    this.save();
    return { ok: true, message: `Took ${g.name} off the list. Nothing was deleted.` };
  }

  /** A folder of a game in the library (so only those can be opened). */
  folderOf(key: string): string | null {
    const g = this.games.find((x) => x.key === key);
    return g && g.dir && this.d.fs.isDir(g.dir) ? g.dir : null;
  }
}
