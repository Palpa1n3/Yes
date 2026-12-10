// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Rdr2Status } from '@shared/rdr2';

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
let running = false;
const status = async (): Promise<Rdr2Status> => ({
  found: true,
  dir: game,
  store: 'rockstar',
  running,
  scriptHook: true,
  asiLoader: true,
  lml: true,
  scriptHookOutdated: false,
  onlineReady: false,
  writable: true,
  mods: [],
});

/** Make a .zip from a folder of files using Windows' own tar. */
function zip(name: string, files: Record<string, string>): string {
  const src = join(root, `src-${name}`);
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(join(src, p, '..'), { recursive: true });
    writeFileSync(join(src, p), body);
  }
  const out = join(root, name);
  execFileSync(TAR, ['-a', '-cf', out, '-C', src, '.']);
  return out;
}

const make = async () => {
  const { Rdr2Installer } = await import('../../src/main/services/rdr2-installer');
  return new Rdr2Installer({
    status,
    log: () => undefined,
    openExternal: () => undefined,
    home,
    tar: TAR,
  });
};

beforeEach(() => {
  running = false;
  root = mkdtempSync(join(tmpdir(), 'rdr2i-'));
  game = join(root, 'game');
  home = join(root, 'home');
  mkdirSync(game, { recursive: true });
  mkdirSync(home, { recursive: true });
  writeFileSync(join(game, 'RDR2.exe'), 'game');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe.runIf(canRun)('RDR2 installer', () => {
  it('unpacks and plans without touching the game, then installs only on Install', async () => {
    const a = zip('Trainer-5-1-1700000000.zip', {
      'Trainer/Trainer.asi': 'asi',
      'Trainer/TrainerFiles/config.ini': 'cfg',
      'Trainer/readme.txt': 'Press F5 to open the trainer.',
      'Trainer/Setup.exe': 'MZ',
    });
    const inst = await make();
    const r = await inst.prepare(a);
    expect(r.result.ok).toBe(true);
    expect(r.preview?.files.sort()).toEqual(['Trainer.asi', 'TrainerFiles/config.ini']);
    expect(r.preview?.hints).toEqual(['Press F5 to open the trainer.']);
    expect(r.preview?.skipped.some((s) => /Setup\.exe/.test(s.path))).toBe(true);
    expect(existsSync(join(game, 'Trainer.asi'))).toBe(false); // nothing yet

    const done = await inst.install(r.preview?.id ?? '');
    expect(done.ok).toBe(true);
    expect(readFileSync(join(game, 'Trainer.asi'), 'utf8')).toBe('asi');
    expect(existsSync(join(game, 'Setup.exe'))).toBe(false);
    expect(inst.installed().map((m) => m.name)).toEqual(['Trainer']);
  });

  it('keeps a file it replaces, and taking the mod out puts it back (nothing deleted)', async () => {
    writeFileSync(join(game, 'Trainer.asi'), 'mine');
    const inst = await make();
    const r = await inst.prepare(zip('Trainer.zip', { 'Trainer.asi': 'new' }));
    expect(r.preview?.replaces).toEqual(['Trainer.asi']);
    expect(r.preview?.owners).toEqual({});
    expect((await inst.install(r.preview?.id ?? '')).ok).toBe(true);
    const again = await inst.prepare(zip('Trainer2.zip', { 'Trainer.asi': 'newer' }));
    expect(again.preview?.owners).toEqual({ 'Trainer.asi': 'Trainer' });
    expect(readFileSync(join(game, 'Trainer.asi'), 'utf8')).toBe('new');

    expect((await inst.remove('Trainer')).ok).toBe(true);
    expect(readFileSync(join(game, 'Trainer.asi'), 'utf8')).toBe('mine');
    expect(inst.installed()).toEqual([]);
  });

  it('LML mods land in lml/<mod>; nothing happens while the game runs', async () => {
    const inst = await make();
    const r = await inst.prepare(
      zip('Horses.zip', {
        'Better Horses/install.xml': '<Name>Better Horses</Name>',
        'Better Horses/stream/h.ytd': 'x',
      }),
    );
    running = true;
    expect((await inst.install(r.preview?.id ?? '')).ok).toBe(false);
    running = false;
    expect((await inst.install(r.preview?.id ?? '')).ok).toBe(true);
    expect(existsSync(join(game, 'lml', 'Better Horses', 'stream', 'h.ytd'))).toBe(true);
  });

  it('hands back mods it can’t place, and cancelling clears its staging', async () => {
    const inst = await make();
    const r = await inst.prepare(zip('Pack.zip', { 'update.rpf': 'x' }));
    expect(r.result.ok).toBe(false);
    expect(r.preview?.problem).toMatch(/OpenIV/);
    inst.cancel(r.preview?.id ?? '');
    expect(existsSync(join(home, 'rdr2-staging', r.preview?.id ?? 'x'))).toBe(false);
  });
});

describe.runIf(canRun)('RDR2 installer without folder permission', () => {
  it('still gets and plans a mod, but won’t install it', async () => {
    const { Rdr2Installer } = await import('../../src/main/services/rdr2-installer');
    const inst = new Rdr2Installer({
      status: async () => ({ ...(await status()), writable: false }),
      log: () => undefined,
      openExternal: () => undefined,
      home,
      tar: TAR,
    });
    const r = await inst.prepare(zip('Mod.zip', { 'Mod.asi': 'x' }));
    expect(r.result.ok).toBe(true);
    const done = await inst.install(r.preview?.id ?? '');
    expect(done.ok).toBe(false);
    expect(done.message).toMatch(/Let Alton manage mods here/);
  });
});
