/** Guitar practice on the phone: chord shapes, a session to follow and the practice log, which is
 *  the same one the PC has (shared/guitar.ts; it syncs with the Life records). */
import {
  CHORD_NAMES,
  drawChord,
  logPractice,
  practicePlan,
  progress,
  type Level,
  type Practice,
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
  renderPractice(); // shown from the start: the PC tab has no other reason to draw it
  $('practicePlanGo').onclick = () => {
    const box = $('practicePlanBox');
    box.textContent = '';
    const level = $<HTMLSelectElement>('practiceLevel').value as Level;
    const minutes = Number($<HTMLInputElement>('practiceMinutes').value) || 20;
    for (const item of practicePlan(level, minutes))
      box.appendChild(el('p', undefined, `${item.minutes} min · ${item.what}`));
  };
  // What the last press added, so a mistyped number can be taken back.
  let last: { id: string; added: number } | undefined;
  const undo = $('practiceUndo');
  $('practiceLog').onclick = () => {
    const minutes = Number($<HTMLInputElement>('practiceMinutes').value) || 0;
    if (minutes <= 0) return toast('How many minutes did you practise?');
    const before = S.practice;
    S.practice = logPractice(before, minutes, undefined, Date.now(), 'phone');
    const now = S.practice.at(-1) as Practice;
    const added = now.minutes - (before.find((p) => p.id === now.id)?.minutes ?? 0);
    last = { id: now.id, added };
    undo.hidden = false;
    app.save();
    renderPractice();
    toast(`Logged ${added} minutes.`);
  };
  undo.onclick = () => {
    const taken = last;
    last = undefined;
    undo.hidden = true;
    if (!taken) return;
    // Only the minutes that press added: Alton may have logged more since.
    S.practice = S.practice
      .map((p) => (p.id === taken.id ? { ...p, minutes: p.minutes - taken.added } : p))
      .filter((p) => p.minutes > 0);
    app.save();
    renderPractice();
    toast(`Took ${taken.added} minutes back off.`);
  };
}
