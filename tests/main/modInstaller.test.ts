import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LibraryGame } from '@shared/game-library';
import type { ModDownload } from '@shared/mod-downloads';
import { matchingTops, mcFit, planFolder } from '@shared/mod-install';
import { ModInstaller, type McTarget, type PrepTool } from '../../src/main/services/mod-installer';

let root = '';
const put = (p: string, text = 'x'): void => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
};

const dl = (o: Partial<ModDownload> = {}): ModDownload => ({
  id: 'd1',
  gameKey: 'steam:1',
  gameName: 'Raft',
  source: 'nexus',
  modId: '136',
  fileId: '296',
  modName: 'AutoFish',
  fileName: 'AutoFish.zip',
  version: '1.0.0',
  got: 1,
  total: 1,
  state: 'done',
  tries: 1,
  message: '',
  checked: 'MD5 matched Nexus',
  path: join(root, 'dl', 'AutoFish.zip'),
  startedAt: 0,
  ...o,
});

const game = (o: Partial<LibraryGame> = {}): LibraryGame =>
  ({
    key: 'steam:1',
    store: 'steam',
    id: '1',
    name: 'Raft',
    dir: join(root, 'Raft'),
    status: 'installed',
    firstSeen: 0,
    lastSeen: 0,
    ...o,
  }) as LibraryGame;

function make(o: {
  d?: ModDownload;
  g?: LibraryGame;
  archive?: Record<string, string>;
  running?: boolean | null;
  pick?: string | null;
  profiles?: McTarget[];
  tools?: { rdr2?: PrepTool; sotf?: PrepTool };
}) {
  const d = o.d ?? dl();
  if (d.path && !existsSync(d.path)) put(d.path, 'archive bytes');
  const log = vi.fn();
  const inst = new ModInstaller({
    home: join(root, 'home'),
    download: (id) => (id === d.id ? d : undefined),
    game: () => o.g ?? game(),
    tools: () => o.tools ?? {},
    mcProfiles: () => o.profiles ?? [],
    running: async () => (o.running === undefined ? false : o.running),
    pickFolder: async () => o.pick ?? null,
    unpack: async (_a, dest) => {
      for (const [p, t] of Object.entries(o.archive ?? {})) put(join(dest, p), t);
      return true;
    },
    log,
    now: () => 1000,
  });
  return { inst, log };
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'alton-install-'));
  mkdirSync(join(root, 'home'), { recursive: true });
});
afterEach(() => {
  /* temp folders are left for the OS to clear: tests never delete */
});

describe('install planning helpers', () => {
  it('skips programs and odd paths, and leaves out a wrapper folder', () => {
    const p = planFolder(
      [
        'MyMod-1.0/BepInEx/plugins/a.dll',
        'MyMod-1.0/setup.exe',
        'MyMod-1.0/run.ps1',
        'MyMod-1.0/../evil.dll',
        '__MACOSX/x',
      ],
      ['BepInEx'],
    );
    expect(p.stripped).toBe('MyMod-1.0');
    expect(p.placements).toEqual([
      { from: 'MyMod-1.0/BepInEx/plugins/a.dll', to: 'BepInEx/plugins/a.dll' },
    ]);
    expect(p.skipped.map((x) => x.path)).toEqual([
      'MyMod-1.0/setup.exe',
      'MyMod-1.0/run.ps1',
      'MyMod-1.0/../evil.dll',
    ]);
    expect(matchingTops(p, ['bepinex', 'Data'])).toEqual(['BepInEx']);
    // The game already has a folder named like the wrapper: keep it.
    expect(planFolder(['Mods/a.pak'], ['Mods']).placements[0]?.to).toBe('Mods/a.pak');
    expect(planFolder(['C:/x.dll', '/abs.dll', 'a:b.dll']).placements).toEqual([]);
  });

  it('checks a Minecraft profile against the file', () => {
    const f = { loaders: ['fabric'], gameVersions: ['1.21.1'] };
    expect(mcFit({ loader: 'Fabric', gameVersion: '1.21.1' }, f).ok).toBe(true);
    expect(mcFit({ loader: 'Quilt', gameVersion: '1.21.1' }, f).ok).toBe(true);
    expect(mcFit({ loader: 'NeoForge', gameVersion: '1.21.1' }, f)).toMatchObject({ ok: false });
    expect(mcFit({ loader: 'Fabric', gameVersion: '1.20.1' }, f).note).toMatch(/for fabric 1.21.1/);
    // Unknown never counts as a fit.
    expect(
      mcFit({ loader: 'Fabric', gameVersion: '1.21.1' }, { loaders: [], gameVersions: [] }),
    ).toMatchObject({ ok: false });
    expect(mcFit({ loader: 'Fabric', gameVersion: '' }, f).note).toMatch(
      /can’t tell this profile’s/,
    );
  });
});

