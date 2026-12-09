/** Save one of Alton's own data files without ever leaving half of it: written to a temporary
 *  file first, then renamed over the old one. Not for files inside game folders, which mod
 *  managers may have hard-linked (renaming over one would break the link). */
import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function writeFileAtomic(file: string, data: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, data);
  renameSync(`${file}.tmp`, file);
}
