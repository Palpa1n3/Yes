import { describe, expect, it } from 'vitest';
import {
  onScreen,
  parseDesktop,
  planRestore,
  planTile,
  type Desktop,
  type SavedLayout,
} from '@shared/window-layout';

const screens = [
  { x: 0, y: 0, w: 1920, h: 1040 },
  { x: 1920, y: 0, w: 1920, h: 1040 },
];
const win = (id: string, app: string, title: string, x = 0) => ({
  id,
  app,
  title,
  x,
  y: 0,
  w: 800,
  h: 600,
  state: 'normal' as const,
});
const desk: Desktop = {
  screens,
  windows: [win('1', 'chrome', 'Mail'), win('2', 'chrome', 'News'), win('3', 'Discord', 'chat')],
};

describe('window layouts', () => {
  const saved: SavedLayout = {
    name: 'work',
    savedAt: 1,
    windows: [
      { ...win('', 'chrome', 'News', 2000) },
      { ...win('', 'chrome', 'Old tab', 100) },
      { ...win('', 'Spotify', 'Song') },
    ],
  };

  it('puts each window back, matching titles first, and says what isn’t open', () => {
    const { moves, missing } = planRestore(saved, desk);
    expect(moves.map((m) => [m.id, m.x])).toEqual([
      ['2', 2000],
      ['1', 100],
    ]);
    expect(missing).toEqual(['Spotify']);
  });

  it('brings a window from a missing monitor onto the main one', () => {
    const r = onScreen({ x: 2500, y: 100, w: 800, h: 600 }, [screens[0]!]);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.w).toBeLessThanOrEqual(1920);
    expect(onScreen({ x: 2500, y: 100, w: 800, h: 600 }, screens).x).toBe(2500);
  });

  it('tiles named apps in columns on the chosen monitor', () => {
    const { moves, missing } = planTile(['chrome', 'discord', 'steam'], desk, 2);
    expect(moves.map((m) => [m.id, m.x, m.w])).toEqual([
      ['1', 1920, 960],
      ['3', 2880, 960],
    ]);
    expect(missing).toEqual(['steam']);
  });

  it('ignores rubbish from the reader', () => {
    expect(parseDesktop('nope')).toEqual({ screens: [], windows: [] });
    expect(parseDesktop('{"windows":[{"id":"1"}],"screens":[]}').windows).toEqual([]);
  });
});
