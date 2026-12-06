import { describe, expect, it } from 'vitest';
import { noPaths, phonePlan, shortFile } from '@shared/phone-mods';
import type { ModInstallPlan } from '@shared/mod-install';

const plan = (over: Partial<ModInstallPlan> = {}): ModInstallPlan => ({
  id: 'p1',
  downloadId: 'd1',
  gameName: 'Cyberpunk 2077',
  route: 'folder',
  name: 'Cool Mod',
  where: 'C:\\Games\\Cyberpunk 2077\\archive\\pc\\mod',
  why: 'These folders are already in the game: archive, r6',
  files: ['archive/pc/mod/a.archive', 'r6/scripts/b.reds'],
  replaces: ['C:\\Games\\Cyberpunk 2077\\r6\\scripts\\b.reds'],
  same: [],
  skipped: [{ path: 'setup.exe', why: 'Programs are never copied' }],
  missing: [],
  hints: ['Put it in C:\\Games\\Cyberpunk 2077\\mods if it fails'],
  source: 'Nexus, MD5 matched',
  undo: 'Take it out in Installed mods (C:\\Games\\x)',
  ...over,
});

describe('plan as the phone sees it', () => {
  it('never lets a folder path through', () => {
    const p = phonePlan(plan());
    const all = JSON.stringify(p);
    expect(all).not.toMatch(/C:\\|C:\//);
    expect(p.replaceNames[0]).toBe(
      'Cyberpunk 2077/r6/scripts/b.reds'.split('/').slice(-3).join('/'),
    );
    expect(p.hints[0]).toBe('Put it in … if it fails');
    expect(p.ready).toBe(true);
    expect(p.files).toBe(2);
  });
  it('is not ready when it needs a folder, a profile choice or has a problem', () => {
    expect(phonePlan(plan({ needsFolder: true })).blocked).toMatch(/PC first/);
    expect(phonePlan(plan({ choices: [{ id: 'a', label: 'A' }] })).blocked).toMatch(/profile/);
    expect(phonePlan(plan({ choices: [{ id: 'a', label: 'A' }], chosen: 'a' })).ready).toBe(true);
    expect(phonePlan(plan({ problem: 'Close the game first (C:\\g)' })).blocked).toBe(
      'Close the game first (…)',
    );
    expect(phonePlan(plan({ route: 'vortex' })).ready).toBe(false);
  });
  it('keeps long lists short', () => {
    const p = phonePlan(plan({ files: Array.from({ length: 300 }, (_, i) => `f${i}.dll`) }));
    expect(p.files).toBe(300);
    expect(p.fileNames).toHaveLength(25);
  });
  it('shortens file names and text', () => {
    expect(shortFile('D:\\a\\b\\c\\d.txt')).toBe('b/c/d.txt');
    expect(noPaths('see \\\\server\\share\\x now')).toBe('see … now');
  });
});
