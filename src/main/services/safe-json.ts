/** Loading Alton's data files safely. Saves are already atomic (temp file, then rename), but a
 *  file can still be damaged (a disk fault, an edit by hand). Before, a damaged file meant
 *  starting empty and overwriting it on the next save, so everything in it was lost. Now:
 *  every good load keeps a copy (`<file>.last-good`); a damaged file is moved aside
 *  (`<file>.damaged-<time>`, never deleted) and the last good copy is used instead.
 *  What was recovered is listed for a notice at start-up. */
import { copyFileSync, existsSync, readFileSync, renameSync } from 'node:fs';
import { basename } from 'node:path';

export interface Recovery {
  file: string;
  /** 'last-good': restored from the copy; 'empty': no good copy, started empty. */
  outcome: 'last-good' | 'empty';
  /** Where the damaged file was put. */
  movedTo: string;
}

/** Recoveries since start-up (shown once as a notice). */
export const recoveries: Recovery[] = [];

/** Parse a JSON data file. null when it doesn't exist; a damaged file is set aside and the last
 *  good copy is used (or null if there isn't one). */
export function readJsonSafe(file: string, now = Date.now()): unknown {
  if (!existsSync(file)) return null;
  try {
    const data = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    try {
      copyFileSync(file, `${file}.last-good`);
    } catch {
      /* the copy is a bonus */
    }
    return data;
  } catch {
    const movedTo = `${file}.damaged-${new Date(now).toISOString().replace(/[:.]/g, '-')}`;
    try {
      renameSync(file, movedTo);
    } catch {
      /* couldn't move it: it'll be overwritten, but the last good copy still loads */
    }
    try {
      const data = JSON.parse(readFileSync(`${file}.last-good`, 'utf8')) as unknown;
      recoveries.push({ file: basename(file), outcome: 'last-good', movedTo: basename(movedTo) });
      return data;
    } catch {
      recoveries.push({ file: basename(file), outcome: 'empty', movedTo: basename(movedTo) });
      return null;
    }
  }
}

/** The start-up notice for what was recovered ('' when nothing was). */
export function recoveryNotice(list: Recovery[] = recoveries): string {
  if (!list.length) return '';
  const what = (f: string): string =>
    (
      ({
        'settings.json': 'your settings',
        'notes.json': 'your notes, lists and memories',
        'usage.json': 'your spending record',
        'timers.json': 'your timers',
        'life.json': 'your pay, payslips, people and money records',
        'shifts.json': 'your work shifts',
        'mod-installs.json': 'the list of mods Alton installed',
        'paired-phones.json': 'your paired phones',
      }) as Record<string, string>
    )[f] ?? f;
  return list
    .map((r) =>
      r.outcome === 'last-good'
        ? `The file with ${what(r.file)} was damaged, so I restored the last good copy. The damaged one is kept as ${r.movedTo}.`
        : `The file with ${what(r.file)} was damaged and there was no good copy, so it started fresh. The damaged one is kept as ${r.movedTo}.`,
    )
    .join(' ');
}
