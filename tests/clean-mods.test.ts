import { describe, expect, it } from 'vitest';
import { classify, isCleanSupported, isMovable } from '@shared/clean-mods';

const k = (g: string, p: string, rec: string[] = []) => classify(g, p, new Set(rec)).kind;

describe('Clean Mods sorting', () => {
  it('Cyberpunk: mod folders are mods, the game and saves are protected', () => {
    const g = 'Cyberpunk 2077';
    expect(k(g, 'archive/pc/mod/Cool.archive')).toBe('mod');
    expect(k(g, 'bin/x64/plugins/cyber_engine_tweaks.asi')).toBe('mod');
    expect(k(g, 'red4ext/plugins/x/x.dll')).toBe('mod');
    expect(k(g, 'r6/scripts/mod.reds')).toBe('likely');
    expect(k(g, 'bin\\x64\\version.dll')).toBe('likely');
    expect(k(g, 'archive/pc/content/basegame_1.archive')).toBe('game');
    expect(k(g, 'bin/x64/Cyberpunk2077.exe')).toBe('game');
    expect(k(g, 'saves/slot1/x.dat')).toBe('yours');
    expect(k(g, 'readme.txt')).toBe('unknown');
  });

  it('Skyrim: base masters and Creation Club stay game files, other plugins and loose files are mods', () => {
    const g = 'The Elder Scrolls V: Skyrim Special Edition';
    expect(k(g, 'Data/Skyrim.esm')).toBe('game');
    expect(k(g, 'Data/ccBGSSSE001-Fish.esm')).toBe('game');
    expect(k(g, 'Data/Skyrim - Textures0.bsa')).toBe('game');
    expect(k(g, 'Data/Video/intro.bik')).toBe('game');
    expect(k(g, 'Data/SkyUI_SE.esp')).toBe('likely');
    expect(k(g, 'Data/SKSE/Plugins/x.dll')).toBe('mod');
    expect(k(g, 'skse64_loader.exe')).toBe('mod');
    expect(k(g, 'SkyrimSE.exe')).toBe('game');
    expect(k(g, 'Data/textures/foo.dds')).toBe('likely');
    expect(k(g, 'Data/Mystery.bin')).toBe('unknown');
  });

  it('Red Dead and Sons of the Forest', () => {
    expect(k('Red Dead Redemption 2', 'ScriptHookRDR2.dll')).toBe('mod');
    expect(k('Red Dead Redemption 2', 'x64/audio/foo.rpf')).toBe('game');
    expect(k('Red Dead Redemption 2', 'RDR2.exe')).toBe('game');
    expect(k('Sons Of The Forest', 'Mods/Cool.dll')).toBe('mod');
    expect(k('Sons Of The Forest', '_RedLoader/x')).toBe('mod');
    expect(k('Sons Of The Forest', 'SonsOfTheForest.exe')).toBe('game');
  });

  it('files Alton installed are mods; saves are never moved even if recorded', () => {
    expect(k('Raft', 'Mods/x.dll', ['mods/x.dll'])).toBe('mod');
    expect(k('Raft', 'saves/x.sav', ['saves/x.sav'])).toBe('yours');
    expect(k('Raft', 'something.dll')).toBe('unknown');
  });

  it('only mods and likely mods can be moved, and only known games are supported', () => {
    expect(['mod', 'likely', 'unknown', 'game', 'yours'].map((x) => isMovable(x as never))).toEqual(
      [true, true, false, false, false],
    );
    expect(isCleanSupported('Cyberpunk 2077')).toBe(true);
    expect(isCleanSupported('Raft')).toBe(false);
  });
});
