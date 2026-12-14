/** Guitar practice on the phone: chord shapes, a session to follow and the practice log, which is
 *  the same one the PC has (shared/guitar.ts; it syncs with the Life records). */
import {
  CHORD_NAMES,
  drawChord,
  logPractice,
  practicePlan,
  progress,
  type Level,
} from '@shared/guitar';
import { app } from './app';
import { $, el, toast } from './dom';
import { S } from './state';

function showChord(): void {
  const c = drawChord($<HTMLSelectElement>('practiceChord').value);
  $('practiceShape').textContent = c?.diagram ?? '';
  $('practiceTip').textContent = c?.tip ?? '';
}

export function renderPractice(): void {
  const p = progress(S.practice, Date.now()) as { streakDays: number; minutesThisWeek: number };
  $('practiceStreak').textContent = S.practice.length
    ? `${p.streakDays} day${p.streakDays === 1 ? '' : 's'} in a row · ${p.minutesThisWeek} minutes this week`
    : 'Nothing logged yet.';
}

export function wirePractice(): void {
  const pick = $<HTMLSelectElement>('practiceChord');
  for (const name of CHORD_NAMES) pick.appendChild(el('option', undefined, name));
  pick.value = 'Em';
  pick.onchange = showChord;
  showChord();
  $('practicePlanGo').onclick = () => {
    const box = $('practicePlanBox');
    box.textContent = '';
    const level = $<HTMLSelectElement>('practiceLevel').value as Level;
    const minutes = Number($<HTMLInputElement>('practiceMinutes').value) || 20;
    for (const item of practicePlan(level, minutes))
      box.appendChild(el('p', undefined, `${item.minutes} min · ${item.what}`));
  };
  $('practiceLog').onclick = () => {
    const minutes = Number($<HTMLInputElement>('practiceMinutes').value) || 0;
    if (minutes <= 0) return toast('How many minutes did you practise?');
    S.practice = logPractice(S.practice, minutes, undefined, Date.now(), 'phone');
    app.save();
    renderPractice();
    toast(`Logged ${Math.min(600, Math.round(minutes))} minutes.`);
  };
}
