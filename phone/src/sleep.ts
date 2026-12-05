/** Sleep planner (Work › Sleep, Today, bedtime notifications). */
import { app } from './app';
import { $, el } from './dom';
import { S } from './state';
import { describeShift } from '@shared/shifts';
import { type SleepOptions, nextSleep, shortGaps, sleepLine } from '@shared/sleep';
/* ── Sleep planner (Work › Sleep, Today, bedtime notifications) ── */
export const sleepOpts = (): SleepOptions => ({
  hours: S.sleepHours,
  windDown: S.windDown,
  alarmRules: S.shiftRules,
  alarmLead: S.shiftLead,
  travel: S.travel,
});
export function sleepText(): string {
  const p = nextSleep(S.shifts, sleepOpts());
  return p ? sleepLine(p) : '';
}
export function renderSleep(): void {
  const line = sleepText();
  $('slLine').textContent =
    line ||
    (S.shifts.length
      ? 'No shift in the next day and a half: sleep as you like.'
      : 'Add your shifts and Alton plans your bedtimes around them.');
  const gaps = $('slGaps');
  gaps.textContent = '';
  for (const g of shortGaps(S.shifts).slice(0, 3))
    gaps.appendChild(
      el(
        'p',
        'muted',
        `⚠️ Only ${g.hours} h between ${describeShift(g.after)} and ${describeShift(g.before)}.`,
      ),
    );
  $('slOn').classList.toggle('on', S.sleepOn);
  $('slOn').textContent = S.sleepOn ? '✓' : '';
  $<HTMLSelectElement>('slHours').value = String(S.sleepHours);
  $<HTMLSelectElement>('slWind').value = String(S.windDown);
}
export function wireSleep(): void {
  $('slOn').onclick = () => {
    S.sleepOn = !S.sleepOn;
    app.save();
    renderSleep();
    void app.scheduleWatch();
  };
  $<HTMLSelectElement>('slHours').onchange = (e) => {
    S.sleepHours = Number((e.target as HTMLSelectElement).value) || 8;
    app.save();
    renderSleep();
    void app.scheduleWatch();
  };
  $<HTMLSelectElement>('slWind').onchange = (e) => {
    S.windDown = Number((e.target as HTMLSelectElement).value) || 0;
    app.save();
    renderSleep();
    void app.scheduleWatch();
  };
}
