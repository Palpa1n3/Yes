/** Window layouts: remember where your windows are and put them back, or tile a few side by
 *  side. Only moves windows; nothing is opened or closed. Pure; tested in
 *  tests/windowLayout.test.ts. */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface WindowInfo extends Rect {
  /** The window handle (only meaningful while it's open). */
  id: string;
  app: string;
  title: string;
  state: 'normal' | 'maximized' | 'minimized';
}

export interface Desktop {
  /** The usable area of each monitor (without the taskbar), main one first. */
  screens: Rect[];
  windows: WindowInfo[];
}

export interface SavedLayout {
  name: string;
  savedAt: number;
  windows: Array<Omit<WindowInfo, 'id'>>;
}

export interface Move extends Rect {
  id: string;
  app: string;
  state: WindowInfo['state'];
}

export function parseDesktop(json: string): Desktop {
  let raw: { screens?: unknown; windows?: unknown } = {};
  try {
    raw = JSON.parse(json || '{}') as typeof raw;
  } catch {
    /* nothing readable */
  }
  const rect = (r: unknown): r is Rect =>
    !!r && ['x', 'y', 'w', 'h'].every((k) => Number.isFinite((r as Record<string, unknown>)[k]));
  return {
    screens: (Array.isArray(raw.screens) ? raw.screens : []).filter(rect),
    windows: (Array.isArray(raw.windows) ? raw.windows : [])
      .filter((w): w is WindowInfo => {
        const o = w as Partial<WindowInfo>;
        return rect(w) && typeof o.id === 'string' && typeof o.app === 'string';
      })
      .map<WindowInfo>((w) => ({
        ...w,
        title: String(w.title ?? '').slice(0, 120),
        state: w.state === 'maximized' || w.state === 'minimized' ? w.state : 'normal',
      }))
      .slice(0, 60),
  };
}

/** Is enough of it on a screen to grab? */
const reachable = (r: Rect, screens: Rect[]): boolean =>
  screens.some(
    (s) =>
      Math.min(r.x + r.w, s.x + s.w) - Math.max(r.x, s.x) >= 100 &&
      r.y >= s.y - 10 &&
      r.y < s.y + s.h - 40,
  );

/** A window saved on a monitor that's gone comes to the main one instead of off-screen. */
export function onScreen(r: Rect, screens: Rect[]): Rect {
  const main = screens[0];
  if (!main || reachable(r, screens)) return { x: r.x, y: r.y, w: r.w, h: r.h };
  const w = Math.min(r.w, main.w);
  const h = Math.min(r.h, main.h);
  return {
    x: main.x + Math.round((main.w - w) / 2),
    y: main.y + Math.round((main.h - h) / 2),
    w,
    h,
  };
}

/** Match each saved window to an open one: same app, same title first. */
export function planRestore(
  saved: SavedLayout,
  now: Desktop,
): { moves: Move[]; missing: string[] } {
  const free = [...now.windows];
  const moves: Move[] = [];
  const missing: string[] = [];
  const take = (test: (w: WindowInfo) => boolean): WindowInfo | undefined => {
    const i = free.findIndex(test);
    return i < 0 ? undefined : free.splice(i, 1)[0];
  };
  // Exact titles first, so one window doesn't take another's place.
  const exact = saved.windows.map((s) => take((w) => w.app === s.app && w.title === s.title));
  saved.windows.forEach((s, i) => {
    const w = exact[i] ?? take((x) => x.app === s.app);
    if (!w) return void missing.push(s.app);
    moves.push({ id: w.id, app: s.app, state: s.state, ...onScreen(s, now.screens) });
  });
  return { moves, missing };
}

/** Tile the named apps in columns on one monitor (1 = main). */
export function planTile(
  apps: string[],
  now: Desktop,
  screen = 1,
): { moves: Move[]; missing: string[] } {
  const area = now.screens[screen - 1] ?? now.screens[0];
  const found: WindowInfo[] = [];
  const missing: string[] = [];
  for (const name of apps.slice(0, 4)) {
    const want = name.trim().toLowerCase();
    const w = now.windows.find(
      (x) =>
        !found.includes(x) &&
        want !== '' &&
        (x.app.toLowerCase().includes(want) || x.title.toLowerCase().includes(want)),
    );
    if (w) found.push(w);
    else missing.push(name);
  }
  if (!area || !found.length) return { moves: [], missing };
  const col = Math.floor(area.w / found.length);
  return {
    moves: found.map((w, i) => ({
      id: w.id,
      app: w.app,
      state: 'normal',
      x: area.x + i * col,
      y: area.y,
      w: col,
      h: area.h,
    })),
    missing,
  };
}
