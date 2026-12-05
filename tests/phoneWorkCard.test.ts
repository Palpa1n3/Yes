// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderWork, workLine } from '../phone/src/work';
import type { PhoneWork } from '@shared/work';

const w: PhoneWork = {
  summary: { running: 1, paused: 0, queued: 1, done: 3, failed: 0, activeProjects: 1 },
  budgetPct: 85,
  maxRunning: 3,
  tasks: [
    {
      id: 't3',
      goal: 'Compare Switch prices',
      status: 'running',
      words: 'Working on it',
      actions: ['pause', 'cancel'],
      result: '',
      at: Date.now() - 5 * 60_000,
      project: false,
    },
    {
      id: 't2',
      goal: 'Fact-check the Great Wall',
      status: 'done',
      words: 'Done',
      actions: [],
      result: 'It isn’t visible from space.',
      at: Date.now(),
      project: false,
    },
  ],
  projects: [
    {
      id: 'p1',
      goal: 'Watch flights',
      status: 'active',
      runs: 2,
      nextAt: Date.now() + 3_600_000,
      until: Date.now() + 2 * 86_400_000,
      actions: ['pause', 'cancel'],
    },
  ],
};

describe('the phone’s Alton’s work card', () => {
  it('says what’s going on and lists work with plain buttons', () => {
    expect(workLine(w)).toBe('1 working · 1 waiting · 1 project');
    const box = document.createElement('div');
    const head = document.createElement('p');
    renderWork(box, head, w, { post: vi.fn(), confirm: () => true });
    expect(head.textContent).toBe('1 working · 1 waiting · 1 project');
    expect(box.textContent).toMatch(/85% of your limit/);
    expect(box.textContent).toMatch(/Project: Watch flights/);
    expect(box.textContent).toMatch(/It isn’t visible from space\..*full write-up is in Notes/);
    const names = [...box.querySelectorAll('button')].map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual([
      'Pause project: Watch flights',
      'Stop project: Watch flights',
      'Pause: Compare Switch prices',
      'Stop: Compare Switch prices',
    ]);
  });

  it('pausing sends straight away; stopping asks first', () => {
    const post = vi.fn(async () => undefined);
    let answer = false;
    const box = document.createElement('div');
    renderWork(box, document.createElement('p'), w, { post, confirm: () => answer });
    const btn = (n: string) =>
      [...box.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === n);
    btn('Pause: Compare Switch prices')?.click();
    expect(post).toHaveBeenCalledWith('/api/work/task', { id: 't3', action: 'pause' });
    btn('Stop: Compare Switch prices')?.click();
    expect(post).toHaveBeenCalledTimes(1); // said no
    answer = true;
    btn('Stop: Compare Switch prices')?.click();
    expect(post).toHaveBeenLastCalledWith('/api/work/task', { id: 't3', action: 'cancel' });
  });
});
