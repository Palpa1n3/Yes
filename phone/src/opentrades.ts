/** Open shifts and trades (the shift app’s Shift Trade tab). */
import { app } from './app';
import { toast } from './dom';
import { Native, powerStatus } from './native';
import { S } from './state';
import { type FitOptions } from '@shared/shiftFit';
/* ── Open shifts and trades (the shift app's Shift Trade tab) ── */
export async function readTrades(): Promise<string> {
  if (!S.shiftApp) return 'No shift app chosen yet: the user picks it in Work › Your shift app.';
  if (!(await powerStatus())?.screenReader)
    return 'Reading the shift app (Accessibility) is switched off. The user turns it on in Settings › Phone access.';
  const tab = S.tradeTab || 'Shift Trade';
  toast(`Opening ${S.shiftAppName || 'your shift app'} to read ${tab}…`);
  try {
    const r = await Native.readApp({ package: S.shiftApp, tap: tab, weeks: 1 }).finally(
      () => void app.showReadLog(),
    );
    if (r.front && r.front !== S.shiftApp)
      return `The shift app didn't stay on screen (Alton saw ${r.front}).`;
    if (r.note)
      return `${r.note} Tell the user Alton couldn't find their shift app's "${tab}" tab, and that they can type its exact name in Work › Your shift app › Shift trades tab. What was on screen:\n${r.text.slice(0, 3000)}`;
    return `Text on the shift app's "${tab}" screen (read just now):\n${r.text.slice(0, 12000)}\n\nIf this is their own rota rather than shifts on offer, say the trades tab wasn't found. Otherwise call check_shift_fit with the shifts on offer (local times).`;
  } catch (e) {
    return `Couldn't read it: ${(e as Error).message}`;
  }
}
export const fitOpts = (): FitOptions => ({
  rate: S.payRate,
  unpaidBreak: S.unpaidBreak,
  breakOver: S.breakAll ? 0 : 6,
  minRest: 11,
  maxWeek: 48,
  payNext: S.payNext,
  payCycle: S.payCycle,
  payLag: S.payLag,
  payWeekOff: S.payWeekOff,
});
