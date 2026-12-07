/** "Check all my mods": each game's own checks, gathered into one plain-words report.
 *  Read only. The checks look at mod files and the games' logs, so a clean result means
 *  nothing was found, not that every mod is proven to work in the game. */
import type { CompatReport } from './compat';
import type { McProblem } from './mcmods';
import { rdr2Warnings, type Rdr2Status } from './rdr2';
import { skyrimIssues, type SkyrimStatus } from './skyrim';
import { sotfIssues, type SotfStatus } from './sotf';

export interface CheckIssue {
  level: 'problem' | 'warning';
  text: string;
}

export interface GameCheck {
  game: string;
  /** What was looked at. */
  checked: string;
  /** What couldn't be checked, if anything. */
  missed?: string;
  /** The game's own mod screen, for fixing. */
  tab?: 'skyrim' | 'sotf' | 'minecraft' | 'mods' | 'gaming' | 'installed';
  issues: CheckIssue[];
}

const rank = { problem: 0, warning: 1 };
export const sortIssues = (i: CheckIssue[]): CheckIssue[] =>
  [...i].sort((a, b) => rank[a.level] - rank[b.level]);

const real = (list: Array<{ level: 'problem' | 'warning' | 'ok'; text: string }>): CheckIssue[] =>
  list.flatMap((x) => (x.level === 'ok' ? [] : [{ level: x.level, text: x.text }]));

export function skyrimCheck(s: SkyrimStatus): GameCheck | null {
  if (!s.found) return null;
  return {
    game: 'Skyrim Special Edition',
    checked: 'plugins, SKSE and its plugins, Vortex deployment and recent crash logs',
    tab: 'skyrim',
    issues: sortIssues(real(skyrimIssues(s))),
  };
}

export function sotfCheck(s: SotfStatus): GameCheck | null {
  if (!s.found) return null;
  return {
    game: 'Sons of the Forest',
    checked: 'RedLoader and what each mod needs',
    tab: 'sotf',
    issues: sortIssues(real(sotfIssues(s))),
  };
}

export function rdr2Check(s: Rdr2Status): GameCheck | null {
  if (!s.found) return null;
  // "Close the game" and "go Online safely" are reminders, not faults.
  const text = rdr2Warnings(s).filter((w) => !/game is running|Ready for Online/.test(w));
  return {
    game: 'Red Dead Redemption 2',
    checked: 'Script Hook, the ASI loader, Lenny’s Mod Loader and the mod files',
    tab: 'gaming',
    issues: sortIssues(
      text.map((t) => ({ level: /won’t load|isn’t on/.test(t) ? 'problem' : 'warning', text: t })),
    ),
  };
}

export function minecraftCheck(
  profile: string,
  r: { problems: McProblem[]; error: string },
): GameCheck {
  return {
    game: `Minecraft (${profile})`,
    checked: 'game version, loader, missing or clashing mods, and the last log',
    tab: 'minecraft',
    ...(r.error ? { missed: r.error } : {}),
    issues: sortIssues(
      r.problems.map((p) => ({
        level: p.kind === 'crash' || p.kind === 'log' ? 'warning' : 'problem',
        text: p.text,
      })),
    ),
  };
}

export function cyberpunkCheck(d: {
  launch: {
    verdict: string;
    culprit: unknown;
    redmod: { failed: boolean } | null;
    scriptNeeds: unknown[];
    crash: unknown;
    outdated: string[];
  } | null;
  deps: { missing: Array<{ name: string; neededBy: string[]; saved: boolean }>; error: string };
  moves: number;
}): GameCheck {
  const issues: CheckIssue[] = [];
  const l = d.launch;
  if (l) {
    const broken =
      !!l.culprit || !!l.redmod?.failed || l.scriptNeeds.length > 0 || /no files/.test(l.verdict);
    if ((broken || l.crash) && l.verdict)
      issues.push({ level: broken ? 'problem' : 'warning', text: l.verdict });
    if (l.outdated.length)
      issues.push({
        level: 'warning',
        text: `Older than the last game update, so they may not support it: ${l.outdated.join(', ')}.`,
      });
  }
  for (const m of d.deps.missing)
    issues.push({
      level: 'problem',
      text: `${m.neededBy.slice(0, 3).join(', ')} need${m.neededBy.length === 1 ? 's' : ''} “${m.name}”, which isn’t installed${m.saved ? ' (Alton saved it earlier and can put it back)' : ''}.`,
    });
  if (d.moves)
    issues.push({
      level: 'warning',
      text: `The load order has ${d.moves} suggested change${d.moves === 1 ? '' : 's'} (Load order, on the Cyberpunk mods screen).`,
    });
  return {
    game: 'Cyberpunk 2077',
    checked: 'the last launches, script errors, required mods and load order',
    ...(d.deps.error ? { missed: `Required mods: ${d.deps.error}` } : {}),
    tab: 'mods',
    issues: sortIssues(issues),
  };
}

/** A mod installed from Browse mods, checked again against its page today. Only real faults:
 *  "you already have this" and "can't see everything" don't count. */
export function compatIssues(mod: string, r: CompatReport): CheckIssue[] {
  return r.findings
    .filter((f) => f.ok === false && f.kind !== 'same' && f.kind !== 'coverage')
    .map((f) => ({
      level: f.sure === 'verified' || f.sure === 'evidence' ? 'problem' : 'warning',
      text: `${mod}: ${f.text}`,
    }));
}

export function checkupHeadline(list: GameCheck[]): string {
  if (!list.length) return 'No modded games found to check.';
  const count = (level: CheckIssue['level']): number =>
    list.reduce((n, g) => n + g.issues.filter((i) => i.level === level).length, 0);
  const p = count('problem');
  const w = count('warning');
  const games = `${list.length} game${list.length === 1 ? '' : 's'} checked`;
  if (!p && !w) return `${games}: no problems found.`;
  return `${games}: ${p} problem${p === 1 ? '' : 's'}, ${w} thing${w === 1 ? '' : 's'} to watch.`;
}
