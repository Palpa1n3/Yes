import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CleanMods } from '../../src/main/services/clean-mods';

let root = '';
let game = '';
let home = '';
let t = 1_700_000_000_000;
let running: boolean | null = false;
const put = (rel: string, body = 'x'): void => {
  const f = join(game, ...rel.split('/'));
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, body);
};
const make = (recorded: string[] = []): CleanMods =>
  new CleanMods({
    home,
    game: (k) => (k === 'steam:1' ? { key: k, name: 'Cyberpunk 2077', dir: game } : undefined),
    recorded: () => recorded,
    running: async () => running,
    now: () => t,
  });

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'alton-clean-'));
  game = join(root, 'game');
  home = join(root, 'home');
  mkdirSync(game, { recursive: true });
  running = false;
  put('bin/x64/Cyberpunk2077.exe', 'EXE');
  put('archive/pc/content/basegame.archive', 'BASE');
  put('archive/pc/mod/Cool.archive', 'COOL');
  put('bin/x64/plugins/cet.asi', 'CET');
  put('r6/scripts/m.reds', 'REDS');
  put('saves/slot1/a.dat', 'SAVE');
  put('notes.txt', 'MINE');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('Clean Mods service', () => {
  it('scans and sorts, leaving unknown, game and your files protected', async () => {
    const s = await make().scan('steam:1');
    expect(s.ok).toBe(true);
    const by = Object.fromEntries(s.files.map((f) => [f.path, f.kind]));
    expect(by['archive/pc/mod/Cool.archive']).toBe('mod');
    expect(by['r6/scripts/m.reds']).toBe('likely');
    expect(by['bin/x64/Cyberpunk2077.exe']).toBe('game');
    expect(by['saves/slot1/a.dat']).toBe('yours');
    expect(by['notes.txt']).toBe('unknown');
    expect(s.counts).toMatchObject({ mod: 2, likely: 1, game: 2, yours: 1, unknown: 1 });
  });

  it('won’t scan a game it doesn’t know', async () => {
    const c = new CleanMods({
      home,
      game: () => ({ key: 'x', name: 'Raft', dir: game }),
      recorded: () => [],
      running: async () => false,
    });
    const s = await c.scan('x');
    expect(s.ok).toBe(false);
    expect(s.message).toMatch(/won’t guess/);
  });

  it('refuses protected, missing and outside paths, and moves nothing', async () => {
    const c = make();
    for (const bad of [
      'bin/x64/Cyberpunk2077.exe',
      'notes.txt',
      'saves/slot1/a.dat',
      '../outside.txt',
      'archive/pc/mod/missing.archive',
      'C:/Windows/x.dll',
    ]) {
      const r = await c.prepare('steam:1', ['archive/pc/mod/Cool.archive', bad]);
      expect(r.ok, bad).toBe(false);
    }
    expect(existsSync(join(game, 'archive/pc/mod/Cool.archive'))).toBe(true);
  });

  it('needs the game closed, then both confirmations, then moves to quarantine (not deleted)', async () => {
    const c = make();
    running = true;
    expect((await c.prepare('steam:1', ['archive/pc/mod/Cool.archive'])).message).toMatch(
      /is running/,
    );
    running = null;
    expect((await c.prepare('steam:1', ['archive/pc/mod/Cool.archive'])).message).toMatch(
      /couldn’t check/,
    );
    running = false;
    const p = await c.prepare('steam:1', ['archive/pc/mod/Cool.archive', 'r6/scripts/m.reds']);
    expect(p.ok).toBe(true);
    expect(existsSync(join(game, 'archive/pc/mod/Cool.archive'))).toBe(true); // nothing moved yet
    // The wrong name, or a wrong token, moves nothing.
    expect((await c.quarantine(p.token, 'Cyberpunk')).ok).toBe(false);
    expect((await c.quarantine('nope', 'Cyberpunk 2077')).ok).toBe(false);
    expect(existsSync(join(game, 'archive/pc/mod/Cool.archive'))).toBe(true);
    // The name is typed (any case); the token is for one go only.
    const p2 = await c.prepare('steam:1', ['archive/pc/mod/Cool.archive', 'r6/scripts/m.reds']);
    const q = await c.quarantine(p2.token, '  cyberpunk 2077 ');
    expect(q.ok).toBe(true);
    expect(q.batch?.files).toHaveLength(2);
    expect(existsSync(join(game, 'archive/pc/mod/Cool.archive'))).toBe(false);
    const kept = join(
      home,
      'clean-mods',
      q.batch?.id ?? '',
      'files',
      'archive/pc/mod/Cool.archive',
    );
    expect(readFileSync(kept, 'utf8')).toBe('COOL');
    expect((await c.quarantine(p2.token, 'Cyberpunk 2077')).ok).toBe(false);
    // Protected files untouched.
    expect(readFileSync(join(game, 'notes.txt'), 'utf8')).toBe('MINE');
    expect(c.history().map((b) => b.files.length)).toEqual([2]);
  });

  it('a prepared batch expires after five minutes', async () => {
    const c = make();
    const p = await c.prepare('steam:1', ['archive/pc/mod/Cool.archive']);
    t += 6 * 60_000;
    expect((await c.quarantine(p.token, 'Cyberpunk 2077')).ok).toBe(false);
    expect(existsSync(join(game, 'archive/pc/mod/Cool.archive'))).toBe(true);
  });

  it('puts files back, and never overwrites something that is there now', async () => {
    const c = make();
    const p = await c.prepare('steam:1', ['archive/pc/mod/Cool.archive', 'r6/scripts/m.reds']);
    const q = await c.quarantine(p.token, 'Cyberpunk 2077');
    put('r6/scripts/m.reds', 'NEWER');
    const r = await c.restore(q.batch?.id);
    expect(r.ok).toBe(true);
    expect(r.message).toMatch(/1 stayed in quarantine/);
    expect(readFileSync(join(game, 'archive/pc/mod/Cool.archive'), 'utf8')).toBe('COOL');
    expect(readFileSync(join(game, 'r6/scripts/m.reds'), 'utf8')).toBe('NEWER');
    expect(c.history()[0]?.restoredAt).toBeTruthy();
    expect(c.history()[0]?.notRestored).toEqual(['r6/scripts/m.reds']);
    running = true;
    expect((await c.restore(q.batch?.id)).message).toMatch(/is running/);
  });

  it('treats files Alton installed as mods', async () => {
    const abs = join(game, 'notes.txt');
    const s = await make([abs]).scan('steam:1');
    expect(s.files.find((f) => f.path === 'notes.txt')?.kind).toBe('mod');
  });
});
