// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  gogGames,
  KEEP_UNINSTALLED_MS,
  launcherGames,
  mergeLibrary,
  modTabFor,
  parseGamingRoot,
  parseMsGameConfig,
  type FoundGame,
  type LibraryGame,
  type RegRecord,
} from '@shared/game-library';
import { GameLibrary, type LibraryFs } from '../../src/main/services/game-library';
import { parseRegJson, regScript } from '../../src/main/ipc/library';

vi.mock('electron', () => ({ app: { getPath: () => '' }, dialog: {}, shell: {} }));

const rec = (key: string, values: Record<string, string>): RegRecord => ({ key, values });

describe('store parsers', () => {
  it('GOG: games with their versions, leaving out DLC', () => {
    const g = gogGames([
      rec('HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\1423049311', {
        gamename: 'Cyberpunk 2077',
        gameid: '1423049311',
        path: 'C:\\GOG Games\\Cyberpunk 2077\\',
        ver: '2.5',
        dependson: '',
      }),
      rec('HKEY_LOCAL_MACHINE\\SOFTWARE\\WOW6432Node\\GOG.com\\Games\\1256837418', {
        gamename: 'Cyberpunk 2077: Phantom Liberty',
        gameid: '1256837418',
        path: 'C:\\GOG Games\\Cyberpunk 2077',
        dependson: '1423049311',
      }),
    ]);
    expect(g).toEqual([
      {
        store: 'gog',
        id: '1423049311',
        name: 'Cyberpunk 2077',
        dir: 'C:\\GOG Games\\Cyberpunk 2077',
        version: '2.5',
      },
    ]);
  });

  it('EA, Ubisoft, Battle.net and Rockstar games from uninstall entries (not the launchers)', () => {
    const U = 'HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\';
    const g = launcherGames([
      rec(`${U}PVZ`, {
        displayname: 'Plants vs. Zombies™: Replanted',
        publisher: 'Electronic Arts, Inc.',
        installlocation: 'C:\\Program Files\\EA Games\\PVZ\\',
        uninstallstring:
          '"C:\\Program Files\\Common Files\\EAInstaller\\PVZ\\Cleanup.exe" uninstall_game',
        displayversion: '1.5.1.0',
        estimatedsize: '1677721',
      }),
      rec(`${U}EA app`, {
        displayname: 'EA app',
        publisher: 'Electronic Arts',
        uninstallstring: 'EAUninstall.exe',
      }),
      rec(`${U}Uplay Install 635`, {
        displayname: 'Assassin’s Creed Valhalla',
        installlocation: 'D:\\Ubisoft\\ACV',
        uninstallstring:
          '"C:\\Program Files (x86)\\Ubisoft\\Ubisoft Game Launcher\\upc.exe" uplay://uninstall/635',
      }),
      rec(`${U}Diablo IV`, {
        displayname: 'Diablo IV',
        publisher: 'Blizzard Entertainment',
        installlocation: 'D:\\Diablo IV',
        uninstallstring:
          '"C:\\ProgramData\\Battle.net\\Agent\\Blizzard Uninstaller.exe" --lang=enUS --uid=fenris',
        estimatedsize: '0x5f5e10',
      }),
      rec(`${U}Red Dead Redemption 2`, {
        displayname: 'Red Dead Redemption 2',
        publisher: 'Rockstar Games',
        installlocation: 'D:\\Red Dead Redemption 2',
        displayversion: '1.0.1491.50',
      }),
      rec(`${U}Rockstar Games Launcher`, {
        displayname: 'Rockstar Games Launcher',
        publisher: 'Rockstar Games',
        installlocation: 'C:\\Program Files\\Rockstar Games\\Launcher',
      }),
      rec(`${U}Notepad++`, { displayname: 'Notepad++', publisher: 'Notepad++ Team' }),
    ]);
    expect(g.map((x) => [x.store, x.id, x.name])).toEqual([
      ['ea', 'PVZ', 'Plants vs. Zombies™: Replanted'],
      ['ubisoft', '635', 'Assassin’s Creed Valhalla'],
      ['battlenet', 'Diablo IV', 'Diablo IV'],
      ['rockstar', 'Red Dead Redemption 2', 'Red Dead Redemption 2'],
    ]);
    expect(g[0]).toMatchObject({
      dir: 'C:\\Program Files\\EA Games\\PVZ',
      version: '1.5.1.0',
      sizeGB: 1.6,
    });
    expect(g[2]?.sizeGB).toBe(6); // 0x5f5e10 KB, from reg.exe's hex
  });

  it('Xbox: the games folder from .GamingRoot, and each game’s config', () => {
    const name = 'XboxGames';
    const buf = new Uint8Array([
      0x52,
      0x47,
      0x42,
      0x58,
      1,
      0,
      0,
      0,
      ...[...name].flatMap((c) => [c.charCodeAt(0), 0]),
      0,
      0,
    ]);
    expect(parseGamingRoot(buf)).toBe('XboxGames');
    expect(parseGamingRoot(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(
      parseMsGameConfig(
        '<Game><Identity Name="Microsoft.MinecraftDungeons2" Version="1.1.3.0" /><ShellVisuals DefaultDisplayName="Minecraft Dungeons II" /></Game>',
      ),
    ).toEqual({
      id: 'Microsoft.MinecraftDungeons2',
      name: 'Minecraft Dungeons II',
      version: '1.1.3.0',
    });
    expect(parseMsGameConfig('<Game />')).toBeNull();
  });

  it('knows which games have their own mods section', () => {
    expect(modTabFor('Red Dead Redemption 2')).toBe('rdr2');
    expect(modTabFor('The Elder Scrolls V: Skyrim Special Edition')).toBe('skyrim');
    expect(modTabFor('Sons Of The Forest')).toBe('sotf');
    expect(modTabFor('Cyberpunk 2077')).toBe('mods');
    expect(modTabFor('Cyberpunk 2077: Phantom Liberty')).toBeUndefined();
    expect(modTabFor('Minecraft Launcher')).toBe('minecraft');
    expect(modTabFor('Raft')).toBeUndefined();
  });

  it('reads the PowerShell registry JSON (one record or many, BOM or not)', () => {
    const json =
      '\uFEFF{"0":[{"key":"HKEY_X\\\\A","values":{"DisplayName":"A"}},{"key":"HKEY_X\\\\B","values":{"displayname":"B"}}],"1":{"key":"HKEY_Y\\\\C","values":{"Path":"C:\\\\c"}},"2":[]}';
    const r = parseRegJson(json, 3);
    expect(r[0]?.map((x) => x.values.displayname)).toEqual(['A', 'B']);
    expect(r[1]?.[0]?.values.path).toBe('C:\\c');
    expect(r[2]).toEqual([]);
    expect(regScript(["HKLM\\SOFTWARE\\It's"])).toContain("'HKLM:\\SOFTWARE\\It''s'");
  });
});

const found = (over: Partial<FoundGame> = {}): FoundGame => ({
  store: 'steam',
  id: '1',
  name: 'Raft',
  dir: 'D:\\Steam\\Raft',
  version: 'build 1',
  ...over,
});

describe('merging scans into the library', () => {
  it('adds new games, then notices moves and updates', () => {
    let lib = mergeLibrary([], [found()], [{ store: 'steam', ok: true }], 1000);
    expect(lib[0]).toMatchObject({ key: 'steam:1', status: 'installed', firstSeen: 1000 });
    lib = mergeLibrary(
      lib,
      [found({ dir: 'E:\\Games\\Raft', version: 'build 2' })],
      [{ store: 'steam', ok: true }],
      2000,
    );
    expect(lib[0]).toMatchObject({
      dir: 'E:\\Games\\Raft',
      movedFrom: ['D:\\Steam\\Raft'],
      version: 'build 2',
      previousVersion: 'build 1',
      updatedAt: 2000,
      firstSeen: 1000,
      lastSeen: 2000,
    });
  });

  it('marks a game uninstalled only when its store was read, and forgets it after 30 days', () => {
    const lib = mergeLibrary([], [found()], [{ store: 'steam', ok: true }], 1000);
    expect(mergeLibrary(lib, [], [{ store: 'steam', ok: false }], 2000)[0]?.status).toBe(
      'installed',
    );
    const gone = mergeLibrary(lib, [], [{ store: 'steam', ok: true }], 2000);
    expect(gone[0]?.status).toBe('uninstalled');
    expect(
      mergeLibrary(gone, [], [{ store: 'steam', ok: true }], 1000 + KEEP_UNINSTALLED_MS + 1),
    ).toEqual([]);
  });

  it('keeps games added by hand, and says when their folder has gone', () => {
    const manual: LibraryGame = {
      store: 'manual',
      id: 'd:\\games\\old',
      key: 'manual:d:\\games\\old',
      name: 'Old Game',
      dir: 'D:\\Games\\Old',
      status: 'installed',
      firstSeen: 1,
      lastSeen: 1,
    };
    expect(mergeLibrary([manual], [], [], 5, () => true)[0]?.status).toBe('installed');
    expect(mergeLibrary([manual], [], [], 5, () => false)[0]?.status).toBe('missing');
  });

  it('puts installed games first, by name', () => {
    const lib = mergeLibrary(
      [
        {
          ...found({ id: '9', name: 'Aardvark' }),
          key: 'steam:9',
          status: 'installed',
          firstSeen: 1,
          lastSeen: 1,
        },
      ],
      [found({ id: '2', name: 'Zed' }), found({ id: '3', name: 'Bee' })],
      [{ store: 'steam', ok: true }],
      2,
    );
    expect(lib.map((g) => `${g.name}:${g.status}`)).toEqual([
      'Bee:installed',
      'Zed:installed',
      'Aardvark:uninstalled',
    ]);
  });
});

function fakePc(files: Record<string, string | Uint8Array>, dirs: string[]) {
  const written: Record<string, string> = {};
  const fs: LibraryFs = {
    exists: (p) => p in files || dirs.includes(p) || p in written,
    isDir: (p) => dirs.includes(p),
    readdir: (p) =>
      dirs
        .filter((d) => d.startsWith(`${p}\\`) && !d.slice(p.length + 1).includes('\\'))
        .map((d) => d.slice(p.length + 1)),
    read: (p) => {
      const f = written[p] ?? files[p];
      if (f === undefined) throw new Error('ENOENT');
      return Buffer.from(f);
    },
    write: (p, t) => void (written[p] = t),
  };
  return { fs, written };
}

describe('the library service', () => {
  const root = new Uint8Array([
    0x52,
    0x47,
    0x42,
    0x58,
    1,
    0,
    0,
    0,
    ...[...'XboxGames'].flatMap((c) => [c.charCodeAt(0), 0]),
    0,
    0,
  ]);
  const setup = (reg: (keys: string[]) => Promise<RegRecord[][]>) => {
    const pc = fakePc(
      {
        'C:\\.GamingRoot': root,
        'C:\\XboxGames\\Lizards\\Content\\MicrosoftGame.config':
          '<Game><Identity Name="Lizards" Version="0.3" /><ShellVisuals DefaultDisplayName="Terrible Lizards" /></Game>',
      },
      [
        'C:\\XboxGames',
        'C:\\XboxGames\\Lizards',
        'C:\\XboxGames\\GameSave',
        'D:\\Games\\Mine',
        'C:\\GOG Galaxy',
      ],
    );
    let t = 1000;
    const lib = new GameLibrary({
      file: 'U:\\game-library.json',
      fs: pc.fs,
      steamPath: async () => null,
      epicDir: 'C:\\Epic\\Manifests',
      reg,
      drives: () => ['C:\\', 'D:\\'],
      launcherDirs: { gog: ['C:\\GOG Galaxy'] },
      now: () => t,
    });
    return { lib, pc, tick: (ms: number) => (t += ms) };
  };

  it('scans every store, says what each found, and saves', async () => {
    const reg = vi.fn(async (keys: string[]) =>
      keys.length === 1
        ? [[rec('HKEY\\GOG\\7', { gamename: 'Gwent', gameid: '7', path: 'C:\\GOG\\Gwent' })]]
        : keys.map(() => []),
    );
    const { lib, pc } = setup(reg);
    const s = await lib.refresh();
    expect(s.games.map((g) => `${g.store}:${g.name}`)).toEqual([
      'gog:Gwent',
      'xbox:Terrible Lizards',
    ]);
    expect(s.games.find((g) => g.store === 'xbox')).toMatchObject({ locked: true, version: '0.3' });
    const note = Object.fromEntries(s.stores.map((x) => [x.store, x.note]));
    expect(note.steam).toBe('Not installed.');
    expect(note.gog).toBe('1 game.');
    expect(note.xbox).toContain('most mods can’t be added');
    expect(note.battlenet).toBe('Not installed.');
    expect(JSON.parse(pc.written['U:\\game-library.json'] ?? '{}').games).toHaveLength(2);
  });

  it('keeps a store’s games when it can’t be read, and says so', async () => {
    let fail = false;
    const { lib } = setup(async (keys) => {
      if (fail) throw new Error('PowerShell blocked');
      return keys.length === 1
        ? [[rec('HKEY\\GOG\\7', { gamename: 'Gwent', gameid: '7', path: 'C:\\GOG\\Gwent' })]]
        : keys.map(() => []);
    });
    await lib.refresh();
    fail = true;
    const s = await lib.refresh();
    expect(s.games.find((g) => g.name === 'Gwent')?.status).toBe('installed');
    expect(s.stores.find((x) => x.store === 'gog')).toMatchObject({ ok: false });
    expect(s.stores.find((x) => x.store === 'gog')?.note).toContain('Couldn’t be read');
  });

  it('adds a game by hand once, and only takes off games you added or that were uninstalled', async () => {
    const { lib } = setup(async (keys) => keys.map(() => []));
    expect(lib.addManual('D:\\Nope').ok).toBe(false);
    expect(lib.addManual('D:\\Games\\Mine\\', 'My Game')).toEqual({
      ok: true,
      message: 'Added My Game.',
    });
    expect(lib.addManual('D:\\Games\\Mine').ok).toBe(false);
    await lib.refresh();
    const xbox = lib.state().games.find((g) => g.store === 'xbox');
    expect(lib.remove(xbox?.key ?? '').ok).toBe(false);
    expect(lib.folderOf('manual:d:\\games\\mine')).toBe('D:\\Games\\Mine');
    expect(lib.folderOf('steam:nothing')).toBeNull();
    expect(lib.remove('manual:d:\\games\\mine').message).toContain('Nothing was deleted');
    expect(lib.state().games.some((g) => g.store === 'manual')).toBe(false);
  });

  it('runs one scan at a time', async () => {
    let calls = 0;
    const { lib } = setup(async (keys) => {
      calls++;
      return keys.map(() => []);
    });
    await Promise.all([lib.refresh(), lib.refresh(), lib.refresh()]);
    expect(calls).toBe(2); // GOG + the uninstall entries, once
  });
});
