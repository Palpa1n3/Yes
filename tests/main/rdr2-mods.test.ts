import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Rdr2Mods } from '../../src/main/services/rdr2-mods';
import { DISABLED_DIR, parseInstallXml, rdr2Warnings } from '@shared/rdr2';

let dir: string;
let running = false;
const mods = () =>
  new Rdr2Mods({
    candidates: async () => [
      { dir: join(dir, 'nope'), store: 'steam' },
      { dir, store: 'rockstar' },
    ],
    running: async () => running,
    log: () => undefined,
  });

beforeEach(() => {
  running = false;
  dir = mkdtempSync(join(tmpdir(), 'rdr2-'));
  for (const f of [
    'RDR2.exe',
    'ScriptHookRDR2.dll',
    'dinput8.dll',
    'vfs.asi',
    'NativeTrainer.asi',
    'bink2w64.dll',
  ])
    writeFileSync(join(dir, f), f);
  mkdirSync(join(dir, 'lml', 'Better Horses'), { recursive: true });
  writeFileSync(
    join(dir, 'lml', 'Better Horses', 'install.xml'),
    '<Package><Name>Better Horses &amp; Saddles</Name><Author>Someone</Author><Version>1.2</Version></Package>',
  );
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('RDR2 mods', () => {
  it('finds the game and reads its loaders, scripts and LML mods (and ignores game files)', async () => {
    const s = await mods().status();
    expect(s.found).toBe(true);
    expect(s.store).toBe('rockstar');
    expect([s.scriptHook, s.asiLoader, s.lml]).toEqual([true, true, true]);
    expect(s.mods.map((m) => m.id).sort()).toEqual(
      [
        'asi:NativeTrainer.asi',
        'core:dinput8.dll',
        'core:scripthookrdr2.dll',
        'core:vfs.asi',
        'lml:Better Horses',
      ].sort(),
    );
    expect(s.mods.find((m) => m.kind === 'lml')).toMatchObject({
      name: 'Better Horses & Saddles',
      author: 'Someone',
      version: '1.2',
    });
    expect(rdr2Warnings(s).some((w) => /Red Dead Online/.test(w))).toBe(true);
  });

  it('switches a mod off and on by moving it, never deleting', async () => {
    expect((await mods().toggle('asi:NativeTrainer.asi', false)).ok).toBe(true);
    expect(existsSync(join(dir, 'NativeTrainer.asi'))).toBe(false);
    expect(existsSync(join(dir, DISABLED_DIR, 'NativeTrainer.asi'))).toBe(true);
    expect((await mods().toggle('lml:Better Horses', false)).ok).toBe(true);
    expect(existsSync(join(dir, DISABLED_DIR, 'lml', 'Better Horses', 'install.xml'))).toBe(true);
    expect((await mods().toggle('asi:NativeTrainer.asi', true)).ok).toBe(true);
    expect(existsSync(join(dir, 'NativeTrainer.asi'))).toBe(true);
  });

  it('never overwrites: if the same file is already where it would go, both are left alone', async () => {
    mkdirSync(join(dir, DISABLED_DIR));
    writeFileSync(join(dir, DISABLED_DIR, 'NativeTrainer.asi'), 'older copy');
    const r = await mods().toggle('asi:NativeTrainer.asi', false);
    expect(r.ok).toBe(false);
    expect(existsSync(join(dir, 'NativeTrainer.asi'))).toBe(true);
  });

  it('won’t touch anything while the game is running', async () => {
    running = true;
    expect((await mods().toggle('asi:NativeTrainer.asi', false)).ok).toBe(false);
    expect((await mods().readyForOnline()).ok).toBe(false);
    expect(existsSync(join(dir, 'NativeTrainer.asi'))).toBe(true);
  });

  it('Ready for Online moves every loader and script out; Mods back on restores exactly those', async () => {
    const before = readdirSync(dir).sort();
    const r = await mods().readyForOnline();
    expect(r.ok).toBe(true);
    const s = await mods().status();
    expect(s.onlineReady).toBe(true);
    expect([s.scriptHook, s.asiLoader, s.lml]).toEqual([false, false, false]);
    expect(existsSync(join(dir, 'bink2w64.dll'))).toBe(true); // game files stay
    expect(rdr2Warnings(s).some((w) => /Red Dead Online/.test(w))).toBe(false);
    // Switching single mods is blocked until mods are back on.
    expect((await mods().toggle('asi:NativeTrainer.asi', true)).ok).toBe(false);

    expect((await mods().modsBackOn()).ok).toBe(true);
    expect(
      readdirSync(dir)
        .filter((f) => f !== DISABLED_DIR)
        .sort(),
    ).toEqual(before);
    expect((await mods().status()).onlineReady).toBe(false);
  });

  it('reads install.xml safely and reports a missing game', async () => {
    expect(parseInstallXml('<x/>')).toEqual({});
    const none = new Rdr2Mods({
      candidates: async () => [],
      running: async () => false,
      log: () => undefined,
    });
    expect((await none.status()).found).toBe(false);
    expect((await none.readyForOnline()).ok).toBe(false);
  });
});

describe('RDR2 with newer Lenny’s Mod Loader', () => {
  it('counts version.dll next to an lml folder as LML, and labels lml/stream', async () => {
    rmSync(join(dir, 'vfs.asi'));
    writeFileSync(join(dir, 'version.dll'), 'lml');
    mkdirSync(join(dir, 'lml', 'stream'));
    const s = await mods().status();
    expect(s.lml).toBe(true);
    expect(s.mods.find((m) => m.file === 'stream')?.about).toMatch(/Loose files/);
  });
});
