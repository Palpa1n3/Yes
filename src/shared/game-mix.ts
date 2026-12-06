/** Turning the music down while a chosen game runs (so small game sounds can be heard).
 *  Pure parts only; the Windows volume control and the process list are in main. */

const squash = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Is this running program one of the chosen games? Names are compared without spaces,
 *  dashes or case, and "DeadByDaylight" matches "DeadByDaylight-Win64-Shipping". */
export function isDuckGame(process: string, games: string[]): boolean {
  const p = squash(process);
  return !!p && games.some((g) => squash(g).length >= 4 && p.includes(squash(g)));
}

/** The quieter volume: a share of what it was (0–1 in, 0–1 out), never louder, never fully off. */
export function duckTarget(original: number, percent: number): number {
  const share = Math.max(10, Math.min(90, percent)) / 100;
  return Math.max(0.02, Math.min(original, Math.round(original * share * 100) / 100));
}

/** After the game: only put the volume back if it is still where we left it. If you moved the
 *  slider yourself in the meantime, your choice stays. */
export function shouldRestore(current: number, ducked: number): boolean {
  return Math.abs(current - ducked) <= 0.03;
}
