/** Promises on the phone: the same list as the PC's (shared/commitments.ts), kept in step by sync. */
import { openCommitments, runCommitments } from '@shared/commitments';
import { app } from './app';
import { $, el, toast } from './dom';
import { S } from './state';

/** After a change: keep it, show it and re-plan the notifications. */
function changed(): void {
  app.save();
  renderPromises();
  void app.scheduleWatch();
}

export function renderPromises(): void {
  const box = $('promiseList');
  box.textContent = '';
  const now = Date.now();
  const open = openCommitments(S.commitments);
  for (const c of open) {
    const row = el('div', 'li');
    const when =
      c.due === undefined
        ? ''
        : `${c.due < now ? 'Overdue since' : 'By'} ${new Date(c.due).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}`;
    const t = el(
      'span',
      undefined,
      [c.what, c.who ? `for ${c.who}` : '', when].filter(Boolean).join(' · '),
    );
    t.style.flex = '1';
    const done = el('button', 'x', '✓');
    done.setAttribute('aria-label', `Done: ${c.what}`);
    done.onclick = () => {
      S.commitments = S.commitments.map((x) => (x.id === c.id ? { ...x, doneAt: Date.now() } : x));
      changed();
    };
    const drop = el('button', 'x', '✕');
    drop.setAttribute('aria-label', `Remove: ${c.what}`);
    drop.onclick = () => {
      if (!confirm(`Remove “${c.what}”? It’s removed from your PC too, next time they sync.`))
        return;
      S.commitments = S.commitments.filter((x) => x.id !== c.id);
      changed();
    };
    row.append(t, done, drop);
    box.appendChild(row);
  }
  if (!open.length)
    box.appendChild(el('p', 'muted', 'Nothing promised. Add one below, or just tell Alton.'));
}

export function wirePromises(): void {
  $('promiseAdd').onclick = () => {
    const what = $<HTMLInputElement>('promiseWhat');
    const who = $<HTMLInputElement>('promiseWho');
    const due = $<HTMLInputElement>('promiseDue');
    const r = runCommitments(
      S.commitments,
      { action: 'add', what: what.value, who: who.value, ...(due.value ? { due: due.value } : {}) },
      Date.now(),
    );
    if (r.all === S.commitments) return toast('Say what you promised.');
    S.commitments = r.all;
    what.value = who.value = due.value = '';
    changed();
  };
}
