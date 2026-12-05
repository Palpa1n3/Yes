// @vitest-environment node
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planSotfInstall } from '@shared/sotf';
import type { ModHit } from '@shared/rdr2-install';

vi.mock('electron', () => ({
  app: { getPath: () => tmpdir(), getVersion: () => '0.0.0' },
  safeStorage: {
    isAsyncEncryptionAvailable: async () => false,
    isEncryptionAvailable: () => false,
  },
}));

const TAR = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
const canRun = process.platform === 'win32' && existsSync(TAR);

let root: string;
let game: string;
let home: string;
let downloads: string;
let running = false;
const opened: string[] = [];
const hit = (modId: number, name: string, version: string): ModHit => ({
  source: 'nexus',
  modId,
  name,
  version,
  endorsements: 10,
  summary: '',
  author: '',
});

function zip(name: string, files: Record<string, string>, dir = root): string {
  const src = join(root, `src-${name}`);
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(join(src, p, '..'), { recursive: true });
    writeFileSync(join(src, p), body);
  }
  const out = join(dir, name);
  execFileSync(TAR, ['-a', '-cf', out, '-C', src, '.']);
  return out;
}

const make = async (md5Mod: number | null = null) => {
  const { SotfMods } = await import('../../src/main/services/sotf-mods');
  const { SotfInstaller } = await import('../../src/main/services/sotf-installer');
  const mods = new SotfMods({
    candidates: async () => [{ dir: game, store: 'steam' }],
    log: () => undefined,
    openExternal: () => undefined,
    running: async () => running,
  });
  return new SotfInstaller({
    status: () => mods.status(),
    log: () => undefined,
    openExternal: (u) => opened.push(u),
    home,
    downloads,
    tar: TAR,
    pollMs: 20,
    premium: async () => false,
    md5Lookup: async () => (md5Mod ? { modId: md5Mod, name: `Mod ${md5Mod}`, version: '1' } : null),
    search: async (q) =>
      q.id === 388 || /tooltips/i.test(q.name ?? '')
        ? [hit(388, 'Better Tooltips for RedLoader', '1.0.3')]
        : q.id === 357
          ? [hit(357, 'Admin Menu', '8')]
          : [],
  });
};