describe('ModInstaller: any other game (a folder in the game)', () => {
  it('plans from folders the game already has, then installs keeping what it replaces', async () => {
    put(join(root, 'Raft', 'BepInEx', 'plugins', 'AutoFish.dll'), 'old');
    put(join(root, 'Raft', 'BepInEx', 'plugins', 'Same.dll'), 'same');
    const { inst } = make({
      archive: {
        'AutoFish-1.0/BepInEx/plugins/AutoFish.dll': 'new',
        'AutoFish-1.0/BepInEx/plugins/Same.dll': 'same',
        'AutoFish-1.0/BepInEx/config/af.cfg': 'cfg',
        'AutoFish-1.0/Installer.exe': 'MZ',
        'AutoFish-1.0/readme.txt': 'Put it in BepInEx plugins.',
      },
    });
    const plan = await inst.plan('d1');
    expect(plan).toMatchObject({
      route: 'folder',
      where: join(root, 'Raft'),
      replaces: ['BepInEx/plugins/AutoFish.dll'],
      same: ['BepInEx/plugins/Same.dll'],
    });
    expect(plan.why).toMatch(/already in the game: BepInEx/);
    expect(plan.skipped.map((x) => x.path)).toEqual([
      'AutoFish-1.0/Installer.exe',
      'AutoFish-1.0/readme.txt',
    ]);
    expect(plan.source).toBe('Downloaded by Alton from Nexus Mods (MD5 matched Nexus).');
    expect(plan.hints[0]).toMatch(/BepInEx plugins/);
    expect(plan.problem).toBeUndefined();
    // Planning changed nothing in the game.
    expect(readFileSync(join(root, 'Raft', 'BepInEx', 'plugins', 'AutoFish.dll'), 'utf8')).toBe(
      'old',
    );

    const r = await inst.install(plan.id);
    expect(r).toMatchObject({ ok: true });
    expect(r.message).toMatch(/1 older file kept/);
    expect(readFileSync(join(root, 'Raft', 'BepInEx', 'plugins', 'AutoFish.dll'), 'utf8')).toBe(
      'new',
    );
    expect(
      readFileSync(
        join(
          root,
          'Raft',
          'Alton disabled mods',
          'replaced',
          '1000',
          'BepInEx',
          'plugins',
          'AutoFish.dll',
        ),
        'utf8',
      ),
    ).toBe('old');
    expect(existsSync(join(root, 'Raft', 'Installer.exe'))).toBe(false);
    const rec = inst.records()[0];
    expect(rec).toMatchObject({
      route: 'folder',
      name: 'AutoFish',
      modId: '136',
      fileId: '296',
      version: '1.0.0',
    });
    expect(rec?.files.map((f) => f.path).sort()).toEqual([
      'BepInEx/config/af.cfg',
      'BepInEx/plugins/AutoFish.dll',
    ]);
    expect(rec?.files[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(await inst.install(plan.id)).toMatchObject({ ok: false }); // used up
  });

  it('asks where when it can’t tell, and only accepts a folder inside the game', async () => {
    mkdirSync(join(root, 'Raft', 'Data'), { recursive: true });
    const g = game();
    const outside = make({ archive: { 'x/thing.pak': 'p' }, pick: join(root, 'elsewhere') });
    const plan = await outside.inst.plan('d1');
    expect(plan).toMatchObject({ needsFolder: true, problem: 'Choose the folder first.' });
    expect(await outside.inst.install(plan.id)).toMatchObject({ ok: false });
    expect((await outside.inst.choose(plan.id)).problem).toMatch(/inside Raft’s folder/);

    const aside = make({
      archive: { 'x/thing.pak': 'p' },
      pick: join(g.dir, 'Alton disabled mods', 'x'),
    });
    const p2 = await aside.inst.plan('d1');
    expect((await aside.inst.choose(p2.id)).problem).toMatch(/Alton disabled mods/);

    const good = make({ archive: { 'x/thing.pak': 'p' }, pick: join(g.dir, 'Data') });
    const p3 = await good.inst.plan('d1');
    const chosen = await good.inst.choose(p3.id);
    expect(chosen).toMatchObject({
      needsFolder: false,
      why: 'You chose this folder.',
      files: ['thing.pak'],
    });
    expect(chosen.problem).toBeUndefined();
    expect((await good.inst.install(p3.id)).ok).toBe(true);
    expect(readFileSync(join(g.dir, 'Data', 'thing.pak'), 'utf8')).toBe('p');
  });

  it('won’t install while the game runs, into Xbox-protected games, or only-programs archives', async () => {
    mkdirSync(join(root, 'Raft', 'Mods'), { recursive: true });
    const run = make({ archive: { 'Mods/a.pak': 'a' }, running: true });
    const p = await run.inst.plan('d1');
    expect(await run.inst.install(p.id)).toEqual({ ok: false, message: 'Close Raft first.' });
    expect(existsSync(join(root, 'Raft', 'Mods', 'a.pak'))).toBe(false);

    const unsure = make({ archive: { 'Mods/a.pak': 'a' }, running: null });
    const pu = await unsure.inst.plan('d1');
    expect((await unsure.inst.install(pu.id)).message).toMatch(
      /couldn’t check whether Raft is running/,
    );
    expect(existsSync(join(root, 'Raft', 'Mods', 'a.pak'))).toBe(false);

    // A Nexus file for an Xbox game never goes to a Minecraft profile.
    const dungeons = make({
      g: game({ store: 'xbox', name: 'Minecraft Dungeons II', modTab: 'minecraft', locked: true }),
      archive: { 'Mods/a.pak': 'a' },
    });
    const pd = await dungeons.inst.plan('d1');
    expect(pd.route).toBe('folder');
    expect(pd.problem).toMatch(/Xbox protects/);

    const xbox = make({ g: game({ locked: true }), archive: { 'Mods/a.pak': 'a' } });
    expect((await xbox.inst.plan('d1')).problem).toMatch(/Xbox protects/);

    const progs = make({ archive: { 'setup.exe': 'MZ', 'go.bat': 'x' } });
    expect((await progs.inst.plan('d1')).problem).toMatch(/only programs or scripts/);
  });

  it('undoes a half-finished install (moving its files aside, never deleting)', async () => {
    mkdirSync(join(root, 'Raft', 'Mods'), { recursive: true });
    put(join(root, 'Raft', 'Plugins'), 'a FILE where a folder is needed');
    const { inst } = make({ archive: { 'Mods/a.pak': 'a', 'Plugins/b.dll': 'b' } });
    const p = await inst.plan('d1');
    const r = await inst.install(p.id);
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/undid it/);
    expect(existsSync(join(root, 'Raft', 'Mods', 'a.pak'))).toBe(false);
    expect(
      readFileSync(
        join(root, 'Raft', 'Alton disabled mods', 'failed-install', '1000', 'Mods', 'a.pak'),
        'utf8',
      ),
    ).toBe('a');
    expect(inst.records()).toEqual([]);
  });

  it('refuses unfinished downloads and uninstalled games', async () => {
    await expect(make({ d: dl({ state: 'downloading' }) }).inst.plan('d1')).rejects.toThrow(
      /isn’t finished/,
    );
    await expect(make({ g: game({ status: 'uninstalled' }) }).inst.plan('d1')).rejects.toThrow(
      /isn’t installed/,
    );
  });
});

describe('ModInstaller: games with their own route', () => {
  it('Red Dead goes through its own mod tool, with Alton’s check as the source', async () => {
    const tool: PrepTool = {
      prepare: vi.fn(async () => ({
        result: { ok: true, message: 'Ready' },
        preview: {
          id: 'T1',
          name: 'Bounty Mod',
          kind: 'asi' as const,
          files: ['scripts/b.asi'],
          replaces: [],
          skipped: [],
          hints: [],
          missing: ['Script Hook RDR2'],
          source: 'x',
          same: [],
        },
      })),
      install: vi.fn(async () => ({ ok: true, message: 'Bounty Mod is set up.' })),
      cancel: vi.fn(),
    };
    const { inst } = make({
      g: game({ modTab: 'rdr2', name: 'Red Dead Redemption 2' }),
      tools: { rdr2: tool },
    });
    const plan = await inst.plan('d1');
    expect(tool.prepare).toHaveBeenCalledWith(dl().path, {
      origin: { modId: 136, version: '1.0.0' },
      source: 'Downloaded by Alton from Nexus Mods (MD5 matched Nexus).',
    });
    expect(plan).toMatchObject({
      route: 'rdr2',
      name: 'Bounty Mod',
      files: ['scripts/b.asi'],
      missing: ['Script Hook RDR2'],
    });
    expect(plan.undo).toMatch(/Red Dead mods/);
    expect(await inst.install(plan.id)).toMatchObject({ ok: true });
    expect(tool.install).toHaveBeenCalledWith('T1');
    expect(inst.records()).toEqual([]); // Red Dead keeps its own record

    const sotf: PrepTool = { ...tool, prepare: vi.fn(tool.prepare), cancel: vi.fn() };
    const s = make({ g: game({ modTab: 'sotf' }), tools: { sotf } });
    const p2 = await s.inst.plan('d1');
    expect(sotf.prepare).toHaveBeenCalledWith(
      dl().path,
      expect.objectContaining({ expectModId: 136 }),
    );
    s.inst.cancel(p2.id);
    expect(sotf.cancel).toHaveBeenCalledWith('T1');
  });

  it('Vortex games are added in Vortex, never changed by Alton', async () => {
    const { inst } = make({ g: game({ modTab: 'skyrim', name: 'Skyrim Special Edition' }) });
    const p = await inst.plan('d1');
    expect(p).toMatchObject({ route: 'vortex', where: 'Vortex' });
    expect(p.problem).toMatch(/Add it in Vortex/);
    expect(await inst.install(p.id)).toMatchObject({ ok: false });
  });

  it('Minecraft: picks a profile that fits, and keeps a replaced jar', async () => {
    const fab = join(root, 'mc', 'fabric', 'mods');
    const neo = join(root, 'mc', 'neo', 'mods');
    put(join(fab, 'sodium.jar'), 'old jar');
    const profiles: McTarget[] = [
      {
        id: 'neo',
        name: 'Neo',
        launcher: 'Minecraft Launcher',
        loader: 'NeoForge',
        gameVersion: '1.21.1',
        modsDir: neo,
        current: false,
      },
      {
        id: 'fab',
        name: 'Fab',
        launcher: 'Lunar Client',
        loader: 'Fabric',
        gameVersion: '1.21.1',
        modsDir: fab,
        current: true,
      },
    ];
    const d = dl({
      source: 'modrinth',
      gameKey: 'xbox:mc',
      fileName: 'sodium.jar',
      path: join(root, 'dl', 'sodium.jar'),
      checked: 'SHA-512 matched Modrinth',
      meta: { loaders: ['fabric'], gameVersions: ['1.21.1'] },
    });
    put(d.path ?? '', 'new jar');
    const { inst } = make({
      d,
      g: game({ store: 'xbox', name: 'Minecraft Launcher', modTab: 'minecraft' }),
      profiles,
    });
    const p = await inst.plan('d1');
    expect(p).toMatchObject({ route: 'minecraft', chosen: 'fab', replaces: ['sodium.jar'] });
    expect(p.choices?.map((c) => [c.id, c.best])).toEqual([
      ['neo', false],
      ['fab', true],
    ]);
    const bad = await inst.choose(p.id, 'neo');
    expect(bad.problem).toMatch(/doesn’t fit/);
    expect(await inst.install(p.id)).toMatchObject({ ok: false });
    await inst.choose(p.id, 'fab');
    expect(await inst.install(p.id)).toMatchObject({ ok: true });
    expect(readFileSync(join(fab, 'sodium.jar'), 'utf8')).toBe('new jar');
    expect(readFileSync(join(fab, '_alton_backup', '1000', 'sodium.jar'), 'utf8')).toBe('old jar');
    expect(existsSync(join(neo, 'sodium.jar'))).toBe(false);
    expect(inst.records()[0]).toMatchObject({ route: 'minecraft', root: fab });
  });
});
