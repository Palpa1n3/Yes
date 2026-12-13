/** Reading an app's buttons, boxes and text (Windows UI Automation) as a short outline, so Alton
 *  can tell what's ticked, selected or greyed out instead of guessing from a picture. Pure;
 *  tested in tests/appControls.test.ts. */

export interface AppControl {
  /** How deep in the window it sits. */
  d: number;
  /** Control type, e.g. "CheckBox". */
  t: string;
  n?: string;
  /** What's in it (text boxes, lists, sliders). */
  v?: string;
  /** ticked, not ticked, selected, greyed out… */
  s?: string[];
  /** A password box: its contents are never read. */
  p?: boolean;
}

export interface AppReading {
  title: string;
  app: string;
  controls: AppControl[];
  /** The window had more than was read. */
  more: boolean;
}

export const MAX_CONTROLS = 250;
const MAX_TEXT = 9000;

const clean = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';

/** The helper's reply, checked; null when it isn't one. */
export function parseReading(json: string): AppReading | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const list = Array.isArray(o['controls']) ? (o['controls'] as unknown[]) : [];
  const controls = list.slice(0, MAX_CONTROLS).flatMap((c): AppControl[] => {
    if (!c || typeof c !== 'object') return [];
    const x = c as Record<string, unknown>;
    const password = x['p'] === true;
    const n = clean(x['n'], 160);
    const v = password ? '' : clean(x['v'], 200);
    const s = (Array.isArray(x['s']) ? x['s'] : [x['s']]).map((w) => clean(w, 20)).filter(Boolean);
    return [
      {
        d: Math.max(0, Math.min(12, Number(x['d']) || 0)),
        t: clean(x['t'], 30) || 'Control',
        ...(n ? { n } : {}),
        ...(v && v !== n ? { v } : {}),
        ...(s.length ? { s } : {}),
        ...(password ? { p: true } : {}),
      },
    ];
  });
  return {
    title: clean(o['title'], 200),
    app: clean(o['app'], 60),
    controls,
    more: o['more'] === true || list.length > MAX_CONTROLS,
  };
}

/** One line per control, indented like the window. */
export function outline(r: AppReading): { text: string; cut: boolean } {
  const lines: string[] = [];
  let size = 0;
  let cut = r.more;
  for (const c of r.controls) {
    let line = `${'  '.repeat(Math.min(c.d, 6))}${c.t}`;
    if (c.n) line += ` "${c.n}"`;
    if (c.p) line += ' (password box, not read)';
    else if (c.v !== undefined) line += ` = "${c.v}"`;
    if (c.s) line += ` [${c.s.join(', ')}]`;
    size += line.length + 1;
    if (size > MAX_TEXT) {
      cut = true;
      break;
    }
    lines.push(line);
  }
  return { text: lines.join('\n'), cut };
}
