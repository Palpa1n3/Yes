// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModHit } from '@shared/rdr2-install';

vi.mock('electron', () => ({
  app: { getPath: () => tmpdir(), getVersion: () => '0.0.0' },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => false,
    isEncryptionAvailable: () => false,
  },
}));

let root: string;
let game: string;
const hit = (modId: number, name: string, version: string): ModHit => ({
  source: 'nexus',
  modId,
  name,
  version,
  endorsements: 1000,
  summary: '',
  author: '',
});

async function make() {
  const { SkyrimMods } = await import('../../src/main/services/skyrim-mods');
  return new SkyrimMods({
    candidates: async () => [{ dir: game, store: 'steam' }],
    log: () => undefined,
    openExternal: () => undefined,
    appData: join(root, 'appdata'),
    localAppData: join(root, 'local'),
    documents: join(root, 'docs'),
    running: async () => false,
    fileVersion: async () => '1.7.104.0',
    describe: async (ids) =>
      new Map(ids.map((id) => [id, { name: `mod ${id}`, summary: `What mod ${id} does` }])),
    search: async (q) =>
      q.id === 30379
        ? [hit(30379, 'Skyrim Script Extender (SKSE64)', '2.3.1')]
        : q.id === 17230
          ? [hit(17230, 'SSE Engine Fixes', '7.0.22')]
          : q.name?.toLowerCase().includes('skyui')
            ? [hit(12604, 'SkyUI', '5.2SE')]
            : [],
  });
}

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'sky-'));
  game = join(root, 'Skyrim Special Edition');
  mkdirSync(join(game, 'Data'), { recursive: true });
  writeFileSync(join(game, 'SkyrimSE.exe'), 'x');
  for (const f of ['Skyrim.esm', 'Update.esm', 'Dawnguard.esm'])
    writeFileSync(join(game, 'Data', f), 'x');
  const staging = join(root, 'appdata', 'Vortex', 'skyrimse', 'mods');
  const ef = join(
    staging,
    'Engine Fixes 7.0.21 beta for Skyrim AE 1.7.99 17230 7.0.21 2026-08-24T16-52Z vlGiB9OkV',
  );
  mkdirSync(join(ef, 'SKSE', 'Plugins'), { recursive: true });
  writeFileSync(join(ef, 'SKSE', 'Plugins', 'EngineFixes.dll'), 'x');
  mkdirSync(
    join(
      staging,
      'Address Library All in One (1.7.104.0) v13 32444 13 2026-08-27T15-29Z Ae46W7Fw2',
    ),
  );
  mkdirSync(join(staging, 'collection_xk05aw_327_2026-11-30T17-44-34Z'));
  mkdirSync(join(root, 'local', 'Skyrim Special Edition'), { recursive: true });
  writeFileSync(
    join(root, 'local', 'Skyrim Special Edition', 'plugins.txt'),
    '# Vortex\n*SkyUI_SE.esp\n*RaceMenu.esp\n',
  );
  const crashes = join(root, 'docs', 'My Games', 'Skyrim Special Edition', 'SKSE');
  mkdirSync(crashes, { recursive: true });
  writeFileSync(
    join(crashes, 'crash-2026-11-30-18-00-00.log'),
    'Unhandled exception "EXCEPTION_ACCESS_VIOLATION"\nPROBABLE CALL STACK:\n\t[ 0] 0x1 EngineFixes.dll+0x2\n\nREGISTERS:\n',
  );
  utimesSync(join(crashes, 'crash-2026-11-30-18-00-00.log'), new Date(), new Date());
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('Skyrim with Vortex', () => {
  it('sees the owner’s situation: mods in Vortex, not in the game, SKSE missing, the last crash', async () => {
    const s = await (await make()).status();
    expect(s.found).toBe(true);
    expect(s.vortex.staged.filter((m) => !m.collection)).toHaveLength(2);
    expect(s.vortex.staged.find((m) => m.modId === 17230)?.skse).toBe(true);
    expect(s.deployed).toBe(false);
    expect(s.dataPlugins).toEqual([]);
    expect(s.missingPlugins).toEqual(['SkyUI_SE.esp', 'RaceMenu.esp']);
    expect(s.skse.installed).toBe(false);
    expect(s.addressLibrary).toBe('1.7.104.0');
    expect(s.crashes[0]).toMatchObject({
      error: 'EXCEPTION_ACCESS_VIOLATION',
      suspects: ['EngineFixes.dll'],
    });
  });

  it('a mod list: knows what Vortex already has, offers updates, finds the rest', async () => {
    const sky = await make();
    const v = await sky.find(
      'Engine Fixes https://www.nexusmods.com/skyrimspecialedition/mods/17230\nSKSE https://www.nexusmods.com/skyrimspecialedition/mods/30379\nSkyUI',
    );
    const st = (t: string) => v.items.find((i) => i.text === t);
    expect(st('Engine Fixes')).toMatchObject({ state: 'update', have: '7.0.21', latest: '7.0.22' });
    expect(st('SKSE')?.state).toBe('found');
    expect(st('SkyUI')).toMatchObject({ state: 'found', match: { modId: 12604 } });
  });

  it('says what each of the owner’s mods does (by Vortex folder)', async () => {
    const about = await (await make()).describe();
    expect(
      about[
        'Engine Fixes 7.0.21 beta for Skyrim AE 1.7.99 17230 7.0.21 2026-08-24T16-52Z vlGiB9OkV'
      ],
    ).toBe('What mod 17230 does');
    expect(Object.keys(about)).toHaveLength(2); // the collection folder has no mod number
  });

  it('finds the mods where Vortex moved them when it deployed (its record in Data says where)', async () => {
    const moved = join(root, 'Vortex Mods', 'skyrimse');
    mkdirSync(join(moved, 'SkyUI-12604-5-2SE-1600000000'), { recursive: true });
    writeFileSync(
      join(game, 'Data', 'vortex.deployment.json'),
      JSON.stringify({ deploymentMethod: 'hardlink_activator', stagingPath: moved, files: [] }),
    );
    const s = await (await make()).status();
    expect(s.vortex.staged.map((m) => m.name)).toEqual(['SkyUI']);
    expect(s.deployed).toBe(true);
  });

  it('reads SKSE’s refused plugins, matches each to its Vortex mod, and updates where Nexus has newer', async () => {
    const skse = join(root, 'docs', 'My Games', 'Skyrim Special Edition', 'SKSE');
    writeFileSync(
      join(skse, 'skse64.log'),
      'plugin EngineFixes.dll (00000001 Engine Fixes 00000002) disabled, incompatible with current version of the game 0 (handle 0)\n',
    );
    const ef =
      'Engine Fixes 7.0.21 beta for Skyrim AE 1.7.99 17230 7.0.21 2026-08-24T16-52Z vlGiB9OkV';
    writeFileSync(
      join(game, 'Data', 'vortex.deployment.json'),
      JSON.stringify({
        stagingPath: join(root, 'appdata', 'Vortex', 'skyrimse', 'mods'),
        files: [{ relPath: 'SKSE\\Plugins\\EngineFixes.dll', source: ef }],
      }),
    );
    const sky = await make();
    const s = await sky.status();
    expect(s.pluginProblems).toEqual([
      expect.objectContaining({
        dll: 'EngineFixes.dll',
        reason: 'game',
        mod: expect.objectContaining({ folder: ef, modId: 17230 }),
      }),
    ]);
    // Nexus has 7.0.22 (newer than 7.0.21): the advice is to update, and it has no game plugins.
    const [plan] = await sky.pluginPlan();
    expect(plan).toMatchObject({
      folder: ef,
      canUpdate: true,
      latest: '7.0.22',
      hasGamePlugins: false,
    });
    expect(plan?.advice).toMatch(/7\.0\.22 is out/);
    // Updating on a free account opens its Nexus page (no Vortex change).
    const r = await sky.fixPlugin(ef, 'update');
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/Opened .*Engine Fixes/);
  });

  it('advice: a mod with game plugins warns about saves; one without says it’s safe', async () => {
    const { pluginAdvice } = await import('@shared/skyrim');
    const base = {
      folder: 'x',
      name: 'x',
      modId: 1,
      version: '1',
      latest: '1',
      canUpdate: false,
      dlls: ['a.dll'],
      reason: 'game' as const,
    };
    expect(pluginAdvice({ ...base, hasGamePlugins: true })).toMatch(/damage saves/);
    expect(pluginAdvice({ ...base, hasGamePlugins: false })).toMatch(/switching it off is safe/);
  });

  it('Play with mods needs SKSE, and won’t start anything without it', async () => {
    const r = await (await make()).play();
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/SKSE isn’t installed/);
  });
});
