/** Your name, the assistant's name and its personality, kept the same on PC and phone. Each side
 *  compares with what the PC said last time, so only a real change travels; if both changed, the
 *  PC's wins. Pure; tested in tests/profileSync.test.ts. */
import { sanitizePersonality, type Personality } from './personalities';

export interface Profile {
  userName: string;
  name: string;
  personality: Personality;
}

export type ProfileChanges = {
  [K in keyof Profile]?: { base: Profile[K]; mine: Profile[K] };
};

/** The assistant's name travels on its own, so it's left out of the comparison. */
const key = (v: unknown): string =>
  typeof v === 'string' ? v : JSON.stringify({ ...sanitizePersonality(v), assistantName: '' });

export const sameValue = (a: unknown, b: unknown): boolean => key(a) === key(b);

/** Which value stands, given what each side has and what they last agreed on. */
export function threeWay<T>(mine: T, base: T | undefined, theirs: T): T {
  if (base === undefined || sameValue(mine, base)) return theirs;
  return sameValue(theirs, base) ? mine : theirs;
}

/** What the phone changed since the PC last told it. `matching` off keeps the phone's name for
 *  the assistant and its personality to itself. */
export function profileChanges(
  mine: Partial<Profile>,
  base: Profile | null,
  matching: boolean,
): ProfileChanges | null {
  if (!base) return null;
  const out: ProfileChanges = {};
  if (mine.userName && !sameValue(mine.userName, base.userName))
    out.userName = { base: base.userName, mine: mine.userName };
  if (matching && mine.name && !sameValue(mine.name, base.name))
    out.name = { base: base.name, mine: mine.name };
  if (matching && mine.personality && !sameValue(mine.personality, base.personality))
    out.personality = { base: base.personality, mine: mine.personality };
  return Object.keys(out).length ? out : null;
}

/** On the PC: the settings to change for what the phone sent. */
export function profilePatch(
  pc: Profile,
  sent: unknown,
): { userName?: string; assistantName?: string; personality?: Personality } {
  const c = (sent && typeof sent === 'object' ? sent : {}) as ProfileChanges;
  const patch: { userName?: string; assistantName?: string; personality?: Personality } = {};
  const text = (
    x: { base: string; mine: string } | undefined,
    now: string,
    max: number,
  ): string | undefined => {
    if (!x || typeof x.mine !== 'string' || typeof x.base !== 'string') return undefined;
    const next = threeWay(x.mine.trim().slice(0, max), x.base, now);
    return next && next !== now ? next : undefined;
  };
  const userName = text(c.userName, pc.userName, 60);
  const assistantName = text(c.name, pc.name, 30);
  if (userName) patch.userName = userName;
  if (assistantName) patch.assistantName = assistantName;
  const p = c.personality;
  if (p?.mine && p.base) {
    const next = threeWay(sanitizePersonality(p.mine), p.base, pc.personality);
    if (!sameValue(next, pc.personality)) patch.personality = next;
  }
  return patch;
}
