/** Which updated games to warn about: any with mods, once per new version. Pure; tested in
 *  tests/game-updates.test.ts. */
import type { LibraryGame } from './game-library';

/** Game key → the version already warned about. */
export type Warned = Record<string, string>;

const WEEK = 7 * 24 * 3600_000;

export function updatedToWarn(games: LibraryGame[], warned: Warned, now: number): LibraryGame[] {
  return games.filter(
    (g) =>
      g.status === 'installed' &&
      !!g.version &&
      !!g.updatedAt &&
      now - g.updatedAt < WEEK &&
      warned[g.key] !== g.version,
  );
}

export const updateLine = (name: string, mods: number): string =>
  `${name} has updated, and you have ${mods} mod${mods === 1 ? '' : 's'} for it. Some may not work until their makers catch up: check them before you play. Nothing was changed.`;
