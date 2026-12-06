// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { mkdtempSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { duckTarget, isDuckGame, shouldRestore } from '@shared/game-mix';
import { MusicDuck, type DuckSettings } from '../../src/main/services/music-duck';

describe('game mix rules', () => {
  it('matches the game however it is spelled', () => {
    expect(isDuckGame('DeadByDaylight-Win64-Shipping', ['Dead by Daylight'])).toBe(true);
    expect(isDuckGame('DeadByDaylight-Win64-Shipping', ['DeadByDaylight'])).toBe(true);
    expect(isDuckGame('chrome', ['DeadByDaylight'])).toBe(false);
    expect(isDuckGame('chrome', ['ch'])).toBe(false); // too short to be a game name
  });
  it('keeps a share of the volume, never louder and never fully off', () => {
    expect(duckTarget(1, 40)).toBe(0.4);
    expect(duckTarget(0.5, 40)).toBe(0.2);
    expect(duckTarget(0.1, 10)).toBe(0.02);
    expect(duckTarget(1, 500)).toBe(0.9); // the slider's top is 90%
    expect(duckTarget(1, 0)).toBe(0.1);
  });
  it('puts the volume back only if you left it alone', () => {
    expect(shouldRestore(0.4, 0.4)).toBe(true);
    expect(shouldRestore(0.7, 0.4)).toBe(false);
  });
});

function setup(initial: number | null = 1) {
  const dir = mkdtempSync(join(tmpdir(), 'duck-'));
  const file = join(dir, 'duck.json');
  const vol: { spotify: number | null } = { spotify: initial };
  const procs: { list: Array<{ name: string }> | null } = { list: [] };
  const settings: DuckSettings = {
    enabled: true,
    level: 40,
    games: ['DeadByDaylight'],
    apps: ['Spotify'],
  };
  const make = () =>
    new MusicDuck({
      file,
      settings: () => settings,
      listProcesses: async () => procs.list,
      getVolume: async () => vol.spotify,
      setVolume: async (_a, v) => {
        vol.spotify = v;
        return true;
      },
    });
  return { duck: make(), make, vol, procs, settings, file };
}

describe('MusicDuck', () => {
  it('turns Spotify down when the game starts and back when it closes', async () => {
    const t = setup();
    t.procs.list = [{ name: 'DeadByDaylight-Win64-Shipping' }];
    await t.duck.poll();
    expect(t.vol.spotify).toBe(0.4);
    expect(t.duck.status().apps['Spotify']).toEqual([100, 40]);
    t.procs.list = [];
    await t.duck.poll(); // one missed check is not enough (the game may be loading)
    expect(t.vol.spotify).toBe(0.4);
    await t.duck.poll();
    expect(t.vol.spotify).toBe(1);
    expect(t.duck.status().active).toBe(false);
    expect(existsSync(t.file)).toBe(false);
  });
  it('waits for Spotify to start playing, and does nothing for other programs', async () => {
    const t = setup(null);
    t.procs.list = [{ name: 'chrome' }];
    await t.duck.poll();
    t.procs.list = [{ name: 'DeadByDaylight-Win64-Shipping' }];
    await t.duck.poll();
    expect(t.duck.status().apps).toEqual({});
    t.vol.spotify = 0.8;
    await t.duck.poll();
    expect(t.vol.spotify).toBe(0.32);
  });
  it('leaves the volume alone if you changed it yourself during the game', async () => {
    const t = setup();
    t.procs.list = [{ name: 'DeadByDaylight-Win64-Shipping' }];
    await t.duck.poll();
    t.vol.spotify = 0.9; // you moved the slider
    await t.duck.poll(); // not fought
    expect(t.vol.spotify).toBe(0.9);
    t.procs.list = [];
    await t.duck.poll();
    await t.duck.poll();
    expect(t.vol.spotify).toBe(0.9);
  });
  it('changes nothing when the process list can’t be read, or when switched off', async () => {
    const t = setup();
    t.procs.list = null;
    await t.duck.poll();
    expect(t.vol.spotify).toBe(1);
    t.settings.enabled = false;
    t.procs.list = [{ name: 'DeadByDaylight-Win64-Shipping' }];
    await t.duck.poll();
    expect(t.vol.spotify).toBe(1);
  });
  it('puts the volume back after a crash in the middle of a game', async () => {
    const t = setup();
    t.procs.list = [{ name: 'DeadByDaylight-Win64-Shipping' }];
    await t.duck.poll();
    expect(t.vol.spotify).toBe(0.4);
    const again = t.make(); // Alton restarted; the game has closed
    t.procs.list = [];
    await again.poll();
    await again.poll();
    expect(t.vol.spotify).toBe(1);
  });
  it('puts it back when Alton quits', async () => {
    const t = setup();
    t.procs.list = [{ name: 'DeadByDaylight-Win64-Shipping' }];
    await t.duck.poll();
    await t.duck.dispose();
    expect(t.vol.spotify).toBe(1);
  });
});
