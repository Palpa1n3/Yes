/** Writes a bigger project's files into its own folder under Documents/Alton projects. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, join, resolve, sep } from 'node:path';
import { safeName, type ProjectFile } from '@shared/project-files';
import type { Project } from '@shared/projects';

export const projectFolder = (base: string, p: Pick<Project, 'goal' | 'id'>): string =>
  join(base, `${safeName(p.goal)} (${safeName(p.id, 40)})`);

/** Returns the folder, or undefined when it couldn't be written. */
export function writeProjectFiles(
  base: string,
  p: Pick<Project, 'goal' | 'id'>,
  files: ProjectFile[],
): string | undefined {
  try {
    const dir = projectFolder(base, p);
    mkdirSync(dir, { recursive: true });
    for (const f of files) writeFileSync(join(dir, basename(f.name)), f.text);
    return dir;
  } catch {
    return undefined;
  }
}

/** Only folders inside the projects folder may be opened. */
export function insideProjects(base: string, folder: string): boolean {
  return resolve(folder).startsWith(resolve(base) + sep);
}
