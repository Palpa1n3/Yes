// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  dependentsOf,
  missingDependencies,
  parseManifest,
  parseRedLoaderLog,
  sotfIssues,
  SOTF_OFF_DIR,
} from '@shared/sotf';
import { SotfMods } from '../../src/main/services/sotf-mods';

let root: string;
let game: string;
let running = false;
const opened: string[] = [];

const mod = (id: string, man: Record<string, unknown> | null, dll = true): void => {
  const m = join(game, 'Mods');
  if (dll) writeFileSync(join(m, `${id}.dll`), 'x');
  if (man) {
    mkdirSync(join(m, id), { recursive: true });
    writeFileSync(join(m, id, 'manifest.json'), JSON.stringify(man));
  }
};
const make = () =>
  new SotfMods({
    candidates: async () => [{ dir: game, store: 'steam' }],
    log: () => undefined,
    openExternal: (u) => opened.push(u),
    running: async () => running,
  });

beforeEach(() => {
  running = false;
  opened.length = 0;
  root = mkdtempSync(join(tmpdir(), 'sotf-'));
  game = join(root, 'Sons Of The Forest');
  mkdirSync(join(game, 'Mods'), { recursive: true });
  mkdirSync(join(game, '_RedLoader'));
  writeFileSync(join(game, 'SonsOfTheForest.exe'), 'x');
  writeFileSync(join(game, 'version.dll'), 'x');
  // Like the owner's: Banking needs SimpleNetworkEvents (missing); Shops needs it and Banking.
  mod('AllowBuildInCaves', {
    id: 'AllowBuildInCaves',
    author: 'GLaD0S',
    version: '2.1.1',
    description: 'Allows building in caves and removes parts of cave entrances',
    type: 'Mod',
    url: 'https://github.com/laserman120/Sotf-Mod-Building-in-Caves',
  });
  mod('Banking', { id: 'Banking', version: '1.0', dependencies: ['SimpleNetworkEvents'] });
  mod('Shops', { id: 'Shops', dependencies: ['SimpleNetworkEvents', 'Banking'] });
  mod('FrankyModMenu', { id: 'FrankyModMenu', url: 'https://evil.example/x' }, false);
  mkdirSync(join(game, 'Mods', 'Blueprints')); // a data folder, not a mod
  writeFileSync(join(game, 'Mods', '0'), 'x');
  writeFileSync(
    join(game, '_RedLoader', 'Latest.log'),
    "[18:02:58.536] System.Reflection.ReflectionTypeLoadException: Unable to load one or more of the requested types.\nCould not load file or assembly 'SimpleNetworkEvents, Version=1.0.0.0, Culture=neutral, PublicKeyToken=null'. The system cannot find the file specified.\n",
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('Sons of the Forest (RedLoader)', () => {
  it('reads manifests safely: names fall back to the id, only known web pages are kept', () => {
    expect(parseManifest('not json', 'Thing')).toMatchObject({ id: 'Thing', name: 'Thing' });
    expect(
      parseManifest('\uFEFF{"id":"X","name":"Nice X","url":"javascript:alert(1)"}', 'f'),
    ).toMatchObject({ id: 'X', name: 'Nice X', url: '' });
    expect(
      parseRedLoaderLog(
        "Could not load file or assembly 'A, V=1'\nCould not load file or assembly 'A, V=1'",
      ),
    ).toEqual(['A']);
  });

  it('sees the owner’s situation: mods with descriptions, the missing SimpleNetworkEvents, a leftover folder', async () => {
    const s = await make().status();
    expect(s.found && s.loader && s.canWrite).toBe(true);
    expect(s.mods.map((m) => m.id)).toEqual(['AllowBuildInCaves', 'Banking', 'Shops']);
    expect(s.mods[0]?.description).toMatch(/building in caves/);
    expect(s.missing).toEqual([{ id: 'SimpleNetworkEvents', by: ['Banking', 'Shops'] }]);
    expect(s.leftovers).toEqual(['FrankyModMenu']);
    const issues = sotfIssues(s);
    expect(issues[0]).toMatchObject({ level: 'problem', find: 'SimpleNetworkEvents' });
    expect(issues[0]?.text).toMatch(/Banking and Shops need “SimpleNetworkEvents”/);
  });

  it('switches a mod off by moving it (never deleting), warns who needed it, and back on', async () => {
    const sotf = make();
    const off = await sotf.toggle('Banking', false);
    expect(off.ok).toBe(true);
    expect(off.message).toMatch(/Shops needed it/);
    expect(existsSync(join(game, SOTF_OFF_DIR, 'Banking.dll'))).toBe(true);
    expect(existsSync(join(game, SOTF_OFF_DIR, 'Banking', 'manifest.json'))).toBe(true);
    expect(existsSync(join(game, 'Mods', 'Banking.dll'))).toBe(false);
    const s = await sotf.status();
    expect(s.mods.find((m) => m.id === 'Banking')?.on).toBe(false);
    // Shops is still on and now misses Banking too.
    expect(s.missing.find((m) => m.id === 'Banking')?.by).toEqual(['Shops']);
    expect((await sotf.toggle('Banking', true)).ok).toBe(true);
    expect(existsSync(join(game, 'Mods', 'Banking.dll'))).toBe(true);
  });

  it('won’t move anything while the game runs, or over a file that’s already there', async () => {
    running = true;
    expect((await make().toggle('Banking', false)).message).toMatch(/Close Sons of the Forest/);
    running = false;
    mkdirSync(join(game, SOTF_OFF_DIR));
    writeFileSync(join(game, SOTF_OFF_DIR, 'Banking.dll'), 'older copy');
    const r = await make().toggle('Banking', false);
    expect(r.ok).toBe(false);
    expect(existsSync(join(game, 'Mods', 'Banking.dll'))).toBe(true);
  });

  it('finds a missing mod on Nexus, and opens only safe mod pages', async () => {
    const sotf = make();
    sotf.find('SimpleNetworkEvents');
    expect(opened[0]).toBe(
      'https://www.nexusmods.com/games/sonsoftheforest/mods?keyword=SimpleNetworkEvents',
    );
    expect((await sotf.openPage('AllowBuildInCaves')).ok).toBe(true);
    expect(opened[1]).toMatch(/^https:\/\/github\.com\//);
  });

  it('dependents and missing ignore switched-off mods and the game’s own assemblies', () => {
    const base = {
      name: '',
      author: '',
      version: '',
      description: '',
      type: 'Mod',
      url: '',
      hasDll: true,
    };
    const mods = [
      { ...base, id: 'Lib', name: 'Lib', file: 'Lib', dependencies: [], on: true },
      { ...base, id: 'A', name: 'A', file: 'A', dependencies: ['Lib'], on: true },
      { ...base, id: 'B', name: 'B', file: 'B', dependencies: ['Gone'], on: false },
    ];
    expect(dependentsOf(mods, 'lib')).toEqual(['A']);
    expect(missingDependencies(mods, ['System.Runtime', 'UnityEngine.Core'])).toEqual([]);
  });
});