beforeEach(() => {
  running = false;
  opened.length = 0;
  root = mkdtempSync(join(tmpdir(), 'sotfi-'));
  game = join(root, 'Sons Of The Forest');
  home = join(root, 'home');
  downloads = join(root, 'Downloads');
  mkdirSync(join(game, 'Mods', 'Banking'), { recursive: true });
  mkdirSync(join(game, '_RedLoader'));
  mkdirSync(home);
  mkdirSync(downloads);
  writeFileSync(join(game, 'SonsOfTheForest.exe'), 'x');
  writeFileSync(join(game, 'version.dll'), 'x');
  writeFileSync(join(game, 'Mods', 'Banking.dll'), 'old');
  writeFileSync(join(game, 'Mods', 'Banking', 'config.json'), 'my settings');
  writeFileSync(
    join(game, 'Mods', 'Banking', 'manifest.json'),
    JSON.stringify({ id: 'Banking', version: '1.0', dependencies: ['SimpleNetworkEvents'] }),
  );
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('planning a Sons of the Forest archive', () => {
  it('handles Mods/ inside, the mod at the root, and one wrapper folder', () => {
    expect(
      planSotfInstall(['Mods/A.dll', 'Mods/A/manifest.json', 'readme.txt'], 'a.zip'),
    ).toMatchObject({
      ids: ['A'],
      placements: [
        { from: 'Mods/A.dll', to: 'Mods/A.dll' },
        { from: 'Mods/A/manifest.json', to: 'Mods/A/manifest.json' },
      ],
      skipped: [{ path: 'readme.txt', why: 'a readme' }],
    });
    expect(
      planSotfInstall(['B.dll', 'B/manifest.json'], 'b.zip').placements.map((p) => p.to),
    ).toEqual(['Mods/B.dll', 'Mods/B/manifest.json']);
    expect(
      planSotfInstall(['C v2/C.dll', 'C v2/C/x.png'], 'c.zip').placements.map((p) => p.to),
    ).toEqual(['Mods/C.dll', 'Mods/C/x.png']);
  });

  it('refuses the loader itself, unsafe paths, and archives with no mod file', () => {
    expect(planSotfInstall(['version.dll', '_RedLoader/x.dll'], 'r.zip').problem).toMatch(
      /RedLoader itself/,
    );
    expect(planSotfInstall(['../evil.dll'], 'e.zip').problem).toMatch(/unsafe path/);
    expect(planSotfInstall(['textures/a.png'], 't.zip').problem).toMatch(/no mod file/);
  });
});

describe.skipIf(!canRun)('installing Sons of the Forest mods', () => {
  it('a list: knows what’s installed, finds Nexus ones, sends the rest to sotf-mods.com', async () => {
    const inst = await make();
    const v = await inst.find(
      'Banking\nBetter Tooltips https://www.nexusmods.com/sonsoftheforest/mods/388\nSimpleNetworkEvents https://sotf-mods.com/mods/smokyace/simplenetworkevents\nNoSuchThing',
    );
    const st = (t: string) => v.items.find((i) => i.text === t);
    expect(st('Banking')?.state).toBe('have');
    expect(st('Better Tooltips')).toMatchObject({ state: 'found', match: { modId: 388 } });
    expect(st('SimpleNetworkEvents')).toMatchObject({
      state: 'by-hand',
      link: 'https://sotf-mods.com/mods/smokyace/simplenetworkevents',
    });
    expect(st('NoSuchThing')).toMatchObject({ state: 'by-hand' });
    expect(st('NoSuchThing')?.link).toMatch(/^https:\/\/sotf-mods\.com\/search\?q=NoSuchThing/);
  });

  it('by hand: opens the page, picks up the download, previews it, installs after the yes', async () => {
    const inst = await make();
    await inst.find('SimpleNetworkEvents https://sotf-mods.com/mods/smokyace/simplenetworkevents');
    inst.start();
    await vi.waitFor(() => expect(opened).toHaveLength(1));
    const z = zip(
      'SimpleNetworkEvents.zip',
      {
        'SimpleNetworkEvents.dll': 'sne',
        'SimpleNetworkEvents/manifest.json': JSON.stringify({
          id: 'SimpleNetworkEvents',
          name: 'Simple Network Events',
          version: '1.2',
          type: 'Library',
        }),
      },
      downloads,
    );
    utimesSync(z, new Date(), new Date());
    await vi.waitFor(() => expect(inst.view().items[0]?.state).toBe('ready'), { timeout: 8000 });
    const it0 = inst.view().items[0];
    expect(it0?.preview?.name).toBe('Simple Network Events');
    expect(it0?.preview?.files.slice().sort()).toEqual([
      'Mods/SimpleNetworkEvents.dll',
      'Mods/SimpleNetworkEvents/manifest.json',
    ]);
    expect(it0?.preview?.source).toMatch(/downloaded this yourself from sotf-mods\.com/);
    expect(existsSync(join(game, 'Mods', 'SimpleNetworkEvents.dll'))).toBe(false); // not yet
    const r = await inst.installAll();
    expect(r.result.ok).toBe(true);
    expect(readFileSync(join(game, 'Mods', 'SimpleNetworkEvents.dll'), 'utf8')).toBe('sne');
  });

  it('an update backs up the old version and keeps the mod’s own settings', async () => {
    const inst = await make();
    const r = await inst.prepare(
      zip('Banking-2.zip', {
        'Mods/Banking.dll': 'new',
        'Mods/Banking/manifest.json': JSON.stringify({
          id: 'Banking',
          version: '2.0',
          dependencies: ['SimpleNetworkEvents'],
        }),
      }),
      { source: 'test' },
    );
    expect(r.preview?.replaces.slice().sort()).toEqual([
      'Mods/Banking.dll',
      'Mods/Banking/manifest.json',
    ]);
    expect(r.preview?.missing[0]).toMatch(/Needs “SimpleNetworkEvents”/);
    expect((await inst.install(r.preview?.id ?? '')).ok).toBe(true);
    expect(readFileSync(join(game, 'Mods', 'Banking.dll'), 'utf8')).toBe('new');
    expect(readFileSync(join(game, 'Mods', 'Banking', 'config.json'), 'utf8')).toBe('my settings');
    const [backup] = readdirSync(join(home, 'sotf-backups'));
    expect(readFileSync(join(home, 'sotf-backups', backup ?? '', 'Banking.dll'), 'utf8')).toBe(
      'old',
    );
  });

  it('won’t install while the game runs, or a Nexus download that isn’t that mod', async () => {
    const inst = await make(999);
    const z = zip('Thing-388-1-0-3-1700000000.zip', { 'Thing.dll': 'x' });
    const bad = await inst.prepare(z, { origin: { modId: 388 }, expectModId: 388 });
    expect(bad.result.message).toMatch(/isn’t the file from that Nexus mod/);
    const ok = await (await make()).prepare(z, { source: 'test' });
    running = true;
    expect((await inst.install(ok.preview?.id ?? '')).ok).toBe(false);
  });

  it('the loader’s own archive is refused before anything is written', async () => {
    const inst = await make();
    const r = await inst.prepare(
      zip('RedLoader.zip', { 'version.dll': 'x', '_RedLoader/a.dll': 'x' }),
      { source: 't' },
    );
    expect(r.result.ok).toBe(false);
    expect(r.result.message).toMatch(/RedLoader itself/);
  });
});
