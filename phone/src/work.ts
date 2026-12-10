/** "Alton's work" on the phone's PC screen (Stage E): what Alton is doing in the background on
 *  the PC, with Pause / Carry on / Stop for each task and project, and a box to ask for new
 *  work. Everything is a button the owner taps; stopping asks first. Data comes from the PC's
 *  GET /api/work (shared/work.ts phoneWork). */
import { duration, type PhoneWork, type PhoneWorkTask } from '@shared/work';

export interface WorkDeps {
  /** POST to the PC, show its message, then refresh. */
  post(path: string, body: unknown): Promise<void>;
  confirm(text: string): boolean;
}

const WORD: Record<string, string> = {
  prioritise: 'Do first',
  pause: 'Pause',
  resume: 'Carry on',
  cancel: 'Stop',
};

function make<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

/** "Working on it · 3 tasks" style line for the card's heading. */
export function workLine(w: PhoneWork): string {
  const s = w.summary;
  const bits = [
    s.running ? `${s.running} working` : '',
    s.paused ? `${s.paused} paused` : '',
    s.queued ? `${s.queued} waiting` : '',
    s.activeProjects ? `${s.activeProjects} project${s.activeProjects === 1 ? '' : 's'}` : '',
  ].filter(Boolean);
  return bits.length ? bits.join(' · ') : 'Nothing running right now';
}

function taskRow(t: PhoneWorkTask, deps: WorkDeps, now: number): HTMLElement {
  const box = make('div', 'li');
  box.style.flexDirection = 'column';
  box.style.alignItems = 'stretch';
  box.appendChild(make('b', undefined, t.goal));
  const ago = now - t.at;
  box.appendChild(
    make(
      'p',
      'muted',
      `${t.words}${t.project ? ' · part of a project' : ''}${ago > 60_000 ? ` · ${duration(ago)} ago` : ''}`,
    ),
  );
  if (t.result) {
    const r = make('p', t.status === 'failed' ? 'muted' : undefined, t.result);
    r.style.whiteSpace = 'pre-wrap';
    r.style.maxHeight = '7.5em';
    r.style.overflow = 'hidden';
    box.appendChild(r);
    if (t.status === 'done') box.appendChild(make('p', 'muted', 'The full write-up is in Notes.'));
  }
  if (t.actions.length) {
    const row = make('div', 'row');
    for (const a of t.actions) {
      const b = make('button', a === 'cancel' ? 'btn' : 'btn acc', WORD[a] ?? a);
      b.style.flex = '1';
      b.setAttribute('aria-label', `${WORD[a] ?? a}: ${t.goal.slice(0, 60)}`);
      b.onclick = () => {
        if (
          a === 'cancel' &&
          !deps.confirm(`Stop “${t.goal.slice(0, 80)}”? It can’t be carried on.`)
        )
          return;
        void deps.post('/api/work/task', { id: t.id, action: a });
      };
      row.appendChild(b);
    }
    box.appendChild(row);
  }
  return box;
}

/** Fill the card. `ask` is the input for new work (kept, so typing isn't lost on refresh). */
export function renderWork(
  box: HTMLElement,
  head: HTMLElement,
  w: PhoneWork,
  deps: WorkDeps,
): void {
  head.textContent = workLine(w);
  box.textContent = '';
  const now = Date.now();
  for (const l of w.now ?? []) {
    const li = make('div', 'li');
    li.style.flexDirection = 'column';
    li.style.alignItems = 'stretch';
    li.appendChild(
      make('b', undefined, `${l.kind === 'waiting' ? 'Waiting for you: ' : ''}${l.what}`),
    );
    li.appendChild(make('p', 'muted', l.why));
    box.appendChild(li);
  }
  if (w.budgetPct >= 80)
    box.appendChild(
      make(
        'p',
        'muted',
        `This month’s Claude spending is at ${w.budgetPct}% of your limit, so low-priority work may wait.`,
      ),
    );
  for (const p of w.projects) {
    const li = make('div', 'li');
    li.style.flexDirection = 'column';
    li.style.alignItems = 'stretch';
    li.appendChild(make('b', undefined, `Project: ${p.goal}`));
    li.appendChild(
      make(
        'p',
        'muted',
        p.progress
          ? `${p.status === 'paused' ? 'Paused · ' : ''}${p.progress}`
          : `${p.status === 'paused' ? 'Paused' : `Next run in ${duration(p.nextAt - now)}`} · ${p.runs} run${p.runs === 1 ? '' : 's'} so far · ends in ${duration(p.until - now)}`,
      ),
    );
    const row = make('div', 'row');
    for (const a of p.actions) {
      const b = make('button', a === 'cancel' ? 'btn' : 'btn acc', WORD[a] ?? a);
      b.style.flex = '1';
      b.setAttribute('aria-label', `${WORD[a] ?? a} project: ${p.goal.slice(0, 60)}`);
      b.onclick = () => {
        if (a === 'cancel' && !deps.confirm(`Stop the project “${p.goal.slice(0, 80)}”?`)) return;
        void deps.post('/api/work/project', { id: p.id, action: a });
      };
      row.appendChild(b);
    }
    if (p.result) {
      const r = make('p', undefined, p.result);
      r.style.whiteSpace = 'pre-wrap';
      r.style.maxHeight = '7.5em';
      r.style.overflow = 'hidden';
      li.appendChild(r);
    }
    li.appendChild(row);
    box.appendChild(li);
  }
  for (const t of w.tasks) box.appendChild(taskRow(t, deps, now));
  if (!w.tasks.length && !w.projects.length)
    box.appendChild(
      make('p', 'muted', 'Ask Alton to look into something and it works on it here.'),
    );
}
