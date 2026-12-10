/** An install plan as the phone sees it (Stage K): what would be copied, what would be moved
 *  aside, what is skipped, and whether it can go ahead. No folder paths leave the PC. */
import type { ModInstallPlan } from './mod-install';

export interface PhonePlan {
  id: string;
  name: string;
  game: string;
  why: string;
  source: string;
  files: number;
  fileNames: string[];
  replaces: number;
  replaceNames: string[];
  same: number;
  older: number;
  skipped: Array<{ path: string; why: string }>;
  skippedCount: number;
  missing: string[];
  hints: string[];
  /** True when Install can be pressed from the phone. */
  ready: boolean;
  /** Why it can't be done from the phone (empty when ready). */
  blocked: string;
}

/** Text with any folder path ("C:\Games\X\mods") replaced by "…". */
export function noPaths(s: string, max = 200): string {
  return s
    .replace(/[A-Za-z]:[\x5c/](?:[^\x5c/"“”'‘’,;()\n]+[\x5c/])*[^\s"“”'‘’,;()]*/g, '…')
    .replace(/\x5c\x5c(?:[^\x5c/"“”'‘’,;()\n]+[\x5c/])*[^\s"“”'‘’,;()]+/g, '…')
    .slice(0, max);
}

/** A file name as shown: never a drive or a full path, at most the last two folders. */
export function shortFile(p: string): string {
  const parts = p.replace(/\x5c/g, '/').split('/').filter(Boolean);
  return noPaths(parts.slice(-3).join('/'), 120);
}

export function phonePlan(p: ModInstallPlan): PhonePlan {
  const choicePending = !!p.choices?.length && !p.chosen;
  const blocked = p.problem
    ? noPaths(p.problem)
    : p.route === 'vortex'
      ? 'This one is added in Vortex on the PC.'
      : p.needsFolder
        ? 'Choose where it goes on the PC first.'
        : choicePending
          ? 'Choose the profile on the PC first.'
          : '';
  return {
    id: p.id,
    name: noPaths(p.name, 100),
    game: noPaths(p.gameName, 100),
    why: noPaths(p.why),
    source: noPaths(p.source),
    files: p.files.length,
    fileNames: p.files.slice(0, 25).map(shortFile),
    replaces: p.replaces.length,
    replaceNames: p.replaces.slice(0, 15).map((f) => {
      const from = p.owners?.[f];
      return from ? `${shortFile(f)} (from ${noPaths(from, 60)})` : shortFile(f);
    }),
    same: p.same.length,
    older: p.older?.length ?? 0,
    skipped: p.skipped
      .slice(0, 10)
      .map((s) => ({ path: shortFile(s.path), why: noPaths(s.why, 120) })),
    skippedCount: p.skipped.length,
    missing: p.missing.slice(0, 10).map((m) => noPaths(m, 100)),
    hints: p.hints.slice(0, 6).map((h) => noPaths(h)),
    ready: !blocked,
    blocked,
  };
}
